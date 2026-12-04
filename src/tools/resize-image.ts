import { baseName, canvasToBlob, download, dropzone, extFor, field, formatBytes, h, loadImage, seg } from '../lib';

export default function (root: HTMLElement, initial?: File[]) {
  let img: HTMLImageElement | null = null;
  let file: File | null = null;
  let lock = true;
  let mode: 'px' | 'pct' = 'px';

  const wIn = h('input', { class: 'input', type: 'number', min: 1 });
  const hIn = h('input', { class: 'input', type: 'number', min: 1 });
  const pIn = h('input', { class: 'input', type: 'number', min: 1, max: 1000, value: 50 });
  const lockBox = h('input', { type: 'checkbox', checked: true });
  const fmt = h('select', { class: 'select' },
    h('option', { value: 'same' }, 'Same as input'), h('option', { value: 'image/jpeg' }, 'JPG'),
    h('option', { value: 'image/png' }, 'PNG'), h('option', { value: 'image/webp' }, 'WebP'));
  const preview = h('img', { style: 'max-width:100%;max-height:420px;border-radius:8px;display:block;margin:0 auto;background:#fff' });
  const info = h('div', { class: 'muted' });
  const out = h('div', { class: 'muted' });
  const go = h('button', { class: 'btn btn-dark', onclick: save }, 'Resize & download');

  const pxRow = h('div', { class: 'row' },
    field('Width (px)', wIn, 'width:140px'), field('Height (px)', hIn, 'width:140px'),
    h('label', { class: 'check', style: 'height:40px' }, lockBox, 'Keep aspect ratio'));
  const pctRow = h('div', { class: 'row hidden' }, field('Scale (%)', pIn, 'width:140px'));

  const editor = h('div', { class: 'two hidden' },
    h('div', { class: 'panel panel-pad', style: 'background:var(--sand);display:grid;place-items:center' }, preview),
    h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
      info,
      seg([['px', 'Pixels'], ['pct', 'Percent']], mode, (v) => { mode = v; pxRow.classList.toggle('hidden', v !== 'px'); pctRow.classList.toggle('hidden', v !== 'pct'); target(); }),
      pxRow, pctRow, field('Format', fmt), out,
      h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'))));

  const drop = dropzone({ accept: 'image/*', title: 'Drop an image here or click to choose', hint: 'JPG, PNG, WebP, GIF, AVIF', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  lockBox.addEventListener('change', () => { lock = lockBox.checked; });
  wIn.addEventListener('input', () => { if (lock && img) hIn.value = String(Math.max(1, Math.round((+wIn.value * img.naturalHeight) / img.naturalWidth))); target(); });
  hIn.addEventListener('input', () => { if (lock && img) wIn.value = String(Math.max(1, Math.round((+hIn.value * img.naturalWidth) / img.naturalHeight))); target(); });
  pIn.addEventListener('input', target);

  async function open(f: File) {
    try { img = await loadImage(f); } catch { info.textContent = 'Could not read that image.'; return; }
    file = f;
    preview.src = img.src;
    wIn.value = String(img.naturalWidth);
    hIn.value = String(img.naturalHeight);
    info.textContent = `${f.name} · ${img.naturalWidth} × ${img.naturalHeight} · ${formatBytes(f.size)}`;
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    target();
  }

  function reset() {
    if (img) URL.revokeObjectURL(img.src);
    img = null; file = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  function dims(): [number, number] {
    if (!img) return [0, 0];
    if (mode === 'pct') {
      const s = Math.max(1, +pIn.value || 100) / 100;
      return [Math.max(1, Math.round(img.naturalWidth * s)), Math.max(1, Math.round(img.naturalHeight * s))];
    }
    return [Math.max(1, Math.round(+wIn.value || 1)), Math.max(1, Math.round(+hIn.value || 1))];
  }

  function target() {
    const [w, hh] = dims();
    out.textContent = `Output: ${w} × ${hh} px`;
    go.disabled = w > 16384 || hh > 16384;
    if (go.disabled) out.textContent += ' (too large, max 16384 px per side)';
  }

  async function save() {
    if (!img || !file) return;
    const [w, hh] = dims();
    const type = fmt.value === 'same' ? (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/png') : fmt.value;
    const c = h('canvas', { width: w, height: hh });
    const ctx = c.getContext('2d')!;
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, hh);
    const blob = await canvasToBlob(c, type, 0.92);
    download(blob, `${baseName(file.name)}-${w}x${hh}.${extFor(type)}`);
  }

  if (initial?.[0]) open(initial[0]);
  return () => { if (img) URL.revokeObjectURL(img.src); };
}
