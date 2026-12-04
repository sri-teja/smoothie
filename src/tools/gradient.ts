import { canvasToBlob, copy, download, h, icon, seg } from '../lib';

type Kind = 'linear' | 'radial' | 'conic';
type Stop = { color: string; pos: number };
type State = { kind: Kind; angle: number; shape: 'circle' | 'ellipse'; px: number; py: number; stops: Stop[] };

const P = (kind: Kind, angle: number, ...stops: [string, number][]): State =>
  ({ kind, angle, shape: 'circle', px: 50, py: 50, stops: stops.map(([color, pos]) => ({ color, pos })) });

const PRESETS: State[] = [
  P('linear', 135, ['#e4f222', 0], ['#141414', 100]),
  P('linear', 120, ['#ffd7b5', 0], ['#ff8a65', 100]),
  P('linear', 135, ['#f9a8d4', 0], ['#7c3aed', 100]),
  P('linear', 160, ['#7dd3fc', 0], ['#1e3a8a', 100]),
  P('linear', 90, ['#d9f99d', 0], ['#10b981', 100]),
  P('linear', 45, ['#fde68a', 0], ['#f43f5e', 100]),
  P('linear', 180, ['#334155', 0], ['#020617', 100]),
  P('radial', 0, ['#fef3c7', 0], ['#f59e0b', 55], ['#7c2d12', 100]),
  P('conic', 0, ['#f43f5e', 0], ['#f59e0b', 25], ['#10b981', 50], ['#3b82f6', 75], ['#f43f5e', 100]),
  P('linear', 135, ['#f5f4f0', 0], ['#ecebe5', 50], ['#d6d3cb', 100]),
];

const clone = (s: State): State => ({ ...s, stops: s.stops.map((x) => ({ ...x })) });

export default function (root: HTMLElement) {
  let st = clone(PRESETS[0]);

  const preview = h('div', { class: 'grad-preview' });
  const cssOut = h('div', { class: 'out' });
  const stopsBox = h('div', { class: 'grad-stops' });
  const angleLab = h('span');
  const angleIn = h('input', { type: 'range', min: 0, max: 360 });
  angleIn.addEventListener('input', () => { st.angle = +angleIn.value; update(); });
  const angleField = h('label', { class: 'field', style: 'flex:1;min-width:180px' }, angleLab, angleIn);

  const posLab = h('span');
  const pxIn = h('input', { type: 'range', min: 0, max: 100 });
  const pyIn = h('input', { type: 'range', min: 0, max: 100 });
  pxIn.addEventListener('input', () => { st.px = +pxIn.value; update(); });
  pyIn.addEventListener('input', () => { st.py = +pyIn.value; update(); });
  const shapeSeg = seg([['circle', 'Circle'], ['ellipse', 'Ellipse']], st.shape, (v) => { st.shape = v; update(); });
  const radialCtl = h('div', { class: 'row', style: 'flex:1;gap:16px' },
    h('div', { class: 'field' }, h('span', null, 'Shape'), shapeSeg),
    h('label', { class: 'field', style: 'flex:1;min-width:140px' }, posLab, pxIn, pyIn));

  let kindSeg = seg<Kind>([['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']], st.kind, (v) => { st.kind = v; update(); });
  const kindWrap = h('div', { class: 'field' }, h('span', null, 'Type'), kindSeg);

  const presets = h('div', { class: 'grad-presets' },
    ...PRESETS.map((p) => h('button', { class: 'grad-chip', title: 'Use preset', style: `background:${css(p)}`, onclick: () => load(p) })));

  root.append(
    preview,
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row', style: 'gap:24px' }, kindWrap, angleField, radialCtl),
      h('div', { class: 'row between' }, h('span', { class: 'label' }, 'Color stops'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: addStop }, '+ Add stop'),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: random }, 'Random'))),
      stopsBox,
      h('div', { class: 'field' }, h('span', null, 'Presets'), presets)),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, 'CSS'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(`background: ${css(st)};`) }, 'Copy CSS'),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(`bg-[${css(st).replace(/\s+/g, '_')}]`) }, 'Copy Tailwind'),
          h('button', { class: 'btn btn-dark btn-sm', onclick: savePng }, 'Download PNG'))),
      cssOut));

  function css(s: State) {
    const stops = [...s.stops].sort((a, b) => a.pos - b.pos).map((x) => `${x.color} ${x.pos}%`).join(', ');
    if (s.kind === 'linear') return `linear-gradient(${s.angle}deg, ${stops})`;
    if (s.kind === 'radial') return `radial-gradient(${s.shape} at ${s.px}% ${s.py}%, ${stops})`;
    return `conic-gradient(from ${s.angle}deg at ${s.px}% ${s.py}%, ${stops})`;
  }

  function load(p: State) {
    st = clone(p);
    const fresh = seg<Kind>([['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']], st.kind, (v) => { st.kind = v; update(); });
    kindSeg.replaceWith(fresh); kindSeg = fresh;
    renderStops(); update();
  }

  function renderStops() {
    stopsBox.replaceChildren(...st.stops.map((s, i) => {
      const col = h('input', { type: 'color', value: s.color, class: 'grad-color' });
      const hex = h('input', { class: 'input mono', value: s.color, style: 'width:110px' });
      const pos = h('input', { type: 'range', min: 0, max: 100, value: s.pos });
      const lab = h('span', { class: 'muted mono', style: 'width:42px;text-align:right' }, `${s.pos}%`);
      col.addEventListener('input', () => { s.color = col.value; hex.value = col.value; update(); });
      hex.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(hex.value)) { s.color = hex.value; col.value = hex.value; update(); } });
      pos.addEventListener('input', () => { s.pos = +pos.value; lab.textContent = `${s.pos}%`; update(); });
      return h('div', { class: 'grad-stop' }, col, hex, pos, lab,
        h('button', { class: 'icon-btn', title: 'Remove stop', disabled: st.stops.length <= 2, onclick: () => { st.stops.splice(i, 1); renderStops(); update(); } }, icon('x', 16)));
    }));
  }

  function addStop() {
    if (st.stops.length >= 8) return;
    const sorted = [...st.stops].sort((a, b) => a.pos - b.pos);
    let gap = 0, at = 50;
    for (let i = 1; i < sorted.length; i++) if (sorted[i].pos - sorted[i - 1].pos > gap) { gap = sorted[i].pos - sorted[i - 1].pos; at = Math.round((sorted[i].pos + sorted[i - 1].pos) / 2); }
    st.stops.push({ color: '#ffffff', pos: at });
    renderStops(); update();
  }

  function random() {
    const hue = Math.floor(Math.random() * 360);
    const hsl = (h2: number, s: number, l: number) => {
      const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
      const f = (n: number) => { const k = (n + h2 / 30) % 12; const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
      return `#${f(0)}${f(8)}${f(4)}`;
    };
    const n = 2 + Math.floor(Math.random() * 2);
    load({
      kind: st.kind, angle: Math.floor(Math.random() * 360), shape: st.shape, px: 50, py: 50,
      stops: Array.from({ length: n }, (_, i) => ({ color: hsl((hue + i * (40 + Math.random() * 60)) % 360, 70 + Math.random() * 25, 45 + Math.random() * 25), pos: Math.round((i / (n - 1)) * 100) })),
    });
  }

  function update() {
    const c = css(st);
    preview.style.background = c;
    cssOut.textContent = `background: ${c};`;
    angleIn.value = String(st.angle);
    angleLab.textContent = `${st.kind === 'conic' ? 'Start angle' : 'Angle'} · ${st.angle}°`;
    angleField.classList.toggle('hidden', st.kind === 'radial');
    radialCtl.classList.toggle('hidden', st.kind === 'linear');
    shapeSeg.parentElement!.classList.toggle('hidden', st.kind !== 'radial');
    pxIn.value = String(st.px); pyIn.value = String(st.py);
    posLab.textContent = `Center · ${st.px}% ${st.py}%`;
  }

  async function savePng() {
    const W = 1600, H = 900;
    const c = h('canvas', { width: W, height: H });
    const x = c.getContext('2d')!;
    const cx = (st.px / 100) * W, cy = (st.py / 100) * H;
    let g: CanvasGradient;
    if (st.kind === 'linear') {
      // CSS angle: 0deg points up, clockwise. Gradient line length matches CSS's corner-to-corner rule.
      const a = (st.angle * Math.PI) / 180;
      const dx = Math.sin(a), dy = -Math.cos(a);
      const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
      g = x.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
    } else if (st.kind === 'radial') {
      // farthest-corner radius, as CSS uses by default
      const r = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([px, py]) => Math.hypot(px - cx, py - cy)));
      g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      if (st.shape === 'ellipse') { x.translate(cx, cy); x.scale(1, H / W); x.translate(-cx, -cy); g = x.createRadialGradient(cx, cy, 0, cx, cy, r * Math.SQRT2 * (W / Math.hypot(W, H))); }
    } else {
      g = x.createConicGradient(((st.angle - 90) * Math.PI) / 180, cx, cy);
    }
    [...st.stops].sort((a, b) => a.pos - b.pos).forEach((s) => g.addColorStop(s.pos / 100, s.color));
    x.fillStyle = g;
    x.fillRect(-W, -H * 4, W * 3, H * 9);
    download(await canvasToBlob(c, 'image/png'), 'gradient.png');
  }

  renderStops();
  update();
}
