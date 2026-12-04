import { copy, download, field, h, seg } from '../lib';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const fmt = (s: string) => `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;

function v4() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return fmt(hex(b));
}

let lastMs = 0;
let seq = 0;
function v7() {
  // RFC 9562: 48-bit ms timestamp, version 7, 12-bit counter (rand_a) for monotonic order, variant, 62 random bits.
  const b = crypto.getRandomValues(new Uint8Array(16));
  let ms = Date.now();
  if (ms <= lastMs) { seq++; if (seq > 0xfff) { lastMs++; seq = 0; } ms = lastMs; } else { lastMs = ms; seq = b[7] & 0x7f; }
  for (let i = 5; i >= 0; i--) { b[i] = ms % 256; ms = Math.floor(ms / 256); }
  b[6] = 0x70 | ((seq >> 8) & 0x0f);
  b[7] = seq & 0xff;
  b[8] = (b[8] & 0x3f) | 0x80;
  return fmt(hex(b));
}

export default function (root: HTMLElement) {
  let ver: 'v4' | 'v7' = 'v4';
  const count = h('input', { class: 'input', type: 'number', min: 1, max: 1000, value: 5 });
  const upper = h('input', { type: 'checkbox' });
  const noDash = h('input', { type: 'checkbox' });
  const out = h('div', { class: 'out', style: 'max-height:480px;overflow:auto' });
  let ids: string[] = [];

  function gen() {
    const n = Math.min(1000, Math.max(1, Math.floor(+count.value || 1)));
    count.value = String(n);
    ids = Array.from({ length: n }, () => {
      let s = ver === 'v4' ? v4() : v7();
      if (noDash.checked) s = s.replace(/-/g, '');
      return upper.checked ? s.toUpperCase() : s;
    });
    out.textContent = ids.join('\n');
  }

  [upper, noDash].forEach((c) => c.addEventListener('change', gen));
  count.addEventListener('change', gen);

  root.append(
    h('div', { class: 'panel panel-pad row', style: 'align-items:end;gap:20px' },
      h('div', { class: 'field' }, h('span', null, 'Version'), seg([['v4', 'v4 · random'], ['v7', 'v7 · time-ordered']], ver, (v) => { ver = v; gen(); })),
      field('How many', count, 'width:110px'),
      h('label', { class: 'check', style: 'height:40px' }, upper, 'Uppercase'),
      h('label', { class: 'check', style: 'height:40px' }, noDash, 'No hyphens'),
      h('div', { class: 'row', style: 'margin-left:auto' },
        h('button', { class: 'btn btn-dark', onclick: gen }, 'Generate'),
        h('button', { class: 'btn btn-ghost', onclick: () => copy(ids.join('\n')) }, 'Copy all'),
        h('button', { class: 'btn btn-ghost', onclick: () => download(ids.join('\n') + '\n', `uuids-${ver}.txt`) }, 'Download'))),
    out);
  gen();
}
