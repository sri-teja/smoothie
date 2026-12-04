import { PDFDocument } from 'pdf-lib';
import { baseName, download, dropzone, field, formatBytes, h, seg, toast } from '../lib';
import { makeZip } from '../zip';
import { openPdf, pdfBlob } from './merge-pdf';

type Mode = 'ranges' | 'every' | 'extract';

/** Parse "1-3, 5, 8-" into 1-based inclusive ranges. Throws with a readable message. */
export function parseRanges(input: string, total: number): [number, number][] {
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one page or range, like 1-3, 5');
  return parts.map((p) => {
    const m = /^(\d*)\s*[-–]\s*(\d*)$/.exec(p) ?? (/^\d+$/.test(p) ? [p, p, p] : null);
    if (!m || (!m[1] && !m[2])) throw new Error(`“${p}” is not a page or range`);
    const a = m[1] ? +m[1] : 1;
    const b = m[2] ? +m[2] : total;
    if (a < 1 || b < 1) throw new Error('Pages start at 1');
    if (a > total || b > total) throw new Error(`Page ${Math.max(a, b)} doesn’t exist. This PDF has ${total} page${total === 1 ? '' : 's'}.`);
    if (a > b) throw new Error(`“${p}” goes backwards. Did you mean ${b}-${a}?`);
    return [a, b];
  });
}

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let src: PDFDocument | null = null;
  let mode: Mode = 'ranges';

  const info = h('div', { class: 'muted' });
  const rangeIn = h('input', { class: 'input', placeholder: 'e.g. 1-3, 5, 8-', spellcheck: false });
  const rangeField = field('Pages', rangeIn);
  const err = h('div', { class: 'bad', style: 'font-size:13px;min-height:20px' });
  const hint = h('div', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: run }, 'Split & download');

  const editor = h('div', { class: 'panel panel-pad tool-body hidden' },
    info,
    seg<Mode>([['ranges', 'Page ranges'], ['every', 'Every page'], ['extract', 'Extract into one']], mode, (v) => { mode = v; validate(); }),
    rangeField, err, hint,
    h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another')));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Split by ranges, into single pages, or pull pages out.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);
  rangeIn.addEventListener('input', validate);
  rangeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !go.disabled) run(); });

  async function open(f: File) {
    try {
      src = await openPdf(await f.arrayBuffer());
    } catch (e) { toast((e as Error).message); return; }
    file = f;
    const n = src.getPageCount();
    info.textContent = `${f.name} · ${n} page${n === 1 ? '' : 's'} · ${formatBytes(f.size)}`;
    rangeIn.value = n > 1 ? `1-${Math.ceil(n / 2)}, ${Math.ceil(n / 2) + 1}-` : '1';
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    validate();
  }

  function reset() {
    file = null; src = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  function ranges() {
    const n = src!.getPageCount();
    return mode === 'every' ? Array.from({ length: n }, (_, i) => [i + 1, i + 1] as [number, number]) : parseRanges(rangeIn.value, n);
  }

  function validate() {
    if (!src) return;
    rangeField.classList.toggle('hidden', mode === 'every');
    err.textContent = '';
    try {
      const r = ranges();
      const pages = r.reduce((s, [a, b]) => s + b - a + 1, 0);
      hint.textContent = mode === 'extract' ? `1 PDF with ${pages} page${pages === 1 ? '' : 's'}`
        : `${r.length} PDF${r.length === 1 ? '' : 's'}${r.length > 1 ? ', downloaded as a ZIP' : ''}`;
      go.disabled = false;
    } catch (e) {
      err.textContent = (e as Error).message;
      hint.textContent = '';
      go.disabled = true;
    }
  }

  async function build(r: [number, number][]) {
    const out = await PDFDocument.create();
    const idx = r.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
    for (const p of await out.copyPages(src!, idx)) out.addPage(p);
    return pdfBlob(await out.save());
  }

  async function run() {
    if (!src || !file) return;
    const base = baseName(file.name);
    go.disabled = true;
    go.textContent = 'Working…';
    try {
      const r = ranges();
      if (mode === 'extract') {
        download(await build(r), `${base}-extracted.pdf`);
      } else {
        const name = ([a, b]: [number, number]) => `${base}-${a === b ? `p${a}` : `p${a}-${b}`}.pdf`;
        const parts = [];
        for (const range of r) parts.push({ name: name(range), data: await build([range]) });
        if (parts.length === 1) download(parts[0].data, parts[0].name);
        else download(await makeZip(parts), `${base}-split.zip`);
      }
    } catch (e) {
      toast(`Split failed: ${(e as Error).message}`);
    } finally {
      go.textContent = 'Split & download';
      validate();
    }
  }

  if (initial?.[0]) open(initial[0]);
}
