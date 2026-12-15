"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, FastForward, Maximize, MessageSquareText, Minimize, Pause, Play, RotateCcw, Settings2, ScrollText, Volume2, VolumeX, X, LogOut } from "lucide-react";
import { cast } from "../../lib/courtroom/assets";
import { spareKey, type PlayableCase } from "../../lib/courtroom/cases";
import type { CourtRuntime, CourtState } from "../../lib/courtroom/runtime";
import type { CourtAudio } from "../../lib/courtroom/audio";
import { DialoguePanel, EvidenceCard, RecordPanel, StageFrame, useCourtRuntime } from "./stage";
import OriginalConversation from "./original-conversation";

type Drawer = "record" | "conversation" | "history" | "settings" | null;
export function AudioControls({ runtime, state }: { runtime: CourtRuntime | null; state: CourtState }) {
  return <div className="court-audio-controls">
    {(["master", "dialogue", "effects", "music"] as const).map(key => <label key={key} className="court-slider"><span>{key === "effects" ? "Sound effects" : key[0].toUpperCase() + key.slice(1)} <b>{Math.round(state.audio[key] * 100)}%</b></span><input aria-label={key + " volume"} type="range" min="0" max="1" step=".01" value={state.audio[key]} onChange={e => runtime?.setAudio({ [key]: Number(e.target.value) })}/></label>)}
    <label className="court-check"><input type="checkbox" checked={state.audio.muted} onChange={e => runtime?.setAudio({ muted: e.target.checked })}/> Mute all audio</label>
    <label className="court-check"><input type="checkbox" checked={state.audio.musicOn} onChange={e => runtime?.setAudio({ musicOn: e.target.checked })}/> Background music</label>
  </div>;
}
export default function Trial({ currentCase = spareKey, onReturn, audio }: { currentCase?: PlayableCase; onReturn?: () => void; audio?: CourtAudio }) {
  const {runtime,state,canvasRef}=useCourtRuntime("judge", currentCase, audio);
  const exit = onReturn ? <button className="court-outline" onClick={onReturn}>Return to office</button> : <Link className="court-outline" href="/">Use your conversation</Link>;
  const episode = state.event === "EPISODE" && state.phase === "playing";
  const [drawer,setDrawer]=useState<Drawer>(null),[options,setOptions]=useState(false),[fullscreen,setFullscreen]=useState(false),[notice,setNotice]=useState("");
  const resumeOnClose=useRef(false),shellRef=useRef<HTMLDivElement>(null);
  const active=state.phase==="playing"||state.phase==="paused",initial=state.phase==="ready"||state.phase==="loading",paused=state.phase==="paused";
  const evidence=state.evidence.find(e=>e.id===state.shownEvidence);
  function closeDrawer(){setDrawer(null);if(resumeOnClose.current)runtime?.pause(false);resumeOnClose.current=false;}
  function openDrawer(kind:Drawer){setOptions(false);if(!drawer){resumeOnClose.current=state.phase==="playing";if(resumeOnClose.current)runtime?.pause(true);}setDrawer(kind);}
  function start(office=false){closeDrawer();setOptions(false);setNotice("");void runtime?.startTrial(office);}
  function returnToTitle(){setDrawer(null);setOptions(false);resumeOnClose.current=false;runtime?.returnToTitle();}
  async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await shellRef.current?.requestFullscreen();}catch{setNotice("Fullscreen unavailable.");}}
  useEffect(()=>{const change=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change);},[]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(drawer==="conversation")return;
      if(episode && e.code==="Escape") return;
      if(e.code==="Escape"){
        if(drawer){setDrawer(null);if(resumeOnClose.current)runtime?.pause(false);resumeOnClose.current=false;}else setOptions(v=>!v);return;
      }
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target instanceof HTMLElement&&["INPUT","SELECT","TEXTAREA","BUTTON","A"].includes(e.target.tagName))return;
      if((e.code==="Space"||e.code==="Enter")&&!drawer&&!options){e.preventDefault();if(state.phase==="ready")void runtime?.startTrial();else runtime?.advance();}
    };window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[runtime,drawer,options,state.phase,episode]);
  return <div className="court-app" ref={shellRef} data-phase={state.phase} data-pose={state.dialogue?.talkPose} data-perspective={state.perspective} data-event={state.event} data-step={state.step} data-dramatic={state.dramatic}>
    <StageFrame canvasRef={canvasRef} onAdvance={()=>{if(!drawer&&!options&&state.phase==="playing")runtime?.advance();}}>
      {initial&&<div className="court-intro" onClick={e=>e.stopPropagation()}><section className="court-start-card">
        <h1>{currentCase.title}</h1><p className="court-intro-subtitle">{currentCase.subtitle}</p>
        {state.phase==="loading"?<div className="court-loading"><span>Loading… {Math.round(state.progress*100)}%</span><progress value={state.progress} max={1}/></div>:<div className="court-intro-buttons"><button className="court-gold" onClick={()=>start()}><Play size={20}/> Start trial</button>{currentCase.prologue.length > 0 && <button className="court-outline" onClick={()=>start(true)}>Office prologue</button>}</div>}
        <div className="court-case-links">{exit}</div>
      </section></div>}
      {episode && <button type="button" aria-label="Continue to trial" className="court-episode" onClick={e=>{e.stopPropagation();runtime?.advance();}}><span><small>Episode 1</small><strong>{currentCase.title}</strong></span></button>}
      {active&&!episode&&<>
        {evidence&&!state.dramatic&&<EvidenceCard evidence={evidence} perspective={state.perspective} onClick={()=>openDrawer("record")}/>}
        <DialoguePanel view={state.dialogue} hidden={state.dramatic} disabled={paused||Boolean(drawer)||options} onAdvance={()=>runtime?.advance()}/>
        {paused&&!drawer&&<div className="court-paused" onClick={e=>e.stopPropagation()}><button className="court-resume" onClick={()=>{runtime?.pause(false);setOptions(false);}}><Play size={18}/> Resume trial</button></div>}
      </>}
      {state.phase==="ended"&&state.verdict&&<div className="court-verdict" onClick={e=>e.stopPropagation()}>
        <section className="court-verdict-card">
          <h2>{state.verdict.title}</h2><p>{state.verdict.summary}</p>
          <div className="court-verdict-record">
            <span><b>{state.evidence.filter(e=>e.status==="accepted").length}</b> {state.evidence.every(e=>e.kind==="message") ? "messages" : "exhibits"} accepted</span>
            {state.evidence.some(e=>e.kind==="interpretation") && <span><b>{state.evidence.filter(e=>e.kind==="interpretation"&&e.status==="rejected").length}</b> claims rejected</span>}
          </div>
          <div className="court-intro-buttons"><button className="court-gold" onClick={()=>start()}>Restart trial</button><button className="court-outline" onClick={()=>openDrawer("record")}>Review court record</button></div>
          <div className="court-case-links">{exit}</div>
        </section>
      </div>}
      {state.phase==="error"&&<div className="court-verdict"><section className="court-verdict-card"><p>{state.warnings.at(-1)}</p><button className="court-gold" onClick={()=>start()}>Restart trial</button></section></div>}
      {/* One unobtrusive control; the stage itself remains the gameplay screen. */}
      {!episode&&(!drawer||drawer==="conversation")&&<div className="court-options" onClick={e=>e.stopPropagation()}>
        <button className="court-options-toggle" aria-label="Options" aria-expanded={options} onClick={()=>setOptions(v=>!v)}>Options</button>
        {options&&<nav className="court-options-menu" aria-label="Courtroom options">
          {active&&<><button aria-label={paused?"Resume trial":"Pause trial"} onClick={()=>{runtime?.pause();setOptions(false);}}>{paused?<Play/>:<Pause/>}{paused?"Resume":"Pause"}</button><button aria-label="Autoplay" aria-pressed={state.autoplay} onClick={()=>runtime?.setAutoplay(!state.autoplay)}><FastForward/>Auto: {state.autoplay?"On":"Off"}</button><button aria-label="Restart trial" onClick={()=>start()}><RotateCcw/>Restart</button></>}
          <button aria-label="Court record" onClick={()=>openDrawer("record")}><BookOpen/>Court record</button>
          <button onClick={()=>openDrawer("conversation")}><MessageSquareText/>Original conversation</button>
          <button aria-label="Dialogue history" onClick={()=>openDrawer("history")}><ScrollText/>History</button>
          <button aria-label={state.audio.muted?"Unmute":"Mute"} onClick={()=>runtime?.setAudio({muted:!state.audio.muted})}>{state.audio.muted?<VolumeX/>:<Volume2/>}{state.audio.muted?"Unmute":"Mute"}</button>
          <button aria-label="Settings" onClick={()=>openDrawer("settings")}><Settings2/>Settings</button>
          <button aria-label={fullscreen?"Exit fullscreen":"Fullscreen"} onClick={toggleFullscreen}>{fullscreen?<Minimize/>:<Maximize/>}{fullscreen?"Exit fullscreen":"Fullscreen"}</button>
          {onReturn && <button onClick={onReturn}><LogOut/>Return to office</button>}
          {!initial&&<button onClick={returnToTitle}><LogOut/>Return to title</button>}
        </nav>}
      </div>}
      {drawer&&drawer!=="conversation"&&<div className="court-drawer-shade" onClick={e=>{e.stopPropagation();closeDrawer();}}/>}
      {drawer==="record"&&<RecordPanel evidence={state.evidence} selected={state.shownEvidence} close={closeDrawer}/>}
      {drawer==="history"&&<aside className="court-drawer" role="dialog" aria-label="Dialogue history" onClick={e=>e.stopPropagation()}><header><h2>Dialogue history</h2><button className="court-icon" onClick={closeDrawer} aria-label="Close history"><X/></button></header><div className="court-drawer-scroll">{!state.history.length&&<p>No completed dialogue yet.</p>}{state.history.map((item,i)=><article className="court-history-item" key={i}><b>{cast[item.speaker].shortName}</b>{item.interrupted&&<small> · INTERRUPTED</small>}<p>{item.text}{item.interrupted&&" …"}</p></article>)}</div></aside>}
      {drawer==="settings"&&<aside className="court-drawer court-settings" role="dialog" aria-label="Trial settings" onClick={e=>e.stopPropagation()}><header><h2>Settings</h2><button className="court-icon" onClick={closeDrawer} aria-label="Close settings"><X/></button></header><div className="court-drawer-scroll"><label className="court-slider"><span>Text speed <b>{state.speed} characters/s</b></span><input aria-label="Text speed" type="range" min="8" max="80" step="2" value={Math.min(80,state.speed)} onChange={e=>runtime?.setSpeed(Number(e.target.value))}/></label><label className="court-check"><input type="checkbox" checked={state.autoplay} onChange={e=>runtime?.setAutoplay(e.target.checked)}/> Automatically advance dialogue</label><AudioControls state={state} runtime={runtime}/>{state.warnings.length>0&&<div className="court-key-help">{state.warnings.map(w=><p key={w}>{w}</p>)}</div>}</div></aside>}
      {notice&&<button className="court-notice" onClick={e=>{e.stopPropagation();setNotice("");}}>{notice}<X size={16}/></button>}
    </StageFrame>
    {drawer==="conversation" && <OriginalConversation evidence={currentCase.evidence} onClose={closeDrawer}/>}
  </div>;
}
