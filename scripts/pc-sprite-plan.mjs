import fs from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";

const root="public/assets/pc/characters/";
const guide="courtroom-pc-update/public/assets/pc/characters/";
const url="/assets/pc/characters/";
const plan=new Map();
const actorA="attorney-a",actorB="attorney-b";
function group(actor,clip,variants,reference=clip+"/000.webp",start=0){
  for(let i=0;i<variants.length;i++)if(variants[i]){
    const file=actor+"/"+clip+"/"+String(i+start).padStart(3,"0")+".webp";
    plan.set(file,{pose:variants[i],reference:actor+"/"+reference});
  }
}
function reuseVerified(actor,clip,index,source){
  const file=actor+"/"+clip+"/"+String(index).padStart(3,"0")+".webp";
  plan.set(file,{existing:actor+"/"+source});
}

// Every original file remains addressable; frame lists, durations, and loops
// are unchanged. Neutral holds replace only unverified atlas transitions.
group(actorA,"thinking",["p-think","p-think","p-think"]);
group(actorA,"thinking_talk",["p-think","p-think-small","p-think","p-think-small","p-think","p-think-small"],"thinking/000.webp");
group(actorA,"objection",["p-bent"]);
group(actorA,"desk_slam",["p-desk-raised-fixed"],"desk_slam/000.webp");
group(actorA,"evidence",["p-evidence-horizontal",null,"p-evidence-horizontal"],"evidence/001.webp");
group(actorA,"nervous",["p-nervous-tight","p-nervous-tight","p-nervous","p-nervous-tight","p-nervous","p-nervous-tight"],"nervous/000.webp");
group(actorA,"shocked",["p-nervous-open","p-nervous-open","p-clutch"],"shocked/000.webp");
plan.get(actorA+"/shocked/002.webp").reference=actorA+"/shocked/002.webp";
group(actorA,"concede",[null,"p-down","p-down","p-down","p-down"],"concede/001.webp");
reuseVerified(actorA,"concede",0,"idle/000.webp");
group(actorA,"embarrassed",["p-emb-grin","p-emb","p-emb","p-emb-grin","p-emb"],"embarrassed/000.webp");
group(actorA,"embarrassed_talk",["p-emb-open","p-emb-grin","p-emb-open"],"embarrassed/000.webp",1);
group(actorA,"coffee",["p-coffee","p-coffee-open","p-coffee","p-coffee"],"coffee/000.webp");
group(actorA,"coffee_spill",["p-spill-eyes","p-spill-eyes","p-spill-eyes","p-spill-eyes","p-spill","p-spill","p-spill","p-spill"],"coffee_spill/000.webp");
group(actorA,"hair_reaction",[null,"p-hair-1",null,"p-hair-3","p-hair-4","p-hair-5","p-hair-6","p-hair-7"],"idle/000.webp");
for(const index of [0,2,8])reuseVerified(actorA,"hair_reaction",index,"idle/000.webp");

group(actorB,"thinking",["e-thinking","e-thinking","e-thinking","e-thinking"]);
group(actorB,"thinking_talk",["e-thinking","e-thinking-open","e-thinking-small","e-thinking-open","e-thinking","e-thinking-small"],"thinking/000.webp");
group(actorB,"desk_slam",["e-desk-raised","e-desk-raised","e-desk"],"desk_slam/000.webp");
plan.get(actorB+"/desk_slam/002.webp").reference=actorB+"/desk_talk/000.webp";
group(actorB,"desk_talk",["e-desk","e-desk-open","e-desk","e-desk-open","e-desk"],"desk_talk/000.webp");
group(actorB,"evidence",["e-evidence","e-evidence-open"]);
group(actorB,"evidence_talk",["e-evidence"],"evidence/000.webp",2);
group(actorB,"nervous",["e-nervous","e-nervous-open","e-nervous-small"]);
group(actorB,"shocked",["e-surprise","e-shock"]);
plan.get(actorB+"/shocked/000.webp").reference=actorB+"/idle/000.webp";
plan.get(actorB+"/shocked/001.webp").reference=actorB+"/shocked/001.webp";
reuseVerified(actorB,"concede",0,"confident/000.webp");
group(actorB,"concede",[null,"e-bow"],"concede/001.webp");

for(const [file,pose] of Object.entries({
  r04_c07:"j-left",r05_c01:"j-right",r07_c07:"j-neutral",r07_c08:"j-surprise-closed",r08_c01:"j-surprise-wide",r08_c02:"j-surprise-mouth",
}))plan.set("judge/frames/"+file+".webp",{pose,reference:"judge/frames/r01_c02.webp"});

export const substitutions=[
 {"actor":"Phoenix","clips":["desk_slam","desk_talk"],"frames":"desk_slam/001–002 and desk_talk hand intervals","substitution":"Actual planted-hands desk pose with verified mouth variants; hold that pose through unverified tiny hand shifts.","reason":"The isolated intermediate hand geometry could not be matched with a verified placement."},
 {"actor":"Phoenix","clips":["evidence_talk"],"frames":"000–001","substitution":"Actual vertical paper/hand pose with verified neutral/open mouth; horizontal guide gesture is used in the evidence clip.","reason":"The simultaneous horizontal hand gesture and talking facial tile were not verified as a full combined pose."},
 {"actor":"Edgeworth","clips":["point_idle","point_talk","objection"],"frames":"Neutral point/blink intervals","substitution":"Authentic PC pointing hand with neutral and verified mouth tiles; repeat the nearest neutral expression.","reason":"The guide's minor blink transitions are not available as verified complete joins."},
 {"actor":"Edgeworth","clips":["confident"],"frames":"000–002","substitution":"Hold the authentic open-eyed, open-palms smirk.","reason":"The alternate closed-eye holds are simplified to the verified full PC head."},
 {actor:"Phoenix",clips:["thinking","thinking_talk"],frames:"thinking/001–002; thinking_talk mouth/eye intervals",substitution:"Authentic chin-in-hand PC pose and verified small-mouth patch; repeat the closest neutral pose at blink/large-mouth intervals.",reason:"The packed blink/large-mouth and hand tiles could not be joined with a verified facial alignment."},
 {actor:"Phoenix",clips:["concede"],frames:"001–004",substitution:"Full authentic downcast PC standing pose (eyes shut).",reason:"The guide uses multiple bowed-head/torso transitions; a complete aligned equivalent for each transitional head is not available."},
 {actor:"Phoenix",clips:["embarrassed","embarrassed_talk"],frames:"001–004 and mouth intervals",substitution:"Authentic hand-behind-head neutral, grin and open-mouth variants; repeat the nearest expression.",reason:"Some isolated blink/half-mouth tiles have no verified fit."},
 {actor:"Phoenix",clips:["coffee"],frames:"003",substitution:"Authentic mug-held pose instead of the drinking transition.",reason:"The drinking upper-body atlas tile has no verified full lower-torso join."},
 {actor:"Phoenix",clips:["coffee_spill"],frames:"000–007",substitution:"Reconstructed PC spill/cup tile with the original open-eye tile and eyeless blink variation.",reason:"Individual drip and intermediate eye expressions are simplified; timing is unchanged."},
 {actor:"Phoenix",clips:["hair_reaction"],frames:"001, 003–007",substitution:"Isolated authentic PC hair clumps at the guide's approximate rise/fall positions.",reason:"The old guide's temporary hair/face overlay layout is not available as complete PC frames."},
 {actor:"Edgeworth",clips:["thinking"],frames:"001–003",substitution:"Hold the authentic finger-at-temple pose; the talking clip uses separate verified facial patches.",reason:"No verified alternate blink/eye geometry for every guide interval."},
 {actor:"Edgeworth",clips:["desk_slam"],frames:"001",substitution:"Repeat the authentic raised-fist frame before the planted-hand frame.",reason:"The isolated open-palm transition cannot be joined cleanly to the raised sleeve."},
 {actor:"Edgeworth",clips:["shocked"],frames:"000",substitution:"Authentic wide-eyed standing PC reaction, followed by the gritted-teeth recoil pose.",reason:"The full extended-arm shouting transition has no verified complete PC assembly."},
 {actor:"Edgeworth",clips:["concede"],frames:"000",substitution:"Authentic confident open-palms gesture before the actual bowed concession.",reason:"The isolated extended-palm/conceding arm cannot be matched cleanly to the head and torso."},
 {actor:"Judge (grey beard)",clips:["approve","approve_talk","reject","reject_talk","verdict","verdict_talk"],frames:"Specialized ruling intervals",substitution:"Actual grey-bearded neutral, blink and mouth variants.",reason:"The grey-bearded atlas does not provide distinct complete gesture frames for every guide ruling."},
];
export function framePlan(){return new Map(plan);}

export async function installPcFrames(variants,sourcePaths){
  const current=JSON.parse(fs.readFileSync(root+"native-pc-frames.json","utf8"));
  const sourceOrigins=JSON.parse(fs.readFileSync(guide+"origins.json","utf8"));
  const origins=JSON.parse(fs.readFileSync(root+"origins.json","utf8"));
  const manifest=JSON.parse(fs.readFileSync(root+"animations.json","utf8"));
  const all=[...new Set(Object.values(manifest).flatMap(clips=>Object.values(clips).flatMap(c=>c.frames)))].sort();
  const retained=all.filter(frame=>!plan.has(frame));
  // The retained 60 frames were already rebuilt from these same three original
  // PC atlases in the preceding revision, and are never taken from the guides.
  for(const frame of retained)if(!current.frames.includes(frame)||!fs.existsSync(root+frame))throw Error("Missing verified native frame: "+frame);
  for(const frame of plan.keys())if(!all.includes(frame))throw Error("Unexpected planned frame: "+frame);
  for(const [frame,entry] of plan){
    if(entry.existing){
      if(!retained.includes(entry.existing))throw Error("Not a previously verified PC-native source: "+entry.existing);
      fs.copyFileSync(root+entry.existing,root+frame);
      origins[url+frame]=[...origins[url+entry.existing]];
      continue;
    }
    const image=variants.get(entry.pose);
    if(!image)throw Error("No reconstructed PC source pose: "+entry.pose);
    const {width:oldWidth,height:oldHeight}=await sharp(guide+entry.reference).metadata();
    const [left,top]=sourceOrigins[url+entry.reference];
    const bytes=await sharp(image).resize({height:oldHeight*2}).webp({quality:95,alphaQuality:100}).toBuffer();
    const {width:width}=await sharp(bytes).metadata();
    fs.writeFileSync(root+frame,bytes);
    origins[url+frame]=[Math.max(0,Math.round(left+(oldWidth-width/2)/2)),top,2];
  }
  const sources=Object.entries(sourcePaths).map(([actor,filename])=>({actor:actor==="p"?"Phoenix":actor==="e"?"Edgeworth":"Grey-bearded Judge",file:filename.split(/[\\/]/u).at(-1),sha256:createHash("sha256").update(fs.readFileSync(filename)).digest("hex")}));
  const provenance=all.map(frame=>({file:frame,source:frame.startsWith("attorney-a")?"Phoenix":frame.startsWith("attorney-b")?"Edgeworth":"Grey-bearded Judge",pose:plan.get(frame)?.pose??plan.get(frame)?.existing??"previously verified PC atlas reconstruction",sha256:createHash("sha256").update(fs.readFileSync(root+frame)).digest("hex")}));
  fs.writeFileSync(root+"origins.json",JSON.stringify(origins,null,2)+"\n");
  fs.writeFileSync(root+"native-pc-frames.json",JSON.stringify({description:"All runtime character sprites are made exclusively from supplied PC atlas pixels. The original frame rasters are used only as placement/timing guides, never as texture sources. Alpha masking and resampling retain the original character artwork.",sources,frames:all,provenance},null,2)+"\n");
  fs.writeFileSync(root+"pose-substitutions.json",JSON.stringify({policy:"Keep all 51 named clips, every source manifest frame reference, duration, and loop setting. Only verified native PC artwork is rendered. Repeated or substitute frames are explicitly listed.",substitutions},null,2)+"\n");
  const report=JSON.parse(fs.readFileSync("public/assets/pc/asset-report.json","utf8"));
  report.nativePcFrames=all.length;
  report.newlyRebuiltPcFrames=plan.size;
  report.legacyRenderedFrames=0;
  report.warnings=["All "+all.length+" runtime character images are PC-atlas-derived; no legacy/mobile character pixel is rendered.","Some packed intermediate expressions/gestures use the nearest verified PC equivalent. See characters/pose-substitutions.json."];
  fs.writeFileSync("public/assets/pc/asset-report.json",JSON.stringify(report,null,2)+"\n");
  console.log("Installed",plan.size,"additional PC-native frames; retained",retained.length,"already-native frames; total",all.length);
}
