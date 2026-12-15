// Run after extracting the PC crops. These are absolute logical origins, so
// reapplying the staging pass never accumulates position offsets.
export function stageClips(manifest, origins) {
  const a = "attorney-a", b = "attorney-b";
  const p = manifest[a], e = manifest[b], j = manifest.judge;
  const place = (actor, paths, left, top) => {
    for (const path of paths.split(" ")) {
      for (const [url, origin] of Object.entries(origins)) {
        const prefix = "/assets/pc/characters/" + actor + "/" + path;
        if (url.startsWith(prefix + "/") || url === prefix + ".webp") {
          origin[0] = left;
          if (top !== undefined) origin[1] = top;
        }
      }
    }
  };
  // Match the ear and collar across the turn, wind-up and full reach.
  // Keep the fingertips inside the right edge even on the objection shake.
  place(a, "idle talking concede/000 gesture/lower gesture/dip gesture/away gesture/inward", 195);
  place(a, "objection point_idle point_talk gesture/fist gesture/thrust", 181, 106);
  place(a, "objection/000", 179, 104);
  place(a, "thinking thinking_talk", 184);
  place(a, "confident confident_talk", 165);
  place(a, "concede/001 concede/002 concede/003 concede/004 gesture/startled", 206);
  place(a, "gesture/recoil", 211);
  place(a, "evidence evidence_talk", 215);
  place(a, "evidence/000", 214);
  place(a, "shocked/002", 149);
  place(a, "embarrassed embarrassed_talk", 139, 105);
  place(a, "coffee/003", 162, 104);
  place(b, "idle shocked/000", 282, 120);
  place(b, "objection point_talk", 233);
  place(b, "thinking thinking_talk", 185, 118);
  place(b, "gesture/smile gesture/dip gesture/away gesture/inward", 103, 113);
  place(b, "confident confident_talk concede/000", 112, 113);
  place(b, "concede/001", 190, 150);
  place(b, "gesture/brace", 209, 111);
  place(b, "gesture/face gesture/stare gesture/aghast gesture/glance gesture/stern", 197, 109);
  place(b, "gesture/outburst", 120, 111);

  const sequence = (actor, name, paths, durationMs, loop = false) => {
    const frames = paths.split(" ").map(path => actor + "/" + path + ".webp");
    if (frames.length !== durationMs.length || frames.some(f => !origins["/assets/pc/characters/" + f]))
      throw Error("Invalid stage sequence " + name);
    manifest[actor][name] = { frames, durationMs, loop };
  };
  const time = (actor, values) => {
    for (const [name, timing] of Object.entries(values)) {
      if (actor[name].frames.length !== timing.length) throw Error("Bad timing for " + name);
      actor[name].durationMs = timing;
    }
  };
  // The dip is drawn on the standing body. Swapping to the slumped torso
  // halfway through a bow used to make Wright stand up at the lowest point.
  sequence(a, "bow", "idle/001 gesture/lower gesture/dip gesture/lower idle/001 idle/000", [110, 185, 640, 210, 105, 155]);
  sequence(a, "shake", "idle/001 gesture/away idle/001 gesture/inward idle/001 idle/000", [85, 185, 90, 180, 105, 180]);
  sequence(a, "raise_point", "objection/000 gesture/fist gesture/thrust objection/001", [115, 90, 65, 105]);
  sequence(a, "lower_point", "objection/001 gesture/fist objection/000", [55, 95, 135]);
  sequence(a, "stumped", "nervous/002 shocked/002 nervous/002", [205, 780, 305]);
  sequence(a, "paper_tap", "evidence/001 evidence/000 evidence/002 evidence/003 evidence_talk/001", [105, 165, 120, 120, 135]);
  sequence(a, "coffee", "coffee/000 coffee/001 coffee/002 coffee/003 coffee/002", [235, 145, 155, 780, 295]);
  time(p, {
    nod: [100, 130, 270, 160, 145], sheepish: [150, 475, 180],
    surprised: [135, 475], taken_aback: [145, 410, 275], shocked: [155, 180, 625],
    objection: [110, 95, 65, 85, 90, 100], desk_slam: [170, 75, 185],
    concede: [150, 165, 380, 225, 180],
  });
  sequence(b, "bow", "gesture/smile gesture/dip gesture/away concede/001 gesture/away gesture/dip gesture/smile", [135, 145, 145, 730, 145, 160, 170]);
  sequence(b, "concede", "concede/000 gesture/away concede/001 gesture/away", [235, 190, 735, 200]);
  sequence(b, "embarrassed", "shocked/000 nervous/000 concede/001 gesture/away", [175, 315, 595, 200]);
  sequence(b, "taken_aback", "shocked/000 gesture/outburst shocked/001 nervous/000", [155, 275, 185, 345]);
  time(e, {
    nod: [130, 330, 165], shake: [105, 180, 90, 195, 110, 165],
    shrug: [340, 225], surprised: [125, 475], shocked: [175, 210, 375],
    bracing: [685], skeptical: [235, 145, 385], stunned: [120, 180, 315, 280],
    finger_tap: [140, 85, 165, 95, 155], desk_slam: [160, 100, 185],
    objection: [120, 125, 140],
  });
  for (const [name, side] of [["look_left", "r05_c01"], ["look_right", "r04_c07"]]) {
    sequence("judge", name, ["r01_c02","r04_c05",side,"r04_c05","r01_c02"].map(id=>"frames/"+id).join(" "), [90, 90, 510, 95, 125]);
  }
  time(j, {
    approve: [105, 120, 395, 130, 180], reject: [110, 100, 245, 105, 245, 100, 155],
    consider: [125, 125, 585, 150, 160], verdict: [535, 140, 295],
    surprised: [135, 120, 175, 455],
  });
}
