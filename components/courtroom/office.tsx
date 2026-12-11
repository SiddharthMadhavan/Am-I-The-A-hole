"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { spareKeyPrologue } from "../../lib/courtroom/spare-key";
import { DialoguePanel, StageFrame, useCourtRuntime } from "./stage";

export default function OfficePreview() {
  const { runtime, state, canvasRef } = useCourtRuntime("office");
  const [showActor, setShowActor] = useState(false);
  const [x,setX]=useState(850),[y,setY]=useState(700),[scale,setScale]=useState(2.5);
  const update = (show=showActor, px=x, py=y, s=scale) => {
    runtime?.setDebugPlacement(show?{actor:"phoenix",placement:{x:px,y:py,scale:s},background:"office",foreground:"none",checker:false}:undefined);
  };
  const start = () => { if(!runtime)return;setShowActor(false);runtime.setDebugPlacement();void runtime.runScript(spareKeyPrologue,{reset:false,courtroomMusic:true}); };
  const scene = (to:"office"|"judge") => { if(!runtime)return;setShowActor(false);runtime.setDebugPlacement();void runtime.runScript([{type:"SCENE_CHANGE",payload:{scene:to==="office"?"office":"courtroom",to,duration:1100}}],{reset:false,courtroomMusic:true}); };
  return <div className="court-office"><header className="lab-header"><Link href="/courtroom"><ArrowLeft size={18}/> Courtroom</Link><div><span>DEVELOPMENT / 02</span><h1>Office environment</h1></div><Link href="/debug/assets">Asset playground ↗</Link></header>
    <StageFrame canvasRef={canvasRef} onAdvance={()=>runtime?.advance()}><div className="lab-stage-tag">{state.phase==="loading"?"PRELOADING "+Math.round(state.progress*100)+"%":state.perspective==="office"?"LAW OFFICE / ENVIRONMENT PREVIEW":"COURTROOM / TRANSITION COMPLETE"}</div><DialoguePanel view={state.dialogue}/></StageFrame>
    <div className="office-controls"><button className="court-gold" disabled={state.phase==="loading"} onClick={start}><Play size={18}/> Play office prologue</button><button className="court-outline" disabled={state.phase==="loading"} onClick={()=>scene("judge")}>Fade to courtroom</button><button className="court-outline" disabled={state.phase==="loading"} onClick={()=>scene("office")}><RotateCcw size={17}/> Return to office</button><button className="court-outline" onClick={()=>runtime?.advance()}>Advance dialogue</button>
      <label className="court-check"><input type="checkbox" checked={showActor} onChange={e=>{setShowActor(e.target.checked);update(e.target.checked);}}/> Preview character placement</label>
      {showActor&&<div className="office-placement">{[["X",x,setX,1280],["Y",y,setY,800],["Scale",scale,setScale,4]].map(([name,value,set,max])=><label key={String(name)}>{String(name)} <b>{String(value)}</b><input aria-label={"Office "+name} type="range" min={name==="Scale"?.5:0} max={Number(max)} step={name==="Scale"?.05:1} value={Number(value)} onChange={e=>{const v=Number(e.target.value);(set as (v:number)=>void)(v);update(true,name==="X"?v:x,name==="Y"?v:y,name==="Scale"?v:scale);}}/></label>)}</div>}
    </div>
  </div>;
}
