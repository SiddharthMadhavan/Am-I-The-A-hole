import { animations, eyeRegions, type Actor, type Clip } from "./assets";

export const restingPose: Record<string, string> = {
  talking: "idle", thinking_talk: "thinking", point_talk: "point_idle",
  desk_talk: "idle", evidence_talk: "evidence", confident_talk: "confident",
  folded_talk: "folded", embarrassed_talk: "embarrassed", intense_talk: "idle", approve_talk: "idle",
  reject_talk: "idle", surprised_talk: "idle", verdict_talk: "verdict_talk",
};
export const defaultFollow: Record<string, string> = {
  raise_point: "point_idle", lower_point: "idle",
  objection: "point_idle", desk_slam: "desk_talk", shocked: "nervous", concede: "idle",
  coffee: "idle", coffee_spill: "nervous",
  look_left: "idle", look_right: "idle", approve: "approve_talk", reject: "reject_talk",
  surprised: "surprised_talk", verdict: "verdict_talk",
};
export class SpritePlayer {
  name = "idle";
  index = 0;
  speed = 1;
  paused = false;
  playing = true;
  private elapsed = 0;
  private timeInPose = 0;
  private entrance?: string;
  private loop = true;
  private follow?: string;
  private complete?: (completed: boolean) => void;
  private speech?: { closed: string; open: number[]; cursor: number; remaining: number };
  private nextBlink: number;
  private blinkIndex = 0;
  constructor(readonly actor: Actor, readonly clips: Record<string, Clip> = animations[actor], private warn: (message: string) => void = () => {}) {
    this.nextBlink = { phoenix: 1420, edgeworth: 1950, judge: 1720 }[actor];
  }
  get clip() { return this.clips[this.name] ?? this.clips.idle; }
  get frame() {
    if (this.speech && this.speech.remaining <= 0) return this.speech.closed;
    return this.clip?.frames[this.index] ?? this.clips.idle?.frames[0];
  }
  get duration() { return this.clip?.durationMs.reduce((a, b) => a + b, 0) ?? 0; }
  // The animation lab can still inspect the original idle sequence. During
  // playback a separate eye clock survives speech pulses and page changes.
  get stageFrame() {
    if (this.entrance) return this.entrance;
    if (this.name === "idle" && !this.paused) return this.clip.frames[0];
    return this.frame;
  }
  // During a camera move the incoming actor is already in position. Hold
  // that drawing until the event actually starts, without running its timer.
  prime(pose: string, speech: boolean) {
    this.stop();
    this.name = this.clips[pose] ? pose : "idle";
    this.index = 0;
    this.elapsed = this.timeInPose = 0;
    this.entrance = speech ? this.closedMouth() : this.frame;
  }
  // The PC pointing sequence includes a wind-up and retraction for Wright.
  // A camera entrance can already be on the destination drawing.
  transitionTo(pose: string) {
    if (this.actor !== "phoenix" || this.entrance || ["raise_point", "lower_point", "objection"].includes(pose)) return;
    const extended = ["point_idle", "point_talk", "raise_point"].includes(this.name);
    const extend = pose === "point_idle" || pose === "point_talk";
    if (extended !== extend) return extend ? "raise_point" : "lower_point";
  }
  // Small weight shifts accompany the drawn head turns. Keeping this on the
  // frame clock also freezes the movement on pause and manual inspection.
  get dip() {
    if (this.paused || this.entrance || !this.playing) return 0;
    const depth = this.name === "bow" ? (this.actor === "edgeworth" ? 30 : 21)
      : this.name === "stumped" || this.name === "concede" ? 16
      : this.name === "nod" || this.name === "approve" ? 9 : 0;
    if (!depth) return 0;
    const t = this.timeInPose / this.duration;
    const p = Math.max(0, Math.min(1, t / .38, (1 - t) / .34));
    return depth * p * p * (3 - 2 * p);
  }
  // Ease the upper body into the two authored silhouettes. The low drawing
  // already contains the bend, so only the upright drawings need a pivot.
  get lean() {
    if (this.paused || this.entrance || !this.playing) return 0;
    if (this.actor === "phoenix" && this.name === "bow") return this.dip * .004;
    if (this.actor !== "edgeworth" || !["bow", "concede"].includes(this.name)) return 0;
    const low = this.name === "bow" ? 3 : 2;
    if (this.index === low) return 0;
    const fraction = this.elapsed / this.clip.durationMs[this.index];
    const distance = this.index < low ? low - this.index - fraction : this.index - low - 1 + fraction;
    const span = this.name === "bow" ? 2 : 1;
    const p = Math.max(0, 1 - distance / span);
    return -.156 * p * p * (3 - 2 * p);
  }
  get blinkRegion() {
    if (this.paused || !this.playing || this.nextBlink > 130) return;
    const pose = this.name === "evidence_talk" && this.actor === "phoenix" ? this.name
      : this.name === "desk_talk" ? this.name
      : this.name === "intense_talk" || this.name === "surprised_talk" ? undefined
      : restingPose[this.name] ?? this.name;
    return pose && eyeRegions[this.actor][pose];
  }
  play(requested: string, options: { loop?: boolean; follow?: string | null; restart?: boolean } = {}): Promise<boolean> {
    const name = this.clips[requested] ? requested : (requested.includes("talk") && this.clips.talking ? "talking" : "idle");
    if (name !== requested) this.warn(this.actor + ": missing " + requested + "; using " + name);
    if (!this.speech && !options.restart && this.name === name && this.playing && this.loop && options.loop !== false) return Promise.resolve(true);
    this.speech = undefined;
    this.complete?.(false); this.complete = undefined;
    this.entrance = undefined;
    this.timeInPose = 0;
    this.name = name; this.index = 0; this.elapsed = 0; this.playing = true; this.paused = false;
    this.loop = options.loop ?? this.clip?.loop ?? false;
    this.follow = options.follow === null ? undefined : options.follow ?? (this.loop ? undefined : defaultFollow[name]);
    if (this.loop) return Promise.resolve(true);
    return new Promise(resolve => { this.complete = resolve; });
  }
  tick(dt: number) {
    if (this.paused || !this.playing || !this.clip?.frames.length) return;
    this.nextBlink -= dt * this.speed;
    if (this.nextBlink <= 0) {
      this.nextBlink = [3150, 2630, 4100, 2200, 3680][this.blinkIndex++ % 5];
    }
    if (this.speech) {
      this.speech.remaining = Math.max(0, this.speech.remaining - dt);
      return;
    }
    this.elapsed += dt * this.speed;
    this.timeInPose += dt * this.speed;
    let guard = 0;
    while (this.elapsed >= this.clip.durationMs[this.index] && guard++ < 100) {
      this.elapsed -= this.clip.durationMs[this.index];
      if (this.index + 1 < this.clip.frames.length) this.index++;
      else if (this.loop) this.index = 0;
      else {
        this.playing = false; this.elapsed = 0;
        const complete = this.complete; this.complete = undefined;
        const follow = this.follow; this.follow = undefined;
        if (follow) void this.play(follow, { restart: true });
        complete?.(true); return;
      }
    }
  }
  beginSpeech(pose = "talking") {
    void this.play(pose, { restart: true, follow: null });
    // Some source clips mix gestures, blinks and mouth shapes. Select mouth
    // frames on a single body for dialogue; the lab still plays the full clip.
    const frames: Record<string, number[]> = {
      talking: [1, 2], folded_talk: [1, 2], thinking_talk: [1, 5], point_talk: [1, 2],
      desk_talk: [1, 3], evidence_talk: this.actor === "phoenix" ? [0] : [1],
      confident_talk: this.actor === "phoenix" ? [1] : [1, 2],
      embarrassed_talk: [1, 3], nervous: this.actor === "phoenix" ? [3] : [1, 2], intense_talk: [1, 0],
      approve_talk: [1, 2], reject_talk: [1, 2], verdict_talk: [1, 2], surprised_talk: [1],
    };
    this.speech = { closed: this.closedMouth(), open: frames[this.name] ?? [0], cursor: 0, remaining: 0 };
  }
  private closedMouth() {
    let closed = this.clip.frames[0];
    if (this.name === "point_talk") closed = this.clips.point_idle.frames[0];
    if (this.name === "intense_talk") closed = this.clip.frames[2];
    if (this.name === "evidence_talk" && this.actor === "phoenix") closed = this.clip.frames[1];
    if (this.name === "nervous" && this.actor === "phoenix") closed = this.clip.frames[2];
    return closed;
  }
  pulseSpeech() {
    const speech = this.speech;
    if (!speech) return;
    this.index = speech.open[speech.cursor++ % speech.open.length] ?? 0;
    speech.remaining = this.actor === "judge" ? 96 : 74;
  }
  settleSpeech(rest?: string) {
    if (this.speech) this.speech.remaining = 0;
    // Hold matching paper, desk and close-up frames across line/page endings.
    // Changing to the standing pose here used to snap the entire torso.
    if (rest === this.name || (!rest && ["desk_talk", "evidence_talk", "intense_talk", "nervous", "surprised_talk", "verdict_talk", "embarrassed_talk", "confident_talk"].includes(this.name))) return;
    void this.play(rest ?? restingPose[this.name] ?? "idle", { restart: true });
  }
  step(direction: number) {
    this.paused = true; this.elapsed = 0; this.playing = true;
    this.index = (this.index + direction + this.clip.frames.length) % this.clip.frames.length;
  }
  stop() { this.entrance = undefined; this.playing = false; this.speech = undefined; this.complete?.(false); this.complete = undefined; this.follow = undefined; }
}
