import type { Worker, Bbox } from "tesseract.js";
import { OCRSchema, type BoundingBox, type OCRResult, type Screenshot } from "./schema";

export interface OCRInput { file: Blob; metadata: Screenshot }
export interface OCRProcessor {
  recognize(input: OCRInput, onProgress: (progress: number, status: string) => void): Promise<OCRResult>;
  dispose(): Promise<void>;
}
async function prepareImage(file: Blob, enhanced: boolean) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(2, 2500 / Math.max(bitmap.width, bitmap.height), Math.max(1, 1000 / bitmap.width));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    // Detect dark themes from a tiny image sample, so light-on-dark bubbles
    // don't disappear in sparse-text segmentation. The source file is untouched.
    const sample = document.createElement("canvas");
    sample.width = 8; sample.height = 8;
    const sampleContext = sample.getContext("2d");
    let dark = false;
    if (sampleContext) {
      sampleContext.drawImage(bitmap, 0, 0, 8, 8);
      const pixels = sampleContext.getImageData(0, 0, 8, 8).data;
      let darkPixels = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i + 3] > 127 && .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2] < 110) darkPixels++;
      dark = darkPixels > 40;
    }
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = dark ? "none" : enhanced ? "grayscale(100%) contrast(145%)" : "none";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";
    if (dark) {
      // Dark chat bubbles often have different background colors, which can
      // cause OCR to treat a whole bubble as a graphic. Remove those colors,
      // mapping light glyphs to black and dark surfaces to white.
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const threshold = enhanced ? 115 : 145;
      for (let i = 0; i < pixels.data.length; i += 4) {
        const luminance = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
        const value = luminance > threshold ? 0 : 255;
        pixels.data[i] = value; pixels.data[i + 1] = value; pixels.data[i + 2] = value;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    return { canvas, enhanced: enhanced || dark };
  } finally { bitmap.close(); }
}
export class TesseractOCRProcessor implements OCRProcessor {
  private worker?: Worker;
  private disposed = false;
  private initializing?: Promise<Worker>;
  private cancellation = new AbortController();
  private progress: (progress: number, status: string) => void = () => {};
  private bounded<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    const signal = AbortSignal.any([this.cancellation.signal, AbortSignal.timeout(timeoutMs)]);
    return new Promise((resolve, reject) => {
      const aborted = () => reject(new Error("OCR timed out or was cancelled"));
      if (signal.aborted) { rejected(); return; }
      function rejected() { promise.catch(() => {}); aborted(); }
      signal.addEventListener("abort", aborted, { once: true });
      promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", aborted));
    });
  }
  async recognize({ file, metadata }: OCRInput, onProgress: (progress: number, status: string) => void) {
    if (this.disposed) throw new Error("OCR cancelled");
    this.progress = onProgress;
    const { createWorker, PSM } = await import("tesseract.js");
    this.initializing ??= new Promise<Worker>((resolve, reject) => {
      void createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang",
        cacheMethod: "none", workerBlobURL: false,
        logger: ({ progress, status }) => this.progress(Math.round(status === "recognizing text" ? 25 + progress * 75 : progress * 20), status),
        errorHandler: () => reject(new Error("OCR worker failed")),
      }).then(async worker => {
        if (this.disposed) { await worker.terminate(); reject(new Error("OCR cancelled")); }
        else resolve(worker);
      }, reject);
    });
    this.worker = await this.bounded(this.initializing, 45_000);
    if (this.disposed) { await this.worker.terminate(); throw new Error("OCR cancelled"); }
    await this.bounded(this.worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: "1" }), 10_000);
    const attempt = async (enhanced: boolean): Promise<OCRResult> => {
      const prepared = await prepareImage(file, enhanced);
      const { canvas } = prepared;
      const xScale = metadata.width / canvas.width, yScale = metadata.height / canvas.height;
      const box = (b: Bbox): BoundingBox => ({
        x: b.x0 * xScale, y: b.y0 * yScale,
        width: (b.x1 - b.x0) * xScale, height: (b.y1 - b.y0) * yScale,
      });
      const { data } = await this.bounded(this.worker!.recognize(canvas, {}, { text: true, blocks: true }), 90_000);
      const confidence = (n: number) => Math.max(0, Math.min(100, n || 0));
      const lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).filter(l => l.text.trim()).map(l => ({
        text: l.text.trim(), bbox: box(l.bbox), confidence: confidence(l.confidence),
        words: l.words.filter(w => w.text.trim() && w.bbox.x1 > w.bbox.x0 && w.bbox.y1 > w.bbox.y0).map(w => ({ text: w.text, bbox: box(w.bbox), confidence: confidence(w.confidence) })),
      })).filter(l => l.bbox.width > 0 && l.bbox.height > 0);
      return OCRSchema.parse({ screenshotId: metadata.id, width: metadata.width, height: metadata.height,
        text: data.text, confidence: confidence(data.confidence), lines, preprocessing: prepared.enhanced ? "enhanced" : "original" });
    };
    const first = await attempt(false);
    if (!this.disposed && (first.confidence < 65 || !first.lines.length)) {
      this.progress(0, "Retrying with enhanced contrast");
      const second = await attempt(true);
      if (second.lines.length && (second.confidence > first.confidence + 2 || !first.lines.length)) return second;
    }
    return first;
  }
  async dispose() {
    this.disposed = true;
    this.cancellation.abort();
    if (this.worker) await this.worker.terminate();
    this.worker = undefined;
  }
}
