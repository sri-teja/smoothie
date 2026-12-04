import { PDFDocument } from 'pdf-lib';
import { download, dropzone, formatBytes, h, icon, toast } from '../lib';

type Item = { file: File; bytes?: ArrayBuffer; pages?: number; error?: string };

export const pdfBlob = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'application/pdf' });

export async function openPdf(bytes: ArrayBuffer) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new Error('Not a readable PDF');
  }
  if (doc.isEncrypted) throw new Error('Password-protected. Unlock it first.');
  return doc;
}

/** Render a reorderable list: drag rows or use the arrow buttons. */
export function reorderable<T>(list: HTMLElement, items: T[], row: (it: T, idx: number, controls: HTMLElement[]) => HTMLElement, onChange: () => void) {
  let from = -1;
  const move = (a: number, b: number) => {
    if (b < 0 || b >= items.length || a === b) return;
    items.splice(b, 0, items.splice(a, 1)[0]);
    onChange();
  };
  list.replaceChildren(...items.map((it, idx) => {
    const controls = [
      h('button', { class: 'icon-btn', title: 'Move up', disabled: idx === 0, onclick: () => move(idx, idx - 1) }, '↑'),
      h('button', { class: 'icon-btn', title: 'Move down', disabled: idx === items.length - 1, onclick: () => move(idx, idx + 1) }, '↓'),
      h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { items.splice(idx, 1); onChange(); } }, icon('x', 16)),
    ];
    const el = row(it, idx, controls);
    el.draggable = true;
    el.addEventListener('dragstart', (e) => { from = idx; el.classList.add('dragging'); e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/plain', String(idx)); });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
    el.addEventListener('dragover', (e) => { if (from >= 0) { e.preventDefault(); e.stopPropagation(); } });
    el.addEventListener('drop', (e) => { if (from < 0) return; e.preventDefault(); e.stopPropagation(); const a = from; from = -1; move(a, idx); });
    return el;
  }));
}

export default function (root: HTMLElement, initial?: File[]) {
  const items: Item[] = [];
  let alive = true;

  const list = h('div', { class: 'files' });
  const summary = h('span', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: merge }, 'Merge PDFs');
  const results = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'row between' }, summary,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: () => { items.length = 0; render(); } }, 'Clear'), go)),
    list,
    h('p', { class: 'muted', style: 'margin:0' }, 'Drag rows to change the order. Files are merged top to bottom.'));

  root.append(
    dropzone({ accept: 'application/pdf,.pdf', multiple: true, title: 'Drop PDFs here or click to choose', hint: 'Add two or more files. You can keep adding.', onFiles: add }),
    results);

  async function add(files: File[]) {
    const fresh: Item[] = files.map((file) => ({ file }));
    items.push(...fresh);
    render();
    for (const it of fresh) {
      try {
        it.bytes = await it.file.arrayBuffer();
        it.pages = (await openPdf(it.bytes)).getPageCount();
      } catch (e) { it.error = (e as Error).message; }
      if (!alive) return;
      render();
    }
  }

  function render() {
    results.classList.toggle('hidden', !items.length);
    reorderable(list, items, (it, idx, controls) => h('div', { class: 'file' },
      h('div', { class: 'thumb' }, String(idx + 1)),
      h('div', { style: 'min-width:0' },
        h('div', { class: 'name' }, it.file.name),
        h('div', { class: 'meta' }, formatBytes(it.file.size), it.pages ? ` · ${it.pages} page${it.pages === 1 ? '' : 's'}` : '')),
      h('div', { class: 'acts' },
        it.error ? h('span', { class: 'pill warn' }, it.error) : it.pages ? null : h('span', { class: 'muted' }, 'Reading…'),
        ...controls)), render);
    const ok = items.filter((i) => i.pages);
    const pages = ok.reduce((s, i) => s + i.pages!, 0);
    summary.textContent = `${ok.length} file${ok.length === 1 ? '' : 's'} · ${pages} pages`;
    go.disabled = ok.length < 2 || ok.length !== items.length;
    go.title = items.some((i) => i.error) ? 'Remove files with errors first' : '';
  }

  async function merge() {
    go.disabled = true;
    go.textContent = 'Merging…';
    try {
      const out = await PDFDocument.create();
      for (const it of items) {
        const src = await openPdf(it.bytes!);
        for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
      }
      download(pdfBlob(await out.save()), 'merged.pdf');
    } catch (e) {
      toast(`Merge failed: ${(e as Error).message}`);
    } finally {
      go.textContent = 'Merge PDFs';
      render();
    }
  }

  if (initial?.length) add(initial);
  return () => { alive = false; };
}
