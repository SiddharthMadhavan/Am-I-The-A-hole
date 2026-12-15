"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clipboard, FastForward, Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { actors, animations, assetReport, backgrounds, cast, foregrounds, scores, sounds, type Actor, type ScoreId, type SoundId } from "../../lib/courtroom/assets";
import { perspectives, type Perspective } from "../../lib/courtroom/camera";
import { placements, type BackgroundKey, type ForegroundKey, type Placement } from "../../lib/courtroom/scene";
import { DialoguePanel, StageFrame, useCourtRuntime } from "./stage";
import { AudioControls } from "./trial";
import { defaultAudio } from "../../lib/courtroom/audio";
import { defaultDialogue } from "../../lib/courtroom/dialogue";

const defaultLine = "The record gives us **a different answer.** Observe how dialogue pauses, wraps, and animates across this stage.";

export default function AssetLab() {
  const { runtime, state, canvasRef } = useCourtRuntime("phoenix");
  const [actor, setActor] = useState<Actor>("phoenix"), [clip, setClip] = useState("idle"), [placement, setPlacement] = useState<Placement>({ ...placements.phoenix });
  const [background, setBackground] = useState<BackgroundKey>("panorama"), [foreground, setForeground] = useState<ForegroundKey>("left"), [checker, setChecker] = useState(false);
  const [speed, setSpeed] = useState(1), [camera, setCamera] = useState<Perspective>("phoenix"), [zoom, setZoom] = useState(1), [duration, setDuration] = useState(850);
  const [frame, setFrame] = useState({ index: 0, total: 4, name: "idle", playing: true, duration: 1200 });
  const [sound, setSound] = useState<SoundId | ScoreId>("desk-slam");
  const [line, setLine] = useState(defaultLine);
  const [copied, setCopied] = useState(false), [graphic, setGraphic] = useState<"objection"|"hold-it"|"take-that">("objection");
  useEffect(() => {
    if (!runtime) return;
    runtime.setDebugPlacement({ actor, placement, background, foreground, checker });
  }, [runtime, actor, placement, background, foreground, checker]);
  useEffect(() => {
    if (!runtime) return;
    const read = () => {
      const sprite = runtime.sprites[actor];
      setFrame({ index: sprite.index, total: sprite.clip.frames.length, name: sprite.name, playing: sprite.playing && !sprite.paused, duration: sprite.clip.durationMs[sprite.index] });
    };
    const timer = setInterval(read, 70); return () => clearInterval(timer);
  }, [runtime, actor]);
  const playClip = (name = clip) => {
    const selected = animations[actor][name];
    setFrame({ index:0, total:selected.frames.length, name, playing:true, duration:selected.durationMs[0] });
    runtime?.playDebugClip(actor, name, speed);
  };
  const selectActor = (value: Actor) => {
    setActor(value); setPlacement({ ...placements[value] }); setClip("idle"); setSpeed(1); setZoom(1);
    setFrame({ index:0, total:animations[value].idle.frames.length, name:"idle", playing:true, duration:animations[value].idle.durationMs[0] });
    setBackground(value === "judge" ? "judge" : "panorama"); setForeground(value === "judge" ? "judge" : value === "phoenix" ? "left" : "right"); setCamera(value);
    if (runtime) { runtime.playDebugClip(value, "idle", 1); runtime.debugCut(value); }
  };
  const reset = () => { selectActor("phoenix"); setChecker(false); setDuration(850); setSound("desk-slam"); setCopied(false); setGraphic("objection"); setLine(defaultLine); runtime?.setSpeed(defaultDialogue.speed); runtime?.setAutoplay(defaultDialogue.autoplay); runtime?.setAudio(defaultAudio); };
  const playDialogue = () => {
    const pose = clip.endsWith("_talk") || clip === "nervous" ? clip : clip === "point_idle" || clip === "objection" ? "point_talk" : clip + "_talk";
    void runtime?.runScript([{ type: "DIALOGUE", payload: { speaker: actor, text: line, talkPose: animations[actor][pose] ? pose : "talking" } }], { reset: false });
  };
  const previewSound = async () => {
    if (!runtime) return;
    await runtime.audio.unlock();
    if (sound in scores) runtime.audio.requestMusic(sound as ScoreId);
    else void runtime.audio.play(sound as SoundId);
  };
  const testObjection = () => {
    const objector = actor === "judge" ? "phoenix" : actor;
    if (actor === "judge") selectActor(objector);
    void runtime?.runScript([{ type: "OBJECTION", payload: { actor: objector, graphic } }, { type: "DIALOGUE", payload: { speaker: objector, text: "The evidence speaks for itself!", talkPose: "point_talk" } }], { reset: false });
  };
  const configuration = JSON.stringify({ actor, placement, camera: { perspective: camera, zoom, duration }, background, foreground }, null, 2);
  const copy = async () => { try { await navigator.clipboard.writeText(configuration); setCopied(true); } catch { setCopied(false); } };
  const loading = state.phase === "loading", sprite = animations[actor][clip];
  return <div className="court-lab">
    <header className="lab-header"><Link href="/courtroom"><ArrowLeft size={18}/> Courtroom</Link><div><span>DEVELOPMENT / 01</span><h1>Asset playground</h1></div><button className="court-outline" onClick={reset}><RotateCcw size={17}/> Reset all</button></header>
    <div className="lab-main">
      <div className="lab-preview">
        <StageFrame canvasRef={canvasRef} onAdvance={() => runtime?.advance()}>
          <div className="lab-stage-tag">{loading ? "LOADING " + Math.round(state.progress * 100) + "%" : cast[actor].name.toUpperCase() + " / " + frame.name.toUpperCase()} <span>{frame.index + 1}/{frame.total}</span></div>
          <DialoguePanel view={state.dialogue} hidden={state.dramatic}/>
        </StageFrame>
        <div className="lab-transport"><button title="Previous frame" aria-label="Previous frame" onClick={() => {runtime?.sprites[actor].step(-1);runtime?.scene.render();}} disabled={loading}><SkipBack/></button>
          <button title={frame.playing ? "Pause animation" : "Resume animation"} aria-label={frame.playing ? "Pause animation" : "Resume animation"} disabled={loading} onClick={() => runtime?.toggleDebugAnimation(actor, clip)}>{frame.playing ? <Pause/> : <Play/>}</button>
          <button title="Next frame" aria-label="Next frame" onClick={() => {runtime?.sprites[actor].step(1);runtime?.scene.render();}} disabled={loading}><SkipForward/></button>
          <button title="Replay animation" aria-label="Replay animation" onClick={() => playClip()} disabled={loading}><RotateCcw/></button>
          <div><strong data-testid="frame-indicator">FRAME {frame.index + 1} / {frame.total}</strong><small>{frame.duration} ms · {frame.playing ? "Playing" : "Held"}</small></div>
          <div className="lab-track"><i style={{ width: ((frame.index + 1) / frame.total * 100) + "%" }}/></div>
        </div>
        <section className="lab-notes"><h3>Asset inspection</h3><p>{assetReport.clips} clips · {assetReport.uniqueFrames} individual frame files · {assetReport.frameReferences} references</p><ul>{[...assetReport.warnings,...state.warnings,...(runtime ? Array.from(runtime.audio.warnings) : [])].map((w, i) => <li key={i}>{w}</li>)}</ul>
          <div className="lab-copy"><h3>Placement configuration</h3><button className="court-outline" onClick={copy}><Clipboard size={15}/> {copied ? "Copied" : "Copy configuration"}</button></div><textarea readOnly aria-label="Placement configuration JSON" value={configuration}/></section>
      </div>
      <div className="lab-controls">
        <section><h2>01 / Character & animation</h2><label>Character<select aria-label="Character" value={actor} onChange={e => selectActor(e.target.value as Actor)}>{actors.map(a => <option key={a} value={a}>{cast[a].name}</option>)}</select></label>
          <label>Animation<select aria-label="Animation" value={clip} onChange={e => {setClip(e.target.value);playClip(e.target.value);}}>{Object.keys(animations[actor]).map(c => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}</select></label>
          <p className="lab-caption">{sprite.frames.length} frames · {sprite.durationMs.reduce((a,b)=>a+b,0)} ms · {sprite.loop ? "Looping" : "One shot"}</p>
          <button className="court-gold" onClick={() => playClip()} disabled={loading}><Play size={17}/> Play selected animation</button>
          <label className="court-slider"><span>Animation speed <b>{speed.toFixed(2)}×</b></span><input aria-label="Animation speed" type="range" min=".25" max="3" step=".25" value={speed} onChange={e => {const s=Number(e.target.value);setSpeed(s);runtime?.setAnimationSpeed(actor,s);}}/></label>
        </section>
        <section><h2>02 / Stage placement</h2>{(["x","y","scale"] as const).map(key => <label className="court-slider" key={key}><span>{key === "scale" ? "Character scale" : key.toUpperCase() + " anchor"} <b>{placement[key]}</b></span><input aria-label={"Character " + key} type="range" min={key === "scale" ? .5 : 0} max={key === "scale" ? 5 : key === "x" ? 1280 : 800} step={key === "scale" ? .05 : 1} value={placement[key]} onChange={e => setPlacement(p=>({...p,[key]:Number(e.target.value)}))}/></label>)}
          <label>Background<select aria-label="Background" value={background} onChange={e => setBackground(e.target.value as BackgroundKey)}>{Object.keys(backgrounds).map(k=><option key={k}>{k}</option>)}</select></label>
          <label>Foreground bench<select aria-label="Foreground bench" value={foreground} onChange={e=>setForeground(e.target.value as ForegroundKey)}>{["none",...Object.keys(foregrounds)].map(k=><option key={k}>{k}</option>)}</select></label>
          <label className="court-check"><input type="checkbox" checked={checker} onChange={e=>setChecker(e.target.checked)}/> Transparency checkerboard</label>
        </section>
        <section><h2>03 / Camera</h2><label>Perspective<select aria-label="Camera perspective" value={camera} onChange={e=>setCamera(e.target.value as Perspective)}>{perspectives.map(k=><option key={k}>{k}</option>)}</select></label>
          <label className="court-slider"><span>Transition duration <b>{duration} ms</b></span><input type="range" min="100" max="2000" step="50" value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label>
          <div className="lab-buttons"><button onClick={()=>runtime?.debugCut(camera)}>Cut</button><button onClick={()=>void runtime?.runScript([{type:"CAMERA_MOVE",payload:{to:camera,duration}}],{reset:false})}>Pan / crossfade</button></div>
          <label className="court-slider"><span>Zoom <b>{zoom.toFixed(2)}×</b></span><input type="range" min="1" max="2.4" step=".05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label><button className="court-outline" onClick={()=>void runtime?.runScript([{type:"CAMERA_ZOOM",payload:{factor:zoom,duration}}],{reset:false})}>Apply zoom</button>
          <div className="lab-buttons"><button onClick={()=>runtime?.camera.screenShake(500,14)}>Screen shake</button><button onClick={()=>runtime?.camera.screenFlash(230,.7)}>Screen flash</button></div>
        </section>
        <section><h2>04 / Dialogue & effects</h2><textarea aria-label="Test dialogue" value={line} onChange={e=>setLine(e.target.value)}/><div className="lab-buttons"><button onClick={playDialogue} disabled={!line.trim()||loading}>Play dialogue</button><button onClick={()=>runtime?.advance()}><FastForward size={16}/> Advance</button></div>
          <label className="court-slider"><span>Text speed <b>{state.speed} cps</b></span><input type="range" min="8" max="80" step="2" value={state.speed} onChange={e=>runtime?.setSpeed(Number(e.target.value))}/></label>
          <label>Objection graphic<select aria-label="Objection graphic" value={graphic} onChange={e=>setGraphic(e.target.value as typeof graphic)}><option value="objection">Objection</option><option value="hold-it">Hold it</option><option value="take-that">Take that</option></select></label>
          <button className="court-outline" disabled={loading} onClick={testObjection}>Test objection sequence</button>
          <label>Sound asset<select aria-label="Sound asset" disabled={!runtime} value={sound} onChange={e=>setSound(e.target.value as SoundId | ScoreId)}><optgroup label="Effects">{Object.keys(sounds).filter(k=>k!=="music").map(k=><option key={k}>{k}</option>)}</optgroup><optgroup label="Score">{Object.entries(scores).map(([id,score])=><option key={id} value={id}>{score.path.split("/").at(-1)?.replace(".mp3","")}</option>)}</optgroup></select></label>
          <button className="court-outline" disabled={!runtime} onClick={previewSound}>Play sound</button>
          <AudioControls runtime={runtime} state={state}/>
        </section>
      </div>
    </div>
  </div>;
}
