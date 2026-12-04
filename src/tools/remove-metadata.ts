import { baseName, canvasToBlob, download, dropzone, formatBytes, h, icon, loadImage } from '../lib';
import { makeZip } from '../zip';

type Found = { label: string; value: string; sensitive?: boolean };
type Item = { file: File; url: string; found: Found[]; out?: Blob; error?: string };

const APP_NAMES: Record<number, string> = { 0xe1: 'EXIF / XMP', 0xe2: 'ICC / FlashPix', 0xec: 'Ducky', 0xed: 'Photoshop IPTC', 0xee: 'Adobe' };

/* ---------------- JPEG ---------------- */

function readExif(seg: Uint8Array): Found[] {
  // seg = APP1 payload, starting with "Exif\0\0"
  const tiff = 6;
  const dv = new DataView(seg.buffer, seg.byteOffset, seg.byteLength);
  if (seg.length < tiff + 8) return [];
  const le = dv.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => dv.getUint16(tiff + o, le);
  const u32 = (o: number) => dv.getUint32(tiff + o, le);
  const out: Found[] = [];

  const ifd = (off: number) => {
    const tags = new Map<number, { type: number; count: number; at: number }>();
    if (off <= 0 || tiff + off + 2 > seg.length) return tags;
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (tiff + e + 12 > seg.length) break;
      const type = u16(e + 2), count = u32(e + 4);
      const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type] ?? 1;
      tags.set(u16(e), { type, count, at: size * count > 4 ? u32(e + 8) : e + 8 });
    }
    return tags;
  };
  const ascii = (t?: { count: number; at: number }) => {
    if (!t || tiff + t.at + t.count > seg.length) return '';
    return new TextDecoder().decode(seg.subarray(tiff + t.at, tiff + t.at + t.count)).replace(/\0+$/, '').trim();
  };
  const rationals = (t?: { count: number; at: number }) => {
    if (!t || tiff + t.at + t.count * 8 > seg.length) return [];
    return Array.from({ length: t.count }, (_, i) => { const d = u32(t.at + i * 8 + 4); return d ? u32(t.at + i * 8) / d : 0; });
  };

  try {
    const ifd0 = ifd(u32(4));
    for (const [tag, label] of [[0x010f, 'Camera make'], [0x0110, 'Camera model'], [0x0131, 'Software'], [0x013b, 'Artist']] as const) {
      const v = ascii(ifd0.get(tag));
      if (v) out.push({ label, value: v, sensitive: tag === 0x013b });
    }
    const exifPtr = ifd0.get(0x8769);
    const taken = exifPtr ? ascii(ifd(u32(exifPtr.at)).get(0x9003)) : '';
    const date = taken || ascii(ifd0.get(0x0132));
    if (date) out.push({ label: 'Date taken', value: date });
    const gpsPtr = ifd0.get(0x8825);
    if (gpsPtr) {
      const g = ifd(u32(gpsPtr.at));
      const [la, lo] = [rationals(g.get(2)), rationals(g.get(4))];
      if (la.length === 3 && lo.length === 3) {
        const dms = (a: number[]) => a[0] + a[1] / 60 + a[2] / 3600;
        const lat = dms(la) * (ascii(g.get(1)) === 'S' ? -1 : 1);
        const lon = dms(lo) * (ascii(g.get(3)) === 'W' ? -1 : 1);
        out.push({ label: 'GPS location', value: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, sensitive: true });
      } else if (g.size) out.push({ label: 'GPS data', value: 'present', sensitive: true });
    }
  } catch { /* malformed EXIF: still stripped below */ }
  return out;
}

/** EXIF orientation (1–8) from a whole JPEG file, or 1 if absent. */
export function jpegOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  for (let i = 2; i + 4 < b.length && b[i] === 0xff;) {
    const m = b[i + 1];
    if (m === 0xda) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78) return exifOrientation(b.subarray(i + 4, i + 2 + len));
    i += 2 + len;
  }
  return 1;
}

function exifOrientation(seg: Uint8Array): number {
  try {
    const dv = new DataView(seg.buffer, seg.byteOffset, seg.byteLength);
    const le = dv.getUint16(6) === 0x4949;
    const ifd = 6 + dv.getUint32(10, le);
    const n = dv.getUint16(ifd, le);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12;
      if (dv.getUint16(e, le) === 0x0112) return dv.getUint16(e + 8, le) || 1;
    }
  } catch { /* ignore */ }
  return 1;
}

/** A minimal EXIF block holding only the orientation flag, so stripped photos still display upright. */
function orientationApp1(o: number) {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // APP1, length 34, "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF header, IFD0 at 8
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00, // 1 entry: Orientation SHORT
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ]);
}

function stripJpeg(b: Uint8Array): { found: Found[]; out: Uint8Array } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('Not a valid JPEG');
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  const found: Found[] = [];
  const removed = new Set<string>();
  let orientation = 1;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('Corrupt JPEG');
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) { keep.push(b.subarray(i)); break; } // start of scan: rest is image data
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { keep.push(b.subarray(i, i + 2)); i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const segm = b.subarray(i, i + 2 + len);
    const payload = segm.subarray(4);
    const tag = new TextDecoder().decode(payload.subarray(0, 14));
    const isIcc = m === 0xe2 && tag.startsWith('ICC_PROFILE');
    if ((m >= 0xe1 && m <= 0xef && !isIcc) || m === 0xfe) {
      if (m === 0xe1 && tag.startsWith('Exif\0')) { found.push(...readExif(payload)); orientation = exifOrientation(payload); }
      removed.add(m === 0xfe ? 'Comment' : m === 0xe1 && tag.startsWith('http') ? 'XMP' : APP_NAMES[m] ?? `APP${m - 0xe0}`);
    } else keep.push(segm); // APP0 (JFIF), ICC colour profile, tables, frame headers
    i += 2 + len;
  }
  for (const r of removed) if (!found.some((f) => f.label === r)) found.push({ label: 'Block', value: r });
  if (orientation > 1 && orientation <= 8) keep.splice(1, 0, orientationApp1(orientation));
  return { found, out: concat(keep) };
}

/* ---------------- PNG ---------------- */

const PNG_META = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']);

function stripPng(b: Uint8Array): { found: Found[]; out: Uint8Array } {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((v, i) => b[i] === v)) throw new Error('Not a valid PNG');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  const found: Found[] = [];
  let i = 8;
  while (i + 8 <= b.length) {
    const len = dv.getUint32(i);
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const end = i + 12 + len;
    if (PNG_META.has(type)) {
      let value = type;
      if (type === 'tEXt') {
        const data = b.subarray(i + 8, i + 8 + len);
        const z = data.indexOf(0);
        value = `${new TextDecoder('latin1').decode(data.subarray(0, z))}: ${new TextDecoder('latin1').decode(data.subarray(z + 1)).slice(0, 80)}`;
      }
      found.push({ label: type === 'eXIf' ? 'EXIF' : type === 'tIME' ? 'Modified time' : 'Text', value });
    } else keep.push(b.subarray(i, end));
    if (type === 'IEND') break;
    i = end;
  }
  return { found, out: concat(keep) };
}

/* ---------------- WebP ---------------- */

function webpChunks(b: Uint8Array): Found[] {
  const found: Found[] = [];
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 12; i + 8 <= b.length;) {
    const id = String.fromCharCode(...b.subarray(i, i + 4));
    if (id === 'EXIF') found.push({ label: 'Block', value: 'EXIF' });
    if (id === 'XMP ') found.push({ label: 'Block', value: 'XMP' });
    const len = dv.getUint32(i + 4, true);
    i += 8 + len + (len & 1);
  }
  return found;
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function clean(file: File): Promise<{ found: Found[]; out: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.type || (/\.png$/i.test(file.name) ? 'image/png' : /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg');
  if (type === 'image/png') {
    const r = stripPng(bytes);
    return { found: r.found, out: new Blob([r.out as BlobPart], { type }) };
  }
  if (type === 'image/webp') {
    const img = await loadImage(file);
    const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    c.getContext('2d')!.drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    return { found: webpChunks(bytes), out: await canvasToBlob(c, 'image/webp', 1) };
  }
  const r = stripJpeg(bytes);
  return { found: r.found, out: new Blob([r.out as BlobPart], { type: 'image/jpeg' }) };
}

/* ---------------- UI ---------------- */

export default function (root: HTMLElement, initial?: File[]) {
  const items: Item[] = [];
  let alive = true;

  const list = h('div', { class: 'files' });
  const summary = h('span', { class: 'muted' });
  const dlAll = h('button', { class: 'btn btn-dark', disabled: true, onclick: downloadAll }, 'Download all');
  const results = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'row between' }, summary,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost', onclick: () => { items.splice(0).forEach((i) => URL.revokeObjectURL(i.url)); render(); } }, 'Clear'),
        dlAll)),
    list);

  root.append(
    dropzone({ accept: 'image/jpeg,image/png,image/webp', multiple: true, title: 'Drop photos here or click to choose', hint: 'JPG, PNG, WebP. JPEGs are cleaned losslessly, pixels untouched.', onFiles: add }),
    results);

  async function add(files: File[]) {
    const fresh = files.map((file) => ({ file, url: URL.createObjectURL(file), found: [] as Found[] }) as Item);
    items.push(...fresh);
    render();
    for (const it of fresh) {
      try { Object.assign(it, await clean(it.file)); } catch (e) { it.error = (e as Error).message; }
      if (!alive) return;
      render();
    }
  }

  const outName = (it: Item) => `${baseName(it.file.name)}-clean.${it.file.name.split('.').pop() ?? 'jpg'}`;

  function render() {
    results.classList.toggle('hidden', !items.length);
    list.replaceChildren(...items.map((it, idx) => {
      const sensitive = it.found.some((f) => f.sensitive);
      const status = it.error ? h('span', { class: 'pill warn' }, it.error)
        : !it.out ? h('span', { class: 'muted' }, 'Reading…')
        : sensitive ? h('span', { class: 'pill warn' }, 'Personal data removed')
        : h('span', { class: 'pill' }, it.found.length ? 'Cleaned' : 'Already clean');
      const details = it.found.length
        ? h('div', { class: 'meta', style: 'white-space:normal;margin-top:2px' },
            it.found.map((f) => h('span', { style: `margin-right:12px;${f.sensitive ? 'color:var(--bad)' : ''}` }, `${f.label === 'Block' ? '' : `${f.label}: `}${f.value}`)))
        : null;
      return h('div', { class: 'file' },
        h('div', { class: 'thumb', style: `background-image:url(${it.url})` }),
        h('div', { style: 'min-width:0' },
          h('div', { class: 'name' }, it.file.name),
          h('div', { class: 'meta' }, formatBytes(it.file.size), it.out ? ` → ${formatBytes(it.out.size)}` : ''),
          details),
        h('div', { class: 'acts' }, status,
          it.out ? h('button', { class: 'btn btn-line btn-sm', onclick: () => download(it.out!, outName(it)) }, 'Download') : null,
          h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { URL.revokeObjectURL(it.url); items.splice(idx, 1); render(); } }, icon('x', 16))));
    }));
    const done = items.filter((i) => i.out);
    summary.textContent = `${done.length} of ${items.length} cleaned · ${done.reduce((s, i) => s + i.found.length, 0)} metadata items removed`;
    dlAll.disabled = !done.length;
  }

  async function downloadAll() {
    const done = items.filter((i) => i.out);
    if (done.length === 1) return download(done[0].out!, outName(done[0]));
    download(await makeZip(done.map((i) => ({ name: outName(i), data: i.out! }))), 'clean-photos.zip');
  }

  if (initial?.length) add(initial);
  return () => { alive = false; items.forEach((i) => URL.revokeObjectURL(i.url)); };
}
