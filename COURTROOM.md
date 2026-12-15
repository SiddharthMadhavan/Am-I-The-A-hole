# Courtroom

Verified conversations and the scripted Spare Key example run on the same courtroom engine. The visual and audio resources are the authorized assets supplied in `assets/`. The original game art is credited to Capcom, with sprite extraction credits in `assets/courtroom-complete-hd/README.md`.

## Launch

```sh
npm ci
npm run dev
```

| Route | Purpose |
| --- | --- |
| `/courtroom` | Play **The Spare Key**, the local example. |
| `/courtroom/the-spare-key` | **The Spare Key** follows Tess and Max's dispute over a birthday dinner. The entire record consists of their ten texts. |
| `/debug/assets` | Inspect every character clip, frame, camera, bench, sound, dialogue, objection, and placement. |
| `/debug/office` | Preview the office, position a character and test scene fades. |
| `/` | Upload, extract and verify a conversation, select a participant, then generate their trial. |

The example and debug routes use local assets. The generated courtroom is opened from a verified transcript. All hearings start with a black episode card. Click it or press Space to continue early.

## Playing the trial

Click **Start trial**. Dialogue appears at 16 characters per second with punctuation pauses. Each completed page waits for you. Click the stage, press Space or Enter, or use the chevron to finish typing early. Advance again to turn the page. **Options** (Escape) lets you enable autoplay, adjust text speed, and open the court record, dialogue history or audio settings. Opening a drawer pauses active proceedings.

Choose **Options → Original conversation** to read both participants' complete text thread in timestamp order. The trial and soundtrack pause while you read. Close the conversation or press Escape to return to the same moment. A trial you paused manually stays paused.

In **The Spare Key**, Tess authorizes Max to water her basil. On Saturday he texts from her home during a birthday dinner. Phoenix and Edgeworth examine what Tess allowed after the guests arrived and why Max expected her to let them stay. The judge cites the message IDs that support the ruling. Restarting restores that case's messages to their initial status.

In Wright’s office, the first interaction starts *Beginning Overture*. It loops through screenshot intake and review. **Options → Mute** carries into court, and returning to the office restores its theme. On a direct courtroom visit, **Start trial** or **Office prologue** unlocks audio.

The same voiced text beat selects the mouth frame and starts the speaker's blip. Between beats the mouth closes on the registered body. Skipping or interrupting a page settles the pose immediately. In the asset playground, **Play dialogue** exercises the selected speaking pose.

| Scene or action | Local score |
| --- | --- |
| Office prologue | Courtroom Lobby ~ Beginning Overture |
| Court enters session | Original trial music |
| Reading the messages or reconstructing the timeline | Logic and Trick |
| Edgeworth's first cross-examination | Pressing Pursuit ~ Cross-Examine |
| A disputed timeline comes into focus | Suspense |
| Phoenix presents Max’s reply | Pressing Pursuit ~ Cornered |
| The court weighs the evidence and gives its verdict | Telling the Truth 2001 |

Add a cue with `{ type: "SET_MUSIC", payload: { cue: "suspense" } }`. The score registry specifies the file, first audible attack and loop boundaries in seconds. The boundaries join matching beats across repeated passages in each supplied recording, before its captured fade-out. The runtime can decode the upcoming cue during dialogue. The old cue stays active until the new one is ready, then the two gain envelopes crossfade over 850 ms. Pause suspends the audio clock. Mute, music volume, restart and route cleanup act on the complete mix.

## Engine architecture

The rendering flow is: **validated script → event runner → scene/camera/sprite/dialogue/audio state → Canvas and DOM stage**.

| Module | Responsibility |
| --- | --- |
| `lib/courtroom/assets.ts` | Typed asset registry, manifest adapter, cast labels, and deduplicating image cache. |
| `lib/courtroom/clock.ts` | Single requestAnimationFrame scheduler with pausable, cancellable waits. Deterministic manual advance is available for tests. |
| `lib/courtroom/sprite.ts` | TypeScript adaptation of the supplied SpritePlayer's manifest/per-frame playback contract; duration-aware loops, one-shots, frame stepping, interruptions, fallbacks and automatic follow-up poses. |
| `lib/courtroom/camera.ts` | Camera presets, bench pans, zoom, fades, crossfades, screen flash and decaying shake. |
| `lib/courtroom/scene.ts` | Canvas stage compositor: background, character, foreground bench, lighting, snapshot transition and dramatic effects. |
| `lib/courtroom/dialogue.ts` | Progressive text reveal, measured pagination, emphasis, punctuation/custom pauses, skip/advance, interruption/resumption and history. |
| `lib/courtroom/audio.ts` | Lazy Web Audio context, cached decoded sounds, independent gain buses, character blip profiles, music and cleanup. |
| `lib/courtroom/events.ts` | Zod-validated discriminated event payloads, evidence record and sequential/parallel script contract. |
| `lib/courtroom/runtime.ts` | Shared state, cancellable event executor, playback settings, evidence rulings, objection sequencing and completion callback. |
| `lib/courtroom/agents.ts` | Phoenix and Edgeworth each make an argument and answer two challenges. The judge weighs all six submissions against the verified record. |
| `lib/courtroom/reactions.ts` | Each role has its own allowed reactions, prompt guidance and matching one-shot gestures and speaking poses. |
| `lib/courtroom/generated-case.ts` | Compiles the submissions into local courtroom events and a perspective-specific verdict. |
| `lib/courtroom/spare-key.ts` | Original Tess–Max text thread, office prologue and trial. |
| `lib/courtroom/cases.ts` | Defines the playable case contract and local Spare Key case. Scripted and generated hearings use the event helpers in `script-cues.ts`. |
| `components/courtroom/` | Thin React stage and playback controls; dialogue/evidence are DOM overlays. Debug routes use the same engines. |

The internal **1280 x 720** stage scales proportionally and letterboxes at other aspect ratios. The logical playfield is 768 x 480. Each WebP uses its registered origin and density in `origins.json`. During a bench pan the two ends of the panorama slide together, each with its own attorney and bench. A hand mask draws only the fingers, cuffs or resting forearm over the desktop. The judge, office and evidence use independent backgrounds. The frame clock updates Canvas directly.

## Assets and inspection

The runtime uses **74 clips, 297 frame references and 165 distinct transparent character frames** reconstructed from the three PC sheets. Only the grey-bearded judge is used. The original PC update guides provide timing and placement.

Run `node scripts/rebuild-pc-sprites.mjs Phoenix.png Edgeworth.png Judges.png --apply` with the three original sheets in that order. The base registration pass joins the speaking tiles. `scripts/pc-reactions.mjs` then assembles head turns, arms, gestures and the judge from native rectangles. The rebuild also packs 18 eyelid positions into `blinks.webp`. `scripts/pc-staging.mjs` sets the final absolute origins, gesture sequences and frame durations. Adjust the gavel contact time in `lib/courtroom/gavel.ts` to move the sound, flash, camera shake and strike together. Source hashes, frame hashes and eyelid rectangles are recorded in `characters/native-pc-frames.json`.

Speech pulses move the mouth and a separate clock briefly closes the eyes during speech and while waiting for input. Each lid stays registered to its own pose. Short gestures and close-ups keep their drawn expression. Pausing the trial freezes both clocks. The asset lab suppresses automatic blinks during manual frame stepping.

To expose a gesture to the agents, add an entry under the appropriate actor in `directions` in `lib/courtroom/reactions.ts`. Set `when` to describe the intended dramatic context, `before` to a non-looping clip and `talk` to a registered speaking pose. The same list supplies the prompt and the validated reaction enum. The seven existing calls return these choices alongside the speeches. New speeches are limited to 100 characters per attorney line and 180 for the ruling. Previously saved trials can still replay their full lines. `perform` schedules silent gestures before dialogue and times impacts. Older replies without a reaction use the scripted pose for counsel or consideration for the judge.

The browser-ready assets live in:

```text
public/assets/
  pc/
    characters/       # registered WebP crops, animations.json and origins.json
    backgrounds/      # 6400 × 1080 panorama, judge, witness and wide views
    foreground/       # supplied attorney desks and judge bench
    ui/               # talk_bg.png, name_bg.png, select_arrow.png and menu textures
    fonts/            # local Shippori Mincho SemiBold and its OFL license
    effects/          # supplied Objection!, Hold it!, Take that!, and gavel
    evidence/         # supplied evidence imagery
    asset-report.json
  backgrounds/office.webp
  audio/              # supplied dialogue/sound/music files, including trial-music.mp3
```

The stage uses the supplied nine-slice panel textures and local Shippori Mincho SemiBold. Dialogue is measured at 31px with 44px line spacing and the speaker plate uses 24px. The runtime loads the face before measuring line breaks and reserves the lines throughout the typewriter reveal.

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

The remaining approximations are documented in [pose-substitutions.json](public/assets/pc/characters/pose-substitutions.json).

| Actor / motion | Nearest verified PC pose |
| --- | --- |
| Phoenix desk and paper | Planted fingers compress on impact. The speaking pose holds the paper upright and the gesture turns it. |
| Phoenix thinking and pointing | The thinking pose has its own lid. The pointing pose shares the standing lid. |
| Phoenix conceding | Actual downcast standing pose instead of isolated bowed-head transitions. |
| Phoenix embarrassed | Actual hand-behind-head neutral, grin and speaking variants. |
| Phoenix coffee | The drinking tile joins the standing jacket at the lapel. The spill cycles four drip tiles and a blink. |
| Edgeworth pointing and confident | Registered speaking poses with independent lids. |
| Edgeworth thinking | Finger at temple with an independent lid and separate mouth tiles. |
| Edgeworth desk slam | Raised hand opens before the palm makes contact with the desk. |
| Edgeworth taken aback | Startled expression, outburst, recoil and braced fist. |
| Edgeworth concede | Actual open-palms pose before authentic bow, instead of an incomplete extended-arm tile. |
| Grey-bearded judge rulings | A nod or head shake settles into the neutral speaking head. The verdict uses the second grey speaking head. |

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

Supported event types are declared in `CourtEventSchema`: scene changes, camera cuts/moves/zooms, dialogue/interrupt/resume, animations, objections, present/hide/accept/reject evidence, sound, flash, shake, wait and verdict. New event producers can use this boundary without knowing Canvas implementation details. The judge speaks the verdict code before the final gavel, and the verdict card cites the supporting messages.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e -- tests/e2e/courtroom.spec.ts
```

The browser suite launches the production build on port 3100 and plays the local and generated cases through their verdicts. It checks speaker framing during dialogue, every manifest clip in the asset playground, interruption history, evidence rulings, case switching, restart, pause, fullscreen, office entry and mobile letterboxing. Web Audio probes identify each decoded track actually started, measure the live music bus, and check loop settings, crossfade timing, mute and volume. Headless verification covers the digital audio signal. Physical speaker output requires local listening. Selected screenshots are in [dialogue-review](artifacts/courtroom-pc/dialogue-review/). To run the full default-speed walkthrough on Windows, use the following settings.

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome" # optionally use installed Chrome
$env:COURTROOM_REALTIME = "1"
npm run test:e2e -- tests/e2e/courtroom.spec.ts
```

The unit suite also deterministically exercises every frame duration, one-shot transitions, fallbacks, cancellation, interruption modes, pagination and script validation. Existing OCR tests remain separate.

## Deployment

Import the repository as a normal Next.js project on Vercel. The courtroom and debug routes require only static asset serving and ordinary React client hydration. The consented generation route calls Sarvam from the server. Playback and the example run locally. Keep the supplied assets within the authorized project; the source artwork and audio are not relicensed by the application.
