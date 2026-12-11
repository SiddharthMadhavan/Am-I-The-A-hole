"use client";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { participantIds, platformLabels, platforms, type Platform, type SpeakerNames } from "../lib/schema";
import type { EvidenceState } from "./use-evidence";

export function SourcePreview({ state, enlarge }: { state: EvidenceState; enlarge?: () => void }) {
  const active = state.uploads.find(u => u.metadata.id === state.activeSource) ?? state.uploads[0];
  if (!active) return null;
  const selected = state.conversation?.messages.find(m => m.id === state.selectedMessage);
  const box = selected?.sourceScreenshotId === active.metadata.id ? selected.bbox : selected?.additionalSources.find(s => s.screenshotId === active.metadata.id)?.bbox;
  const contents = <>
    {/* A local object URL retains the original pixels for verification. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={active.url} alt={"Original screenshot " + (state.uploads.indexOf(active) + 1)}/>
    {box && <span className="office-box" style={{left:box.x / active.metadata.width * 100 + "%", top:box.y / active.metadata.height * 100 + "%", width:box.width / active.metadata.width * 100 + "%", height:box.height / active.metadata.height * 100 + "%"}}/>}
  </>;
  return enlarge
    ? <button className="office-print" onClick={enlarge} aria-label="Enlarge screenshot">{contents}</button>
    : <div className="office-full-original">{contents}</div>;
}

export function SourceList({ state }: { state: EvidenceState }) {
  const dragIndex = useRef<number | null>(null);
  const { uploads, activeSource, setActiveSource, reorderUploads, removeUpload, busy, uploading } = state;
  return <ol className="office-files">{uploads.map((u, i) => <li key={u.metadata.id}
    draggable={!busy && !uploading} onDragStart={e => { dragIndex.current=i; e.dataTransfer.setData("text/plain", String(i)); }}
    onDragOver={e => e.preventDefault()} onDragEnd={() => {dragIndex.current=null;}}
    onDrop={e => { if (dragIndex.current !== null) {e.preventDefault(); reorderUploads(dragIndex.current, i); dragIndex.current=null;} }}>
    <button className="office-filename" aria-label={"View screenshot " + (i+1)} aria-pressed={activeSource === u.metadata.id} onClick={() => setActiveSource(u.metadata.id)}>{i+1}. {u.metadata.name}</button>
    <button title="Move screenshot up" disabled={busy || uploading || i===0} onClick={() => reorderUploads(i,i-1)}><ArrowUp/></button>
    <button title="Move screenshot down" disabled={busy || uploading || i===uploads.length-1} onClick={() => reorderUploads(i,i+1)}><ArrowDown/></button>
    <button title="Remove screenshot" disabled={busy || uploading} onClick={() => removeUpload(i)}><X/></button>
  </li>)}</ol>;
}

export function ReadSettings({ state }: { state: EvidenceState }) {
  return <>
    <label>Messaging platform<select value={state.platform} disabled={state.busy} onChange={e => state.setPlatform(e.target.value as Platform)}>
      {platforms.map(p => <option key={p} value={p}>{platformLabels[p]}</option>)}
    </select></label>
  </>;
}

export function ExtractionForm({ state, available, close }: { state: EvidenceState; available: boolean; close: () => void }) {
  const [vision, setVision] = useState(false);
  const eligible = state.uploads.filter(u => u.file.size <= 2_800_000).length;
  return <form className="office-extraction-form" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const names: SpeakerNames = {};
    for (const id of participantIds) {
      const name = String(fields.get(id) ?? "").trim();
      if (name) names[id] = name;
    }
    close();
    void state.extract(names, vision);
  }}>
    <p>Who’s speaking? Names are optional. In a two-sided chat, A is on the left and B is on the right.</p>
    <div className="office-fields">{participantIds.map((id, i) =>
      <label key={id}>Speaker {i === 0 ? "A" : "B"}<input name={id} maxLength={100} autoComplete="off" defaultValue={state.speakerNames[id] ?? ""}/></label>
    )}</div>
    <label className="office-check"><input type="checkbox" checked={vision} disabled={!available || !eligible} aria-describedby="ocr-mode-info" onChange={e => setVision(e.target.checked)}/>Check OCR with DeepSeek</label>
    <p id="ocr-mode-info" className="office-detail">{!available ? "DeepSeek is unavailable. OCR will run on this device."
      : !eligible ? "These screenshots exceed the 2.8 MB vision limit. OCR will run on this device."
      : vision ? `Continuing sends the eligible screenshots, OCR text and entered names to Sarvam. Up to ${eligible} ${eligible === 1 ? "request" : "requests"}.` + (eligible < state.uploads.length ? " Images over 2.8 MB stay local." : "")
      : "Local OCR keeps the screenshots and names on this device."}</p>
    {state.conversation && <p>This will replace your current transcript and edits.</p>}
    <button className="office-primary" type="submit">{vision ? "Send to DeepSeek" : "Read locally"}</button>
  </form>;
}
