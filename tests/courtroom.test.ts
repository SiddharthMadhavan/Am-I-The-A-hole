import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";
import native from "../public/assets/pc/characters/native-pc-frames.json";
import origins from "../public/assets/pc/characters/origins.json";
import { animations, actors, essentialImages, eyelids, eyeRegions } from "../lib/courtroom/assets";
import { SpritePlayer } from "../lib/courtroom/sprite";
import { gavelAt, gavelImpactMs } from "../lib/courtroom/gavel";
import { reactionNames, perform } from "../lib/courtroom/reactions";
import { FrameClock } from "../lib/courtroom/clock";
import { Camera, cameraPositions, WIDTH, PANORAMA_WIDTH } from "../lib/courtroom/camera";
import { DialogueEngine, interruptionIndex, paginate, parseEmphasis, type DialogueView, type HistoryEntry } from "../lib/courtroom/dialogue";
import { CourtEventSchema, TrialScriptSchema } from "../lib/courtroom/events";

import { freshEvidence, spareKey } from "../lib/courtroom/cases";

describe("courtroom asset contract", () => {
  it("has valid files and positive per-frame durations for all registered clips", () => {
    expect(actors.flatMap(actor => Object.keys(animations[actor]))).toHaveLength(74);
    for (const actor of actors) for (const clip of Object.values(animations[actor])) {
      expect(clip.frames.length).toBe(clip.durationMs.length);
      expect(clip.durationMs.every(ms => ms > 0)).toBe(true);
    }
    for (const image of essentialImages) expect(existsSync("public" + image), image).toBe(true);
  });
  it("uses exclusively source-atlas-derived character frames with verifiable provenance", () => {
    const actual = [...new Set(actors.flatMap(actor => Object.values(animations[actor]).flatMap(clip => clip.frames)))];
    expect(actual).toHaveLength(165);
    expect(native.frames.slice().sort()).toEqual(actual.map(frame=>frame.replace("/assets/pc/characters/","")).sort());
    expect(native.sources).toHaveLength(3);
    expect(native.provenance).toHaveLength(165);
    for(const entry of native.provenance){
      const asset="/assets/pc/characters/"+entry.file;
      expect(createHash("sha256").update(readFileSync("public"+asset)).digest("hex"),asset).toBe(entry.sha256);
      expect((origins as Record<string,number[]>)[asset][2]).toBe(2);
      if(entry.file.startsWith("judge/"))expect(entry.source).toBe("Grey-bearded Judge");
    }
  });
  it("registers closed eyes on the actor without replacing the mouth or body", async () => {
    const atlas = readFileSync("public" + eyelids);
    expect(createHash("sha256").update(atlas).digest("hex")).toBe(native.eyelids.sha256);
    const size = await sharp(atlas).metadata();
    for (const actor of actors) {
      for (const [pose, [x, y, w, h, sx, sy]] of Object.entries(eyeRegions[actor])) {
        const frame = await sharp("public" + animations[actor][pose].frames[0]).metadata();
        expect(x + w).toBeLessThanOrEqual(frame.width);
        expect(y + h).toBeLessThanOrEqual(frame.height);
        expect(sx + w).toBeLessThanOrEqual(size.width);
        expect(sy + h).toBeLessThanOrEqual(size.height);
      }
      const player = new SpritePlayer(actor);
      player.beginSpeech();
      const closed = player.stageFrame;
      for (let t = 0; t < 2500 && !player.blinkRegion; t += 30) player.tick(30);
      expect(player.blinkRegion).toEqual(eyeRegions[actor].idle);
      player.pulseSpeech();
      expect(player.stageFrame).not.toBe(closed);
      expect(player.blinkRegion).toEqual(eyeRegions[actor].idle);
      player.settleSpeech();
      expect(player.stageFrame).toBe(animations[actor].idle.frames[0]);
      player.tick(150);
      expect(player.blinkRegion).toBeUndefined();
      for (let t = 0; t < 5000 && !player.blinkRegion; t += 30) player.tick(30);
      expect(player.blinkRegion).toEqual(eyeRegions[actor].idle);
      player.step(1);
      expect(player.blinkRegion).toBeUndefined();
    }
  });
  it("registers every cropped PC frame with a positive density and keeps Edgeworth’s closed-mouth idle distinct from talk", () => {
    for (const actor of actors) for (const clip of Object.values(animations[actor])) for (const frame of clip.frames) {
      const origin = (origins as Record<string, number[]>)[frame];
      expect(origin, frame).toBeDefined();
      expect(origin[0]).toBeGreaterThanOrEqual(0); expect(origin[1]).toBeGreaterThanOrEqual(0);
      expect(origin[2] ?? 1).toBeGreaterThan(0);
    }
    expect(animations.edgeworth.idle.frames).not.toEqual(animations.edgeworth.talking.frames);
  });
  it("plays every clip in sequence and holds one-shots rather than looping them", async () => {
    for (const actor of actors) for (const [name, clip] of Object.entries(animations[actor])) {
      const player = new SpritePlayer(actor);
      const complete = player.play(name, { follow: null, restart: true });
      for (let i = 0; i < clip.frames.length; i++) {
        expect(player.frame).toBe(clip.frames[i]);
        player.tick(clip.durationMs[i]);
      }
      expect(player.index).toBe(clip.loop ? 0 : clip.frames.length - 1);
      expect(player.playing).toBe(clip.loop);
      expect(await complete).toBe(true);
    }
  });
  it("stages entrances without consuming gestures and settles every role's spoken reactions", async () => {
    for (const actor of actors) {
      const player = new SpritePlayer(actor);
      for (const [name, clip] of Object.entries(animations[actor])) {
        player.prime(name, false);
        player.tick(900);
        expect(player.stageFrame).toBe(clip.frames[0]);
        const done = player.play(name, { restart: true, follow: null });
        player.tick(player.duration);
        expect(await done).toBe(true);
      }
      for (const name of reactionNames(actor)) {
        const { pose } = perform(actor, name);
        player.prime(pose, true);
        const start = player.stageFrame;
        player.beginSpeech(pose);
        expect(player.stageFrame).toBe(start);
        player.pulseSpeech();
        player.settleSpeech();
        // Several neutral files are byte-identical crops under different
        // clip names. Compare what the player sees and where it is drawn.
        const pixels = (file: string) => createHash("sha256").update(readFileSync("public" + file)).digest("hex");
        expect(pixels(player.stageFrame), actor + " " + pose).toBe(pixels(start));
        expect(origins[player.stageFrame as keyof typeof origins]).toEqual(origins[start as keyof typeof origins]);
      }
    }
  });
  it("holds the lowered bow, returns to level and keeps the pointing hand planted through speech", () => {
    for (const actor of ["phoenix", "edgeworth"] as const) {
      const player = new SpritePlayer(actor);
      void player.play("bow");
      expect(player.duration).toBeGreaterThan(1200);
      expect(player.dip).toBe(0);
      player.tick(player.duration * .2);
      expect(actor === "phoenix" ? player.lean : -player.lean).toBeGreaterThan(0);
      player.tick(player.duration * .23);
      const lowest = player.dip;
      expect(lowest).toBeGreaterThan(0);
      player.tick(player.duration * .2);
      expect(player.dip).toBe(lowest);
      player.tick(player.duration * .37 + 1);
      expect(player.dip).toBe(0);
      expect(player.lean).toBe(0);
    }
    const player = new SpritePlayer("phoenix");
    player.prime("point_talk", true);
    expect(player.transitionTo("point_talk")).toBeUndefined();
    void player.play("shake", { follow: null });
    player.tick(player.duration);
    expect(player.transitionTo("point_talk")).toBe("raise_point");
    void player.play("raise_point", { follow: null });
    player.tick(player.duration);
    const hold = player.stageFrame;
    player.beginSpeech("point_talk");
    expect(player.stageFrame).toBe(hold);
    player.pulseSpeech();
    player.settleSpeech();
    expect(player.stageFrame).toBe(hold);
    expect(player.transitionTo("point_talk")).toBeUndefined();
    for (const gesture of ["nod", "shake", "bow", "desk_slam", "thinking_talk"]) {
      expect(player.transitionTo(gesture)).toBe("lower_point");
    }
    void player.play("lower_point", { follow: null });
    player.tick(player.duration);
    expect(player.transitionTo("shake")).toBeUndefined();
  });
  it("lands on the block at the sound cue and settles after a short rebound", () => {
    const hit = gavelAt(gavelImpactMs);
    expect(gavelAt(0).lift).toBeGreaterThan(250);
    expect(gavelAt(gavelImpactMs - 1).lift).toBeGreaterThan(0);
    expect(hit.lift).toBe(0);
    expect(hit.contactY - hit.blockTop).toBeGreaterThan(100);
    expect(hit.blockTop + 324 * hit.scale).toBeCloseTo(720);
    expect(gavelAt(gavelImpactMs + 60).lift).toBeGreaterThan(0);
    expect(gavelAt(gavelImpactMs + 150).lift).toBe(0);
  });
  it("changes only facial pixels during both pointing exchanges", async () => {
    for (const actor of ["phoenix", "edgeworth"] as const) {
      const load = (url: string) => sharp("public" + url).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const closed = await load(animations[actor].point_idle.frames[0]);
      const { width, height } = closed.info;
      const [left, right] = actor === "phoenix" ? [.29, .45] : [.43, .64];
      for (const file of new Set(animations[actor].point_talk.frames)) {
        const frame = await load(file);
        expect(frame.info.width).toBe(width); expect(frame.info.height).toBe(height);
        let movement = 0, outside = 0;
        for (let k = 0; k < frame.data.length; k += 4) {
          const x = k/4 % width, y = Math.floor(k/4/width);
          if (frame.data[k+3] < 32 && closed.data[k+3] < 32) continue;
          const delta = Math.max(...[0,1,2,3].map(c => Math.abs(closed.data[k+c]-frame.data[k+c])));
          if (delta < 14) continue;
          movement++;
          if (x < width*left || x > width*right || y < height*.20 || y > height*.37) outside++;
        }
        expect(outside, file).toBe(0);
        if (file !== animations.edgeworth.point_talk.frames[0]) expect(movement, file).toBeGreaterThan(100);
      }
    }
  });
  it("anchors Edgeworth's pointing mouth to the resting upper lip", async () => {
    // The folded-arms cells put the lip two pixels higher and flatten its slope.
    const lip = async (file: string) => {
      const pixels = await sharp("public" + file)
        .extract({ left: 362, top: 184, width: 16, height: 16 }).greyscale().raw().toBuffer();
      return Math.floor(pixels.findIndex(value => value < 100) / 16);
    };
    const rest = await lip(animations.edgeworth.point_idle.frames[0]);
    expect(rest).toBeGreaterThan(0);
    for (const file of new Set(animations.edgeworth.point_talk.frames)) {
      expect(await lip(file), file).toBe(rest);
    }
  });
  it("keeps speech tiles off the cheeks and the surprised judge's eyes", async () => {
    // Sample the former rectangular joins in rendered WebP coordinates.
    // A little variation is expected from compression around painted edges.
    const patches = [
      [animations.phoenix.talking, 436, 156, 22, 6],
      [animations.phoenix.embarrassed_talk, 511, 157, 31, 6],
      [animations.edgeworth.talking, 120, 150, 28, 5],
      [animations.edgeworth.point_talk, 336, 190, 14, 32],
      [animations.edgeworth.confident_talk, 505, 163, 15, 5],
      [animations.judge.surprised_talk, 389, 157, 225, 144],
    ] as const;
    for (const [clip, left, top, width, height] of patches) {
      // Include the jaw silhouette as it appears over a lit courtroom wall.
      // Fully transparent texels may carry different invisible RGB values.
      const samples = await Promise.all([...new Set(clip.frames)].map(file =>
        sharp("public" + file).extract({ left, top, width, height }).flatten({ background: "#f7e6bf" }).raw().toBuffer()));
      for (const frame of samples.slice(1)) {
        const error = frame.reduce((sum, value, i) => sum + Math.abs(value - samples[0][i]), 0);
        expect(error / frame.length, clip.frames[0]).toBeLessThan(1.5);
      }
    }
  });
  it("registers Phoenix's close-up on the same square canvas for every mouth shape", async () => {
    const frames = animations.phoenix.intense_talk.frames;
    for (const file of frames) {
      const { width, height } = await sharp("public" + file).metadata();
      expect(width).toBe(height);
      expect(origins[file as keyof typeof origins]).toEqual(origins[frames[0] as keyof typeof origins]);
    }
  });
  it("interrupts an old animation and transitions a one shot to the requested pose", async () => {
    const player = new SpritePlayer("phoenix");
    const old = player.play("desk_slam", { restart: true });
    const next = player.play("objection", { follow: "point_idle", restart: true });
    expect(await old).toBe(false);
    player.tick(player.duration);
    expect(await next).toBe(true); expect(player.name).toBe("point_idle");
    player.paused = true; const frame = player.frame; player.tick(10000);
    expect(player.frame).toBe(frame); player.step(1); expect(player.index).toBe(1);
    void player.play("unavailable", { restart: true }); expect(player.name).toBe("idle");
  });
  it("keeps the same body across syllables, punctuation, skip and a new gesture", () => {
    for (const actor of ["phoenix", "edgeworth"] as const) {
      for (const pose of ["point_talk", "desk_talk", "evidence_talk", "thinking_talk"]) {
        const player = new SpritePlayer(actor);
        player.beginSpeech(pose);
        const closed = player.frame;
        player.tick(1000);
        expect(player.frame).toBe(closed);
        player.pulseSpeech();
        expect(player.frame).not.toBe(closed);
        expect(origins[player.frame as keyof typeof origins]).toEqual(origins[closed as keyof typeof origins]);
        player.tick(80);
        expect(player.frame).toBe(closed);
        player.pulseSpeech();
        player.settleSpeech();
        if (pose === "desk_talk" || pose === "evidence_talk") {
          player.tick(4000);
          expect(player.frame).toBe(closed);
        }
        void player.play("idle");
        expect(player.frame).toBe(animations[actor].idle.frames[0]);
      }
    }
  });
});
describe("camera and clock", () => {
  it("pans continuously within panorama bounds, pauses, zooms and resets", async () => {
    const clock = new FrameClock(), camera = new Camera(clock);
    clock.subscribe(dt => camera.tick(dt)); camera.cut("phoenix");
    const pan = camera.move("edgeworth", 1000);
    clock.advance(500); expect(camera.position.x).toBeCloseTo(PANORAMA_WIDTH / 2);
    clock.paused = true; clock.advance(500); expect(camera.position.x).toBeCloseTo(PANORAMA_WIDTH / 2);
    clock.paused = false; clock.advance(500); await pan;
    expect(camera.position.x).toBeCloseTo(cameraPositions.edgeworth.x);
    expect(camera.position.x + WIDTH/2).toBeCloseTo(PANORAMA_WIDTH);
    const zoom = camera.zoom(1.5, 400); clock.advance(400); await zoom; expect(camera.position.zoom).toBe(1.5);
    camera.screenFlash(200); camera.screenShake(300); clock.advance(300);
    expect(camera.flash).toBe(0); expect(camera.shake).toBe(0); camera.reset(); expect(camera.position.perspective).toBe("judge");
  });
  it("cancels an outstanding delay", async () => {
    const clock = new FrameClock(), abort = new AbortController();
    const pending = clock.wait(5000, abort.signal);
    abort.abort(); await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
describe("dialogue playback", () => {
  const harness = () => {
    const views: Array<DialogueView | null> = [], history: HistoryEntry[] = [];
    const talking = vi.fn(), resting = vi.fn(), blip = vi.fn();
    const engine = new DialogueEngine({ view: v=>views.push(v), history:h=>history.push(h), talking, resting, blip });
    return { engine, views, history, talking, resting, blip };
  };
  it("paginates without losing text or markup ranges", () => {
    const { text, emphasis } = parseEmphasis("A sentence with **important evidence.** " + "A long line. ".repeat(60));
    const pages = paginate(text);
    expect(pages.length).toBeGreaterThan(2);
    expect(pages.map(p=>p.text).join("")).toBe(text);
    expect(text.slice(emphasis[0].start,emphasis[0].end)).toBe("important evidence.");
  });
  it("reserves the complete line breaks before text reveal and preserves explicit newlines", () => {
    const text = "One two three four five six seven eight\nNine ten";
    const pages = paginate(text, value => value.length, 14, 3);
    expect(pages.map(p=>p.text).join("")).toBe(text);
    for(const page of pages) {
      expect(page.lines.length).toBeLessThanOrEqual(3);
      for(const line of page.lines) expect(page.text.slice(line.start,line.end).length).toBeLessThanOrEqual(14);
    }
    expect(pages[0].lines.map(l=>pages[0].text.slice(l.start,l.end))).toEqual(["One two three ","four five six ","seven eight"]);
  });
  it("types progressively, skips without audio, and completes a line only on the next advance", async () => {
    const {engine, views, history, talking, resting, blip} = harness();
    const promise=engine.start({speaker:"judge",text:"A b!"});
    engine.tick(50); expect(views.at(-1)?.revealed).toBe(0);
    engine.tick(15); expect(views.at(-1)?.revealed).toBe(1); expect(blip).toHaveBeenCalledTimes(1);
    engine.advance(); expect(views.at(-1)?.complete).toBe(true); expect(blip).toHaveBeenCalledTimes(1);
    engine.tick(60000); expect(history).toHaveLength(0); expect(engine.isActive).toBe(true);
    expect(resting).toHaveBeenCalledTimes(1); expect(talking).toHaveBeenCalledTimes(1); engine.advance();
    expect(await promise).toBe("advanced"); expect(history[0].text).toBe("A b!");
  });
  it("interrupts the active line by word, preserves it and allows explicit resumption", async () => {
    const {engine,history,views,resting}=harness(); engine.speed=80; engine.autoplay=false;
    const line=engine.start({speaker:"phoenix",text:"The first claim requires further explanation."});
    const trigger=engine.scheduleInterrupt({kind:"word",value:3},true);
    engine.tick(500);
    expect(await line).toBe("interrupted"); expect(await trigger).toBe(true);
    expect(history[0]).toMatchObject({text:"The first claim",interrupted:true}); expect(views.at(-1)?.interrupted).toBe(true);
    expect(resting).toHaveBeenCalled();
    const resumed=engine.resume(); engine.advance();engine.advance();
    expect(await resumed).toBe("advanced"); expect(history.at(-1)?.text).toBe("The first claim requires further explanation.");
  });
  it("drives the mouth and blip together and holds the lips closed through a scripted pause", async () => {
    const player = new SpritePlayer("phoenix"), beats: string[] = [];
    const engine = new DialogueEngine({
      talking: () => player.beginSpeech("desk_talk"), resting: () => player.settleSpeech(),
      blip: () => { player.pulseSpeech(); beats.push(player.frame); }, history: () => {}, view: () => {},
    });
    engine.speed = 25;
    const line = engine.start({ speaker: "phoenix", text: "A, B.", pauses: [{ after: 2, ms: 160 }] });
    const closed = player.frame;
    const step = (ms: number) => { player.tick(ms); engine.tick(ms); };
    step(40);
    expect(playedMouth()).toBe(true);
    step(40); step(100);
    expect(player.frame).toBe(closed);
    expect(beats).toHaveLength(1);
    step(220);
    expect(beats).toHaveLength(2);
    expect(playedMouth()).toBe(true);
    engine.advance();
    expect(player.frame).toBe(closed);
    engine.advance(); await line;
    function playedMouth() { return player.frame === beats.at(-1) && player.frame !== closed; }
  });
  it("honors character, elapsed and sentence interruption points even when skipping", async () => {
    expect(interruptionIndex("One. Two! Three.",{kind:"sentence",value:2})).toBe(10);
    for (const trigger of [{kind:"character",value:7},{kind:"elapsed",value:250},{kind:"sentence",value:1}] as const) {
      const {engine,history}=harness();
      const line=engine.start({speaker:"phoenix",text:"First sentence. Second sentence."});
      const interrupt=engine.scheduleInterrupt(trigger,false);
      engine.advance(); expect(await interrupt).toBe(true); expect(await line).toBe("interrupted");
      expect(history[0].text.length).toBeLessThan("First sentence. Second sentence.".length);
    }
  });
});
describe("typed trial script", () => {
  it("keeps the judge facing the courtroom for the opening questions", () => {
    const events = TrialScriptSchema.parse(spareKey.trial);
    const firstExhibit = events.findIndex(e => "type" in e && e.type === "PRESENT_EVIDENCE");
    expect(firstExhibit).toBeGreaterThan(0);
    expect(events.slice(0, firstExhibit).some(e => "type" in e && e.type === "ANIMATION"
      && e.payload.actor === "judge" && e.payload.pose.startsWith("look_"))).toBe(false);
  });
  it("hears only the Tess–Max texts, in order, and cites them in the verdict", () => {
    const { evidence, prologue, trial } = spareKey;
    const events = TrialScriptSchema.parse([...prologue, ...trial]).flatMap(step => "parallel" in step ? step.parallel : [step]);
    const ids = evidence.map(item => item.id);
    expect(new Set(ids).size).toBe(10);
    expect(new Set(evidence.map(item => item.speaker))).toEqual(new Set(["Tess", "Max"]));
    expect(evidence.every(item => item.kind === "message" && !item.image && item.time)).toBe(true);
    expect(evidence.map(item => item.time)).toEqual(evidence.map(item => item.time).sort());
    expect(events.filter(e => e.type === "PRESENT_EVIDENCE").map(e => e.payload.id)).toEqual(ids);
    expect(events.filter(e => e.type === "ACCEPT_EVIDENCE").map(e => e.payload.id)).toEqual(ids);
    expect(events.some(e => e.type === "REJECT_EVIDENCE")).toBe(false);
    const verdict = events.at(-1);
    expect(verdict?.type).toBe("VERDICT");
    if (verdict?.type === "VERDICT") {
      expect(verdict.payload.code).toBe("NTA");
      const citations = verdict.payload.summary.match(/M\d{2}/g) ?? [];
      expect(citations).toContain("M09");
      expect(citations.every(id => ids.includes(id))).toBe(true);
    }
  });

  it("sets up a separate, fresh court record for each run", () => {
    const first = freshEvidence(spareKey);
    first[0].status = "accepted";
    expect(freshEvidence(spareKey).every(item => item.status === "unreviewed")).toBe(true);
  });

  it("validates the whole script and all evidence references", () => {
    const script = TrialScriptSchema.parse(spareKey.trial);
    const events = script.flatMap(step => "parallel" in step ? step.parallel : [step]);
    expect(events.filter(e => e.type === "INTERRUPT_DIALOGUE").length).toBeGreaterThanOrEqual(2);
    for (const event of events) if (event.type === "PRESENT_EVIDENCE" || event.type === "ACCEPT_EVIDENCE" || event.type === "REJECT_EVIDENCE") {
      expect(spareKey.evidence.some(e=>e.id===event.payload.id)).toBe(true);
    }
    expect(events.at(-1)?.type).toBe("VERDICT");
    expect(CourtEventSchema.safeParse({type:"CAMERA_ZOOM",payload:{factor:0}}).success).toBe(false);
    expect(CourtEventSchema.safeParse({type:"DIALOGUE",payload:{speaker:"other",text:"hello"}}).success).toBe(false);
  });
});
