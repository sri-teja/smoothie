import { canvasToBlob, copy, download, dropzone, field, h, loadImage, seg, toast } from '../lib';
import { makeZip } from '../zip';

const SIZES = [16, 32, 48, 180, 192, 512];
const FILE: Record<number, string> = { 16: 'favicon-16x16.png', 32: 'favicon-32x32.png', 48: 'favicon-48x48.png', 180: 'apple-touch-icon.png', 192: 'android-chrome-192x192.png', 512: 'android-chrome-512x512.png' };

/** ICO container holding PNG-encoded images (supported by every modern browser and Windows Vista+). */
async function makeIco(pngs: { size: number; blob: Blob }[]): Promise<Blob> {
  const datas = await Promise.all(pngs.map(async (p) => new Uint8Array(await p.blob.arrayBuffer())));
  const head = new DataView(new ArrayBuffer(6 + 16 * pngs.length));
  head.setUint16(2, 1, true);
  head.setUint16(4, pngs.length, true);
  let offset = 6 + 16 * pngs.length;
  pngs.forEach((p, i) => {
    const e = 6 + i * 16;
    head.setUint8(e, p.size >= 256 ? 0 : p.size);
    head.setUint8(e + 1, p.size >= 256 ? 0 : p.size);
    head.setUint16(e + 4, 1, true);
    head.setUint16(e + 6, 32, true);
    head.setUint32(e + 8, datas[i].length, true);
    head.setUint32(e + 12, offset, true);
    offset += datas[i].length;
  });
  return new Blob([head.buffer, ...(datas as BlobPart[])], { type: 'image/x-icon' });
}

export default function (root: HTMLElement, initial?: File[]) {
  let source: 'image' | 'letter' = initial?.[0] ? 'image' : 'letter';
  let img: HTMLImageElement | null = null;
  let text = 'S', weight = '700', bgCol = '#141414', fgCol = '#e4f222';
  let shape: 'square' | 'rounded' | 'circle' = 'rounded';

  const textIn = h('input', { class: 'input', value: text, maxlength: 2, style: 'width:90px' });
  const weightSel = h('select', { class: 'select' }, ...[['400', 'Regular'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Heavy']].map(([v, l]) => h('option', { value: v, selected: v === weight }, l)));
  const bgIn = h('input', { type: 'color', value: bgCol, class: 'fav-color' });
  const fgIn = h('input', { type: 'color', value: fgCol, class: 'fav-color' });
  textIn.addEventListener('input', () => { text = textIn.value; draw(); });
  weightSel.addEventListener('change', () => { weight = weightSel.value; draw(); });
  bgIn.addEventListener('input', () => { bgCol = bgIn.value; draw(); });
  fgIn.addEventListener('input', () => { fgCol = fgIn.value; draw(); });

  const letterCtl = h('div', { class: `row ${source === 'letter' ? '' : 'hidden'}` },
    field('Text', textIn), field('Weight', weightSel, 'width:140px'),
    field('Background', bgIn), field('Text colour', fgIn));
  const drop = dropzone({ accept: 'image/*', title: 'Drop a logo or click to choose', hint: 'Square images work best. Others are center-cropped.', onFiles: ([f]) => openImg(f) });
  const imgCtl = h('div', { class: source === 'image' ? '' : 'hidden' }, drop);

  const shapeSeg = seg([['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle']], shape, (v) => { shape = v; draw(); });
  const previews = h('div', { class: 'fav-previews' });
  const snippet = [
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
  ].join('\n');

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' },
        seg([['letter', 'Letter'], ['image', 'Image']], source, (v) => { source = v; letterCtl.classList.toggle('hidden', v !== 'letter'); imgCtl.classList.toggle('hidden', v !== 'image'); draw(); }),
        h('div', { class: 'field' }, h('span', null, 'Shape'), shapeSeg)),
      letterCtl, imgCtl),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'label' }, 'Preview'), previews,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-dark', onclick: downloadAll }, 'Download all (.zip)'),
        h('button', { class: 'btn btn-line', onclick: async () => download(await ico(), 'favicon.ico') }, 'favicon.ico only'))),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, 'Add to your <head>'), h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(snippet) }, 'Copy')),
      h('div', { class: 'out' }, snippet)));

  async function openImg(f: File) {
    try { const next = await loadImage(f); if (img) URL.revokeObjectURL(img.src); img = next; }
    catch { toast('Could not read that image'); return; }
    draw();
  }

  /** Draw the icon at `size` px. */
  function paint(size: number): HTMLCanvasElement {
    const c = h('canvas', { width: size, height: size });
    const x = c.getContext('2d')!;
    x.save();
    x.beginPath();
    if (shape === 'circle') x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else x.roundRect(0, 0, size, size, shape === 'rounded' ? size * 0.22 : 0);
    x.clip();
    if (source === 'image' && img) {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    } else {
      x.fillStyle = bgCol; x.fillRect(0, 0, size, size);
      const t = (text || ' ').slice(0, 2);
      x.fillStyle = fgCol;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `${weight} ${size * (t.length > 1 ? 0.46 : 0.62)}px 'Inter Variable', system-ui, sans-serif`;
      x.fillText(t, size / 2, size / 2 + size * 0.04);
    }
    x.restore();
    return c;
  }

  function draw() {
    const ready = source === 'letter' || !!img;
    previews.replaceChildren(...(ready
      ? SIZES.map((s) => {
          const c = paint(s);
          c.style.width = c.style.height = `${Math.min(s, 96)}px`;
          return h('div', { class: 'fav-cell' }, h('div', { class: 'fav-box' }, c), h('span', { class: 'muted' }, `${s}×${s}`));
        })
      : [h('span', { class: 'muted' }, 'Choose an image to see previews.')]));
  }

  const png = (s: number) => canvasToBlob(paint(s), 'image/png');
  const ico = async () => makeIco(await Promise.all([16, 32, 48].map(async (size) => ({ size, blob: await png(size) }))));

  async function downloadAll() {
    if (source === 'image' && !img) { toast('Choose an image first'); return; }
    const files = await Promise.all(SIZES.map(async (s) => ({ name: FILE[s], data: await png(s) })));
    const manifest = JSON.stringify({
      name: '', short_name: '',
      icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }],
      theme_color: source === 'letter' ? bgCol : '#ffffff', background_color: '#ffffff', display: 'standalone',
    }, null, 2);
    files.push({ name: 'favicon.ico', data: await ico() });
    files.push({ name: 'site.webmanifest', data: new Blob([manifest], { type: 'application/manifest+json' }) });
    files.push({ name: 'head-snippet.html', data: new Blob([snippet + '\n'], { type: 'text/html' }) });
    download(await makeZip(files), 'favicons.zip');
  }

  if (initial?.[0]) openImg(initial[0]);
  document.fonts?.ready.then(draw);
  draw();
  return () => { if (img) URL.revokeObjectURL(img.src); };
}
