import { sounds, type SoundId, type Speaker } from "./assets";
export interface AudioSettings { master: number; dialogue: number; effects: number; music: number; muted: boolean; musicOn: boolean }
export const defaultAudio: AudioSettings = { master: .75, dialogue: .55, effects: .7, music: .32, muted: false, musicOn: true };
export class CourtAudio {
  settings: AudioSettings = { ...defaultAudio };
  private ctx?: AudioContext;
  private master?: GainNode;
  private dialogue?: GainNode;
  private effects?: GainNode;
  private music?: GainNode;
  private buffers = new Map<SoundId, Promise<AudioBuffer | null>>();
  private decoded = new Map<SoundId, AudioBuffer>();
  private active = new Set<AudioBufferSourceNode | OscillatorNode>();
  private blips = new Set<AudioBufferSourceNode | OscillatorNode>();
  private musicNode?: AudioBufferSourceNode;
  private musicRequested = false;
  private musicGeneration = 0;
  private generation = 0;
  private closed = false;
  private readonly cancellation = new AbortController();
  private lastBlip = 0;
  private paused = false;
  readonly warnings = new Set<string>();
  async unlock() {
    if (this.closed) return;
    try {
      if (!this.ctx) {
        const ctx = this.ctx = new AudioContext();
        this.master = ctx.createGain(); this.master.connect(ctx.destination);
        this.dialogue = ctx.createGain(); this.dialogue.connect(this.master);
        this.effects = ctx.createGain(); this.effects.connect(this.master);
        this.music = ctx.createGain(); this.music.connect(this.master);
        this.apply();
        for (const key of ["blip", "phoenix-objection", "edgeworth-objection", "desk-slam", "evidence", "ruling", "transition", "shock", "music"] as const) void this.buffer(key);
      }
      if (!this.paused && this.ctx.state === "suspended") await this.ctx.resume();
      if (this.musicRequested && this.settings.musicOn) void this.startMusic();
    } catch { this.warnings.add("Audio could not be initialized. The trial remains playable."); }
  }
  private buffer(id: SoundId) {
    if (!this.ctx || this.closed) return Promise.resolve(null);
    if (!this.buffers.has(id)) this.buffers.set(id, (async () => {
      try {
        const response = await fetch(sounds[id], { signal: AbortSignal.any([AbortSignal.timeout(15000), this.cancellation.signal]) });
        if (!response.ok) throw new Error();
        const decoded = await this.ctx!.decodeAudioData(await response.arrayBuffer());
        if (!this.closed) this.decoded.set(id, decoded);
        return decoded;
      } catch { if (!this.closed) this.warnings.add("Audio unavailable: " + id); return null; }
    })());
    return this.buffers.get(id)!;
  }
  configure(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch }; this.apply();
    if (patch.musicOn === true) void this.startMusic();
    if (patch.musicOn === false) this.stopMusic();
  }
  /** Scene intent is independent of the user's music preference. */
  requestMusic(on: boolean) {
    this.musicRequested = on;
    if (on) void this.startMusic();
    else this.stopMusic();
  }
  private apply() {
    if (!this.ctx) return;
    const update = (gain: GainNode | undefined, value: number) => gain?.gain.setTargetAtTime(value, this.ctx!.currentTime, .025);
    update(this.master, this.settings.muted ? 0 : this.settings.master);
    update(this.dialogue, this.settings.dialogue); update(this.effects, this.settings.effects); update(this.music, this.settings.music);
  }
  private playBuffer(buffer: AudioBuffer, destination: GainNode, rate = 1, duration?: number, isBlip = false) {
    if (!this.ctx || this.closed) return;
    const source = this.ctx.createBufferSource(); source.buffer = buffer; source.playbackRate.value = rate;
    source.connect(destination); this.active.add(source); if (isBlip) this.blips.add(source);
    source.onended = () => { this.active.delete(source); this.blips.delete(source); source.disconnect(); };
    if (duration !== undefined) source.start(this.ctx.currentTime, 0, Math.min(buffer.duration, duration)); else source.start();
    return source;
  }
  async play(id: SoundId) {
    if (!this.ctx || this.closed) return;
    const token = this.generation;
    const buffer = await this.buffer(id);
    if (token !== this.generation || this.closed) return;
    if (buffer && this.effects) this.playBuffer(buffer, this.effects);
    else this.tone(130, .09, this.effects, "triangle");
  }
  private tone(frequency: number, duration: number, bus: GainNode | undefined, type: OscillatorType = "square", isBlip = false) {
    if (!this.ctx || this.ctx.state !== "running" || !bus || this.closed) return;
    const now = this.ctx.currentTime, oscillator = this.ctx.createOscillator(), gain = this.ctx.createGain();
    oscillator.type = type; oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.08, now); gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(gain); gain.connect(bus); oscillator.start(now); oscillator.stop(now + duration);
    this.active.add(oscillator); if (isBlip) this.blips.add(oscillator);
    oscillator.onended = () => { this.active.delete(oscillator); this.blips.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
  }
  blip(speaker: Speaker) {
    if (!this.ctx || this.ctx.state !== "running" || this.settings.muted || speaker === "narrator") return;
    const profile = speaker === "judge" ? { rate: .65, interval: .105, frequency: 390 } : speaker === "edgeworth" ? { rate: .85, interval: .075, frequency: 610 } : { rate: 1.06, interval: .06, frequency: 770 };
    const now = this.ctx.currentTime;
    if (now - this.lastBlip < profile.interval) return;
    this.lastBlip = now;
    const buffer = this.decoded.get("blip");
    if (buffer && this.dialogue) this.playBuffer(buffer, this.dialogue, profile.rate, .045, true);
    else this.tone(profile.frequency, .035, this.dialogue, "triangle", true);
  }
  stopBlips() { for (const node of this.blips) { try { node.stop(); } catch {} } this.blips.clear(); this.lastBlip = 0; }
  private async startMusic() {
    if (this.musicNode || !this.ctx || !this.musicRequested || !this.settings.musicOn || this.closed) return;
    const generation = this.musicGeneration, buffer = await this.buffer("music");
    if (!buffer || generation !== this.musicGeneration || this.musicNode || !this.musicRequested || !this.settings.musicOn || this.closed || !this.music || !this.ctx) return;
    const node = this.ctx.createBufferSource();
    node.buffer = buffer; node.loop = true; node.connect(this.music);
    node.onended = () => { if (this.musicNode === node) this.musicNode = undefined; node.disconnect(); };
    this.musicNode = node;
    try { node.start(); } catch { this.stopMusic(); this.warnings.add("Trial music could not start."); }
  }
  private stopMusic() {
    this.musicGeneration++;
    const node = this.musicNode; this.musicNode = undefined;
    if (node) { try { node.stop(); } catch {} node.disconnect(); }
  }
  pause(paused: boolean) { this.paused = paused; this.stopBlips(); if (this.ctx) void (paused ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }
  stopAll() {
    this.generation++; this.musicRequested = false; this.stopBlips(); this.stopMusic();
    for (const node of this.active) { try { node.stop(); } catch {} }
    this.active.clear();
  }
  dispose() { this.closed = true; this.cancellation.abort(); this.stopAll(); this.buffers.clear(); this.decoded.clear(); void this.ctx?.close().catch(() => {}); }
}
