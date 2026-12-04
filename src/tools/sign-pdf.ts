import { StandardFonts, rgb } from 'pdf-lib';
import { baseName, canvasToBlob, download, dropzone, field, h, icon, seg, toast } from '../lib';
import { isPasswordError, loadPdf, renderPage, type PdfDoc } from '../pdfjs';
import { openPdf, pdfBlob } from './merge-pdf';

/** A placed signature. Position and size are fractions of the page (top-left origin). */
type Placement = { page: number; fx: number; fy: number; fw: number; fh: number; sig: Sig; date: string | null; el?: HTMLElement };
type Sig = { url: string; png: Blob; ratio: number; ink: string };

const INKS: [string, string][] = [['#141414', 'Black'], ['#1d3fbf', 'Blue']];
const CURSIVE = "'Snell Roundhand', 'Segoe Script', 'Brush Script MT', 'Apple Chancery', cursive";

/** Crop a canvas to its non-transparent pixels (plus a little padding). */
function trim(c: HTMLCanvasElement): HTMLCanvasElement | null {
  const ctx = c.getContext('2d')!;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const out = h('canvas', { width: x1 - x0 + 1, height: y1 - y0 + 1 });
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export default function (root: HTMLElement, initial?: File[]) {
  let doc: PdfDoc | null = null;
  let file: File | null = null;
  let bytes: ArrayBuffer | null = null;
  let pageNo = 1;
  let pageAspect = 1; // height / width of the current page
  let mode: 'draw' | 'type' = 'draw';
  let ink = INKS[0][0];
  let sig: Sig | null = null;
  let withDate = false;
  let rotated = false;
  let alive = true;
  let renderId = 0;
  const placements: Placement[] = [];
  const urls: string[] = [];
  const dateText = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

  /* ---------- Signature creator ---------- */

  const pad = h('canvas', { class: 'sigpad' });
  const typeIn = h('input', { class: 'input', placeholder: 'Type your name', maxlength: 60, style: `font-family:${CURSIVE};font-size:22px;height:52px` });
  const drawBox = h('div', { class: 'tool-body', style: 'gap:8px' }, pad,
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, 'Sign with your mouse, trackpad or finger'),
      h('button', { class: 'btn btn-ghost btn-sm', onclick: clearPad }, 'Clear')));
  const typeBox = h('div', { class: 'hidden' }, typeIn);
  const preview = h('div', { class: 'sig-preview' }, h('span', { class: 'muted' }, 'No signature yet'));
  const useBtn = h('button', { class: 'btn btn-dark', onclick: useSignature }, 'Use this signature');
  const dateBox = h('input', { type: 'checkbox' });
  dateBox.addEventListener('change', () => { withDate = dateBox.checked; });
  const placedList = h('div', { class: 'files' });
  const saveBtn = h('button', { class: 'btn btn-accent', onclick: save, disabled: true }, 'Save signed PDF');
  const hint = h('div', { class: 'muted' }, 'Create a signature, then click the page to place it.');
  const rotNote = h('div', { class: 'pill warn hidden', style: 'border-radius:8px;padding:8px 10px' }, 'This PDF has rotated pages. Signatures on those pages may land in the wrong spot.');

  /* ---------- Page view ---------- */

  const pageCanvasWrap = h('div', { class: 'stage-inner' });
  const stage = h('div', { class: 'stage' }, pageCanvasWrap);
  const pageLabel = h('span', { class: 'muted' });
  const prev = h('button', { class: 'btn btn-line btn-sm', onclick: () => go(pageNo - 1) }, '← Prev');
  const next = h('button', { class: 'btn btn-line btn-sm', onclick: () => go(pageNo + 1) }, 'Next →');

  const editor = h('div', { class: 'signlay hidden' },
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, pageLabel, h('div', { class: 'row' }, prev, next)),
      stage, hint),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' },
        seg([['draw', 'Draw'], ['type', 'Type']], mode, (v) => { mode = v; drawBox.classList.toggle('hidden', v !== 'draw'); typeBox.classList.toggle('hidden', v !== 'type'); }),
        seg(INKS, ink, (v) => { ink = v; recolorPad(); typeIn.style.color = v; })),
      drawBox, typeBox, useBtn, preview,
      h('label', { class: 'check' }, dateBox, `Add today’s date (${dateText})`),
      rotNote,
      field('Placed signatures', placedList),
      h('div', { class: 'row' }, saveBtn, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'))));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Draw or type a signature and place it on any page.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  /* ---------- Drawing ---------- */

  const strokes: { x: number; y: number }[][] = [];
  let drawing: { x: number; y: number }[] | null = null;

  function sizePad() {
    const r = pad.getBoundingClientRect();
    if (!r.width) return;
    const dpr = window.devicePixelRatio || 1;
    pad.width = Math.round(r.width * dpr);
    pad.height = Math.round(r.height * dpr);
    redrawPad();
  }

  function redrawPad() {
    const ctx = pad.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pad.width, pad.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ink;
    for (const s of strokes) {
      ctx.beginPath();
      ctx.moveTo(s[0].x, s[0].y);
      if (s.length === 1) ctx.lineTo(s[0].x + 0.1, s[0].y);
      for (let i = 1; i < s.length - 1; i++) {
        const mx = (s[i].x + s[i + 1].x) / 2, my = (s[i].y + s[i + 1].y) / 2;
        ctx.quadraticCurveTo(s[i].x, s[i].y, mx, my);
      }
      if (s.length > 1) ctx.lineTo(s[s.length - 1].x, s[s.length - 1].y);
      ctx.stroke();
    }
  }
  const recolorPad = () => redrawPad();
  function clearPad() { strokes.length = 0; redrawPad(); }

  const pt = (e: PointerEvent) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  pad.addEventListener('pointerdown', (e) => { if (!pad.width) sizePad(); pad.setPointerCapture(e.pointerId); drawing = [pt(e)]; strokes.push(drawing); redrawPad(); });
  pad.addEventListener('pointermove', (e) => { if (!drawing) return; drawing.push(pt(e)); redrawPad(); });
  const end = () => { drawing = null; };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  const ro = new ResizeObserver(() => sizePad());
  ro.observe(pad);

  /* ---------- Signature → PNG ---------- */

  async function useSignature() {
    let src: HTMLCanvasElement;
    if (mode === 'draw') {
      if (!strokes.length) return toast('Draw your signature first');
      src = pad;
    } else {
      const text = typeIn.value.trim();
      if (!text) return toast('Type your name first');
      src = h('canvas', { width: 1600, height: 320 });
      const ctx = src.getContext('2d')!;
      ctx.font = `120px ${CURSIVE}`;
      ctx.fillStyle = ink;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 30, 170, 1540);
    }
    const t = trim(src);
    if (!t) return toast('That signature is empty');
    const png = await canvasToBlob(t, 'image/png');
    sig = { url: URL.createObjectURL(png), png, ratio: t.height / t.width, ink };
    urls.push(sig.url); // earlier signatures stay alive: they may already be placed
    preview.replaceChildren(h('img', { src: sig.url, alt: 'Your signature' }));
    hint.textContent = 'Click anywhere on the page to place your signature. Drag to move, use the corner to resize.';
  }

  /* ---------- PDF ---------- */

  async function open(f: File) {
    try {
      bytes = await f.arrayBuffer();
      const lib = await openPdf(bytes);
      rotated = lib.getPages().some((p) => p.getRotation().angle % 360 !== 0);
      doc = await loadPdf(bytes);
    } catch (e) {
      toast(isPasswordError(e) || /Password/.test((e as Error).message) ? 'This PDF is password-protected. Unlock it first.' : 'Could not read that PDF.');
      return;
    }
    file = f;
    placements.length = 0;
    rotNote.classList.toggle('hidden', !rotated);
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    requestAnimationFrame(sizePad);
    go(1);
  }

  async function go(n: number) {
    if (!doc || n < 1 || n > doc.numPages) return;
    pageNo = n;
    const id = ++renderId;
    pageLabel.textContent = `Page ${n} of ${doc.numPages}`;
    prev.disabled = n <= 1;
    next.disabled = n >= doc.numPages;
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const target = Math.min(1600, Math.max(stage.clientWidth - 32, 300) * (window.devicePixelRatio || 1));
    const c = await renderPage(doc, n, target / vp.width);
    if (id !== renderId || !alive) return;
    pageAspect = vp.height / vp.width;
    const cssW = Math.min(stage.clientWidth - 32, 800);
    pageCanvasWrap.style.width = `${cssW}px`;
    pageCanvasWrap.replaceChildren(c);
    for (const p of placements) if (p.page === n) pageCanvasWrap.append(placedEl(p));
  }

  pageCanvasWrap.addEventListener('click', (e) => {
    if (e.target !== pageCanvasWrap.querySelector('canvas')) return;
    if (!sig) return toast('Create a signature first');
    const r = pageCanvasWrap.getBoundingClientRect();
    const fw = 0.28;
    const fh = fw * sig.ratio / pageAspect;
    const p: Placement = {
      page: pageNo, sig, fw, fh,
      fx: clamp((e.clientX - r.left) / r.width - fw / 2, 0, 1 - fw),
      fy: clamp((e.clientY - r.top) / r.height - fh / 2, 0, 1 - fh),
      date: withDate ? dateText : null,
    };
    placements.push(p);
    pageCanvasWrap.append(placedEl(p));
    renderList();
  });

  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

  function placedEl(p: Placement) {
    const handle = h('span', { class: 'handle' });
    const date = p.date ? h('span', { class: 'date' }, p.date) : null;
    const el = h('div', { class: 'placed' }, h('img', { src: p.sig.url, alt: '' }), date, handle);
    const layout = () => {
      Object.assign(el.style, { left: `${p.fx * 100}%`, top: `${p.fy * 100}%`, width: `${p.fw * 100}%`, height: `${p.fh * 100}%` });
      if (date) { const hpx = pageCanvasWrap.clientWidth * pageAspect * p.fh; date.style.fontSize = `${Math.max(8, hpx * 0.35)}px`; date.style.color = p.sig.ink; }
    };
    layout();
    let mode: 'move' | 'size' | null = null;
    let start = { x: 0, y: 0, fx: 0, fy: 0, fw: 0 };
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      mode = e.target === handle ? 'size' : 'move';
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, fx: p.fx, fy: p.fy, fw: p.fw };
    });
    el.addEventListener('pointermove', (e) => {
      if (!mode) return;
      const r = pageCanvasWrap.getBoundingClientRect();
      const dx = (e.clientX - start.x) / r.width, dy = (e.clientY - start.y) / r.height;
      if (mode === 'move') {
        p.fx = clamp(start.fx + dx, 0, 1 - p.fw);
        p.fy = clamp(start.fy + dy, 0, 1 - p.fh);
      } else {
        p.fw = clamp(start.fw + dx, 0.05, 1 - p.fx);
        p.fh = p.fw * p.sig.ratio / pageAspect;
        if (p.fy + p.fh > 1) { p.fh = 1 - p.fy; p.fw = p.fh * pageAspect / p.sig.ratio; }
      }
      layout();
    });
    const stop = () => { mode = null; };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('click', (e) => e.stopPropagation());
    p.el = el;
    return el;
  }

  function renderList() {
    placedList.replaceChildren(...(placements.length ? placements.map((p, i) => h('div', { class: 'file', style: 'grid-template-columns:56px 1fr auto' },
      h('div', { class: 'thumb', style: `background:#fff url(${p.sig.url}) center/contain no-repeat;width:56px` }),
      h('button', { class: 'name', style: 'border:0;background:none;text-align:left;cursor:pointer;padding:0', onclick: () => go(p.page) },
        `Page ${p.page}${p.date ? ' · with date' : ''}`),
      h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { p.el?.remove(); placements.splice(i, 1); renderList(); } }, icon('x', 16))))
      : [h('div', { class: 'muted' }, 'None yet')]));
    saveBtn.disabled = !placements.length;
  }

  async function save() {
    if (!bytes || !file || !placements.length) return;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      const out = await openPdf(bytes);
      const font = await out.embedFont(StandardFonts.Helvetica);
      const embedded = new Map<Sig, Awaited<ReturnType<typeof out.embedPng>>>();
      for (const p of placements) {
        if (!embedded.has(p.sig)) embedded.set(p.sig, await out.embedPng(await p.sig.png.arrayBuffer()));
        const page = out.getPage(p.page - 1);
        const cb = page.getCropBox();
        const w = p.fw * cb.width, hgt = p.fh * cb.height;
        const x = cb.x + p.fx * cb.width;
        const y = cb.y + cb.height - (p.fy + p.fh) * cb.height;
        page.drawImage(embedded.get(p.sig)!, { x, y, width: w, height: hgt });
        if (p.date) {
          const size = Math.max(6, hgt * 0.35);
          const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.sig.ink.slice(i, i + 2), 16) / 255);
          page.drawText(p.date, { x: x + w + size * 0.4, y: y + hgt / 2 - size * 0.35, size, font, color: rgb(r, g, b) });
        }
      }
      download(pdfBlob(await out.save()), `${baseName(file.name)}-signed.pdf`);
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`);
    } finally {
      saveBtn.textContent = 'Save signed PDF';
      saveBtn.disabled = !placements.length;
    }
  }

  function reset() {
    renderId++;
    doc?.loadingTask.destroy();
    doc = null; file = null; bytes = null;
    placements.length = 0;
    renderList();
    pageCanvasWrap.replaceChildren();
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  renderList();
  if (initial?.[0]) open(initial[0]);
  return () => { alive = false; renderId++; ro.disconnect(); doc?.loadingTask.destroy(); urls.forEach((u) => URL.revokeObjectURL(u)); };
}
