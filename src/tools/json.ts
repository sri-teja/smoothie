import { baseName, copy, download, formatBytes, h, seg } from '../lib';

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortDeep((v as Record<string, unknown>)[k])]));
  }
  return v;
}

function errorPos(msg: string, text: string): string {
  const lc = msg.match(/line (\d+) column (\d+)/i);
  if (lc) return `line ${lc[1]}, column ${lc[2]}`;
  const p = msg.match(/position (\d+)/i);
  if (p) {
    const before = text.slice(0, +p[1]).split('\n');
    return `line ${before.length}, column ${before[before.length - 1].length + 1}`;
  }
  return '';
}

export default function (root: HTMLElement, initial?: File[]) {
  let indent: string = '2';
  let name = 'data';
  const input = h('textarea', { class: 'input', spellcheck: false, placeholder: 'Paste JSON here…', style: 'min-height:420px' });
  const output = h('textarea', { class: 'input', spellcheck: false, readonly: true, style: 'min-height:420px' });
  const status = h('div', { class: 'muted' }, 'Paste or open a JSON file to start.');
  const fileIn = h('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'hidden' });

  const space = () => (indent === 'tab' ? '\t' : +indent);
  const parse = (): unknown => JSON.parse(input.value);

  function apply(fn: (v: unknown) => string) {
    const text = input.value;
    if (!text.trim()) { output.value = ''; status.className = 'muted'; status.textContent = 'Paste or open a JSON file to start.'; return; }
    try {
      const v = parse();
      output.value = fn(v);
      const n = Array.isArray(v) ? `${v.length} items` : v && typeof v === 'object' ? `${Object.keys(v).length} keys` : typeof v;
      status.className = 'ok';
      status.textContent = `Valid JSON · ${n} · ${formatBytes(new Blob([text]).size)}`;
    } catch (e) {
      const msg = (e as Error).message;
      const pos = errorPos(msg, text);
      status.className = 'bad';
      status.textContent = `Invalid JSON${pos ? ` at ${pos}` : ''}: ${msg.replace(/\s*(in JSON )?at position \d+.*$|\s*\(line \d+ column \d+\)/i, '')}`;
    }
  }

  let mode: 'format' | 'minify' | 'sort' = 'format';
  const run = () => apply((v) =>
    mode === 'minify' ? JSON.stringify(v) : JSON.stringify(mode === 'sort' ? sortDeep(v) : v, null, space()));

  input.addEventListener('input', run);
  fileIn.addEventListener('change', async () => { const f = fileIn.files?.[0]; if (f) await openFile(f); fileIn.value = ''; });

  async function openFile(f: File) {
    name = baseName(f.name);
    input.value = await f.text();
    run();
  }

  const btn = (label: string, m: typeof mode) => h('button', { class: 'btn btn-line btn-sm', onclick: () => { mode = m; run(); } }, label);

  root.append(
    h('div', { class: 'panel panel-pad row between' },
      h('div', { class: 'row', style: 'align-items:center' },
        btn('Format', 'format'), btn('Minify', 'minify'), btn('Sort keys', 'sort'),
        // Label and options wrap as one unit, so "Indent" never ends a line on its own.
        h('span', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:nowrap' },
          h('span', { class: 'muted' }, 'Indent'),
          seg([['2', '2'], ['4', '4'], ['tab', 'Tab']], indent, (v) => { indent = v; if (mode !== 'minify') run(); }))),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => fileIn.click() }, 'Open file'), fileIn,
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => output.value && copy(output.value) }, 'Copy'),
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => output.value && download(output.value, `${name}.json`, 'application/json') }, 'Download'))),
    status,
    h('div', { class: 'two' }, input, output));

  if (initial?.[0]) openFile(initial[0]);
}
