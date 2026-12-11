import { checkCitations, checkRebuttal, type Brief, type Hearing } from "./brief";
import type { PlayableCase } from "./cases";
import { accepted, cut, dialogue, hide, music, objection, present } from "./script-cues";
import { type ScriptStepInput, TrialScriptSchema } from "./events";
import { verdictLabels } from "./verdict";

export function buildGeneratedCase(brief: Brief, hearing: Hearing): PlayableCase {
  const { defense, opposition, defenseRebuttal, oppositionRebuttal, ruling } = hearing;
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
  checkRebuttal(brief, defenseRebuttal, [opposition.opening, opposition.argument]);
  checkRebuttal(brief, oppositionRebuttal, [defenseRebuttal.challenge, defenseRebuttal.counter]);
  checkCitations(brief, ruling.citations);
  const title = ruling.verdict + " (" + verdictLabels[ruling.verdict] + ")";
  const summary = ruling.explanation + " (" + [...new Set(ruling.citations)].join(", ") + ")";
  const trial: ScriptStepInput[] = [
    cut("judge", 240), dialogue("judge", "Court is in session. We are considering " + subject + "'s conduct in this exchange. Counsel, take us to the messages."),
    music("logic"), ...argue("phoenix", defense.opening, "evidence_talk"),
    ...argue("phoenix", defense.argument, "desk_talk"),
    objection("edgeworth", "hold-it"), music("crossExamine"), ...argue("edgeworth", opposition.opening, "point_talk"),
    ...argue("edgeworth", opposition.argument, "thinking_talk"),
    objection("phoenix"), music("cornered"), ...argue("phoenix", defenseRebuttal.challenge, "point_talk", true),
    ...argue("phoenix", defenseRebuttal.counter, "evidence_talk"),
    objection("edgeworth", "take-that"), ...argue("edgeworth", oppositionRebuttal.challenge, "point_talk", true),
    ...argue("edgeworth", oppositionRebuttal.counter, "desk_talk"),
    cut("judge", 240), music("truth"), present(ruling.citations[0]), dialogue("judge", ruling.explanation, "approve_talk"),
    ...[...new Set(ruling.citations)].map(accepted), hide,
    dialogue("judge", "My verdict for " + subject + " is " + ruling.verdict + ". " + verdictLabels[ruling.verdict] + ".", "verdict_talk"),
    { type:"VERDICT", payload:{ code:ruling.verdict, title, summary } },
  ];
  return { title:ruling.caseTitle, subtitle:"In the matter of " + subject, evidence, prologue:[], trial:TrialScriptSchema.parse(trial) };
}
