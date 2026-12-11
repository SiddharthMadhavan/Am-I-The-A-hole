// Reuse the supplied extracted frames, not the original sheets. Corrections
// are limited to very small enclosed alpha holes in Edgeworth's silhouette.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
const input = "assets/courtroom-complete-hd";
const output = "public/assets";
const manifest = JSON.parse(await fs.readFile(path.join(input, "animations.json"), "utf8"));
const report = { clips: 0, frameReferences: 0, uniqueFrames: 0, repairedPixels: 0, mattePixels: 0, warnings: [] };
const copy = async (source, dest) => {
  const target = path.join(output, dest);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(source, target);
};
async function repair(source, target) {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width:w, height:h } = info;
  const visited = new Uint8Array(w*h);
  for(let i=0;i<w*h;i++){
    if(visited[i] || data[i*4+3]>28) continue;
    const q=[i]; visited[i]=1; let edge=false;
    for(let k=0;k<q.length;k++){
      const p=q[k],x=p%w,y=Math.floor(p/w);
      if(x===0||x===w-1||y===0||y===h-1) edge=true;
      for(const n of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]){
        if(n>=0&&!visited[n]&&data[n*4+3]<=28){visited[n]=1;q.push(n);}
      }
    }
    if(edge||q.length>8) continue;
    const colors=[];
    for(const p of q) for(const n of [p-1,p+1,p-w,p+w]) if(n>=0&&n<w*h&&data[n*4+3]>200) colors.push(n);
    if(colors.length<3) continue;
    for(const p of q){
      for(let c=0;c<3;c++) data[p*4+c]=Math.round(colors.reduce((sum,n)=>sum+data[n*4+c],0)/colors.length);
      data[p*4+3]=255;report.repairedPixels++;
    }
  }
  await fs.mkdir(path.dirname(target),{recursive:true});
  await sharp(data,{raw:{width:w,height:h,channels:4}}).png().toFile(target);
}
const seen=new Set();
for (const [actor, clips] of Object.entries(manifest)) {
  for(const [name,clip] of Object.entries(clips)){
    report.clips++;
    if(!clip.frames.length||clip.frames.length!==clip.durationMs.length||clip.durationMs.some(d=>!Number.isFinite(d)||d<16)) throw new Error("Invalid animation "+actor+"/"+name);
    for(const frame of clip.frames){
      report.frameReferences++;
      if(seen.has(frame)) continue;
      seen.add(frame);
      const source=path.join(input,frame), metadata=await sharp(source).metadata();
      if(metadata.width!==384||metadata.height!==240||!metadata.hasAlpha) throw new Error("Invalid frame dimensions or transparency: "+frame);
      if(actor==="attorney-b") await repair(source,path.join(output,"characters",frame));
      else await copy(source,path.join("characters",frame));
      report.uniqueFrames++;
    }
    delete clip.preview;
  }
}
const isGreen = (data,i) => data[i+1]>data[i]*1.04&&data[i+1]>data[i+2]*1.18;
// Remove only the green source-sheet matte from outer edges. Wood and gold
// pixels inside the environment remain exactly as supplied.
async function cleanMatte(name,kind) {
  const {data,info}=await sharp(path.join(input,"backgrounds",name)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const {width:w,height:h}=info;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(!isGreen(data,i))continue;
    if(kind==="foreground" && data[i+3]>0){data[i+3]=0;report.mattePixels++;}
    else if(kind==="background" && (x<4 || x>=w-4)){
      for(let offset=1;offset<=10;offset++){
        const candidate=x<4?x+offset:x-offset, from=(y*w+candidate)*4;
        if(candidate>=0&&candidate<w&&!isGreen(data,from)){
          for(let c=0;c<3;c++)data[i+c]=data[from+c];
          report.mattePixels++;break;
        }
      }
    }
  }
  const folder=kind==="background"?"backgrounds":kind;
  await fs.mkdir(path.join(output,folder),{recursive:true});
  await sharp(data,{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(output,folder,name));
}
for(const name of ["courtroom-panorama.png","judge-view.png","witness-view.png"]) await cleanMatte(name,"background");
await copy("assets/Screenshot-phoenixoffice.webp","backgrounds/office.webp");
for(const name of ["attorney-desk-left.png","attorney-desk-right.png","center-bench.png"]) await cleanMatte(name,"foreground");
// Judge's bench is embedded in the supplied judge view. Use its exact bottom
// crop as a matching foreground layer, aligned to the same background transform.
await sharp(path.join(output,"backgrounds/judge-view.png")).extract({left:0,top:123,width:246,height:40}).png().toFile(path.join(output,"foreground/judge-bench.png"));
const dirs=await fs.readdir("assets",{withFileTypes:true});
const effects=dirs.find(d=>d.isDirectory()&&d.name.includes("Exclamation")).name;
const gavel=dirs.find(d=>d.isDirectory()&&d.name.includes("Gavel Slam")).name;
for(const [source,target] of [["Objection.png","objection.png"],["Hold It.png","hold-it.png"],["Take That.png","take-that.png"]]) await copy(path.join("assets",effects,source),"effects/"+target);
for(const [source,target] of [["bg008.png","gavel-background.png"],["bg009.png","speed-lines.png"],["spr500.png","gavel.png"]]) await copy(path.join("assets",gavel,source),"effects/"+target);
const audio={
  "Phoenix - objection.mp3":"phoenix-objection.mp3","Phoenix - Hold it.mp3":"phoenix-hold-it.mp3","Phoenix - takethat.mp3":"phoenix-take-that.mp3",
  "Edgeworth - (English) objection.mp3":"edgeworth-objection.mp3","Edgeworth - Hold it.wav":"edgeworth-hold-it.wav","Edgeworth - Take that.wav":"edgeworth-take-that.wav","Edgeworth - Eureka.wav":"edgeworth-eureka.wav",
  "Phoenix Wright Ace Attorney OST - Trial 256KBPS.mp3":"trial-music.mp3","sfx-blipmale.wav":"blip.wav","sfx-deskslam.wav":"desk-slam.wav",
  "sfx-gallerycheer.wav":"gallery.wav","sfx-guilty.wav":"ruling.wav","sfx-realization.wav":"evidence.wav","sfx-selectblip.wav":"select.wav","sfx-selectblip2.wav":"select-2.wav","sfx-selectjingle.wav":"transition.wav","sfx-shock.wav":"shock.wav","sfx-shock2.wav":"shock-2.wav","sfx-smack.wav":"smack.wav","sfx-whoops.wav":"whoops.wav"
};
for(const [source,target] of Object.entries(audio)) await copy(path.join("assets",source),"audio/"+target);
await fs.writeFile(path.join(output,"characters/animations.json"),JSON.stringify(manifest,null,2));
report.warnings.push("The provided panorama contains intentionally motion-blurred intermediate regions; use the crisp ends for attorney shots.", "The judge's named poses and frame timings are approximations from the supplied manifest. No dedicated gavel pose is present.", "Phoenix intense_talk is a cropped face image and must use a dedicated close-up placement.", "Edgeworth's source is lower-resolution than Phoenix; small enclosed transparency holes were repaired, with the original unchanged.", "Green sheet-matte fringe was removed from the foreground objects and outer background edges.");
await fs.writeFile(path.join(output,"asset-report.json"),JSON.stringify(report,null,2));
console.log(report);
