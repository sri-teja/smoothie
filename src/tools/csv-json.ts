import Papa from 'papaparse';
import { baseName, copy, debounce, download, h, seg } from '../lib';

type Dir = 'csv2json' | 'json2csv';
type Delim = 'auto' | ',' | ';' | '\t';

/** Flatten nested objects to dot keys; arrays become JSON strings. */
function flatten(obj: unknown, prefix = '', out: Record<string, unknown> = {}) {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
      else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
    }
  } else out[prefix || 'value'] = Array.isArray(obj) ? JSON.stringify(obj) : obj;
  return out;
}

export default function (root: HTMLElement, initial?: File[]) {
  let dir: Dir = 'csv2json';
  let delim: Delim = 'auto';
  let name = 'data';

  const header = h('input', { type: 'checkbox', checked: true });
  const typing = h('input', { type: 'checkbox', checked: true });
  const skipEmpty = h('input', { type: 'checkbox', checked: true });
  const input = h('textarea', { class: 'input', spellcheck: false, style: 'min-height:320px' });
  const output = h('textarea', { class: 'input', spellcheck: false, readonly: true, style: 'min-height:320px' });
  const status = h('div', { class: 'muted' });
  const preview = h('div', { class: 'csv-table' });
  const fileIn = h('input', { type: 'file', accept: '.csv,.tsv,.json,text/csv,application/json,text/plain', class: 'hidden' });

  const csvOpts = h('div', { class: 'row', style: 'align-items:center;gap:16px' },
    h('label', { class: 'check' }, header, 'First row is header'),
    h('label', { class: 'check' }, typing, 'Detect numbers & booleans'),
    h('label', { class: 'check' }, skipEmpty, 'Skip empty lines'));

  const dirSeg = seg<Dir>([['csv2json', 'CSV → JSON'], ['json2csv', 'JSON → CSV']], dir, (v) => { dir = v; sync(); });
  const delimSeg = seg<Delim>([['auto', 'Auto'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']], delim, (v) => { delim = v; run(); });

  function sync() {
    dirSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === dir));
    csvOpts.classList.toggle('hidden', dir !== 'csv2json');
    input.placeholder = dir === 'csv2json' ? 'Paste CSV here…' : 'Paste a JSON array of objects here…';
    run();
  }

  function showTable(fields: string[], rows: unknown[][], total: number) {
    if (!fields.length && !rows.length) { preview.replaceChildren(); return; }
    const cell = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    preview.replaceChildren(h('table', null,
      fields.length ? h('thead', null, h('tr', null, h('th', null, '#'), ...fields.map((f) => h('th', null, f)))) : null,
      h('tbody', null, ...rows.slice(0, 50).map((r, i) => h('tr', null, h('td', { class: 'n' }, i + 1), ...r.map((c) => h('td', null, cell(c))))))),
      ...(total > 50 ? [h('div', { class: 'muted', style: 'padding:8px 12px' }, `Showing first 50 of ${total} rows`)] : []));
  }

  function fail(msg: string) {
    output.value = '';
    preview.replaceChildren();
    status.className = 'bad';
    status.textContent = msg;
  }

  function run() {
    const text = input.value;
    if (!text.trim()) {
      output.value = ''; preview.replaceChildren();
      status.className = 'muted'; status.textContent = 'Paste data or open a file to start.';
      return;
    }
    if (dir === 'csv2json') {
      const res = Papa.parse<unknown>(text.replace(/^﻿/, ''), {
        header: header.checked,
        dynamicTyping: typing.checked,
        skipEmptyLines: skipEmpty.checked ? 'greedy' : false,
        delimiter: delim === 'auto' ? '' : delim,
      });
      const fatal = res.errors.find((e) => e.type !== 'FieldMismatch');
      if (fatal && !res.data.length) return fail(`Could not parse CSV: ${fatal.message}`);
      output.value = JSON.stringify(res.data, null, 2);
      const fields = header.checked ? res.meta.fields ?? [] : [];
      const rows = header.checked
        ? (res.data as Record<string, unknown>[]).map((r) => fields.map((f) => r[f]))
        : (res.data as unknown[][]);
      const cols = header.checked ? fields.length : Math.max(0, ...rows.map((r) => r.length));
      showTable(fields, rows, rows.length);
      const warn = res.errors.length ? ` · ${res.errors.length} row warning${res.errors.length === 1 ? '' : 's'} (${res.errors[0].message})` : '';
      status.className = res.errors.length ? 'muted' : 'ok';
      status.textContent = `${rows.length} rows · ${cols} columns · delimiter ${JSON.stringify(res.meta.delimiter)}${warn}`;
    } else {
      let data: unknown;
      try { data = JSON.parse(text); } catch (e) { return fail(`Invalid JSON: ${(e as Error).message}`); }
      if (!Array.isArray(data)) data = [data];
      const flat = (data as unknown[]).map((r) => flatten(r));
      const fields = [...new Set(flat.flatMap((r) => Object.keys(r)))];
      output.value = Papa.unparse({ fields, data: flat.map((r) => fields.map((f) => r[f] ?? '')) }, { delimiter: delim === 'auto' ? ',' : delim });
      showTable(fields, flat.map((r) => fields.map((f) => r[f])), flat.length);
      status.className = 'ok';
      status.textContent = `${flat.length} rows · ${fields.length} columns`;
    }
  }

  const live = debounce(run, 120);
  input.addEventListener('input', live);
  [header, typing, skipEmpty].forEach((c) => c.addEventListener('change', run));

  async function openFile(f: File) {
    name = baseName(f.name);
    const isJson = /\.json$/i.test(f.name) || f.type === 'application/json';
    dir = isJson ? 'json2csv' : 'csv2json';
    if (/\.tsv$/i.test(f.name)) { delim = '\t'; delimSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === '\t')); }
    input.value = await f.text();
    sync();
  }
  fileIn.addEventListener('change', async () => { const f = fileIn.files?.[0]; if (f) await openFile(f); fileIn.value = ''; });

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' },
        h('div', { class: 'row', style: 'align-items:end;gap:20px' },
          h('div', { class: 'field' }, h('span', null, 'Direction'), dirSeg),
          h('div', { class: 'field' }, h('span', null, 'Delimiter'), delimSeg)),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => fileIn.click() }, 'Open file'), fileIn,
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { input.value = ''; run(); } }, 'Clear'),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => output.value && copy(output.value) }, 'Copy'),
          h('button', {
            class: 'btn btn-dark btn-sm',
            onclick: () => output.value && (dir === 'csv2json'
              ? download(output.value, `${name}.json`, 'application/json')
              : download(output.value, `${name}.csv`, 'text/csv')),
          }, 'Download'))),
      csvOpts),
    status,
    h('div', { class: 'two' }, input, output),
    preview);

  sync();
  if (initial?.[0]) openFile(initial[0]);
}
