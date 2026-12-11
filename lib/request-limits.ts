export function rateLimiter(MAX_REQUESTS: number, GLOBAL_MAX_REQUESTS: number, WINDOW_MS: number) {
  const buckets = new Map<string, { count: number; expires: number }>();
  return function allowRequest(key: string, cost: number) {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.expires <= now) buckets.delete(k);
    if (!buckets.has(key) && buckets.size >= 2000) return false;
    const bucket = buckets.get(key) ?? { count: 0, expires: now + WINDOW_MS };
    const global = buckets.get("global") ?? { count: 0, expires: now + WINDOW_MS };
    if (bucket.count + cost > MAX_REQUESTS || global.count + cost > GLOBAL_MAX_REQUESTS) return false;
    bucket.count += cost; global.count += cost;
    buckets.set(key, bucket);
    buckets.set("global", global);
    return true;
  }
}
export function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
export function matchesRequestOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  const url = new URL(request.url);
  // Next can normalize the internal URL to localhost. Host retains the
  // authority the browser actually contacted, including a non-default port.
  const host = request.headers.get("host") ?? url.host;
  const protocol = process.env.VERCEL === "1" && request.headers.get("x-forwarded-proto") === "https" ? "https:" : url.protocol;
  return origin === protocol + "//" + host;
}
export async function readBody(request: Request, maxBytes: number) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new RangeError();
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
