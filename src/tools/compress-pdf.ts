import { PDFDocument } from 'pdf-lib';
import { baseName, canvasToBlob, download, dropzone, formatBytes, h, seg, toast } from '../lib';
import { isPasswordError, loadPdf, renderPage, type PdfDoc } from '../pdfjs';
import { pdfBlob } from './merge-pdf';

type Level = 'light' | 'recommended' | 'strong';
const LEVELS: Record<Level, { dpi: number; q: number }> = {
  light: { dpi: 150, q: 0.8 },
  recommended: { dpi: 110, q: 0.65 },
  strong: { dpi: 72, q: 0.5 },
};

export default function (root: HTMLElement, initial?: File[]) {
  let doc: PdfDoc | null = null;
  let file: File | null = null;
  let level: Level = 'recommended';
  let alive = true;
  let runId = 0;

  const info = h('div', { class: 'muted' });
  const status = h('div', { style: 'font-size:15px' });
  const actions = h('div', { class: 'row' });
  const go = h('button', { class: 'btn btn-dark', onclick: compress }, 'Compress PDF');

  const editor = h('div', { class: 'panel panel-pad tool-body hidden' },
    info,
    h('div', { class: 'field' }, h('span', null, 'Compression'),
      seg<Level>([['light', 'Light'], ['recommended', 'Recommended'], ['strong', 'Strong']], level, (v) => { level = v; actions.replaceChildren(); status.textContent = ''; })),
    h('p', { class: 'muted', style: 'margin:0' }, 'Pages become images, so text will no longer be selectable. Best for scans and photo-heavy PDFs.'),
    h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another')),
    status, actions);

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Great for scans and image-heavy documents.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  async function open(f: File) {
    try {
      doc = await loadPdf(await f.arrayBuffer());
    } catch (e) {
      toast(isPasswordError(e) ? 'This PDF is password-protected. Unlock it first.' : 'Could not read that PDF.');
      return;
    }
    file = f;
    info.textContent = `${f.name} · ${doc.numPages} page${doc.numPages === 1 ? '' : 's'} · ${formatBytes(f.size)}`;
    status.textContent = '';
    actions.replaceChildren();
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
  }

  function reset() {
    runId++;
    doc?.loadingTask.destroy();
    doc = null; file = null;
    go.disabled = false;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  async function compress() {
    if (!doc || !file) return;
    const id = ++runId;
    const { dpi, q } = LEVELS[level];
    const src = doc, f = file;
    go.disabled = true;
    actions.replaceChildren();
    try {
      const out = await PDFDocument.create();
      for (let p = 1; p <= src.numPages; p++) {
        if (!alive || id !== runId) return;
        status.textContent = `Compressing page ${p} of ${src.numPages}…`;
        const page = await src.getPage(p);
        const vp = page.getViewport({ scale: 1 }); // includes the page's rotation, so the result is upright
        const c = await renderPage(src, p, Math.min(dpi / 72, 16384 / Math.max(vp.width, vp.height)));
        const jpg = await out.embedJpg(await (await canvasToBlob(c, 'image/jpeg', q)).arrayBuffer());
        c.width = c.height = 0;
        out.addPage([vp.width, vp.height]).drawImage(jpg, { x: 0, y: 0, width: vp.width, height: vp.height });
      }
      const blob = pdfBlob(await out.save());
      if (id !== runId) return;
      const name = `${baseName(f.name)}-compressed.pdf`;
      if (blob.size < f.size) {
        const pct = Math.round((1 - blob.size / f.size) * 100);
        status.replaceChildren(`${formatBytes(f.size)} → ${formatBytes(blob.size)} `, h('span', { class: 'pill' }, `${pct}% smaller`));
        actions.replaceChildren(h('button', { class: 'btn btn-accent', onclick: () => download(blob, name) }, 'Download compressed PDF'));
        download(blob, name);
      } else {
        status.replaceChildren(h('span', { class: 'pill warn' }, 'Not smaller'),
          ` This PDF is already compact (${formatBytes(f.size)} → ${formatBytes(blob.size)}). Keep the original, or try Strong.`);
        actions.replaceChildren(h('button', { class: 'btn btn-line', onclick: () => download(f, f.name) }, 'Download original'));
      }
    } catch (e) {
      status.textContent = '';
      toast(`Compression failed: ${(e as Error).message}`);
    } finally {
      if (id === runId) go.disabled = false;
    }
  }

  if (initial?.[0]) open(initial[0]);
  return () => { alive = false; runId++; doc?.loadingTask.destroy(); };
}
