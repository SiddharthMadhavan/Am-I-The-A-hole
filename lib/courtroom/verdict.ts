import { z } from "zod";
export const VerdictCode = z.enum(["NTA", "YTA", "ESH", "NAH"]);
export type Verdict = z.infer<typeof VerdictCode>;
export const verdictLabels: Record<Verdict, string> = {
  NTA: "Not the asshole", YTA: "You're the asshole", ESH: "Everyone sucks here", NAH: "No assholes here",
};
