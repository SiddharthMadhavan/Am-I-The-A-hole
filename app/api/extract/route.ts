import { createExtractHandler } from "../../../lib/vision/extract-handler";
import { SarvamVisionProvider } from "../../../lib/vision/sarvam";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  const key = process.env.SARVAM_API_KEY?.trim();
  return createExtractHandler(key ? new SarvamVisionProvider(key) : null)(request);
}
