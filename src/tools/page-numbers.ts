import { degrees, rgb, StandardFonts } from 'pdf-lib';
import { baseName, debounce, download, dropzone, field, formatBytes, h, seg, toast } from '../lib';
import { loadPdf } from '../pdfjs';
import { openPdf, pdfBlob } from './merge-pdf';
import { pagePreview, visualFrame } from './watermark-pdf';

type V = 'top' | 'bottom';
type HPos = 'left' | 'center' | 'right';
type Fmt = 'n' | 'page' | 'pageof' | 'slash';

const FORMATS: [Fmt, string][] = [['n', '1'], ['page', 'Page 1'], ['pageof', 'Page 1 of N'], ['slash', '1 / N']];

function label(fmt: Fmt, n: number, total: number) {
  switch (fmt) {
    case 'page': return `Page ${n}`;
    case 'pageof': return `Page ${n} of ${total}`;
    case 'slash': return `${n} / ${total}`;
    default: return String(n);
  }
}

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let bytes: ArrayBuffer | null = null;
  let pages = 0;
  let preview: Awaited<ReturnType<typeof pagePreview>> | null = null;
  let vpos: V = 'bottom';
  let hpos: HPos = 'center';
  let fmt: Fmt = 'pageof';

  const startIn = h('input', { class: 'input', type: 'number', min: 0, value: 1 });
  const sizeIn = h('input', { class: 'input', type: 'number', min: 6, max: 48, value: 10 });
  const marginIn = h('input', { class: 'input', type: 'number', min: 0, max: 200, value: 28 });
  const skipBox = h('input', { type: 'checkbox' });
  const info = h('div', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: save }, 'Add numbers & download');
  const stage = h('div', { class: 'stage' }, h('div', { class: 'muted' }, 'Loading preview…'));

  const picker = h('div', { class: 'pos-grid', role: 'radiogroup', 'aria-label': 'Position' });
  const renderPicker = () => picker.replaceChildren(...(['top', 'bottom'] as V[]).flatMap((v) =>
    (['left', 'center', 'right'] as HPos[]).map((p) => h('button', {
      type: 'button', class: v === vpos && p === hpos ? 'on' : '', title: `${v} ${p}`, 'aria-label': `${v} ${p}`,
      onclick: () => { vpos = v; hpos = p; renderPicker(); draw(); },
    }, h('i')))));
  renderPicker();

  const editor = h('div', { class: 'signlay hidden' },
    stage,
    h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
      info,
      h('div', { class: 'field' }, h('span', null, 'Position'), picker),
      h('div', { class: 'field' }, h('span', null, 'Format'), seg<Fmt>(FORMATS, fmt, (v) => { fmt = v; draw(); })),
      h('div', { class: 'row' },
        field('Start at', startIn, 'width:90px'), field('Font size', sizeIn, 'width:90px'), field('Margin (pt)', marginIn, 'width:100px')),
      h('label', { class: 'check' }, skipBox, 'Skip the first page (cover)'),
      h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'))));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Number every page, in any corner.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);
  const redraw = debounce(draw, 60);
  [startIn, sizeIn, marginIn].forEach((i) => i.addEventListener('input', redraw));
  skipBox.addEventListener('change', draw);

  async function open(f: File) {
    try {
      bytes = await f.arrayBuffer();
      pages = (await openPdf(bytes)).getPageCount();
    } catch (e) { toast((e as Error).message); return; }
    file = f;
    info.textContent = `${f.name} · ${pages} page${pages === 1 ? '' : 's'} · ${formatBytes(f.size)}`;
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    try {
      const pdf = await loadPdf(bytes);
      preview = await pagePreview(pdf);
      stage.replaceChildren(preview.inner);
      pdf.loadingTask.destroy();
      draw();
    } catch {
      stage.replaceChildren(h('div', { class: 'muted' }, 'Preview unavailable for this PDF.'));
    }
  }

  function reset() {
    file = null; bytes = null; preview = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  const opts = () => ({
    start: Math.max(0, Math.round(+startIn.value || 0)),
    size: Math.min(48, Math.max(6, +sizeIn.value || 10)),
    margin: Math.max(0, +marginIn.value || 0),
    skip: skipBox.checked,
  });

  /** Number shown on page index i (0-based), or null when that page is skipped. */
  function numberFor(i: number, o: ReturnType<typeof opts>) {
    if (o.skip && i === 0) return null;
    const n = o.start + i - (o.skip ? 1 : 0);
    const total = o.start + pages - 1 - (o.skip ? 1 : 0);
    return label(fmt, n, total);
  }

  /** Baseline-left position of the label in visual space. */
  function place(W: number, H: number, textW: number, o: ReturnType<typeof opts>): [number, number] {
    const x = hpos === 'left' ? o.margin : hpos === 'right' ? W - o.margin - textW : (W - textW) / 2;
    const y = vpos === 'bottom' ? o.margin : H - o.margin - o.size * 0.72;
    return [x, y];
  }

  function draw() {
    if (!preview) return;
    const { ovl, scale, W, H } = preview;
    const ctx = ovl.getContext('2d')!;
    ctx.clearRect(0, 0, ovl.width, ovl.height);
    const o = opts();
    const text = numberFor(0, o);
    if (text === null) return;
    ctx.font = `${o.size * scale}px Helvetica, Arial, sans-serif`;
    ctx.fillStyle = '#141414';
    ctx.textBaseline = 'alphabetic';
    const [x, y] = place(W, H, ctx.measureText(text).width / scale, o);
    ctx.fillText(text, x * scale, (H - y) * scale);
  }

  async function save() {
    if (!file || !bytes) return;
    go.disabled = true;
    go.textContent = 'Working…';
    try {
      const doc = await openPdf(bytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const o = opts();
      let count = 0;
      doc.getPages().forEach((page, i) => {
        const text = numberFor(i, o);
        if (text === null) return;
        const { W, H, R, map } = visualFrame(page);
        const [vx, vy] = place(W, H, font.widthOfTextAtSize(text, o.size), o);
        const [x, y] = map(vx, vy);
        page.drawText(text, { x, y, size: o.size, font, color: rgb(0.08, 0.08, 0.08), rotate: degrees(R) });
        count++;
      });
      download(pdfBlob(await doc.save()), `${baseName(file.name)}-numbered.pdf`);
      toast(`Numbered ${count} page${count === 1 ? '' : 's'}`);
    } catch (e) {
      toast((e as Error).message || 'Could not number this PDF');
    } finally {
      go.disabled = false;
      go.textContent = 'Add numbers & download';
    }
  }

  if (initial?.[0]) open(initial[0]);
}
