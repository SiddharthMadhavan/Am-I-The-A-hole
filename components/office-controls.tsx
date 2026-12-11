"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type OfficeView = "scene" | "options" | "files" | "original" | "settings" | "extract" | "edit" | "speakers" | "notes" | "verify" | "trial";

export type ConfirmChange = (message: string, action: string) => Promise<boolean>;

export function useOfficeConfirmation() {
  const [prompt, setPrompt] = useState<{ message: string; action: string } | null>(null);
  const answer = useRef<((ok: boolean) => void) | null>(null);
  const ask: ConfirmChange = useCallback((message, action) => {
    if (answer.current) return Promise.resolve(false);
    return new Promise(resolve => { answer.current = resolve; setPrompt({message, action}); });
  }, []);
  function finish(ok: boolean) {
    answer.current?.(ok);
    answer.current = null;
    setPrompt(null);
  }
  useEffect(() => () => { answer.current?.(false); answer.current = null; }, []);
  const confirmation = <OfficeDialog title={prompt?.action ?? "Confirm change"} open={!!prompt} close={() => finish(false)}>
    <p>{prompt?.message}</p><div className="office-actions"><button onClick={() => finish(false)}>Cancel</button>
    <button className="office-primary" onClick={() => finish(true)}>{prompt?.action}</button></div>
  </OfficeDialog>;
  return { ask, confirmation };
}

export function OfficeDialog({ title, open, close, children, wide = false }: {
  title: string; open: boolean; close: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className={"office-dialog" + (wide ? " office-dialog-wide" : "")} aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) { const b = e.currentTarget.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close(); } }}>
    <header><h2>{title}</h2><button type="button" aria-label={"Close " + title.toLowerCase()} onClick={close}>×</button></header>
    <div className="office-dialog-body">{open && children}</div>
  </dialog>;
}

export function OfficeDialogue({ speaker = "Phoenix", children, next, label }: {
  speaker?: string; children: ReactNode; next?: () => void; label?: string;
}) {
  return <section className="office-dialogue" aria-label="Dialogue">
    <span className="office-name"><span>{speaker}</span></span>
    <div className="office-line" tabIndex={0}>{children}</div>
    {next && <button type="button" className="office-arrow" aria-label={label} title={label} onClick={next}/>}
  </section>;
}
