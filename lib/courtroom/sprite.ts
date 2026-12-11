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
  constructor(readonly actor: Actor, readonly clips: Record<string, Clip> = animations[actor], private warn: (message: string) => void = () => {}) {}
  get clip() { return this.clips[this.name] ?? this.clips.idle; }
  get frame() { return this.clip?.frames[this.index] ?? this.clips.idle?.frames[0]; }
  get duration() { return this.clip?.durationMs.reduce((a, b) => a + b, 0) ?? 0; }
  play(requested: string, options: { loop?: boolean; follow?: string | null; restart?: boolean } = {}): Promise<boolean> {
    const name = this.clips[requested] ? requested : (requested.includes("talk") && this.clips.talking ? "talking" : "idle");
    if (name !== requested) this.warn(this.actor + ": missing " + requested + "; using " + name);
    if (!options.restart && this.name === name && this.playing && this.loop && options.loop !== false) return Promise.resolve(true);
    this.complete?.(false); this.complete = undefined;
    this.name = name; this.index = 0; this.elapsed = 0; this.playing = true; this.paused = false;
    this.loop = options.loop ?? this.clip?.loop ?? false;
    this.follow = options.follow === null ? undefined : options.follow ?? (this.loop ? undefined : defaultFollow[name]);
    if (this.loop) return Promise.resolve(true);
    return new Promise(resolve => { this.complete = resolve; });
  }
  tick(dt: number) {
    if (this.paused || !this.playing || !this.clip?.frames.length) return;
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
  step(direction: number) {
    this.paused = true; this.elapsed = 0; this.playing = true;
    this.index = (this.index + direction + this.clip.frames.length) % this.clip.frames.length;
  }
  stop() { this.playing = false; this.complete?.(false); this.complete = undefined; this.follow = undefined; }
}
