// Shared pdf.js setup for tools that need to *render* PDF pages (thumbnails, PDF → image,
// compress, sign). Everything runs locally: the worker is bundled, and pdf.js is told not to
// fetch fonts, CMaps or WASM from anywhere (the production CSP would block it anyway).
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { h } from './lib';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDoc = pdfjs.PDFDocumentProxy;

/** Open a PDF from bytes. The bytes are copied, so the caller's buffer stays usable (pdf.js transfers it). */
export async function loadPdf(bytes: ArrayBuffer | Uint8Array, password?: string): Promise<PdfDoc> {
  const data = new Uint8Array(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).slice();
  return pdfjs.getDocument({
    data,
    password,
    useSystemFonts: true,
    disableAutoFetch: true,
    disableStream: true,
  }).promise;
}

/** Render one page (1-based) to a canvas. `scale` 1 = 72 DPI; use 2 for ~144 DPI. White background. */
export async function renderPage(doc: PdfDoc, pageNo: number, scale = 1): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale });
  const canvas = h('canvas', { width: Math.ceil(vp.width), height: Math.ceil(vp.height) });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
  page.cleanup();
  return canvas;
}

/** Render a page to fit within `maxPx` on its longest side, for thumbnails. */
export async function thumbnail(doc: PdfDoc, pageNo: number, maxPx = 220): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  return renderPage(doc, pageNo, maxPx / Math.max(vp.width, vp.height));
}

export function isPasswordError(e: unknown) {
  return (e as { name?: string })?.name === 'PasswordException';
}
