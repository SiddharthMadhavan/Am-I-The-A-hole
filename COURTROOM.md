# Standalone courtroom prototype

**The Projector Promise — Morgan v. Riley** is a fictional, fully scripted mock case. Its interface and dialogue are original. The visual and audio resources are the authorized assets supplied in `assets/`; the original game art is credited to Capcom (and the supplied sprite extraction credits are preserved in `assets/courtroom-complete-hd/README.md`). No AI or OCR is used in the courtroom.

## Launch

```sh
npm ci
npm run dev
```

| Route | Purpose |
| --- | --- |
| `/courtroom` | Start the trial at the judge's bench, or include the optional office prologue. |
| `/debug/assets` | Inspect every character clip, frame, camera, bench, sound, dialogue, objection, and placement. |
| `/debug/office` | Preview the office, position a character and test scene fades. |
| `/` | Existing, independent evidence extraction application (unchanged). |

The first three routes are static Next.js pages with client-side rendering engines. They work with **no API key, database or network service** beyond serving the local application and its static assets. No interactions in the trial access screenshots, OCR output or the evidence extraction API.

## Playing the trial

Click **Start trial**. Dialogue auto-advances by default at 24 characters per second, including punctuation pauses and a short reading hold. Click the stage, press Space/Enter, or use **Next** to complete a page instantly; advance again to go to the next page/line. Pause/resume, restart, and automatic advancement are available in the bottom transport bar. The top-right tools open the court record, dialogue history, audio settings and fullscreen. Opening a drawer temporarily pauses active proceedings.

The record contains five fictional messages and two explicitly labeled disputed interpretations. The script presents and highlights individual exhibits, challenges interpretations, accepts the actual messages, rejects unsupported claims, and produces a reasoned fictional verdict. The judge intervenes at relevant evidence disputes rather than after every exchange.

Audio initializes only after an interaction. The supplied dialogue blip has a different playback rate and interval for each speaker; a short synthesized electronic tone is the fallback. Music is optional and initially off. Master, dialogue, effect, and music gain controls are independent.

## Engine architecture

The rendering flow is: **validated script → event runner → scene/camera/sprite/dialogue/audio state → Canvas and DOM stage**.

| Module | Responsibility |
| --- | --- |
| `lib/courtroom/assets.ts` | Typed asset registry, manifest adapter, cast labels, and deduplicating image cache. |
| `lib/courtroom/clock.ts` | Single requestAnimationFrame scheduler with pausable, cancellable waits. Deterministic manual advance is available for tests. |
| `lib/courtroom/sprite.ts` | TypeScript adaptation of the supplied SpritePlayer's manifest/per-frame playback contract; duration-aware loops, one-shots, frame stepping, interruptions, fallbacks and automatic follow-up poses. |
| `lib/courtroom/camera.ts` | Configurable camera presets, continuous panoramic pan, zoom, fades/crossfades, screen flash and decaying shake. |
| `lib/courtroom/scene.ts` | Canvas stage compositor: background, character, foreground bench, lighting, snapshot transition and dramatic effects. |
| `lib/courtroom/dialogue.ts` | Progressive text reveal, measured pagination, emphasis, punctuation/custom pauses, skip/advance, interruption/resumption and history. |
| `lib/courtroom/audio.ts` | Lazy Web Audio context, cached decoded sounds, independent gain buses, character blip profiles, music and cleanup. |
| `lib/courtroom/events.ts` | Zod-validated discriminated event payloads, evidence record and sequential/parallel script contract. |
| `lib/courtroom/runtime.ts` | Shared state, cancellable event executor, playback settings, evidence rulings, objection sequencing and completion callback. |
| `lib/courtroom/mock-trial.ts` | Original case, fictional evidence, optional office prologue and scripted proceedings. |
| `components/courtroom/` | Thin React stage and playback controls; dialogue/evidence are DOM overlays. Debug routes use the same engines. |

The stage is always **1280 × 720** internally. A ResizeObserver proportionally scales the whole stage and letterboxes at other aspect ratios. Each sprite image retains its original 384 × 240 registered canvas and is drawn at a character-specific anchor and uniform scale. Desk poses have a fixed pose-level hand-contact offset, not per-frame automatic cropping. The dedicated Phoenix face clip is deliberately framed as a close-up. Panoramic shots render the supplied wall as a continuous world with the attorneys and their benches at fixed world positions; judge, office and evidence shots use separate background layers. Crossfades use an offscreen snapshot. React never advances a frame timer or re-renders the Canvas per animation frame.

## Assets and inspection

The supplied manifest contains **51 clips / 201 references / 173 distinct frame PNGs**. All existing extracted animations are reused, including the Phoenix-only coffee, hair reaction, embarrassment and face close-up clips. The judge's approval, rejection and verdict motions are the supplied approximate pose sequences, not newly invented poses. The gavel graphic is a separate supplied effect.

The browser-ready assets live in:

```text
public/assets/
  characters/           # extracted frame PNGs and adapted animations.json
  backgrounds/          # panorama, judge, witness, office
  foreground/           # left/right/center desks and exact judge bench crop
  effects/              # supplied exclamations, speed lines and gavel
  audio/                # supplied dialogue/sound/music files
  asset-report.json
```

The original sprite sheets/frames remain unchanged in `assets/`. The preparation script validates dimensions, transparency, missing frames and duration counts. It copies only referenced PNGs, repairs only tiny fully enclosed Edgeworth alpha holes, removes identified green sheet-matte fringe on foreground and outer background edges, and extracts the exact matching judge bench from the supplied judge-view image. It does not reprocess the source sprite sheets. The originals are still the source of truth. The panorama's intermediate blur and Edgeworth's lower source resolution are inherent in the supplied materials; the renderer never stretches assets to hide them.

The generated browser-ready files are included in the project and do not require image processing at runtime. To regenerate after adding approved assets (uses the optional Sharp dependency installed with Next.js):

```sh
node scripts/prepare-courtroom-assets.mjs
```

To add a clip, put transparent registered PNGs under the appropriate actor directory in the source pack and extend its `animations.json` with:

```json
{
  "frames": ["attorney-a/my_pose/000.png", "attorney-a/my_pose/001.png"],
  "durationMs": [120, 220],
  "loop": true
}
```

Regenerate the public assets. The typed registry automatically discovers clips, and the playground lists them. Use the playground checkerboard with the bench hidden to inspect transparency; then restore the desired background and bench and tune X, Y and scale. Copy the placement JSON, update `placements` in `scene.ts` and `cameraPositions` in `camera.ts`. Add a mapping to `restingPose` or `defaultFollow` in `sprite.ts` when the new clip has a meaningful resting or follow-up pose. Unavailable poses fall back to idle or talking rather than inventing a frame.

## Add a trial event

Each event has a validated `type` and its own `payload`. The runner accepts `ScriptStepInput[]`: an event or an object with a `parallel` array. All steps are validated before playback. A mismatch stops the trial with an error notice; assets/animation lookups fall back when possible. Use `onComplete` with `runScript` to observe completed events.

```ts
const example = [
  { type: "CAMERA_CUT", payload: { to: "phoenix" } },
  {
    parallel: [
      { type: "DIALOGUE", payload: {
        speaker: "phoenix", text: "The timing of this message changes everything.",
        talkPose: "evidence_talk", restPose: "evidence"
      }},
      { type: "INTERRUPT_DIALOGUE", payload: {
        at: { kind: "word", value: 5 }, preserve: true
      }}
    ]
  },
  { type: "OBJECTION", payload: { actor: "edgeworth", graphic: "objection" } },
  { type: "DIALOGUE", payload: {
    speaker: "edgeworth", text: "Context matters too.", talkPose: "point_talk"
  }},
  { type: "CAMERA_CUT", payload: { to: "phoenix" } },
  { type: "RESUME_DIALOGUE", payload: {} }
] satisfies ScriptStepInput[];
```

An interrupt can be immediate or scheduled by elapsed milliseconds, character, word, or sentence. Interruption freezes the revealed position, records the partial line in history, stops the speaker's blips and transitions to a resting animation. Explicit preservation permits a later `RESUME_DIALOGUE`; an ordinary counterargument does not resume automatically. The `OBJECTION` event is independent: pause, cut, graphic, voice, flash, shake, one-shot pose, then the next scripted line. For `ANIMATION`, looping events complete immediately so a dialogue can follow; one-shot events can wait for completion or play concurrently.

Supported event types are declared in `CourtEventSchema`: scene changes, camera cuts/moves/zooms, dialogue/interrupt/resume, animations, objections, present/hide/accept/reject evidence, sound, flash, shake, wait and verdict. New event producers can use this boundary without knowing Canvas implementation details. AI integration is deliberately not part of this phase.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e -- tests/e2e/courtroom.spec.ts
```

The browser suite launches the production build on port 3100. It validates every manifest clip through the playground, frame-stepping, scene changes, interruption/rulings/verdict, restart/pause, keyboard advance, effect controls, letterboxing, fullscreen, and the office route. It checks actual Web Audio blip playback/skip synchronization and decodes the supplied sound assets. It records visual checkpoints in `test-results/courtroom/`. A default-speed walkthrough reached the verdict in about **3 minutes 59 seconds**, and the accelerated walkthrough covered the entire same event sequence. For default-speed real-time playback on Windows:

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome" # optionally use installed Chrome
$env:COURTROOM_REALTIME = "1"
npm run test:e2e -- tests/e2e/courtroom.spec.ts
```

The unit suite also deterministically exercises every frame duration, one-shot transitions, fallbacks, cancellation, interruption modes, pagination and script validation. Existing OCR tests remain separate.

## Deployment

Import the repository as a normal Next.js project on Vercel. The courtroom and debug routes require only static asset serving and ordinary React client hydration. No server game engine, Python process, database, or additional external service is introduced. Keep the supplied assets within the authorized project; the source artwork and audio are not relicensed by the application.
