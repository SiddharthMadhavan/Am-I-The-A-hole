import { matchesRequestOrigin, rateLimiter, readBody, reply } from "../request-limits";
import { imageSize } from "image-size";
import { ExtractRequestSchema, type ExtractRequest } from "../schema";
import { reconstructVision, stitch } from "../reconstruction";
import type { VisionProvider } from "./provider";

export const MAX_REQUEST_BYTES = 4_000_000; // Vercel's limit is 4.5 MB.
export const MAX_VISION_IMAGE_BYTES = 2_800_000;
const MAX_REQUESTS = 20;
const GLOBAL_MAX_REQUESTS = 100;
const WINDOW_MS = 60_000;
const allowRequest = rateLimiter(MAX_REQUESTS, GLOBAL_MAX_REQUESTS, WINDOW_MS);
function validateImages(data: ExtractRequest) {
  for (const { image, metadata } of data.screenshots) {
    const base64 = image.slice(image.indexOf(",") + 1);
    const bytes = Buffer.from(base64, "base64");
    if (bytes.length > MAX_VISION_IMAGE_BYTES) throw new RangeError();
    if (bytes.toString("base64") !== base64 || bytes.length !== metadata.size) throw new Error();
    const info = imageSize(bytes);
    const expectedType = metadata.mimeType === "image/jpeg" ? "jpg" : metadata.mimeType.slice(6);
    if (info.type !== expectedType || info.width !== metadata.width || info.height !== metadata.height ||
      info.width * info.height > 40_000_000) throw new Error();
  }
}
export function createExtractHandler(provider: VisionProvider | null, limit = allowRequest) {
  return async function handle(request: Request): Promise<Response> {
    if (!provider) return reply({ error: "Vision assistance is not configured. Use local OCR." }, 503);
    if (!matchesRequestOrigin(request))
      return reply({ error: "Cross-origin requests are not allowed." }, 403);
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
      return reply({ error: "Expected application/json." }, 415);
    const key = "client:" + (process.env.VERCEL === "1" ? (request.headers.get("x-vercel-forwarded-for") ?? "unknown") : "local").split(",")[0].trim().slice(0, 100);
    let data: ExtractRequest;
    try {
      const parsed = ExtractRequestSchema.safeParse(await readBody(request, MAX_REQUEST_BYTES));
      if (!parsed.success) return reply({ error: "Invalid screenshots, OCR data, or missing consent." }, 400);
      data = parsed.data;
      validateImages(data);
    } catch (error) {
      return error instanceof RangeError
        ? reply({ error: "Screenshot payload exceeds the vision size limit." }, 413)
        : reply({ error: "Invalid image or request data." }, 400);
    }
    if (!limit(key, data.screenshots.length)) return reply({ error: "Too many vision requests. Try again in one minute." }, 429, { "Retry-After": "60" });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]);
    try {
      const results = await Promise.all(data.screenshots.map(async input =>
        reconstructVision(input.metadata, await provider.reconstruct(input, data.platform, signal, data.speakerNames), input.ocr)));
      const conversation = JSON.stringify(stitch(results, data.platform, data.speakerNames));
      if (Buffer.byteLength(conversation, "utf8") > MAX_REQUEST_BYTES)
        return reply({ error: "The reconstructed conversation exceeds the response size limit. Use local OCR or fewer images." }, 502);
      return new Response(conversation, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    } catch {
      // Do not log request payloads, upstream bodies, model output, or user text.
      return reply({ error: signal.aborted ? "Vision assistance timed out. Use local OCR or retry." : "Vision assistance failed or returned invalid data. Use local OCR or retry." }, signal.aborted ? 504 : 502);
    }
  };
}
