import { copyBtn, h } from '../lib';

const split = (s: string) =>
  s.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const lw = (s: string) => split(s).map((w) => w.toLowerCase());
const SMALL = new Set('a an and as at but by for in nor of on or so the to up yet via'.split(' '));

const CASES: [string, (s: string) => string][] = [
  ['camelCase', (s) => lw(s).map((w, i) => (i ? cap(w) : w)).join('')],
  ['PascalCase', (s) => lw(s).map(cap).join('')],
  ['snake_case', (s) => lw(s).join('_')],
  ['CONSTANT_CASE', (s) => lw(s).join('_').toUpperCase()],
  ['kebab-case', (s) => lw(s).join('-')],
  ['dot.case', (s) => lw(s).join('.')],
  ['Title Case', (s) => s.toLowerCase().replace(/[\p{L}\p{N}']+/gu, (w, i: number) => (i && SMALL.has(w) ? w : cap(w)))],
  ['Sentence case', (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, p, c) => p + c.toUpperCase())],
  ['lowercase', (s) => s.toLowerCase()],
  ['UPPERCASE', (s) => s.toUpperCase()],
  ['slug', (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')],
];

export default function (root: HTMLElement) {
  const ta = h('textarea', { class: 'input', style: 'min-height:120px', placeholder: 'Type or paste text, e.g. "user profile ID" or "getHTTPResponse"' }, 'Hello world from userProfileID');
  const list = h('div', { class: 'tool-body', style: 'gap:8px' });
  const outs = CASES.map(([name, fn]) => {
    const o = h('div', { class: 'out', style: 'flex:1;min-width:0' });
    list.append(h('div', { class: 'row', style: 'align-items:center;flex-wrap:nowrap' },
      h('span', { class: 'label', style: 'width:120px;flex:none' }, name), o, copyBtn(() => o.textContent ?? '')));
    return () => { o.textContent = fn(ta.value) || ' '; };
  });
  const run = () => outs.forEach((f) => f());
  ta.addEventListener('input', run);
  root.append(ta, h('div', { class: 'panel panel-pad' }, list));
  run();
}
