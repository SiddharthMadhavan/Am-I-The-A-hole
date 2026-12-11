import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
// Long-running Canvas animation is verified with explicit screenshots rather
// than continuous Playwright tracing (which captures thousands of frames).
test.use({ trace: "off" });
const suppliedManifest = JSON.parse(readFileSync("public/assets/characters/animations.json", "utf8")) as Record<string, Record<string, { frames: string[] }>>;
const actors = ["phoenix", "edgeworth", "judge"] as const;
const animations = { phoenix: suppliedManifest["attorney-a"], edgeworth: suppliedManifest["attorney-b"], judge: suppliedManifest.judge };

const screenshots = "test-results/courtroom/";
const app = (page: Page) => page.locator(".court-app");
async function ready(page: Page) {
  await page.goto("/courtroom");
  await expect(page.getByRole("button", { name: "Start trial", exact: true })).toBeEnabled({ timeout: 30000 });
}
async function save(page: Page, name: string) { await page.screenshot({ path: screenshots + name + ".png" }); }

test("the entire original mock trial plays, interrupts, rules on evidence and reaches a verdict", async ({ page }) => {
  test.setTimeout(360000);
  const errors: string[] = [], outside: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.status() + " " + r.url()); });
  page.on("request", r => { if (r.url().includes("/api/") || (/^https?:/.test(r.url()) && !r.url().startsWith("http://127.0.0.1:3100"))) outside.push(r.url()); });
  await ready(page);
  await save(page, "01-title");
  // Normal CI accelerates typing through the same event runner. The optional
  // real-time check verifies the intended 3–5-minute pacing at 24 cps.
  const realtime = process.env.COURTROOM_REALTIME === "1";
  if (!realtime) {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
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
      text: el.querySelector(".court-dialogue-text")?.textContent ?? "",
    }));
    if (current.phase === "error") throw new Error("Script entered error state");
    if (current.phase === "ended") break;
    if (current.event?.includes("DIALOGUE") && current.text.length > 16) {
      const label = "perspective-" + current.perspective;
      if (!seen.has(label)) { seen.add(label); await save(page, "02-" + current.perspective); }
    }
    if (current.event === "OBJECTION" && current.dramatic === "true" && !seen.has("objection-" + current.step)) {
      seen.add("objection-" + current.step); await page.waitForTimeout(390); await save(page, "03-objection-" + current.step);
    }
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
  await page.getByRole("button", { name: "Dialogue history" }).click();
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
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.getByRole("button", { name: "Exit fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.getByRole("button", { name: "Start trial", exact: true }).click();
  await expect(page.getByTestId("dialogue-text")).toBeVisible();
  await page.waitForTimeout(450); await page.getByRole("button", { name: "Pause trial", exact: true }).click();
  await expect(app(page)).toHaveAttribute("data-phase", "paused");
  const pausedText = await page.getByTestId("dialogue-text").textContent();
  await page.waitForTimeout(600); expect(await page.getByTestId("dialogue-text").textContent()).toBe(pausedText);
  await page.locator(".court-paused").getByRole("button", { name: "Resume trial" }).click();
  await expect(app(page)).toHaveAttribute("data-phase", "playing");
  await page.locator(".court-dialogue").click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => app(page).getAttribute("data-step")).not.toBe("2");
  await page.getByRole("button", { name: "Restart trial" }).click();
  await expect.poll(() => app(page).getAttribute("data-step")).toBe("2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await page.locator(".court-stage-box").boundingBox())?.width ?? 0).toBeLessThanOrEqual(390);
  const stage = await page.locator(".court-stage-box").boundingBox();
  expect(stage!.width / stage!.height).toBeCloseTo(16/9, 2);
  expect(stage!.width).toBeLessThanOrEqual(390);
  await save(page, "10-mobile-letterbox");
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
  await page.getByRole("button",{name:"Pause trial",exact:true}).click();
  await expect(app(page)).toHaveAttribute("data-phase","paused");
  const beforePause=await count(); await page.waitForTimeout(500); expect(await count()).toBe(beforePause);
  await page.locator(".court-paused").getByRole("button",{name:"Resume trial"}).click();
  await expect.poll(count).toBeGreaterThan(beforePause);
  await page.getByRole("button",{name:"Autoplay",exact:true}).click(); // disable automatic next line
  await page.getByRole("button",{name:"Skip dialogue"}).click();
  await expect(page.locator(".court-dialogue")).toHaveAttribute("data-complete","true");
  const afterSkip=await count(); await page.waitForTimeout(550); expect(await count()).toBe(afterSkip);
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await page.getByRole("slider",{name:"master volume",exact:true}).fill("0.33");
  await expect(page.getByRole("slider",{name:"master volume",exact:true})).toHaveValue("0.33");
  await page.getByLabel("Mute all audio").check();
  await page.getByRole("button",{name:"Close settings"}).click();
  await expect(page.getByRole("button",{name:"Unmute",exact:true})).toBeVisible();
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
