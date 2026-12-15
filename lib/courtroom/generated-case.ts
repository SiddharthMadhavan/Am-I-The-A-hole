import { checkCitations, checkRebuttal, type Brief, type Hearing } from "./brief";
import type { PlayableCase } from "./cases";
import { accepted, anim, cut, dialogue, hide, music, objection, present } from "./script-cues";
import { perform } from "./reactions";
import type { Graphic } from "./assets";
import { type ScriptStepInput, TrialScriptSchema } from "./events";
import { verdictLabels } from "./verdict";

export function buildGeneratedCase(brief: Brief, hearing: Hearing): PlayableCase {
  const { defense, opposition, defenseRebuttal, oppositionRebuttal, defenseFinalReply, oppositionFinalReply, ruling } = hearing;
  const subject = brief.names[brief.subject];
  const evidence = brief.messages.map(m => ({
    id: m.id, speaker: m.speaker === "unknown" ? "Unknown" : brief.names[m.speaker],
    time: m.time, message: m.text || "[unreadable]", kind: "message" as const, status: "unreviewed" as const,
    description: m.unreadable ? "Marked unreadable during review." : m.uncertain ? "Marked uncertain during review." : "From the verified conversation.",
  }));
  type Line = Hearing["defense" | "opposition"]["opening"];
  type Counsel = "phoenix" | "edgeworth";
  function argue(actor: Counsel, line: Line, pose: string, challenged = false, interrupt?: Graphic): ScriptStepInput[] {
    checkCitations(brief, [line.messageId]);
    const acting = perform(actor, line.reaction, pose);
    // A quiet concession or a head shake should never be preceded by a shout.
    const shout = interrupt && ["none", "point", "confident", "insight"].includes(line.reaction);
    const entry = shout ? objection(actor, interrupt) : cut(actor);
    return [entry, ...acting.steps, present(line.messageId, challenged), dialogue(actor, line.speech, acting.pose), hide];
  }
  function firstChallenge(actor: Counsel, reply: Hearing["defenseRebuttal" | "oppositionRebuttal"]) {
    const rival = actor === "phoenix" ? /\bEdgeworth\b/i : /\bWright\b/i;
    const { challenge, counter } = reply;
    const named = rival.test(challenge.speech) || rival.test(counter.speech);
    const address = actor === "phoenix" ? "Wait a second, Edgeworth! " : "A moment, Mr. Wright. ";
    const speech = named ? challenge.speech : address + challenge.speech;
    return argue(actor, { ...challenge, speech }, "point_talk", true, actor === "phoenix" ? "objection" : "take-that");
  }
  checkRebuttal(brief, defenseRebuttal, [opposition.opening, opposition.argument]);
  checkRebuttal(brief, oppositionRebuttal, [defenseRebuttal.challenge, defenseRebuttal.counter]);
  checkRebuttal(brief, defenseFinalReply, [oppositionRebuttal.challenge, oppositionRebuttal.counter]);
  checkRebuttal(brief, oppositionFinalReply, [defenseFinalReply.challenge, defenseFinalReply.counter]);
  checkCitations(brief, ruling.citations);
  const title = ruling.verdict + " (" + verdictLabels[ruling.verdict] + ")";
  const summary = ruling.explanation + " (" + [...new Set(ruling.citations)].join(", ") + ")";
  const judge = perform("judge", ruling.reaction);
  const trial: ScriptStepInput[] = [
    cut("judge", 240), dialogue("judge", "Court is now in session. We are here to decide whether " + subject + " acted unfairly. Are both sides ready?"),
    cut("phoenix"), anim("phoenix", "nod", null), dialogue("phoenix", "Ready, Your Honor! I've been over these messages so many times I could recite them from memory."),
    cut("edgeworth"), anim("edgeworth", "bow", null), dialogue("edgeworth", "The prosecution is prepared, Your Honor. For Mr. Wright's sake, I suggest we keep the original handy.", "confident_talk"),
    cut("judge"), anim("judge", "look_left", null), dialogue("judge", "A sound precaution. Mr. Wright, which words should I be looking at?"),
    music("logic"), ...argue("phoenix", defense.opening, "evidence_talk"),
    ...argue("phoenix", defense.argument, "desk_talk"),
    music("crossExamine"), ...argue("edgeworth", opposition.opening, "point_talk", false, "hold-it"),
    ...argue("edgeworth", opposition.argument, "thinking_talk"),
    music("suspense"), ...firstChallenge("phoenix", defenseRebuttal),
    ...argue("phoenix", defenseRebuttal.counter, "evidence_talk"),
    ...firstChallenge("edgeworth", oppositionRebuttal),
    ...argue("edgeworth", oppositionRebuttal.counter, "desk_talk"),
    music("cornered"),
    ...argue("phoenix", defenseFinalReply.challenge, "desk_talk", true, "hold-it"),
    ...argue("phoenix", defenseFinalReply.counter, "point_talk"),
    ...argue("edgeworth", oppositionFinalReply.challenge, "point_talk", true, "objection"),
    ...argue("edgeworth", oppositionFinalReply.counter, "evidence_talk"),
    cut("judge"), music("truth"), ...judge.steps, present(ruling.citations[0]), dialogue("judge", ruling.explanation, judge.pose),
    ...[...new Set(ruling.citations)].map(accepted), hide,
    anim("judge", "verdict", null),
    dialogue("judge", "My verdict for " + subject + " is " + ruling.verdict + ". " + verdictLabels[ruling.verdict] + ".", "verdict_talk"),
    { type:"VERDICT", payload:{ code:ruling.verdict, title, summary } },
  ];
  return { title:ruling.caseTitle, subtitle:"In the matter of " + subject, evidence, prologue:[], trial:TrialScriptSchema.parse(trial) };
}
