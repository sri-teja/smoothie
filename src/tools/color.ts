import { copyBtn, h } from '../lib';

type RGB = [number, number, number];
const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

/** Parse any CSS color the browser understands into sRGB 0–255 (alpha ignored). */
function parse(input: string): RGB | null {
  const s = input.trim();
  if (!s) return null;
  if (/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s)) {
    let x = s.replace('#', '');
    if (x.length === 3) x = [...x].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB;
  }
  if (!CSS.supports('color', s)) return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = s;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

const hex = (c: RGB) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
function hsl([r, g, b]: RGB) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let hh = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh = (hh * 60 + 360) % 360;
  }
  return `hsl(${Math.round(hh)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}
const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function oklch(c: RGB) {
  const [r, g, b] = c.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  const H = C < 1e-4 ? 0 : (Math.atan2(B, A) * 180 / Math.PI + 360) % 360;
  return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(1)})`;
}
const lum = (c: RGB) => { const [r, g, b] = c.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

function picker(initial: string, onChange: (c: RGB) => void) {
  const color = h('input', { type: 'color', value: initial, class: 'input', style: 'width:56px;padding:4px;flex:none' });
  const text = h('input', { class: 'input mono', value: initial, spellcheck: false });
  const set = (c: RGB) => { color.value = hex(c); onChange(c); };
  color.addEventListener('input', () => { text.value = color.value; set(parse(color.value)!); });
  text.addEventListener('input', () => { const c = parse(text.value); text.style.borderColor = c ? '' : 'var(--bad)'; if (c) set(c); });
  return h('div', { class: 'row', style: 'flex-wrap:nowrap' }, color, text);
}

export default function (root: HTMLElement) {
  const swatch = h('div', { class: 'swatch' });
  const kv = h('div', { class: 'kv' });
  const showColor = (c: RGB) => {
    swatch.style.background = hex(c);
    const rows: [string, string][] = [['HEX', hex(c)], ['RGB', `rgb(${c.join(' ')})`], ['HSL', hsl(c)], ['OKLCH', oklch(c)]];
    kv.replaceChildren(...rows.flatMap(([k, v]) => [h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'c' }, copyBtn(() => v))]));
  };

  let fg: RGB = [20, 20, 20], bg: RGB = [228, 242, 34];
  const sample = h('div', { style: 'border-radius:10px;padding:24px;border:1px solid var(--line)' },
    h('div', { style: 'font-size:28px;letter-spacing:-0.02em' }, 'Large text sample'),
    h('div', { style: 'font-size:15px;margin-top:6px' }, 'Normal body text looks like this at 15 px.'));
  const big = h('div', { style: 'font-size:44px;letter-spacing:-0.03em;line-height:1' });
  const checks = h('div', { class: 'row', style: 'gap:8px' });
  const showContrast = () => {
    const r = ratio(fg, bg);
    sample.style.color = hex(fg); sample.style.background = hex(bg);
    big.textContent = `${r.toFixed(2)} : 1`;
    const t = (label: string, need: number) => h('span', { class: r >= need ? 'pill' : 'pill warn' }, `${r >= need ? 'Pass' : 'Fail'} · ${label}`);
    checks.replaceChildren(t('AA normal', 4.5), t('AA large', 3), t('AAA normal', 7), t('AAA large', 4.5));
  };

  root.append(
    h('div', { class: 'two' },
      h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
        h('span', { class: 'label' }, 'Any CSS color: hex, rgb(), hsl(), oklch() or a name'),
        picker('#3b6cf6', showColor), swatch),
      h('div', { class: 'panel panel-pad', style: 'align-content:start' }, kv)),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, h('div', null, h('div', { class: 'label' }, 'Contrast ratio (WCAG 2.1)'), big), checks),
      h('div', { class: 'two' },
        h('div', { class: 'field' }, h('span', null, 'Text color'), picker('#141414', (c) => { fg = c; showContrast(); })),
        h('div', { class: 'field' }, h('span', null, 'Background color'), picker('#e4f222', (c) => { bg = c; showContrast(); }))),
      sample));
  showColor(parse('#3b6cf6')!);
  showContrast();
}
