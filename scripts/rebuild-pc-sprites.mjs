import fs from 'node:fs';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installPcFrames } from './pc-sprite-plan.mjs';

const [pPath,ePath,jPath] = process.argv.slice(2).filter(x=>!x.startsWith('--'));
if(!pPath||!ePath||!jPath)throw Error('Usage: node scripts/rebuild-pc-sprites.mjs <Phoenix.png> <Edgeworth.png> <Judges.png> [--apply]');
const sources={p:pPath,e:ePath,j:jPath};
const meta=Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([k,v])=>[k,await sharp(v).metadata()])));
const scales={p:meta.p.width/1800,e:meta.e.width/1800,j:1};
const guideRoot='courtroom-pc-update/public/assets/pc/characters/';
const out='.tmp-court/pc-rebuild/';
fs.mkdirSync(out,{recursive:true});
const raw=buf=>sharp(buf).ensureAlpha().raw().toBuffer({resolveWithObject:true});
const pxy=(r,x,y)=>x<0||y<0||x>=r.info.width||y>=r.info.height?null:(y*r.info.width+x)*4;
async function crop(actor,pts){
 const m=meta[actor],s=scales[actor],points=pts.map(([x,y])=>[Math.round(x*s),Math.round(y*s)]);
 const left=Math.min(...points.map(p=>p[0])),top=Math.min(...points.map(p=>p[1])),right=Math.min(m.width,Math.max(...points.map(p=>p[0]))),bottom=Math.min(m.height,Math.max(...points.map(p=>p[1])));
 const width=right-left,height=bottom-top;
 const mask=Buffer.from('<svg width="'+width+'" height="'+height+'"><polygon points="'+points.map(([x,y])=>[x-left,y-top].join(',')).join(' ')+'" fill="white"/></svg>');
 return sharp(sources[actor]).extract({left,top,width,height}).ensureAlpha().composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
}
const rect=(a,x,y,r,b)=>crop(a,[[x,y],[r,y],[r,b],[x,b]]);
// Isolate the intended connected transparent silhouette, never a neighboring atlas tile.
async function clean(buf,trim=true,minIsland=0){
 const {data,info}=await raw(buf),w=info.width,h=info.height,n=w*h,marks=new Uint32Array(n),q=new Int32Array(n),sizes=[0];let tag=0,main=0,max=0;
 for(let i=0;i<n;i++){if(marks[i]||data[i*4+3]<10)continue;tag++;let end=1;q[0]=i;marks[i]=tag;
  for(let j=0;j<end;j++){let p=q[j],x=p%w;for(const k of [x>0?p-1:-1,x<w-1?p+1:-1,p-w,p+w])if(k>=0&&k<n&&!marks[k]&&data[k*4+3]>=10){marks[k]=tag;q[end++]=k;}}
  sizes[tag]=end;if(end>max){max=end;main=tag;}
 }
 let left=w,top=h,right=0,bottom=0;for(let i=0;i<n;i++){if(marks[i]!==main&&(!minIsland||sizes[marks[i]]<minIsland)){data[i*4+3]=0;continue;}if(data[i*4+3]){let x=i%w,y=Math.floor(i/w);left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom);}}
 const pipeline=sharp(data,{raw:info});return (trim?pipeline.extract({left,top,width:right-left+1,height:bottom-top+1}):pipeline).png().toBuffer();
}
async function maskRect(buf,points,scale=1){
 const m=await sharp(buf).metadata();
 const mask=Buffer.from('<svg width="'+m.width+'" height="'+m.height+'"><polygon points="'+points.map(([x,y])=>[Math.round(x*scale),Math.round(y*scale)].join(',')).join(' ')+'" fill="white"/></svg>');
 return sharp(buf).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
}
async function compose(actor,width,height,parts){
 const s=scales[actor],W=Math.round(width*s),H=Math.round(height*s),over=[];
 for(const [input,x,y] of parts){const left=Math.round(x*s),top=Math.round(y*s),m=await sharp(input).metadata();
  let l=Math.max(0,-left),t=Math.max(0,-top),w=Math.min(m.width-l,W-Math.max(0,left)),h=Math.min(m.height-t,H-Math.max(0,top));if(w<=0||h<=0)continue;
  const fitted=l||t||w!==m.width||h!==m.height?await sharp(input).extract({left:l,top:t,width:w,height:h}).png().toBuffer():input;
  over.push({input:fitted,left:Math.max(0,left),top:Math.max(0,top)});
 }
 return sharp({create:{width:W,height:H,channels:4,background:'#00000000'}}).composite(over).png().toBuffer();
}
function score(a,b,x,y,step=5){
 let sum=0,n=0;
 for(let dy=2;dy<b.info.height-2;dy+=step)for(let dx=2;dx<b.info.width-2;dx+=step){const p=(dy*b.info.width+dx)*4;if(b.data[p+3]<190)continue;const q=pxy(a,x+dx,y+dy);if(q===null||a.data[q+3]<150){sum+=190;n++;continue;}
  let d=0;for(let k=0;k<3;k++)d+=Math.abs(b.data[p+k]-a.data[q+k]);sum+=Math.min(190,d);n++;}
 return sum/Math.max(1,n);
}
async function overlayPatch(body,patch,region,feather=8,label=''){
 const a=await raw(body),b=await raw(patch);let best={x:0,y:0,s:Infinity};
 const [xmin,ymin,xmax,ymax]=region??[0,0,a.info.width-b.info.width,Math.floor(a.info.height*.48)];
 for(let y=Math.max(0,ymin);y<=Math.min(ymax,a.info.height-b.info.height);y+=4)for(let x=Math.max(0,xmin);x<=Math.min(xmax,a.info.width-b.info.width);x+=4){let s=score(a,b,x,y,6);if(s<best.s)best={x,y,s};}
 const center=best;for(let y=Math.max(0,center.y-5);y<=Math.min(a.info.height-b.info.height,center.y+5);y++)for(let x=Math.max(0,center.x-5);x<=Math.min(a.info.width-b.info.width,center.x+5);x++){const s=score(a,b,x,y,3);if(s<best.s)best={x,y,s};}
 if(label)console.log(label,best);
 if(feather){
  for(let y=0;y<b.info.height;y++)for(let x=0;x<b.info.width;x++){const k=(y*b.info.width+x)*4+3;const f=Math.min(1,x/feather,(b.info.width-1-x)/feather,y/feather,(b.info.height-1-y)/feather);b.data[k]=Math.round(b.data[k]*f);}
  patch=await sharp(b.data,{raw:b.info}).png().toBuffer();
 }
 return sharp(body).composite([{input:patch,left:best.x,top:best.y}]).png().toBuffer();
}
// Existing rasters are sampled only to find placement of a PC fragment. Their
// pixels are never included in any output image.
async function locate(actor,fragment,guide,height,region){
 const s=scales[actor],g=await raw(await sharp(guideRoot+guide).resize({height:Math.round(height)}).png().toBuffer());
 const f=await raw(await sharp(fragment).resize({width:Math.round((await sharp(fragment).metadata()).width/s)}).png().toBuffer());
 let best={x:0,y:0,s:Infinity};let [x0,y0,x1,y1]=region??[-Math.round(f.info.width*.25),-Math.round(f.info.height*.12),g.info.width, g.info.height];
 for(let y=y0;y<=y1;y+=2)for(let x=x0;x<=x1;x+=2){let v=score(g,f,x,y,3);if(v<best.s)best={x,y,s:v};}
 const c=best;for(let y=c.y-3;y<=c.y+3;y++)for(let x=c.x-3;x<=c.x+3;x++){let v=score(g,f,x,y,2);if(v<best.s)best={x,y,s:v};}
 console.log('guide',guide,best,'fragment',f.info.width,f.info.height,'canvas',g.info.width,g.info.height);
 return {x:best.x,y:best.y,w:g.info.width,h:g.info.height};
}
// Reconnect only enclosed atlas-assembly gaps in Edgeworth's sleeve. Copy
// actual neighboring source pixels rather than synthesizing any new artwork.
async function repairSleeve(buf) {
  const {data,info}=await raw(buf),w=info.width,h=info.height,n=w*h;
  const seen=new Uint8Array(n),queue=new Int32Array(n);
  let repaired=0;
  for(let y0=470;y0<Math.min(780,h);y0++) for(let x0=0;x0<Math.min(220,w);x0++){
    const first=y0*w+x0;if(seen[first]||data[first*4+3]>=96)continue;
    let count=1;queue[0]=first;seen[first]=1;let boundary=false;
    for(let q=0;q<count;q++){
      const p=queue[q],x=p%w,y=Math.floor(p/w);
      if(x===0||x===w-1||y===0||y===h-1||x>=230||y<455||y>=790){boundary=true;continue;}
      for(const k of [p-1,p+1,p-w,p+w])if(!seen[k]&&data[k*4+3]<96){seen[k]=1;queue[count++]=k;}
    }
    if(boundary||count>21000)continue;
    for(let q=0;q<count;q++){
      const p=queue[q],x=p%w,y=Math.floor(p/w);
      let nearest=-1,best=Infinity;
      for(let r=1;r<190&&nearest<0;r++){
        for(const [xx,yy] of [[x-r,y],[x+r,y],[x,y-r],[x,y+r]]){
          if(xx<0||xx>=w||yy<0||yy>=h)continue;const k=(yy*w+xx)*4;
          if(data[k+3]>230&&data[k]>data[k+1]+20&&data[k]>data[k+2]+8&&data[k+2]>data[k+1]+5&&r<best){nearest=k;best=r;}
        }
      }
      if(nearest>=0){for(let c=0;c<4;c++)data[p*4+c]=data[nearest+c];repaired++;}
    }
  }
  console.log("PC sleeve seam pixels repaired:",repaired);
  return sharp(data,{raw:info}).png().toBuffer();
}
const variants=new Map();
async function add(name,buf){variants.set(name,buf);return buf;}
const get=n=>variants.get(n);

// Full Phoenix poses, directly cropped from the PC sheet.
const pIdle=await add('p-idle',await clean(await crop('p',[[75,0],[241,0],[241,289],[0,289],[0,112],[80,98]]),false));
const pConf=await add('p-conf',await clean(await crop('p',[[449,0],[705,0],[705,326],[393,326],[390,107],[447,104]]),false));
const pDesk=await add('p-desk',await clean(await crop('p',[[978,675],[1224,675],[1224,777],[1285,777],[1285,919],[947,919],[947,754],[979,754]]),false));
const pEvidence=await add('p-evidence',await clean(await crop('p',[[390,330],[652,330],[652,595],[345,595],[345,421],[389,420]]),false));
const pNervous=await add('p-nervous',await clean(await rect('p',958,0,1152,250)));
await add('p-shock',await clean(await crop('p',[[280,637],[544,637],[544,938],[248,938],[248,746]])));
await add('p-clutch',await clean(await rect('p',651,729,919,937)));
await add('p-down',await clean(await crop('p',[[106,655],[221,655],[247,739],[248,938],[0,938],[0,729],[105,729]])));
const pEmb=await add('p-emb',await clean(await crop('p',[[946,390],[1158,390],[1158,651],[824,651],[824,448],[946,448]])));
await add('p-bent',await clean(await crop('p',[[1345,115],[1470,115],[1474,205],[1575,205],[1575,378],[1262,378],[1262,244],[1333,205]])));
await add('p-emb-open',await overlayPatch(pEmb,await rect('p',1164,386,1211,427),undefined,7,'emb mouth'));
await add('p-emb-small',await overlayPatch(pEmb,await rect('p',1164,428,1222,450),undefined,6,'emb small'));
await add('p-emb-grin',await overlayPatch(pEmb,await rect('p',1164,451,1223,491),undefined,7,'emb grin'));
await add('p-nervous-open',await overlayPatch(pNervous,await rect('p',1259,42,1318,84),undefined,8,'nervous mouth'));
await add('p-nervous-tight',await overlayPatch(pNervous,await rect('p',1220,90,1282,181),undefined,9,'nervous grimace'));
// Think body is a split atlas: idle left half, genuine thinking head/raised hand,
// matching lower torso and sleeve. The guide selects the relative anchor.
const pThinkLeft=await maskRect(pIdle,[[0,89],[147,89],[147,289],[0,289]],scales.p);
const pThinkRight=await clean(await crop('p',[[249,0],[388,0],[389,289],[283,289],[283,99],[241,99],[241,35]]),false);
let pThink=await compose('p',251,289,[[pThinkLeft,0,0],[pThinkRight,101.6,0]]);
await add('p-think',await clean(pThink));
await add('p-think-open',await overlayPatch(get('p-think'),await rect('p',242,174,263,185),[530,175,690,335],4,'thinking mouth'));
await add('p-think-small',await overlayPatch(get('p-think'),await rect('p',242,186,263,196),[530,175,690,335],4,'thinking small'));
await add('p-think-blink',await overlayPatch(get('p-think'),await rect('p',241,111,252,121),[540,100,685,220],3,'thinking blink'));
// The raised-hand desk-slam transition uses the authentic separate torso/arms
// and head from the adjacent desk pose.
const raised=await clean(await crop('p',[[1280,675],[1400,675],[1479,700],[1500,742],[1500,781],[1361,781],[1361,851],[1224,851],[1224,701],[1275,701]]),false);
const deskHead=await clean(await crop('p',[[1092,675],[1195,675],[1195,749],[1168,768],[1090,768],[1068,749],[1068,724]]),false);
const dh=await locate('p',deskHead,'attorney-a/desk_slam/000.webp',244,[70,-12,165,30]);const rh=await locate('p',raised,'attorney-a/desk_slam/000.webp',244,[-12,30,40,90]);
const deskRaised=await compose('p',Math.max(dh.w,300),244,[[raised,rh.x,rh.y],[deskHead,dh.x,dh.y]]);
await add('p-desk-raised',await clean(deskRaised));
const raisedBase=get('p-desk-raised'),raisedMeta=await sharp(raisedBase).metadata(),deskMeta=await sharp(pDesk).metadata();
const center=await maskRect(pDesk,[[130,0],[245,0],[245,91],[211,117],[184,174],[183,244],[130,244],[130,182],[109,140],[120,96]],scales.p);
const centerCrop=await sharp(center).extract({left:0,top:0,width:Math.min(deskMeta.width,raisedMeta.width),height:Math.min(deskMeta.height,raisedMeta.height)}).png().toBuffer();
const raisedBack=await maskRect(raisedBase,[[0,0],[135,0],[135,91],[276,91],[276,239],[0,239]],scales.p);
await add('p-desk-raised-fixed',await sharp(raisedBack).composite([{input:centerCrop,left:0,top:0}]).png().toBuffer());
const paperGesture=await clean(await crop('p',[[652,397],[817,397],[817,505],[652,505]]),false);
const pg=await locate('p',paperGesture,'attorney-a/evidence/000.webp',265,[90,55,165,135]);
const evMasked=await maskRect(pEvidence,[[0,0],[307,0],[307,65],[154,65],[154,155],[307,155],[307,265],[0,265]],scales.p);
await add('p-evidence-horizontal',await clean(await compose('p',Math.max(pg.w,307),265,[[evMasked,0,0],[paperGesture,pg.x,pg.y]])));
// Coffee cup pose is the confident left torso plus the actual head/cup/right sleeve.
const confLeft=await maskRect(pConf,[[0,0],[257,0],[257,119],[229,119],[229,326],[0,326]],scales.p);
const cupArm=await clean(await crop('p',[[791,119],[821,119],[949,149],[949,244],[819,327],[791,327]]),false);
await add('p-coffee',await clean(await compose('p',387,326,[[confLeft,0,0],[cupArm,226,119]])));
await add('p-coffee-open',await overlayPatch(get('p-coffee'),await rect('p',389,16,440,59),undefined,8,'coffee mouth'));
const drink=await clean(await crop('p',[[1227,389],[1340,389],[1478,461],[1481,582],[1254,582],[1254,478],[1227,470]]),false);
const drinkBody=await maskRect(pConf,[[0,88],[235,88],[235,326],[0,326]],scales.p);
await add('p-coffee-drink',await clean(await compose('p',399,326,[[drinkBody,0,0],[drink,145,0]])));
// The spill effect comprises a genuine brown-coated face/cup and two eye tiles.
const spillHead=await crop('p',[[955,249],[1095,249],[1095,330],[1059,330],[1059,390],[1005,390],[1005,340],[957,340]]);
const spLoc=await locate('p',spillHead,'attorney-a/coffee_spill/000.webp',270,[45,-2,105,22]);
let spill=await compose('p',Math.max(spLoc.w,195),270,[[pNervous,0,20],[spillHead,spLoc.x,spLoc.y]]);
const eyes=await rect('p',968,346,1002,366);
const eyeLoc=await locate('p',eyes,'attorney-a/coffee_spill/000.webp',270,[85,38,150,92]);
await add('p-spill-eyes',await clean(await compose('p',Math.max(spLoc.w,195),270,[[spill,0,0],[eyes,eyeLoc.x,eyeLoc.y]])));
await add('p-spill',await clean(spill));
// Original hair clump tiles. Guide coordinates preserve the authored movement.
async function isolateHair(buf){const r=await raw(buf);for(let i=0;i<r.data.length;i+=4){const a=r.data[i],b=r.data[i+1],c=r.data[i+2],max=Math.max(a,b,c),min=Math.min(a,b,c);if(max>213 || (max-min>28 && (max>90||a>b+20)))r.data[i+3]=0;}return clean(await sharp(r.data,{raw:r.info}).png().toBuffer());}
const hair=await isolateHair(await crop('p',[[70,371],[136,371],[136,446],[70,446]]));
const hair2=await isolateHair(await crop('p',[[0,374],[68,374],[68,435],[0,435]]));
for(const idx of [1,3,4,5,6,7]){
 const f=idx===3||idx===5||idx===7?hair2:hair;
 const q={1:[120,269],3:[141,152],4:[135,207],5:[132,48],6:[138,92],7:[132,48]}[idx];
 await add('p-hair-'+idx,await clean(await compose('p',241,289,[[pIdle,0,0],[f,q[0],q[1]]]),true,600));
}

// Edgeworth's complete native poses and split atlas fragments.
const eIdle=await add('e-idle',await clean(await crop('e',[[42,0],[158,0],[161,118],[242,120],[242,339],[0,339],[0,155],[42,155]]),false));
const eNervous=await add('e-nervous',await clean(await crop('e',[[1444,339],[1557,339],[1565,379],[1779,379],[1779,587],[1406,587],[1406,432]])));
await add('e-shock',await clean(await crop('e',[[930,605],[1094,605],[1094,724],[1199,724],[1199,938],[897,938],[897,740],[928,720]])));
await add('e-surprise',await clean(await crop('e',[[601,599],[776,599],[776,731],[841,730],[841,939],[602,939]])));
await add('e-bow',await clean(await crop('e',[[1379,949],[1565,949],[1605,978],[1699,1050],[1705,1182],[1355,1182],[1355,1050]])));
await add('e-concede',await clean(await crop('e',[[1480,598],[1605,598],[1605,700],[1700,719],[1775,913],[1704,917],[1480,917],[1480,716]])));
const eThink=await clean(await crop('e',[[292,0],[435,0],[435,150],[340,150],[340,300],[244,300],[244,116],[288,101]]),false);
const etLoc=await locate('e',eThink,'attorney-b/thinking/000.webp',339,[-6,-8,65,35]);
const eThinkTorso=await maskRect(eIdle,[[0,115],[242,115],[242,339],[0,339]],scales.e);
const elbowRaw=await raw(await crop('e',[[1038,0],[1107,0],[1107,112],[1038,112]]));for(let i=0;i<elbowRaw.data.length;i+=4){const [r,g,b]=elbowRaw.data.subarray(i,i+3);if((r>150&&g>110&&g>b+10)||(r>175&&g>175&&b>175))elbowRaw.data[i+3]=0;}const elbow=await clean(await sharp(elbowRaw.data,{raw:elbowRaw.info}).png().toBuffer(),false);
await add('e-thinking',await repairSleeve(await clean(await compose('e',Math.max(etLoc.w,320),339,[[eThinkTorso,103,0],[eThink,67,0],[elbow,0,180]]))));
await add('e-thinking-open',await overlayPatch(get('e-thinking'),await rect('e',503,185,584,242),undefined,8,'e think open'));
await add('e-thinking-small',await overlayPatch(get('e-thinking'),await rect('e',503,244,584,302),undefined,8,'e think small'));
const evidence=await clean(await crop('e',[[260,320],[327,320],[344,407],[377,407],[377,563],[260,563]]),false);
const evidenceLoc=await locate('e',evidence,'attorney-b/evidence/000.webp',339,[-4,55,100,145]);
const eIdleLoc=await locate('e',eIdle,'attorney-b/evidence/000.webp',339,[30,-5,115,10]);
await add('e-evidence',await clean(await compose('e',Math.max(evidenceLoc.w,340),339,[[eIdle,eIdleLoc.x,eIdleLoc.y],[evidence,evidenceLoc.x,evidenceLoc.y]])));
await add('e-evidence-open',await overlayPatch(get('e-evidence'),await rect('e',178,0,245,53),undefined,6,'e evidence open'));
const ed=await clean(await crop('e',[[1282,0],[1440,0],[1440,80],[1503,81],[1503,337],[1200,337],[1200,80],[1280,80]]),false);
const edHand=await clean(await crop('e',[[1287,443],[1353,443],[1353,508],[1387,513],[1387,550],[1287,550]]),false);
const edLoc=await locate('e',ed,'attorney-b/desk_talk/000.webp',339,[10,-5,75,12]);
await add('e-desk',await clean(await compose('e',Math.max(edLoc.w,365),344,[[ed,70,0],[edHand,14,232]]),true,1000));
await add('e-desk-open',await overlayPatch(get('e-desk'),await rect('e',1199,486,1278,542),undefined,8,'e desk mouth'));
const raisedEdge=await clean(await crop('e',[[1540,8],[1730,8],[1770,75],[1770,228],[1540,228],[1540,40]]),false);
const edr=await locate('e',raisedEdge,'attorney-b/desk_slam/000.webp',339,[0,75,95,130]);
const edTorso=await maskRect(ed,[[0,0],[303,0],[303,337],[106,337],[106,155],[0,155]],scales.e);
await add('e-desk-raised',await clean(await compose('e',Math.max(edr.w,360),339,[[edTorso,70,0],[raisedEdge,edr.x,edr.y]])));
await add('e-nervous-open',await overlayPatch(eNervous,await rect('e',1200,486,1279,542),undefined,7,'e nervous mouth'));
await add('e-nervous-small',await overlayPatch(eNervous,await rect('e',1200,542,1278,581),undefined,7,'e nervous small'));

// Grey-bearded Judge only. The source lower robe is shared across grey heads;
// no blond-judge tile is present in any of these crops.
const jHead=await crop('j',[[0,0],[248,0],[296,69],[298,151],[310,213],[316,266],[324,320],[327,540],[0,540]]);
const jTorso=await crop('j',[[273,1296],[585,1296],[585,1340],[705,1410],[831,1462],[831,1728],[0,1728],[0,1474],[108,1404],[241,1350],[273,1320]]);
const feather=Buffer.from('<svg width="327" height="540"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".63" stop-color="white"/><stop offset=".77" stop-color="white" stop-opacity="0"/></linearGradient></defs><rect width="327" height="540" fill="url(#g)"/></svg>');
const soft=await sharp(jHead).composite([{input:feather,blend:'dest-in'}]).png().toBuffer();
const judge=await add('j-neutral',await compose('j',831,762,[[jTorso,0,330],[soft,270,0]]));
// The full grey side-view head and robe are available as separate atlas tiles.
// Match to their original head anchoring without retaining a center face behind.
const leftShape=await crop('j',[[1124,674],[1356,674],[1397,810],[1405,1029],[1365,1098],[1310,1145],[1270,1174],[1200,1142],[1130,1094],[1080,1030],[1080,858],[1110,858]]);
const rightShape=await crop('j',[[1450,674],[1680,674],[1727,810],[1727,1029],[1680,1094],[1605,1144],[1550,1174],[1490,1142],[1410,1092],[1407,1030],[1407,853],[1440,853]]);
await add('j-left',await clean(await compose('j',831,762,[[jTorso,0,330],[leftShape,265,51]]),false));
await add('j-right',await clean(await compose('j',831,762,[[jTorso,0,330],[rightShape,268,51]]),false));
const jEyes=await rect('j',332,378,530,485);
const jMouth=await rect('j',220,620,431,806);
await add('j-surprise',await overlayPatch(judge,jEyes,[300,75,370,140],5,'j surprise eyes'));
await add('j-surprise-mouth',await overlayPatch(get('j-surprise'),jMouth,[300,190,365,280],8,'j surprise mouth'));
const jWide=await rect('j',338,486,530,539);
await add('j-surprise-wide',await overlayPatch(get('j-surprise-mouth'),jWide,[300,102,370,190],4,'j half-open eyes'));
await add('j-surprise-closed',await overlayPatch(get('j-surprise-mouth'),await rect('j',0,540,209,595),[313,145,340,179],3,'j closed eyes'));

// Review board, all variants contain only source-atlas pixels.
const cells=[];let n=0;
for(const [name,buf] of variants){
 fs.writeFileSync(out+name+'.png',buf);
 const x=n%7*200,y=Math.floor(n/7)*200;n++;
 cells.push({input:await sharp(buf).resize(188,174,{fit:'contain',background:'#667584'}).flatten({background:'#667584'}).png().toBuffer(),left:x+6,top:y},{input:Buffer.from('<svg width="200" height="25"><text x="5" y="16" font-size="13" fill="white">'+name+'</text></svg>'),left:x,top:y+174});
}
await sharp({create:{width:1400,height:Math.ceil(n/7)*200,channels:4,background:'#182732'}}).composite(cells).png().toFile(out+'variants.png');
console.log('Created',n,'PC-only source variants');

if (process.argv.includes('--apply')) {
  await installPcFrames(variants, sources);
  execFileSync(process.execPath, [fileURLToPath(new URL('./register-dialogue-frames.mjs', import.meta.url)), pPath, ePath], { stdio: 'inherit' });
  // Registration writes the base origins and provenance used by the gesture pass.
  const { installReactions } = await import('./pc-reactions.mjs');
  await installReactions({ "attorney-a": pPath, "attorney-b": ePath, judge: jPath });
}
