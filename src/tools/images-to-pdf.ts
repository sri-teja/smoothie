import { jpegOrientation } from './remove-metadata';
import { PDFDocument, type PDFImage } from 'pdf-lib';
import { canvasToBlob, download, dropzone, formatBytes, h, loadImage, seg, toast } from '../lib';
import { pdfBlob, reorderable } from './merge-pdf';

type Item = { file: File; url: string };
type Size = 'fit' | 'a4' | 'letter';

const SIZES: Record<Exclude<Size, 'fit'>, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
const MARGINS = { none: 0, small: 24, large: 48 } as const;

export default function (root: HTMLElement, initial?: File[]) {
  const items: Item[] = [];
  let size: Size = 'a4';
  let margin: keyof typeof MARGINS = 'small';

  const list = h('div', { class: 'files' });
  const summary = h('span', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: build }, 'Create PDF');
  const results = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'panel panel-pad row', style: 'gap:24px' },
      h('div', { class: 'field' }, h('span', null, 'Page size'),
        seg<Size>([['fit', 'Fit to image'], ['a4', 'A4'], ['letter', 'Letter']], size, (v) => { size = v; })),
      h('div', { class: 'field' }, h('span', null, 'Margin'),
        seg<keyof typeof MARGINS>([['none', 'None'], ['small', 'Small'], ['large', 'Large']], margin, (v) => { margin = v; }))),
    h('div', { class: 'row between' }, summary,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: () => { items.splice(0).forEach((i) => URL.revokeObjectURL(i.url)); render(); } }, 'Clear'), go)),
    list,
    h('p', { class: 'muted', style: 'margin:0' }, 'One image per page, in this order. Orientation follows each image.'));

  root.append(
    dropzone({ accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', multiple: true, title: 'Drop images here or click to choose', hint: 'JPG, PNG, WebP. Drag to reorder once added.', onFiles: add }),
    results);

  function add(files: File[]) {
    items.push(...files.map((file) => ({ file, url: URL.createObjectURL(file) })));
    render();
  }

  function render() {
    results.classList.toggle('hidden', !items.length);
    reorderable(list, items, (it, idx, controls) => h('div', { class: 'file' },
      h('div', { class: 'thumb', style: `background-image:url(${it.url})` }),
      h('div', { style: 'min-width:0' },
        h('div', { class: 'name' }, it.file.name),
        h('div', { class: 'meta' }, `Page ${idx + 1} · ${formatBytes(it.file.size)}`)),
      h('div', { class: 'acts' }, ...controls)), render);
    summary.textContent = `${items.length} image${items.length === 1 ? '' : 's'} → ${items.length} page${items.length === 1 ? '' : 's'}`;
    go.disabled = !items.length;
  }

  async function embed(doc: PDFDocument, file: File): Promise<PDFImage> {
    const img = await loadImage(file);
    try {
      const bytes = await file.arrayBuffer();
      let pdfImg: PDFImage | null = null;
      if (file.type === 'image/png') pdfImg = await doc.embedPng(bytes).catch(() => null);
      if (file.type === 'image/jpeg' && jpegOrientation(new Uint8Array(bytes)) === 1) pdfImg = await doc.embedJpg(bytes).catch(() => null);
      // Rotated JPEGs (EXIF orientation) and other formats are re-encoded upright through canvas.
      if (pdfImg && pdfImg.width === img.naturalWidth && pdfImg.height === img.naturalHeight) return pdfImg;
      const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0);
      return doc.embedJpg(await (await canvasToBlob(c, 'image/jpeg', 0.92)).arrayBuffer());
    } finally {
      URL.revokeObjectURL(img.src);
    }
  }

  async function build() {
    go.disabled = true;
    go.textContent = 'Creating…';
    try {
      const doc = await PDFDocument.create();
      const m = MARGINS[margin];
      for (const it of items) {
        const img = await embed(doc, it.file);
        let pw: number, ph: number;
        if (size === 'fit') {
          [pw, ph] = [img.width * 0.75 + m * 2, img.height * 0.75 + m * 2];
        } else {
          const [a, b] = SIZES[size];
          [pw, ph] = img.width > img.height ? [b, a] : [a, b];
        }
        const s = Math.min((pw - m * 2) / img.width, (ph - m * 2) / img.height);
        const [w, hh] = [img.width * s, img.height * s];
        doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - hh) / 2, width: w, height: hh });
      }
      download(pdfBlob(await doc.save()), items.length === 1 ? `${items[0].file.name.replace(/\.[^.]+$/, '')}.pdf` : 'images.pdf');
    } catch (e) {
      toast(`Could not create PDF: ${(e as Error).message}`);
    } finally {
      go.textContent = 'Create PDF';
      go.disabled = !items.length;
    }
  }

  if (initial?.length) add(initial);
  return () => items.forEach((i) => URL.revokeObjectURL(i.url));
}
