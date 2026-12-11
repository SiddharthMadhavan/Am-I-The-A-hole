import { animations, type Actor, type Clip } from "./assets";

export const restingPose: Record<string, string> = {
  talking: "idle", thinking_talk: "thinking", point_talk: "point_idle",
  desk_talk: "idle", evidence_talk: "evidence", confident_talk: "confident",
  embarrassed_talk: "embarrassed", intense_talk: "idle", approve_talk: "idle",
  reject_talk: "idle", surprised_talk: "idle", verdict_talk: "idle",
};
export const defaultFollow: Record<string, string> = {
  objection: "point_idle", desk_slam: "desk_talk", shocked: "nervous", concede: "idle",
  coffee: "idle", coffee_spill: "nervous", hair_reaction: "idle",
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
  private loop = true;
  private follow?: string;
  private complete?: (completed: boolean) => void;
  private speech?: { closed: string; open: number[]; cursor: number; remaining: number };
  constructor(readonly actor: Actor, readonly clips: Record<string, Clip> = animations[actor], private warn: (message: string) => void = () => {}) {}
  get clip() { return this.clips[this.name] ?? this.clips.idle; }
  get frame() {
    if (this.speech && this.speech.remaining <= 0) return this.speech.closed;
    return this.clip?.frames[this.index] ?? this.clips.idle?.frames[0];
  }
  get duration() { return this.clip?.durationMs.reduce((a, b) => a + b, 0) ?? 0; }
  play(requested: string, options: { loop?: boolean; follow?: string | null; restart?: boolean } = {}): Promise<boolean> {
    const name = this.clips[requested] ? requested : (requested.includes("talk") && this.clips.talking ? "talking" : "idle");
    if (name !== requested) this.warn(this.actor + ": missing " + requested + "; using " + name);
    if (!this.speech && !options.restart && this.name === name && this.playing && this.loop && options.loop !== false) return Promise.resolve(true);
    this.speech = undefined;
    this.complete?.(false); this.complete = undefined;
    this.name = name; this.index = 0; this.elapsed = 0; this.playing = true; this.paused = false;
    this.loop = options.loop ?? this.clip?.loop ?? false;
    this.follow = options.follow === null ? undefined : options.follow ?? (this.loop ? undefined : defaultFollow[name]);
    if (this.loop) return Promise.resolve(true);
    return new Promise(resolve => { this.complete = resolve; });
  }
  tick(dt: number) {
    if (this.paused || !this.playing || !this.clip?.frames.length) return;
    if (this.speech) {
      this.speech.remaining = Math.max(0, this.speech.remaining - dt);
      return;
    }
    this.elapsed += dt * this.speed;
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
      talking: [1, 2], thinking_talk: [1, 5], point_talk: [1, 2],
      desk_talk: [1, 3], evidence_talk: this.actor === "phoenix" ? [0] : [1],
      confident_talk: this.actor === "phoenix" ? [1] : [1, 2],
      embarrassed_talk: [1, 3], nervous: this.actor === "phoenix" ? [3] : [1, 2], intense_talk: [1, 0],
      approve_talk: [1, 3], reject_talk: [1, 2], verdict_talk: [1, 2], surprised_talk: [0, 1],
    };
    let closed = this.clip.frames[0];
    if (this.name === "point_talk") closed = this.clips.point_idle.frames[0];
    if (this.name === "intense_talk") closed = this.clip.frames[2];
    if (this.name === "evidence_talk" && this.actor === "phoenix") closed = this.clip.frames[1];
    if (this.name === "approve_talk") closed = this.clips.idle.frames[0];
    this.speech = { closed, open: frames[this.name] ?? [0], cursor: 0, remaining: 0 };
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
    if (rest === this.name || (!rest && ["desk_talk", "evidence_talk", "intense_talk"].includes(this.name))) return;
    void this.play(rest ?? restingPose[this.name] ?? "idle", { restart: true });
  }
  step(direction: number) {
    this.paused = true; this.elapsed = 0; this.playing = true;
    this.index = (this.index + direction + this.clip.frames.length) % this.clip.frames.length;
  }
  stop() { this.playing = false; this.speech = undefined; this.complete?.(false); this.complete = undefined; this.follow = undefined; }
}
