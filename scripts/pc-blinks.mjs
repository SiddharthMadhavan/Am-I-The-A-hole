// Independent eye layers are smaller than duplicating every mouth frame.
// [closed tile x/y/w/h, destination x/y/w/h] in sheet and rendered WebP pixels.
// Tiles with no separate lids (e.g. the raised pointing arm) share the nearest
// closed lid from the same character, with the mask restricted to the eye.
import sharp from "sharp";
import fs from "node:fs";
import { createHash } from "node:crypto";

const targets = {
  "attorney-a": {
    idle: [54, 0, 54, 54, 426, 87, 39, 38],
    thinking: [893, 409, 46, 39, 440, 88, 37, 34],
    point_idle: [54, 0, 54, 54, 470, 102, 46, 42],
    evidence_talk: [3030, 1482, 54, 54, 354, 92, 53, 46],
    desk_talk: [3388, 2490, 108, 54, 568, 134, 84, 42],
    confident: [1492, 0, 54, 48, 449, 116, 39, 34],
    nervous: [4294, 108, 132, 108, 401, 85, 104, 85],
    embarrassed: [3030, 1482, 54, 54, 554, 68, 55, 59],
  },
  "attorney-b": {
    idle: [4, 112, 108, 108, 119, 72, 80, 80],
    thinking: [1570, 4, 108, 108, 341, 105, 80, 80],
    point_idle: [2334, 1354, 216, 108, 321, 80, 161, 80],
    evidence: [4, 112, 108, 108, 287, 73, 81, 81],
    desk_talk: [3476, 112, 216, 108, 354, 118, 158, 79],
    confident: [438, 1848, 214, 108, 461, 82, 163, 82],
    nervous: [3476, 1192, 216, 108, 193, 116, 155, 77],
    folded: [2442, 274, 108, 108, 281, 80, 80, 80],
  },
  judge: { idle: [0, 540, 216, 54, 380, 253, 253, 63], verdict_talk: [324, 1242, 216, 54, 380, 190, 253, 63] },
};
export async function installBlinks(sheets) {
  const base = "public/assets/pc/characters/";
  const layers = [], windows = {};
  for (const [actor, poses] of Object.entries(targets)) {
    windows[actor] = {};
    for (const [pose, [left, top, width, height, x, y, w, h]] of Object.entries(poses)) {
      const raw = { width:w, height:h, channels:4 };
      const input = await sharp(sheets[actor]).extract({ left, top, width, height })
        .resize(w, h, { fit:"fill" }).ensureAlpha().raw().toBuffer();
      // Mask just the eye. In particular, the shared lids have different
      // eyebrows from the pointing and hand-behind-head expressions.
      const inset = actor === "attorney-a" ? ({
        point_idle: [0, 5, 0, 0], thinking: [0, 0, 0, 0], idle: [0, 8, 0, 0],
        evidence_talk: [0, 13, 0, 0], embarrassed: [0, 20, 0, 0],
        desk_talk: [0, 0, 34, 0], confident: [0, 0, 0, 0],
      })[pose] : actor === "attorney-b" ? ({
        idle: [4, 12, 7, 6], evidence: [4, 12, 7, 6],
        thinking: [0, 6, 18, 25], confident: [10, 8, 12, 6],
      })[pose] : undefined;
      const [l, t, r, b] = inset ?? [0, 0, 0, 0];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = (j*w+i)*4 + 3;
        let top = t;
        if (actor === "attorney-a") {
          if (pose === "embarrassed") top = Math.max(t, 31 - i * .28);
          if (pose === "point_idle") top = Math.max(t, i * .69 - 10);
          if (pose === "thinking" || pose === "confident") top = Math.max(t, i * .57 - 9);
        }
        const edge = Math.max(0, Math.min(i-l, w-1-i-r, j-top, h-1-j-b));
        const soften = actor === "attorney-a" ? 2 : 5;
        input[k] = Math.round(input[k] * Math.min(1, edge / soften));
      }
      const sy = layers.length * 86;
      layers.push({ input, raw, left:0, top:sy });
      windows[actor][pose] = [x, y, w, h, 0, sy];
    }
  }
  const atlas = await sharp({create:{width:256, height:layers.length * 86, channels:4, background:"#0000"}})
    .composite(layers).webp({lossless:true}).toBuffer();
  fs.writeFileSync(base + "blinks.webp", atlas);
  fs.writeFileSync(base + "blinks.json", JSON.stringify(windows, null, 2) + "\n");
  return { file:"blinks.webp", sha256:createHash("sha256").update(atlas).digest("hex"), targets };
}
