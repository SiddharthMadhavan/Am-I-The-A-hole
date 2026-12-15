import { checkCitations, checkRebuttal, type Brief, type Hearing } from "./brief";
import type { PlayableCase } from "./cases";
import { accepted, cut, dialogue, hide, music, objection, present } from "./script-cues";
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
  function argue(actor: "phoenix" | "edgeworth", line: Hearing["defense"]["opening"], pose: string, challenged = false): ScriptStepInput[] {
    checkCitations(brief, [line.messageId]);
    return [cut(actor, 200), present(line.messageId, challenged), dialogue(actor, line.speech, pose), hide];
  }
  function firstChallenge(actor: "phoenix" | "edgeworth", reply: Hearing["defenseRebuttal"]) {
    const rival = actor === "phoenix" ? /\bEdgeworth\b/i : /\bWright\b/i;
    const { challenge, counter } = reply;
    const named = rival.test(challenge.speech) || rival.test(counter.speech);
    const address = actor === "phoenix" ? "Wait a second, Edgeworth! " : "A moment, Mr. Wright. ";
    const speech = named ? challenge.speech : address + challenge.speech;
    return argue(actor, { ...challenge, speech }, "point_talk", true);
  }
  checkRebuttal(brief, defenseRebuttal, [opposition.opening, opposition.argument]);
  checkRebuttal(brief, oppositionRebuttal, [defenseRebuttal.challenge, defenseRebuttal.counter]);
  checkRebuttal(brief, defenseFinalReply, [oppositionRebuttal.challenge, oppositionRebuttal.counter]);
  checkRebuttal(brief, oppositionFinalReply, [defenseFinalReply.challenge, defenseFinalReply.counter]);
  checkCitations(brief, ruling.citations);
  const title = ruling.verdict + " (" + verdictLabels[ruling.verdict] + ")";
  const summary = ruling.explanation + " (" + [...new Set(ruling.citations)].join(", ") + ")";
  const trial: ScriptStepInput[] = [
    cut("judge", 240), dialogue("judge", "Court is now in session. We are here to decide whether " + subject + " acted unfairly. Are both sides ready?"),
    cut("phoenix", 180), dialogue("phoenix", "Ready, Your Honor! I've been over these messages so many times I could recite them from memory."),
    cut("edgeworth", 180), dialogue("edgeworth", "The prosecution is prepared, Your Honor. For Mr. Wright's sake, I suggest we keep the original handy.", "confident_talk"),
    cut("judge", 180), dialogue("judge", "A sound precaution. Mr. Wright, which words should I be looking at?"),
    music("logic"), ...argue("phoenix", defense.opening, "evidence_talk"),
    ...argue("phoenix", defense.argument, "desk_talk"),
    objection("edgeworth", "hold-it"), music("crossExamine"), ...argue("edgeworth", opposition.opening, "point_talk"),
    ...argue("edgeworth", opposition.argument, "thinking_talk"),
    objection("phoenix"), music("suspense"), ...firstChallenge("phoenix", defenseRebuttal),
    ...argue("phoenix", defenseRebuttal.counter, "evidence_talk"),
    objection("edgeworth", "take-that"), ...firstChallenge("edgeworth", oppositionRebuttal),
    ...argue("edgeworth", oppositionRebuttal.counter, "desk_talk"),
    objection("phoenix", "hold-it"), music("cornered"),
    ...argue("phoenix", defenseFinalReply.challenge, "desk_talk", true),
    ...argue("phoenix", defenseFinalReply.counter, "point_talk"),
    objection("edgeworth"), ...argue("edgeworth", oppositionFinalReply.challenge, "point_talk", true),
    ...argue("edgeworth", oppositionFinalReply.counter, "evidence_talk"),
    cut("judge", 240), music("truth"), present(ruling.citations[0]), dialogue("judge", ruling.explanation, "approve_talk"),
    ...[...new Set(ruling.citations)].map(accepted), hide,
    dialogue("judge", "My verdict for " + subject + " is " + ruling.verdict + ". " + verdictLabels[ruling.verdict] + ".", "verdict_talk"),
    { type:"VERDICT", payload:{ code:ruling.verdict, title, summary } },
  ];
  return { title:ruling.caseTitle, subtitle:"In the matter of " + subject, evidence, prologue:[], trial:TrialScriptSchema.parse(trial) };
}
