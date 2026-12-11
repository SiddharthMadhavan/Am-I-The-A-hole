import { caseInfo, fictionalEvidence, mockTrial, officePrologue } from "./mock-trial";
import { spareKeyMessages, spareKeyPrologue, spareKeyTrial } from "./spare-key";

export const trialCases = {
  projector: {
    title: caseInfo.title, subtitle: caseInfo.subtitle, href: "/courtroom",
    evidence: fictionalEvidence, prologue: officePrologue, trial: mockTrial,
  },
  spareKey: {
    title: "The Spare Key", subtitle: "Tess v. Max", href: "/courtroom/the-spare-key",
    evidence: spareKeyMessages, prologue: spareKeyPrologue, trial: spareKeyTrial,
  },
};

export type CaseId = keyof typeof trialCases;

export function freshEvidence(caseId: CaseId) {
  return trialCases[caseId].evidence.map(exhibit => ({ ...exhibit }));
}
