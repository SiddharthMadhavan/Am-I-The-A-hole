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
  if (inset) {
    const [l, t, r, b, feather] = inset;
    for (let iy = 0; iy < height; iy++) for (let ix = 0; ix < width; ix++) {
      const k = (iy * width + ix) * 4 + 3;
      const weight = Math.max(0, Math.min(1, (ix-l)/feather, (r-ix)/feather, (iy-t)/feather, (b-iy)/feather));
      tile[k] = Math.round(tile[k] * weight);
    }
  }
  const meta = await sharp(root + base).metadata();
  const layer = await sharp({ create: { width: w, height: h, channels: 4, background: "#00000000" } })
    .composite([{ input: tile, raw: { width, height, channels: 4 }, left: x, top: y }]).png().toBuffer();
  const projected = await sharp(layer).resize(meta.width, meta.height, { fit: "fill" }).png().toBuffer();
  const bytes = await sharp(root + base).composite([{ input: projected }]).webp({ lossless: true }).toBuffer();
  for (const target of targets) {
    const file = actor + "/" + target + ".webp";
    fs.writeFileSync(path.join(root, file), bytes);
    origins[url + file] = [...origins[url + base]];
    const record = provenance.provenance.find(entry => entry.file === file);
    record.sha256 = digest(bytes);
    record.pose = "Registered PC mouth tile on " + base;
  }
}

const p = (...args) => stamp("attorney-a", ...args);
const e = (...args) => stamp("attorney-b", ...args);
await p("idle/000", [887,1064], [0,54,108,106], [612,227], ["talking/001"]);
await p("idle/000", [887,1064], [0,162,108,104], [612,229], ["talking/002"]);
await p("thinking/000", [919,1053], [893,622,85,46], [625,226], ["thinking_talk/001","thinking_talk/003"], [-3,-3,88,36,4]);
await p("thinking/000", [919,1053], [893,668,85,44], [623,227], ["thinking_talk/005"], [-3,-3,88,34,4]);
await p("objection/001", [1631,968], [5956,1612,210,105], [489,232], ["objection/002","point_talk/002"], [72,-1,220,115,10]);
await p("objection/001", [1631,968], [5848,1587,107,54], [588,233], ["objection/003","point_talk/003"], [-1,-1,112,54,7]);
await p("confident/000", [1156,1199], [1438,54,191,158], [627,220], ["confident_talk/001"]);
await p("coffee/000", [1409,1200], [1438,54,191,158], [627,220], ["coffee/001"]);
await p("desk_talk/000", [1239,888], [3388,2598,178,108], [618,273], ["desk_talk/001","desk_talk/003"]);
await p("evidence/001", [1130,959], [1235,1254,182,120], [393,203], ["evidence_talk/000"]);
await p("nervous/002", [714,920], [5075,162,180,162], [455,216], ["shocked/000","shocked/001","nervous/003"]);
await p("embarrassed/001", [1230,959], [4290,1428,216,162], [630,203], ["embarrassed_talk/001","embarrassed_talk/003"]);
await p("embarrassed/001", [1230,959], [4290,1698,216,108], [630,203], ["embarrassed/000","embarrassed/003","embarrassed_talk/002"]);
await e("objection/001", [942,972], [2334,4,216,162], [421,230], ["point_talk/001","point_talk/003"], [48,13,146,83,10]);
await e("objection/001", [942,972], [2334,166,216,108], [421,230], ["point_talk/002"], [48,13,146,83,10]);
await e("desk_talk/000", [1037,954], [3476,1408,216,162], [501,230], ["desk_talk/001","desk_talk/003"], [26,30,126,105,8]);
await e("evidence/000", [918,959], [515,4,191,162], [355,207], ["evidence/001"]);
await e("idle/000", [695,962], [515,4,191,162], [132,206], ["idle/001"]);
await e("idle/000", [695,962], [515,166,191,162], [132,206], ["idle/002"]);
await e("thinking/000", [998,953], [1462,544,216,162], [464,197], ["thinking_talk/001","thinking_talk/003"]);
await e("thinking/000", [998,953], [1462,706,216,162], [464,197], ["thinking_talk/002","thinking_talk/005"]);
await e("confident/000", [1245,974], [1084,1740,216,162], [657,216], ["confident_talk/001","confident_talk/003"]);
await e("confident/000", [1245,974], [1084,1902,216,162], [657,216], ["confident_talk/002"]);
save("origins.json", origins);
save("native-pc-frames.json", provenance);

