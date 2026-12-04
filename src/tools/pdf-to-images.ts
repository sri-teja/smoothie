import { baseName, canvasToBlob, download, dropzone, formatBytes, h, seg, toast } from '../lib';
import { isPasswordError, loadPdf, renderPage, thumbnail, type PdfDoc } from '../pdfjs';
import { makeZip } from '../zip';

const MAX_SIDE = 16384;
const MAX_AREA = 50_000_000; // keep canvases inside browser memory limits

export default function (root: HTMLElement, initial?: File[]) {
  let doc: PdfDoc | null = null;
  let file: File | null = null;
  let selected = new Set<number>();
  let format: 'image/jpeg' | 'image/png' = 'image/jpeg';
  let quality = 0.9;
  let dpi = '150';
  let alive = true;
  let busy = false;

  const info = h('div', { class: 'muted' });
  const grid = h('div', { class: 'pgrid' });
  const status = h('span', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: exportPages }, 'Export images');
  const qLabel = h('span', null, 'JPG quality · 90');
  const qInput = h('input', { type: 'range', min: 40, max: 100, value: 90 });
  qInput.addEventListener('input', () => { quality = +qInput.value / 100; qLabel.textContent = `JPG quality · ${qInput.value}`; });
  const qField = h('label', { class: 'field', style: 'flex:1;min-width:160px' }, qLabel, qInput);

  const editor = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'panel panel-pad row', style: 'gap:24px' },
      h('div', { class: 'field' }, h('span', null, 'Format'),
        seg([['image/jpeg', 'JPG'], ['image/png', 'PNG']], format, (v) => { format = v; qField.classList.toggle('hidden', v === 'image/png'); })),
      h('div', { class: 'field' }, h('span', null, 'Resolution'),
        seg([['72', '72 DPI'], ['150', '150 DPI'], ['300', '300 DPI']], dpi, (v) => { dpi = v; })),
      qField),
    h('div', { class: 'row between' }, info,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => setAll(true) }, 'Select all'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => setAll(false) }, 'Select none'))),
    grid,
    h('div', { class: 'row between' }, status,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'), go)));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Every page becomes a JPG or PNG.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  async function open(f: File) {
    try {
      doc = await loadPdf(await f.arrayBuffer());
    } catch (e) {
      toast(isPasswordError(e) ? 'This PDF is password-protected. Unlock it first.' : 'Could not read that PDF.');
      return;
    }
    file = f;
    const n = doc.numPages;
    selected = new Set(Array.from({ length: n }, (_, i) => i + 1));
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    grid.replaceChildren(...Array.from({ length: n }, (_, i) => card(i + 1)));
    update();
    const d = doc;
    for (let p = 1; p <= n; p++) {
      if (!alive || d !== doc) return;
      try {
        const c = await thumbnail(d, p, 260);
        grid.children[p - 1]?.querySelector('.pimg')?.replaceChildren(c);
      } catch { /* leave placeholder */ }
    }
  }

  function card(p: number) {
    const box = h('input', { type: 'checkbox', class: 'pcheck', checked: true, 'aria-label': `Page ${p}` });
    const el = h('label', { class: 'pcard sel' }, box,
      h('div', { class: 'pimg' }, h('span', { class: 'muted' }, '…')),
      h('div', { class: 'pfoot' }, `Page ${p}`));
    box.addEventListener('change', () => {
      box.checked ? selected.add(p) : selected.delete(p);
      el.classList.toggle('sel', box.checked);
      update();
    });
    return el;
  }

  function setAll(on: boolean) {
    if (!doc) return;
    selected = on ? new Set(Array.from({ length: doc.numPages }, (_, i) => i + 1)) : new Set();
    [...grid.children].forEach((c, i) => {
      (c.querySelector('input') as HTMLInputElement).checked = on;
      c.classList.toggle('sel', selected.has(i + 1));
    });
    update();
  }

  function update() {
    if (!doc || !file) return;
    info.textContent = `${file.name} · ${doc.numPages} page${doc.numPages === 1 ? '' : 's'} · ${formatBytes(file.size)}`;
    if (!busy) status.textContent = `${selected.size} selected${selected.size > 1 ? ' · downloads as a ZIP' : ''}`;
    go.disabled = busy || !selected.size;
  }

  function reset() {
    doc?.loadingTask.destroy();
    doc = null; file = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  async function exportPages() {
    if (!doc || !file) return;
    busy = true;
    update();
    const pages = [...selected].sort((a, b) => a - b);
    const ext = format === 'image/png' ? 'png' : 'jpg';
    const out: { name: string; data: Blob }[] = [];
    try {
      for (const [i, p] of pages.entries()) {
        if (!alive) return;
        status.textContent = `Rendering page ${i + 1} of ${pages.length}`;
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        let scale = +dpi / 72;
        scale = Math.min(scale, MAX_SIDE / Math.max(vp.width, vp.height), Math.sqrt(MAX_AREA / (vp.width * vp.height)));
        const c = await renderPage(doc, p, scale);
        out.push({ name: `${baseName(file.name)}-page-${p}.${ext}`, data: await canvasToBlob(c, format, format === 'image/jpeg' ? quality : undefined) });
        c.width = c.height = 0;
      }
      if (out.length === 1) download(out[0].data, out[0].name);
      else download(await makeZip(out), `${baseName(file.name)}-images.zip`);
      status.textContent = `Done · ${out.length} image${out.length === 1 ? '' : 's'} · ${formatBytes(out.reduce((s, o) => s + o.data.size, 0))}`;
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`);
      status.textContent = '';
    } finally {
      busy = false;
      go.disabled = !selected.size;
    }
  }

  if (initial?.[0]) open(initial[0]);
  return () => { alive = false; doc?.loadingTask.destroy(); };
}
