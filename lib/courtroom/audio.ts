import { scores, sounds, type ScoreId, type SoundId, type Speaker } from "./assets";
type Voice = { cue: ScoreId; source: AudioBufferSourceNode; envelope: GainNode; start: number; fade: number };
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
  private current?: Voice;
  private voices = new Set<Voice>();
  private prepared?: { cue: ScoreId; data: Promise<AudioBuffer | null> };
  private requested?: ScoreId;
  private musicGeneration = 0;
  private generation = 0;
  private closed = false;
  private readonly cancellation = new AbortController();
  private paused = false;
  readonly warnings = new Set<string>();
  async unlock({ preloadEffects = true } = {}) {
    if (this.closed) return;
    try {
      if (!this.ctx) {
        const ctx = this.ctx = new AudioContext();
        this.master = ctx.createGain(); this.master.connect(ctx.destination);
        this.dialogue = ctx.createGain(); this.dialogue.connect(this.master);
        this.effects = ctx.createGain(); this.effects.connect(this.master);
        this.music = ctx.createGain(); this.music.connect(this.master);
        this.apply();
      }
      if (preloadEffects && !this.buffers.has("blip")) {
        for (const key of ["blip", "phoenix-objection", "edgeworth-objection", "desk-slam", "evidence", "ruling", "transition", "shock"] as const) void this.buffer(key);
      }
      if (!this.paused && this.ctx.state === "suspended") await this.ctx.resume();
      if (this.requested && this.settings.musicOn) void this.startMusic();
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
  requestMusic(cue?: ScoreId) {
    if (this.requested === cue) return;
    this.requested = cue;
    this.musicGeneration++;
    if (cue) void this.startMusic();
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
    const profile = speaker === "judge" ? { rate: .65, frequency: 390 } : speaker === "edgeworth" ? { rate: .85, frequency: 610 } : { rate: 1.06, frequency: 770 };
    const buffer = this.decoded.get("blip");
    if (buffer && this.dialogue) this.playBuffer(buffer, this.dialogue, profile.rate, .045, true);
    else this.tone(profile.frequency, .035, this.dialogue, "triangle", true);
  }
  stopBlips() { for (const node of this.blips) { try { node.stop(); } catch {} } this.blips.clear(); }
  // Only the next score is cached. The source nodes own the buffers for the
  // current track and its short fade tail; a whole trial of PCM is never retained.
  private prepareMusic(cue: ScoreId) {
    const ctx = this.ctx;
    if (!ctx || this.closed || !this.settings.musicOn) return;
    if (this.prepared?.cue !== cue) {
      const data = (async () => {
        try {
          const response = await fetch(scores[cue].path, { signal: AbortSignal.any([this.cancellation.signal, AbortSignal.timeout(20000)]) });
          if (!response.ok) throw new Error("unavailable");
          return await ctx.decodeAudioData(await response.arrayBuffer());
        } catch { if (!this.closed) this.warnings.add("Music unavailable: " + cue); return null; }
      })();
      this.prepared = { cue, data };
    }
    return this.prepared.data;
  }
  warmNext(cue: ScoreId) {
    if (this.current?.cue === this.requested && this.current && cue !== this.requested) void this.prepareMusic(cue);
  }
  private async startMusic() {
    const cue = this.requested, ctx = this.ctx, music = this.music;
    if (!cue || !ctx || !music || this.current?.cue === cue || !this.settings.musicOn || this.closed || this.paused) return;
    const token = this.musicGeneration, buffer = await this.prepareMusic(cue);
    if (!buffer || token !== this.musicGeneration || this.current?.cue === cue || this.closed || this.paused) return;
    // A rapid second cue is picked up when the outgoing source ends. Keep
    // at most the foreground track and one fade tail even during fast skips.
    if (this.voices.size > 1) return;
    const source = ctx.createBufferSource(), envelope = ctx.createGain();
    const now = ctx.currentTime, duration = this.current ? .85 : .12;
    const voice: Voice = { cue, source, envelope, start: now, fade: duration };
    source.buffer = buffer; source.loop = true;
    source.loopStart = scores[cue].loopStart; source.loopEnd = scores[cue].loopEnd;
    source.connect(envelope); envelope.connect(music);
    source.onended = () => {
      this.voices.delete(voice); source.disconnect(); envelope.disconnect();
      if (this.current === voice) this.current = undefined;
      if (this.requested !== this.current?.cue) void this.startMusic();
    };
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(1, now + duration);
    try { source.start(now, scores[cue].intro); } catch {
      source.disconnect(); envelope.disconnect(); this.warnings.add("Music could not start: " + cue); return;
    }
    if (this.current) {
      const previous = this.current;
      previous.envelope.gain.cancelScheduledValues(now);
      previous.envelope.gain.setValueAtTime(Math.min(1, (now - previous.start) / previous.fade), now);
      previous.envelope.gain.linearRampToValueAtTime(0, now + duration);
      previous.source.stop(now + duration);
    }
    this.voices.add(voice); this.current = voice;
  }
  private stopMusic() {
    this.musicGeneration++;
    this.current = undefined;
    for (const voice of this.voices) {
      try { voice.source.stop(); } catch {}
      voice.source.disconnect(); voice.envelope.disconnect();
    }
    this.voices.clear();
  }
  pause(paused: boolean) {
    this.paused = paused; this.stopBlips();
    if (paused) void this.ctx?.suspend().catch(() => {});
    else void this.ctx?.resume().then(() => this.startMusic()).catch(() => {});
  }
  stopAll() {
    this.generation++; this.requested = undefined; this.stopBlips(); this.stopMusic();
    for (const node of this.active) { try { node.stop(); } catch {} }
    this.active.clear();
  }
  dispose() { this.closed = true; this.cancellation.abort(); this.stopAll(); this.prepared = undefined; this.buffers.clear(); this.decoded.clear(); void this.ctx?.close().catch(() => {}); }
}
