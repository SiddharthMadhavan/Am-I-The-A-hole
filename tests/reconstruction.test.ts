import { describe, expect, it } from "vitest";
import { reconstructScreenshot, stitch, displayText, reconstructVision } from "../lib/reconstruction";
import { ConversationSchema, type OCRLine, type OCRResult, type Screenshot } from "../lib/schema";
import { confirmConversation, draftUpdate, modifyMessage, createManualMessage } from "../lib/verification";

const metadata = (id: string): Screenshot => ({ id, name: id + ".png", width: 600, height: 900, mimeType: "image/png", size: 1000 });
function line(text: string, x: number, y: number, width: number, confidence = 95, height = 24): OCRLine {
  return { text, bbox: { x, y, width, height }, confidence, words: [{ text, bbox: { x, y, width, height }, confidence }] };
}
function ocr(s: Screenshot, lines: OCRLine[], confidence = 95): OCRResult {
  return { screenshotId: s.id, width: s.width, height: s.height, text: lines.map(l => l.text).join("\n"), confidence, lines, preprocessing: "original" };
}
const extraction = (id: string, lines: OCRLine[]) => reconstructScreenshot(metadata(id), ocr(metadata(id), lines), "whatsapp");
describe("OCR reconstruction", () => {
  it("identifies left and right, groups multiline, removes chrome and preserves missing times", () => {
    const s = metadata("one");
    const result = reconstructScreenshot(s, ocr(s, [
      line("WhatsApp", 25, 45, 130),
      line("I thought we agreed", 30, 140, 250), line("to meet tomorrow.", 30, 171, 240),
      line("10:12", 30, 204, 55, 95, 16),
      line("That's fine.", 410, 300, 160),
      line("Type a message", 25, 860, 180),
    ]));
    expect(result.platform).toBe("whatsapp");
    expect(result.messages.map(m => [m.speakerId, m.originalText, m.timestamp])).toEqual([
      ["speaker-a", "I thought we agreed\nto meet tomorrow.", "10:12"], ["speaker-b", "That's fine.", null],
    ]);
    expect(result.messages[0].bbox?.height).toBe(80);
    expect(ConversationSchema.parse(stitch([result])).messages).toHaveLength(2);
  });
  it("keeps centered, ambiguous, low-confidence and Discord text uncertain", () => {
    const s = metadata("low");
    const r = reconstructScreenshot(s, ocr(s, [line("maybe �", 245, 230, 110, 25)], 25));
    expect(r.messages[0]).toMatchObject({ speakerId: "unknown", uncertain: true, unreadable: true, ocrConfidence: 25 });
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(reconstructScreenshot(s, ocr(s, [line("hello", 20, 240, 120)]), "discord").messages[0].speakerId).toBe("unknown");
  });
  it("retains genuine repeated text within and across screenshots", () => {
    const a = extraction("a", [line("Okay", 25, 150, 90), line("Okay", 25, 220, 90)]);
    const b = extraction("b", [line("Okay", 25, 140, 90), line("Okay", 25, 210, 90)]);
    expect(stitch([a,b]).messages).toHaveLength(4);
    expect(new Set(stitch([a,b]).messages.map(m => m.id)).size).toBe(4);
  });
  it("retains repeated phrases displayed on immediately adjacent lines", () => {
    const e = extraction("repeat", [line("Okay",25,150,90), line("Okay",25,180,90)]);
    expect(e.messages.map(displayText)).toEqual(["Okay","Okay"]);
  });
  it("does not remove matches with conflicting timestamps", () => {
    const a = extraction("a", [line("Hi",25,150,70),line("10:12",25,177,55,95,14),line("Bye",450,250,90),line("10:13",500,277,55,95,14)]);
    const b = extraction("b", [line("Hi",25,150,70),line("11:12",25,177,55,95,14),line("Bye",450,250,90),line("11:13",500,277,55,95,14)]);
    expect(stitch([a,b]).messages).toHaveLength(4);
  });
  it("deduplicates only contextual suffix/prefix overlaps, retaining sources and stable IDs", () => {
    const a = extraction("a", [line("Hi", 25, 150, 70), line("Are you free?", 390, 250, 170), line("Yes", 25, 350, 70)]);
    const b = extraction("b", [line("Are you free?", 390, 150, 170), line("Yes", 25, 250, 70), line("Great", 480, 350, 90)]);
    const result = stitch([a,b]);
    expect(result.messages.map(displayText)).toEqual(["Hi","Are you free?","Yes","Great"]);
    expect(result.messages[1].additionalSources[0].screenshotId).toBe("b");
    expect(result.messages.map(m => m.id)).toEqual(stitch([a,b]).messages.map(m => m.id));
    expect(result.warnings.join(" ")).toContain("Overlapping sequence");
  });
  it("keeps a trailing time that is part of the actual message", () => {
    const e = extraction("time", [line("Meet at 10:30", 20, 180, 220)]);
    expect(e.messages[0]).toMatchObject({ originalText: "Meet at 10:30", timestamp: null });
  });
  it("preserves original OCR separately from vision-corrected text", () => {
    const s = metadata("vision"), source = ocr(s, [line("He11o", 30, 200, 120)]);
    const r = reconstructVision(s, { platform: "imessage", warnings: [], messages: [{ speakerId: "speaker-a", visibleSenderName:null, text:"Hello 👋", timestamp:null, bbox:{x:20,y:180,width:160,height:60}, uncertain:false, unreadable:false }] }, source);
    expect(r.messages[0]).toMatchObject({ originalText:"He11o", correctedText:"Hello 👋", extractionMethod:"vision", verificationStatus:"pending" });
  });
  it("maps explicitly labeled same-side Discord authors consistently across screenshots", () => {
    const a = metadata("discord-a"), b = metadata("discord-b");
    const first = reconstructScreenshot(a, ocr(a, [line("Alex Today at 10:15 AM", 30, 140, 300), line("Hello!", 30, 173, 95), line("Jamie Today at 10:16 AM", 30, 260, 300), line("Hey!", 30, 293, 70)]), "discord");
    const second = reconstructScreenshot(b, ocr(b, [line("Jamie Today at 10:17 AM", 30, 140, 300), line("Still there?", 30, 173, 125)]), "discord");
    const c = stitch([first, second], "discord");
    expect(c.speakers.map(s => s.displayName)).toEqual(["Alex", "Jamie"]);
    expect(c.messages.map(m => m.speakerId)).toEqual(["speaker-a", "speaker-b", "speaker-b"]);
    expect(c.messages[2].timestamp).toBe("10:17 AM");

    // The named B appears first. Changing the input order must not swap identities.
    for (const names of [{"speaker-a":"Jamie","speaker-b":"Alex"}, {"speaker-a":"Jamie"}]) {
      const named = stitch([first, second], "discord", names);
      expect(named.speakers.map(s=>s.displayName)).toEqual(["Jamie","Alex"]);
      expect(named.messages.map(m=>m.speakerId)).toEqual(["speaker-b","speaker-a","speaker-a"]);
    }
    for (const names of [{"speaker-a":"Alex","speaker-b":"alex"}, {"speaker-a":"Unseen name"}]) {
      expect(stitch([first], "discord", names).messages.every(m=>m.speakerId==="unknown" && m.uncertain)).toBe(true);
    }
  });
  it("verifies explicitly, preserves edits and reverts to draft after a change", () => {
    const c = stitch([extraction("one", [line("Hi", 25, 150, 70)])]);
    const changed = modifyMessage(c.messages[0], { correctedText: "Hello" });
    const draft = draftUpdate(c, { messages: [changed, createManualMessage("Added evidence")] });
    const verified = confirmConversation(draft);
    expect(verified.messages.every(m => m.verificationStatus === "verified")).toBe(true);
    expect(verified.messages[0].userModified).toBe(true);
    expect(verified.messages[0].originalText).toBe("Hi");
    const edited = draftUpdate(verified, { messages: [modifyMessage(verified.messages[0], { correctedText: "Hi!" }), verified.messages[1]] });
    expect(edited.verificationStatus).toBe("draft");
    expect(edited.verifiedAt).toBeNull();
    expect(ConversationSchema.safeParse(edited).success).toBe(true);
  });
});
