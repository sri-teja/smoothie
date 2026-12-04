import { baseName, canvasToBlob, download, dropzone, formatBytes, h, icon, seg } from '../lib';
import { makeZip } from '../zip';

type Item = {
  file: File;
  bitmap?: ImageBitmap; // decoded once, re-encoded whenever options change
  note?: string;
  out?: Blob;
  thumb?: string;
  error?: string;
};

/** Decode a HEIC file: natively where the browser can (Safari), otherwise with heic-to's
 *  CSP-safe WebAssembly build (bundled, lazy-loaded). Times out instead of hanging forever. */
async function decode(file: File): Promise<{ bitmap: ImageBitmap; note?: string }> {
  try {
    return { bitmap: await createImageBitmap(file) };
  } catch { /* not supported natively: fall through */ }
  const { heicTo, isHeic } = await import('heic-to/csp');
  if (!(await isHeic(file).catch(() => false))) throw new Error('Not a readable HEIC image');
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Timed out decoding this file')), 60_000));
  try {
    return { bitmap: await Promise.race([heicTo({ blob: file, type: 'bitmap' }), timeout]) };
  } catch (e) {
    const msg = (e as Error)?.message ?? '';
    throw new Error(/timed out/i.test(msg) ? msg : 'Could not decode this file');
  }
}

export default function (root: HTMLElement, initial?: File[]) {
  const items: Item[] = [];
  let type: 'image/jpeg' | 'image/png' = 'image/jpeg';
  let quality = 0.9;
  let runId = 0;

  const qLabel = h('span', null, 'Quality · 90');
  const qInput = h('input', { type: 'range', min: 40, max: 100, value: 90 });
  qInput.addEventListener('input', () => { quality = +qInput.value / 100; qLabel.textContent = `Quality · ${qInput.value}`; });
  qInput.addEventListener('change', run);
  const qField = h('label', { class: 'field', style: 'flex:1;min-width:200px' }, qLabel, qInput);

  const summary = h('span', { class: 'muted' });
  const dlAll = h('button', { class: 'btn btn-dark', disabled: true, onclick: downloadAll }, 'Download all');
  const clear = h('button', { class: 'btn btn-ghost', onclick: () => { runId++; items.splice(0).forEach(dispose); render(); } }, 'Clear');
  const list = h('div', { class: 'files' });

  const settings = h('div', { class: 'panel panel-pad row', style: 'gap:24px' },
    h('div', { class: 'field' }, h('span', null, 'Convert to'),
      seg([['image/jpeg', 'JPG'], ['image/png', 'PNG']], type, (v) => { type = v; qField.classList.toggle('hidden', v !== 'image/jpeg'); run(); })),
    qField);

  const results = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'row between' }, summary, h('div', { class: 'row' }, clear, dlAll)),
    list);

  root.append(
    dropzone({
      accept: '.heic,.heif,image/heic,image/heif', multiple: true,
      title: 'Drop HEIC photos here or click to choose',
      hint: 'iPhone photos (.heic, .heif). Add as many as you like.',
      onFiles: add,
    }),
    settings, results);

  function dispose(it: Item) {
    it.bitmap?.close();
    if (it.thumb) URL.revokeObjectURL(it.thumb);
  }

  function add(files: File[]) {
    for (const file of files) items.push({ file });
    run();
  }

  async function encode(bmp: ImageBitmap): Promise<Blob> {
    const c = h('canvas', { width: bmp.width, height: bmp.height });
    const ctx = c.getContext('2d')!;
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(bmp, 0, 0);
    return canvasToBlob(c, type, type === 'image/jpeg' ? quality : undefined);
  }

  async function run() {
    const id = ++runId;
    items.forEach((i) => { i.out = undefined; });
    render();
    for (const it of items) {
      if (id !== runId) return;
      if (it.error) continue;
      try {
        if (!it.bitmap) Object.assign(it, await decode(it.file));
        if (id !== runId) return;
        it.out = await encode(it.bitmap!);
        if (it.thumb) URL.revokeObjectURL(it.thumb);
        it.thumb = URL.createObjectURL(it.out);
      } catch (e) {
        it.error = (e as Error).message || 'Conversion failed';
      }
      if (id !== runId) return;
      render();
    }
  }

  const outName = (it: Item) => `${baseName(it.file.name)}.${type === 'image/jpeg' ? 'jpg' : 'png'}`;

  function render() {
    results.classList.toggle('hidden', !items.length);
    list.replaceChildren(...items.map((it, idx) => {
      const status = it.error ? h('span', { class: 'pill warn' }, it.error)
        : it.out ? h('span', { class: 'pill' }, 'Converted')
        : h('span', { class: 'muted' }, 'Converting…');
      return h('div', { class: 'file' },
        h('div', { class: 'thumb', style: it.thumb ? `background-image:url(${it.thumb})` : undefined }, it.thumb ? null : 'HEIC'),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'name' }, it.file.name),
          h('div', { class: 'meta' },
            formatBytes(it.file.size),
            it.out ? ` → ${formatBytes(it.out.size)}` : '',
            it.bitmap ? ` · ${it.bitmap.width} × ${it.bitmap.height}` : '',
            it.note ? ` · ${it.note}` : '')),
        h('div', { class: 'acts' }, status,
          it.out ? h('button', { class: 'btn btn-line btn-sm', onclick: () => download(it.out!, outName(it)) }, 'Download') : null,
          h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { dispose(it); items.splice(idx, 1); render(); } }, icon('x', 16))));
    }));
    const done = items.filter((i) => i.out);
    const failed = items.filter((i) => i.error).length;
    summary.textContent = `${done.length} of ${items.length} converted${failed ? ` · ${failed} failed` : ''}`;
    dlAll.disabled = !done.length;
  }

  async function downloadAll() {
    const done = items.filter((i) => i.out);
    if (done.length === 1) return download(done[0].out!, outName(done[0]));
    download(await makeZip(done.map((i) => ({ name: outName(i), data: i.out! }))), 'converted-photos.zip');
  }

  if (initial?.length) add(initial);
  return () => { runId++; items.forEach(dispose); };
}
