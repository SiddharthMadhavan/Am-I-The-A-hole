import type { Speaker } from "./assets";
import type { DialoguePayload, Interruption } from "./events";
import { abortError } from "./clock";

export interface Emphasis { start: number; end: number }
export interface LineRange { start: number; end: number }
export interface Page { start: number; end: number; text: string; lines: LineRange[] }
export interface DialogueView {
  speaker: Speaker; talkPose?: string; text: string; revealed: number; emphasis: Emphasis[];
  page: number; pages: number; complete: boolean; interrupted: boolean; lines: LineRange[];
}
export interface HistoryEntry { speaker: Speaker; text: string; interrupted: boolean }
export function parseEmphasis(input: string) {
  const chunks = input.split("**"), emphasis: Emphasis[] = [];
  let text = "";
  chunks.forEach((chunk, index) => { const start = text.length; text += chunk; if (index % 2 === 1) emphasis.push({ start, end: text.length }); });
  return { text, emphasis };
}
// Measure actual font width in the browser; a deterministic approximation is
// used in unit tests. Pages preserve source offsets for interruption/resumption.
export function paginate(text: string, measure: (text: string) => number = value => value.length * 21, maxWidth = 878, maxLines = 3): Page[] {
  const pages: Page[] = [];
  let start = 0, lineStart = 0, line = "", end = 0;
  let lines: LineRange[] = [];
  const tokens = text.match(/\S+[^\S\n]*|\n|[^\S\n]+/gu) ?? [];
  const addPage = () => {
    if (end > start) pages.push({ start, end, text: text.slice(start, end), lines: lines.map(r => ({start:r.start-start,end:r.end-start})) });
    start = end; lines = [];
  };
  const finishLine = (lineEnd = end) => {
    lines.push({ start: lineStart, end: lineEnd });
    lineStart = end; line = "";
    if (lines.length >= maxLines) addPage();
  };
  for (const token of tokens) {
    const parts = measure(token) > maxWidth && token !== "\n" ? Array.from(token) : [token];
    for (const part of parts) {
      if (part === "\n") {
        end += part.length;
        finishLine(end - part.length);
        continue;
      }
      if (line && measure(line + part) > maxWidth) {
        finishLine();
      }
      end += part.length; line += part;
    }
  }
  if (end > lineStart) finishLine();
  if (lines.length) addPage();
  return pages.length ? pages : [{ start: 0, end: text.length, text, lines:[{start:0,end:text.length}] }];
}
export function interruptionIndex(text: string, trigger: Interruption) {
  if (trigger.kind === "character") return Math.min(text.length, trigger.value);
  if (trigger.kind === "word") {
    const matches = [...text.matchAll(/\S+/gu)], word = matches[Math.min(matches.length - 1, trigger.value - 1)];
    return word ? (word.index ?? 0) + word[0].length : text.length;
  }
  if (trigger.kind === "sentence") {
    const matches = [...text.matchAll(/[.!?…]+(?:["”’']|\s|$)/gu)], match = matches[trigger.value - 1];
    return match ? (match.index ?? 0) + match[0].length : text.length;
  }
  return text.length;
}
type Active = {
  payload: DialoguePayload; text: string; emphasis: Emphasis[]; pages: Page[];
  page: number; index: number; elapsed: number; credit: number; complete: boolean; held: number; lastBeat: number;
  resolve: (value: "advanced" | "interrupted") => void;
  reject: (error: Error) => void; cleanup: () => void;
};
export const defaultDialogue = { speed: 16, autoplay: false };

export class DialogueEngine {
  speed = defaultDialogue.speed;
  autoplay = defaultDialogue.autoplay;
  private active?: Active;
  private saved?: Pick<Active, "payload" | "page" | "index" | "elapsed">;
  private pending?: { at: Interruption; preserve: boolean; resolve: (result: boolean) => void; cleanup: () => void };
  private measure?: (value: string) => number;
  constructor(private callbacks: {
    view: (view: DialogueView | null) => void;
    talking: (speaker: Speaker, pose: string | undefined) => void;
    resting: (speaker: Speaker, pose: string | undefined, talkPose: string | undefined) => void;
    blip: (speaker: Speaker) => void;
    history: (entry: HistoryEntry) => void;
  }, measure?: (value: string) => number) { this.measure = measure; }
  get speaking() { return Boolean(this.active && !this.active.complete); }
  get isActive() { return Boolean(this.active); }
  private publish(interrupted = false) {
    const a = this.active;
    if (!a) { this.callbacks.view(null); return; }
    const p = a.pages[a.page];
    this.callbacks.view({
      speaker: a.payload.speaker, talkPose: a.payload.talkPose, text: p.text, revealed: Math.max(0, a.index - p.start),
      emphasis: a.emphasis.filter(e => e.end > p.start && e.start < p.end).map(e => ({ start: Math.max(0, e.start - p.start), end: Math.min(p.end, e.end) - p.start })),
      lines: p.lines, page: a.page + 1, pages: a.pages.length, complete: a.complete, interrupted,
    });
  }
  start(payload: DialoguePayload, signal?: AbortSignal, resume?: { page: number; index: number; elapsed: number }): Promise<"advanced" | "interrupted"> {
    this.cancel();
    if (signal?.aborted) return Promise.reject(abortError());
    const { text, emphasis } = parseEmphasis(payload.text), pages = paginate(text, this.measure);
    return new Promise((resolve, reject) => {
      const cancel = () => this.cancel();
      const cleanup = () => signal?.removeEventListener("abort", cancel);
      this.active = { payload, text, emphasis, pages, page: resume?.page ?? 0, index: resume?.index ?? 0, elapsed: resume?.elapsed ?? 0, credit: 0, complete: false, held: 0, lastBeat: -Infinity, resolve, reject, cleanup };
      signal?.addEventListener("abort", cancel, { once: true });
      this.callbacks.talking(payload.speaker, payload.talkPose);
      this.publish();
    });
  }
  resume(signal?: AbortSignal) {
    const saved = this.saved; this.saved = undefined;
    if (!saved) return Promise.resolve("advanced" as const);
    return this.start(saved.payload, signal, saved);
  }
  scheduleInterrupt(at: Interruption | undefined, preserve: boolean, signal?: AbortSignal): Promise<boolean> {
    if (!this.active) return Promise.resolve(false);
    if (!at) { this.interrupt(preserve); return Promise.resolve(true); }
    this.clearPending(false);
    return new Promise(resolve => {
      const cancel = () => this.clearPending(false);
      this.pending = { at, preserve, resolve, cleanup: () => signal?.removeEventListener("abort", cancel) };
      signal?.addEventListener("abort", cancel, { once: true });
      this.checkInterrupt();
    });
  }
  private clearPending(result: boolean) {
    const pending = this.pending; this.pending = undefined;
    pending?.cleanup(); pending?.resolve(result);
  }
  private checkInterrupt() {
    const a = this.active, pending = this.pending;
    if (!a || !pending) return false;
    const reached = pending.at.kind === "elapsed" ? a.elapsed >= pending.at.value : a.index >= interruptionIndex(a.text, pending.at);
    if (!reached) return false;
    this.interrupt(pending.preserve); return true;
  }
  interrupt(preserve = false) {
    const a = this.active;
    if (!a) return;
    this.callbacks.resting(a.payload.speaker, a.payload.restPose, a.payload.talkPose);
    if (preserve) this.saved = { payload: a.payload, page: a.page, index: a.index, elapsed: a.elapsed };
    else this.saved = undefined;
    this.callbacks.history({ speaker: a.payload.speaker, text: a.text.slice(0, a.index), interrupted: true });
    a.complete = true; this.publish(true); this.active = undefined; a.cleanup(); a.resolve("interrupted");
    this.clearPending(true);
  }
  private delay(character: string, index: number) {
    const a = this.active;
    const explicit = a?.payload.pauses?.find(p => p.after === index)?.ms ?? 0;
    return 1000 / this.speed + (/[.!?…]/u.test(character) ? 180 : /[,;:\u2014]/u.test(character) ? 80 : 0) + explicit;
  }
  tick(dt: number) {
    const a = this.active;
    if (!a) return;
    a.elapsed += dt;
    if (this.checkInterrupt()) return;
    if (a.complete) {
      if (!this.autoplay) return;
      a.held += dt;
      if (a.held >= (a.payload.holdMs ?? 1200)) this.advance();
      return;
    }
    a.credit += dt;
    const p = a.pages[a.page];
    let changed = false;
    while (a.index < p.end && a.credit >= this.delay(a.text[a.index - 1] ?? "", a.index)) {
      a.credit -= this.delay(a.text[a.index - 1] ?? "", a.index);
      const char = a.text[a.index]; a.index++; changed = true;
      if (this.checkInterrupt()) return;
      const interval = a.payload.speaker === "judge" ? 130 : a.payload.speaker === "edgeworth" ? 108 : 96;
      if (a.elapsed - a.lastBeat >= interval && /[\p{L}\p{N}]/u.test(char)) {
        a.lastBeat = a.elapsed;
        this.callbacks.blip(a.payload.speaker);
      }
    }
    if (a.index >= p.end) this.finishPage();
    else if (changed) this.publish();
  }
  private finishPage() {
    const a = this.active; if (!a) return;
    a.complete = true; a.held = 0; a.credit = 0;
    this.callbacks.resting(a.payload.speaker, a.payload.restPose, a.payload.talkPose); this.publish();
  }
  advance() {
    const a = this.active; if (!a) return;
    if (!a.complete) {
      const end = a.pages[a.page].end, pending = this.pending;
      if (pending) {
        const cutoff = pending.at.kind === "elapsed" ? a.index + Math.ceil(Math.max(0, pending.at.value - a.elapsed) * this.speed / 1000) : interruptionIndex(a.text, pending.at);
        if (cutoff <= end) { a.index = Math.max(a.index, cutoff); this.interrupt(pending.preserve); return; }
      }
      a.index = end; this.finishPage(); return;
    }
    if (a.page + 1 < a.pages.length) {
      a.page++; a.index = a.pages[a.page].start; a.complete = false; a.credit = 0; a.held = 0; a.lastBeat = -Infinity;
      this.callbacks.talking(a.payload.speaker, a.payload.talkPose); this.publish(); return;
    }
    if (this.pending) { this.interrupt(this.pending.preserve); return; }
    this.callbacks.history({ speaker: a.payload.speaker, text: a.text, interrupted: false });
    this.active = undefined; a.cleanup(); a.resolve("advanced");
  }
  hide() { if (!this.active) this.callbacks.view(null); }
  cancel() {
    const a = this.active; this.active = undefined;
    this.clearPending(false);
    if (a) { this.callbacks.resting(a.payload.speaker, a.payload.restPose, a.payload.talkPose); a.cleanup(); a.reject(abortError()); }
    this.callbacks.view(null);
  }
  reset() { this.cancel(); this.saved = undefined; }
}
