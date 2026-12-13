"use client";
import { useRef, useState, type ReactNode } from "react";
import { OfficeDialogue, OfficeDialog, type OfficeView } from "./office-controls";
import TrialIntake from "./trial-intake";
import type { PlayableCase } from "../lib/courtroom/cases";
import { ConversationSchema, type Conversation, type Message, type SpeakerId } from "../lib/schema";
import { displayText, LOW_CONFIDENCE, union } from "../lib/reconstruction";
import { confirmConversation, createManualMessage, draftUpdate, modifyMessage } from "../lib/verification";
import { move, type EvidenceState } from "./use-evidence";

const isUncertain = (m: Message) => m.uncertain || m.unreadable || m.speakerId === "unknown" || (m.ocrConfidence !== null && m.ocrConfidence < LOW_CONFIDENCE);
const speakerName = (id: SpeakerId, c: Conversation) => id === "unknown" ? "Unknown speaker" : c.speakers.find(s => s.id === id)?.displayName ?? (id === "speaker-a" ? "Speaker A" : "Speaker B");
export default function Review({ state, conversation: c, view, show, available, play, options }: {
  state: EvidenceState; conversation: Conversation; view: OfficeView; show: (view: OfficeView) => void;
  options: ReactNode; available: boolean; play: (trial: PlayableCase) => void;
}) {
  const { busy, uploads, selectedMessage, setSelectedMessage, setActiveSource, setConversation, setNotice } = state;
  const [checked, setChecked] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const unresolved = c.messages.filter(isUncertain).length, verified = c.verificationStatus === "verified";
  const index = Math.max(0, c.messages.findIndex(m => m.id === selectedMessage));
  const message = c.messages[index];
  const close = () => show("scene");
  const select = (m: Message) => { setSelectedMessage(m.id); if (m.sourceScreenshotId) setActiveSource(m.sourceScreenshotId); };
  function change(id: string, patch: Partial<Message>) {
    setConversation(current => current ? draftUpdate(current, { messages: current.messages.map(m => m.id === id ? modifyMessage(m, patch) : m) }) : current);
  }
  function reorder(index: number, to: number) {
    const messages = move(c.messages, index, to).map((m, i) => i === index || i === to ? modifyMessage(m, {}) : m);
    setConversation(draftUpdate(c, { messages }));
  }
  async function remove(id: string) {
    if (!await state.confirmChange("Remove this message from the transcript?", "Delete message")) return;
    setConversation(draftUpdate(c, { messages: c.messages.filter(m => m.id !== id) }));
    const next = c.messages[index + 1] ?? c.messages[index - 1];
    if (next) select(next); else { setSelectedMessage(null); close(); }
  }
  function add() {
    const message = createManualMessage(""), index = c.messages.findIndex(m => m.id === selectedMessage);
    const messages = [...c.messages]; messages.splice(index >= 0 ? index + 1 : messages.length, 0, message);
    setConversation(draftUpdate(c, { messages })); setSelectedMessage(message.id); show("edit");
    field.current?.focus();
  }
  function split(index: number) {
    const m = c.messages[index], textarea = field.current;
    if (!textarea) return;
    const text = displayText(m), cursor = textarea.selectionStart;
    if (!text.slice(0, cursor).trim() || !text.slice(cursor).trim()) { setNotice("Place the text cursor where the message should split, then click Split."); textarea.focus(); return; }
    const first = modifyMessage(m, { correctedText: text.slice(0, cursor), uncertain: true });
    const second = modifyMessage({ ...m, id: "split-" + crypto.randomUUID() }, { correctedText: text.slice(cursor), timestamp: null, uncertain: true });
    const messages = [...c.messages]; messages.splice(index, 1, first, second);
    setConversation(draftUpdate(c, { messages })); select(second); setNotice("Message split. Both parts retain the original evidence reference.");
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
      setNotice("Add at least one message and fill any empty messages or mark them unreadable."); close(); return;
    }
    try { setConversation(confirmConversation(c)); setNotice(""); show("trial"); }
    catch { setNotice("Some conversation fields are invalid. Review the edits before verifying."); close(); }
  }
  function checkRecord() { setChecked(false); show("verify"); }
  function next() {
    if (index + 1 < c.messages.length) select(c.messages[index + 1]);
    else if (verified) show("trial");
    else if (message) checkRecord();
    else add();
  }
  const originalSpeaker = message ? speakerName(message.speakerId, c) : "Phoenix";
  return <>
    {message && <button className="office-start-trial" disabled={state.uploading}
      onClick={verified ? () => show("trial") : checkRecord}>Start Trial</button>}
    <OfficeDialogue speaker={originalSpeaker} next={next} label={index + 1 < c.messages.length ? "Next message" : verified ? "Prepare trial" : message ? "Review verification" : "Add message"}>
      {message ? displayText(message) || (message.unreadable ? "[Unreadable]" : "[Empty message]") : "I couldn’t read any messages. Can you enter the first one?"}
    </OfficeDialogue>
    <div className="office-tools">
      {message && <>
        <select className="office-page-picker" aria-label="Choose message" value={index} onChange={e => select(c.messages[Number(e.target.value)])}>
          {c.messages.map((m,i) => <option key={m.id} value={i}>{i+1} / {c.messages.length}</option>)}
        </select>
        <button aria-label={isUncertain(message) ? "Review message" : "Edit message"} onClick={() => show("edit")}>{isUncertain(message) ? "Review" : "Edit"}{message.userModified && " *"}</button>
      </>}
      {!message ? <button onClick={add}>Add missing message</button> : !verified && <button aria-label="Verify conversation" onClick={checkRecord}>Verify</button>}
    </div>
    <OfficeDialog title="Edit message" open={view === "edit"} close={close}>
      {message && <>
        <label>Message {index+1}<textarea ref={field} aria-label={"Message " + (index+1) + " text"} value={displayText(message)} rows={3} maxLength={20000} onChange={e => change(message.id, {correctedText:e.target.value})}/></label>
        <div className="office-fields"><label>Speaker<select value={message.speakerId} onChange={e => change(message.id,{speakerId:e.target.value as SpeakerId})}>{(["speaker-a","speaker-b","unknown"] as const).map(id => <option key={id} value={id}>{speakerName(id,c)}</option>)}</select></label>
        <label>Timestamp<input value={message.timestamp ?? ""} placeholder="Unknown" maxLength={100} onChange={e => change(message.id,{timestamp:e.target.value || null})}/></label></div>
        <div className="office-checks"><label className="office-check"><input type="checkbox" checked={message.uncertain} onChange={e => change(message.id,{uncertain:e.target.checked})}/> Uncertain</label><label className="office-check"><input type="checkbox" checked={message.unreadable} onChange={e => change(message.id,{unreadable:e.target.checked})}/> Unreadable</label></div>
        <p className="office-detail">{[message.extractionMethod === "manual" ? "Added manually" : message.extractionMethod === "vision" ? "Checked with DeepSeek" : "Local OCR", message.ocrConfidence !== null && Math.round(message.ocrConfidence) + "% OCR confidence", message.userModified && "Edited"].filter(Boolean).join(" · ")}</p>
        {message.correctedText !== null && message.extractionMethod !== "manual" && <details><summary>Original OCR</summary><p>{message.originalText || "[Unreadable]"}</p></details>}
        {message.additionalSources.map((ref,i) => <button key={i} onClick={() => {setActiveSource(ref.screenshotId); show("original");}}>Also in source {uploads.findIndex(u=>u.metadata.id===ref.screenshotId)+1}</button>)}
        <div className="office-actions"><button disabled={index===0} onClick={() => reorder(index,index-1)}>Move up</button><button disabled={index===c.messages.length-1} onClick={() => reorder(index,index+1)}>Move down</button><button title="Split message at text cursor" onMouseDown={e=>e.preventDefault()} onClick={()=>split(index)}>Split</button><button disabled={index===c.messages.length-1} onClick={()=>merge(index)}>Merge next</button><button onClick={()=>remove(message.id)}>Delete message</button></div>
        <div className="office-actions"><button onClick={add}>Add missing message</button><button className="office-primary" onClick={close}>Done</button></div>
        {state.notice && <p role="status">{state.notice}</p>}
      </>}
    </OfficeDialog>
    <OfficeDialog title="Speaker names" open={view==="speakers"} close={close}>
      {c.speakers.map((s,i)=><label key={s.id}>Speaker {i===0 ? "A" : "B"}<input aria-label={"Rename speaker " + (i===0 ? "A" : "B")} value={s.displayName ?? ""} maxLength={100} onChange={e=>{
        const name = e.target.value;
        state.setSpeakerNames(current => ({...current, [s.id]: name.trim() || undefined}));
        setConversation(draftUpdate(c,{speakers:c.speakers.map(x=>x.id===s.id ? {...x,displayName:name || null} : x)}));
      }}/></label>)}
      <button className="office-primary" onClick={close}>Done</button>
    </OfficeDialog>
    <OfficeDialog title="Extraction notes" open={view==="notes"} close={close}>
      {c.warnings.map((w,i)=><p key={i}>{w}</p>)}
      {unresolved>0 && <p>{unresolved} {unresolved===1 ? "message needs" : "messages need"} review.</p>}
      <div className="office-actions">{c.messages.map((m,i)=>isUncertain(m) && <button key={m.id} onClick={()=>{select(m);show("edit");}}>Message {i+1}</button>)}</div>
    </OfficeDialog>
    <OfficeDialog title="Verify conversation?" open={view==="verify"} close={close}>
      {unresolved>0 && <p>{unresolved} {unresolved===1 ? "message has" : "messages have"} uncertain text or speaker assignments. These flags stay in the record.</p>}
      <label className="office-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>I have inspected the screenshots, messages, speakers and order, including any unreadable text.</label>
      <div className="office-actions"><button onClick={close}>Keep reviewing</button><button className="office-primary" disabled={!checked || busy} onClick={verify}>Confirm verification</button></div>
    </OfficeDialog>
    {verified && <TrialIntake key={c.id+c.verifiedAt} open={view==="trial"} close={close} conversation={c} available={available} play={trial=>{close();play(trial);}}/>}
    <OfficeDialog title="Options" open={view==="options"} close={close}><div className="office-menu-items">
      <button onClick={add}>Add missing message</button>
      <button onClick={()=>show("speakers")}>Speaker names</button>
      {(!!c.warnings.length || unresolved>0) && <button onClick={()=>show("notes")}>Extraction notes</button>}
      <button onClick={()=>{exportJson();close();}}>Export JSON</button>
      {options}
    </div></OfficeDialog>
  </>;
}
