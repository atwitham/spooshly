/**
 * Reads the text in a receipt photo or a screenshot on the phone itself (Tesseract, free and
 * open source). The photo is never uploaded. The reader's files come from
 * Splooshly's own site (public/ocr, filled in by scripts/copy-ocr.mjs) and
 * are about 7 MB the first time.
 */
import { darkOnLight, flattenLight, targetSize, toGray } from "./imagePrep";

async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    // An <img> applies the photo's rotation and, on iPhone, opens HEIC.
    const img = new Image();
    img.src = url;
    await img.decode();
    const { w, h } = targetSize(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h);
    const flat = flattenLight(darkOnLight(toGray(data.data, w * h)), w, h);
    for (let i = 0, j = 0; i < flat.length; i++, j += 4) {
      data.data[j] = data.data[j + 1] = data.data[j + 2] = flat[i];
      data.data[j + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reads one or more photos of the same receipt, top to bottom. */
export async function readReceiptPhotos(files: Blob[], onProgress: (fraction: number) => void): Promise<{ text: string; clear: boolean }> {
  const r = await readPhotos(files, onProgress);
  return { text: r.texts.join("\n"), clear: r.clear };
}

/** Reads photos or screenshots in order, keeping each one's words apart. */
export async function readPhotos(files: Blob[], onProgress: (fraction: number) => void): Promise<{ texts: string[]; clear: boolean }> {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  let done = 0;
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr",
    logger: (m) => {
      if (m.status === "recognizing text") onProgress((done + m.progress) / files.length);
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN, preserve_interword_spaces: "1" });
    const out: string[] = [];
    let confidence = 0;
    for (const f of files) {
      const canvas = await prepare(f);
      const { data } = await worker.recognize(canvas);
      out.push(data.text);
      confidence += data.confidence;
      canvas.width = canvas.height = 0; // free memory on iPhone
      onProgress(++done / files.length);
    }
    // Sharp photos score 80+; under 65 the text is mostly guesses.
    return { texts: out, clear: confidence / files.length >= 65 };
  } finally {
    await worker.terminate();
  }
}
