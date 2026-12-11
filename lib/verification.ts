import { ConversationSchema, type Conversation, type Message } from "./schema";

export function draftUpdate(c: Conversation, update: Partial<Conversation>): Conversation {
  return {
    ...c, ...update, verificationStatus: "draft", verifiedAt: null,
    messages: (update.messages ?? c.messages).map(m => m.verificationStatus === "verified" ? { ...m, verificationStatus: m.userModified ? (m.extractionMethod === "manual" ? "added" : "modified") : "pending" } : m),
  };
}
export function modifyMessage(message: Message, update: Partial<Message>): Message {
  return { ...message, ...update, userModified: true, verificationStatus: message.extractionMethod === "manual" ? "added" : "modified" };
}
export function createManualMessage(text: string, screenshotId?: string, bbox?: Message["bbox"]): Message {
  return {
    id: `manual-${crypto.randomUUID()}`, speakerId: "unknown", originalText: "", correctedText: text,
    timestamp: null, bbox: bbox ?? null, sourceScreenshotId: bbox ? screenshotId ?? null : null, additionalSources: [],
    ocrConfidence: null, extractionMethod: "manual", verificationStatus: "added", userModified: true,
    uncertain: true, unreadable: false,
  };
}
export function confirmConversation(c: Conversation): Conversation {
  return ConversationSchema.parse({ ...c, verificationStatus: "verified", verifiedAt: new Date().toISOString(), messages: c.messages.map(m => ({ ...m, verificationStatus: "verified" })) });
}
