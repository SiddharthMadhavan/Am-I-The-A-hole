import { z } from "zod";
import { VerdictCode } from "./verdict";
import { actors, sounds, scoreIds } from "./assets";
import { perspectives } from "./camera";
const actor = z.enum(actors);
const speaker = z.enum([...actors, "narrator"]);
const perspective = z.enum(perspectives);
const ms = z.number().int().min(0).max(60000);
const pose = z.string().min(1).max(80);
const id = z.string().min(1).max(80);
export const InterruptionSchema = z.object({ kind: z.enum(["elapsed", "character", "word", "sentence"]), value: z.number().int().min(1).max(100000) }).strict();
export const DialoguePayloadSchema = z.object({
  speaker, text: z.string().min(1).max(12000), talkPose: pose.optional(), restPose: pose.optional(),
  pauses: z.array(z.object({ after: z.number().int().nonnegative(), ms }).strict()).max(50).optional(),
  holdMs: ms.optional(),
}).strict();
const define = <T extends string, S extends z.ZodType>(type: T, payload: S) => z.object({ type: z.literal(type), payload }).strict();
export const CourtEventSchema = z.discriminatedUnion("type", [
  define("EPISODE", z.object({ title: z.string().min(1).max(100) }).strict()),
  define("SCENE_CHANGE", z.object({ scene: z.enum(["courtroom", "office"]), to: perspective, duration: ms.default(650) }).strict()),
  define("CAMERA_CUT", z.object({ to: perspective, crossfadeMs: ms.default(0) }).strict()),
  define("CAMERA_MOVE", z.object({ to: perspective, duration: ms.min(1).default(850) }).strict()),
  define("CAMERA_ZOOM", z.object({ factor: z.number().min(1).max(2.4), duration: ms.min(1).default(400) }).strict()),
  define("DIALOGUE", DialoguePayloadSchema),
  define("INTERRUPT_DIALOGUE", z.object({ at: InterruptionSchema.optional(), preserve: z.boolean().default(false) }).strict()),
  define("RESUME_DIALOGUE", z.object({}).strict()),
  define("ANIMATION", z.object({ actor, pose, follow: pose.nullable().optional(), loop: z.boolean().optional(), wait: z.boolean().default(true) }).strict()),
  define("OBJECTION", z.object({ actor: z.enum(["phoenix", "edgeworth"]), graphic: z.enum(["objection", "hold-it", "take-that"]).default("objection"), duration: ms.min(200).default(900) }).strict()),
  define("PRESENT_EVIDENCE", z.object({ id, challenged: z.boolean().default(false) }).strict()),
  define("HIDE_EVIDENCE", z.object({}).strict()),
  define("SET_MUSIC", z.object({ cue: z.enum(scoreIds) }).strict()),
  define("ACCEPT_EVIDENCE", z.object({ id }).strict()),
  define("REJECT_EVIDENCE", z.object({ id }).strict()),
  define("PLAY_SOUND", z.object({ sound: z.enum(Object.keys(sounds) as [keyof typeof sounds, ...(keyof typeof sounds)[]]), delayMs: ms.default(0) }).strict()),
  define("SCREEN_FLASH", z.object({ duration: ms.min(1).default(180), strength: z.number().min(0).max(.85).default(.65) }).strict()),
  define("SCREEN_SHAKE", z.object({ duration: ms.min(1).default(350), strength: z.number().min(0).max(22).default(12), delayMs: ms.default(0) }).strict()),
  define("WAIT", z.object({ duration: ms }).strict()),
  define("VERDICT", z.object({ code: VerdictCode, title: z.string().min(1).max(100), summary: z.string().min(1).max(800) }).strict()),
]);
export const ScriptStepSchema = z.union([CourtEventSchema, z.object({ parallel: z.array(CourtEventSchema).min(2).max(10) }).strict()]);
export const TrialScriptSchema = z.array(ScriptStepSchema).min(1).max(1000);
export type CourtEvent = z.output<typeof CourtEventSchema>;
export type CourtEventInput = z.input<typeof CourtEventSchema>;
export type ScriptStep = z.output<typeof ScriptStepSchema>;
export type ScriptStepInput = z.input<typeof ScriptStepSchema>;
export type DialoguePayload = z.infer<typeof DialoguePayloadSchema>;
export type Interruption = z.infer<typeof InterruptionSchema>;
export const EvidenceSchema = z.object({
  id, speaker: z.string().min(1), message: z.string().min(1), time: z.string().nullable(),
  image: z.string().startsWith("/assets/").optional(), description: z.string().min(1),
  status: z.enum(["unreviewed", "presented", "challenged", "accepted", "rejected"]),
  kind: z.enum(["message", "record", "interpretation"]),
}).strict();
export type Evidence = z.infer<typeof EvidenceSchema>;
