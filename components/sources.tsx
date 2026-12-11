"use client";
import { useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckCircle2, ChevronDown, FileImage, GripVertical, Layers, LoaderCircle, ScanLine, ShieldCheck, Sparkles, UploadCloud, X } from "lucide-react";
import { platformLabels, platforms, type Platform } from "../lib/schema";
import { readableSize, type EvidenceState } from "./use-evidence";

export default function Sources({ state, visionAvailable }: { state: EvidenceState; visionAvailable: boolean }) {
  const { uploads, conversation, activeSource, setActiveSource, selectedMessage, busy, uploading, progress, addFiles, removeUpload, reorderUploads, loadExample, platform, setPlatform, vision, setVision, consent, setConsent, extract, cancelExtraction } = state;
  const active = uploads.find(u => u.metadata.id === activeSource) ?? uploads[0];
  const selected = conversation?.messages.find(m => m.id === selectedMessage);
  const box = active && selected ? selected.sourceScreenshotId === active.metadata.id ? selected.bbox : selected.additionalSources.find(s => s.screenshotId === active.metadata.id)?.bbox : null;
  const input = useRef<HTMLInputElement>(null), dragIndex = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  return <aside className={"panel sources-panel " + (conversation ? "reviewing" : "")}>
    <div className="panel-heading"><div className="heading-icon"><Layers size={19}/></div><div><h2>Source screenshots</h2><p>Arrange oldest to newest</p></div><span className="count-badge">{uploads.length}</span></div>
    <div className="panel-body">
      <input ref={input} aria-label="Upload screenshots" type="file" multiple accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}/>
      <button className={"dropzone " + (dragging ? "dragging " : "") + (uploads.length ? "compact" : "")} disabled={busy || uploading} onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); if (!busy && !uploading) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); void addFiles(Array.from(e.dataTransfer.files)); }}>
        <span className="upload-icon">{uploading ? <LoaderCircle className="spin" size={25}/> : <UploadCloud size={25}/>}</span><strong>{uploading ? "Reading screenshots…" : uploads.length ? "Add screenshots" : "Drop screenshots here"}</strong><span>or <b>browse files</b> · paste from clipboard</span><small>PNG, JPG, WebP · up to 15 MB each</small>
      </button>
      {uploads.length ? <div className="upload-list">{uploads.map((u, i) => <div key={u.metadata.id} className={"upload-row " + (active?.metadata.id === u.metadata.id ? "selected" : "")} draggable={!busy && !uploading}
        onDragStart={e => { dragIndex.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (dragIndex.current !== null) reorderUploads(dragIndex.current, i); dragIndex.current = null; }} onDragEnd={() => { dragIndex.current = null; }}>
        <GripVertical size={15} className="grip"/><button className="upload-select" onClick={() => setActiveSource(u.metadata.id)} aria-label={"View screenshot " + (i + 1)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u.url} alt="" className="thumbnail"/><span><strong>{String(i + 1).padStart(2, "0")}. {u.metadata.name}</strong><small>{readableSize(u.file.size)} · {u.metadata.width} × {u.metadata.height}</small></span>
        </button><div className="upload-actions"><button title="Move screenshot up" disabled={busy || uploading || i === 0} onClick={() => reorderUploads(i, i - 1)}><ArrowUp size={14}/></button><button title="Move screenshot down" disabled={busy || uploading || i === uploads.length - 1} onClick={() => reorderUploads(i, i + 1)}><ArrowDown size={14}/></button><button title="Remove screenshot" disabled={busy || uploading} onClick={() => removeUpload(i)}><X size={15}/></button></div>
      </div>)}</div> : <button className="sample-button" disabled={uploading} onClick={loadExample}><FileImage size={15}/> Try a sample conversation <ArrowRight size={14}/></button>}
      <div className="settings">
        <label className="field-label" htmlFor="platform">Messaging platform</label><div className="select-wrap"><select id="platform" value={platform} disabled={busy} onChange={e => setPlatform(e.target.value as Platform)}>{platforms.map(p => <option key={p} value={p}>{platformLabels[p]}</option>)}</select><ChevronDown size={15}/></div>
        <div className="mode-title"><span>Extraction mode</span><span className="mini-label">LOCAL FIRST</span></div>
        <div className="mode-card local-mode"><ScanLine size={19}/><div><strong>Local OCR</strong><small>Runs in your browser, no upload.</small></div><CheckCircle2 size={17} className="accent"/></div>
        <label className={"mode-card vision-mode " + (!visionAvailable ? "disabled" : "")}><Sparkles size={18}/><div><strong>Vision assistance <span className="optional">OPTIONAL</span></strong><small>{visionAvailable ? "DeepSeek V4.1 Flash via Sarvam" : "Not configured · Local OCR available"}</small></div><input type="checkbox" checked={vision} disabled={!visionAvailable || busy} onChange={e => { setVision(e.target.checked); setConsent(false); }}/></label>
        {vision && <label className="consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)}/><span>I consent to sending the original images and OCR text to Sarvam for reconstruction. External processing may have its own retention policy. Images over 2.8 MB remain local.</span></label>}
      </div>
      {busy ? <div className="extraction-progress" role="status"><div className="progress-label"><LoaderCircle size={16} className="spin"/><span>{progress.status}</span><b>{Math.round(progress.value)}%</b></div><progress max={100} value={progress.value}/><button className="secondary-button full" onClick={cancelExtraction}>Cancel extraction</button></div> : <button className="primary-button full" disabled={!uploads.length || uploading || (vision && !consent)} onClick={extract}><ScanLine size={18}/>{conversation ? "Re-extract conversation" : "Extract conversation"}<ArrowRight size={17}/></button>}
      <p className="privacy-note"><ShieldCheck size={15}/> Screenshots remain in session memory. This app does not permanently store them.</p>
    </div>
    {active && <div className="source-preview"><div className="source-title"><div><span className="eyebrow">ORIGINAL EVIDENCE</span><strong>{active.metadata.name}</strong></div><div className="preview-nav"><button title="Previous screenshot" disabled={uploads.indexOf(active) === 0} onClick={() => setActiveSource(uploads[uploads.indexOf(active) - 1].metadata.id)}><ArrowLeft size={15}/></button><button title="Next screenshot" disabled={uploads.indexOf(active) === uploads.length - 1} onClick={() => setActiveSource(uploads[uploads.indexOf(active) + 1].metadata.id)}><ArrowRight size={15}/></button></div></div>
      <div className="image-stage"><div className="image-frame" style={{ aspectRatio: active.metadata.width + "/" + active.metadata.height }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={active.url} alt={"Original screenshot " + (uploads.indexOf(active) + 1)}/>
        {box && <div className="bbox-overlay" style={{ left: box.x / active.metadata.width * 100 + "%", top: box.y / active.metadata.height * 100 + "%", width: box.width / active.metadata.width * 100 + "%", height: box.height / active.metadata.height * 100 + "%" }}/>}
      </div></div><p className="source-caption">Screenshot {uploads.indexOf(active) + 1} of {uploads.length} · Select a message to highlight its source. <a href={active.url} target="_blank" rel="noreferrer">View full size</a></p></div>}
  </aside>;
}
