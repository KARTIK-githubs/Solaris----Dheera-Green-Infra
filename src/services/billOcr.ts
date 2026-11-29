import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import englishPath from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import pdfWorkerPath from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractBill, MAX_BILL_BYTES, validateBillFile } from '../utils/billExtraction';

async function readImage(file: File) {
  const bitmap = await createImageBitmap(file);
  bitmap.close();
  const { createWorker, OEM } = await import('tesseract.js');
  const langPath = new URL('.', new URL(englishPath, document.baseURI)).href;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const operation = (async () => {
    worker = await createWorker('eng', OEM.LSTM_ONLY, { workerPath, corePath, langPath, cacheMethod: 'none' });
    if (stopped) {
      await worker.terminate();
      return '';
    }
    const result = await worker.recognize(file);
    return result.data.text;
  })();
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Bill recognition timed out. Try a clearer image.')), 30_000);
    })]);
  } finally {
    stopped = true;
    clearTimeout(timer);
    await worker?.terminate();
  }
}

async function readPdf(bytes: Uint8Array) {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = pdfWorkerPath;
  const task = getDocument({ data: bytes, stopAtErrors: true, useSystemFonts: false,
    disableFontFace: true, enableXfa: false, useWasm: false });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const operation = (async () => {
    const document = await task.promise;
    if (document.numPages > 4) throw new Error('Use a bill PDF with at most four pages.');
    let extracted = '';
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const text = await page.getTextContent();
      for (const item of text.items) {
        if ('str' in item) extracted += item.str + (item.hasEOL ? '\n' : ' ');
        if (extracted.length > 40_000) throw new Error('This PDF contains too much text.');
      }
      extracted += '\n';
    }
    if (!extracted.trim()) throw new Error('This PDF has no text layer. Use a PNG or JPEG image of the bill.');
    return extracted;
  })();
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('PDF reading timed out.')), 15_000);
    })]);
  } finally {
    clearTimeout(timer);
    await task.destroy();
  }
}

export async function readBill(file: File) {
  if (file.size > MAX_BILL_BYTES) throw new Error('Select a bill no larger than 6 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = validateBillFile(bytes, file.type);
  return extractBill(format === 'application/pdf' ? await readPdf(bytes) : await readImage(file));
}
