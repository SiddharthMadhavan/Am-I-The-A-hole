import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createExtractHandler } from "../lib/vision/extract-handler";
import { SarvamVisionProvider, SARVAM_ENDPOINT, SARVAM_MODEL } from "../lib/vision/sarvam";
import { ConversationSchema, type ExtractRequest } from "../lib/schema";

const image = readFileSync("public/fixtures/sample-chat.png");
const requestBody: ExtractRequest = { consent: true, platform:"unknown", screenshots:[{ metadata:{id:"fixture",name:"sample.png",width:680,height:930,mimeType:"image/png",size:image.length}, image:"data:image/png;base64," + image.toString("base64") }] };
const request = (body: unknown = requestBody) => new Request("http://localhost/api/extract", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body) });
const validResult = { platform:"whatsapp", warnings:[], messages:[{ speakerId:"speaker-a", visibleSenderName:null, text:"Are we still meeting today?", timestamp:"10:12", bbox:{x:30,y:145,width:450,height:70}, uncertain:false, unreadable:false }] };
const modelResponse = (content: string, finish_reason = "stop") => Response.json({ choices:[{ finish_reason,message:{ content } }] });
describe("optional Sarvam endpoint", () => {
  it("uses the documented endpoint, auth, inline image, reasoning config and schema output", async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(modelResponse(JSON.stringify(validResult)));
    const handle = createExtractHandler(new SarvamVisionProvider("test-only-key", mock), () => true);
    const speakerNames = {"speaker-a":"Alex", "speaker-b":"Jamie"};
    const response = await handle(request({...requestBody, speakerNames}));
    expect(response.status).toBe(200);
    const c = ConversationSchema.parse(await response.json());
    expect(c.messages[0].correctedText).toBe(validResult.messages[0].text);
    expect(c.verificationStatus).toBe("draft");
    expect(c.speakers.map(s => s.displayName)).toEqual(["Alex","Jamie"]);
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe(SARVAM_ENDPOINT);
    const prompt = JSON.parse(String(init?.body)).messages;
    expect(JSON.parse(prompt[1].content[0].text).speakerNames).toEqual(speakerNames);
    expect(prompt[0].content).not.toContain("Jamie");
    expect(init?.headers).toMatchObject({ "api-subscription-key":"test-only-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({ model:SARVAM_MODEL,reasoning_effort:"none",response_format:{type:"json_schema",json_schema:{strict:true}},messages:[{role:"system"},{role:"user",content:[{type:"text"},{type:"image_url",image_url:{url:requestBody.screenshots[0].image}}]}] });
  });
  it("rejects missing consent without calling provider", async () => {
    const mock = vi.fn<typeof fetch>();
    const r = await createExtractHandler(new SarvamVisionProvider("test",mock),() => true)(request({...requestBody,consent:false}));
    expect(r.status).toBe(400); expect(mock).not.toHaveBeenCalled();
  });
  it("rejects invalid speaker hints before contacting the model", async () => {
    const mock = vi.fn<typeof fetch>();
    const handle = createExtractHandler(new SarvamVisionProvider("test", mock), () => true);
    for (const speakerNames of [{"speaker-a": "x".repeat(101)}, {"speaker-b": 42}, {unknown: "Jo"}]) {
      expect((await handle(request({...requestBody, speakerNames}))).status).toBe(400);
    }
    expect(mock).not.toHaveBeenCalled();
  });
  it("returns a safe no-key response", async () => {
    expect((await createExtractHandler(null)(request())).status).toBe(503);
  });
  it.each(["not json", JSON.stringify({messages:[{speakerId:"invented"}]}), JSON.stringify({...validResult,messages:[{...validResult.messages[0],bbox:{x:9999,y:0,width:5,height:5}}]})])("rejects malformed or invalid model data", async content => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(modelResponse(content));
    expect((await createExtractHandler(new SarvamVisionProvider("test",mock),() => true)(request())).status).toBe(502);
  });
  it("handles failed and truncated upstream responses", async () => {
    for (const response of [new Response("private upstream error", {status:503}), modelResponse(JSON.stringify(validResult),"length")]) {
      const mock = vi.fn<typeof fetch>().mockResolvedValue(response);
      const r = await createExtractHandler(new SarvamVisionProvider("test",mock),() => true)(request());
      expect(r.status).toBe(502); expect(await r.text()).not.toContain("private upstream error");
    }
  });
  it("validates image dimensions and enforces the request rate limit", async () => {
    const mock = vi.fn<typeof fetch>();
    const provider = new SarvamVisionProvider("test",mock);
    const bad = {...requestBody,screenshots:[{...requestBody.screenshots[0],metadata:{...requestBody.screenshots[0].metadata,width:1}}]};
    expect((await createExtractHandler(provider,() => true)(request(bad))).status).toBe(400);
    expect((await createExtractHandler(provider,() => false)(request())).status).toBe(429);
    expect(mock).not.toHaveBeenCalled();
  });
  it("rejects oversized, mismatched and non-JSON input before contacting the model", async () => {
    const mock = vi.fn<typeof fetch>();
    const handle = createExtractHandler(new SarvamVisionProvider("test", mock), () => true);
    const oversized = new Request("http://localhost/api/extract", { method:"POST", headers:{"content-type":"application/json","content-length":"4000001"}, body:"{}" });
    expect((await handle(oversized)).status).toBe(413);
    const badType = new Request("http://localhost/api/extract", { method:"POST", body:"not JSON" });
    expect((await handle(badType)).status).toBe(415);
    expect(mock).not.toHaveBeenCalled();
  });
  it("returns a generic timeout when the request is cancelled", async () => {
    const controller = new AbortController();
    const mock = vi.fn<typeof fetch>().mockImplementation(async () => { controller.abort(); throw new Error("sensitive data"); });
    const r = await createExtractHandler(new SarvamVisionProvider("test", mock), () => true)(new Request("http://localhost/api/extract",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(requestBody),signal:controller.signal}));
    expect(r.status).toBe(504);
    expect(await r.text()).not.toContain("sensitive data");
  });
});
