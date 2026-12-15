import { HEIGHT, WIDTH } from "./camera";

// PC sheet positions. The center of the striking face is (326, 966).
// The block starts at row 1080 and its lower edge is cropped by the sheet.
export const gavelImpactMs = 330;
export const gavelDurationMs = 1120;
const scale = .7;
const blockTop = HEIGHT - 324 * scale;
const contactY = blockTop + 190 * scale;
const ease = (t: number) => t * t * (3 - 2 * t);

export function gavelAt(ms: number) {
  const after = ms - gavelImpactMs;
  let lift = 0;
  if (ms < 125) lift = 292 + 40 * ease(ms / 125);
  else if (after < 0) lift = 332 * (1 - ((ms - 125) / (gavelImpactMs - 125)) ** 2);
  else if (after < 126) lift = 18 * Math.sin(Math.PI * after / 126);
  return {
    lift, contactY, blockTop, scale,
    rays: after < 0 ? 0 : Math.max(0, 1 - after / 430),
  };
}

export function drawGavel(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement,
  rays: HTMLImageElement | undefined, ms: number, shake: { x: number; y: number }) {
  const shot = gavelAt(ms);
  ctx.save();
  if (rays && shot.rays) {
    ctx.globalAlpha = shot.rays;
    ctx.drawImage(rays, 0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
  }
  // Lock the block and hammer to the same camera through contact. Keep the
  // cropped block flush with the frame even on the upward part of the shake.
  ctx.translate(WIDTH / 2 + shake.x, Math.max(0, shake.y));
  ctx.drawImage(sheet, 35, 1080, 1142, 324, -571 * scale, blockTop, 1142 * scale, 324 * scale);
  ctx.translate(0, contactY - shot.lift);
  ctx.rotate(-.065 * shot.lift / 332);
  ctx.drawImage(sheet, 0, 0, 960, 1056, -326 * scale, -966 * scale, 960 * scale, 1056 * scale);
  ctx.restore();
}
