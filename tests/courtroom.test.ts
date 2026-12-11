import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { animations, actors, essentialImages } from "../lib/courtroom/assets";
import { SpritePlayer } from "../lib/courtroom/sprite";
import { FrameClock } from "../lib/courtroom/clock";
import { Camera, cameraPositions, WIDTH, PANORAMA_WIDTH } from "../lib/courtroom/camera";
import { DialogueEngine, interruptionIndex, paginate, parseEmphasis, type DialogueView, type HistoryEntry } from "../lib/courtroom/dialogue";
import { CourtEventSchema, TrialScriptSchema } from "../lib/courtroom/events";
import { fictionalEvidence, mockTrial } from "../lib/courtroom/mock-trial";

describe("courtroom asset contract", () => {
  it("has valid files and positive per-frame durations for all 51 clips", () => {
    expect(actors.flatMap(actor => Object.keys(animations[actor]))).toHaveLength(51);
    for (const actor of actors) for (const clip of Object.values(animations[actor])) {
      expect(clip.frames.length).toBe(clip.durationMs.length);
      expect(clip.durationMs.every(ms => ms > 0)).toBe(true);
    }
    for (const image of essentialImages) expect(existsSync("public" + image), image).toBe(true);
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
  it("types progressively, skips without audio, and completes a line only on the next advance", async () => {
    const {engine, views, history, talking, resting, blip} = harness();
    engine.autoplay=false; const promise=engine.start({speaker:"judge",text:"A b!"});
    engine.tick(45); expect(views.at(-1)?.revealed).toBe(1); expect(blip).toHaveBeenCalledTimes(1);
    engine.advance(); expect(views.at(-1)?.complete).toBe(true); expect(blip).toHaveBeenCalledTimes(1);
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
  it("validates the whole script and all evidence references", () => {
    const script = TrialScriptSchema.parse(mockTrial);
    const events = script.flatMap(step => "parallel" in step ? step.parallel : [step]);
    expect(events.filter(e => e.type === "INTERRUPT_DIALOGUE").length).toBeGreaterThanOrEqual(2);
    for (const event of events) if (event.type === "PRESENT_EVIDENCE" || event.type === "ACCEPT_EVIDENCE" || event.type === "REJECT_EVIDENCE") {
      expect(fictionalEvidence.some(e=>e.id===event.payload.id)).toBe(true);
    }
    expect(events.at(-1)?.type).toBe("VERDICT");
    expect(CourtEventSchema.safeParse({type:"CAMERA_ZOOM",payload:{factor:0}}).success).toBe(false);
    expect(CourtEventSchema.safeParse({type:"DIALOGUE",payload:{speaker:"other",text:"hello"}}).success).toBe(false);
  });
});
