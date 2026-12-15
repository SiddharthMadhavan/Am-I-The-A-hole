import { actors, animations, essentialImages, ImageLibrary, type Actor, type Speaker } from "./assets";
import { CourtAudio, defaultAudio, type AudioSettings } from "./audio";
import { Camera, type Perspective } from "./camera";
import { gavelDurationMs, gavelImpactMs } from "./gavel";
import { FrameClock, abortError } from "./clock";
import { defaultDialogue, DialogueEngine, type DialogueView, type HistoryEntry } from "./dialogue";
import { TrialScriptSchema, type CourtEvent, type Evidence, type ScriptStep, type ScriptStepInput } from "./events";
import { freshEvidence, spareKey, type PlayableCase } from "./cases";
import { SceneManager, type DebugPlacement } from "./scene";
import { SpritePlayer } from "./sprite";

export type Phase = "loading" | "ready" | "playing" | "paused" | "ended" | "error";
export interface CourtState {
  phase: Phase; progress: number; loaded: number; total: number;
  dialogue: DialogueView | null; history: HistoryEntry[]; evidence: Evidence[]; shownEvidence: string | null;
  perspective: Perspective; step: number; steps: number; event: string; dramatic: boolean;
  speed: number; autoplay: boolean; audio: AudioSettings; verdict: { title: string; summary: string } | null; warnings: string[];
}
export function initialCourtState(perspective: Perspective = "judge", currentCase: PlayableCase = spareKey): CourtState {
  return { phase: "loading", progress: 0, loaded: 0, total: essentialImages.length, dialogue: null, history: [], evidence: freshEvidence(currentCase), shownEvidence: null,
    perspective, step: 0, steps: 0, event: "", dramatic: false, ...defaultDialogue, audio: { ...defaultAudio }, verdict: null, warnings: [] };
}
function performanceAt(step: ScriptStep, actor: Actor) {
  for (const event of "parallel" in step ? step.parallel : [step]) {
    if (event.type === "ANIMATION" && event.payload.actor === actor) return { pose: event.payload.pose, speech: false };
    if (event.type === "DIALOGUE" && event.payload.speaker === actor) return { pose: event.payload.talkPose ?? "talking", speech: true };
  }
}

function nextPerformance(script: ScriptStep[], index: number, actor: Actor) {
  for (let i = index; i < script.length; i++) {
    const step = script[i];
    const action = performanceAt(step, actor);
    if (action) return action;
    const events = "parallel" in step ? step.parallel : [step];
    if (events.some(e => !["PRESENT_EVIDENCE", "HIDE_EVIDENCE", "SET_MUSIC", "PLAY_SOUND"].includes(e.type))) return;
  }
}

export class CourtRuntime {
  readonly clock = new FrameClock();
  readonly images = new ImageLibrary();
  readonly camera = new Camera(this.clock);
  readonly audio: CourtAudio;
  readonly sprites: Record<Actor, SpritePlayer>;
  readonly dialogue: DialogueEngine;
  readonly scene: SceneManager;
  private state: CourtState;
  private listeners = new Set<(state: CourtState) => void>();
  private controller?: AbortController;
  private generation = 0;
  private disposed = false;
  private ready = false;
  private started = false;
  private episodeSkip?: AbortController;
  private courtroomMusic = false;
  private readonly dialogueFont: string;
  constructor(canvas: HTMLCanvasElement, initial: Perspective = "judge", private readonly currentCase: PlayableCase = spareKey, private readonly sharedAudio?: CourtAudio) {
    this.audio = sharedAudio ?? new CourtAudio();
    this.state = initialCourtState(initial, currentCase);
    this.state.audio = { ...this.audio.settings };
    this.sprites = Object.fromEntries(actors.map(actor => [actor, new SpritePlayer(actor, animations[actor], warning => this.warn(warning))])) as Record<Actor, SpritePlayer>;
    this.camera.cut(initial);
    this.scene = new SceneManager(canvas, this.images, this.camera, this.sprites);
    const measurement = document.createElement("canvas").getContext("2d");
    const style = getComputedStyle(canvas);
    this.dialogueFont = style.getPropertyValue("--dialogue-size").trim() + " " + style.fontFamily;
    if (measurement) measurement.font = this.dialogueFont;
    this.dialogue = new DialogueEngine({
      view: view => this.patch({ dialogue: view }),
      talking: (speaker, pose) => this.talk(speaker, pose),
      resting: (speaker, pose) => this.rest(speaker, pose),
      blip: speaker => {
        if (speaker !== "narrator") this.sprites[speaker].pulseSpeech();
        this.audio.blip(speaker);
      },
      history: entry => this.patch({ history: [...this.state.history, entry] }),
    }, measurement ? value => measurement.measureText(value).width : undefined);
    this.clock.subscribe(dt => {
      for (const sprite of Object.values(this.sprites)) sprite.tick(dt);
      this.camera.tick(dt); this.dialogue.tick(dt); this.scene.tick(dt);
    });
  }
  snapshot() { return this.state; }
  subscribe(callback: (state: CourtState) => void) { this.listeners.add(callback); callback(this.state); return () => this.listeners.delete(callback); }
  private patch(patch: Partial<CourtState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener(this.state));
  }
  private warn(message: string) { if (!this.state.warnings.includes(message)) this.patch({ warnings: [...this.state.warnings, message] }); }
  async initialize() {
    if (this.started) return; this.started = true;
    this.clock.start();
    // The same locally bundled font must be ready before dialogue pagination.
    const fontReady = document.fonts.load(this.dialogueFont).catch(() => { this.warn("Courtroom font could not load; using the local serif fallback."); });
    await Promise.all([fontReady, this.images.preload(essentialImages, (loaded, total) => {
      if (!this.disposed) this.patch({ loaded, total, progress: loaded / total });
    })]);
    if (this.disposed) return;
    for (const warning of this.images.warnings) this.warn(warning);
    this.ready = true; this.patch({ phase: "ready", progress: 1 });
  }
  setSpeed(speed: number) { this.dialogue.speed = Math.max(8, Math.min(220, speed)); this.patch({ speed: this.dialogue.speed }); }
  setAutoplay(autoplay: boolean) { this.dialogue.autoplay = autoplay; this.patch({ autoplay }); }
  setAudio(patch: Partial<AudioSettings>) { void this.audio.unlock(); this.audio.configure(patch); this.patch({ audio: { ...this.audio.settings } }); }
  advance() { if (this.state.phase === "playing" && this.episodeSkip) this.episodeSkip.abort();
    else if (this.state.phase === "playing" || this.state.phase === "ready") this.dialogue.advance(); }
  pause(force?: boolean) {
    if (this.state.phase !== "playing" && this.state.phase !== "paused") return;
    const pause = force ?? this.state.phase !== "paused";
    this.clock.paused = pause; this.audio.pause(pause);
    this.patch({ phase: pause ? "paused" : "playing" });
  }
  private talk(speaker: Speaker, pose?: string) {
    if (speaker === "narrator") return;
    this.sprites[speaker].beginSpeech(pose);
  }
  private rest(speaker: Speaker, pose?: string) {
    this.audio.stopBlips();
    if (speaker !== "narrator") this.sprites[speaker].settleSpeech(pose);
  }
  private reset() {
    this.controller?.abort(); this.controller = undefined;
    this.dialogue.reset(); this.audio.stopAll(); this.audio.pause(false); this.clock.paused = false;
    this.scene.clearEffects(); this.camera.reset("judge");
    for (const sprite of Object.values(this.sprites)) void sprite.play("idle", { restart: true });
    this.patch({ phase: "playing", dialogue: null, history: [], evidence: freshEvidence(this.currentCase), shownEvidence: null,
      perspective: "judge", step: 0, steps: 0, event: "", dramatic: false, verdict: null });
  }
  startTrial(withOffice = false) {
    if (!this.ready || this.disposed) return Promise.resolve(false);
    const { title, trial, prologue } = this.currentCase;
    const episode: ScriptStepInput = { type: "EPISODE", payload: { title } };
    return this.runScript([episode, ...(withOffice ? prologue : []), ...trial], { reset: true, endPhase: "ended", courtroomMusic: true });
  }
  async runScript(input: ScriptStepInput[], options: { reset?: boolean; endPhase?: "ready" | "ended"; courtroomMusic?: boolean; onComplete?: (event: CourtEvent) => void } = {}) {
    if (!this.ready || this.disposed) return false;
    const parsed = TrialScriptSchema.safeParse(input);
    if (!parsed.success) { this.warn("Invalid courtroom script payload."); this.patch({ phase: "error" }); return false; }
    const token = ++this.generation;
    if (options.reset !== false) this.reset();
    else {
      this.controller?.abort(); this.dialogue.reset(); this.clock.paused = false; this.audio.stopAll(); this.audio.pause(false);
      this.camera.cancelMotion(); this.scene.clearEffects(); this.patch({ phase: "playing", dramatic: false, verdict: null });
    }
    // Set scene intent after the reset (which stops the old source), and
    // unlock synchronously from the Start / Office prologue user gesture.
    this.courtroomMusic = options.courtroomMusic ?? false;
    const first = parsed.data.find(step => !("type" in step && step.type === "EPISODE"));
    const startsInOffice = first && "type" in first && first.type === "SCENE_CHANGE" && first.payload.scene === "office";
    this.audio.requestMusic(this.courtroomMusic ? (startsInOffice ? "lobby" : "court") : undefined);
    void this.audio.unlock();
    const controller = this.controller = new AbortController();
    const signal = controller.signal;
    const script = parsed.data; this.patch({ steps: script.length });
    try {
      for (let index = 0; index < script.length; index++) {
        if (signal.aborted) throw abortError();
        const step = script[index];
        // Do not fade or pan into the last pose from a previous turn. Set the
        // incoming actor before the camera samples the destination bench.
        if ("type" in step && (step.type === "CAMERA_CUT" || step.type === "CAMERA_MOVE")) {
          const to = step.payload.to;
          if (to !== this.camera.position.perspective && (to === "phoenix" || to === "edgeworth" || to === "judge")) {
            const entrance = nextPerformance(script, index + 1, to);
            if (entrance) this.sprites[to].prime(entrance.pose, entrance.speech);
            else void this.sprites[to].play("idle", { restart: true });
          }
        }
        // Finish the arm movement before scheduling speech and any parallel
        // interruption. Its word/elapsed clock must start with the first line.
        const actor = this.camera.position.perspective;
        if (actor === "phoenix" || actor === "edgeworth" || actor === "judge") {
          const player = this.sprites[actor];
          const action = performanceAt(step, actor);
          const transition = action && player.transitionTo(action.pose);
          if (transition) {
            this.dialogue.hide();
            await player.play(transition, { follow: null, restart: true });
            if (signal.aborted) throw abortError();
          }
        }
        if ("type" in step && step.type === "DIALOGUE" && this.courtroomMusic) {
          const nextCue = script.slice(index + 1).find(next => "type" in next && (next.type === "SET_MUSIC" || next.type === "SCENE_CHANGE"));
          if (nextCue && "type" in nextCue) {
            if (nextCue.type === "SET_MUSIC") this.audio.warmNext(nextCue.payload.cue);
            if (nextCue.type === "SCENE_CHANGE") this.audio.warmNext(nextCue.payload.scene === "office" ? "lobby" : "court");
          }
        }
        this.patch({ step: index + 1, event: "parallel" in step ? step.parallel.map(e => e.type).join(" + ") : step.type });
        const execute = async (event: CourtEvent) => { await this.execute(event, signal); if (!signal.aborted) options.onComplete?.(event); };
        if ("parallel" in step) await Promise.all(step.parallel.map(execute)); else await execute(step);
      }
      if (token !== this.generation || signal.aborted) return false;
      this.patch({ phase: options.endPhase ?? "ready", dramatic: false });
      return true;
    } catch (error) {
      if (token !== this.generation || signal.aborted || this.disposed) return false;
      controller.abort(); this.dialogue.reset(); this.audio.stopAll(); this.camera.cancelMotion(); this.scene.clearEffects();
      for (const sprite of Object.values(this.sprites)) void sprite.play("idle",{restart:true});
      this.warn(error instanceof Error ? error.message : "The courtroom encountered an unexpected error.");
      this.patch({ phase: "error", dramatic: false }); return false;
    }
  }
  private setEvidence(id: string, status: Evidence["status"]) {
    if (!this.state.evidence.some(e => e.id === id)) throw new Error("Unknown evidence: " + id);
    this.patch({ evidence: this.state.evidence.map(e => e.id === id ? { ...e, status } : e) });
  }
  async execute(event: CourtEvent, signal: AbortSignal) {
    if (signal.aborted) throw abortError();
    const camera = this.camera, clock = this.clock;
    switch (event.type) {
      case "EPISODE": {
        const skip = this.episodeSkip = new AbortController();
        try { await clock.wait(2400, AbortSignal.any([signal, skip.signal])); }
        catch (error) { if (!skip.signal.aborted || signal.aborted) throw error; }
        finally { if (this.episodeSkip === skip) this.episodeSkip = undefined; }
        break;
      }
      case "SCENE_CHANGE": {
        const { to, duration, scene } = event.payload;
        if ((scene === "office") !== (to === "office")) throw new Error("Scene and camera perspective mismatch");
        this.dialogue.hide(); await camera.fadeTo(1, duration / 2, signal); void this.audio.play("transition");
        camera.cut(to); this.patch({ perspective: to, shownEvidence: null });
        if (this.courtroomMusic) this.audio.requestMusic(scene === "courtroom" ? "court" : "lobby");
        await camera.fadeTo(0, duration / 2, signal); break;
      }
      case "CAMERA_CUT": {
        this.dialogue.hide(); camera.cut(event.payload.to, event.payload.crossfadeMs); this.patch({ perspective: event.payload.to });
        await clock.wait(event.payload.crossfadeMs, signal); break;
      }
      case "CAMERA_MOVE": {
        this.dialogue.hide(); this.patch({ perspective: event.payload.to }); await camera.move(event.payload.to, event.payload.duration, signal); break;
      }
      case "CAMERA_ZOOM": await camera.zoom(event.payload.factor, event.payload.duration, signal); break;
      case "DIALOGUE": await this.dialogue.start(event.payload, signal); break;
      case "INTERRUPT_DIALOGUE": await this.dialogue.scheduleInterrupt(event.payload.at, event.payload.preserve, signal); break;
      case "RESUME_DIALOGUE": await this.dialogue.resume(signal); break;
      case "ANIMATION": {
        const { actor, pose, follow, loop, wait } = event.payload;
        if (wait && camera.position.perspective === actor) this.dialogue.hide();
        const play = this.sprites[actor].play(pose, { follow, loop, restart: true });
        if (wait) await play; break;
      }
      case "OBJECTION": {
        const { actor, graphic, duration } = event.payload;
        if (this.dialogue.isActive) this.dialogue.interrupt(false);
        this.dialogue.hide(); this.audio.stopBlips();
        this.patch({ dramatic: true, shownEvidence: null });
        await clock.wait(230, signal);
        void this.sprites[actor].play("idle", { restart: true });
        camera.cut(actor); this.patch({ perspective: actor });
        // The full-screen splash used to conceal the entire wind-up. Let it
        // clear before the arm extends and finish on the pointing hold.
        const splash = Math.max(200, duration - 240);
        this.scene.showGraphic(graphic, splash); camera.screenFlash(180, .65); camera.screenShake(360, 14);
        void this.audio.play(actor + "-" + graphic as "phoenix-objection" | "phoenix-hold-it" | "phoenix-take-that" | "edgeworth-objection" | "edgeworth-hold-it" | "edgeworth-take-that");
        await clock.wait(splash - 40, signal);
        await this.sprites[actor].play("objection", { follow: "point_idle", restart: true });
        this.patch({ dramatic: false }); break;
      }
      case "PRESENT_EVIDENCE": {
        const existing = this.state.evidence.find(e => e.id === event.payload.id);
        if (!existing) throw new Error("Unknown evidence: " + event.payload.id);
        if (event.payload.challenged) this.setEvidence(existing.id, "challenged");
        else if (!["accepted", "rejected"].includes(existing.status)) this.setEvidence(existing.id, "presented");
        this.patch({ shownEvidence: existing.id }); void this.audio.play("evidence"); break;
      }
      case "HIDE_EVIDENCE": this.patch({ shownEvidence: null }); break;
      case "SET_MUSIC": this.audio.requestMusic(event.payload.cue); break;
      case "ACCEPT_EVIDENCE": this.setEvidence(event.payload.id, "accepted"); void this.audio.play("select"); break;
      case "REJECT_EVIDENCE": this.setEvidence(event.payload.id, "rejected"); void this.audio.play("ruling"); break;
      case "PLAY_SOUND": await clock.wait(event.payload.delayMs, signal); void this.audio.play(event.payload.sound); break;
      case "SCREEN_FLASH": camera.screenFlash(event.payload.duration, event.payload.strength); break;
      case "SCREEN_SHAKE": await clock.wait(event.payload.delayMs, signal); camera.screenShake(event.payload.duration, event.payload.strength); break;
      case "WAIT": await clock.wait(event.payload.duration, signal); break;
      case "VERDICT":
        this.dialogue.hide(); this.patch({ dramatic: true });
        this.scene.showGraphic("gavel", gavelDurationMs);
        await clock.wait(gavelImpactMs, signal);
        camera.screenFlash(105, .55); camera.screenShake(225, 9); void this.audio.play("gavel");
        await clock.wait(gavelDurationMs - gavelImpactMs, signal); this.patch({ dramatic: false, verdict: event.payload, shownEvidence: null }); break;
      default: { const exhaustive: never = event; throw new Error("Unknown event " + exhaustive); }
    }
    if (signal.aborted) throw abortError();
  }
  debugCut(perspective: Perspective) { this.camera.cut(perspective); this.patch({ perspective }); this.scene.render(); }
  setDebugPlacement(placement?: DebugPlacement) { this.scene.debug = placement; this.scene.render(); }
  setAnimationSpeed(actor: Actor, speed: number) { this.sprites[actor].speed = speed; }
  playDebugClip(actor: Actor, clip: string, speed = 1) { if (!this.ready) return; this.stopPreview(); this.setAnimationSpeed(actor, speed); void this.sprites[actor].play(clip, { follow: null, restart: true }); }
  toggleDebugAnimation(actor: Actor, clip: string) {
    const sprite = this.sprites[actor];
    if (!sprite.playing) void sprite.play(clip, { follow: null, restart: true });
    else sprite.paused = !sprite.paused;
  }
  stopPreview() {
    this.generation++; this.controller?.abort(); this.dialogue.reset(); this.audio.stopAll();
    this.clock.paused = false; this.audio.pause(false); this.camera.cancelMotion(); this.scene.clearEffects(); this.patch({ phase: this.ready ? "ready" : "loading", dialogue: null, dramatic: false, verdict: null, shownEvidence: null });
  }
  returnToTitle() {
    this.generation++; this.reset(); this.audio.requestMusic();
    this.patch({ phase: "ready", steps: 0, step: 0 });
  }
  dispose() {
    this.disposed = true; this.generation++; this.controller?.abort(); this.dialogue.reset();
    this.clock.stop(); for (const sprite of Object.values(this.sprites)) sprite.stop();
    this.images.dispose();
    if (this.sharedAudio) this.audio.stopAll();
    else this.audio.dispose();
    this.listeners.clear();
  }
}
