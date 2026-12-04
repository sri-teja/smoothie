import { baseName, canvasToBlob, download, dropzone, extFor, field, formatBytes, h, loadImage, seg } from '../lib';

type Rect = { x: number; y: number; w: number; h: number };

const MIN = 8; // smallest crop side, in image pixels
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
const RATIOS: [string, string][] = [['free', 'Free'], ['1:1', '1:1'], ['4:5', '4:5'], ['3:2', '3:2'], ['16:9', '16:9'], ['9:16', '9:16']];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let src: HTMLCanvasElement | null = null; // the image after rotate/flip, at full resolution
  let crop: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let ratio = 0; // 0 = free
  let ratioKey = 'free';
  let scale = 1; // display px per image px

  const view = h('canvas');
  const box = h('div', { class: 'crop-box' },
    h('i', { class: 'crop-third', style: 'left:33.333%;top:0;bottom:0;width:1px' }),
    h('i', { class: 'crop-third', style: 'left:66.666%;top:0;bottom:0;width:1px' }),
    h('i', { class: 'crop-third', style: 'top:33.333%;left:0;right:0;height:1px' }),
    h('i', { class: 'crop-third', style: 'top:66.666%;left:0;right:0;height:1px' }),
    ...HANDLES.map((d) => h('span', { class: `crop-h crop-${d}`, 'data-h': d })));
  const stage = h('div', { class: 'crop-stage' }, view, box);
  const stageWrap = h('div', { class: 'panel panel-pad crop-wrap' }, stage);

  const num = () => h('input', { class: 'input', type: 'number', min: 0, step: 1 });
  const xIn = num(), yIn = num(), wIn = num(), hIn = num();
  const fmt = h('select', { class: 'select' },
    h('option', { value: 'same' }, 'Same as input'), h('option', { value: 'image/jpeg' }, 'JPG'),
    h('option', { value: 'image/png' }, 'PNG'), h('option', { value: 'image/webp' }, 'WebP'));
  const info = h('div', { class: 'muted' });
  const ratioSeg = seg(RATIOS, ratioKey, (v) => { ratioKey = v; setRatio(); });

  const controls = h('div', { class: 'panel panel-pad tool-body' },
    h('div', { class: 'row between' }, info,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-line btn-sm', onclick: () => rotate(-1), title: 'Rotate left' }, '⟲ Rotate left'),
        h('button', { class: 'btn btn-line btn-sm', onclick: () => rotate(1), title: 'Rotate right' }, '⟳ Rotate right'),
        h('button', { class: 'btn btn-line btn-sm', onclick: flip }, '⇋ Flip'))),
    h('div', { class: 'row' }, h('div', { class: 'field' }, h('span', null, 'Aspect ratio'), ratioSeg)),
    h('div', { class: 'row' },
      field('X', xIn, 'width:110px'), field('Y', yIn, 'width:110px'),
      field('Width', wIn, 'width:110px'), field('Height', hIn, 'width:110px'),
      field('Format', fmt, 'width:170px')),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-dark', onclick: save }, 'Crop & download'),
      h('button', { class: 'btn btn-ghost', onclick: reset }, 'Reset'),
      h('button', { class: 'btn btn-ghost', onclick: close }, 'Choose another')));

  const editor = h('div', { class: 'tool-body hidden' }, stageWrap, controls);
  const drop = dropzone({ accept: 'image/*', title: 'Drop an image here or click to choose', hint: 'JPG, PNG, WebP, GIF, AVIF', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  /* ---------- loading & layout ---------- */

  async function open(f: File) {
    let img: HTMLImageElement;
    try { img = await loadImage(f); } catch { info.textContent = 'Could not read that image.'; return; }
    file = f;
    src = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    src.getContext('2d')!.drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    reset();
  }

  function close() {
    src = null; file = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  function layout() {
    if (!src) return;
    const maxW = Math.max(120, stageWrap.clientWidth - 48);
    scale = Math.min(1, maxW / src.width, 560 / src.height);
    view.width = Math.round(src.width * scale);
    view.height = Math.round(src.height * scale);
    const ctx = view.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, view.width, view.height);
    stage.style.width = `${view.width}px`;
    stage.style.height = `${view.height}px`;
    paint();
  }

  function paint() {
    if (!src) return;
    Object.assign(box.style, {
      left: `${crop.x * scale}px`, top: `${crop.y * scale}px`,
      width: `${crop.w * scale}px`, height: `${crop.h * scale}px`,
    });
    for (const [inp, v] of [[xIn, crop.x], [yIn, crop.y], [wIn, crop.w], [hIn, crop.h]] as const) {
      if (document.activeElement !== inp) inp.value = String(Math.round(v));
    }
    info.textContent = `${file?.name ?? ''} · ${src.width} × ${src.height} → ${Math.round(crop.w)} × ${Math.round(crop.h)}${file ? ` · ${formatBytes(file.size)}` : ''}`;
  }

  const ro = new ResizeObserver(() => layout());
  ro.observe(stageWrap);

  /* ---------- crop geometry ---------- */

  /** Largest rect with the current ratio, centred in the image (or the whole image when free). */
  function fitRatio(): Rect {
    const W = src!.width, H = src!.height;
    if (!ratio) return { x: 0, y: 0, w: W, h: H };
    let w = W, hh = W / ratio;
    if (hh > H) { hh = H; w = H * ratio; }
    return { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh };
  }

  function setRatio() {
    if (ratioKey === 'free') ratio = 0;
    else { const [a, b] = ratioKey.split(':').map(Number); ratio = a / b; }
    if (src) { crop = fitRatio(); paint(); }
  }

  function reset() {
    ratioKey = 'free'; ratio = 0;
    ratioSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === 'free'));
    if (src) { crop = fitRatio(); layout(); }
  }

  function resize(s: Rect, hd: string, dx: number, dy: number): Rect {
    const W = src!.width, H = src!.height;
    let l = s.x, t = s.y, r = s.x + s.w, b = s.y + s.h;
    if (hd.includes('w')) l = clamp(l + dx, 0, r - MIN);
    if (hd.includes('e')) r = clamp(r + dx, l + MIN, W);
    if (hd.includes('n')) t = clamp(t + dy, 0, b - MIN);
    if (hd.includes('s')) b = clamp(b + dy, t + MIN, H);
    if (!ratio) return { x: l, y: t, w: r - l, h: b - t };

    // Keep the ratio: size follows the dominant drag, anchored on the opposite side/corner.
    let w = r - l, hh = b - t;
    const horiz = hd === 'e' || hd === 'w', vert = hd === 'n' || hd === 's';
    if (horiz) hh = w / ratio;
    else if (vert) w = hh * ratio;
    else if (w / hh > ratio) hh = w / ratio;
    else w = hh * ratio;

    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    const maxW = hd.includes('w') ? s.x + s.w : hd.includes('e') ? W - s.x : 2 * Math.min(cx, W - cx);
    const maxH = hd.includes('n') ? s.y + s.h : hd.includes('s') ? H - s.y : 2 * Math.min(cy, H - cy);
    const k = Math.min(1, maxW / w, maxH / hh);
    w *= k; hh *= k;

    const x = hd.includes('w') ? s.x + s.w - w : hd.includes('e') ? s.x : cx - w / 2;
    const y = hd.includes('n') ? s.y + s.h - hh : hd.includes('s') ? s.y : cy - hh / 2;
    return { x, y, w, h: hh };
  }

  /* ---------- pointer interaction ---------- */

  box.addEventListener('pointerdown', (e) => {
    if (!src) return;
    e.preventDefault();
    const hd = (e.target as HTMLElement).dataset.h ?? 'move';
    const start = { ...crop }, sx = e.clientX, sy = e.clientY;
    box.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / scale, dy = (ev.clientY - sy) / scale;
      crop = hd === 'move'
        ? { ...start, x: clamp(start.x + dx, 0, src!.width - start.w), y: clamp(start.y + dy, 0, src!.height - start.h) }
        : resize(start, hd, dx, dy);
      paint();
    };
    const onUp = () => {
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onUp);
      box.removeEventListener('pointercancel', onUp);
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onUp);
    box.addEventListener('pointercancel', onUp);
  });

  /* ---------- numeric inputs ---------- */

  function fromInputs(edited: 'x' | 'y' | 'w' | 'h') {
    if (!src) return;
    const W = src.width, H = src.height;
    let w = clamp(+wIn.value || MIN, MIN, W), hh = clamp(+hIn.value || MIN, MIN, H);
    if (ratio) {
      if (edited === 'h') w = hh * ratio; else hh = w / ratio;
      const k = Math.min(1, W / w, H / hh);
      w *= k; hh *= k;
    }
    const x = clamp(+xIn.value || 0, 0, W - w), y = clamp(+yIn.value || 0, 0, H - hh);
    crop = { x, y, w, h: hh };
    paint();
  }
  xIn.addEventListener('input', () => fromInputs('x'));
  yIn.addEventListener('input', () => fromInputs('y'));
  wIn.addEventListener('input', () => fromInputs('w'));
  hIn.addEventListener('input', () => fromInputs('h'));
  for (const inp of [xIn, yIn, wIn, hIn]) inp.addEventListener('blur', paint);

  /* ---------- rotate / flip ---------- */

  function rotate(dir: 1 | -1) {
    if (!src) return;
    const c = h('canvas', { width: src.height, height: src.width });
    const ctx = c.getContext('2d')!;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((dir * Math.PI) / 2);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    src = c;
    crop = fitRatio();
    layout();
  }

  function flip() {
    if (!src) return;
    const c = h('canvas', { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(src, 0, 0);
    src = c;
    crop = { ...crop, x: src.width - crop.x - crop.w };
    layout();
  }

  /* ---------- export ---------- */

  async function save() {
    if (!src || !file) return;
    const w = Math.max(1, Math.round(crop.w)), hh = Math.max(1, Math.round(crop.h));
    const type = fmt.value === 'same' ? (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/png') : fmt.value;
    const c = h('canvas', { width: w, height: hh });
    const ctx = c.getContext('2d')!;
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); }
    ctx.drawImage(src, Math.round(crop.x), Math.round(crop.y), w, hh, 0, 0, w, hh);
    download(await canvasToBlob(c, type, 0.92), `${baseName(file.name)}-cropped.${extFor(type)}`);
  }

  if (initial?.[0]) open(initial[0]);
  return () => ro.disconnect();
}
