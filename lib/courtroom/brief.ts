import { z } from "zod";
import { SpeakerIdSchema, type Conversation } from "../schema";
import { VerdictCode } from "./verdict";
import { reactionNames, type Reaction } from "./reactions";

export const SideSchema = SpeakerIdSchema.exclude(["unknown"]);
export type Side = z.infer<typeof SideSchema>;
export const MAX_MESSAGES = 100;
export const MAX_TEXT = 16000;
export const TRIAL_REQUEST_LIMIT = 7;
export const TRIAL_TIMEOUT_MS = 100_000;
const exhibitId = z.string().regex(/^M(?:0[1-9]|[1-9][0-9]|100)$/);
const label = z.string().trim().min(1).max(100);
export const BriefSchema = z.object({
  verified: z.literal(true),
  subject: SideSchema,
  names: z.object({ "speaker-a": label, "speaker-b": label }).strict(),
  messages: z.array(z.object({
    id: exhibitId, speaker: SpeakerIdSchema, text: z.string().max(MAX_TEXT),
    time: z.string().max(100).nullable(), uncertain: z.boolean(), unreadable: z.boolean(),
  }).strict()).min(1).max(MAX_MESSAGES),
}).strict().superRefine((brief, ctx) => {
  let length = 0;
  for (const [index, item] of brief.messages.entries()) {
    length += item.text.length;
    if (item.id !== messageNumber(index) || (!item.unreadable && !item.text.trim())) {
      ctx.addIssue({code:"custom",message:"Invalid message sequence or empty text."}); break;
    }
  }
  if (length > MAX_TEXT) ctx.addIssue({code:"custom",message:"Transcript exceeds the trial budget."});
  if (!brief.messages.some(m => !m.unreadable && m.speaker === brief.subject))
    ctx.addIssue({code:"custom",message:"The selected participant needs a readable, attributed message."});
});
export type Brief = z.infer<typeof BriefSchema>;
function messageNumber(index: number) { return "M" + String(index + 1).padStart(2, "0"); }

export function prepareBrief(conversation: Conversation, subject: Side): Brief {
  if (conversation.verificationStatus !== "verified" || !conversation.verifiedAt || conversation.messages.some(m => m.verificationStatus !== "verified"))
    throw new Error("Verify the conversation before preparing a trial.");
  const names = { "speaker-a": "Speaker A", "speaker-b": "Speaker B" };
  for (const speaker of conversation.speakers) if (speaker.displayName) names[speaker.id] = speaker.displayName;
  const parsed = BriefSchema.safeParse({ verified:true, subject, names,
    messages: conversation.messages.map((m, i) => ({ id: messageNumber(i), speaker:m.speakerId,
      text:m.correctedText ?? m.originalText, time:m.timestamp, uncertain:m.uncertain, unreadable:m.unreadable })),
  });
  if (!parsed.success) throw new Error("Use up to 100 verified messages and 16,000 text characters, including a readable message from the selected participant.");
  return parsed.data;
}

// Apply house punctuation only to authored trial prose. The record stays verbatim.
const trialProse = (max: number) => z.string()
  .overwrite(text => text.replace(/[ \t]*\u2014+[ \t]*/gu, ", ")).trim().min(1).max(max);
function submissions<A extends "phoenix" | "edgeworth">(actor: A, source: "provider" | "replay" = "provider") {
  const choices = z.enum(reactionNames(actor)).default("none" as Reaction<A>);
  const reaction = source === "replay" && actor === "phoenix"
    ? z.preprocess(value => value === "hair_reaction" ? "embarrassed" : value, choices)
    : choices;
  const statement = z.object({ messageId: exhibitId, speech: trialProse(source === "replay" ? 420 : 100), reaction }).strict();
  return {
    opening: z.object({ opening: statement, argument: statement }).strict(),
    reply: z.object({ challenge: statement, counter: statement }).strict(),
  };
}
export const defenseSchemas = submissions("phoenix");
export const oppositionSchemas = submissions("edgeworth");
export const RulingSchema = z.object({
  caseTitle: trialProse(58), verdict: VerdictCode,
  reaction: z.enum(reactionNames("judge")).default("consider"),
  explanation: trialProse(460),
  citations: z.array(exhibitId).min(1).max(3),
}).strict();
// New provider replies are short. Keep accepting saved cases from the
// original, longer format so replay never requires a second generation.
export const spokenRulingSchema = RulingSchema.extend({ explanation: trialProse(180) });
const savedDefense = submissions("phoenix", "replay");
const savedOpposition = submissions("edgeworth", "replay");
export const HearingSchema = z.object({
  defense: savedDefense.opening, opposition: savedOpposition.opening,
  defenseRebuttal: savedDefense.reply, oppositionRebuttal: savedOpposition.reply,
  defenseFinalReply: savedDefense.reply, oppositionFinalReply: savedOpposition.reply, ruling: RulingSchema,
}).strict();
export type Hearing = z.infer<typeof HearingSchema>;
export function checkCitations(brief: Brief, ids: string[]) {
  const readable = new Set(brief.messages.filter(m => !m.unreadable).map(m => m.id));
  if (!ids.every(id => readable.has(id))) throw new Error("Invalid evidence citation.");
}

export function checkRebuttal(brief: Brief, reply: Hearing["defenseRebuttal" | "oppositionRebuttal"], opposingLines: { messageId: string }[]) {
  checkCitations(brief, [reply.challenge.messageId, reply.counter.messageId]);
  if (!opposingLines.some(line => line.messageId === reply.challenge.messageId))
    throw new Error("The challenge must address a message cited by opposing counsel.");
}
