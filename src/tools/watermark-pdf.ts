import { degrees, rgb, StandardFonts, type PDFPage } from 'pdf-lib';
import { baseName, debounce, download, dropzone, field, formatBytes, h, seg, toast } from '../lib';
import { loadPdf, renderPage, type PdfDoc } from '../pdfjs';
import { openPdf, pdfBlob } from './merge-pdf';
import { parseRanges } from './split-pdf';

/* ---------- Shared helpers (also used by page-numbers) ---------- */

/**
 * A page as the reader sees it: visual width/height after /Rotate, and a mapper from visual
 * coordinates (origin bottom-left, as on screen) to the page's own coordinate space.
 */
export function visualFrame(page: PDFPage) {
  const box = page.getCropBox();
  const R = ((page.getRotation().angle % 360) + 360) % 360;
  const { x: x0, y: y0, width: w, height: hh } = box;
  const swap = R === 90 || R === 270;
  const W = swap ? hh : w;
  const H = swap ? w : hh;
  const map = (vx: number, vy: number): [number, number] => {
    switch (R) {
      case 90: return [x0 + w - vy, y0 + vx];
      case 180: return [x0 + w - vx, y0 + hh - vy];
      case 270: return [x0 + vy, y0 + hh - vx];
      default: return [x0 + vx, y0 + vy];
    }
  };
  return { W, H, R, map };
}

/** Build the page-1 preview: rendered page plus an overlay canvas in the same visual space. */
export async function pagePreview(doc: PdfDoc, maxW = 520) {
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const scale = Math.min(2, maxW / vp.width) * Math.min(2, window.devicePixelRatio || 1);
  const base = await renderPage(doc, 1, scale);
  const ovl = h('canvas', { width: base.width, height: base.height, class: 'ovl' });
  const inner = h('div', { class: 'stage-inner view', style: `width:${Math.round(base.width / Math.min(2, window.devicePixelRatio || 1))}px;max-width:100%` }, base, ovl);
  return { inner, ovl, scale, W: vp.width, H: vp.height };
}

export const COLORS: Record<string, { label: string; pdf: [number, number, number]; css: string }> = {
  grey: { label: 'Grey', pdf: [0.45, 0.45, 0.45], css: 'rgb(115,115,115)' },
  red: { label: 'Red', pdf: [0.8, 0.12, 0.12], css: 'rgb(204,31,31)' },
  blue: { label: 'Blue', pdf: [0.15, 0.3, 0.8], css: 'rgb(38,77,204)' },
};

/* ---------- Tool ---------- */

type Layout = 'center' | 'tiled';

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let bytes: ArrayBuffer | null = null;
  let pages = 0;
  let preview: Awaited<ReturnType<typeof pagePreview>> | null = null;
  let rotation = 45;
  let color = 'grey';
  let layout: Layout = 'center';
  let scope: 'all' | 'range' = 'all';

  const textIn = h('input', { class: 'input', value: 'CONFIDENTIAL', maxlength: 80 });
  const sizeIn = h('input', { class: 'input', type: 'number', min: 8, max: 200, value: 60 });
  const opLabel = h('span', null, 'Opacity · 20%');
  const opIn = h('input', { type: 'range', min: 5, max: 100, value: 20 });
  const rangeIn = h('input', { class: 'input', placeholder: 'e.g. 1-3, 5', spellcheck: false });
  const rangeField = field('Pages', rangeIn);
  rangeField.classList.add('hidden');
  const err = h('div', { class: 'bad', style: 'font-size:13px;min-height:18px' });
  const info = h('div', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: save }, 'Add watermark & download');
  const stage = h('div', { class: 'stage' }, h('div', { class: 'muted' }, 'Loading preview…'));

  const editor = h('div', { class: 'signlay hidden' },
    stage,
    h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
      info,
      field('Text', textIn),
      h('div', { class: 'row' }, field('Font size', sizeIn, 'width:110px'),
        h('label', { class: 'field', style: 'flex:1;min-width:140px' }, opLabel, opIn)),
      h('div', { class: 'field' }, h('span', null, 'Angle'),
        seg([['0', '0°'], ['45', '45°'], ['-45', '−45°']], String(rotation), (v) => { rotation = +v; draw(); })),
      h('div', { class: 'row' },
        h('div', { class: 'field' }, h('span', null, 'Colour'),
          seg(Object.entries(COLORS).map(([k, c]) => [k, c.label] as [string, string]), color, (v) => { color = v; draw(); })),
        h('div', { class: 'field' }, h('span', null, 'Layout'),
          seg<Layout>([['center', 'Center'], ['tiled', 'Tiled']], layout, (v) => { layout = v; draw(); }))),
      h('div', { class: 'field' }, h('span', null, 'Apply to'),
        seg([['all', 'All pages'], ['range', 'Some pages']], scope, (v) => { scope = v as 'all' | 'range'; rangeField.classList.toggle('hidden', v !== 'range'); validate(); })),
      rangeField, err,
      h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'))));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Stamp text like DRAFT or CONFIDENTIAL on every page.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  const redraw = debounce(draw, 60);
  textIn.addEventListener('input', () => { validate(); redraw(); });
  sizeIn.addEventListener('input', redraw);
  opIn.addEventListener('input', () => { opLabel.textContent = `Opacity · ${opIn.value}%`; redraw(); });
  rangeIn.addEventListener('input', validate);

  async function open(f: File) {
    try {
      bytes = await f.arrayBuffer();
      const doc = await openPdf(bytes);
      pages = doc.getPageCount();
    } catch (e) { toast((e as Error).message); return; }
    file = f;
    info.textContent = `${f.name} · ${pages} page${pages === 1 ? '' : 's'} · ${formatBytes(f.size)}`;
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    validate();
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

  function validate() {
    err.textContent = '';
    go.disabled = false;
    if (!textIn.value.trim()) { err.textContent = 'Enter some watermark text'; go.disabled = true; return; }
    if (/[^\x20-\x7e\xa0-\xff]/.test(textIn.value)) { err.textContent = 'Use basic Latin letters, numbers and symbols (the PDF font has no other characters).'; go.disabled = true; return; }
    if (scope === 'range') {
      try { parseRanges(rangeIn.value, pages); } catch (e) { err.textContent = (e as Error).message; go.disabled = true; }
    }
  }

  /** Visual-space centers for each copy of the watermark. */
  function centers(W: number, H: number, textW: number, size: number): [number, number][] {
    if (layout === 'center') return [[W / 2, H / 2]];
    const t = (rotation * Math.PI) / 180;
    const sx = textW + size * 2.5;
    const sy = size * 4;
    const n = Math.ceil(Math.hypot(W, H) / 2 / Math.min(sx, sy)) + 1;
    const out: [number, number][] = [];
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const lx = i * sx + (j % 2 ? sx / 2 : 0);
        const ly = j * sy;
        const cx = W / 2 + lx * Math.cos(t) - ly * Math.sin(t);
        const cy = H / 2 + lx * Math.sin(t) + ly * Math.cos(t);
        if (cx > -textW && cx < W + textW && cy > -textW && cy < H + textW) out.push([cx, cy]);
      }
    }
    return out;
  }

  function draw() {
    if (!preview) return;
    const { ovl, scale, W, H } = preview;
    const ctx = ovl.getContext('2d')!;
    ctx.clearRect(0, 0, ovl.width, ovl.height);
    const text = textIn.value.trim();
    if (!text) return;
    const size = Math.max(4, +sizeIn.value || 60);
    ctx.font = `bold ${size * scale}px Helvetica, Arial, sans-serif`;
    ctx.fillStyle = COLORS[color].css;
    ctx.globalAlpha = (+opIn.value || 20) / 100;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(text).width / scale;
    for (const [cx, cy] of centers(W, H, textW, size)) {
      ctx.save();
      ctx.translate(cx * scale, (H - cy) * scale);
      ctx.rotate((-rotation * Math.PI) / 180);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  async function save() {
    if (!file || !bytes) return;
    go.disabled = true;
    go.textContent = 'Working…';
    try {
      const doc = await openPdf(bytes);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const text = textIn.value.trim();
      const size = Math.max(4, +sizeIn.value || 60);
      const textW = font.widthOfTextAtSize(text, size);
      const capH = font.heightAtSize(size, { descender: false }) * 0.72;
      const [r, g, b] = COLORS[color].pdf;
      const opacity = (+opIn.value || 20) / 100;
      const all = doc.getPages();
      const targets = new Set<number>();
      if (scope === 'range') for (const [a, z] of parseRanges(rangeIn.value, all.length)) for (let i = a; i <= z; i++) targets.add(i - 1);
      else all.forEach((_, i) => targets.add(i));

      const t = (rotation * Math.PI) / 180;
      // Offset from the text's visual center to its baseline-left origin, rotated by the angle.
      const ox = (textW / 2) * Math.cos(t) - (capH / 2) * Math.sin(t);
      const oy = (textW / 2) * Math.sin(t) + (capH / 2) * Math.cos(t);
      for (const i of targets) {
        const page = all[i];
        const { W, H, R, map } = visualFrame(page);
        for (const [cx, cy] of centers(W, H, textW, size)) {
          const [x, y] = map(cx - ox, cy - oy);
          page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity, rotate: degrees(rotation + R) });
        }
      }
      download(pdfBlob(await doc.save()), `${baseName(file.name)}-watermarked.pdf`);
      toast(`Watermarked ${targets.size} page${targets.size === 1 ? '' : 's'}`);
    } catch (e) {
      toast((e as Error).message || 'Could not watermark this PDF');
    } finally {
      go.textContent = 'Add watermark & download';
      validate();
    }
  }

  if (initial?.[0]) open(initial[0]);
}
