"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, CircleHelp, FastForward, Maximize, Minimize, Pause, Play, RotateCcw, Settings2, ScrollText, Volume2, VolumeX, X } from "lucide-react";
import { cast } from "../../lib/courtroom/assets";
import { caseInfo } from "../../lib/courtroom/mock-trial";
import type { CourtRuntime, CourtState } from "../../lib/courtroom/runtime";
import { DialoguePanel, EvidenceCard, RecordPanel, StageFrame, useCourtRuntime } from "./stage";

const perspectiveLabels = { phoenix: "Defense bench", edgeworth: "Opposing counsel", judge: "Presiding judge", wide: "Courtroom overview", evidence: "Evidence stand", office: "Law office" };
type Drawer = "record" | "history" | "settings" | null;
export function AudioControls({ runtime, state }: { runtime: CourtRuntime | null; state: CourtState }) {
  return <div className="court-audio-controls">
    {(["master", "dialogue", "effects", "music"] as const).map(key => <label key={key} className="court-slider"><span>{key === "effects" ? "Sound effects" : key[0].toUpperCase() + key.slice(1)} <b>{Math.round(state.audio[key] * 100)}%</b></span><input aria-label={key + " volume"} type="range" min="0" max="1" step=".01" value={state.audio[key]} onChange={e => runtime?.setAudio({ [key]: Number(e.target.value) })}/></label>)}
    <label className="court-check"><input type="checkbox" checked={state.audio.muted} onChange={e => runtime?.setAudio({ muted: e.target.checked })}/> Mute all audio</label>
    <label className="court-check"><input type="checkbox" checked={state.audio.musicOn} onChange={e => runtime?.setAudio({ musicOn: e.target.checked })}/> Play supplied background music</label>
  </div>;
}
export default function Trial() {
  const { runtime, state, canvasRef } = useCourtRuntime();
  const [drawer, setDrawer] = useState<Drawer>(null), [fullscreen, setFullscreen] = useState(false), [uiNotice, setUiNotice] = useState("");
  const resumeOnClose = useRef(false), shellRef = useRef<HTMLDivElement>(null);
  const active = state.phase === "playing" || state.phase === "paused", initial = state.phase === "ready" || state.phase === "loading", paused = state.phase === "paused";
  const evidence = state.evidence.find(e => e.id === state.shownEvidence);
  const closeDrawer = () => { setDrawer(null); if (resumeOnClose.current) runtime?.pause(false); resumeOnClose.current = false; };
  const openDrawer = (kind: Drawer) => {
    if (drawer === kind) { closeDrawer(); return; }
    if (!drawer) { resumeOnClose.current = state.phase === "playing"; if (resumeOnClose.current) runtime?.pause(true); }
    setDrawer(kind);
  };
  function start(office = false) { closeDrawer(); setUiNotice(""); void runtime?.startTrial(office); }
  async function toggleFullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await shellRef.current?.requestFullscreen(); }
    catch { setUiNotice("Fullscreen is not available in this browser."); }
  }
  useEffect(() => {
    const change = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", change); return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target instanceof HTMLElement && ["INPUT","SELECT","TEXTAREA","BUTTON","A"].includes(e.target.tagName)) return;
      if ((e.code === "Space" || e.code === "Enter") && !drawer) {
        e.preventDefault(); if (state.phase === "ready") void runtime?.startTrial(); else runtime?.advance();
      }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [runtime, drawer, state.phase]);

  return <div className="court-app" ref={shellRef} data-phase={state.phase} data-perspective={state.perspective} data-event={state.event} data-step={state.step} data-dramatic={state.dramatic}>
    <StageFrame canvasRef={canvasRef} onAdvance={() => { if (!drawer && state.phase === "playing") runtime?.advance(); }}>
      <header className="court-hud" onClick={e => e.stopPropagation()}>
        <div className="court-hud-case"><i/> <div><b>CASE {caseInfo.number}</b><span>{active ? perspectiveLabels[state.perspective] : "Mock proceedings"}</span></div></div>
        <div className="court-hud-actions">
          <button className="court-icon" title="Court record" aria-label="Court record" onClick={() => openDrawer("record")}><BookOpen size={22}/></button>
          <button className="court-icon" title="Dialogue history" aria-label="Dialogue history" onClick={() => openDrawer("history")}><ScrollText size={22}/></button>
          <button className="court-icon" title={state.audio.muted ? "Unmute" : "Mute"} aria-label={state.audio.muted ? "Unmute" : "Mute"} onClick={() => runtime?.setAudio({ muted: !state.audio.muted })}>{state.audio.muted ? <VolumeX size={22}/> : <Volume2 size={22}/>}</button>
          <button className="court-icon" title="Settings" aria-label="Settings" onClick={() => openDrawer("settings")}><Settings2 size={22}/></button>
          <button className="court-icon" title="Fullscreen" aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={22}/> : <Maximize size={22}/>}</button>
        </div>
      </header>
      {initial && <div className="court-intro" onClick={e => e.stopPropagation()}>
        <div className="court-intro-content"><div className="court-title-kicker"><span/> SCRIPTED MOCK TRIAL <span/></div><p className="court-case-number">FILE NO. {caseInfo.number} <span> / </span> ORIGINAL CASE</p>
          <h1>The Projector<br/><em>Promise.</em></h1><div className="court-title-rule"/><p className="court-intro-subtitle">{caseInfo.subtitle}</p><p className="court-intro-desc">{caseInfo.charge}</p>
          {state.phase === "loading" ? <div className="court-loading"><div><span>Preparing courtroom assets</span><b>{Math.round(state.progress * 100)}%</b></div><progress value={state.progress} max={1}/></div> :
          <div className="court-intro-buttons"><button className="court-gold" onClick={() => start()}><Play size={22} fill="currentColor"/> Start trial</button><button className="court-outline" onClick={() => start(true)}>Office prologue</button></div>}
          <div className="court-intro-links"><Link href="/debug/assets">Asset playground</Link><span>◆</span><Link href="/debug/office">Office preview</Link></div>
        </div><div className="court-title-watermark">07</div>
      </div>}
      {active && <>
        {evidence && !state.dramatic && <EvidenceCard evidence={evidence} perspective={state.perspective} onClick={() => openDrawer("record")}/>}
        <DialoguePanel view={state.dialogue} hidden={state.dramatic}/>
        {paused && !drawer && <div className="court-paused" onClick={e => e.stopPropagation()}><Pause size={34}/><span>TRIAL PAUSED</span><button className="court-gold" onClick={() => runtime?.pause(false)}>Resume trial</button></div>}
        <div className="court-bottom-controls" onClick={e => e.stopPropagation()}>
          <div className="court-progress"><span>PROCEEDINGS</span><div><i style={{ width: (state.steps ? state.step / state.steps * 100 : 0) + "%" }}/></div></div>
          <div className="court-control-group"><button className="court-mini" onClick={() => runtime?.pause()} aria-label={paused ? "Resume trial" : "Pause trial"}>{paused ? <Play size={19}/> : <Pause size={19}/>}<span>{paused ? "Resume" : "Pause"}</span></button>
            <button className="court-mini" aria-label="Skip dialogue" onClick={() => runtime?.advance()} disabled={paused || !state.dialogue || state.dramatic}><FastForward size={19}/><span>Next</span></button>
            <button className={"court-mini " + (state.autoplay ? "court-toggled" : "")} onClick={() => runtime?.setAutoplay(!state.autoplay)} aria-label="Autoplay" aria-pressed={state.autoplay}><span className="court-auto-dot"/> <span>Auto</span></button>
            <button className="court-mini" onClick={() => start()} aria-label="Restart trial"><RotateCcw size={18}/><span>Restart</span></button></div>
        </div>
      </>}
      {state.phase === "ended" && state.verdict && <div className="court-verdict" onClick={e => e.stopPropagation()}><div className="court-verdict-card"><div className="court-title-kicker"><span/> FINAL FINDING <span/></div><div className="court-verdict-seal">07–A</div><h2>{state.verdict.title}</h2><p>{state.verdict.summary}</p><div className="court-verdict-record"><span><b>{state.evidence.filter(e => e.status === "accepted").length}</b> exhibits accepted</span><span><b>{state.evidence.filter(e => e.status === "rejected").length}</b> claims rejected</span></div><div className="court-intro-buttons"><button className="court-gold" onClick={() => start()}><RotateCcw size={20}/> Restart trial</button><button className="court-outline" onClick={() => openDrawer("record")}>Review court record</button></div><small>End of scripted proceedings</small></div></div>}
      {state.phase === "error" && <div className="court-paused"><CircleHelp size={35}/><span>PROCEEDINGS INTERRUPTED</span><p>{state.warnings.at(-1)}</p><button className="court-gold" onClick={() => start()}>Restart trial</button></div>}
      {drawer && <div className="court-drawer-shade" onClick={e => { e.stopPropagation(); closeDrawer(); }}/>}
      {drawer === "record" && <RecordPanel evidence={state.evidence} selected={state.shownEvidence} close={closeDrawer}/>}
      {drawer === "history" && <aside className="court-drawer" role="dialog" aria-label="Dialogue history" onClick={e => e.stopPropagation()}><header><ScrollText size={24}/><div><small>PROCEEDINGS</small><h2>Dialogue history</h2></div><button className="court-icon" onClick={closeDrawer} aria-label="Close history"><X/></button></header><div className="court-drawer-scroll">{!state.history.length && <p>No completed dialogue yet.</p>}{state.history.map((item,i) => <article className="court-history-item" key={i}><b style={{ color: cast[item.speaker].color }}>{cast[item.speaker].name}</b>{item.interrupted && <small> · INTERRUPTED</small>}<p>{item.text}{item.interrupted && " …"}</p></article>)}</div></aside>}
      {drawer === "settings" && <aside className="court-drawer court-settings" role="dialog" aria-label="Trial settings" onClick={e => e.stopPropagation()}><header><Settings2 size={24}/><div><small>PLAYBACK</small><h2>Trial settings</h2></div><button className="court-icon" onClick={closeDrawer} aria-label="Close settings"><X/></button></header><div className="court-drawer-scroll">
        <label className="court-slider"><span>Text speed <b>{state.speed} characters/s</b></span><input aria-label="Text speed" type="range" min="8" max="80" step="2" value={Math.min(80,state.speed)} onChange={e => runtime?.setSpeed(Number(e.target.value))}/></label>
        <label className="court-check"><input type="checkbox" checked={state.autoplay} onChange={e => runtime?.setAutoplay(e.target.checked)}/> Automatically advance dialogue</label>
        <h3>Sound mix</h3><AudioControls state={state} runtime={runtime}/><div className="court-key-help"><b>Keyboard</b><p>Space or Enter completes the current line, then advances. Click anywhere on the stage to do the same.</p></div>
        {state.warnings.length > 0 && <div className="court-key-help"><b>Asset notices</b>{state.warnings.map(w => <p key={w}>{w}</p>)}</div>}
      </div></aside>}
      {uiNotice && <div className="court-notice" onClick={e => { e.stopPropagation(); setUiNotice(""); }}>{uiNotice} <X size={16}/></div>}
    </StageFrame>
  </div>;
}
