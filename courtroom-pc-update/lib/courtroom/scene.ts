import sourceOrigins from "../../public/assets/pc/characters/origins.json";
import { backgrounds, effects, foregrounds, type Actor, type Graphic, type ImageLibrary } from "./assets";
import { HEIGHT, PANORAMA_WIDTH, WIDTH, type Camera, type Perspective } from "./camera";
import type { SpritePlayer } from "./sprite";

const origins: Record<string, number[]> = sourceOrigins;

export interface Placement { x: number; y: number; scale: number }
export const placements: Record<Actor, Placement> = {
  phoenix: { x: 612, y: 618, scale: 2.78 },
  edgeworth: { x: 675, y: 630, scale: 2.96 },
  judge: { x: 640, y: 560, scale: 2.30 },
};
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
  private sprite(actor: Actor, place: Placement) {
    const player = this.players[actor];
    const frame = this.images.get(player.frame) ? player.frame : player.clips.idle.frames[0];
    const im = this.images.get(frame);
    if (!im) return;
    const { x, scale } = place;
    // The extracted desk poses are anchored to the hand contact plane rather
    // than the torso crop. Keep a constant pose-level offset for the full clip.
    const deskPose = player.name === "desk_slam" || player.name === "desk_talk";
    const y = place.y - (deskPose ? 3 * scale : 0);
    const [left, top] = origins[frame];
    this.ctx.drawImage(im, x + (left / 2 - 192) * scale, y + (top / 2 - 240) * scale, im.width * scale / 2, im.height * scale / 2);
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
      const [left, top] = origins[this.players.phoenix.frame];
      this.ctx.drawImage(im, 274 - left, 264 - top, 216, 216, (WIDTH-size)/2 + offsetX, (HEIGHT-size)/2 + offsetY, size, size);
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
    if (perspective === "evidence") { this.cover(backgrounds.witness, 1); this.bench("center", WIDTH / 2, 548, 1000); return; }
    if (perspective === "wide") {
      this.cover(backgrounds.wide);
      return;
    }
    if (perspective === "phoenix" && this.players.phoenix.name === "intense_talk" && Math.abs(x - WIDTH / 2) < 20) { this.closeUp(); return; }
    this.panorama(x);
    const shift = WIDTH / 2 - x;
    const a = WIDTH / 2 + shift, b = PANORAMA_WIDTH - WIDTH / 2 + shift;
    if (a > -650 && a < WIDTH + 650) {
      this.sprite("phoenix", { ...placements.phoenix, x: a + placements.phoenix.x - WIDTH / 2 });
      this.bench("left", a, 544, WIDTH);
    }
    if (b > -650 && b < WIDTH + 650) {
      this.sprite("edgeworth", { ...placements.edgeworth, x: b + placements.edgeworth.x - WIDTH / 2 });
      this.bench("right", b, 544, WIDTH);
    }
  }
  private debugScene(settings: DebugPlacement) {
    if (settings.checker) {
      for (let y = 0; y < HEIGHT; y += 32) for (let x = 0; x < WIDTH; x += 32) {
        this.ctx.fillStyle = ((x + y) / 32) % 2 ? "#66717a" : "#aab0b5"; this.ctx.fillRect(x, y, 32, 32);
      }
    } else if (settings.background === "panorama") this.panorama(this.camera.position.x);
    else this.cover(backgrounds[settings.background], settings.background === "judge" ? 1 : .5);
    if (settings.actor === "phoenix" && this.players.phoenix.name === "intense_talk" && !settings.checker) { this.closeUp(settings.placement); return; }
    this.sprite(settings.actor, settings.placement);
    this.bench(settings.foreground, WIDTH / 2, settings.foreground === "judge" ? HEIGHT - (270 * WIDTH / 1920) : 544, WIDTH);
  }
  render() {
    const ctx = this.ctx, { position, transition, fade, flashOpacity, shakeOffset } = this.camera;
    ctx.save(); ctx.fillStyle = "#161316"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const zoom = position.zoom * (this.camera.shake > 0 ? 1.035 : 1);
    const focusY = position.perspective === "judge" && position.zoom > 1.05 ? 190 : HEIGHT / 2;
    ctx.translate(WIDTH / 2 + shakeOffset.x, focusY + shakeOffset.y); ctx.scale(zoom, zoom); ctx.translate(-WIDTH / 2, -focusY);
    if (this.debug) this.debugScene(this.debug); else this.courtroom(position.perspective, position.x);
    ctx.restore();
    // Subtle lighting, not a separate bitmap that can drift from the scene.
    if (!this.debug?.checker) {
      const shade = ctx.createLinearGradient(0, 0, 0, HEIGHT); shade.addColorStop(0, "#11090016"); shade.addColorStop(.6, "#00000000"); shade.addColorStop(1, "#1c090033");
      ctx.fillStyle = shade; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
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
