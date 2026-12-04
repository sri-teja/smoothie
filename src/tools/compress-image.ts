import { baseName, canEncode, canvasToBlob, download, dropzone, extFor, field, formatBytes, h, icon, loadImage, seg } from '../lib';
import { makeZip } from '../zip';

type Item = { file: File; url: string; out?: Blob; error?: string; row: HTMLElement };

export default function (root: HTMLElement, initial?: File[]) {
  const items: Item[] = [];
  let format = 'keep';
  let quality = 0.8;
  let maxW = 0;
  let runId = 0;

  const formats: [string, string][] = [['keep', 'Same'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP'], ['image/png', 'PNG']];
  if (canEncode('image/avif')) formats.push(['image/avif', 'AVIF']);

  const qLabel = h('span', null, 'Quality · 80');
  const qInput = h('input', { type: 'range', min: 10, max: 100, value: 80 });
  qInput.addEventListener('input', () => { quality = +qInput.value / 100; qLabel.textContent = `Quality · ${qInput.value}`; });
  qInput.addEventListener('change', run);

  const wInput = h('select', { class: 'select' },
    ...[['0', 'Original size'], ['3840', '3840 px (4K)'], ['2560', '2560 px'], ['1920', '1920 px (Full HD)'], ['1280', '1280 px'], ['800', '800 px']]
      .map(([v, l]) => h('option', { value: v }, l)));
  wInput.addEventListener('change', () => { maxW = +wInput.value; run(); });

  const summary = h('span', { class: 'muted' });
  const dlAll = h('button', { class: 'btn btn-dark', disabled: true, onclick: downloadAll }, 'Download all');
  const clear = h('button', { class: 'btn btn-ghost', onclick: () => { items.splice(0).forEach((i) => URL.revokeObjectURL(i.url)); render(); } }, 'Clear');
  const list = h('div', { class: 'files' });

  const settings = h('div', { class: 'panel panel-pad row', style: 'gap:24px' },
    h('div', { class: 'field' }, h('span', null, 'Output format'), seg(formats, format, (v) => { format = v; run(); })),
    h('label', { class: 'field', style: 'flex:1;min-width:180px' }, qLabel, qInput),
    field('Max width', wInput, 'min-width:180px'));

  const results = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'row between' }, summary, h('div', { class: 'row' }, clear, dlAll)),
    list);

  root.append(
    dropzone({ accept: 'image/*', multiple: true, title: 'Drop images here or click to choose', hint: 'JPG, PNG, WebP, GIF, AVIF. Add as many as you like.', onFiles: add }),
    settings, results);

  function add(files: File[]) {
    for (const file of files) items.push({ file, url: URL.createObjectURL(file), row: h('div') });
    run();
  }

  async function run() {
    const id = ++runId;
    items.forEach((i) => { i.out = undefined; i.error = undefined; });
    render();
    for (const it of items) {
      if (id !== runId) return;
      try {
        it.out = await compress(it.file);
      } catch (e) {
        it.error = (e as Error).message;
      }
      if (id !== runId) return;
      render();
    }
  }

  async function compress(file: File): Promise<Blob> {
    const img = await loadImage(file);
    let w = img.naturalWidth, hgt = img.naturalHeight;
    if (maxW && w > maxW) { hgt = Math.round((hgt * maxW) / w); w = maxW; }
    const type = format === 'keep' ? (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/jpeg') : format;
    const c = h('canvas', { width: w, height: hgt });
    const ctx = c.getContext('2d')!;
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hgt); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, hgt);
    URL.revokeObjectURL(img.src);
    const out = await canvasToBlob(c, type, type === 'image/png' ? undefined : quality);
    // Never hand back a bigger file for the same format and size: keep the original instead.
    return out.size >= file.size && type === file.type && w === img.naturalWidth ? file : out;
  }

  function outName(it: Item) {
    return `${baseName(it.file.name)}-min.${extFor(it.out!.type)}`;
  }

  function render() {
    results.classList.toggle('hidden', !items.length);
    list.replaceChildren(...items.map((it, idx) => {
      let status: HTMLElement;
      if (it.error) status = h('span', { class: 'pill warn' }, it.error);
      else if (!it.out) status = h('span', { class: 'muted' }, 'Working…');
      else {
        const pct = Math.round((1 - it.out.size / it.file.size) * 100);
        status = it.out === it.file ? h('span', { class: 'pill warn' }, 'Already optimal')
          : h('span', { class: pct > 0 ? 'pill' : 'pill warn' }, pct > 0 ? `−${pct}%` : `+${-pct}%`);
      }
      return h('div', { class: 'file' },
        h('div', { class: 'thumb', style: `background-image:url(${it.url})` }),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'name' }, it.file.name),
          h('div', { class: 'meta' }, formatBytes(it.file.size), it.out ? ` → ${formatBytes(it.out.size)}` : '')),
        h('div', { class: 'acts' }, status,
          it.out ? h('button', { class: 'btn btn-line btn-sm', onclick: () => download(it.out!, outName(it)) }, 'Download') : null,
          h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { URL.revokeObjectURL(it.url); items.splice(idx, 1); render(); } }, icon('x', 16))));
    }));
    const done = items.filter((i) => i.out);
    const before = done.reduce((s, i) => s + i.file.size, 0);
    const after = done.reduce((s, i) => s + i.out!.size, 0);
    summary.textContent = done.length
      ? `${done.length} of ${items.length} done · ${formatBytes(before)} → ${formatBytes(after)} (${before ? Math.round((1 - after / before) * 100) : 0}% smaller)`
      : `${items.length} image${items.length === 1 ? '' : 's'}`;
    dlAll.disabled = !done.length;
  }

  async function downloadAll() {
    const done = items.filter((i) => i.out);
    if (done.length === 1) return download(done[0].out!, outName(done[0]));
    download(await makeZip(done.map((i) => ({ name: outName(i), data: i.out! }))), 'compressed-images.zip');
  }

  if (initial?.length) add(initial);
  return () => { runId++; items.forEach((i) => URL.revokeObjectURL(i.url)); };
}
