export const abortError = () => new DOMException("Courtroom action cancelled", "AbortError");
export class FrameClock {
  paused = false;
  private frame = 0;
  private last = 0;
  private listeners = new Set<(dt: number) => void>();
  private running = false;
  subscribe(callback: (dt: number) => void) {
    this.listeners.add(callback); return () => this.listeners.delete(callback);
  }
  // Manual advance also enables deterministic engine tests without a browser.
  advance(delta: number) {
    if (this.paused) return;
    for (const listener of [...this.listeners]) listener(Math.max(0, delta));
  }
  start() {
    if (this.running) return;
    this.running = true; this.last = 0;
    const tick = (now: number) => {
      if (!this.running) return;
      this.advance(this.last ? Math.min(80, now - this.last) : 0);
      this.last = now; this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
  wait(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(abortError());
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let left = ms;
      const cleanup = () => { unsubscribe(); signal?.removeEventListener("abort", cancel); };
      const cancel = () => { cleanup(); reject(abortError()); };
      const unsubscribe = this.subscribe(dt => { left -= dt; if (left <= 0) { cleanup(); resolve(); } });
      signal?.addEventListener("abort", cancel, { once: true });
    });
  }
  stop() { this.running = false; cancelAnimationFrame(this.frame); this.listeners.clear(); }
}
