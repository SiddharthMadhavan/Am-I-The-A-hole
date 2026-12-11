"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Evidence } from "../../lib/courtroom/events";

export default function OriginalConversation({ evidence, onClose }: { evidence: Evidence[]; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const messages = evidence.filter(item => item.kind === "message");
  const participants = [...new Set(messages.map(message => message.speaker))];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    listRef.current?.focus();
    return () => dialog.close();
  }, []);

  return <dialog ref={dialogRef} className="court-thread" aria-labelledby="conversation-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section>
      <header>
        <div><h2 id="conversation-title">Original conversation</h2><p>{participants.join(" & ")}</p></div>
        <button className="court-icon" type="button" aria-label="Close original conversation" onClick={onClose}><X/></button>
      </header>
      <ol ref={listRef} tabIndex={0} aria-label="Messages in chronological order">
        {messages.map(message => <li key={message.id}>
          <div><b>{message.speaker}</b>{message.time && <span>{message.time}</span>}</div>
          <p>{message.message}</p>
        </li>)}
      </ol>
    </section>
  </dialog>;
}
