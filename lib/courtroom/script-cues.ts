import { type CourtEventInput } from "./events";
import type { Actor, ScoreId, Speaker } from "./assets";
import type { Perspective } from "./camera";

export const dialogue = (speaker: Speaker, text: string, talkPose = "talking", restPose?: string): CourtEventInput => ({ type: "DIALOGUE", payload: { speaker, text, talkPose, restPose } });
export const cut = (to: Perspective, crossfadeMs = 0): CourtEventInput => ({ type: "CAMERA_CUT", payload: { to, crossfadeMs } });
export const pan = (to: Perspective, duration = 850): CourtEventInput => ({ type: "CAMERA_MOVE", payload: { to, duration } });
export const anim = (actor: Actor, pose: string, follow?: string | null, wait = true): CourtEventInput => ({ type: "ANIMATION", payload: { actor, pose, follow, wait } });
export const present = (id: string, challenged = false): CourtEventInput => ({ type: "PRESENT_EVIDENCE", payload: { id, challenged } });
export const hide: CourtEventInput = { type: "HIDE_EVIDENCE", payload: {} };
export const music = (cue: ScoreId): CourtEventInput => ({ type: "SET_MUSIC", payload: { cue } });
export const wait = (duration: number): CourtEventInput => ({ type: "WAIT", payload: { duration } });
export const objection = (actor: "phoenix" | "edgeworth", graphic: "objection" | "hold-it" | "take-that" = "objection"): CourtEventInput => ({ type: "OBJECTION", payload: { actor, graphic } });
export const sound = (sound: "desk-slam" | "evidence" | "shock" | "ruling" | "transition", delayMs = 0): CourtEventInput => ({ type: "PLAY_SOUND", payload: { sound, delayMs } });
export const zoom = (factor: number, duration = 450): CourtEventInput => ({ type: "CAMERA_ZOOM", payload: { factor, duration } });
export const accepted = (id: string): CourtEventInput => ({ type: "ACCEPT_EVIDENCE", payload: { id } });
export const rejected = (id: string): CourtEventInput => ({ type: "REJECT_EVIDENCE", payload: { id } });
