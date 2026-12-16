// Registration coordinates are in original PC atlas pixels. Assemble the tiles
// before resampling so adjacent collar, cuff and beard edges share a pixel grid.
import fs from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { stageClips } from "./pc-staging.mjs";
import { installBlinks } from "./pc-blinks.mjs";

const root = "public/assets/pc/characters/";
const prefix = "/assets/pc/characters/";
const read = name => JSON.parse(fs.readFileSync(root + name + ".json", "utf8"));
const write = (name, data) => fs.writeFileSync(root + name + ".json", JSON.stringify(data, null, 2) + "\n");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const manifest = read("animations"), origins = read("origins"), native = read("native-pc-frames");
const [P, E, J] = ["attorney-a", "attorney-b", "judge"];
const names = { [P]: "Phoenix", [E]: "Edgeworth", [J]: "Grey-bearded Judge" };
const file = (actor, frame) => actor + "/" + frame + ".webp";
const at = (input, left = 0, top = 0) => ({ input, left, top });
const canvas = (width, height, ...layers) => sharp({ create: { width, height, channels: 4, background: "#0000" } })
  .composite(layers).png().toBuffer();
const tile = (sheet, left, top, width, height) => sharp(sheet).extract({ left, top, width, height }).png().toBuffer();
async function mask(image, polygon, remove = false) {
  const { width, height } = await sharp(image).metadata();
  const input = Buffer.from('<svg width="' + width + '" height="' + height + '"><polygon points="' + polygon + '"/></svg>');
  return sharp(image).composite([{ input, blend: remove ? "dest-out" : "dest-in" }]).png().toBuffer();
}
const cut = async (sheet, rect, polygon) => mask(await tile(sheet, ...rect), polygon);
const patch = (image, ...layers) => sharp(image).composite(layers).png().toBuffer();
function clip(actor, name, frames, durationMs, loop = false) {
  if (frames.length !== durationMs.length) throw Error("Bad timing for " + name);
  manifest[actor][name] = { frames: frames.map(f => file(actor, f)), durationMs, loop };
}
const updates = new Map();
async function frame(actor, path, pixels, origin, height, description = path) {
  const f = file(actor, path);
  const bytes = await sharp(pixels).resize({ height }).webp({ quality: 96, alphaQuality: 100 }).toBuffer();
  updates.set(f, { bytes, pose: description });
  origins[prefix + f] = [...origin, 2];
}

async function phoenix(sheet) {
  const crop = (...args) => tile(sheet, ...args);
  const idle = await cut(sheet, [0, 0, 887, 1064], "0,415 350,330 350,0 887,0 887,1064 0,1064");
  const body = await mask(idle, "305,0 887,0 887,369 420,369 420,301 305,301", true);
  const poses = [
    ["lower", 0, 1638, 375, 423], ["dip", 375, 1638, 427, 420],
    ["away", 802, 1638, 433, 420], ["inward", 846, 1065, 389, 420],
  ];
  for (const [name, x, y, w, dx] of poses) {
    const head = await crop(x, y, w, 473);
    await frame(P, "gesture/" + name, await patch(body, at(head, dx, 5)), [229, 107], 746);
  }
  const idleFrame = "idle/000", blink = "idle/001", dip = "gesture/dip", low = "gesture/lower";
  clip(P, "nod", [idleFrame, low, dip, low, idleFrame], [55, 80, 155, 85, 70]);
  clip(P, "shake", [blink, "gesture/away", blink, "gesture/inward", blink, idleFrame], [65, 125, 70, 125, 75, 70]);
  clip(P, "bow", [low, dip, "concede/001", low, idleFrame], [90, 175, 250, 80, 60]);
  clip(P, "sheepish", ["embarrassed/001", "embarrassed/000", "embarrassed/001"], [90, 270, 105]);
  clip(P, "stumped", ["nervous/002", "shocked/002", "nervous/000"], [95, 425, 160]);
  const down = await cut(sheet, [0, 2392, 920, 1064], "0,340 350,300 350,0 920,0 920,1064 0,1064");
  const wide = await patch(down, at(await crop(0, 2345, 270, 324), 504, 92));
  await frame(P, "gesture/startled", wide, [220, 107], 746);
  const recoil = await cut(sheet, [920, 2348, 1090, 1108], "0,450 345,230 345,0 1090,0 1090,1108 0,1108");
  await frame(P, "gesture/recoil", recoil, [193, 105], 750);
  clip(P, "surprised", ["concede/001", "gesture/startled"], [85, 330]);
  clip(P, "taken_aback", ["gesture/startled", "gesture/recoil", "gesture/startled"], [85, 330, 145]);
  clip(P, "paper_tap", ["evidence/001", "evidence/000", "evidence/002", "evidence/003"], [70, 135, 110, 100]);
  // Each sweat pattern is a complete face, including transparent drops.
  // Replace the whole cell so neither the old drops nor the next row of
  // atlas artwork can show through the collar.
  const nervousBody = await mask(await crop(3526, 0, 722, 918), "456,96 672,96 672,432 456,432", true);
  const sweat = async x => patch(nervousBody, at(await crop(x, 324, 216, 336), 456, 96));
  const tight = await sweat(4294);
  // This lip tile also contains the next phase of the falling sweat.
  // Keep the drops independent of the syllables and preserve the jawline.
  const lip = await cut(sheet, [5075, 162, 180, 162], "48,27 180,27 180,103 55,103 55,65 48,61");
  const tense = await patch(tight, at(lip, 456, 216));
  const second = await sweat(4510), third = await sweat(4726);
  for (const [i, pixels] of [second, third, tight, tense, tight, second].entries())
    await frame(P, "nervous/00" + i, pixels, [243, 119], 722, "Sweat and mouth on the same face grid");
  for (const i of [0, 1]) await frame(P, "shocked/00" + i, tense, [243, 119], 722);

  // The mug sleeve starts immediately after the separate chin tiles.
  const coat = await cut(sheet, [1438, 0, 1156, 1199],
    "0,445 220,338 220,0 1156,0 1156,432 844,432 844,1199 0,1199");
  const mug = await canvas(1415, 1199, at(coat), at(await crop(2921, 436, 571, 767), 844, 432));
  const mugOpen = await patch(mug, at(await crop(1438, 54, 191, 158), 628, 220));
  for (const [i, pixels] of [mug, mugOpen, mug].entries())
    await frame(P, "coffee/00" + i, pixels, [162, 103], 754, "Coffee with registered sleeve");
  // The drinking head and arm terminate along the lapel of the standing suit.
  const drinking = await cut(sheet, [4508, 1430, 950, 708], "0,0 922,0 950,230 950,708 403,708 114,469 114,305 0,305");
  const jacket = await cut(sheet, [1430, 0, 938, 1198], "0,556 345,240 494,250 494,384 835,642 928,651 923,728 918,832 922,1000 938,1198 80,1198 80,861 0,735");
  const sip = await canvas(1350, 1230, at(jacket, 0, 32), at(drinking, 380, 0));
  await frame(P, "coffee/003", sip, [162, 96], 774, "Sip with raised mug");
  const coated = await sharp(await crop(3526, 918, 508, 294)).resize(397).png().toBuffer();
  const pupils = await sharp(await crop(3560, 1274, 135, 74)).resize(104).png().toBuffer();
  const suit = await mask(await sharp(tight).resize({height:722}).png().toBuffer(), "0,260 301,142 460,100 560,152 560,722 0,722");
  const baseSpill = await canvas(604, 762, at(suit, 0, 40), at(coated, 207));
  const drops = [];
  for (const [x, y] of [[4080,918], [4080,1134], [4350,918], [4350,1134]]) {
    drops.push(await sharp(await crop(x, y, 234, 216)).resize(181).png().toBuffer());
  }
  for (let i = 0; i < 8; i++) {
    const layers = [at(drops[i % 4], 318, 214)];
    if (i !== 3) layers.push(at(pupils, 407, 165));
    const spilled = await patch(baseSpill, ...layers);
    await frame(P, "coffee_spill/00" + i, spilled, [233, 99], 762, "PC coffee splash and drips");
  }
  // The three stages of the pointing arm share the planted left shoulder.
  // Use the registered PC point as the lower coat, far below the moving wrist.
  const extended = await sharp(root + file(P, "objection/001")).resize(1631, 968, { fit: "fill" }).png().toBuffer();
  const base = await mask(extended, "0,575 807,575 754,665 721,731 713,800 713,968 0,968");
  const bent = await cut(sheet, [4643, 427, 1156, 960], "0,430 345,324 345,0 784,0 784,333 1010,427 1156,550 1156,960 0,960");
  const fist = await cut(sheet, [5434, 22, 811, 432], "0,188 426,188 426,50 455,0 811,0 811,432 0,432");
  const arm = await cut(sheet, [5648, 476, 780, 594], "0,0 780,0 780,539 600,539 590,594 348,594 348,324 0,324");
  const chest = await mask(bent, "0,0 781,0 781,554 711,665 0,665");
  const ready = await patch(base, at(chest), at(fist, 216, 324));
  const thrust = await patch(base, at(chest), at(arm, 304, 149));
  await frame(P, "gesture/fist", ready, [124, 103], 754);
  await frame(P, "gesture/thrust", thrust, [124, 103], 754);
  origins[prefix + file(P, "objection/000")] = [122, 101, 2];
  clip(P, "objection", ["objection/000", "gesture/fist", "gesture/thrust", "objection/001", "objection/002", "objection/003"], [70, 80, 65, 65, 100, 90]);
  // Keep both wrists, face and tie registered to one full desk canvas. The
  // right fingertips sit below the rectangular bottom edge of the coat.
  const desk = await cut(sheet, [3480, 2484, 1280, 918], "0,410 175,110 360,110 510,0 1000,0 1000,425 1280,742 1280,918 0,918");
  const mouth = await patch(desk, at(await crop(3388, 2598, 178, 108), 629, 285));
  const torso = await mask(desk, "0,0 1280,0 1280,305 872,305 872,617 775,701 715,750 714,875 460,875 460,246 0,246");
  const raised = await patch(torso, at(await crop(4500, 2484, 511, 638), 10, 246),
    at(await cut(sheet, [5011, 2484, 503, 417], "46,0 503,0 503,417 64,417 15,270 78,145"), 771, 355));
  for (const i of [0, 1, 2, 3, 4]) await frame(P, "desk_talk/00" + i, i % 2 ? mouth : desk, [135, 125], 710, "Desk, complete fingertips");
  // Contact compresses the fingers for one frame before the hands settle.
  const impact = await patch(await mask(desk, "963,785 1280,785 1280,918 963,918", true),
    at(await crop(5011, 2901, 324, 153), 133, 724),
    at(await crop(4957, 3063, 370, 133), 909, 785));
  for (const [i, pixels] of [raised, impact, desk].entries()) await frame(P, "desk_slam/00" + i, pixels, [135, 125], 710, "Desk, matching shoulders");
}

async function edgeworth(sheet) {
  const crop = (...args) => tile(sheet, ...args);
  // All four smirking heads meet the same cravat at row 2118.
  const torso = await cut(sheet, [4, 2118, 1296, 594], "0,240 440,240 575,70 688,45 710,0 1296,0 1296,594 0,594");
  const heads = [
    ["smile", 652, 1740, 350, 652], ["inward", 1300, 2118, 378, 652],
    ["dip", 1300, 2496, 378, 598], ["away", 874, 2712, 450, 552],
  ];
  for (const [name, x, y, w, dx] of heads) {
    const head = await crop(x, y, w, 378);
    const pose = await canvas(1296, 972, at(torso, 0, 378), at(head, dx - 4, 0));
    await frame(E, "gesture/" + name, pose, [137, 109], 742);
  }
  const smile = "gesture/smile", dip = "gesture/dip", turn = "gesture/inward", away = "gesture/away";
  clip(E, "nod", [smile, dip, smile], [90, 200, 120]);
  clip(E, "shake", [smile, away, dip, turn, dip, smile], [65, 125, 65, 120, 75, 80]);
  clip(E, "shrug", [smile, "confident/000"], [265, 130]);
  const bow = await cut(sheet, [3920, 2766, 992, 648], "0,0 635,0 635,54 992,54 992,648 0,648");
  const crown = await crop(4550, 2712, 340, 108);
  const bowed = await canvas(992, 756, at(bow, 0, 108), at(crown, 90, 0));
  await frame(E, "concede/001", bowed, [168, 150], 660, "Bow with registered crown");
  clip(E, "bow", [smile, dip, "concede/001", dip, smile], [65, 95, 440, 105, 90]);
  clip(E, "surprised", ["idle/000", "shocked/000"], [65, 330]);
  clip(E, "embarrassed", ["shocked/000", "nervous/000", "concede/001"], [105, 210, 325]);

  // The elbow and cuff were packed separately to the right of the crossed arms.
  const chest = await cut(sheet, [2496, 4, 702, 972], "54,0 500,0 500,325 702,325 702,972 0,972 0,499 54,499");
  const crossed = await canvas(918, 972, at(chest, 216), at(await crop(2520, 436, 30, 54), 186, 540), at(await crop(2982, 4, 216, 324), 0, 594));
  const tap = await patch(crossed, at(await crop(3198, 490, 216, 216), 540, 432));
  const half = await patch(crossed, at(await crop(2334, 1462, 216, 216), 540, 432));
  const open = await patch(crossed, at(await crop(2334, 4, 216, 162), 324, 216));
  const small = await patch(crossed, at(await crop(2334, 166, 216, 108), 324, 216));
  for (const [i, pose] of [crossed, open, small, half, tap].entries())
    await frame(E, "folded/00" + i, pose, [203, 119], 722);
  clip(E, "folded", ["folded/000", "folded/003", "folded/004", "folded/003"], [1550, 65, 120, 85], true);
  clip(E, "folded_talk", ["folded/000", "folded/001", "folded/002", "folded/001"], [110, 100, 95, 110], true);
  clip(E, "finger_tap", ["folded/000", "folded/003", "folded/004", "folded/003", "folded/000"], [75, 70, 140, 75, 115]);

  const suit = await cut(sheet, [3476, 4, 864, 972], "216,0 702,0 702,216 864,216 864,972 0,972 0,216 216,216");
  const hand = await cut(sheet, [3692, 1246, 324, 378], "0,0 216,0 216,270 324,270 324,378 0,378");
  const planted = await patch(await mask(hand, "0,216 324,216 324,378 0,378", true), at(await crop(3692, 1084, 324, 162), 0, 216));
  const desk = await canvas(1080, 1026, at(suit, 216), at(planted, 0, 648));
  const mouth = await patch(desk, at(await crop(4178, 4, 216, 108), 540, 270));
  for (const i of [0, 1, 2, 3, 4]) {
    await frame(E, "desk_talk/00" + i, i % 2 ? mouth : desk, [185, 119], 748, "Registered palm, cuff and desk mouth");
  }
  await frame(E, "desk_slam/002", desk, [185, 119], 748, "Palm contact");
  const liftedArm = await cut(sheet, [4448, 4, 648, 648], "0,0 594,0 594,270 648,270 648,486 594,486 594,648 0,648");
  const spread = await patch(await mask(liftedArm, "0,0 270,0 270,324 0,324", true), at(await crop(4664, 652, 270, 324)));
  const collar = await mask(suit, "0,0 864,0 864,972 432,972 432,378 315,378 315,324 0,324");
  for (const [i, sleeve] of [liftedArm, spread].entries()) {
    const lifted = await canvas(1080, 1026, at(collar, 216), at(sleeve, 54, 324));
    await frame(E, "desk_slam/00" + i, lifted, [185, 119], 748, "Raised sleeve with fixed collar");
  }
  const leaning = await cut(sheet, [3962, 976, 1170, 756], "144,0 780,0 780,54 1170,54 1170,756 162,756 162,486 108,486 108,110 144,110");
  const elbow = await cut(sheet, [4988, 706, 162, 324], "0,0 108,0 108,54 162,54 162,324 0,324");
  const nervous = await canvas(1170, 810, at(leaning, 0, 54), at(elbow, 0, 486), at(await crop(4770, 976, 162, 54), 284));
  for (const [i, pixels] of [nervous, await patch(nervous, at(await crop(3476, 1408, 216, 162), 324, 270)),
    await patch(nervous, at(await crop(3476, 1570, 216, 108), 324, 270))].entries())
    await frame(E, "nervous/00" + i, pixels, [182, 190], 580, "Recoil with registered elbow and fist");
  const outburst = await canvas(1370, 1026,
    at(await crop(2280, 2712, 972, 648), 270, 324),
    at(await crop(2280, 1740, 324, 324), 0, 702),
    at(await crop(3172, 1740, 108, 324), 1242, 519),
    at(await crop(1736, 2712, 432, 432), 536));
  await frame(E, "gesture/outburst", outburst, [143, 108], 758);
  clip(E, "taken_aback", ["shocked/000", "gesture/outburst", "shocked/001", "nervous/000"], [125, 215, 160, 160]);
  // Lower-sheet frontal reaction drawings are used for dramatic cut-ins.
  const bust = await cut(sheet, [4, 3908, 952, 648], "0,180 322,13 347,0 640,0 952,178 952,648 0,648");
  const portrait = head => canvas(952, 1080, at(bust, 0, 432), head);
  const front = await portrait(at(await crop(221, 3476, 478, 432), 217));
  const stern = await portrait(at(await crop(706, 3476, 432, 432), 270, 54));
  const glance = await portrait(at(await crop(1138, 3476, 432, 432), 324, 54));
  const startle = await portrait(at(await crop(258, 5210, 443, 432), 251));
  const recoil = await portrait(at(await crop(1032, 5210, 423, 432), 269, 27));
  const brace = await cut(sheet, [1736, 5210, 972, 1190], "150,0 648,0 648,330 972,430 972,1190 0,1190 0,340 150,338");
  for (const [name, pose, x, y, h] of [
    ["face", front, 214, 94, 772], ["stare", startle, 214, 94, 772],
    ["stern", stern, 214, 94, 772], ["glance", glance, 214, 94, 772],
    ["aghast", recoil, 214, 94, 772], ["brace", brace, 192, 102, 756],
  ]) await frame(E, "gesture/" + name, pose, [x, y], h);
  clip(E, "stunned", ["gesture/face", "gesture/stare", "gesture/aghast", "gesture/stare"], [85, 120, 240, 165]);
  clip(E, "skeptical", ["gesture/glance", "gesture/face", "gesture/stern"], [180, 120, 240]);
  clip(E, "bracing", ["gesture/brace"], [425]);
}

async function judge(sheet) {
  const crop = (...args) => tile(sheet, ...args);
  const robe = await cut(sheet, [0, 1296, 831, 432], "270,0 585,0 585,44 705,114 831,166 831,432 0,432 0,178 108,108 241,54 270,24");
  // All grey heads occupy the same six-by-ten tile area. The bottom five
  // rows replace the upper robe. Keep the native overlap at the tie intact.
  const shoulders = await mask(robe, "270,0 594,0 594,216 270,216", true);
  const portrait = head => canvas(831, 756, at(shoulders, 0, 324), at(head, 270, 54));
  const neutral = await cut(sheet, [0, 0, 324, 540],
    "0,0 324,0 324,486 270,486 270,540 54,540 54,486 0,486");
  const still = await portrait(neutral);
  const blink = await patch(still, at(await crop(0, 540, 216, 54), 324, 216));
  const open = await patch(still, at(await crop(324, 0, 216, 162), 324, 270));
  const half = await patch(still, at(await crop(324, 162, 216, 108), 324, 270));

  const tilt = async (x, y) => portrait(await cut(sheet, [x, y, 324, 540],
    "0,228 54,0 270,0 324,228 324,540 0,540"));
  const right = await tilt(1080, 648), left = await tilt(1404, 648);
  const down = await tilt(1080, 1188), up = await tilt(1404, 1188);
  // The wide eyes, startled blink and open jaw belong to the bowed head.
  // The stern head has different cheek and eyebrow contours. Combining
  // those two faces leaves a second brow and slices the nose in half.
  const gasp = await patch(down, at(await crop(324, 378, 216, 108), 324, 108),
    at(await crop(216, 594, 216, 216), 324, 216));
  const wide = await patch(gasp, at(await crop(216, 918, 216, 108), 324, 270));
  const startledBlink = await patch(wide, at(await crop(216, 540, 216, 54), 324, 162));
  // A second grey-bearded head is packed directly above the robe. Its
  // lower mouth tiles share the robe baseline, independent of the stern head.
  const solemn = await canvas(831, 756, at(robe, 0, 324),
    at(await cut(sheet, [0, 1026, 324, 270], "0,0 264,0 264,165 310,165 310,270 0,270"), 270, 54));
  const solemnOpen = await patch(solemn, at(await crop(0, 648, 216, 162), 324, 216));
  const solemnHalf = await patch(solemn, at(await crop(0, 810, 216, 108), 324, 216));
  const poses = {
    r01_c02: still, r04_c05: blink, r05_c02: still, r05_c03: open, r05_c05: half,
    r04_c07: right, r05_c01: left, r01_c03: blink, r01_c06: down, r03_c06: up, r01_c08: open,
    r06_c03: left, r06_c08: blink, r07_c03: right, r07_c07: still, r07_c08: startledBlink,
    r08_c01: wide, r08_c02: gasp, r08_c03: down, r08_c04: solemn, r08_c05: solemnOpen, r08_c06: solemnHalf,
  };
  for (const [name, pixels] of Object.entries(poses)) await frame(J, "frames/" + name, pixels, [143, 23], 886, "Registered grey head and shared robe");
  const sequence = (name, ids, times, loop) => clip(J, name, ids.split(" ").map(id => "frames/" + id), times, loop);
  sequence("approve", "r01_c02 r01_c03 r01_c06 r01_c03 r01_c02", [60, 90, 170, 100, 85]);
  sequence("reject", "r01_c02 r04_c05 r06_c03 r06_c08 r07_c03 r04_c05 r01_c02", [55, 70, 155, 85, 155, 75, 65]);
  sequence("thinking", "r01_c02 r04_c05 r01_c06 r04_c05 r01_c02", [480, 115, 670, 110, 330], true);
  sequence("consider", "r01_c02 r04_c05 r03_c06 r04_c05 r01_c02", [80, 100, 370, 105, 100]);
  sequence("verdict", "r08_c03 r04_c05 r08_c04", [300, 115, 200]);
  sequence("approve_talk", "r05_c02 r01_c08 r05_c05 r01_c08", [120, 120, 120, 120], true);
  sequence("surprised_talk", "r08_c01 r08_c02 r08_c01", [145, 145, 145], true);
}

export async function installReactions(sheets) {
  for (const [actor, build] of [[P, phoenix], [E, edgeworth], [J, judge]]) {
    const sheet = sheets[actor];
    if (hash(fs.readFileSync(sheet)) !== native.sources.find(source => source.actor === names[actor]).sha256)
      throw Error("Expected original PC sheet for " + names[actor]);
    await build(sheet);
  }
  stageClips(manifest, origins);
  const files = [...new Set(Object.values(manifest).flatMap(clips => Object.values(clips).flatMap(c => c.frames)))].sort();
  const entries = new Map(native.provenance.map(item => [item.file, item]));
  for (const [path, { bytes, pose }] of updates) {
    if (!files.includes(path)) throw Error("Unreferenced PC frame " + path);
    fs.mkdirSync(root + path.slice(0, path.lastIndexOf("/")), { recursive: true });
    if (!fs.existsSync(root + path) || !fs.readFileSync(root + path).equals(bytes)) fs.writeFileSync(root + path, bytes);
    entries.set(path, { file: path, source: names[path.split("/")[0]], pose, sha256: hash(bytes) });
  }
  native.eyelids = await installBlinks(sheets);
  write("animations", manifest);
  write("origins", origins);
  write("native-pc-frames", { ...native, frames: files, provenance: files.map(path => entries.get(path)) });
  const notes = read("pose-substitutions");
  notes.policy = "Use verified PC sheet pixels. Named clips can share poses and registered holds.";
  notes.substitutions = notes.substitutions.filter(note =>
    !note.actor.startsWith("Judge") && !note.clips.some(name => ["shocked", "coffee", "coffee_spill", "desk_slam", "thinking", "point_idle"].includes(name)));
  notes.eyelids = "Blink timing is independent of the base animation. Phoenix shares his idle lid with pointing and his paper lid with the embarrassed grin. Brief gestures and close-ups keep the eyes of the source drawing.";
  write("pose-substitutions", notes);
  const report = read("../asset-report");
  const sequences = Object.values(manifest).flatMap(clips => Object.values(clips));
  report.clips = sequences.length;
  report.frameReferences = sequences.reduce((sum, c) => sum + c.frames.length, 0);
  report.uniqueFrames = report.nativePcFrames = files.length;
  report.warnings[0] = "All " + files.length + " runtime character images are PC-atlas-derived.";
  write("../asset-report", report);
  console.log("Registered", updates.size, "gesture and dialogue frames across", files.length, "PC images.");
}
