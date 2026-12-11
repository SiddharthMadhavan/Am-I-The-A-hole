import { spareKeyMessages, spareKeyPrologue, spareKeyTrial } from "./spare-key";
import type { Evidence, ScriptStepInput } from "./events";

export interface PlayableCase {
  title: string;
  subtitle: string;
  evidence: Evidence[];
  prologue: ScriptStepInput[];
  trial: ScriptStepInput[];
}

export const spareKey: PlayableCase = {
  title: "The Spare Key", subtitle: "Tess v. Max",
  evidence: spareKeyMessages, prologue: spareKeyPrologue, trial: spareKeyTrial,
};

export function freshEvidence(trial: PlayableCase) {
  return trial.evidence.map(exhibit => ({ ...exhibit }));
}
