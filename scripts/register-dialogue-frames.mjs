import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";

const root = "public/assets/pc/characters/";
const url = "/assets/pc/characters/";
const read = name => JSON.parse(fs.readFileSync(root + name, "utf8"));
const save = (name, value) => fs.writeFileSync(root + name, JSON.stringify(value, null, 2) + "\n");
const origins = read("origins.json");
const provenance = read("native-pc-frames.json");
const sheets = { "attorney-a": process.argv[2], "attorney-b": process.argv[3] };
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
for (const [actor, file] of Object.entries(sheets)) {
  const expected = provenance.sources.find(s => s.actor === (actor === "attorney-a" ? "Phoenix" : "Edgeworth"));
  if (!file || digest(fs.readFileSync(file)) !== expected?.sha256) {
    throw new Error("Supply the original Phoenix and Edgeworth PC sheets, in that order.");
  }
}

function saveFrame(actor, target, bytes, pose) {
  const file = actor + "/" + target + ".webp";
  const output = path.join(root, file);
  if (!fs.existsSync(output) || !fs.readFileSync(output).equals(bytes)) fs.writeFileSync(output, bytes);
  const record = provenance.provenance.find(entry => entry.file === file);
  record.sha256 = digest(bytes);
  record.pose = pose;
}

// Coordinates are native atlas texels. Each group uses one registered closed
// body for every viseme. Only the authored face region can change between beats.
// inset optionally limits a packed tile to the mouth: its collar and hair may
// belong to a different stage of the source gesture.
async function stamp(actor, rest, nativeSize, source, destination, targets, inset) {
  const base = actor + "/" + rest + ".webp";
  const [left, top, width, height] = source;
  const [x, y] = destination;
  const [w, h] = nativeSize;
  const tile = await sharp(sheets[actor]).extract({ left, top, width, height }).ensureAlpha().raw().toBuffer();
  // Soften the outer edge on the source grid before filtering against
  // transparency. A hard rectangle creates a light fringe when downsampled.
  const [leftEdge, t, r, b, feather] = inset ?? [0, 0, width-1, height-1, 9];
  for (let iy = 0; iy < height; iy++) for (let ix = 0; ix < width; ix++) {
    const k = (iy * width + ix) * 4 + 3;
    const l = typeof leftEdge === "function" ? leftEdge(iy) : leftEdge;
    const weight = Math.max(0, Math.min(1, (ix-l)/feather, (r-ix)/feather, (iy-t)/feather, (b-iy)/feather));
    tile[k] = Math.round(tile[k] * weight * weight * (3 - 2 * weight));
  }
  const basePixels = fs.readFileSync(root + base);
  const meta = await sharp(basePixels).metadata();
  const layer = await sharp({ create: { width: w, height: h, channels: 4, background: "#00000000" } })
    .composite([{ input: tile, raw: { width, height, channels: 4 }, left: x, top: y }]).png().toBuffer();
  const projected = await sharp(layer).resize(meta.width, meta.height, { fit: "fill", kernel: "cubic" }).png().toBuffer();
  const bytes = await sharp(basePixels).composite([{ input: projected }]).webp({ lossless: true }).toBuffer();
  for (const target of targets) {
    const file = actor + "/" + target + ".webp";
    saveFrame(actor, target, bytes, "Registered PC mouth tile on " + base);
    origins[url + file] = [...origins[url + base]];
  }
}

const p = (...args) => stamp("attorney-a", ...args);
const e = (...args) => stamp("attorney-b", ...args);
// The three close-ups share a 540px grid. Trimming each silhouette
// separately shifts the eyes and chin every time the mouth changes.
for (const [i, left, top] of [[0,6080,1900], [1,5540,2440], [2,5540,1900]]) {
  const target = "intense_talk/00" + i;
  const bytes = await sharp(sheets["attorney-a"]).extract({ left, top, width:540, height:540 })
    .resize(430, 430).webp({ lossless:true }).toBuffer();
  saveFrame("attorney-a", target, bytes, "Close-up on shared PC cell boundaries");
  origins[url + "attorney-a/" + target + ".webp"] = [276, 265, 2];
}

// The fringe left of the standing portrait is packed separately. The
// startled portrait repeats the same strands with the whole lock intact.
// Replace those columns, including alpha, so reruns never darken the edge.
for (const [pose, width, height, x, y] of [
  ["idle/000", 695, 962, 54, 44], ["evidence/000", 918, 959, 277, 45],
]) {
  const { data, info } = await sharp(fs.readFileSync(root + "attorney-b/" + pose + ".webp"))
    .ensureAlpha().raw().toBuffer({ resolveWithObject:true });
  const projected = await sharp(sheets["attorney-b"]).extract({ left:1796, top:1794, width:72, height:216 })
    .extend({ left:x, top:y, right:width-x-72, bottom:height-y-216, background:"#0000" }).png().toBuffer();
  const lock = await sharp(projected).resize(info.width, info.height, { fit:"fill" }).raw().toBuffer();
  const left = Math.ceil((x+3)*info.width/width), right = Math.floor((x+69)*info.width/width);
  for (let j = Math.ceil((y+2)*info.height/height); j < (y+214)*info.height/height; j++) {
    const start = (j*info.width + left)*4;
    lock.copy(data, start, start, start + (right-left)*4);
  }
  const bytes = await sharp(data, {raw:info}).webp({lossless:true}).toBuffer();
  saveFrame("attorney-b", pose, bytes, "Standing portrait with PC fringe");
  if (pose === "evidence/000") saveFrame("attorney-b", "evidence_talk/002", bytes, "Matching evidence hold");
}
await e("idle/000", [695,962], [4,112,108,108], [162,97], ["idle/003"]);
await p("idle/000", [887,1064], [0,54,108,106], [612,227], ["talking/001"]);
await p("idle/000", [887,1064], [0,162,108,104], [612,229], ["talking/002"]);
await p("thinking/000", [919,1053], [893,622,85,46], [626,226], ["thinking_talk/001","thinking_talk/003"], [0,0,84,36,5]);
await p("thinking/000", [919,1053], [893,668,85,44], [626,228], ["thinking_talk/005"], [0,0,84,34,5]);
await p("objection/001", [1631,968], [5956,1612,216,108], [489,233], ["objection/002","point_talk/002"], [28,-3,216,110,6]);
await p("objection/001", [1631,968], [5848,1587,107,54], [588,233], ["objection/003","point_talk/003"], [-1,-1,112,54,7]);
await p("confident/000", [1156,1199], [1438,54,191,158], [627,220], ["confident_talk/001"]);
await p("evidence/001", [1130,959], [1235,1254,182,120], [393,203], ["evidence_talk/000"]);
await p("embarrassed/001", [1230,959], [4290,1428,216,162], [631,204], ["embarrassed_talk/001","embarrassed_talk/003"], [0,-1,215,161,5]);
await p("embarrassed/001", [1230,959], [4290,1698,216,108], [631,204], ["embarrassed/000","embarrassed/003","embarrassed_talk/002"], [0,-1,215,107,5]);
// These two cells match the pointing head at (1848,220) on the sheet.
// The top row belongs to folded arms. Follow the cheek so the deeper
// chin in the wide cell doesn't redraw the silhouette on every syllable.
const pointingMouth = [y => Math.max(33, .5*y + 8), 25, 137, 91, 9];
await e("objection/001", [942,972], [2334,976,216,162], [432,216], ["point_talk/001","point_talk/003"], pointingMouth);
await e("objection/001", [942,972], [2334,1138,216,108], [432,216], ["point_talk/002"], pointingMouth);
await e("evidence/000", [918,959], [515,4,191,162], [355,207], ["evidence/001"]);
await e("idle/000", [695,962], [515,4,191,162], [132,206], ["idle/001"]);
await e("idle/000", [695,962], [515,166,191,162], [132,206], ["idle/002"]);
await e("thinking/000", [998,953], [1462,544,216,162], [465,197], ["thinking_talk/001","thinking_talk/003"], [0,0,215,161,4]);
await e("thinking/000", [998,953], [1462,706,216,162], [465,197], ["thinking_talk/002","thinking_talk/005"], [0,0,215,161,4]);
await e("confident/000", [1245,974], [1084,1740,216,162], [658,216], ["confident_talk/001","confident_talk/003"]);
await e("confident/000", [1245,974], [1084,1902,216,162], [658,216], ["confident_talk/002"]);
save("origins.json", origins);
save("native-pc-frames.json", provenance);

