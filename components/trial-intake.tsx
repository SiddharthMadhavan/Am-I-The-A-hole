"use client";
import { OfficeDialog } from "./office-controls";
import { useEffect, useRef, useState } from "react";
import { prepareBrief, HearingSchema, TRIAL_REQUEST_LIMIT, TRIAL_TIMEOUT_MS, type Side } from "../lib/courtroom/brief";
import type { Conversation } from "../lib/schema";
import type { PlayableCase } from "../lib/courtroom/cases";

export default function TrialIntake({ conversation, available, play, open, close }: {
  open: boolean; close: () => void; conversation: Conversation; available: boolean; play: (trial: PlayableCase) => void;
}) {
  const [subject, setSubject] = useState<Side | "">("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const [cases, setCases] = useState<Partial<Record<Side, PlayableCase>>>({});
  useEffect(() => () => { pending.current?.abort(); }, []);
  const cached = !!subject && !!cases[subject];
  async function enter() {
    if (!subject || pending.current) return;
    const existing = cases[subject];
    if (existing) { play(existing); return; }
    if (!consent || !available) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setError("");
    try {
      const brief = prepareBrief(conversation, subject);
      const response = await fetch("/api/trial", { method:"POST", cache:"no-store", headers:{"content-type":"application/json"},
        body: JSON.stringify({consent:true, maxRequests:TRIAL_REQUEST_LIMIT, brief}), signal:AbortSignal.any([controller.signal, AbortSignal.timeout(TRIAL_TIMEOUT_MS + 10_000)]) });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Trial generation failed.");
      const { buildGeneratedCase } = await import("../lib/courtroom/generated-case");
      const trial = buildGeneratedCase(brief, HearingSchema.parse(data));
      if (!controller.signal.aborted) { setCases(current => ({ ...current, [subject]:trial })); play(trial); }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && !(err instanceof SyntaxError) && err.name !== "ZodError" ? err.message : "The courtroom received an invalid response. Your evidence is still available.");
    } finally { if (!controller.signal.aborted) { pending.current = null; setBusy(false); } }
  }
  function cancel() { pending.current?.abort(); pending.current = null; setBusy(false); setError("Generation cancelled."); }
  return <OfficeDialog title="Enter court" open={open} close={() => { if (pending.current) cancel(); close(); }}>
    <label>Whose actions should the judge evaluate?
      <select value={subject} disabled={busy} onChange={e=>{setSubject(e.target.value as Side);setConsent(false);setError("");}}>
        <option value="">Choose a participant</option>
        {conversation.speakers.map(s=><option value={s.id} key={s.id}>{s.displayName ?? (s.id === "speaker-a" ? "Speaker A" : "Speaker B")}</option>)}
      </select>
    </label>
    {!available && <p>Trial generation needs a server API key. The Spare Key is available as a local example.</p>}
    {!cached && <label className="office-check"><input type="checkbox" checked={consent} disabled={busy || !available} onChange={e=>setConsent(e.target.checked)}/>
      Send the verified messages, participant names and timestamps to Sarvam for this trial. Up to {TRIAL_REQUEST_LIMIT} AI requests, three per attorney and one for the judge.</label>}
    <button type="button" className="office-primary" disabled={!subject || busy || (!cached && (!consent || !available))} onClick={enter}>
      {busy ? "Preparing the arguments and ruling…" : cached ? "Replay generated trial" : "Generate trial"}
    </button>
    {busy && <button  onClick={cancel}>Cancel generation</button>}
    {error && <p role="alert">{error}</p>}
  </OfficeDialog>;
}
