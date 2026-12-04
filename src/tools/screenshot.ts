import { baseName, canvasToBlob, download, dropzone, h, loadImage, seg, toast } from '../lib';

type Bg = { name: string; css: string; stops?: string[]; solid?: string; none?: boolean };

const BGS: Bg[] = [
  { name: 'Lime', css: 'linear-gradient(135deg,#e4f222,#141414)', stops: ['#e4f222', '#141414'] },
  { name: 'Sand', css: 'linear-gradient(135deg,#f5f4f0,#d6d3cb)', stops: ['#f5f4f0', '#d6d3cb'] },
  { name: 'Peach', css: 'linear-gradient(135deg,#ffd7b5,#ff8a65)', stops: ['#ffd7b5', '#ff8a65'] },
  { name: 'Berry', css: 'linear-gradient(135deg,#f9a8d4,#7c3aed)', stops: ['#f9a8d4', '#7c3aed'] },
  { name: 'Ocean', css: 'linear-gradient(135deg,#7dd3fc,#1e3a8a)', stops: ['#7dd3fc', '#1e3a8a'] },
  { name: 'Mint', css: 'linear-gradient(135deg,#d9f99d,#10b981)', stops: ['#d9f99d', '#10b981'] },
  { name: 'Sunset', css: 'linear-gradient(135deg,#fde68a,#f43f5e)', stops: ['#fde68a', '#f43f5e'] },
  { name: 'Night', css: 'linear-gradient(135deg,#334155,#020617)', stops: ['#334155', '#020617'] },
];

const ASPECTS: [string, string][] = [['auto', 'Auto'], ['16:9', '16:9'], ['1:1', '1:1'], ['4:5', '4:5'], ['og', 'OG 1200×630']];

export default function (root: HTMLElement, initial?: File[]) {
  let img: HTMLImageElement | null = null;
  let name = 'screenshot';
  let bg: Bg = BGS[0];
  let solid = '#f5f4f0';
  let pad = 64, radius = 12, shadow = 40;
  let frame: 'none' | 'light' | 'dark' = 'light';
  let aspect = 'auto';
  let scale = 2;

  const canvas = h('canvas', { class: 'shot-canvas' });
  const swatches = h('div', { class: 'shot-swatches' });
  const solidIn = h('input', { type: 'color', value: solid, title: 'Solid colour' });
  const empty = h('div', { class: 'muted' }, 'Tip: press ⌘V / Ctrl V anywhere on this page to paste a screenshot.');

  const renderSwatches = () => {
    swatches.replaceChildren(
      ...BGS.map((b) => h('button', { class: `shot-sw ${bg === b ? 'on' : ''}`, title: b.name, style: `background:${b.css}`, onclick: () => { bg = b; renderSwatches(); draw(); } })),
      h('label', { class: `shot-sw ${bg.solid ? 'on' : ''}`, title: 'Solid colour', style: `background:${solid}` }, solidIn),
      h('button', { class: `shot-sw shot-none ${bg.none ? 'on' : ''}`, title: 'Transparent', onclick: () => { bg = { name: 'none', css: '', none: true }; renderSwatches(); draw(); } }),
    );
  };
  solidIn.addEventListener('input', () => { solid = solidIn.value; bg = { name: 'solid', css: solid, solid }; renderSwatches(); draw(); });

  const slider = (label: string, min: number, max: number, val: number, set: (v: number) => void) => {
    const lab = h('span', null, `${label} · ${val}`);
    const inp = h('input', { type: 'range', min, max, value: val });
    inp.addEventListener('input', () => { set(+inp.value); lab.textContent = `${label} · ${inp.value}`; draw(); });
    return h('label', { class: 'field', style: 'flex:1;min-width:150px' }, lab, inp);
  };

  const editor = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'panel panel-pad shot-stage' }, canvas),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'field' }, h('span', null, 'Background'), swatches),
      h('div', { class: 'row', style: 'gap:24px' },
        slider('Padding', 0, 200, pad, (v) => (pad = v)),
        slider('Corner radius', 0, 40, radius, (v) => (radius = v)),
        slider('Shadow', 0, 100, shadow, (v) => (shadow = v))),
      h('div', { class: 'row', style: 'gap:24px' },
        h('div', { class: 'field' }, h('span', null, 'Window'), seg([['none', 'None'], ['light', 'macOS light'], ['dark', 'macOS dark']], frame, (v) => { frame = v; draw(); })),
        h('div', { class: 'field' }, h('span', null, 'Canvas'), seg(ASPECTS, aspect, (v) => { aspect = v; draw(); })),
        h('div', { class: 'field' }, h('span', null, 'Export scale'), seg([['1', '1x'], ['2', '2x']], '2', (v) => { scale = +v; }))),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-dark', onclick: save }, 'Download PNG'),
        h('button', { class: 'btn btn-line', onclick: copyImg }, 'Copy image'),
        h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another'))));

  const drop = dropzone({ accept: 'image/*', title: 'Drop a screenshot, click to choose, or paste', hint: 'PNG, JPG or WebP. Paste works anywhere on this page.', onFiles: ([f]) => open(f) });
  root.append(drop, empty, editor);
  renderSwatches();

  const onPaste = (e: ClipboardEvent) => {
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); e.stopPropagation(); open(f); }
  };
  document.addEventListener('paste', onPaste, true);

  async function open(f: File) {
    try { const next = await loadImage(f); if (img) URL.revokeObjectURL(img.src); img = next; }
    catch { toast('Could not read that image'); return; }
    name = baseName(f.name || 'screenshot');
    drop.classList.add('hidden'); empty.classList.add('hidden'); editor.classList.remove('hidden');
    draw();
  }

  function reset() {
    if (img) URL.revokeObjectURL(img.src);
    img = null;
    editor.classList.add('hidden'); drop.classList.remove('hidden'); empty.classList.remove('hidden');
  }

  /** Render the composition at a given pixel scale into `c`. */
  function render(c: HTMLCanvasElement, s: number) {
    if (!img) return;
    const bar = frame === 'none' ? 0 : 36;
    const iw = img.naturalWidth, ih = img.naturalHeight + bar;
    let W = iw + pad * 2, H = ih + pad * 2;
    let fit = 1;
    const target: Record<string, [number, number]> = { '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5], og: [1200, 630] };
    if (aspect !== 'auto') {
      const [rw, rh] = target[aspect];
      if (aspect === 'og') { W = 1200; H = 630; } else if (W / H > rw / rh) H = (W * rh) / rw; else W = (H * rw) / rh;
      fit = Math.min((W - pad * 2) / iw, (H - pad * 2) / ih, aspect === 'og' ? Infinity : 1);
      if (fit <= 0) fit = 0.05;
    }
    c.width = Math.round(W * s); c.height = Math.round(H * s);
    const x = c.getContext('2d')!;
    x.scale(s, s);
    // background
    if (bg.stops) {
      const g = x.createLinearGradient(0, 0, W, H);
      bg.stops.forEach((col, i) => g.addColorStop(i / (bg.stops!.length - 1), col));
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    } else if (bg.solid) { x.fillStyle = bg.solid; x.fillRect(0, 0, W, H); }
    // window
    const w = iw * fit, hh = ih * fit;
    const ox = (W - w) / 2, oy = (H - hh) / 2;
    const r = radius * fit;
    const path = () => { x.beginPath(); x.roundRect(ox, oy, w, hh, r); };
    if (shadow > 0) {
      x.save();
      x.shadowColor = `rgba(0,0,0,${0.12 + shadow / 260})`;
      x.shadowBlur = (shadow * 0.9) * fit + 8;
      x.shadowOffsetY = (shadow / 5) * fit;
      path(); x.fillStyle = frame === 'dark' ? '#1e1e1e' : '#fff'; x.fill();
      x.restore();
    }
    x.save(); path(); x.clip();
    if (bar) {
      const b = bar * fit;
      x.fillStyle = frame === 'dark' ? '#2a2a2a' : '#ecebe7';
      x.fillRect(ox, oy, w, b);
      ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
        x.beginPath(); x.arc(ox + (18 + i * 20) * fit, oy + b / 2, 6 * fit, 0, Math.PI * 2); x.fillStyle = col; x.fill();
      });
    }
    x.drawImage(img, ox, oy + bar * fit, w, img.naturalHeight * fit);
    x.restore();
  }

  function draw() { render(canvas, 1); }

  async function exportBlob() {
    const c = h('canvas');
    render(c, scale);
    return canvasToBlob(c, 'image/png');
  }

  async function save() { if (img) download(await exportBlob(), `${name}-framed.png`); }

  async function copyImg() {
    if (!img) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportBlob() })]);
      toast('Image copied');
    } catch {
      toast('Copy is not supported here. Use Download instead.');
    }
  }

  if (initial?.[0]) open(initial[0]);
  return () => { document.removeEventListener('paste', onPaste, true); if (img) URL.revokeObjectURL(img.src); };
}

