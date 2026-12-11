"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, Fingerprint, ImagePlus, Info, LockKeyhole, MessageSquare, ScanLine, ShieldCheck, Trash2, X } from "lucide-react";
import { useEvidence } from "./use-evidence";
import Sources from "./sources";
import Review from "./review";
import { platformLabels } from "../lib/schema";

export default function EvidenceDesk({ visionAvailable }: { visionAvailable: boolean }) {
  const state = useEvidence(visionAvailable);
  const { conversation, uploads, notice, setNotice, clearAll, uploading, busy } = state;
  const stage = conversation?.verificationStatus === "verified" ? 3 : conversation ? 2 : 1;
  const [sessionKey, setSessionKey] = useState(0);
  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-icon"><Fingerprint size={25}/></div><div><strong>Evidence<span>Desk</span></strong><small>ARGUMENT ANALYSIS WORKSPACE</small></div></div>
      <div className="top-right"><span className="privacy-chip"><LockKeyhole size={14}/> Private session</span><span className="divider"/><button className="text-button danger" onClick={() => { clearAll(); setSessionKey(k => k + 1); }} disabled={!uploads.length && !conversation && !uploading}><Trash2 size={16}/> Clear session</button></div>
    </header>
    <main className="workspace">
      <section className="intro">
        <div><div className="eyebrow"><span className="live-dot"/> MODULE 01 / EVIDENCE INTAKE</div><h1>Reconstruct the conversation<span className="accent">.</span></h1><p>Turn chat screenshots into a structured record, then verify every message against its source.</p></div>
        <div className="stepper" aria-label="Workflow progress">{["Upload", "Review", "Verified"].map((label, i) => <div className="step-item" key={label}><div className={"step " + (stage >= i + 1 ? "active" : "")}><span>{stage > i + 1 ? <Check size={14}/> : String(i + 1).padStart(2, "0")}</span>{label}</div>{i < 2 && <span className="step-line"/>}</div>)}</div>
      </section>
      {notice && <div className="notice" role="status"><Info size={18}/><span>{notice}</span><button title="Dismiss notice" onClick={() => setNotice("")}><X size={16}/></button></div>}
      <div className="desk-grid">
        <Sources state={state} visionAvailable={visionAvailable}/>
        <section className="panel review-panel">
          <div className="panel-heading"><div className="heading-icon"><MessageSquare size={19}/></div><div><h2>Reconstructed conversation</h2><p>{conversation ? conversation.messages.length + " messages · " + platformLabels[conversation.platform] : "Your transcript will appear here"}</p></div><span className={"status-badge " + (stage === 3 ? "verified" : "")}><span/>{stage === 3 ? "Verified" : conversation ? "Draft" : "Awaiting extraction"}</span></div>
          {conversation ? <Review key={conversation.id + sessionKey} state={state} conversation={conversation}/> : <div className="empty-state">
            <div className="empty-illustration" aria-hidden="true"><div className="illustration-card"><div className="illus-top"><span/><span/><span/></div><div className="illus-bubble left"><span/><span/></div><div className="illus-bubble right"><span/><span/></div><div className="illus-bubble left short"><span/></div></div><div className="floating-scan"><ScanLine size={27}/></div><div className="floating-check"><CheckCircle2 size={23}/></div></div>
            <div className="eyebrow">READY WHEN YOU ARE</div><h3>{busy ? "Reading your screenshots…" : "A clearer picture starts here"}</h3><p>{busy ? "OCR runs in a browser worker. The original images remain untouched." : "Upload one or more screenshots and extract a conversation. Inspect, correct, and verify the record before exporting."}</p>
            <div className="empty-features"><div><ImagePlus size={18}/> Upload chat images</div><ArrowRight size={14}/><div><ScanLine size={18}/> Extract messages</div><ArrowRight size={14}/><div><ShieldCheck size={18}/> Verify evidence</div></div>
          </div>}
        </section>
      </div>
      <footer className="site-footer"><span><Fingerprint size={15}/> Evidence Desk · Phase 01</span><span>Local-first reconstruction <i/> Manual verification required</span><span><ArrowDownToLine size={14}/> JSON evidence export</span></footer>
    </main>
  </div>;
}
