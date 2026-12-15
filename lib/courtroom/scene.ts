import sourceOrigins from "../../public/assets/pc/characters/origins.json";
import { backgrounds, effects, eyelids, foregrounds, type Actor, type Graphic, type ImageLibrary } from "./assets";
import { HEIGHT, PANORAMA_WIDTH, WIDTH, type Camera, type Perspective } from "./camera";
import type { SpritePlayer } from "./sprite";

const origins: Record<string, number[]> = sourceOrigins;

export interface Placement { x: number; y: number; scale: number }
export const placements: Record<Actor, Placement> = {
  phoenix: { x: 447, y: 661, scale: 3.50 },
  edgeworth: { x: 765, y: 632, scale: 3.39 },
  judge: { x: 640, y: 585, scale: 2.54 },
};
const ATTORNEY_DESK_Y = 600;
// The prosecution torso crops finish higher than the defense crops. The back
// edge of its sloped foreground must cover the bottom-left corner of the coat.
const PROSECUTION_DESK_Y = 572;
export type BackgroundKey = keyof typeof backgrounds;
export type ForegroundKey = keyof typeof foregrounds | "none";
export interface DebugPlacement {
  actor: Actor; placement: Placement; background: BackgroundKey; foreground: ForegroundKey; checker: boolean;
}
export class SceneManager {
  private ctx: CanvasRenderingContext2D;
  private oldFrame: HTMLCanvasElement;
  private graphic?: Graphic | "gavel";
  private graphicRemaining = 0;
  private graphicDuration = 1;
  debug?: DebugPlacement;
  constructor(readonly canvas: HTMLCanvasElement, readonly images: ImageLibrary, readonly camera: Camera, readonly players: Record<Actor, SpritePlayer>) {
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported by this browser");
    this.ctx = ctx; this.ctx.imageSmoothingEnabled = true; this.ctx.imageSmoothingQuality = "high";
    this.oldFrame = document.createElement("canvas"); this.oldFrame.width = WIDTH; this.oldFrame.height = HEIGHT;
    camera.setSnapshot(() => { const c = this.oldFrame.getContext("2d"); c?.clearRect(0, 0, WIDTH, HEIGHT); c?.drawImage(canvas, 0, 0); });
  }
  showGraphic(kind: Graphic | "gavel", duration = 900) { this.graphic = kind; this.graphicDuration = duration; this.graphicRemaining = duration; }
  clearEffects() { this.graphic = undefined; this.graphicRemaining = 0; }
  tick(dt: number) { this.graphicRemaining = Math.max(0, this.graphicRemaining - dt); if (!this.graphicRemaining) this.graphic = undefined; this.render(); }
  private cover(path: string, alignY = .5) {
    const im = this.images.get(path);
    if (!im) { this.ctx.fillStyle = "#30251d"; this.ctx.fillRect(0, 0, WIDTH, HEIGHT); return; }
    const scale = Math.max(WIDTH / im.width, HEIGHT / im.height);
    this.ctx.drawImage(im, (WIDTH - im.width * scale) / 2, (HEIGHT - im.height * scale) * alignY, im.width * scale, im.height * scale);
  }
  private sprite(actor: Actor, place: Placement, desk?: { center: number; key: "left" | "right" }) {
    const player = this.players[actor];
    const frame = this.images.get(player.stageFrame) ? player.stageFrame : player.clips.idle.frames[0];
    const im = this.images.get(frame);
    const { x, scale } = place;
    const leaning = frame.includes("/nervous/") && actor === "edgeworth";
    const deskPose = frame.includes("/desk_slam/") || frame.includes("/desk_talk/");
    const y = place.y + (deskPose || leaning ? 10 * scale : 0);
    const [left, top, density = 1] = origins[frame] ?? [0, 0, 1];
    const dx = x + (left / 2 - 192) * scale, dy = y + (top / 2 - 240) * scale;
    const unit = scale / (2 * density);
    const draw = () => {
      if (im) this.ctx.drawImage(im, dx, dy, im.width * unit, im.height * unit);
    };
    draw();
    const region = player.blinkRegion, atlas = this.images.get(eyelids);
    if (region && atlas && frame === player.stageFrame) {
      const [eyeX, eyeY, width, height, sx, sy] = region;
      this.ctx.drawImage(atlas, sx, sy, width, height, dx + eyeX * unit, dy + eyeY * unit, width * unit, height * unit);
    }
    if (!desk) return;
    this.bench(desk.key, desk.center, desk.key === "left" ? ATTORNEY_DESK_Y : PROSECUTION_DESK_Y, WIDTH);
    if ((!deskPose && !leaning) || !im) return;
    if (frame.endsWith("/desk_slam/000.webp") || frame.endsWith("attorney-b/desk_slam/001.webp")) return;
    // Only the hands can cross the back edge of the bench. The clip paths
    // use native sheet coordinates, so debug scaling moves them with the body.
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    const w = actor === "phoenix" ? 1280 : leaning ? 1170 : 1080;
    const h = actor === "phoenix" ? 918 : leaning ? 810 : 1026;
    const X = (v: number) => dx + v * im.width * unit / w;
    const Y = (v: number) => dy + v * im.height * unit / h;
    if (actor === "phoenix") {
      ctx.rect(X(808), Y(680), X(w) - X(808), Y(h) - Y(680));
      ctx.moveTo(X(0), Y(680));
      const contact = frame.endsWith("/desk_slam/001.webp");
      ctx.lineTo(X(445), Y(680)); ctx.lineTo(X(445), Y(808));
      ctx.lineTo(X(448), Y(839)); ctx.lineTo(X(439), Y(847)); ctx.lineTo(X(410), Y(849));
      ctx.lineTo(X(371), Y(837)); ctx.lineTo(X(357), Y(846)); ctx.lineTo(X(330), Y(846));
      ctx.lineTo(X(318), Y(837)); ctx.lineTo(X(310), Y(825)); ctx.lineTo(X(304), Y(835));
      ctx.lineTo(X(290), Y(842)); ctx.lineTo(X(262), Y(843)); ctx.lineTo(X(248), Y(838));
      ctx.lineTo(X(239), Y(contact ? 838 : 829)); ctx.lineTo(X(210), Y(842)); ctx.lineTo(X(0), Y(842));
    } else {
      ctx.rect(X(0), Y(600), X(leaning ? 382 : 340) - X(0), Y(h) - Y(600));
      if (leaning) {
        ctx.moveTo(X(923), Y(580)); ctx.lineTo(X(w), Y(580)); ctx.lineTo(X(w), Y(765));
        ctx.lineTo(X(1008), Y(765)); ctx.lineTo(X(983), Y(734));
        ctx.lineTo(X(960), Y(710)); ctx.lineTo(X(954), Y(680));
      }
    }
    ctx.clip(); draw(); ctx.restore();
  }
  private bench(key: ForegroundKey, center: number, y: number, width: number) {
    if (key === "none") return;
    const im = this.images.get(foregrounds[key]);
    if (im) this.ctx.drawImage(im, center - width / 2, y, width, width * im.height / im.width);
  }
  private closeUp(placement?: Placement) {
    this.ctx.fillStyle = "#15283b"; this.ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const streak = this.images.get(backgrounds.streaks); if (streak) this.ctx.drawImage(streak, 0, 0, WIDTH, HEIGHT);
    const im = this.images.get(this.players.phoenix.frame);
    // Only the intentionally cropped face sequence uses a source rectangle.
    if (im) {
      const ratio = placement ? placement.scale / placements.phoenix.scale : 1;
      const size = 750 * ratio;
      const offsetX = placement ? placement.x - placements.phoenix.x : 0;
      const offsetY = placement ? placement.y - placements.phoenix.y : 0;
      this.ctx.drawImage(im, (WIDTH-size)/2 + offsetX, (HEIGHT-size)/2 + offsetY, size, size * im.height / im.width);
    }
  }
  private panorama(x: number) {
    const im = this.images.get(backgrounds.panorama);
    if (im) this.ctx.drawImage(im, -(x - WIDTH / 2), 0, PANORAMA_WIDTH, HEIGHT);
    else { this.ctx.fillStyle = "#9c7432"; this.ctx.fillRect(0, 0, WIDTH, HEIGHT); }
  }
  private courtroom(perspective: Perspective, x: number) {
    if (perspective === "office") { this.cover(backgrounds.office); return; }
    if (perspective === "judge") {
      this.cover(backgrounds.judge, 1);
      this.sprite("judge", placements.judge);
      // Exact source crop aligned with the covered judge-view image.
      this.bench("judge", WIDTH / 2, HEIGHT - (270 * WIDTH / 1920), WIDTH);
      return;
    }
    if (perspective === "evidence") { this.cover(backgrounds.witness, 1); return; }
    if (perspective === "wide") {
      this.cover(backgrounds.wide);
      return;
    }
    // The middle of the PC atlas is a collection of disconnected scenery
    // tiles. Slide the two complete views together, including their benches.
    const progress = (x - WIDTH / 2) / (PANORAMA_WIDTH - WIDTH);
    const shift = Math.round(progress * WIDTH);
    if (shift < WIDTH) this.attorney("phoenix", -shift);
    if (shift > 0) this.attorney("edgeworth", WIDTH - shift);
  }
  private attorney(actor: "phoenix" | "edgeworth", offset: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(offset, 0);
    ctx.beginPath(); ctx.rect(0, 0, WIDTH, HEIGHT); ctx.clip();
    if (actor === "phoenix" && this.players.phoenix.name === "intense_talk") this.closeUp();
    else {
      this.panorama(actor === "phoenix" ? WIDTH / 2 : PANORAMA_WIDTH - WIDTH / 2);
      this.sprite(actor, placements[actor], { key: actor === "phoenix" ? "left" : "right", center: WIDTH / 2 });
    }
    ctx.restore();
  }
  private debugScene(settings: DebugPlacement) {
    if (settings.checker) {
      for (let y = 0; y < HEIGHT; y += 32) for (let x = 0; x < WIDTH; x += 32) {
        this.ctx.fillStyle = ((x + y) / 32) % 2 ? "#66717a" : "#aab0b5"; this.ctx.fillRect(x, y, 32, 32);
      }
    } else if (settings.background === "panorama") this.panorama(this.camera.position.x);
    else this.cover(backgrounds[settings.background], settings.background === "judge" ? 1 : .5);
    if (settings.actor === "phoenix" && this.players.phoenix.name === "intense_talk" && !settings.checker) { this.closeUp(settings.placement); return; }
    if (settings.foreground === "left" || settings.foreground === "right") {
      this.sprite(settings.actor, settings.placement, { key: settings.foreground, center: WIDTH / 2 });
      return;
    }
    this.sprite(settings.actor, settings.placement);
    const benchY = ATTORNEY_DESK_Y;
    this.bench(settings.foreground, WIDTH / 2, settings.foreground === "judge" ? HEIGHT - (270 * WIDTH / 1920) : benchY, WIDTH);
  }
  render() {
    const ctx = this.ctx, { position, transition, fade, flashOpacity, shakeOffset } = this.camera;
    ctx.save(); ctx.fillStyle = "#161316"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const zoom = position.zoom * (this.camera.shake > 0 ? 1.035 : 1);
    const focusY = position.perspective === "judge" && position.zoom > 1.05 ? 190 : HEIGHT / 2;
    ctx.translate(WIDTH / 2 + shakeOffset.x, focusY + shakeOffset.y); ctx.scale(zoom, zoom); ctx.translate(-WIDTH / 2, -focusY);
    if (this.debug) this.debugScene(this.debug); else this.courtroom(position.perspective, position.x);
    ctx.restore();
    // Retain the source PC artwork's lighting, with no artificial colour grade.
    if (transition > 0) { ctx.save(); ctx.globalAlpha = transition; ctx.drawImage(this.oldFrame, 0, 0); ctx.restore(); }
    if (this.graphic) {
      const im = this.images.get(effects[this.graphic]);
      if (im) {
        const elapsed = this.graphicDuration - this.graphicRemaining;
        const entrance = Math.min(1, elapsed / 120);
        if (this.graphic === "gavel") {
          this.cover(backgrounds.gavel);
          // The supplied effect has two separate transparent components.
          // Keep the block stationary and animate only the hand/hammer crop.
          const scale = .53, blockW = 1142 * scale, blockH = 324 * scale;
          ctx.drawImage(im, 35, 1080, 1142, 324, (WIDTH - blockW) / 2, 548, blockW, blockH);
          const hit = Math.max(0, Math.min(1, (elapsed - 95) / 165));
          const hammerY = -150 + 145 * hit * hit;
          ctx.drawImage(im, 27, 0, 892, 1049, 478 + shakeOffset.x, hammerY + shakeOffset.y, 892 * scale, 1049 * scale);
        } else {
          ctx.save(); ctx.fillStyle = "#00000065"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
          const streak = this.images.get(backgrounds.streaks); if (streak) ctx.drawImage(streak, 0, 0, WIDTH, HEIGHT);
          const factor = .6 + .4 * entrance + .12 * Math.sin(entrance * Math.PI);
          const width = 750 * factor, height = width * im.height / im.width;
          ctx.drawImage(im, (WIDTH-width)/2 + shakeOffset.x, (HEIGHT-height)/2 - 52 + shakeOffset.y, width, height); ctx.restore();
        }
      }
    }
    if (flashOpacity > 0) { ctx.fillStyle = "rgba(255,248,219," + flashOpacity + ")"; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
    if (fade > 0) { ctx.fillStyle = "rgba(0,0,0," + fade + ")"; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
  }
}
