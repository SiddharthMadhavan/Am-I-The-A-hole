"use client";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, CheckCircle2, ChevronDown, CircleAlert, FileJson, Layers, Plus, ShieldCheck, Split, Trash2, X } from "lucide-react";
import { ConversationSchema, type Conversation, type Message, type SpeakerId } from "../lib/schema";
import { displayText, LOW_CONFIDENCE, union } from "../lib/reconstruction";
import { confirmConversation, createManualMessage, draftUpdate, modifyMessage } from "../lib/verification";
import { move, type EvidenceState } from "./use-evidence";

const isUncertain = (m: Message) => m.uncertain || m.unreadable || m.speakerId === "unknown" || (m.ocrConfidence !== null && m.ocrConfidence < LOW_CONFIDENCE);
const speakerName = (id: SpeakerId, c: Conversation) => id === "unknown" ? "Unknown speaker" : c.speakers.find(s => s.id === id)?.displayName ?? (id === "speaker-a" ? "Speaker A" : "Speaker B");
export default function Review({ state, conversation: c }: { state: EvidenceState; conversation: Conversation }) {
  const { busy, uploads, selectedMessage, setSelectedMessage, setActiveSource, setConversation, setNotice } = state;
  const [warningsOpen, setWarningsOpen] = useState(true), [filter, setFilter] = useState(false), [checked, setChecked] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  const unresolved = c.messages.filter(isUncertain).length, verified = c.verificationStatus === "verified";
  const select = (m: Message) => { setSelectedMessage(m.id); if (m.sourceScreenshotId) setActiveSource(m.sourceScreenshotId); };
  function change(id: string, patch: Partial<Message>) {
    setConversation(current => current ? draftUpdate(current, { messages: current.messages.map(m => m.id === id ? modifyMessage(m, patch) : m) }) : current);
  }
  function reorder(index: number, to: number) {
    const messages = move(c.messages, index, to).map((m, i) => i === index || i === to ? modifyMessage(m, {}) : m);
    setConversation(draftUpdate(c, { messages }));
  }
  function remove(id: string) {
    if (!window.confirm("Remove this message? The original screenshot remains unchanged.")) return;
    setConversation(draftUpdate(c, { messages: c.messages.filter(m => m.id !== id) }));
    if (selectedMessage === id) setSelectedMessage(null);
  }
  function add() {
    const message = createManualMessage(""), index = c.messages.findIndex(m => m.id === selectedMessage);
    const messages = [...c.messages]; messages.splice(index >= 0 ? index + 1 : messages.length, 0, message);
    setConversation(draftUpdate(c, { messages })); setSelectedMessage(message.id); setFilter(false);
    setTimeout(() => fields.current.get(message.id)?.focus(), 0);
  }
  function split(index: number) {
    const m = c.messages[index], field = fields.current.get(m.id);
    if (!field) return;
    const text = displayText(m), cursor = field.selectionStart;
    if (!text.slice(0, cursor).trim() || !text.slice(cursor).trim()) { setNotice("Place the text cursor where the message should split, then click Split."); field.focus(); return; }
    const first = modifyMessage(m, { correctedText: text.slice(0, cursor), uncertain: true });
    const second = modifyMessage({ ...m, id: "split-" + crypto.randomUUID() }, { correctedText: text.slice(cursor), timestamp: null, uncertain: true });
    const messages = [...c.messages]; messages.splice(index, 1, first, second);
    setConversation(draftUpdate(c, { messages })); setSelectedMessage(second.id); setNotice("Message split. Both parts retain the original evidence reference.");
  }
  function merge(index: number) {
    if (index >= c.messages.length - 1) return;
    const a = c.messages[index], b = c.messages[index + 1], sameSource = a.sourceScreenshotId === b.sourceScreenshotId && a.bbox && b.bbox;
    const additionalSources = [...a.additionalSources, ...b.additionalSources];
    if (!sameSource && a.bbox && b.bbox && b.sourceScreenshotId) additionalSources.push({ screenshotId: b.sourceScreenshotId, bbox: b.bbox });
    const merged = modifyMessage(a, {
      correctedText: displayText(a) + "\n" + displayText(b), originalText: [a.originalText, b.originalText].filter(Boolean).join("\n"),
      speakerId: a.speakerId === b.speakerId ? a.speakerId : "unknown", timestamp: a.timestamp === b.timestamp ? a.timestamp : null,
      bbox: sameSource ? union(a.bbox!, b.bbox!) : a.bbox ?? b.bbox, sourceScreenshotId: a.sourceScreenshotId ?? b.sourceScreenshotId,
      additionalSources, ocrConfidence: a.ocrConfidence === null || b.ocrConfidence === null ? null : Math.min(a.ocrConfidence, b.ocrConfidence),
      uncertain: true, unreadable: a.unreadable || b.unreadable,
    });
    const messages = [...c.messages]; messages.splice(index, 2, merged);
    setConversation(draftUpdate(c, { messages })); select(merged);
  }
  function exportJson() {
    const validated = ConversationSchema.safeParse(c);
    if (!validated.success) { setNotice("Some fields are invalid. Review and correct them before export."); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(validated.data, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = c.id + "-" + c.verificationStatus + ".json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function verify() {
    if (!checked) return;
    if (!c.messages.length || c.messages.some(m => !displayText(m).trim() && !m.unreadable)) {
      setNotice("Add at least one message and fill any empty messages or mark them unreadable."); dialog.current?.close(); return;
    }
    try { setConversation(confirmConversation(c)); setNotice("Conversation verified. Export the structured evidence when ready."); dialog.current?.close(); }
    catch { setNotice("Some conversation fields are invalid. Review the edits before verifying."); dialog.current?.close(); }
  }
  return <>
    <div className="review-summary"><div className="summary-stat"><small>MESSAGES</small><strong>{c.messages.length}</strong></div><div className="summary-stat"><small>NEEDS ATTENTION</small><strong className={unresolved ? "warning-color" : ""}>{unresolved}</strong></div><div className="summary-stat"><small>SOURCE IMAGES</small><strong>{c.screenshots.length}</strong></div></div>
    <div className="speaker-editor">{c.speakers.map((s, i) => <label key={s.id}><span className={"speaker-dot speaker-" + i}/><span>{i === 0 ? "Speaker A" : "Speaker B"}</span><input aria-label={"Rename speaker " + (i === 0 ? "A" : "B")} placeholder={i === 0 ? "Left participant" : "Right participant"} value={s.displayName ?? ""} maxLength={100} disabled={busy} onChange={e => setConversation(draftUpdate(c, { speakers: c.speakers.map(x => x.id === s.id ? { ...x, displayName: e.target.value || null } : x) }))}/></label>)}</div>
    {c.warnings.length > 0 && <div className="warnings"><button className="warnings-toggle" onClick={() => setWarningsOpen(!warningsOpen)} aria-expanded={warningsOpen}><CircleAlert size={17}/><strong>{c.warnings.length} extraction notes</strong><ChevronDown className={warningsOpen ? "rotated" : ""} size={16}/></button>{warningsOpen && <ul>{c.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}</div>}
    <div className="transcript-toolbar"><span className="eyebrow">TRANSCRIPT / CHRONOLOGICAL ORDER</span><label><input type="checkbox" checked={filter} onChange={e => setFilter(e.target.checked)}/> Needs attention only</label></div>
    <div className="messages">
      {c.messages.map((m, i) => {
        const needsReview = isUncertain(m);
        if (filter && !needsReview) return null;
        const sourceIndex = uploads.findIndex(u => u.metadata.id === m.sourceScreenshotId);
        return <article key={m.id} className={"message-row " + m.speakerId + " " + (selectedMessage === m.id ? "message-selected" : "")}>
          <div className="message-index">{String(i + 1).padStart(2, "0")}</div><div className={"message-bubble " + (needsReview ? "uncertain" : "")} onFocus={() => select(m)}>
            <div className="message-meta"><button className="speaker-link" onClick={() => select(m)}><span className={"speaker-dot " + (m.speakerId === "speaker-a" ? "speaker-0" : m.speakerId === "speaker-b" ? "speaker-1" : "speaker-unknown")}/>{speakerName(m.speakerId, c)}</button><span className="message-tags">{m.userModified && <span className="tag edited">{m.extractionMethod === "manual" ? "Added" : "Edited"}</span>}{m.extractionMethod === "vision" && <span className="tag vision">Vision</span>}{needsReview && <span className="tag warn"><CircleAlert size={12}/> Review</span>}{m.verificationStatus === "verified" && <CheckCircle2 size={14} className="accent"/>}</span></div>
            <textarea ref={node => { if (node) fields.current.set(m.id, node); else fields.current.delete(m.id); }} aria-label={"Message " + (i + 1) + " text"} rows={Math.min(7, Math.max(2, displayText(m).split("\n").length))} maxLength={20000} value={displayText(m)} disabled={busy} placeholder={m.unreadable ? "[Unreadable]" : "Enter message text"} onChange={e => change(m.id, { correctedText: e.target.value })}/>
            {m.correctedText !== null && m.extractionMethod !== "manual" && <details className="raw-text"><summary>Original OCR</summary><p>{m.originalText || "(No matching OCR text)"}</p></details>}
            <div className="message-controls"><select aria-label={"Message " + (i + 1) + " speaker"} value={m.speakerId} disabled={busy} onChange={e => change(m.id, { speakerId: e.target.value as SpeakerId })}><option value="speaker-a">{speakerName("speaker-a", c)}</option><option value="speaker-b">{speakerName("speaker-b", c)}</option><option value="unknown">Unknown</option></select><input aria-label={"Message " + (i + 1) + " timestamp"} placeholder="No timestamp" value={m.timestamp ?? ""} maxLength={100} disabled={busy} onChange={e => change(m.id, { timestamp: e.target.value || null })}/></div>
            <div className="message-flags"><label><input type="checkbox" checked={m.uncertain} disabled={busy} onChange={e => change(m.id, { uncertain: e.target.checked })}/> Uncertain</label><label><input type="checkbox" checked={m.unreadable} disabled={busy} onChange={e => change(m.id, { unreadable: e.target.checked })}/> Unreadable</label><button className="source-link" onClick={() => select(m)}>{sourceIndex >= 0 ? "Source " + (sourceIndex + 1) : "Manual · no box"}{m.ocrConfidence !== null && " · " + Math.round(m.ocrConfidence) + "% OCR"}</button></div>
            {m.additionalSources.length > 0 && <div className="alternate-sources">{m.additionalSources.map((ref, i) => <button key={ref.screenshotId + i} onClick={() => { setSelectedMessage(m.id); setActiveSource(ref.screenshotId); }}>Also in source {uploads.findIndex(u => u.metadata.id === ref.screenshotId) + 1}</button>)}</div>}
            <div className="message-actions"><button disabled={busy || i === 0} title="Move message up" onClick={() => reorder(i, i - 1)}><ArrowUp size={15}/></button><button disabled={busy || i === c.messages.length - 1} title="Move message down" onClick={() => reorder(i, i + 1)}><ArrowDown size={15}/></button><button disabled={busy} title="Split message at text cursor" onMouseDown={e => e.preventDefault()} onClick={() => split(i)}><Split size={15}/> Split</button><button disabled={busy || i === c.messages.length - 1} title="Merge with next message" onClick={() => merge(i)}><Layers size={15}/> Merge next</button><button disabled={busy} title="Delete message" className="delete-message" onClick={() => remove(m.id)}><Trash2 size={15}/></button></div>
          </div>
        </article>;
      })}
      {(!c.messages.length || (filter && !unresolved)) && <p className="transcript-empty">{filter ? "No messages marked for attention." : "No messages yet. Add missing text from the screenshot."}</p>}
      <button className="add-message" disabled={busy} onClick={add}><Plus size={17}/> Add missing message</button>
    </div>
    <div className="review-footer"><div><strong>{verified ? "Evidence verified" : "Ready to finalize?"}</strong><p>{verified ? "Further edits return the record to draft." : "Compare every message with the evidence first."}</p></div><div className="footer-actions"><button className="secondary-button" disabled={busy} onClick={exportJson}><FileJson size={17}/> Export JSON</button><button className="primary-button" disabled={busy || verified || !c.messages.length} onClick={() => { setChecked(false); dialog.current?.showModal(); }}><CheckCircle2 size={17}/>{verified ? "Verified" : "Verify conversation"}</button></div></div>
    <dialog ref={dialog} className="modal" aria-labelledby="confirm-title"><button className="modal-close" aria-label="Close confirmation" onClick={() => dialog.current?.close()}><X size={20}/></button><div className="modal-icon"><ShieldCheck size={26}/></div><h2 id="confirm-title">Verify this conversation?</h2><p>You are confirming the messages, order, speaker assignments, and residual uncertainty accurately reflect the supplied screenshots.</p>{unresolved > 0 && <div className="modal-warning"><CircleAlert size={18}/> {unresolved} messages still have uncertainty or low OCR confidence. These flags remain in the record.</div>}<label className="confirm-check"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)}/> I have inspected the screenshots and transcript, including uncertain or unreadable content.</label><div className="modal-buttons"><button className="secondary-button" onClick={() => dialog.current?.close()}>Keep reviewing</button><button className="primary-button" disabled={!checked} onClick={verify}><Check size={18}/> Confirm verification</button></div></dialog>
  </>;
}
