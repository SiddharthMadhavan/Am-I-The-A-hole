"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ConfirmChange } from "./office-controls";
import { ConversationSchema, ScreenshotSchema, type Conversation, type OCRResult, type Platform, type Screenshot, type SpeakerNames } from "../lib/schema";
import { TesseractOCRProcessor, type OCRProcessor } from "../lib/ocr";
import { reconstructScreenshot, stitch, type ScreenshotExtraction } from "../lib/reconstruction";

export type Upload = { file: File; metadata: Screenshot; url: string };
export const readableSize = (n: number) => n < 1024 * 1024 ? Math.ceil(n / 1024) + " KB" : (n / 1024 / 1024).toFixed(1) + " MB";
export function move<T>(items: T[], from: number, to: number) {
  if (from === to || to < 0 || to >= items.length) return items;
  const result = [...items]; const [item] = result.splice(from, 1); result.splice(to, 0, item); return result;
}
function dataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file);
  });
}
export function useEvidence(visionAvailable: boolean, intakeVisible: boolean, confirmChange: ConfirmChange) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [speakerNames, setSpeakerNames] = useState<SpeakerNames>({});
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState({ value: 0, status: "" });
  const [notice, setNotice] = useState("");
  const live = useRef<Upload[]>([]);
  const generation = useRef(0), uploadGeneration = useRef(0), uploadInFlight = useRef(false);
  const processorRef = useRef<OCRProcessor | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resetReview = useCallback(() => { setConversation(null); setSelectedMessage(null); }, []);
  const updateUploads = useCallback((next: Upload[]) => { live.current = next; setUploads(next); }, []);
  const canChange = useCallback(async () => !busy && !uploadInFlight.current && (!conversation || await confirmChange("Changing the screenshots will discard this transcript and its edits.", "Change screenshots")), [busy, conversation, confirmChange]);
  useEffect(() => () => {
    generation.current++; uploadGeneration.current++;
    live.current.forEach(u => URL.revokeObjectURL(u.url));
    abortRef.current?.abort(); void processorRef.current?.dispose().catch(() => {});
  }, []);
  const addFiles = useCallback(async (files: File[]) => {
    if (!files.length || !await canChange() || uploadInFlight.current) return;
    uploadInFlight.current = true; setUploading(true); setNotice("");
    const token = uploadGeneration.current, next = [...live.current], errors: string[] = [], added: Upload[] = [];
    for (const file of files) {
      if (next.length >= 30) { errors.push("Maximum 30 screenshots."); break; }
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024 || !file.size) {
        errors.push((file.name || "Clipboard image") + ": use PNG, JPEG or WebP up to 15 MB."); continue;
      }
      try {
        const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
        const id = "shot-" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
        if (next.some(u => u.metadata.id === id)) { errors.push("An identical screenshot is already added."); continue; }
        const bitmap = await createImageBitmap(file); const { width, height } = bitmap; bitmap.close();
        if (width * height > 40_000_000) throw new Error();
        const metadata = ScreenshotSchema.parse({ id, name: (file.name || "Pasted screenshot").slice(0, 300), mimeType: file.type, width, height, size: file.size });
        const upload = { metadata, file, url: URL.createObjectURL(file) }; next.push(upload); added.push(upload);
      } catch { errors.push((file.name || "Clipboard image") + ": unable to read image or dimensions too large."); }
    }
    if (token !== uploadGeneration.current) { added.forEach(u => URL.revokeObjectURL(u.url)); return; }
    if (added.length) { updateUploads(next); resetReview(); setActiveSource(added[0].metadata.id); }
    setNotice(errors.join(" ")); uploadInFlight.current = false; setUploading(false);
  }, [canChange, resetReview, updateUploads]);
  useEffect(() => {
    if (!intakeVisible) return;
    const paste = (event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? []).filter(i => i.kind === "file" && i.type.startsWith("image/")).map(i => i.getAsFile()).filter((f): f is File => Boolean(f));
      const files = items.length ? items : Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith("image/"));
      if (files.length) { event.preventDefault(); void addFiles(files); }
    };
    window.addEventListener("paste", paste); return () => window.removeEventListener("paste", paste);
  }, [addFiles, intakeVisible]);
  async function removeUpload(index: number) {
    if (!await canChange()) return;
    URL.revokeObjectURL(uploads[index].url);
    const next = uploads.filter((_, i) => i !== index);
    if (!next.length) setSpeakerNames({});
    updateUploads(next); resetReview(); setActiveSource(next[0]?.metadata.id ?? null);
  }
  async function reorderUploads(from: number, to: number) {
    if (from === to || to < 0 || to >= uploads.length || !await canChange()) return;
    updateUploads(move(uploads, from, to)); resetReview();
  }
  function cancelExtraction() {
    generation.current++; abortRef.current?.abort(); void processorRef.current?.dispose().catch(() => {}); processorRef.current = null;
    setBusy(false); setNotice("Extraction cancelled. Your screenshots are still available.");
  }
  async function clearAll() {
    if ((uploads.length || conversation || uploading || busy) && !await confirmChange("Discard all screenshots, messages and edits from this session?", "Clear session")) return;
    generation.current++; uploadGeneration.current++; uploadInFlight.current = false;
    abortRef.current?.abort(); void processorRef.current?.dispose().catch(() => {}); processorRef.current = null;
    live.current.forEach(u => URL.revokeObjectURL(u.url)); updateUploads([]); resetReview();
    setActiveSource(null); setSpeakerNames({}); setPlatform("unknown"); setNotice(""); setBusy(false); setUploading(false);
  }
  async function loadExample() {
    try {
      const file = await fetch("/fixtures/sample-chat.png").then(r => { if (!r.ok) throw new Error(); return r.blob(); });
      await addFiles([new File([file], "sample-chat.png", { type: "image/png" })]);
    } catch { setNotice("Sample unavailable. Upload your own screenshots."); }
  }
  async function extract(names: SpeakerNames, vision: boolean) {
    if (!uploads.length || busy || uploading || processorRef.current || (vision && !visionAvailable)) return;
    setSpeakerNames(names);
    const token = ++generation.current, controller = new AbortController(), processor = new TesseractOCRProcessor();
    processorRef.current = processor; abortRef.current = controller;
    setBusy(true); setNotice(""); setProgress({ value: 0, status: "Preparing local OCR" });
    const results: ScreenshotExtraction[] = [];
    let visionFailed = false;
    let assisted = 0;
    try {
      for (let i = 0; i < uploads.length; i++) {
        if (token !== generation.current) return;
        const upload = uploads[i]; setActiveSource(upload.metadata.id);
        let ocr: OCRResult | undefined, local: ScreenshotExtraction;
        try {
          ocr = await processor.recognize(upload, (p, status) => {
            if (token === generation.current) setProgress({ value: ((i + p / 100 * (vision ? .65 : 1)) / uploads.length) * 100, status: "Image " + (i + 1) + "/" + uploads.length + " · " + status });
          });
          local = reconstructScreenshot(upload.metadata, ocr, platform);
        } catch {
          if (token !== generation.current) return;
          local = { screenshot: upload.metadata, messages: [], platform, warnings: ["OCR failed on screenshot " + (i + 1) + ". Inspect the image and add messages manually."] };
        }
        if (token !== generation.current) return;
        if (vision && !visionFailed) {
          setProgress({ value: ((i + .75) / uploads.length) * 100, status: "Image " + (i + 1) + " · Checking with DeepSeek" });
          if (upload.file.size > 2_800_000) local.warnings.push("Screenshot " + (i + 1) + " exceeds the vision size limit; local OCR retained.");
          else try {
            const image = await dataUrl(upload.file);
            const body = JSON.stringify({ consent: true, platform, speakerNames: names, screenshots: [{ metadata: upload.metadata, image, ocr }] });
            if (new TextEncoder().encode(body).length > 4_000_000) throw new Error();
            const response = await fetch("/api/extract", { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)]) });
            if (!response.ok) throw new Error();
            const data = ConversationSchema.parse(await response.json());
            if (data.screenshots.length !== 1 || data.screenshots[0].id !== upload.metadata.id) throw new Error();
            if (!data.messages.length && local.messages.length) local.warnings.push("Vision found no messages on screenshot " + (i + 1) + "; local OCR retained.");
            else {
              assisted++;
              local = { screenshot: upload.metadata, messages: data.messages, platform: data.platform, warnings: data.warnings };
            }
          } catch {
            visionFailed = true;
            local.warnings.push("Vision assistance was unavailable for screenshot " + (i + 1) + ". This and any remaining screenshots use local OCR.");
          }
        }
        if (token !== generation.current) return;
        results.push(local); setProgress({ value: ((i + 1) / uploads.length) * 100, status: "Processed " + (i + 1) + " of " + uploads.length });
      }
      const result = stitch(results, platform, names);
      if (vision) {
        const coverage = `Used DeepSeek results for ${assisted} of ${uploads.length} ${uploads.length === 1 ? "screenshot" : "screenshots"}.`;
        setNotice(coverage + (assisted < uploads.length ? " Used local OCR for the rest. See extraction notes." : ""));
      }
      setConversation(result); setSelectedMessage(result.messages[0]?.id ?? null);
      setActiveSource(result.messages[0]?.sourceScreenshotId ?? uploads[0].metadata.id);
    } catch { if (token === generation.current) setNotice("Reconstruction could not be completed. Retry with your existing screenshots."); }
    finally {
      await processor.dispose().catch(() => {});
      if (token === generation.current) { processorRef.current = null; setBusy(false); }
    }
  }
  return { confirmChange, uploads, conversation, setConversation, speakerNames, setSpeakerNames, platform, setPlatform, activeSource, setActiveSource, selectedMessage, setSelectedMessage, busy, uploading, progress, notice, setNotice, addFiles, removeUpload, reorderUploads, cancelExtraction, clearAll, loadExample, extract };
}
export type EvidenceState = ReturnType<typeof useEvidence>;
