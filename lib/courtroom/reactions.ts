import type { Actor } from "./assets";
import type { CourtEventInput, ScriptStepInput } from "./events";
import { anim, sound } from "./script-cues";

// Only these semantic choices cross the model boundary. The director controls
// duration, camera, sound, and which drawings can safely speak afterwards.
interface Direction {
  when: string;
  before?: string;
  talk?: string;
}
const shared = {
  none: { when: "continue directly, especially on a routine follow-up" },
  nod: { when: "accept a narrow point", before: "nod" },
  shake: { when: "quietly disagree before correcting your rival", before: "shake" },
  bow: { when: "respectfully concede a real mistake", before: "bow" },
  concede: { when: "yield a point without giving up the case", before: "concede", talk: "talking" },
  shocked: { when: "reel at a direct refutation", before: "shocked", talk: "nervous" },
  surprised: { when: "notice a new detail", before: "surprised", talk: "thinking_talk" },
  taken_aback: { when: "an unexpected contradiction lands", before: "taken_aback", talk: "nervous" },
  think: { when: "reason through an ambiguity", talk: "thinking_talk" },
  read: { when: "read the precise words back", talk: "evidence_talk" },
  point: { when: "directly challenge an inference", talk: "point_talk" },
  slam: { when: "drive home a decisive contradiction, sparingly", before: "desk_slam", talk: "desk_talk" },
  confident: { when: "you have the upper hand", talk: "confident_talk" },
  nervous: { when: "defend a weakening position", talk: "nervous" },
};
export const directions = {
  phoenix: {
    ...shared,
    shake: { ...shared.shake, talk: "thinking_talk" },
    embarrassed: { when: "caught out or making a self-deprecating recovery", before: "sheepish", talk: "embarrassed_talk" },
    stumped: { when: "momentarily out of answers", before: "stumped", talk: "nervous" },
    tap_paper: { when: "flag overlooked wording", before: "paper_tap", talk: "evidence_talk" },
    coffee: { when: "allow yourself a relaxed pause after a minor victory", before: "coffee", talk: "confident_talk" },
    coffee_spill: { when: "a comic reversal after a coffee break, only in a lighthearted case", before: "coffee_spill", talk: "nervous" },
    hair_reaction: { when: "a ludicrous twist in a lighthearted case, a rare visual gag", before: "hair_reaction", talk: "embarrassed_talk" },
    insight: { when: "suddenly spot the decisive clue", talk: "intense_talk" },
  },
  edgeworth: {
    ...shared,
    shake: { ...shared.shake, talk: "folded_talk" },
    embarrassed: { when: "forced to retract an overstatement", before: "embarrassed", talk: "thinking_talk" },
    shrug: { when: "dryly dismiss an objection", before: "shrug", talk: "confident_talk" },
    skeptical: { when: "doubt a sweeping assertion", before: "skeptical", talk: "folded_talk" },
    impatient: { when: "tap a finger while waiting for proof", before: "finger_tap", talk: "folded_talk" },
    stunned: { when: "a devastating reversal, once at most", before: "stunned", talk: "nervous" },
    bracing: { when: "regain composure under pressure", before: "bracing", talk: "thinking_talk" },
  },
  judge: {
    none: shared.none,
    consider: { when: "weigh competing readings", before: "consider" },
    approve: { when: "accept the decisive reasoning", before: "approve", talk: "approve_talk" },
    reject: { when: "reject an unsupported inference", before: "reject", talk: "reject_talk" },
    surprised: { when: "react to a truly unexpected admission", before: "surprised", talk: "surprised_talk" },
    look_left: { when: "address Mr. Wright", before: "look_left" },
    look_right: { when: "address Mr. Edgeworth", before: "look_right" },
  },
} satisfies Record<Actor, Record<string, Direction>>;

export type Reaction<A extends Actor> = A extends Actor ? keyof typeof directions[A] & string : never;
export function reactionNames<A extends Actor>(actor: A) {
  return Object.keys(directions[actor]) as [Reaction<A>, ...Reaction<A>[]];
}
export function actingNotes(actor: Actor) {
  return "Choose a reaction for each speech in its reaction field. It plays before or during the line. Match the meaning, vary gestures and use none when no change is warranted. Keep spoken text free of stage directions. Never treat a gesture or prop as evidence. " +
    Object.entries(directions[actor]).map(([key, value]) => key + " means " + value.when).join(". ");
}

export function perform<A extends Actor>(actor: A, reaction: Reaction<A>, fallback = "talking") {
  const options: Record<string, Direction> = directions[actor];
  const { before, talk } = options[reaction] ?? options.none;
  const steps: ScriptStepInput[] = [];
  if (before) {
    // With no follow clip, hold the last frame until the first speech pulse.
    const gesture: CourtEventInput = anim(actor, before, null);
    if (before === "desk_slam") steps.push({ parallel: [gesture, sound("desk-slam", actor === "phoenix" ? 95 : 200)] });
    else if (before === "taken_aback" || before === "stunned") steps.push({ parallel: [gesture, sound("shock", 105)] });
    else steps.push(gesture);
  }
  return { steps, pose: talk ?? fallback };
}
