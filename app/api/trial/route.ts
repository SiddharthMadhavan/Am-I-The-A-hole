import { createTrialHandler } from "../../../lib/courtroom/trial-handler";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  return createTrialHandler(process.env.SARVAM_API_KEY?.trim())(request);
}
