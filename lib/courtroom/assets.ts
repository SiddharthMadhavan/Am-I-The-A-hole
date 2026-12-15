import sourceManifest from "../../public/assets/pc/characters/animations.json";
import blinkRegions from "../../public/assets/pc/characters/blinks.json";
import report from "../../public/assets/pc/asset-report.json";

export const actors = ["phoenix", "edgeworth", "judge"] as const;
export type Actor = typeof actors[number];
export type Speaker = Actor | "narrator";
export interface Clip { frames: string[]; durationMs: number[]; loop: boolean }
const asset = (relative: string) => "/assets/" + relative;
const pcAsset = (relative: string) => asset("pc/" + relative);
const dirs = { phoenix: "attorney-a", edgeworth: "attorney-b", judge: "judge" } as const;
export const cast = {
  phoenix: { name: "Phoenix Wright", shortName: "Phoenix", role: "Defense", color: "#4679b7" },
  edgeworth: { name: "Miles Edgeworth", shortName: "Edgeworth", role: "Opposing counsel", color: "#ac455e" },
  judge: { name: "The Judge", shortName: "Judge", role: "Presiding", color: "#a88b53" },
  narrator: { name: "Court record", shortName: "Narrator", role: "Narration", color: "#77746a" },
} satisfies Record<Speaker, { name: string; shortName: string; role: string; color: string }>;
export const animations = Object.fromEntries(actors.map(actor => [
  actor, Object.fromEntries(Object.entries(sourceManifest[dirs[actor]]).map(([name, clip]) => [
    name, { ...clip, frames: clip.frames.map(frame => pcAsset("characters/" + frame)) },
  ])),
])) as Record<Actor, Record<string, Clip>>;
export const backgrounds = {
  wide: pcAsset("backgrounds/wide-view.png"),
  panorama: pcAsset("backgrounds/courtroom-panorama.png"),
  judge: pcAsset("backgrounds/judge-view.png"),
  witness: pcAsset("backgrounds/witness-view.png"),
  office: asset("backgrounds/office.webp"),
  gavel: pcAsset("effects/gavel-background.png"),
  gavelRays: pcAsset("effects/gavel-rays.png"),
  streaks: pcAsset("effects/speed-lines.png"),
} as const;
export const foregrounds = {
  left: pcAsset("foreground/attorney-desk-left.png"),
  right: pcAsset("foreground/attorney-desk-right.png"),
  center: pcAsset("foreground/center-bench.png"),
  judge: pcAsset("foreground/judge-bench.png"),
  witness: pcAsset("foreground/witness-platform.png"),
} as const;
export const uiTextures = {
  dialogue: pcAsset("ui/talk_bg.png"), tallDialogue: pcAsset("ui/talk_bgu.png"),
  nameplate: pcAsset("ui/name_bg.png"), menu: pcAsset("ui/menu_bg.png"), arrow: pcAsset("ui/select_arrow.png"),
  evidenceFrame: pcAsset("evidence/frame.png"), evidencePhone: pcAsset("evidence/phone.png"), evidenceDocument: pcAsset("evidence/document.png"),
} as const;
export const effects = {
  objection: pcAsset("effects/objection.png"), "hold-it": pcAsset("effects/hold-it.png"), "take-that": pcAsset("effects/take-that.png"),
  gavel: pcAsset("effects/gavel.png"),
} as const;
export const sounds = {
  gavel: asset("audio/gavel.wav"), blip: asset("audio/blip.wav"), "phoenix-objection": asset("audio/phoenix-objection.mp3"), "phoenix-hold-it": asset("audio/phoenix-hold-it.mp3"),
  "phoenix-take-that": asset("audio/phoenix-take-that.mp3"), "edgeworth-objection": asset("audio/edgeworth-objection.mp3"),
  "edgeworth-hold-it": asset("audio/edgeworth-hold-it.wav"), "edgeworth-take-that": asset("audio/edgeworth-take-that.wav"), "edgeworth-eureka": asset("audio/edgeworth-eureka.wav"),
  "desk-slam": asset("audio/desk-slam.wav"), evidence: asset("audio/evidence.wav"), ruling: asset("audio/ruling.wav"), gallery: asset("audio/gallery.wav"),
  transition: asset("audio/transition.wav"), select: asset("audio/select.wav"), "select-2": asset("audio/select-2.wav"), shock: asset("audio/shock.wav"),
  "shock-2": asset("audio/shock-2.wav"), smack: asset("audio/smack.wav"), whoops: asset("audio/whoops.wav"), music: asset("audio/trial-music.mp3"),
} as const;
export type SoundId = keyof typeof sounds;
export const scoreIds = ["court", "lobby", "logic", "suspense", "crossExamine", "cornered", "truth"] as const;
export type ScoreId = typeof scoreIds[number];
// Seconds in the supplied recordings. Each loop joins corresponding beats
// in two performed repetitions, before the recorded fade to silence.
export const scores: Record<ScoreId, { path: string; intro: number; loopStart: number; loopEnd: number }> = {
  court: { path: sounds.music, intro: .58, loopStart: 25.155601, loopEnd: 73.156553 },
  lobby: { path: asset("audio/beginning-overture.mp3"), intro: .58, loopStart: 9.478073, loopEnd: 43.078730 },
  logic: { path: asset("audio/logic-and-trick.mp3"), intro: .58, loopStart: 8.894490, loopEnd: 78.711859 },
  suspense: { path: asset("audio/suspense.mp3"), intro: .60, loopStart: 12.713991, loopEnd: 40.143515 },
  crossExamine: { path: asset("audio/cross-examine.mp3"), intro: .58, loopStart: 25.217937, loopEnd: 57.219546 },
  cornered: { path: asset("audio/cornered.mp3"), intro: .64, loopStart: 22.081519, loopEnd: 60.482268 },
  truth: { path: asset("audio/telling-the-truth.mp3"), intro: .58, loopStart: 25.464626, loopEnd: 58.798277 },
};
export type Graphic = "objection" | "hold-it" | "take-that";
export const assetReport = report;
export const eyelids = pcAsset("characters/blinks.webp");
export const eyeRegions: Record<Actor, Record<string, number[]>> = {
  phoenix: blinkRegions[dirs.phoenix], edgeworth: blinkRegions[dirs.edgeworth], judge: blinkRegions.judge,
};
export const essentialImages = Array.from(new Set([
  eyelids,
  ...Object.values(animations).flatMap(clips => Object.values(clips).flatMap(clip => clip.frames)),
  ...Object.values(backgrounds), ...Object.values(foregrounds), ...Object.values(effects), ...Object.values(uiTextures),
]));

export class ImageLibrary {
  private images = new Map<string, HTMLImageElement>();
  private pending = new Map<string, Promise<HTMLImageElement | null>>();
  private cancellations = new Set<() => void>();
  private disposed = false;
  readonly warnings = new Set<string>();
  get(path: string) { return this.images.get(path); }
  load(path: string) {
    if (this.disposed) return Promise.resolve(null);
    if (this.images.has(path)) return Promise.resolve(this.images.get(path)!);
    if (this.pending.has(path)) return this.pending.get(path)!;
    const promise = new Promise<HTMLImageElement | null>(resolve => {
      const img = new Image();
      const timeout = window.setTimeout(() => finish(false), 15000);
      let done = false;
      const finish = (success: boolean, cancelled = false) => {
        if (done) return; done = true;
        clearTimeout(timeout); img.onload = null; img.onerror = null;
        this.cancellations.delete(cancel);
        if (success) { this.images.set(path, img); resolve(img); }
        else { if (!cancelled) this.warnings.add("Could not load " + path); resolve(null); }
      };
      const cancel = () => { finish(false, true); img.removeAttribute("src"); };
      this.cancellations.add(cancel);
      img.onload = () => finish(true); img.onerror = () => finish(false);
      img.src = path;
    });
    this.pending.set(path, promise);
    return promise;
  }
  async preload(paths: string[], onProgress?: (done: number, total: number) => void) {
    const list = Array.from(new Set(paths)); let done = 0;
    for (let i = 0; i < list.length; i += 12) {
      if (this.disposed) break;
      await Promise.all(list.slice(i, i + 12).map(async path => { await this.load(path); onProgress?.(++done, list.length); }));
    }
  }
  dispose() {
    this.disposed = true;
    for (const cancel of this.cancellations) cancel();
    this.cancellations.clear(); this.images.clear(); this.pending.clear();
  }
}
