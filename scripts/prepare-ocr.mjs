import { mkdir, copyFile, readdir } from "node:fs/promises";
import { join } from "node:path";
const base = "public/ocr";
await mkdir(join(base, "core"), { recursive: true });
await mkdir(join(base, "lang"), { recursive: true });
await copyFile("node_modules/tesseract.js/dist/worker.min.js", join(base, "worker.min.js"));
for (const file of await readdir("node_modules/tesseract.js-core")) {
  if (/\.wasm(\.js)?$/.test(file)) await copyFile(join("node_modules/tesseract.js-core", file), join(base, "core", file));
}
const packageDir = "node_modules/@tesseract.js-data/eng";
const directories = await readdir(packageDir, { withFileTypes: true });
const langDir = directories.find(d => d.isDirectory() && d.name === "4.0.0_best_int") ?? directories.find(d => d.isDirectory() && d.name.startsWith("4."));
if (!langDir) throw new Error("English OCR language data not found");
await copyFile(join(packageDir, langDir.name, "eng.traineddata.gz"), join(base, "lang/eng.traineddata.gz"));
