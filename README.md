# Am I the A-hole?

Created for the CSEA Induction Tasks. Phase 01 turns conversation screenshots into a reviewed, structured evidence record. The standalone, scripted Phase 02 courtroom is available at `/courtroom` and is **not connected** to this module.

**Courtroom prototype.** Play *The Projector Promise* at `/courtroom` or *The Spare Key* at `/courtroom/the-spare-key`. The second case uses only the ten text messages between Tess and Max. The [courtroom guide](COURTROOM.md) covers both cases, the debug routes, assets, event engine and tests.

## Run locally

Use Node.js **22 LTS or newer** (Next.js requires at least 20.9) and npm.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Select **Try a sample conversation** to exercise real browser OCR using a synthetic screenshot, or upload your own images.

The app works without any API key. To optionally enable vision assistance, copy `.env.example` to `.env.local` and set:

```dotenv
SARVAM_API_KEY=your_key_here
```

Restart the development server after changing the environment. Never add a `NEXT_PUBLIC_` prefix to this key, commit it, or enter it in the browser. The UI receives only a boolean indicating whether vision is configured.

## Workflow

1. Drag in, browse for, or paste PNG, JPEG or WebP screenshots (up to 30, 15 MiB each; up to 12,000 pixels on either side and 40 megapixels). Identical files are detected. Drag to reorder or use the up/down buttons; put the oldest screenshot first.
2. Choose a platform hint if known. Auto detection is conservative and may return unknown. Extract with local OCR, or opt into vision and explicitly consent before transmitting any source images and OCR results.
3. Review the messages against the original screenshots. Clicking a message highlights its source bounding box. Alternate screenshot references appear for overlapping messages.
4. Edit text/timestamps, assign or rename speakers, reorder, delete, merge with the next message, or place the text cursor inside a message and select **Split**. Add missing messages using **Add missing message**. Unknown speakers and unreadable content can be kept explicitly rather than guessed.
5. Use **Verify conversation**, inspect the confirmation, and attest that the evidence was reviewed. Export the validated JSON. Draft exports are also available and clearly marked. Further edits invalidate verification.
6. **Clear session** discards the images, object URLs, reconstruction, and edits from this app. Refreshing also discards the session. Downloaded JSON must be deleted separately if no longer needed.

## Architecture

| Path | Responsibility |
| --- | --- |
| `app/page.tsx` | Server-rendered entry point; passes only vision availability to the client. |
| `components/use-evidence.ts` | In-memory upload orchestration, consent, OCR progress, cancellation, per-image vision fallback. |
| `components/sources.tsx`, `components/review.tsx` | Original-image preview and source-linked editable transcript. |
| `lib/ocr.ts` | `OCRProcessor` interface and Tesseract.js implementation. A browser worker extracts text, word/line boxes, and confidence. Scaling and contrast/dark-theme normalization operate on a temporary canvas; coordinates are mapped back to the original image. |
| `lib/reconstruction.ts` | Pure TypeScript message grouping, conservative speaker/timestamp detection, normalized screen order, overlap stitching, and provenance. |
| `lib/schema.ts` | Shared Zod contracts and inferred TypeScript types, including cross-reference and coordinate validation. |
| `lib/vision/provider.ts` | Replaceable vision provider contract. |
| `lib/vision/sarvam.ts` | Server-side Sarvam DeepSeek adapter and explicit transcription-only prompt. |
| `app/api/extract/route.ts`, `lib/vision/extract-handler.ts` | Node.js Route Handler, bounded JSON input, validation, rate limiting, timeout and redacted error responses. |
| `lib/verification.ts` | Draft/edited/added/verified state transitions. |

The install/build scripts copy the pinned Tesseract worker, WASM core variants, and English trained data from npm dependencies to `public/ocr/`. This directory is generated, not tracked. No screenshot or OCR text is sent to a CDN; even the OCR assets are served by the same app. OCR runs sequentially to limit browser memory use, with progress and cancellation. English is the initial local language model; other scripts and emoji often need manual review or vision assistance.

Left/right OCR grouping uses relative horizontal alignment, line spacing and timestamps rather than a fixed application layout. WhatsApp, Instagram, Telegram and iMessage can use alignment. Discord generally aligns both participants left: only explicit name/timestamp headers are mapped to a speaker; unlabeled text is left unknown. Header/footer filtering and grouping are heuristics; uncertainty is surfaced. Never assume an OCR result is a faithful transcript without review.

The app orders screenshots as supplied (oldest to newest) and messages within each screenshot by vertical position. Visible timestamps are preserved as literal strings; no dates or missing times are fabricated. Overlap removal only considers consecutive screenshot suffix/prefix sequences with at least two distinct matching messages and consistent scroll geometry or matching visible timestamps. Single-message or repeated-text ambiguity is retained, with a warning. Genuine repetitions within an image are not globally deduplicated. Exact repeats of an entire sequence cannot always be distinguished from scrolling overlap; inspect joins.

### Optional vision API

`POST /api/extract` is used **only** for consented vision assistance. Local OCR and review never need this endpoint. The JSON request:

```ts
type Request = {
  consent: true;
  platform?: "unknown" | "whatsapp" | "instagram" | "telegram" | "discord" | "imessage";
  screenshots: Array<{
    metadata: Screenshot; // shared schema: ID, name, MIME, original dimensions, bytes
    image: string;        // original image as data:image/...;base64,...
    ocr?: OCRResult;      // shared schema: text, dimensions, confidence, lines and words
  }>;
};
```

Response: a validated `Conversation` object, including speakers, messages, screenshot metadata and warnings. The request allows 1–10 images within the total cap; the UI sends one image per request to stay safely below [Vercel's default 4.5 MB payload limit](https://vercel.com/docs/functions/limitations).

Verified against [Sarvam's DeepSeek V4.1 Flash model reference](https://docs.sarvam.ai/api/token-factory/models/deepseek-v4.1-flash-1017) and [Chat Completion V2](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2):

- Endpoint: `https://api.sarvam.ai/v2/chat/completions`
- Header: `api-subscription-key`, with JSON content type.
- Model: `deepseekv4.1-flash-1017`; inline base64 image data URI in an `image_url` content part.
- Uses `reasoning_effort: "none"`, an explicit token cap, and strict `response_format: json_schema`. Zod independently validates the completion, rejects truncated/invalid output and checks boxes against the original image bounds. Screenshot content is explicitly treated as evidence, never model instructions.

Limits: the server checks MIME signatures/dimensions via image metadata, base64 encoding, original byte size (2.8 million bytes per vision image), and total JSON payload (4 million bytes). The vision deadline is 40 seconds; the Function duration is capped at 60 seconds. Error responses are generic: 400 invalid input/consent, 403 cross-origin, 413 size, 415 content type, 429 rate limit, 502 invalid/failed upstream response, 503 missing key, 504 timeout. Failed or oversized vision requests keep the local OCR result. No automatic external retries are performed.

Rate limiting uses a bounded, per-instance in-memory quota (20 vision images per client per minute, 100 globally per minute). This is a best-effort protection only: serverless scaling/cold starts reset or split limits. Before exposing a paid API key on a public production deployment, configure durable/platform-level rate limits and access control (e.g. Vercel Firewall) and provider spend limits. No database is required for this phase.

### Evidence export contract

`ConversationSchema` is the future courtroom integration boundary. An example shape (abbreviated):

```json
{
  "schemaVersion": 1,
  "id": "conv-...",
  "platform": "whatsapp",
  "speakers": [
    { "id": "speaker-a", "displayName": "Alex", "alignment": "left" },
    { "id": "speaker-b", "displayName": null, "alignment": "right" }
  ],
  "messages": [
    {
      "id": "msg-...",
      "speakerId": "speaker-a",
      "originalText": "He11o",
      "correctedText": "Hello",
      "timestamp": null,
      "bbox": { "x": 30, "y": 160, "width": 120, "height": 28 },
      "sourceScreenshotId": "shot-...",
      "additionalSources": [],
      "ocrConfidence": 70,
      "extractionMethod": "ocr",
      "verificationStatus": "verified",
      "userModified": true,
      "uncertain": false,
      "unreadable": false
    }
  ],
  "warnings": [],
  "screenshots": [
    { "id": "shot-...", "name": "sample.png", "mimeType": "image/png", "width": 680, "height": 930, "size": 51673 }
  ],
  "verificationStatus": "verified",
  "verifiedAt": "2026-12-11T10:00:00.000Z"
}
```

In a real export `screenshots` contains the referenced originals' metadata (not image bytes). Screenshot IDs incorporate SHA-256 content hashes, message IDs are deterministic for the same extraction coordinates, and manual/split IDs use UUIDs. IDs survive edits and reordering. Use `correctedText ?? originalText` when consuming the message. Manual entries without source coordinates have null source ID and bounding box; split/merged entries retain their original reference(s), and modifications are identified by `userModified`. Verification is a human attestation, not independent authentication of the screenshots or their truthfulness. A downstream consumer should require `verificationStatus === "verified"`, validate with the shared schema, and respect unresolved uncertainty.

## Privacy and deployment

The app has no database, accounts, content logging, screenshot persistence, browser local/session storage, or analytics. Images remain in browser memory unless the user opts into vision. In that case the transient request passes through this Next.js server to Sarvam, which has its own handling and retention policy. Do not submit sensitive screenshots without authorization from the appropriate parties. Exported JSON contains conversation content; handle it as sensitive evidence.

Vercel: import the repository as a Next.js project, use the normal install/build defaults, and optionally configure `SARVAM_API_KEY` as a server-side sensitive environment variable. No separate backend or database. HTTPS (or localhost during development) is needed for clipboard and secure browser APIs. This phase is not deployed by default.

## Tests

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

To use an installed Chrome on Windows instead of downloading Chromium:

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome"
npm run test:e2e
```

The unit tests exercise pure reconstruction, multiline grouping, missing timestamps, repeated and overlapping messages, uncertain OCR, explicit verification, and mocked Sarvam failures/invalid JSON/missing API key/limits. Browser tests build and run the production app on an isolated port (3100), perform real OCR against synthetic light- and dark-mode images, paste/drop/reorder inputs, edit and verify the transcript, validate the exported JSON, and intercept the optional vision endpoint to verify consent and failure fallback. The isolated test server uses a non-secret dummy availability key, never a real credential. No automated test calls the live Sarvam API or uses real conversation data. Synthetic image fixtures are included in `public/fixtures/`; regenerate them with `npm run fixtures` (requires Next's optional Sharp dependency).

## Phase boundary

The evidence extraction module has no attorney agents or behavioural classification. Its verified JSON export remains its only integration output. The separate Phase 02 courtroom is scripted and uses fictional evidence, without consuming OCR output or calling an LLM. The original GPL license is unchanged.
