"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { backgrounds } from "../lib/courtroom/assets";
import { CourtAudio } from "../lib/courtroom/audio";
import { spareKey, type PlayableCase } from "../lib/courtroom/cases";
import { useEvidence } from "./use-evidence";
import { OfficeDialog, OfficeDialogue, useOfficeConfirmation, type OfficeView } from "./office-controls";
import { ExtractionForm, ReadSettings, SourceList, SourcePreview } from "./sources";
import Review from "./review";

const Trial = dynamic(() => import("./courtroom/trial"), { ssr:false });
export default function Office({ visionAvailable }: { visionAvailable:boolean }) {
  const [trial, setTrial] = useState<{ currentCase: PlayableCase; audio: CourtAudio } | null>(null);
  const audioRef = useRef<CourtAudio | null>(null);
  const [muted, setMuted] = useState(false);
  const sessionAudio = useCallback(() => (audioRef.current ??= new CourtAudio()), []);
  const [view, show] = useState<OfficeView>("scene");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const {ask, confirmation} = useOfficeConfirmation();
  const state = useEvidence(visionAvailable, !trial && view==="scene", ask);
  const { uploads, conversation, busy, uploading, notice, progress } = state;
  const active = uploads.find(u=>u.metadata.id===state.activeSource) ?? uploads[0];
  const readBlocked = busy || uploading;
  useEffect(() => () => {
    audioRef.current?.dispose();
    audioRef.current = null;
  }, []);
  useEffect(() => {
    if (trial) return;
    function playOfficeMusic() {
      const audio = sessionAudio();
      audio.requestMusic("lobby");
      void audio.unlock({ preloadEffects: false });
    }
    if (audioRef.current || navigator.userActivation?.hasBeenActive) {
      audioRef.current?.pause(false);
      playOfficeMusic();
    }
    const gestures = ["click", "keydown", "paste", "drop"] as const;
    for (const event of gestures) window.addEventListener(event, playOfficeMusic, true);
    return () => {
      for (const event of gestures) window.removeEventListener(event, playOfficeMusic, true);
    };
  }, [sessionAudio, trial]);

  function enterCourt(currentCase: PlayableCase) {
    const audio = sessionAudio();
    audio.requestMusic();
    setTrial({ currentCase, audio });
  }
  function returnToOffice() {
    const { muted, musicOn } = sessionAudio().settings;
    setMuted(muted || !musicOn);
    setTrial(null);
  }
  function toggleMute() {
    const audio = sessionAudio();
    if (muted) audio.configure({ muted: false, musicOn: true });
    else audio.configure({ muted: true });
    setMuted(!muted);
  }
  function close() { show("scene"); }
  function add() { close(); input.current?.click(); }
  function read() { if (!readBlocked) show("extract"); }
  const options = <>
    <button disabled={busy || uploading} onClick={add}>Add screenshots</button>
    {!!uploads.length && <button onClick={()=>show("files")}>Arrange screenshots</button>}
    <button disabled={busy} onClick={()=>show("settings")}>OCR settings</button>
    {conversation && <button disabled={readBlocked} onClick={read}>Re-extract conversation</button>}
    {!uploads.length && <button disabled={uploading} onClick={()=>{close();void state.loadExample();}}>Try a sample conversation</button>}
    <button disabled={busy || uploading} onClick={()=>{close();enterCourt(spareKey);}}>Play The Spare Key</button>
    <button onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
    {!!uploads.length && <button onClick={()=>{state.clearAll();close();}}>Clear session</button>}
  </>;
  return <>
    <main className="office-screen" aria-label="Wright’s office" hidden={!!trial} inert={!!trial}>
      <div className={"office-scene dropzone" + (dragging ? " office-dragging" : "")} style={{backgroundImage:"url(" + backgrounds.office + ")"}}
        onDragOver={e=>{if(e.dataTransfer.types.includes("Files")) {e.preventDefault(); if(!busy && !uploading) setDragging(true);}}}
        onDragLeave={e=>{if(!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDragging(false);}}
        onDrop={e=>{e.preventDefault(); setDragging(false); if(!busy && !uploading && view==="scene") void state.addFiles(Array.from(e.dataTransfer.files));}}>
        <input ref={input} type="file" aria-label="Upload screenshots" accept="image/png,image/jpeg,image/webp" multiple hidden disabled={busy || uploading}
          onChange={e=>{void state.addFiles(Array.from(e.target.files ?? []));e.target.value="";}}/>
        {active && <div className="office-exhibit"><SourcePreview state={state} enlarge={()=>show("original")}/></div>}
        {conversation && !busy ? <Review key={conversation.id} state={state} conversation={conversation} show={show} view={view} available={visionAvailable} play={enterCourt} options={options}/> : <>
          <OfficeDialogue next={readBlocked ? undefined : active ? read : add} label={active ? "Start reading" : "Add screenshots"}>
            {busy ? <><span>Reading the conversation…</span><small role="status">{progress.status} · {Math.round(progress.value)}%</small></>
              : uploading ? "Let me take a look…"
              : dragging ? "Drop the screenshots here."
              : !active ? <>Show me the conversation.<br/>Drop or paste the screenshots, or <button className="office-text-action" onClick={add}>choose a file</button>.</>
              : <>{uploads.length===1 ? "All right, let’s read this screenshot." : "Are the screenshots in order?"}<br/><button className="office-text-action" onClick={read}>Extract conversation</button></>}
          </OfficeDialogue>
          <div className="office-tools">
            {busy ? <button onClick={state.cancelExtraction}>Cancel extraction</button> : active && <>
              <button onClick={()=>show("files")}>Screenshots ({uploads.length})</button><button disabled={uploading} onClick={add}>Add more</button>
            </>}
          </div>
          <OfficeDialog title="Options" open={view==="options"} close={close}><div className="office-menu-items">{options}</div></OfficeDialog>
        </>}
        <button className="office-options" onClick={()=>show("options")}>Options</button>
        {notice && view==="scene" && <button className="office-notice" onClick={()=>state.setNotice("")} aria-label={"Dismiss: " + notice}><span role="status">{notice}</span> ×</button>}
        <OfficeDialog title="Screenshots" open={view==="files"} close={close}>
          {uploads.length>1 && <p>Place the oldest screenshot first.</p>}
          <SourceList state={state}/><div className="office-actions"><button disabled={busy || uploading} onClick={add}>Add screenshots</button><button className="office-primary" onClick={close}>Done</button></div>
        </OfficeDialog>
        <OfficeDialog title={active?.metadata.name ?? "Screenshot"} wide open={view==="original"} close={close}>
          {view==="original" && <SourcePreview state={state}/>}
        </OfficeDialog>
        <OfficeDialog title="OCR settings" open={view==="settings"} close={close}><ReadSettings state={state}/><button className="office-primary" onClick={close}>Done</button></OfficeDialog>
        <OfficeDialog title="Read conversation" open={view==="extract"} close={close}>
          <ExtractionForm state={state} available={visionAvailable} close={close}/>
        </OfficeDialog>
        {confirmation}
      </div>
    </main>
    {trial && <Trial currentCase={trial.currentCase} audio={trial.audio} onReturn={returnToOffice}/>}
  </>;
}
