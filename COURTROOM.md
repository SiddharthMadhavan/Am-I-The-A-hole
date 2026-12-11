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

Click **Start trial**. The active stage contains the original supplied PC textures, a blue short-name plate, serif typewriter dialogue and the advance chevron; no persistent case header or progress strip covers the artwork. Dialogue auto-advances by default at 24 characters per second, including punctuation pauses and a short reading hold. Click the stage, press Space/Enter, or use the chevron to complete a page instantly; advance again to go to the next page/line. Open **Options** (or press Escape) for pause/resume, restart, playback, court record, dialogue history, mute, settings, fullscreen and return to title. Opening a drawer temporarily pauses active proceedings.

The record contains five fictional messages and two explicitly labeled disputed interpretations. The script presents and highlights individual exhibits, challenges interpretations, accepts the actual messages, rejects unsupported claims, and produces a reasoned fictional verdict. The judge intervenes at relevant evidence disputes rather than after every exchange.

Audio initializes only after an interaction. The supplied dialogue blip has a different playback rate and interval for each speaker; a short synthesized electronic tone is the fallback. The supplied OST, `public/assets/audio/trial-music.mp3`, is enabled by default and loops once beneath dialogue in court. It begins only after interaction (on Start trial, or when the office prologue enters court). Master, dialogue, effects, and music gain controls are independent. Muting changes the master gain, rather than restarting the track. The original silence was caused by the music preference defaulting off and reset/scene transitions not explicitly requesting the track. Scene intent is now separate from preference; a generation guard prevents stale decode completions from stacking loops on restart. Returning to the title or leaving the route stops the source.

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

The stage is always **1280 × 720** internally. A ResizeObserver proportionally scales the whole stage and letterboxes at other aspect ratios. Cropped PC sprites retain a 768 × 480 logical registered canvas (equivalent to the previous 384 × 240 playfield), with source origins and optional density in `origins.json`. Each is drawn at a character-specific anchor and uniform scale; the 2× density of selected native crops does not change their on-screen proportions. Desk poses have a fixed pose-level hand-contact offset, not per-frame automatic cropping. The dedicated Phoenix face clip is deliberately framed as a close-up. Panoramic shots render the supplied wall as a continuous world with the attorneys and their benches at fixed world positions; judge, office and evidence shots use separate background layers. Crossfades use an offscreen snapshot. React never advances a frame timer or re-renders the Canvas per animation frame.

## Assets and inspection

The runtime uses **51 clips / 200 frame references / 150 distinct transparent WebP files**. All 150 character assets are reconstructed exclusively from the supplied original PC character atlases (Phoenix Wright, Miles Edgeworth and the **grey-bearded** judge). This revision replaced the remaining 90 legacy-derived files and kept the 60 previously verified native crops. No mobile/legacy character image contributes pixels to the runtime. The historical asset directories and original PC-update guides remain unchanged.

The rebuilt sprites retain the original per-frame durations, clip order, loop flags and logical 768 × 480 registration. Source assemblies use actual atlas heads, facial overlays, sleeves, hands, hair, cups, evidence paper and robe tiles. Frame hashes and the three source-atlas hashes are recorded in `characters/native-pc-frames.json`. Verified source-derived frames retain a 2× density, independently of their logical registered size. Where a complete source assembly was not verified, the nearest authentic PC pose replaces the original guide interval (see the explicit substitution list below).

The browser-ready assets live in:

```text
public/assets/
  pc/
    characters/       # registered WebP crops, animations.json and origins.json
    backgrounds/      # 6400 × 1080 panorama, judge, witness and wide views
    foreground/       # supplied attorney desks and judge bench
    ui/               # talk_bg.png, name_bg.png, select_arrow.png and menu textures
    fonts/            # locally bundled Ace-Attorney.ttf
    effects/          # supplied Objection!, Hold it!, Take that!, and gavel
    evidence/         # supplied evidence imagery
    asset-report.json
  backgrounds/office.webp
  audio/              # supplied dialogue/sound/music files, including trial-music.mp3
```

The renderer uses the source textures with nine-slice dialogue-panel borders, a restrained navy tint, and proportional placement. The supplied `Ace-Attorney.ttf` is bundled locally under `public/assets/pc/fonts/`; it is a retro pixel-style typeface rather than the serif face in the HD screenshot reference. The dialogue uses the supplied font at 50px with a 49px line height and the nameplate uses it at 35px. The runtime waits for it to load before calculating pagination; Georgia is only a load-failure fallback. Text line ranges are measured using the same family, weight and size as the panel and fixed before the typewriter starts. The original art, audio and previous extraction assets are preserved.

To add a clip, put transparent registered WebP or PNG crops under the appropriate actor directory in `public/assets/pc/characters` and extend its `animations.json` with:

```json
{
  "frames": ["attorney-a/my_pose/000.png", "attorney-a/my_pose/001.png"],
  "durationMs": [120, 220],
  "loop": true
}
```

Add a corresponding origin entry keyed by the complete public URL in `origins.json`: `[left, top, density]` (density defaults to 1). The typed registry automatically discovers clips, and the playground lists them. Use the playground checkerboard with the bench hidden to inspect transparency; then restore the desired background and bench and tune X, Y and scale. Copy the placement JSON, update `placements` in `scene.ts` and `cameraPositions` in `camera.ts`. Add a mapping to `restingPose` or `defaultFollow` in `sprite.ts` when the new clip has a meaningful resting or follow-up pose. Unavailable poses fall back to idle or talking rather than inventing a frame.

## PC pose substitutions

The complete machine-readable list is [pose-substitutions.json](public/assets/pc/characters/pose-substitutions.json). Replacements preserve the authored duration; no non-PC pixels are used.

| Actor / motion | Nearest verified PC pose |
| --- | --- |
| Phoenix desk / paper talking | Actual planted-hands and vertical-paper speaking poses; verified native hand motion used in desk/evidence action clips. |
| Phoenix thinking | Actual finger-at-chin pose and small-mouth tile; neutral holds replace unverified blink or large-mouth intervals. |
| Phoenix conceding | Actual downcast standing pose instead of isolated bowed-head transitions. |
| Phoenix embarrassed | Actual hand-behind-head neutral, grin and speaking variants. |
| Phoenix coffee drinking | Actual mug-held pose instead of the incomplete drinking torso transition. |
| Phoenix coffee spill | Actual spill/cup pixels and open/eyeless variants; intermediate drips/eye tiles simplified. |
| Phoenix hair reaction | Actual isolated hair clumps placed at the guide's approximate positions; native idle body. |
| Edgeworth pointing / confident | Actual pointing and open-palms smirk; repeated neutral holds where blink tiles were not verified. |
| Edgeworth thinking | Actual finger-at-temple pose and verified mouth tiles; alternate blink intervals repeat the hold. |
| Edgeworth desk slam | Authentic raised fist repeated for the unverified open-palm transition, then planted hand. |
| Edgeworth shocked | Authentic wide-eyed reaction followed by the gritted recoil; extended-arm intermediate replaced. |
| Edgeworth concede | Actual open-palms pose before authentic bow, instead of an incomplete extended-arm tile. |
| Grey-bearded judge rulings | Authentic grey-bearded neutral/blink/speaking variants when distinct ruling gestures are unavailable. |

To re-run the extraction of the 90 newly rebuilt frames, use the original atlas PNGs as arguments (the previously verified 60 are checked-in native crops):

```sh
node scripts/rebuild-pc-sprites.mjs "/path/Phoenix Wright.png" "/path/Miles Edgeworth.png" "/path/The Judges.png" --apply
```

Without `--apply`, the script produces a source-variant review board in the ignored `.tmp-court/pc-rebuild/` directory. The old frame files are sampled only for position matching, never composited into a sprite. The generated runtime files and complete provenance map are included with the project.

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

The browser suite launches the production build on port 3100. It validates every manifest clip through the playground, frame-stepping, scene changes, interruption/rulings/verdict, restart/pause, keyboard advance, effect controls, letterboxing, fullscreen, and the office route. It checks actual Web Audio blip playback/skip synchronization, MP3 decoding and nonzero sample energy, a running AudioContext clock under dialogue, mute/unmute, volume, restart and office entry, and the locally rendered supplied Ace Attorney font and fixed line ranges. It records visual checkpoints in `test-results/courtroom/`; selected final captures are in [artifacts/courtroom-pc/rebuilt](artifacts/courtroom-pc/rebuilt/). The latest unit suite verifies all 150 file hashes and source registrations in addition to the event tests. Chrome confirmed the actual custom font family Ace Attorney and PostScript name Ace-Attorney, and decode the OST at 115.009 seconds with nonzero PCM samples and a continuously advancing playback clock. The headless environment does not provide physical speaker monitoring. The accelerated walkthrough covers the entire scripted event sequence. The prior default-speed walkthrough reached the verdict in about **3 minutes 59 seconds**. For default-speed real-time playback on Windows:

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome" # optionally use installed Chrome
$env:COURTROOM_REALTIME = "1"
npm run test:e2e -- tests/e2e/courtroom.spec.ts
```

The unit suite also deterministically exercises every frame duration, one-shot transitions, fallbacks, cancellation, interruption modes, pagination and script validation. Existing OCR tests remain separate.

## Deployment

Import the repository as a normal Next.js project on Vercel. The courtroom and debug routes require only static asset serving and ordinary React client hydration. No server game engine, Python process, database, or additional external service is introduced. Keep the supplied assets within the authorized project; the source artwork and audio are not relicensed by the application.
