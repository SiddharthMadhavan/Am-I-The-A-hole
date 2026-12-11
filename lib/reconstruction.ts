import { ConversationSchema, VisionResultSchema, participantIds, type BoundingBox, type Conversation, type Message, type OCRLine, type OCRResult, type Platform, type Screenshot, type SpeakerId, type SpeakerNames, type VisionResult } from "./schema";

export const LOW_CONFIDENCE = 75;
const timePattern = /(?:\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?[AP]M)?\b)/i;
const trailingTime = new RegExp(`\\s*(${timePattern.source})\\s*[✓✔]*$`, "i");
const interfaceText = /^(?:type a message|message(?:\.\.\.|…)?|send a message|write a message|search|online|last seen.*|active now|typing\.*|direct messages|messages|chat|chats|calls|settings|today|yesterday|new messages|unread messages|messages are end-to-end encrypted.*|swipe up.*)$/i;
const dateDivider = /^(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?:,?\s+\d{1,2}(?:\s+\w+)?)?$|^\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*(?:\s+\d{4})?$/i;

export function union(a: BoundingBox, b: BoundingBox): BoundingBox {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
export function intersection(a: BoundingBox, b: BoundingBox) {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}
function hash(text: string) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  return (n >>> 0).toString(36);
}
function messageId(s: Screenshot, box: BoundingBox, index: number) {
  return `msg-${s.id}-${hash([box.x, box.y, box.width, box.height].map(Math.round).join(":"))}-${index}`;
}
export function detectPlatform(text: string): Platform {
  const candidates = ["whatsapp", "instagram", "telegram", "discord", "imessage"] as const;
  // Only explicit interface branding, never bubble colors or message wording alone.
  const matches = candidates.filter(p => text.split("\n").some(l => l.trim().toLowerCase() === p));
  return matches.length === 1 ? matches[0] : "unknown";
}
export function classifySpeaker(box: BoundingBox, width: number, platform: Platform): SpeakerId {
  if (platform === "discord") return "unknown"; // Discord normally aligns both participants left.
  const left = box.x / width, right = (width - box.x - box.width) / width;
  if (Math.abs(left - right) < .10 || box.width > width * .83) return "unknown";
  if (left < .24 && left < right) return "speaker-a";
  if (right < .24 && right < left) return "speaker-b";
  return "unknown";
}
function splitLine(line: OCRLine): OCRLine[] {
  if (line.words.length < 2) return [line];
  const words = [...line.words].sort((a, b) => a.bbox.x - b.bbox.x);
  const groups = [[words[0]]];
  for (const word of words.slice(1)) {
    const group = groups[groups.length - 1], prev = group[group.length - 1];
    if (word.bbox.x - prev.bbox.x - prev.bbox.width > Math.max(line.bbox.height * 3, 32)) groups.push([word]);
    else group.push(word);
  }
  if (groups.length === 1) return [line];
  return groups.map(words => ({
    words, text: words.map(w => w.text).join(" "), confidence: words.reduce((a, w) => a + w.confidence, 0) / words.length,
    bbox: words.map(w => w.bbox).reduce(union),
  }));
}
export interface ScreenshotExtraction { screenshot: Screenshot; messages: Message[]; platform: Platform; warnings: string[] }

export function reconstructScreenshot(screenshot: Screenshot, ocr: OCRResult, hint: Platform = "unknown"): ScreenshotExtraction {
  const platform = hint !== "unknown" ? hint : detectPlatform(ocr.lines.filter(l => l.bbox.y < screenshot.height * .15).map(l => l.text).join("\n"));
  const warnings: string[] = [];
  const { width, height } = screenshot;
  const lines = ocr.lines.flatMap(splitLine).filter(l => l.text.trim()).sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x);
  const typicalHeight = [...lines.map(l => l.bbox.height)].sort((a, b) => a - b)[Math.floor(lines.length / 2)] ?? 18;
  const groups: Array<{ speakerId: SpeakerId; visibleSenderName?: string; lines: OCRLine[]; bbox: BoundingBox; timestamp: string | null; uncertain: boolean }> = [];
  let discordHeader: { name: string; timestamp: string; y: number } | null = null;
  for (const line of lines) {
    let content = line.text.trim();
    const b = line.bbox, center = (b.x + b.width / 2) / width;
    const top = b.y < height * .10, bottom = b.y + b.height > height * .90;
    const centered = Math.abs(center - .5) < .15;
    if (((top || bottom) && interfaceText.test(content)) || (centered && (dateDivider.test(content) || /^(?:today|yesterday|new messages|unread messages|messages are end-to-end encrypted.*)$/i.test(content)))) continue;
    if (top && (b.y < height * .035 || content.toLowerCase() === platform || /^(?:[\d:]+\s*(?:AM|PM)?|\d+%|back)$/i.test(content))) continue;
    if (bottom && /^(?:\+|send|message|type a message|write a message|attachment)$/i.test(content)) continue;
    if (platform === "discord") {
      const header = content.match(/^(.{1,60}?)\s+(?:(?:today|yesterday)\s+at\s+|[\u2014–]\s*)(\d{1,2}:\d{2}(?:\s?[AP]M)?)$/i);
      if (header && line.confidence >= LOW_CONFIDENCE && b.x < width * .4) {
        discordHeader = { name: header[1].trim(), timestamp: header[2], y: b.y + b.height };
        continue;
      }
    }

    const timestampMatch = content.match(trailingTime);
    const onlyTime = timestampMatch && timestampMatch[0].trim() === content;
    const prev = groups.at(-1);
    const speaker = classifySpeaker(b, width, platform);
    if (onlyTime) {
      if (prev && b.y - (prev.bbox.y + prev.bbox.height) <= typicalHeight * 1.8 &&
        b.y >= prev.bbox.y - typicalHeight && b.height <= typicalHeight * 1.05 &&
        (speaker === prev.speakerId || speaker === "unknown" || prev.speakerId === "unknown")) {
        prev.timestamp = timestampMatch[1]; prev.bbox = union(prev.bbox, b);
        continue;
      }
      if (top || centered) continue;
      warnings.push("A standalone time-like line could not be reliably assigned and was retained.");
    }
    // Strip trailing time only with separate-word/spatial evidence or common check marks.
    let timestamp: string | null = null;
    if (timestampMatch && !onlyTime) {
      const timeWord = line.words.find(w => timePattern.test(w.text));
      const priorWord = timeWord && line.words[line.words.indexOf(timeWord) - 1];
      if ((priorWord && timeWord && timeWord.bbox.x - priorWord.bbox.x - priorWord.bbox.width > typicalHeight * .5) || /[✓✔]$/.test(content)) {
        content = content.slice(0, timestampMatch.index).trim();
        timestamp = timestampMatch[1];
      }
    }
    if (!content) continue;
    const gap = prev ? b.y - (prev.bbox.y + prev.bbox.height) : Infinity;
    const lastLine = prev?.lines.at(-1);
    const aligned = lastLine && (Math.abs(b.x - lastLine.bbox.x) < typicalHeight * 1.2 ||
      Math.abs(b.x + b.width - lastLine.bbox.x - lastLine.bbox.width) < typicalHeight * 1.2);
    const header = discordHeader && b.y - discordHeader.y < typicalHeight * 3 ? discordHeader : null;
    const discordContinuation = platform === "discord" && !header && prev?.visibleSenderName &&
      gap >= -typicalHeight * .3 && gap < typicalHeight * .65 && aligned;
    const sameSide = prev && ((speaker === prev.speakerId && speaker !== "unknown") ||
      (speaker === "unknown" && prev.speakerId !== "unknown"));
    const merge = prev && content !== lastLine?.text && !header && ((!prev.timestamp && gap >= -typicalHeight * .3 && gap < typicalHeight * .95 &&
      sameSide && aligned) || discordContinuation);
    const newLine = { ...line, text: content };
    if (merge) {
      prev.lines.push(newLine); prev.bbox = union(prev.bbox, b); prev.timestamp = prev.timestamp ?? timestamp;
      if (speaker === "unknown" || gap > typicalHeight * .65) prev.uncertain = true;
    } else groups.push({ speakerId: speaker, visibleSenderName: header?.name, lines: [newLine], bbox: b, timestamp: header?.timestamp ?? timestamp, uncertain: speaker === "unknown" || top || bottom || Boolean(onlyTime) });
    discordHeader = null;
  }
  const messages = groups.map((g, index): Message => {
    const confidence = g.lines.reduce((sum, l) => sum + l.confidence, 0) / g.lines.length;
    const originalText = g.lines.map(l => l.text).join("\n");
    return {
      id: messageId(screenshot, g.bbox, index), speakerId: g.speakerId, visibleSenderName: g.visibleSenderName, originalText, correctedText: null,
      timestamp: g.timestamp, bbox: g.bbox, sourceScreenshotId: screenshot.id, additionalSources: [],
      ocrConfidence: confidence, extractionMethod: "ocr", verificationStatus: "pending", userModified: false,
      uncertain: g.uncertain || confidence < LOW_CONFIDENCE, unreadable: confidence < 35 || /�/.test(originalText),
    };
  });
  if (!messages.length) warnings.push("No readable messages were identified. Inspect the original screenshot and add missing messages manually.");
  if (messages.some(m => m.uncertain)) warnings.push("Some message boundaries, speakers or text are uncertain. Compare them with the original screenshot.");
  if (platform === "discord") warnings.push("Discord aligns messages on the same side; speaker assignments need visual or manual verification.");
  if (ocr.confidence < LOW_CONFIDENCE) warnings.push("OCR confidence is low. Check punctuation, emojis and unreadable text.");
  return { screenshot, messages, platform, warnings };
}

export function reconstructVision(screenshot: Screenshot, result: VisionResult, ocr?: OCRResult): ScreenshotExtraction {
  result = VisionResultSchema.parse(result);
  const warnings = [...result.warnings, "Vision-assisted evidence is unverified; compare it against the original image."];
  const messages = [...result.messages].sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x).map((m, index): Message => {
    if (m.bbox.x + m.bbox.width > screenshot.width + 1 || m.bbox.y + m.bbox.height > screenshot.height + 1) throw new Error("Vision message outside screenshot bounds");
    const lines = (ocr?.lines ?? []).filter(l => intersection(l.bbox, m.bbox) / (l.bbox.width * l.bbox.height) >= .5)
      .sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x);
    const originalText = lines.map(l => l.text.trim()).join("\n");
    return {
      id: messageId(screenshot, m.bbox, index), speakerId: m.speakerId, visibleSenderName: m.visibleSenderName,
      originalText, correctedText: m.text !== originalText ? m.text : null,
      timestamp: m.timestamp, sourceScreenshotId: screenshot.id, bbox: m.bbox, additionalSources: [],
      ocrConfidence: lines.length ? lines.reduce((n, l) => n + l.confidence, 0) / lines.length : null,
      extractionMethod: "vision", verificationStatus: "pending", userModified: false,
      uncertain: m.uncertain || m.speakerId === "unknown" || m.unreadable, unreadable: m.unreadable,
    };
  });
  if (!messages.length) warnings.push("Vision returned no messages. Check the screenshot manually.");
  return { screenshot, messages, platform: result.platform, warnings };
}
export const displayText = (message: Message) => message.correctedText ?? message.originalText;
const fingerprint = (m: Message) => displayText(m).normalize("NFKC").replace(/\s+/g, " ").trim();
function matches(a: Message, b: Message) {
  return a.speakerId !== "unknown" && a.speakerId === b.speakerId && !a.unreadable && !b.unreadable &&
    fingerprint(a) !== "" && fingerprint(a) === fingerprint(b) &&
    (!a.timestamp || !b.timestamp || a.timestamp.toLowerCase() === b.timestamp.toLowerCase());
}
function sameScrollGeometry(a: Message[], b: Message[]) {
  if (!a.every((m, i) => m.bbox && b[i].bbox)) return false;
  const deltas = a.map((m, i) => m.bbox!.y - b[i].bbox!.y);
  const tolerance = Math.max(12, ...a.map(m => m.bbox!.height * .45));
  return deltas.every(d => Math.abs(d - deltas[0]) <= tolerance) &&
    a.every((m, i) => Math.abs(m.bbox!.x - b[i].bbox!.x) <= tolerance);
}
// Only compare adjacent suffix/prefix. Require a sequence with distinct text and no competing
// match lengths; a one-message match or a run of "OK" could be a real repeat, so retain it.
export function stitch(extractions: ScreenshotExtraction[], platformHint: Platform = "unknown", speakerNames: SpeakerNames = {}): Conversation {
  const messages: Message[] = [], warnings = new Set<string>();
  const screenshotIds = new Set<string>();
  const namesGiven = participantIds.filter(id => speakerNames[id]);
  const normalized = (name: string) => name.trim().normalize("NFC").toLowerCase();
  const labeledAuthors = new Map<string, SpeakerId>();
  for (const id of namesGiven) {
    const name = normalized(speakerNames[id]!);
    labeledAuthors.set(name, labeledAuthors.has(name) ? "unknown" : id);
  }
  const discordLabels = new Set<string>();
  for (const extraction of extractions) {
    if (extraction.platform !== "discord" && platformHint !== "discord") continue;
    for (const message of extraction.messages) {
      if (message.visibleSenderName?.trim()) discordLabels.add(normalized(message.visibleSenderName));
    }
  }
  const discordAuthors = new Map(labeledAuthors);
  if (!namesGiven.length) {
    [...discordLabels].slice(0, 2).forEach((label, index) => discordAuthors.set(label, participantIds[index]));
  } else if (namesGiven.length === 1 && discordLabels.size === 2) {
    // The other label can occupy the free slot only if the named participant is visible too.
    const known = normalized(speakerNames[namesGiven[0]]!);
    if (discordLabels.has(known)) {
      for (const label of discordLabels) if (label !== known) discordAuthors.set(label, namesGiven[0] === "speaker-a" ? "speaker-b" : "speaker-a");
    }
  }
  const seenNames = new Map<SpeakerId, Set<string>>();
  let previous: Message[] = [];
  for (const extraction of extractions) {
    if (screenshotIds.has(extraction.screenshot.id)) continue;
    screenshotIds.add(extraction.screenshot.id);
    extraction.warnings.forEach(w => warnings.add(w));
    const next = extraction.messages.map(m => ({ ...m, additionalSources: [...m.additionalSources] }));
    if (extraction.platform === "discord" || platformHint === "discord") {
      for (const m of next) {
        const name = m.visibleSenderName?.trim();
        if (!name) { m.speakerId = "unknown"; m.uncertain = true; continue; }
        m.speakerId = discordAuthors.get(normalized(name)) ?? "unknown";
        if (m.speakerId === "unknown") warnings.add("A visible sender label could not be matched to a participant. Review the speaker assignment.");
        m.uncertain = true;
      }
    }
    for (const m of next) {
      if (m.speakerId === "unknown" && m.visibleSenderName?.trim()) {
        m.speakerId = labeledAuthors.get(normalized(m.visibleSenderName)) ?? "unknown";
      }
      if (m.speakerId !== "unknown" && m.visibleSenderName?.trim()) {
        const names = seenNames.get(m.speakerId) ?? new Set<string>();
        names.add(m.visibleSenderName.trim()); seenNames.set(m.speakerId, names);
      }
    }
    const candidates: number[] = [];
    for (let n = 1; n <= Math.min(previous.length, next.length, messages.length); n++) {
      if (previous.slice(-n).every((m, i) => matches(m, next[i]))) candidates.push(n);
    }
    const count = candidates.length === 1 ? candidates[0] : 0;
    const distinct = new Set(next.slice(0, count).map(fingerprint)).size;
    const overlap = count >= 2 && distinct >= 2 &&
      (sameScrollGeometry(previous.slice(-count), next.slice(0, count)) ||
        next.slice(0, count).every((m, i) => m.timestamp && previous[previous.length - count + i].timestamp === m.timestamp)) ? count : 0;
    if (overlap) {
      for (let i = 0; i < overlap; i++) {
        const existing = messages[messages.length - overlap + i], duplicate = next[i];
        if (duplicate.bbox && duplicate.sourceScreenshotId)
          existing.additionalSources.push({ screenshotId: duplicate.sourceScreenshotId, bbox: duplicate.bbox });
        if (!existing.timestamp && duplicate.timestamp) existing.timestamp = duplicate.timestamp;
      }
      warnings.add(`Overlapping sequence detected (${overlap} messages); alternate screenshot references retained. Verify the join.`);
    } else if (candidates.length) warnings.add("A possible repeated message at a screenshot boundary was retained; check for genuine repetition or overlap.");
    messages.push(...next.slice(overlap));
    previous = next;
  }
  const detected = [...new Set(extractions.map(e => e.platform).filter(p => p !== "unknown"))];
  if (extractions.length > 1) warnings.add("Screenshots are ordered as supplied, oldest first. Review joins and dates before verification.");
  if (detected.length > 1) warnings.add("Messaging platform detection was inconsistent.");
  return ConversationSchema.parse({
    schemaVersion: 1, id: `conv-${hash(extractions.map(e => e.screenshot.id).join("|"))}`,
    platform: platformHint !== "unknown" ? platformHint : detected.length === 1 ? detected[0] : "unknown",
    speakers: ([["speaker-a", "left"], ["speaker-b", "right"]] as const).map(([id, alignment]) => {
      const names = seenNames.get(id);
      return { id, alignment, displayName: speakerNames[id] ?? (names?.size === 1 ? [...names][0] : null) };
    }),
    messages, warnings: [...warnings], screenshots: extractions.filter((e, i) => extractions.findIndex(x => x.screenshot.id === e.screenshot.id) === i).map(e => e.screenshot),
    verificationStatus: "draft", verifiedAt: null,
  });
}
