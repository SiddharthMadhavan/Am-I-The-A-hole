import { test, expect, type Page } from "@playwright/test";
import { expectGameFont } from "./game-font";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
// Long-running Canvas animation is verified with explicit screenshots rather
// than continuous Playwright tracing (which captures thousands of frames).
test.use({ trace: "off" });
const suppliedManifest = JSON.parse(readFileSync("public/assets/pc/characters/animations.json", "utf8")) as Record<string, Record<string, { frames: string[] }>>;
const actors = ["phoenix", "edgeworth", "judge"] as const;
const animations = { phoenix: suppliedManifest["attorney-a"], edgeworth: suppliedManifest["attorney-b"], judge: suppliedManifest.judge };

const screenshots = "test-results/courtroom/";
const app = (page: Page) => page.locator(".court-app");
async function ready(page: Page) {
  await page.goto("/courtroom");
  await expect(page.getByRole("button", { name: "Start trial", exact: true })).toBeEnabled({ timeout: 30000 });
}
async function openOptions(page: Page) {
  const toggle=page.getByRole("button",{name:"Options",exact:true});
  if(await toggle.getAttribute("aria-expanded")!=="true") await toggle.click();
}
async function option(page: Page, name: string) {
  await openOptions(page);
  await page.getByRole("navigation",{name:"Courtroom options"}).getByRole("button",{name,exact:true}).click();
}
async function closeOptions(page: Page) {
  const toggle=page.getByRole("button",{name:"Options",exact:true});
  if(await toggle.getAttribute("aria-expanded")==="true") await toggle.click();
}
async function save(page: Page, name: string) { await page.screenshot({ path: screenshots + name + ".png" }); }

test("the entire original mock trial plays, interrupts, rules on evidence and reaches a verdict", async ({ page }) => {
  test.setTimeout(720000);
  const readMusic = await probeMusic(page);
  const errors: string[] = [], outside: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.status() + " " + r.url()); });
  page.on("request", r => { if (r.url().includes("/api/") || (/^https?:/.test(r.url()) && !r.url().startsWith("http://127.0.0.1:3100"))) outside.push(r.url()); });
  await page.setViewportSize({width:1280,height:720}); await ready(page);
  await save(page, "01-title");
  // Normal CI accelerates typing through the same event runner. The optional
  // real-time check measures the expanded case at the default speed.
  const realtime = process.env.COURTROOM_REALTIME === "1";
  await option(page,"Settings");
  await page.getByLabel("Automatically advance dialogue").check();
  if (!realtime) {
    await page.getByRole("slider", { name: "Text speed" }).fill("80");
  }
  await page.getByRole("button", { name: "Close settings" }).click();
  const started = Date.now();
  await page.getByRole("button", { name: "Start trial", exact: true }).click();
  const seen = new Set<string>();
  for (;;) {
    const current = await app(page).evaluate(el => ({
      phase: el.getAttribute("data-phase"), perspective: el.getAttribute("data-perspective"), event: el.getAttribute("data-event"),
      step: el.getAttribute("data-step"), dramatic: el.getAttribute("data-dramatic"),
      evidence: el.querySelector(".court-evidence")?.getAttribute("data-evidence-id"),
      status: el.querySelector(".court-evidence")?.getAttribute("data-status"),
      complete: el.querySelector(".court-dialogue")?.getAttribute("data-complete"), text: el.querySelector(".court-dialogue-text")?.textContent ?? "", name:el.querySelector(".court-nameplate")?.textContent ?? "",
    }));
    if (current.phase === "error") throw new Error("Script entered error state");
    if (current.phase === "ended") break;
    if (current.event?.includes("DIALOGUE") && current.name) {
      expect(current.perspective).toBe(current.name.toLowerCase());
    }
    if (current.event?.includes("DIALOGUE") && current.complete === "true" && current.text.length > 35) {
      const label = "perspective-" + current.perspective;
      if (!seen.has(label)) { seen.add(label); await save(page, "02-" + current.perspective); }
    }
    if(current.perspective==="phoenix" && current.name==="Phoenix" && current.complete==="true" && current.text.length>35 && !seen.has("phoenix-complete")){seen.add("phoenix-complete");await save(page,"02-phoenix-complete");}
    if(current.name==="Edgeworth" && current.text.includes("Max asked to host") && current.complete==="true" && !seen.has("confident-complete")){seen.add("confident-complete");await save(page,"02-edgeworth-complete");}
    if (current.event === "OBJECTION" && current.dramatic === "true" && !seen.has("objection-" + current.step)) {
      seen.add("objection-" + current.step); await page.waitForTimeout(390); await save(page, "03-objection-" + current.step);
    }
    if(current.name==="Edgeworth" && current.text.length>60 && current.text.includes("Max asked to host") && !seen.has("confident")){seen.add("confident");await save(page,"02-edgeworth-confident");}
    if(current.name==="Judge" && current.complete==="true" && current.text.includes("draw the line") && !seen.has("judge-ruling")){seen.add("judge-ruling"); await save(page,"02-judge-ruling");}
    if (current.evidence && current.status && !seen.has(current.evidence + "-" + current.status)) {
      seen.add(current.evidence + "-" + current.status); await save(page, "04-" + current.evidence + "-" + current.status);
    }
    if (current.event === "CAMERA_MOVE" && !seen.has("pan")) { seen.add("pan"); await page.waitForTimeout(120); await save(page, "05-mid-pan"); }
    if (current.event === "VERDICT" && current.dramatic === "true" && !seen.has("gavel")) {
      seen.add("gavel"); await page.waitForTimeout(400);
      const png = await page.locator("canvas").evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL("image/png"));
      writeFileSync(screenshots+"06-gavel.png",Buffer.from(png.split(",")[1],"base64"));
    }
    await page.waitForTimeout(110);
  }
  const seconds = (Date.now() - started) / 1000;
  console.log("Trial playback:", seconds.toFixed(1), "seconds; captured", seen.size, "distinct scene/evidence states");
  if (realtime) { expect(seconds).toBeGreaterThan(140); expect(seconds).toBeLessThan(260); }
  const score = await readMusic();
  expect(score.tracks).toEqual(["trial-music", "logic-and-trick", "cross-examine", "suspense", "cornered", "telling-the-truth"]);
  expect(score.fades).toHaveLength(5);
  for (const fade of score.fades) expect(fade).toBeCloseTo(.85, 1);
  expect(score.musicalLoops).toBe(true);
  await expect(page.getByRole("heading", { name: "NTA (Not the asshole)" })).toBeVisible();
  await save(page, "07-verdict");
  await expect(page.getByText("10 messages accepted")).toBeVisible();
  expect([...seen].filter(s => s.startsWith("objection-")).length).toBe(2);
  expect(seen.has("gavel")).toBe(true);
  for (const p of actors) expect(seen.has("perspective-" + p),p).toBe(true);
  await option(page,"Dialogue history");
  const interrupted = page.locator(".court-history-item").filter({ hasText: "INTERRUPTED" });
  await expect(interrupted).toHaveCount(2);
  await save(page, "08-history");
  await page.getByRole("button", { name: "Close history" }).click();
  await page.getByRole("button", { name: "Review court record" }).click();
  await expect(page.locator(".court-record-item .status-rejected")).toHaveCount(0);
  await expect(page.locator(".court-record-item .status-accepted")).toHaveCount(10);
  await save(page, "09-record");
  expect(errors).toEqual([]); expect(outside).toEqual([]);
});

test("The Spare Key plays from the office to a message-only verdict and resets independently", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await ready(page);
  await page.goto("/courtroom/the-spare-key");
  await expect(page).toHaveURL(/\/courtroom\/the-spare-key$/);
  await expect(page.getByRole("heading", { name: "The Spare Key" })).toBeVisible();
  await page.getByRole("button", { name: "Office prologue" }).click();
  const episode = page.getByRole("button", {name:"Continue to trial"});
  await expect(episode).toHaveText("Episode 1The Spare Key");
  await page.waitForTimeout(450); await save(page, "episode-spare-key");
  await episode.click();
  await expect(app(page)).toHaveAttribute("data-perspective", "office");
  await expect(page.getByTestId("dialogue-text")).toContainText("My client");
  const seen = new Set<string>();
  let capturedAdmission = false;
  while (true) {
    const scene = await app(page).evaluate(node => ({
      phase: node.getAttribute("data-phase"),
      message: node.querySelector(".court-evidence")?.getAttribute("data-evidence-id"),
      speaker: node.querySelector(".court-nameplate")?.textContent,
      complete: node.querySelector(".court-dialogue")?.getAttribute("data-complete") === "true",
    }));
    expect(scene.phase).not.toBe("error");
    if (scene.phase === "ended") break;
    if (scene.message) seen.add(scene.message);
    if (!capturedAdmission && scene.message === "M09" && scene.speaker === "Phoenix" && scene.complete) {
      await expect(page.getByRole("complementary", { name: "Presented evidence" })).toContainText("I figured once we were inside");
      await save(page, "spare-key-admission");
      capturedAdmission = true;
    }
    await page.keyboard.press("Space");
    await page.waitForTimeout(100);
  }
  expect(capturedAdmission).toBe(true);
  expect([...seen]).toEqual(["M01","M02","M03","M04","M05","M06","M07","M08","M09","M10"]);
  await expect(page.getByRole("heading", { name: "NTA (Not the asshole)" })).toBeVisible();
  await expect(page.getByText("10 messages accepted")).toBeVisible();
  await save(page, "spare-key-verdict");
  await page.getByRole("button", { name: "Review court record" }).click();
  const items = page.locator(".court-record-item");
  await expect(items).toHaveCount(10);
  await expect(items.locator(".status-accepted")).toHaveCount(10);
  await expect(items.locator("b")).toHaveText(Array(10).fill(/^M\d\d · (Tess|Max)$/));
  await page.getByRole("button", { name: "Close court record" }).click();
  await page.getByRole("button", { name: "Restart trial" }).click();
  await expect(page.getByTestId("dialogue-text")).toContainText("Court is now in session", {timeout:10000});
  await option(page, "Court record");
  await expect(items.locator(".status-unreviewed")).toHaveCount(10);
  await page.getByRole("button", { name: "Close court record" }).click();
  await option(page, "Return to title");
  await page.getByRole("link", { name: "Use your conversation" }).click();
  await expect(page.getByRole("main", { name: "Wright’s office" })).toBeVisible();
});

for (const scenario of [
  { path: "/courtroom/the-spare-key", thread: "Tess & Max", count: 10, first: "Can you water the basil on Saturday?", last: "Please bring my key back tomorrow." },
]) {
  test("Original conversation pauses and restores the trial for " + scenario.thread, async ({ page }) => {
    const readAudio = await probeMusic(page);
    await page.goto(scenario.path);
    await page.getByRole("button", { name: "Start trial", exact: true }).click();
    const line = page.getByTestId("dialogue-text");
    await expect(line).toHaveText(/\w/);
    await expect.poll(async () => (await readAudio()).context).toBe("running");
    await option(page, "Original conversation");
    const dialog = page.getByRole("dialog", { name: "Original conversation" });
    const messages = dialog.getByRole("listitem");
    await expect(dialog.getByText(scenario.thread)).toBeVisible();
    await expect(messages).toHaveCount(scenario.count);
    await expect(messages.first()).toContainText(scenario.first);
    await expect(messages.last()).toContainText(scenario.last);
    await expect(app(page)).toHaveAttribute("data-phase", "paused");
    await expect.poll(async () => (await readAudio()).context).toBe("suspended");
    const step = await app(page).getAttribute("data-step");
    const pausedLine = await line.textContent();
    const audioTime = (await readAudio()).elapsed;
    await page.keyboard.press("Space");
    await messages.last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    expect((await readAudio()).elapsed).toBe(audioTime);
    expect(await line.textContent()).toBe(pausedLine);
    if (scenario.count === 10) {
      await page.setViewportSize({ width: 390, height: 844 });
      await save(page, "spare-key-original-conversation-mobile");
    }
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(app(page)).toHaveAttribute("data-phase", "playing");
    expect(await app(page).getAttribute("data-step")).toBe(step);
    await expect.poll(async () => (await readAudio()).context).toBe("running");
    await expect.poll(() => line.textContent()).not.toBe(pausedLine);
    await option(page, "Pause trial");
    await option(page, "Original conversation");
    await dialog.getByRole("button", { name: "Close original conversation" }).click();
    await expect(app(page)).toHaveAttribute("data-phase", "paused");
  });
}

test("pause, resume, keyboard skip, restart, fullscreen and proportional scaling", async ({ page }) => {
  await ready(page);
  await option(page,"Fullscreen");
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await option(page,"Exit fullscreen"); await closeOptions(page);
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.getByRole("button", { name: "Start trial", exact: true }).click();
  await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await page.waitForTimeout(450); await option(page,"Pause trial");
  await expect(app(page)).toHaveAttribute("data-phase", "paused");
  const pausedText = await page.getByTestId("dialogue-text").textContent();
  await page.waitForTimeout(600); expect(await page.getByTestId("dialogue-text").textContent()).toBe(pausedText);
  await page.locator(".court-paused").getByRole("button", { name: "Resume trial" }).click();
  await expect(app(page)).toHaveAttribute("data-phase", "playing");
  await page.locator(".court-dialogue").click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => app(page).getAttribute("data-step")).not.toBe("3");
  await option(page,"Restart trial");
  await expect.poll(() => app(page).getAttribute("data-step")).toBe("3");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await page.locator(".court-stage-box").boundingBox())?.width ?? 0).toBeLessThanOrEqual(390);
  const stage = await page.locator(".court-stage-box").boundingBox();
  expect(stage!.width / stage!.height).toBeCloseTo(16/9, 2);
  expect(stage!.width).toBeLessThanOrEqual(390);
  await expect(page.getByTestId("dialogue-text")).toBeVisible(); await page.getByRole("button",{name:"Skip dialogue"}).click(); await save(page, "10-mobile-letterbox");
});

test("asset playground renders all registered sequences, steps frames and tests effects", async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/debug/assets");
  await expect(page.getByRole("button", { name: "Play selected animation" })).toBeEnabled({ timeout: 30000 });
  await save(page, "11-asset-lab");
  for (const actor of actors) {
    await page.getByLabel("Character", { exact: true }).selectOption(actor);
    await save(page, "bench-" + actor);
    await page.getByLabel("Transparency checkerboard").check();
    await page.getByLabel("Foreground bench").selectOption("none");
    for (const [clip, sequence] of Object.entries(animations[actor])) {
      await page.getByLabel("Animation", { exact: true }).selectOption(clip);
      await expect(page.locator(".lab-stage-tag")).toContainText(clip.toUpperCase());
      await page.getByRole("button", { name: "Next frame" }).click();
      await expect(page.getByTestId("frame-indicator")).toContainText("/ " + sequence.frames.length);
      await page.locator("canvas").screenshot({ path: screenshots + "clips/" + actor + "-" + clip + ".png" });
    }
    await page.getByLabel("Transparency checkerboard").uncheck();
  }
  await page.getByRole("button", { name: "Reset all" }).click();
  await page.getByLabel("Animation", { exact: true }).selectOption("desk_slam");
  await page.getByRole("button", { name: "Play selected animation" }).click();
  await page.waitForTimeout(220); await save(page, "12-desk-slam");
  await page.getByRole("button", { name: "Screen shake" }).click();
  await page.getByRole("button", { name: "Screen flash" }).click();
  await page.getByRole("button", { name: "Test objection sequence" }).click();
  await page.waitForTimeout(440); await save(page, "13-lab-objection");
  await expect(page.getByTestId("dialogue-text")).toBeVisible({ timeout: 5000 });
  await page.getByLabel("Test dialogue").fill("A long piece of evidence. ".repeat(48));
  await page.getByRole("button", { name: "Play dialogue", exact: true }).click();
  await expect(page.locator(".court-dialogue-meta")).toContainText("PAGE 1 /");
  await page.getByRole("button", { name: "Advance", exact: true }).click();
  await page.getByRole("button", { name: "Advance", exact: true }).click();
  await expect(page.locator(".court-dialogue-meta")).toContainText("PAGE 2 /");
  await page.getByRole("button", { name: "Advance", exact: true }).click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete","true");
  expect(await page.getByTestId("dialogue-text").evaluate(el=>el.getBoundingClientRect().bottom <= el.parentElement!.querySelector(".court-dialogue-meta")!.getBoundingClientRect().top + 2)).toBe(true);
  await save(page, "14-pagination");
  await page.getByLabel("Sound asset").selectOption("desk-slam");
  await page.getByRole("button", { name: "Play sound" }).click();
  expect(errors).toEqual([]);
});

test("office environment, positioning and fade transitions", async ({ page }) => {
  await page.goto("/debug/office");
  await expect(page.getByRole("button", { name: "Fade to courtroom" })).toBeEnabled({ timeout: 30000 });
  await save(page, "15-office");
  await page.getByLabel("Preview character placement").check();
  await page.getByRole("slider", { name: "Office X" }).fill("500");
  await save(page, "16-office-placement");
  await page.getByRole("button", { name: "Fade to courtroom" }).click();
  await expect(page.locator(".lab-stage-tag")).toContainText("COURTROOM / TRANSITION COMPLETE");
  await page.waitForTimeout(650); await save(page, "17-office-to-court");
  await page.getByRole("button", { name: "Return to office" }).click();
  await expect(page.locator(".lab-stage-tag")).toContainText("LAW OFFICE");
  await page.waitForTimeout(650);
  await page.getByRole("button", { name: "Play office prologue" }).click();
  await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await save(page, "18-office-dialogue");
});

test("Web Audio dialogue blips start after interaction and stop on pause or skip", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { starts: 0, stops: 0 };
    Object.defineProperty(window,"__courtAudioProbe",{value:state});
    for (const prototype of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const start = prototype.start, stop = prototype.stop;
      Object.defineProperty(prototype,"start",{value:function(this:AudioBufferSourceNode|OscillatorNode,...args: number[]){
        if(this instanceof OscillatorNode || (args[2]>0 && args[2]<=.045))state.starts++;
        Reflect.apply(start,this,args);
      }});
      Object.defineProperty(prototype,"stop",{value:function(this:AudioBufferSourceNode|OscillatorNode,...args: number[]){state.stops++; Reflect.apply(stop,this,args);}});
    }
  });
  const count = () => page.evaluate(() => (window as unknown as {__courtAudioProbe:{starts:number;stops:number}}).__courtAudioProbe.starts);
  await ready(page); expect(await count()).toBe(0);
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  await expect.poll(count,{timeout:8000}).toBeGreaterThan(2);
  await option(page,"Pause trial");
  await expect(app(page)).toHaveAttribute("data-phase","paused");
  const beforePause=await count(); await page.waitForTimeout(500); expect(await count()).toBe(beforePause);
  await page.locator(".court-paused").getByRole("button",{name:"Resume trial"}).click();
  await expect.poll(count).toBeGreaterThan(beforePause);
  await page.getByRole("button",{name:"Skip dialogue"}).click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete","true");
  const afterSkip=await count();
  const completed = await page.getByTestId("dialogue-text").textContent();
  await page.waitForTimeout(2200);
  expect(await count()).toBe(afterSkip);
  expect(await page.getByTestId("dialogue-text").textContent()).toBe(completed);
  await option(page,"Settings");
  await page.getByRole("slider",{name:"master volume",exact:true}).fill("0.33");
  await expect(page.getByRole("slider",{name:"master volume",exact:true})).toHaveValue("0.33");
  await page.getByLabel("Mute all audio").check();
  await page.getByRole("button",{name:"Close settings"}).click();
  await openOptions(page); await expect(page.getByRole("button",{name:"Unmute",exact:true})).toBeVisible(); await closeOptions(page);
  const audioFiles = readdirSync("public/assets/audio");
  const decoded = await page.evaluate(async files=>{
    const context = new AudioContext();
    try {
      const results=[];
      for(const file of files) {
        const response=await fetch("/assets/audio/"+file);
        const buffer=await context.decodeAudioData(await response.arrayBuffer());
        results.push({file,duration:buffer.duration,channels:buffer.numberOfChannels});
      }
      return results;
    } finally {await context.close();}
  },audioFiles);
  expect(decoded).toHaveLength(audioFiles.length);
  expect(decoded.every(file=>file.duration>0 && file.channels>0)).toBe(true);
  console.log("Decoded",decoded.length,"supplied sound assets, including music");
});

interface MusicReading { active:number; peakLoops:number; total:number; elapsed:number; duration:number; rms:number; master:number; music:number; context:string; tracks:string[]; fades:number[]; musicalLoops:boolean; signalRms:number }
async function probeMusic(page:Page){
  await page.addInitScript(()=>{
    const connections=new Map<AudioNode,AudioNode>();
    const bytes = new WeakMap<ArrayBuffer,string>(), names = new WeakMap<AudioBuffer,string>();
    const arrayBuffer = Response.prototype.arrayBuffer, decode = AudioContext.prototype.decodeAudioData;
    Response.prototype.arrayBuffer = async function() {
      const result = await arrayBuffer.call(this);
      bytes.set(result, this.url.split("/").at(-1)?.replace(/\.mp3$/, "") ?? "");
      return result;
    };
    AudioContext.prototype.decodeAudioData = async function(data, success, failure) {
      const result = await decode.call(this, data, success, failure);
      names.set(result, bytes.get(data) ?? "");
      return result;
    };
    const loops:Array<{node:AudioBufferSourceNode;started:number;stopped:boolean;stopAt?:number}>=[];
    // The audio clock can retire a source before its main-thread ended listener runs.
    const activeLoops = () => loops.filter(loop => !loop.stopped && loop.node.context.currentTime < (loop.stopAt ?? Infinity));
    const fades:number[]=[];
    let peakLoops=0;
    let meter:AnalyserNode | undefined;
    const connect=AudioNode.prototype.connect, start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
    Object.defineProperty(AudioNode.prototype,"connect",{value:function(this:AudioNode,...args:unknown[]){
      if(args[0] instanceof AudioNode)connections.set(this,args[0]);return Reflect.apply(connect,this,args);
    }});
    Object.defineProperty(AudioBufferSourceNode.prototype,"start",{value:function(this:AudioBufferSourceNode,...args:number[]){
      const result=Reflect.apply(start,this,args);
      if(this.loop){
        loops.push({node:this,started:this.context.currentTime,stopped:false});
        peakLoops=Math.max(peakLoops,activeLoops().length);
        this.addEventListener("ended",()=>{const l=loops.find(e=>e.node===this);if(l)l.stopped=true;},{capture:true});
        if (!meter) {
          meter=this.context.createAnalyser();
          const envelope=connections.get(this), bus=envelope && connections.get(envelope);
          const master=bus && connections.get(bus);
          if(master) Reflect.apply(connect,master,[meter]);
        }
      }
      return result;
    }});
    Object.defineProperty(AudioBufferSourceNode.prototype,"stop",{value:function(this:AudioBufferSourceNode,...args:number[]){
      const loop=loops.find(e=>e.node===this);
      const result = Reflect.apply(stop,this,args);
      if(loop) {
        loop.stopAt = args[0] ?? this.context.currentTime;
        if(loop.stopAt > this.context.currentTime) fades.push(loop.stopAt-this.context.currentTime);
      }
      return result;
    }});
    Object.defineProperty(window,"__readTrialMusic",{value:()=>{
      const active=activeLoops(),entry=active.at(-1);
      const tracks=loops.map(l=>l.node.buffer ? names.get(l.node.buffer) : "");
      const musicalLoops=loops.every(({node})=>node.loopStart>0 && node.loopEnd>node.loopStart+10 && node.loopEnd<(node.buffer?.duration??0)-2);
      const pcm=new Float32Array(meter?.fftSize??0);meter?.getFloatTimeDomainData(pcm);
      const signalRms=Math.sqrt(pcm.reduce((sum,value)=>sum+value*value,0)/Math.max(1,pcm.length));
      if(!entry)return {active:0,total:loops.length,elapsed:0,duration:0,rms:0,master:0,music:0,context:"none",tracks};
      const source=entry.node, envelope=connections.get(source) as GainNode, bus=connections.get(envelope) as GainNode,master=connections.get(bus) as GainNode;
      const samples=source.buffer?.getChannelData(0);let energy=0,n=0;
      if(samples)for(let i=0;i<samples.length;i+=256){energy+=samples[i]*samples[i];n++;}
      return {active:active.length,peakLoops,total:loops.length,tracks,fades,musicalLoops,signalRms,elapsed:source.context.currentTime-entry.started,duration:source.buffer?.duration??0,
        rms:Math.sqrt(energy/Math.max(n,1)),master:master.gain.value,music:bus.gain.value,context:source.context.state};
    }});
  });
  return ()=>page.evaluate(()=> (window as unknown as {__readTrialMusic:()=>MusicReading}).__readTrialMusic());
}

test("intake office plays its overture through OCR, yields to court, and resumes on return", async ({page}) => {
  const read = await probeMusic(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await read()).toMatchObject({ total: 0 });
  const options = page.getByRole("button", { name: "Options", exact: true });
  await options.click();
  await expect.poll(async () => (await read()).signalRms).toBeGreaterThan(.001);
  expect(await read()).toMatchObject({ active: 1, tracks: ["beginning-overture"], musicalLoops: true });
  await page.getByRole("button", { name: "Try a sample conversation" }).click();
  await page.getByRole("button", { name: "Extract conversation", exact: true }).click();
  await page.getByRole("button", { name: "Read locally" }).click();
  await expect(page.getByLabel("Choose message")).toBeVisible({ timeout: 90_000 });
  await expect.poll(async () => (await read()).elapsed).toBeGreaterThan(.5);
  expect((await read()).total).toBe(1);
  await options.click();
  await page.getByRole("button", { name: "Mute", exact: true }).click();
  await expect.poll(async () => (await read()).signalRms).toBeLessThan(.0001);
  await page.getByRole("button", { name: "Play The Spare Key" }).click();
  await expect(page.getByRole("button", { name: "Start trial", exact: true })).toBeEnabled();
  expect((await read()).active).toBe(0);
  await page.getByRole("button", { name: "Start trial", exact: true }).click();
  await page.getByRole("button", { name: "Continue to trial" }).click();
  await expect.poll(async () => (await read()).tracks).toEqual(["beginning-overture", "trial-music"]);
  expect((await read()).master).toBeLessThan(.02);
  await option(page, "Pause trial");
  await option(page, "Return to office");
  await expect(page.getByLabel("Choose message")).toBeVisible();
  await expect.poll(async () => (await read()).tracks).toEqual(["beginning-overture", "trial-music", "beginning-overture"]);
  await options.click();
  await page.getByRole("button", { name: "Unmute", exact: true }).click();
  await expect.poll(async () => (await read()).signalRms).toBeGreaterThan(.001);
  expect(await read()).toMatchObject({ active: 1, peakLoops: 1, context: "running" });
});

test("the supplied OST decodes, advances beneath dialogue, responds to volume/mute and never stacks",async({page})=>{
  const read=await probeMusic(page);
  let musicLoaded=false;page.on("response",r=>{if(r.url().endsWith("/assets/audio/trial-music.mp3")&&r.ok())musicLoaded=true;});
  await ready(page);expect(await read()).toMatchObject({active:0,total:0});
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  await expect.poll(async()=> (await read()).active,{timeout:10000}).toBe(1);
  await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await expect.poll(async()=> (await read()).elapsed).toBeGreaterThan(.45);
  await expect.poll(async()=> (await read()).signalRms).toBeGreaterThan(.001);
  const first=await read();expect(musicLoaded).toBe(true);expect(first.duration).toBeGreaterThan(10);expect(first.rms).toBeGreaterThan(.001);expect(first.context).toBe("running");expect(first.music).toBeCloseTo(.32,1);expect(first.master).toBeCloseTo(.75,1);
  await option(page,"Mute");await expect.poll(async()=> (await read()).master).toBeLessThan(.02);
  expect((await read()).active).toBe(1);await page.waitForTimeout(250);expect((await read()).elapsed).toBeGreaterThan(first.elapsed);
  await option(page,"Unmute");await expect.poll(async()=> (await read()).master).toBeGreaterThan(.65);await closeOptions(page);
  await option(page,"Settings");await page.getByRole("slider",{name:"music volume",exact:true}).fill("0.18");await page.getByRole("button",{name:"Close settings"}).click();
  await expect.poll(async()=> (await read()).music).toBeCloseTo(.18,1);
  expect((await read()).total).toBe(1);
  await option(page,"Restart trial");await expect.poll(async()=> (await read()).total).toBe(2);expect((await read()).active).toBe(1);
  await expect.poll(async()=> (await read()).elapsed).toBeGreaterThan(.25);
  await option(page,"Return to title");await expect.poll(async()=> (await read()).active).toBe(0);
  console.log("OST decoded and playing:",JSON.stringify(first));
});

test("office overture crossfades into the trial OST on entering court",async({page})=>{
  const read=await probeMusic(page);await ready(page);
  await page.getByRole("button",{name:"Office prologue",exact:true}).click();
  await expect(app(page)).toHaveAttribute("data-perspective","office");await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await expect.poll(async()=> (await read()).tracks).toEqual(["beginning-overture"]);
  for(let i=0;i<30;i++){
    if(await app(page).getAttribute("data-perspective")!=="office")break;
    const arrow=page.getByRole("button",{name:"Skip dialogue"});
    if(await arrow.isVisible())await arrow.click();else await page.waitForTimeout(200);
    await page.waitForTimeout(100);
  }
  await expect(app(page)).toHaveAttribute("data-perspective","judge",{timeout:10000});await expect.poll(async()=> (await read()).active,{timeout:10000}).toBe(1);
  await expect.poll(async()=> (await read()).tracks).toEqual(["beginning-overture","trial-music"]);
  await expect.poll(async()=> (await read()).elapsed).toBeGreaterThan(1);
  expect((await read()).active).toBe(1);
  await option(page,"Return to title");await expect.poll(async()=> (await read()).active).toBe(0);
});

test("switching music during a crossfade retires the old loop before admitting the next", async ({page}) => {
  const read = await probeMusic(page);
  await page.goto("/debug/assets");
  await expect(page.getByRole("button",{name:"Play selected animation"})).toBeEnabled({timeout:30000});
  const selector = page.getByLabel("Sound asset"), play = page.getByRole("button",{name:"Play sound",exact:true});
  for (const [cue, name] of [["court","trial-music"], ["logic","logic-and-trick"], ["suspense","suspense"]]) {
    await selector.selectOption(cue); await play.click();
    await expect.poll(async ()=>(await read()).tracks.at(-1), { timeout: 22000 }).toBe(name);
  }
  await expect.poll(async ()=>(await read()).active).toBe(1);
  expect((await read()).peakLoops).toBe(2);
  expect((await read()).fades).toHaveLength(2);
});

test("the rendered dialogue uses the supplied Shippori Mincho font and reserves line breaks before revealing text",async({page})=>{
  await page.setViewportSize({width:1280,height:720});await ready(page);
  await option(page,"Settings");
  await expect(page.getByLabel("Automatically advance dialogue")).not.toBeChecked();
  await expect(page.getByRole("slider",{name:"Text speed"})).toHaveValue("16");
  await page.getByRole("button",{name:"Close settings"}).click();
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  const panel=page.locator(".court-dialogue"),lines=panel.locator(".court-dialogue-line");
  await expect(panel).toBeVisible();await expect.poll(()=>lines.count()).toBeGreaterThan(1);
  const layout=()=>lines.evaluateAll(elements=>elements.map(el=>({start:el.getAttribute("data-start"),end:el.getAttribute("data-end"),y:el.getBoundingClientRect().y})));
  const before=await layout();await page.getByRole("button",{name:"Skip dialogue"}).click();await expect(panel).toHaveAttribute("data-complete","true");expect(await layout()).toEqual(before);
  await expectGameFont(page, ".court-dialogue-line", ".court-options-toggle");
  expect(await page.locator(".court-app .court-dialogue").evaluate(el=>el.getBoundingClientRect().height)).toBeCloseTo(214,0);
  await save(page,"19-dialogue-font");
  await page.goto("/debug/assets");await expect(page.getByRole("button",{name:"Play selected animation"})).toBeEnabled({timeout:30000});
  const sample=page.getByLabel("Test dialogue");
  for(const [message,count] of [["The record is clear.",1],["The message establishes what happened, but it does not establish motive.",2]] as const){
    await sample.fill(message);await page.getByRole("button",{name:"Play dialogue",exact:true}).click();
    const reserved=await layout();expect(reserved).toHaveLength(count);
    await page.getByRole("button",{name:"Advance",exact:true}).click();
    await expect(panel).toHaveAttribute("data-complete","true");expect(await layout()).toEqual(reserved);
    await save(page,"20-dialogue-"+count+"-lines");
  }
});
