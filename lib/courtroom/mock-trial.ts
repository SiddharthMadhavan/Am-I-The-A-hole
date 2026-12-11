import { EvidenceSchema, type CourtEventInput, type ScriptStepInput, type Evidence } from "./events";
import type { Actor, Speaker } from "./assets";
import type { Perspective } from "./camera";

export const caseInfo = { number: "07–A", title: "The Projector Promise", subtitle: "Morgan v. Riley", charge: "A missed return, a canceled movie night, and a disputed promise." };
export const fictionalEvidence: Evidence[] = [
  { id: "E01", speaker: "Morgan", time: "Friday · 14:08", message: "Can I have the projector back by six? Film night starts at 6:30.", description: "The original request. It establishes the preferred return time.", status: "unreviewed", kind: "message" },
  { id: "E02", speaker: "Riley", time: "Friday · 14:10", message: "I'll try! My train gets in at 5:40, so it might be tight.", description: "A qualified response, not an unconditional commitment.", status: "unreviewed", kind: "message" },
  { id: "E03", speaker: "Morgan", time: "Friday · 14:12", message: "If it's running late, just tell me. We can move the start to seven.", description: "An explicit accommodation with a request for advance notice.", status: "unreviewed", kind: "message" },
  { id: "E04", speaker: "Riley", time: "Friday · 18:42", message: "Sorry, only just got off the train. I'll be there in twenty.", description: "The first recorded update arrived after the requested return time.", status: "unreviewed", kind: "message" },
  { id: "E05", speaker: "Morgan", time: "Friday · 18:44", message: "Everyone left. I wish you'd told me earlier.", description: "The consequence Morgan reported in the chat.", status: "unreviewed", kind: "message" },
  { id: "C01", speaker: "Morgan's interpretation", time: null, message: "Riley made a definite promise to return the projector by 6:00.", description: "A disputed inference, not a verbatim message from the conversation.", status: "unreviewed", kind: "interpretation" },
  { id: "C02", speaker: "Riley's interpretation", time: null, message: "Because Morgan offered seven o'clock, no earlier update was necessary.", description: "A disputed inference about the condition attached to the new time.", status: "unreviewed", kind: "interpretation" },
].map(e => EvidenceSchema.parse(e));

const dialogue = (speaker: Speaker, text: string, talkPose = "talking", restPose?: string): CourtEventInput => ({ type: "DIALOGUE", payload: { speaker, text, talkPose, restPose } });
const cut = (to: Perspective, crossfadeMs = 0): CourtEventInput => ({ type: "CAMERA_CUT", payload: { to, crossfadeMs } });
const pan = (to: Perspective, duration = 850): CourtEventInput => ({ type: "CAMERA_MOVE", payload: { to, duration } });
const anim = (actor: Actor, pose: string, follow?: string | null, wait = true): CourtEventInput => ({ type: "ANIMATION", payload: { actor, pose, follow, wait } });
const present = (id: string, challenged = false): CourtEventInput => ({ type: "PRESENT_EVIDENCE", payload: { id, challenged } });
const hide: CourtEventInput = { type: "HIDE_EVIDENCE", payload: {} };
const wait = (duration: number): CourtEventInput => ({ type: "WAIT", payload: { duration } });
const objection = (actor: "phoenix" | "edgeworth", graphic: "objection" | "hold-it" | "take-that" = "objection"): CourtEventInput => ({ type: "OBJECTION", payload: { actor, graphic } });
const sound = (sound: "desk-slam" | "evidence" | "shock" | "ruling" | "transition", delayMs = 0): CourtEventInput => ({ type: "PLAY_SOUND", payload: { sound, delayMs } });
const zoom = (factor: number, duration = 450): CourtEventInput => ({ type: "CAMERA_ZOOM", payload: { factor, duration } });
const accepted = (id: string): CourtEventInput => ({ type: "ACCEPT_EVIDENCE", payload: { id } });
const rejected = (id: string): CourtEventInput => ({ type: "REJECT_EVIDENCE", payload: { id } });

export const officePrologue: ScriptStepInput[] = [
  { type: "SCENE_CHANGE", payload: { scene: "office", to: "office", duration: 900 } },
  dialogue("narrator", "Friday evening. The office is quiet, but one case file is still open. A borrowed projector, two friends, and an argument that began with a single text."),
  dialogue("phoenix", "A promise, or only a possibility? That's the question. I'd better read the entire conversation before walking into court."),
  { type: "SCENE_CHANGE", payload: { scene: "courtroom", to: "judge", duration: 800 } },
];

// Original fictional dispute. An objection trigger runs in parallel with the
// active line, so the counterargument genuinely interrupts its text playback.
export const mockTrial: ScriptStepInput[] = [
  cut("judge", 420),
  dialogue("judge", "Court is now in session for the matter of Morgan and Riley. The question before us is whether a broken promise ruined a community film night."),
  anim("judge", "look_left", "idle"),
  dialogue("judge", "Counsel, we will distinguish what the messages establish from what either person merely assumes."),
  cut("phoenix", 380),
  dialogue("phoenix", "Thank you, Your Honor. Riley borrowed a projector, and Morgan asked for it back by six. My client says a delayed train was never meant to become a personal insult."),
  present("E01"),
  dialogue("phoenix", "This first message is a request. It gives us a time, a reason, and a very understandable expectation.", "evidence_talk"),
  hide,
  anim("phoenix", "thinking"),
  dialogue("phoenix", "But the next reply was qualified. Riley explained the journey and warned that the timing might be difficult. That is important context.", "thinking_talk"),
  { parallel: [
    dialogue("phoenix", "If Morgan knew that the return depended on a train, then the defense submits that there was no reason to expect a firm six o'clock deadline under any circumstances—", "confident_talk"),
    { type: "INTERRUPT_DIALOGUE", payload: { at: { kind: "word", value: 17 }, preserve: true } },
  ] },
  objection("edgeworth"),
  dialogue("edgeworth", "That conclusion does not follow, Wright. An uncertain arrival is one thing. Failing to communicate a delay is another.", "point_talk"),
  present("E04"),
  dialogue("edgeworth", "The record shows the first update arrived at 6:42. By then, the projector was already forty-two minutes past the requested return time.", "evidence_talk"),
  hide,
  dialogue("edgeworth", "My client had invited people. The equipment was not there, and the only person who could explain its absence had remained silent.", "confident_talk"),
  pan("phoenix"),
  { parallel: [anim("phoenix", "shocked", "nervous"), sound("shock"), { type: "SCREEN_SHAKE", payload: { duration: 330, strength: 9 } }] },
  dialogue("phoenix", "Forty-two minutes...? I won't dispute the timestamp. But you have quietly changed the claim from a promise about arrival to a duty to give notice.", "nervous", "nervous"),
  present("E02"),
  dialogue("phoenix", "Read Riley's exact words: **I'll try.** That is not 'I guarantee it.' The distinction is not a technicality. It is what the two friends actually said.", "evidence_talk"),
  hide,
  cut("judge", 280),
  anim("judge", "thinking"),
  present("C01", true),
  dialogue("judge", "The alleged definite promise is disputed. Let us examine the words, not the intentions that counsel wishes to attach to them.", "talking"),
  anim("judge", "reject", "reject_talk"),
  rejected("C01"),
  dialogue("judge", "The claim of an unconditional six o'clock promise is rejected. It cannot be established from a qualified reply. The original request remains part of the record.", "reject_talk"),
  hide,
  present("E02"),
  anim("judge", "approve", "approve_talk"),
  accepted("E02"),
  dialogue("judge", "The message itself is accepted as evidence. That is a separate matter from the interpretation.", "approve_talk"),
  hide,
  cut("phoenix", 280),
  dialogue("phoenix", "Precisely. And there is another message the prosecution has not addressed. Morgan offered a later start time.", "confident_talk"),
  present("E03"),
  dialogue("phoenix", "At 2:12, Morgan wrote that they could move film night to seven. The conversation allows some flexibility. It is not a rigid schedule imposed on Riley.", "evidence_talk"),
  hide,
  { parallel: [
    dialogue("phoenix", "Given that flexibility, the defense argues Riley was entitled to take the later train, return the projector before seven, and treat the matter as settled.", "point_talk"),
    { type: "INTERRUPT_DIALOGUE", payload: { at: { kind: "character", value: 82 }, preserve: false } },
  ] },
  objection("edgeworth", "hold-it"),
  dialogue("edgeworth", "There is a condition on that offer, counsel. The beginning of Morgan's message matters just as much as its ending.", "point_talk"),
  present("E03"),
  zoom(1.12),
  dialogue("edgeworth", "If it is running late, **just tell me.** A flexible deadline requires a timely update. You cannot accept the flexibility and discard the condition that made it possible.", "evidence_talk"),
  zoom(1),
  hide,
  { parallel: [anim("edgeworth", "desk_slam", "desk_talk"), sound("desk-slam", 110), { type: "SCREEN_SHAKE", payload: { duration: 270, strength: 8, delayMs: 110 } }] },
  dialogue("edgeworth", "Morgan could have rescheduled the guests before they arrived. A message sent at 6:42 does not undo the confusion of the preceding hour.", "desk_talk"),
  present("E05"),
  dialogue("edgeworth", "Everyone left. The disappointment was not imaginary. It appears in the very next message.", "evidence_talk"),
  hide,
  pan("phoenix"),
  objection("phoenix", "take-that"),
  dialogue("phoenix", "We have no evidence that Riley meant to leave the group waiting. A late update can be inconsiderate without being a deliberate betrayal.", "point_talk"),
  { parallel: [anim("phoenix", "desk_slam", "desk_talk"), sound("desk-slam", 100), { type: "SCREEN_SHAKE", payload: { duration: 250, strength: 6, delayMs: 100 } }] },
  dialogue("phoenix", "The defense accepts the update was too late. It does not accept that Riley intended to ruin the evening, or that apologizing was meaningless.", "desk_talk"),
  cut("edgeworth", 220),
  anim("edgeworth", "thinking"),
  dialogue("edgeworth", "Intent and impact are different. I concede that the chat does not prove a deliberate insult. It does, however, prove that a requested update arrived only after the problem had occurred.", "thinking_talk"),
  anim("edgeworth", "concede", "idle"),
  cut("wide", 400),
  dialogue("narrator", "For the first time, the two arguments align: the deadline was flexible, but the responsibility to communicate was not."),
  cut("evidence", 380),
  present("C02", true),
  dialogue("phoenix", "Then the remaining dispute is whether the extension removed the need to tell Morgan. I cannot defend that reading of the message."),
  cut("judge", 260),
  anim("judge", "thinking"),
  dialogue("judge", "The extension was conditional. I will reject the interpretation that no earlier update was necessary.", "talking"),
  anim("judge", "reject", "reject_talk"),
  rejected("C02"),
  hide,
  present("E03"),
  anim("judge", "approve", "approve_talk"),
  accepted("E01"), accepted("E03"), accepted("E04"), accepted("E05"),
  dialogue("judge", "The request, the conditional extension, the late update, and Morgan's response are all accepted. They establish what happened, but not every motive alleged by either party.", "approve_talk"),
  hide,
  anim("judge", "thinking"),
  wait(850),
  cut("phoenix", 250),
  anim("phoenix", "embarrassed"),
  dialogue("phoenix", "My client should have sent a message earlier. I can say that plainly without calling them a liar.", "embarrassed_talk"),
  cut("edgeworth", 200),
  dialogue("edgeworth", "And Morgan was entitled to be upset. I would advise both parties to distinguish a missed expectation from a broken guarantee.", "confident_talk"),
  cut("judge", 400),
  zoom(1.11, 650),
  anim("judge", "verdict", "verdict_talk"),
  dialogue("judge", "The court finds no definite promise of a six o'clock return. However, Riley reasonably owed an earlier update and did not provide one. Morgan's frustration was justified.", "verdict_talk"),
  dialogue("judge", "The appropriate resolution is a candid apology for the missed communication and a clearer agreement next time. Neither friend needs to be cast as a villain.", "verdict_talk"),
  { type: "VERDICT", payload: { title: "A communication failure", summary: "Riley did not break an unconditional six o'clock promise, but failed to provide the timely update Morgan requested. Morgan's disappointment was reasonable. Both should agree on a clear return time and contingency in future." } },
];
