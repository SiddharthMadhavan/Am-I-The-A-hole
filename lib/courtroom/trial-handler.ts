import { z } from "zod";
import { BriefSchema, TRIAL_REQUEST_LIMIT, TRIAL_TIMEOUT_MS } from "./brief";
import { conveneAgents } from "./agents";
import { matchesRequestOrigin, rateLimiter, readBody, reply } from "../request-limits";

const allow = rateLimiter(2, 12, 60_000);
const trialRequest = z.object({ consent: z.literal(true), maxRequests: z.literal(TRIAL_REQUEST_LIMIT), brief: BriefSchema }).strict();
export function createTrialHandler(key?: string, fetcher: typeof fetch = fetch, limit = allow) {
  return async (request: Request) => {
    if (!key) return reply({ error: "Trial generation is unavailable. You can play The Spare Key locally." }, 503);
    if (!matchesRequestOrigin(request)) return reply({ error: "Invalid request origin." }, 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "Expected JSON." }, 415);
    let raw: unknown;
    try { raw = await readBody(request, 128_000); }
    catch (error) { return reply({ error: "Invalid or oversized trial request." }, error instanceof RangeError ? 413 : 400); }
    const parsed = trialRequest.safeParse(raw);
    if (!parsed.success)
      return reply({ error: `Return to the office and confirm the verified transcript, participant and budget of up to ${TRIAL_REQUEST_LIMIT} requests.` }, 400);
    const client = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].slice(0,100) : "local";
    if (!limit("trial:" + (client ?? "unknown"), 1)) return reply({ error: "Trial limit reached. Try again in a minute." }, 429, {"Retry-After":"60"});
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TRIAL_TIMEOUT_MS)]);
    try { return reply(await conveneAgents(parsed.data.brief, key, signal, fetcher)); }
    catch { return reply({ error: signal.aborted ? "Trial generation timed out or was cancelled." : "The court could not complete the hearing. Your verified transcript is still available." }, signal.aborted ? 504 : 502); }
  };
}
