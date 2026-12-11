import { test, expect, type Page } from "@playwright/test";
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
  test.setTimeout(360000);
  const errors: string[] = [], outside: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.status() + " " + r.url()); });
  page.on("request", r => { if (r.url().includes("/api/") || (/^https?:/.test(r.url()) && !r.url().startsWith("http://127.0.0.1:3100"))) outside.push(r.url()); });
  await page.setViewportSize({width:1280,height:720}); await ready(page);
  await save(page, "01-title");
  // Normal CI accelerates typing through the same event runner. The optional
  // real-time check verifies the intended 3–5-minute pacing at 24 cps.
  const realtime = process.env.COURTROOM_REALTIME === "1";
  if (!realtime) {
    await option(page,"Settings");
    await page.getByRole("slider", { name: "Text speed" }).fill("80");
    await page.getByRole("button", { name: "Close settings" }).click();
  }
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
    if (current.event?.includes("DIALOGUE") && current.text.length > 65) {
      const label = "perspective-" + current.perspective;
      if (!seen.has(label)) { seen.add(label); await save(page, "02-" + current.perspective); }
    }
    if(current.perspective==="phoenix" && current.name==="Phoenix" && current.complete==="true" && current.text.length>65 && !seen.has("phoenix-complete")){seen.add("phoenix-complete");await save(page,"02-phoenix-complete");}
    if(current.name==="Edgeworth" && current.text.includes("My client had invited") && current.complete==="true" && !seen.has("confident-complete")){seen.add("confident-complete");await save(page,"02-edgeworth-complete");}
    if (current.event === "OBJECTION" && current.dramatic === "true" && !seen.has("objection-" + current.step)) {
      seen.add("objection-" + current.step); await page.waitForTimeout(390); await save(page, "03-objection-" + current.step);
    }
    if(current.name==="Edgeworth" && current.text.length>60 && current.text.includes("My client had invited") && !seen.has("confident")){seen.add("confident");await save(page,"02-edgeworth-confident");}
    if(current.name==="Judge" && current.text.length>60 && current.text.includes("claim of an unconditional") && !seen.has("judge-ruling")){seen.add("judge-ruling"); await save(page,"02-judge-ruling");}
    if (current.evidence && current.status && !seen.has(current.evidence + "-" + current.status)) {
      seen.add(current.evidence + "-" + current.status); await save(page, "04-" + current.evidence + "-" + current.status);
    }
    if (current.event === "CAMERA_MOVE" && !seen.has("pan")) { seen.add("pan"); await page.waitForTimeout(370); await save(page, "05-mid-pan"); }
    if (current.event === "VERDICT" && current.dramatic === "true" && !seen.has("gavel")) {
      seen.add("gavel"); await page.waitForTimeout(400);
      const png = await page.locator("canvas").evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL("image/png"));
      writeFileSync(screenshots+"06-gavel.png",Buffer.from(png.split(",")[1],"base64"));
    }
    await page.waitForTimeout(110);
  }
  const seconds = (Date.now() - started) / 1000;
  console.log("Trial playback:", seconds.toFixed(1), "seconds; captured", seen.size, "distinct scene/evidence states");
  if (realtime) { expect(seconds).toBeGreaterThanOrEqual(175); expect(seconds).toBeLessThanOrEqual(310); }
  await expect(page.getByRole("heading", { name: "A communication failure" })).toBeVisible();
  await save(page, "07-verdict");
  await expect(page.getByText("5 exhibits accepted")).toBeVisible();
  await expect(page.getByText("2 claims rejected")).toBeVisible();
  expect([...seen].filter(s => s.startsWith("objection-")).length).toBe(3);
  expect(seen.has("gavel")).toBe(true);
  for (const p of ["judge","phoenix","edgeworth","wide","evidence"]) expect(seen.has("perspective-" + p),p).toBe(true);
  await option(page,"Dialogue history");
  const interrupted = page.locator(".court-history-item").filter({ hasText: "INTERRUPTED" });
  await expect(interrupted).toHaveCount(2);
  await save(page, "08-history");
  await page.getByRole("button", { name: "Close history" }).click();
  await page.getByRole("button", { name: "Review court record" }).click();
  await expect(page.locator(".court-record-item .status-rejected")).toHaveCount(2);
  await expect(page.locator(".court-record-item .status-accepted")).toHaveCount(5);
  await save(page, "09-record");
  expect(errors).toEqual([]); expect(outside).toEqual([]);
});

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
  await expect.poll(() => app(page).getAttribute("data-step")).not.toBe("2");
  await option(page,"Restart trial");
  await expect.poll(() => app(page).getAttribute("data-step")).toBe("2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await page.locator(".court-stage-box").boundingBox())?.width ?? 0).toBeLessThanOrEqual(390);
  const stage = await page.locator(".court-stage-box").boundingBox();
  expect(stage!.width / stage!.height).toBeCloseTo(16/9, 2);
  expect(stage!.width).toBeLessThanOrEqual(390);
  await expect(page.getByTestId("dialogue-text")).toBeVisible(); await page.getByRole("button",{name:"Skip dialogue"}).click(); await save(page, "10-mobile-letterbox");
});

test("asset playground renders all 51 sequences, steps frames and tests effects", async ({ page }) => {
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
      Object.defineProperty(prototype,"start",{value:function(this:AudioBufferSourceNode|OscillatorNode,...args: number[]){state.starts++; Reflect.apply(start,this,args);}});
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
  await option(page,"Autoplay"); await closeOptions(page); // disable automatic next line
  await page.getByRole("button",{name:"Skip dialogue"}).click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete","true");
  const afterSkip=await count(); await page.waitForTimeout(550); expect(await count()).toBe(afterSkip);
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
      return await Promise.all(files.map(async file=>{
        const response=await fetch("/assets/audio/"+file);
        const buffer=await context.decodeAudioData(await response.arrayBuffer());
        return {file,duration:buffer.duration,channels:buffer.numberOfChannels};
      }));
    } finally {await context.close();}
  },audioFiles);
  expect(decoded).toHaveLength(audioFiles.length);
  expect(decoded.every(file=>file.duration>0 && file.channels>0)).toBe(true);
  console.log("Decoded",decoded.length,"supplied sound assets, including music");
});

interface MusicReading { active:number; total:number; elapsed:number; duration:number; rms:number; master:number; music:number; context:string }
async function probeMusic(page:Page){
  await page.addInitScript(()=>{
    const connections=new Map<AudioNode,AudioNode>();
    const loops:Array<{node:AudioBufferSourceNode;started:number;stopped:boolean}>=[];
    const connect=AudioNode.prototype.connect, start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
    Object.defineProperty(AudioNode.prototype,"connect",{value:function(this:AudioNode,...args:unknown[]){
      if(args[0] instanceof AudioNode)connections.set(this,args[0]);return Reflect.apply(connect,this,args);
    }});
    Object.defineProperty(AudioBufferSourceNode.prototype,"start",{value:function(this:AudioBufferSourceNode,...args:number[]){
      const result=Reflect.apply(start,this,args);
      if(this.loop){loops.push({node:this,started:this.context.currentTime,stopped:false});this.addEventListener("ended",()=>{const l=loops.find(e=>e.node===this);if(l)l.stopped=true;});}
      return result;
    }});
    Object.defineProperty(AudioBufferSourceNode.prototype,"stop",{value:function(this:AudioBufferSourceNode,...args:number[]){
      const loop=loops.find(e=>e.node===this);if(loop)loop.stopped=true;return Reflect.apply(stop,this,args);
    }});
    Object.defineProperty(window,"__readTrialMusic",{value:()=>{
      const active=loops.filter(e=>!e.stopped),entry=active.at(-1);
      if(!entry)return {active:0,total:loops.length,elapsed:0,duration:0,rms:0,master:0,music:0,context:"none"};
      const source=entry.node,bus=connections.get(source) as GainNode,master=connections.get(bus) as GainNode;
      const samples=source.buffer?.getChannelData(0);let energy=0,n=0;
      if(samples)for(let i=0;i<samples.length;i+=256){energy+=samples[i]*samples[i];n++;}
      return {active:active.length,total:loops.length,elapsed:source.context.currentTime-entry.started,duration:source.buffer?.duration??0,
        rms:Math.sqrt(energy/Math.max(n,1)),master:master.gain.value,music:bus.gain.value,context:source.context.state};
    }});
  });
  return ()=>page.evaluate(()=> (window as unknown as {__readTrialMusic:()=>MusicReading}).__readTrialMusic());
}

test("the supplied OST decodes, advances beneath dialogue, responds to volume/mute and never stacks",async({page})=>{
  const read=await probeMusic(page);
  let musicLoaded=false;page.on("response",r=>{if(r.url().endsWith("/assets/audio/trial-music.mp3")&&r.ok())musicLoaded=true;});
  await ready(page);expect(await read()).toMatchObject({active:0,total:0});
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  await expect.poll(async()=> (await read()).active,{timeout:10000}).toBe(1);
  await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await expect.poll(async()=> (await read()).elapsed).toBeGreaterThan(.45);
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

test("office prologue starts the single OST loop only on entering court",async({page})=>{
  const read=await probeMusic(page);await ready(page);
  await page.getByRole("button",{name:"Office prologue",exact:true}).click();
  await expect(app(page)).toHaveAttribute("data-perspective","office");await expect(page.getByTestId("dialogue-text")).toBeVisible();
  expect((await read()).total).toBe(0);
  for(let i=0;i<30;i++){
    if(await app(page).getAttribute("data-perspective")!=="office")break;
    const arrow=page.getByRole("button",{name:"Skip dialogue"});
    if(await arrow.isVisible())await arrow.click();else await page.waitForTimeout(200);
    await page.waitForTimeout(100);
  }
  await expect(app(page)).toHaveAttribute("data-perspective","judge",{timeout:10000});await expect.poll(async()=> (await read()).active,{timeout:10000}).toBe(1);
  await expect.poll(async()=> (await read()).elapsed).toBeGreaterThan(.3);expect((await read()).total).toBe(1);
  await option(page,"Return to title");await expect.poll(async()=> (await read()).active).toBe(0);
});

test("the rendered dialogue uses the supplied Ace Attorney font and reserves line breaks before revealing text",async({page})=>{
  await page.setViewportSize({width:1280,height:720});await ready(page);
  await option(page,"Settings");await page.getByLabel("Automatically advance dialogue").uncheck();await page.getByRole("button",{name:"Close settings"}).click();
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  const panel=page.locator(".court-dialogue"),lines=panel.locator(".court-dialogue-line");
  await expect(panel).toBeVisible();await expect.poll(()=>lines.count()).toBeGreaterThan(1);
  const layout=()=>lines.evaluateAll(elements=>elements.map(el=>({start:el.getAttribute("data-start"),end:el.getAttribute("data-end"),y:el.getBoundingClientRect().y})));
  const before=await layout();await page.getByRole("button",{name:"Skip dialogue"}).click();await expect(panel).toHaveAttribute("data-complete","true");expect(await layout()).toEqual(before);
  const session=await page.context().newCDPSession(page);
  await session.send("DOM.enable");await session.send("CSS.enable");
  const root=await session.send("DOM.getDocument");const node=await session.send("DOM.querySelector",{nodeId:root.root.nodeId,selector:".court-dialogue-line"});
  const fonts=await session.send("CSS.getPlatformFontsForNode",{nodeId:node.nodeId});console.log("Rendered dialogue font:",fonts.fonts);
  expect(fonts.fonts.some(font=>font.isCustomFont&&font.glyphCount>0)).toBe(true);await session.detach();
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
