"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FileText, BookOpen, X } from "lucide-react";
import { cast } from "../../lib/courtroom/assets";
import { WIDTH, HEIGHT, type Perspective } from "../../lib/courtroom/camera";
import type { DialogueView } from "../../lib/courtroom/dialogue";
import type { Evidence } from "../../lib/courtroom/events";
import { spareKey, type PlayableCase } from "../../lib/courtroom/cases";
import { CourtRuntime, initialCourtState, type CourtState } from "../../lib/courtroom/runtime";
import type { CourtAudio } from "../../lib/courtroom/audio";

export function useCourtRuntime(initial: Perspective = "judge", currentCase: PlayableCase = spareKey, audio?: CourtAudio) {
  const [state, setState] = useState<CourtState>(() => initialCourtState(initial, currentCase));
  const [runtime, setRuntime] = useState<CourtRuntime | null>(null);
  const canvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    const instance = new CourtRuntime(canvas, initial, currentCase, audio);
    const unsubscribe = instance.subscribe(setState);
    setRuntime(instance); void instance.initialize();
    return () => { unsubscribe(); instance.dispose(); };
  }, [initial, currentCase, audio]);
  return { runtime, state, canvasRef };
}
export function StageFrame({ canvasRef, children, className = "", onAdvance }: {
  canvasRef: (canvas: HTMLCanvasElement | null) => void | (() => void); children?: ReactNode; className?: string; onAdvance?: () => void;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = outer.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(entry.contentRect.width / WIDTH, entry.contentRect.height / HEIGHT));
    });
    observer.observe(element); return () => observer.disconnect();
  }, []);
  return <div ref={outer} className={"court-stage-viewport " + className}>
    <div className="court-stage-box" style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
      <div className="court-stage" style={{ transform: "scale(" + scale + ")" }} onClick={onAdvance}>
        <canvas ref={canvasRef} className="court-canvas" aria-label="Rendered courtroom scene"/>
        {children}
      </div>
    </div>
  </div>;
}
export function DialoguePanel({ view, hidden = false, onAdvance, disabled = false }: { view: DialogueView | null; hidden?: boolean; onAdvance?: () => void; disabled?: boolean }) {
  if (!view || hidden) return null;
  const presentation = cast[view.speaker];
  const renderLine = (line: {start:number;end:number}) => {
    const content:ReactNode[] = [];
    const limit=Math.max(line.start,Math.min(line.end,view.revealed));
    let cursor=line.start;
    for(const range of view.emphasis) {
      const start=Math.max(line.start,range.start),end=Math.min(limit,range.end);
      if(end<=start) continue;
      if(start>cursor)content.push(view.text.slice(cursor,start));
      content.push(<strong key={range.start}>{view.text.slice(start,end)}</strong>);
      cursor=end;
    }
    if(cursor<limit)content.push(view.text.slice(cursor,limit));
    return <span className="court-dialogue-line" key={line.start} data-start={line.start} data-end={line.end}>{content}</span>;
  };
  return <section className={"court-dialogue " + (view.interrupted ? "interrupted" : "")} aria-label="Dialogue panel" data-complete={view.complete} data-interrupted={view.interrupted} data-page={view.page} data-pages={view.pages}>
    <div className="court-nameplate"><span>{presentation.shortName}</span></div>
    <div className="court-dialogue-text" data-testid="dialogue-text">{view.lines.map(renderLine)}</div>
    <div className="court-dialogue-meta"><span>{view.interrupted ? "INTERRUPTED" : view.pages > 1 ? "PAGE " + view.page + " / " + view.pages : ""}</span></div>
    {!view.interrupted && <button aria-label="Skip dialogue" title="Advance dialogue (Space / Enter)" className="court-advance-arrow" disabled={disabled} onClick={onAdvance ? e => {e.stopPropagation();onAdvance();} : undefined}/>}
  </section>;
}
export const statusText: Record<Evidence["status"], string> = { unreviewed: "In record", presented: "Presented", challenged: "Under dispute", accepted: "Accepted", rejected: "Rejected" };
export function EvidenceCard({ evidence, perspective, onClick }: { evidence: Evidence; perspective: Perspective; onClick?: () => void }) {
  return <aside className={"court-evidence " + (perspective === "edgeworth" ? "evidence-left" : perspective === "evidence" ? "evidence-center" : "evidence-right")} aria-label="Presented evidence" data-evidence-id={evidence.id} data-status={evidence.status} onClick={e => { e.stopPropagation(); onClick?.(); }}>
    <div className="court-evidence-head"><FileText size={19}/><span>COURT RECORD</span><b>{evidence.id}</b></div>
    <div className="court-evidence-body"><small>{{ message: "EXHIBIT · MESSAGE", record: "EXHIBIT · LOAN RECORD", interpretation: "DISPUTED INTERPRETATION" }[evidence.kind]}</small><h3>{evidence.speaker}</h3>{evidence.time && <time>{evidence.time}</time>}
      <blockquote>“{evidence.message}”</blockquote>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {evidence.image && <img src={evidence.image} alt="Evidence attachment"/>}
      <p>{evidence.description}</p>
    </div><div className={"court-evidence-status status-" + evidence.status}>{statusText[evidence.status]}</div>
  </aside>;
}
export function RecordPanel({ evidence, selected, close }: { evidence: Evidence[]; selected: string | null; close: () => void }) {
  return <aside className="court-drawer" role="dialog" aria-label="Court record" onClick={e => e.stopPropagation()}>
    <header><BookOpen size={25}/><div><h2>Court record</h2></div><button className="court-icon" onClick={close} aria-label="Close court record"><X/></button></header>
    <div className="court-drawer-scroll">{evidence.map(item => <article key={item.id} className={"court-record-item " + (item.id === selected ? "record-selected" : "")}>
      <div><b>{item.id} · {item.speaker}</b><span className={"record-status status-" + item.status}>{statusText[item.status]}</span></div>
      {item.time && <small>{item.time}</small>}<p>“{item.message}”</p><small>{item.description}</small>
    </article>)}</div>
  </aside>;
}
