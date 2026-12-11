import type { FrameClock } from "./clock";
export const perspectives = ["phoenix", "edgeworth", "judge", "wide", "evidence", "office"] as const;
export type Perspective = typeof perspectives[number];
export const WIDTH = 1280, HEIGHT = 720;
export const PANORAMA_WIDTH = 6400 * HEIGHT / 1080;
export interface CameraPosition { perspective: Perspective; x: number; zoom: number }
export const cameraPositions: Record<Perspective, CameraPosition> = {
  phoenix: { perspective: "phoenix", x: WIDTH / 2, zoom: 1 },
  edgeworth: { perspective: "edgeworth", x: PANORAMA_WIDTH - WIDTH / 2, zoom: 1 },
  judge: { perspective: "judge", x: WIDTH / 2, zoom: 1 },
  wide: { perspective: "wide", x: PANORAMA_WIDTH / 2, zoom: 1 },
  evidence: { perspective: "evidence", x: WIDTH / 2, zoom: 1 },
  office: { perspective: "office", x: WIDTH / 2, zoom: 1 },
};
function arena(p: Perspective) { return p === "phoenix" || p === "edgeworth"; }
export class Camera {
  position: CameraPosition = { ...cameraPositions.judge };
  transition = 0;
  fade = 0;
  flash = 0;
  shake = 0;
  private shakeStrength = 0;
  private shakeTotal = 1;
  private flashTotal = 1;
  private flashStrength = .75;
  private tween?: { from: CameraPosition; to: CameraPosition; elapsed: number; duration: number };
  private crossfadeDuration = 1;
  private crossfadeElapsed = 0;
  private fadeTween?: { from: number; to: number; elapsed: number; duration: number };
  private snapshot?: () => void;
  constructor(private clock: FrameClock) {}
  setSnapshot(snapshot: () => void) { this.snapshot = snapshot; }
  cut(to: Perspective, crossfadeMs = 0) {
    this.tween = undefined; this.transition = 0;
    if (crossfadeMs > 0) { this.snapshot?.(); this.transition = 1; this.crossfadeDuration = crossfadeMs; this.crossfadeElapsed = 0; }
    this.position = { ...cameraPositions[to] };
  }
  async move(to: Perspective, duration: number, signal?: AbortSignal) {
    if (!arena(this.position.perspective) || !arena(to)) {
      this.cut(to, duration); try { await this.clock.wait(duration, signal); } catch (error) { this.transition = 0; throw error; } return;
    }
    const tween = this.tween = { from: { ...this.position }, to: { ...cameraPositions[to] }, elapsed: 0, duration: Math.max(1, duration) };
    try { await this.clock.wait(duration, signal); } catch (error) { if (this.tween === tween) this.tween = undefined; throw error; }
  }
  async zoom(factor: number, duration: number, signal?: AbortSignal) {
    const tween = this.tween = { from: { ...this.position }, to: { ...this.position, zoom: Math.max(1, Math.min(2.4, factor)) }, elapsed: 0, duration: Math.max(1, duration) };
    try { await this.clock.wait(duration, signal); } catch (error) { if (this.tween === tween) this.tween = undefined; throw error; }
  }
  async fadeTo(value: number, duration: number, signal?: AbortSignal) {
    const tween = this.fadeTween = { from: this.fade, to: value, elapsed: 0, duration: Math.max(1, duration) };
    try { await this.clock.wait(duration, signal); } catch (error) { if (this.fadeTween === tween) this.fadeTween = undefined; throw error; }
  }
  screenFlash(duration = 200, strength = .7) { this.flash = duration; this.flashTotal = duration; this.flashStrength = strength; }
  screenShake(duration = 350, strength = 12) { this.shake = duration; this.shakeTotal = duration; this.shakeStrength = strength; }
  get flashOpacity() { return this.flash / this.flashTotal * this.flashStrength; }
  get shakeOffset() {
    const amount = this.shake / this.shakeTotal * this.shakeStrength;
    return { x: Math.sin(this.shake * .09) * amount, y: Math.cos(this.shake * .12) * amount * .45 };
  }
  tick(dt: number) {
    this.shake = Math.max(0, this.shake - dt); this.flash = Math.max(0, this.flash - dt);
    if (this.tween) {
      const t = this.tween; t.elapsed = Math.min(t.duration, t.elapsed + dt);
      const p = t.elapsed / t.duration, eased = p * p * (3 - 2 * p);
      this.position = { perspective: t.to.perspective, x: t.from.x + (t.to.x - t.from.x) * eased, zoom: t.from.zoom + (t.to.zoom - t.from.zoom) * eased };
      if (p === 1) this.tween = undefined;
    }
    if (this.fadeTween) {
      const t = this.fadeTween; t.elapsed = Math.min(t.duration, t.elapsed + dt); this.fade = t.from + (t.to - t.from) * t.elapsed / t.duration;
      if (t.elapsed === t.duration) this.fadeTween = undefined;
    }
    if (this.transition) {
      this.crossfadeElapsed += dt;
      this.transition = Math.max(0, 1 - this.crossfadeElapsed / this.crossfadeDuration);
    }
  }
  reset(to: Perspective = "judge") {
    this.cancelMotion();
    this.cut(to);
  }
  cancelMotion() {
    this.tween = undefined; this.fadeTween = undefined; this.transition = 0; this.fade = 0; this.flash = 0; this.shake = 0;
  }
}
