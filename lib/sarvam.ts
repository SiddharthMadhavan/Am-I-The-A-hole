import { z } from "zod";

export const SARVAM_ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
export const SARVAM_MODEL = "deepseekv4.1-flash-1017";

export async function completeStructured<S extends z.ZodType>(options: {
  key: string; fetcher: typeof fetch; signal: AbortSignal; name: string; schema: S;
  messages: { role: "system" | "user"; content: string | object[] }[]; maxTokens: number;
}): Promise<z.output<S>> {
  const { key, fetcher, signal, name, schema, messages, maxTokens } = options;
  signal.throwIfAborted();
  const response = await fetcher(SARVAM_ENDPOINT, {
    method: "POST", signal, cache: "no-store", headers: { "content-type": "application/json", "api-subscription-key": key },
    body: JSON.stringify({ model: SARVAM_MODEL, reasoning_effort: "none", max_tokens: maxTokens, stream: false, messages,
      response_format: { type: "json_schema", json_schema: { name, strict: true, schema: z.toJSONSchema(schema) } } }),
  });
  if (!response.ok) throw new Error("Provider request failed.");
  const envelope = z.object({ choices: z.array(z.object({ finish_reason: z.literal("stop"),
    message: z.object({ content: z.string().min(1).max(500000) }) })).length(1) }).parse(await response.json());
  return schema.parse(JSON.parse(envelope.choices[0].message.content));
}
