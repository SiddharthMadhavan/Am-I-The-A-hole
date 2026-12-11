import { z } from "zod";

export const platforms = ["unknown", "whatsapp", "instagram", "telegram", "discord", "imessage"] as const;
export const PlatformSchema = z.enum(platforms);
export const SpeakerIdSchema = z.enum(["speaker-a", "speaker-b", "unknown"]);
export const participantIds = ["speaker-a", "speaker-b"] as const;
const optionalName = z.string().trim().min(1).max(100).optional();
export const SpeakerNamesSchema = z.object({ "speaker-a": optionalName, "speaker-b": optionalName }).strict();
export type SpeakerNames = z.infer<typeof SpeakerNamesSchema>;
export const BoxSchema = z.object({
  x: z.number().nonnegative(), y: z.number().nonnegative(),
  width: z.number().positive(), height: z.number().positive(),
});
export const ConfidenceSchema = z.number().min(0).max(100);
export const WordSchema = z.object({ text: z.string().max(2000), bbox: BoxSchema, confidence: ConfidenceSchema });
export const LineSchema = WordSchema.extend({ words: z.array(WordSchema).max(500) });
export const ScreenshotSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().max(300),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int().positive().max(12000),
  height: z.number().int().positive().max(12000),
  size: z.number().int().positive().max(15 * 1024 * 1024),
});
export const OCRSchema = z.object({
  screenshotId: z.string().min(1).max(100),
  width: ScreenshotSchema.shape.width,
  height: ScreenshotSchema.shape.height,
  text: z.string().max(100000),
  confidence: ConfidenceSchema,
  lines: z.array(LineSchema).max(1500),
  preprocessing: z.enum(["original", "enhanced"]),
}).superRefine((value, ctx) => {
  for (const line of value.lines) {
    for (const { bbox } of [line, ...line.words]) {
      if (bbox.x + bbox.width > value.width + 1 || bbox.y + bbox.height > value.height + 1)
        ctx.addIssue({ code: "custom", message: "OCR box is outside the screenshot" });
    }
  }
});
export const SpeakerSchema = z.object({
  id: SpeakerIdSchema.exclude(["unknown"]),
  displayName: z.string().trim().min(1).max(100).nullable(),
  alignment: z.enum(["left", "right"]),
});
export const SourceReferenceSchema = z.object({ screenshotId: z.string(), bbox: BoxSchema });
export const MessageSchema = z.object({
  id: z.string().min(1),
  speakerId: SpeakerIdSchema,
  visibleSenderName: z.string().max(100).nullable().optional(),
  originalText: z.string().max(20000),
  correctedText: z.string().max(20000).nullable(),
  timestamp: z.string().max(100).nullable(),
  bbox: BoxSchema.nullable(),
  sourceScreenshotId: z.string().nullable(),
  additionalSources: z.array(SourceReferenceSchema).default([]),
  ocrConfidence: ConfidenceSchema.nullable(),
  extractionMethod: z.enum(["ocr", "vision", "manual"]),
  verificationStatus: z.enum(["pending", "modified", "added", "verified"]),
  userModified: z.boolean(),
  uncertain: z.boolean(),
  unreadable: z.boolean(),
});
export const ConversationSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  platform: PlatformSchema,
  speakers: z.array(SpeakerSchema).length(2),
  messages: z.array(MessageSchema).max(20000),
  warnings: z.array(z.string().max(1000)),
  screenshots: z.array(ScreenshotSchema).max(30),
  verificationStatus: z.enum(["draft", "verified"]),
  verifiedAt: z.string().datetime().nullable(),
}).superRefine((c, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const images = new Map(c.screenshots.map(s => [s.id, s]));
  if (images.size !== c.screenshots.length) issue("Duplicate screenshot ID");
  if (new Set(c.messages.map(m => m.id)).size !== c.messages.length) issue("Duplicate message ID");
  if (new Set(c.speakers.map(s => s.id)).size !== 2 || new Set(c.speakers.map(s => s.alignment)).size !== 2) issue("Invalid speaker pair");
  if ((c.verificationStatus === "verified") !== Boolean(c.verifiedAt)) issue("Invalid verification date");
  if (c.verificationStatus === "verified" && !c.messages.length) issue("Cannot verify an empty conversation");
  for (const m of c.messages) {
    if (c.verificationStatus === "verified" && m.verificationStatus !== "verified") issue("Unverified message");
    if (c.verificationStatus === "verified" && !(m.correctedText ?? m.originalText).trim() && !m.unreadable) issue("An empty message must be marked unreadable");
    if ((m.bbox === null) !== (m.sourceScreenshotId === null)) issue("Incomplete source reference");
    const refs = [...m.additionalSources, ...(m.bbox && m.sourceScreenshotId ? [{ screenshotId: m.sourceScreenshotId, bbox: m.bbox }] : [])];
    for (const ref of refs) {
      const s = images.get(ref.screenshotId);
      if (!s || ref.bbox.x + ref.bbox.width > s.width + 1 || ref.bbox.y + ref.bbox.height > s.height + 1) issue("Invalid message source reference");
    }
  }
});
export const VisionResultSchema = z.object({
  platform: PlatformSchema,
  messages: z.array(z.object({
    speakerId: SpeakerIdSchema, visibleSenderName: z.string().max(100).nullable(), text: z.string().max(20000),
    timestamp: z.string().max(100).nullable(), bbox: BoxSchema,
    uncertain: z.boolean(), unreadable: z.boolean(),
  }).strict()).max(500),
  warnings: z.array(z.string().max(1000)).max(100),
}).strict();
export const ExtractRequestSchema = z.object({
  consent: z.literal(true),
  speakerNames: SpeakerNamesSchema.optional(),
  platform: PlatformSchema.default("unknown"),
  screenshots: z.array(z.object({
    metadata: ScreenshotSchema,
    image: z.string().max(4_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    ocr: OCRSchema.optional(),
  })).min(1).max(10),
}).superRefine((data, ctx) => {
  if (new Set(data.screenshots.map(s => s.metadata.id)).size !== data.screenshots.length)
    ctx.addIssue({ code: "custom", message: "Duplicate screenshot ID" });
  for (const { metadata, ocr, image } of data.screenshots) {
    if (!image.startsWith(`data:${metadata.mimeType};base64,`) ||
      (ocr && (ocr.screenshotId !== metadata.id || ocr.width !== metadata.width || ocr.height !== metadata.height)))
      ctx.addIssue({ code: "custom", message: "Screenshot and OCR metadata mismatch" });
  }
});

export type Platform = z.infer<typeof PlatformSchema>;
export type SpeakerId = z.infer<typeof SpeakerIdSchema>;
export type BoundingBox = z.infer<typeof BoxSchema>;
export type Screenshot = z.infer<typeof ScreenshotSchema>;
export type OCRResult = z.infer<typeof OCRSchema>;
export type OCRLine = z.infer<typeof LineSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type VisionResult = z.infer<typeof VisionResultSchema>;
export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;
export const platformLabels: Record<Platform, string> = { unknown: "Auto / unknown", whatsapp: "WhatsApp", instagram: "Instagram", telegram: "Telegram", discord: "Discord", imessage: "iMessage" };
