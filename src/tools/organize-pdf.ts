import { PDFDocument, degrees } from 'pdf-lib';
import { baseName, download, dropzone, formatBytes, h, toast } from '../lib';
import { isPasswordError, loadPdf, thumbnail, type PdfDoc } from '../pdfjs';
import { openPdf, pdfBlob } from './merge-pdf';

type Page = { idx: number; rot: number; del: boolean; thumb: HTMLElement };

const ROT_L = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
const ROT_R = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';
const TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
const UNDO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

export default function (root: HTMLElement, initial?: File[]) {
  let doc: PdfDoc | null = null;
  let file: File | null = null;
  let bytes: ArrayBuffer | null = null;
  let pages: Page[] = [];
  let alive = true;

  const info = h('div', { class: 'muted' });
  const grid = h('div', { class: 'pgrid' });
  const save = h('button', { class: 'btn btn-dark', onclick: saveDoc }, 'Save PDF');

  const editor = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'row between' }, info,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { pages.forEach((p) => { p.rot = (p.rot + 90) % 360; }); render(); } }, 'Rotate all'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: resetPages }, 'Reset'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: reset }, 'Choose another'),
        save)),
    h('p', { class: 'muted', style: 'margin:0' }, 'Drag pages to reorder. Rotate or delete with the buttons under each page.'),
    grid);

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Rotate, reorder and delete pages.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  async function open(f: File) {
    try {
      bytes = await f.arrayBuffer();
      await openPdf(bytes); // pdf-lib must be able to write it too
      doc = await loadPdf(bytes);
    } catch (e) {
      toast(isPasswordError(e) || /Password/.test((e as Error).message) ? 'This PDF is password-protected. Unlock it first.' : 'Could not read that PDF.');
      return;
    }
    file = f;
    pages = Array.from({ length: doc.numPages }, (_, i) => ({ idx: i, rot: 0, del: false, thumb: h('span', { class: 'muted' }, '…') }));
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    render();
    const d = doc;
    for (const p of [...pages]) {
      if (!alive || d !== doc) return;
      try {
        const c = await thumbnail(d, p.idx + 1, 260);
        p.thumb.replaceWith(c);
        p.thumb = c;
        c.style.transform = tf(p.rot);
      } catch { /* keep placeholder */ }
    }
  }

  const tf = (rot: number) => `rotate(${rot}deg)${rot % 180 ? ' scale(.76)' : ''}`;

  function resetPages() {
    pages.sort((a, b) => a.idx - b.idx).forEach((p) => { p.rot = 0; p.del = false; });
    render();
  }

  function reset() {
    doc?.loadingTask.destroy();
    doc = null; file = null; bytes = null; pages = [];
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  let from = -1;
  function render() {
    grid.replaceChildren(...pages.map((p, i) => {
      p.thumb.style.transform = tf(p.rot);
      const turn = (d: number) => { p.rot = (p.rot + d + 360) % 360; render(); };
      const el = h('div', { class: `pcard ${p.del ? 'off' : ''}`, draggable: true },
        h('div', { class: 'pimg' }, p.thumb),
        h('div', { class: 'pfoot' },
          h('span', null, `${p.idx + 1}`),
          h('span', { class: 'row', style: 'gap:2px' },
            h('button', { class: 'icon-btn', title: 'Rotate left', html: ROT_L, disabled: p.del, onclick: () => turn(-90) }),
            h('button', { class: 'icon-btn', title: 'Rotate right', html: ROT_R, disabled: p.del, onclick: () => turn(90) }),
            h('button', { class: 'icon-btn', title: p.del ? 'Restore page' : 'Delete page', html: p.del ? UNDO : TRASH, onclick: () => { p.del = !p.del; render(); } }))));
      el.addEventListener('dragstart', (e) => { from = i; el.classList.add('dragging'); e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/plain', String(i)); });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
      el.addEventListener('dragover', (e) => { if (from >= 0) { e.preventDefault(); e.stopPropagation(); } });
      el.addEventListener('drop', (e) => {
        if (from < 0) return;
        e.preventDefault(); e.stopPropagation();
        const a = from; from = -1;
        if (a !== i) { pages.splice(i, 0, pages.splice(a, 1)[0]); render(); }
      });
      return el;
    }));
    const kept = pages.filter((p) => !p.del).length;
    const removed = pages.length - kept;
    info.textContent = file ? `${file.name} · ${formatBytes(file.size)} · ${kept} page${kept === 1 ? '' : 's'}${removed ? ` (${removed} deleted)` : ''}` : '';
    save.disabled = !kept;
  }

  async function saveDoc() {
    if (!bytes || !file) return;
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      const src = await openPdf(bytes);
      const out = await PDFDocument.create();
      const kept = pages.filter((p) => !p.del);
      const copied = await out.copyPages(src, kept.map((p) => p.idx));
      copied.forEach((pg, i) => {
        pg.setRotation(degrees((pg.getRotation().angle + kept[i].rot) % 360));
        out.addPage(pg);
      });
      download(pdfBlob(await out.save()), `${baseName(file.name)}-organized.pdf`);
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`);
    } finally {
      save.textContent = 'Save PDF';
      save.disabled = !pages.some((p) => !p.del);
    }
  }

  if (initial?.[0]) open(initial[0]);
  return () => { alive = false; doc?.loadingTask.destroy(); };
}
