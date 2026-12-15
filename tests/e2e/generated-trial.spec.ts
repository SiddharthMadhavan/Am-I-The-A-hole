import { test, expect } from "@playwright/test";
import { BriefSchema } from "../../lib/courtroom/brief";
import { editMessage, option } from "./office-helpers";
import { expectGameFont } from "./game-font";
test.use({ trace: "off" });

test("local OCR through three server agents, episode, cited verdict and free replay", async ({page})=>{
  const bodies: unknown[] = [];
  const outside: string[] = [];
  page.on("request", req=>{
    if(req.url().endsWith("/api/trial")) bodies.push(req.postDataJSON());
    if(req.url().endsWith("/api/extract") || (req.url().startsWith("http") && !req.url().startsWith("http://127.0.0.1:3100"))) outside.push(req.url());
  });
  await page.goto("/");
  await option(page,"Try a sample conversation");
  const startTrial = page.getByRole("button",{name:"Start Trial",exact:true});
  await expect(startTrial).toHaveCount(0);
  await page.getByRole("button",{name:"Extract conversation",exact:true}).click();
  await page.getByLabel("Speaker A",{exact:true}).fill("Jo");
  await page.getByLabel("Speaker B",{exact:true}).fill("Sam");
  // Hold the local worker script while inspecting the real loading state.
  let releaseWorker!: () => void;
  const workerGate = new Promise<void>(resolve => { releaseWorker = resolve; });
  await page.route("**/ocr/worker.min.js", async route => { await workerGate; await route.continue(); }, { times:1 });
  try {
    await page.getByRole("button",{name:"Read locally"}).click();
    await expectGameFont(page, ".office-line small[role=status]");
    await page.screenshot({ path:"test-results/office-ocr-progress.png" });
  } finally {
    releaseWorker();
  }
  await expect(page.getByLabel("Choose message")).toBeVisible({timeout:90000});
  const editor=await editMessage(page);
  await editor.getByRole("combobox",{name:"Speaker",exact:true}).selectOption("speaker-a");
  await editor.locator("textarea").fill("Can we meet at the library?");
  await editor.getByRole("button",{name:"Done"}).click();
  await startTrial.click();
  await page.getByRole("checkbox",{name:/I have inspected/}).check();
  await page.getByRole("button",{name:"Confirm verification"}).click();
  const generate = page.getByRole("button",{name:"Generate trial"});
  await expect(generate).toBeDisabled();
  await page.getByLabel("Whose actions should the judge evaluate?").selectOption("speaker-a");
  await expect(generate).toBeDisabled();
  await page.getByRole("checkbox",{name:/Send the verified messages.*Up to 7 AI requests/}).check();
  expect(bodies).toHaveLength(0);
  await generate.click();
  await expect(page.getByRole("heading",{name:"The Library Meeting"})).toBeVisible();
  expect(bodies).toHaveLength(1);
  const request = bodies[0] as {consent:boolean;maxRequests:number;brief:unknown};
  expect(request).toMatchObject({consent:true,maxRequests:7});
  const brief=BriefSchema.parse(request.brief);
  expect(brief.names).toEqual({"speaker-a":"Jo","speaker-b":"Sam"});
  expect(brief.messages[0].text).toBe("Can we meet at the library?");
  expect(brief.messages.slice(0,2).map(m=>m.id)).toEqual(["M01","M02"]);
  expect(Object.keys(brief).sort()).toEqual(["messages","names","subject","verified"]);
  await page.getByRole("button",{name:"Start trial",exact:true}).click();
  const episode=page.getByRole("button",{name:"Continue to trial"});
  await expect(episode).toHaveText("Episode 1The Library Meeting");
  await expectGameFont(page, ".court-episode strong");
  await episode.click();
  const court=page.locator(".court-app");
  const replies = new Set<string>();
  let heard=false;
  while (await court.getAttribute("data-phase")!=="ended") {
    await expect(court).not.toHaveAttribute("data-phase","error");
    const line = await court.locator(".court-dialogue-text").allTextContents();
    if(line.join("").includes("Jo is NAH")) heard=true;
    if(line.join("").includes("Read the word")) replies.add("Phoenix");
    if(line.join("").includes("A question can be a reminder")) replies.add("Edgeworth");
    if(line.join("").includes("Look at the order")) replies.add("Phoenix final");
    if(line.join("").includes("Even a reminder")) replies.add("Edgeworth final");
    await page.keyboard.press("Space");
    await page.waitForTimeout(100);
  }
  expect(heard).toBe(true);
  expect([...replies]).toEqual(["Phoenix","Edgeworth","Phoenix final","Edgeworth final"]);
  await expect(page.getByRole("heading",{name:"NAH (No assholes here)"})).toBeVisible();
  await expect(page.locator(".court-verdict-card > p")).toContainText("(M01, M02)");
  await expectGameFont(page, ".court-verdict-card h2", ".court-verdict-card > p", ".court-verdict-card .court-gold");
  await page.screenshot({path:"test-results/generated-verdict.png"});
  await page.getByRole("button",{name:"Review court record"}).click();
  await expect(page.locator(".court-record-item")).toHaveCount(brief.messages.length);
  await expect(page.locator(".court-record-item b").first()).toHaveText("M01 · Jo");
  await expectGameFont(page, ".court-record-item b");
  await page.getByRole("button",{name:"Close court record"}).click();
  await page.getByRole("button",{name:"Return to office",exact:true}).click();
  await expect(page.locator(".office-line")).toHaveText("Can we meet at the library?");
  await startTrial.click();
  await page.getByRole("button",{name:"Replay generated trial"}).click();
  await expect(page.getByRole("heading",{name:"The Library Meeting"})).toBeVisible();
  expect(bodies).toHaveLength(1);
  expect(outside).toEqual([]);
});
