import { copy, debounce, h } from '../lib';

type Match = { i: number; text: string; groups: string[]; named: Record<string, string | undefined> | null };
type Result = { error?: string; matches: Match[]; capped: boolean; replaced: string | null };

// Runs inside a worker so a catastrophic pattern can be killed without freezing the tab.
const WORKER_SRC = `
self.onmessage = (e) => {
  const { pattern, flags, text, replacement } = e.data;
  try {
    const re = new RegExp(pattern, flags);
    const matches = [];
    let capped = false;
    if (re.global || re.sticky) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        if (matches.length >= 1000) { capped = true; break; }
        matches.push({ i: m.index, text: m[0], groups: m.slice(1).map((g) => g === undefined ? undefined : g), named: m.groups ? { ...m.groups } : null });
        if (m[0] === '') re.lastIndex += 1;
        if (!re.global) break;
      }
    } else {
      const m = re.exec(text);
      if (m) matches.push({ i: m.index, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : null });
    }
    const replaced = replacement === null ? null : text.replace(re, replacement);
    self.postMessage({ matches, capped, replaced });
  } catch (err) {
    self.postMessage({ error: err.message, matches: [], capped: false, replaced: null });
  }
};`;

const CHEATS: [string, string][] = [
  ['.', 'Any character'], ['\\d', 'Digit'], ['\\w', 'Word char'], ['\\s', 'Whitespace'],
  ['\\D', 'Not digit'], ['\\W', 'Not word'], ['\\S', 'Not space'], ['\\b', 'Word boundary'],
  ['^', 'Start'], ['$', 'End'], ['[abc]', 'Any of'], ['[^abc]', 'None of'], ['[a-z]', 'Range'],
  ['a*', '0 or more'], ['a+', '1 or more'], ['a?', '0 or 1'], ['a{2,5}', '2 to 5'], ['a+?', 'Lazy'],
  ['(abc)', 'Group'], ['(?:abc)', 'Non-capturing'], ['(?<name>abc)', 'Named group'],
  ['a|b', 'Either'], ['(?=abc)', 'Lookahead'], ['(?!abc)', 'Neg. lookahead'], ['(?<=abc)', 'Lookbehind'],
];

export default function (root: HTMLElement) {
  const flags = new Set(['g', 'm']);
  const pattern = h('input', { class: 'input mono', spellcheck: false, placeholder: 'e.g. (\\w+)@(\\w+)\\.com', value: '(?<user>[\\w.]+)@(?<domain>[\\w-]+\\.\\w+)' });
  const text = h('textarea', { class: 'input', spellcheck: false, style: 'min-height:200px' },
    'Write to hello@example.com or support@smoothie.dev.\nOld address: jane.doe@mail.org (deprecated)');
  const replacement = h('input', { class: 'input mono', spellcheck: false, placeholder: 'Replacement, e.g. $<user> at $<domain>', value: '' });
  const status = h('div', { class: 'muted' });
  const preview = h('div', { class: 'out rx-preview' });
  const table = h('div');
  const replaced = h('div', { class: 'out' });
  const replaceWrap = h('div', { class: 'tool-body hidden' }, h('div', { class: 'row between' }, h('span', { class: 'label' }, 'Result'),
    h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(replaced.textContent ?? '') }, 'Copy')), replaced);

  const flagBox = h('div', { class: 'filters' });
  const FLAGS: [string, string][] = [['g', 'global'], ['i', 'ignore case'], ['m', 'multiline'], ['s', 'dotall'], ['u', 'unicode'], ['y', 'sticky']];
  const renderFlags = () => flagBox.replaceChildren(...FLAGS.map(([f, label]) =>
    h('button', { class: `chip ${flags.has(f) ? 'on' : ''}`, title: label, onclick: () => { flags.has(f) ? flags.delete(f) : flags.add(f); renderFlags(); run(); } },
      h('span', { class: 'mono' }, f), h('small', null, label))));
  renderFlags();

  let worker: Worker | null = null;
  let workerUrl = '';
  let timer = 0;
  let seq = 0;

  function newWorker() {
    worker?.terminate();
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    worker = new Worker(workerUrl);
    return worker;
  }

  function run() {
    const id = ++seq;
    clearTimeout(timer);
    if (!pattern.value) {
      status.className = 'muted'; status.textContent = 'Type a pattern to start.';
      preview.textContent = text.value; table.replaceChildren(); replaceWrap.classList.add('hidden');
      return;
    }
    const w = worker ?? newWorker();
    const order = 'gimsuy';
    const fl = [...flags].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join('');
    w.onmessage = (e: MessageEvent<Result>) => { if (id === seq) { clearTimeout(timer); render(e.data); } };
    timer = window.setTimeout(() => {
      newWorker();
      status.className = 'bad';
      status.textContent = 'Pattern took too long (over 1 second). It may backtrack catastrophically.';
      preview.textContent = text.value; table.replaceChildren();
    }, 1000);
    w.postMessage({ pattern: pattern.value, flags: fl, text: text.value, replacement: replacement.value ? replacement.value : null });
  }

  function render(r: Result) {
    if (r.error) {
      status.className = 'bad'; status.textContent = r.error;
      preview.textContent = text.value; table.replaceChildren(); replaceWrap.classList.add('hidden');
      return;
    }
    status.className = r.matches.length ? 'ok' : 'muted';
    status.textContent = r.matches.length
      ? `${r.matches.length}${r.capped ? '+' : ''} match${r.matches.length === 1 ? '' : 'es'}${r.capped ? ' (showing first 1000)' : ''}`
      : 'No matches';

    // Highlighted preview
    const src = text.value;
    const parts: (string | Node)[] = [];
    let at = 0;
    r.matches.forEach((m, n) => {
      if (!m.text || m.i < at) return;
      parts.push(src.slice(at, m.i), h('mark', { class: n % 2 ? 'alt' : '' }, m.text));
      at = m.i + m.text.length;
    });
    parts.push(src.slice(at));
    preview.replaceChildren(...parts);

    // Match table
    if (!r.matches.length) { table.replaceChildren(); }
    else {
      const maxG = Math.max(0, ...r.matches.map((m) => m.groups.length));
      const names = r.matches[0].named ? Object.keys(r.matches[0].named) : [];
      const show = (v: string | undefined) => (v === undefined ? h('span', { class: 'muted' }, '—') : v === '' ? h('span', { class: 'muted' }, '""') : v);
      table.replaceChildren(h('div', { class: 'csv-table' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Index'), h('th', null, 'Match'),
          ...Array.from({ length: maxG }, (_, i) => h('th', null, `$${i + 1}`)), ...names.map((n) => h('th', null, `<${n}>`)))),
        h('tbody', null, ...r.matches.slice(0, 200).map((m, i) => h('tr', null,
          h('td', { class: 'n' }, i + 1), h('td', { class: 'n' }, m.i), h('td', null, show(m.text)),
          ...Array.from({ length: maxG }, (_, g) => h('td', null, show(m.groups[g]))),
          ...names.map((n) => h('td', null, show(m.named?.[n]))))))),
        r.matches.length > 200 ? h('div', { class: 'muted', style: 'padding:8px 12px' }, 'Table shows the first 200 matches') : null));
    }

    replaceWrap.classList.toggle('hidden', r.replaced === null);
    if (r.replaced !== null) replaced.textContent = r.replaced;
  }

  const live = debounce(run, 120);
  [pattern, text, replacement].forEach((el) => el.addEventListener('input', live));

  const insert = (tok: string) => {
    const s = pattern.selectionStart ?? pattern.value.length, e = pattern.selectionEnd ?? s;
    pattern.setRangeText(tok, s, e, 'end');
    pattern.focus();
    run();
  };

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'rx-pattern' }, h('span', { class: 'mono muted' }, '/'), pattern, h('span', { class: 'mono muted' }, '/')),
      flagBox,
      h('details', { class: 'rx-cheats' }, h('summary', null, 'Cheat sheet'),
        h('div', { class: 'rx-tokens' }, ...CHEATS.map(([t, d]) =>
          h('button', { class: 'chip', type: 'button', onclick: () => insert(t) }, h('span', { class: 'mono' }, t), h('small', null, d)))))),
    status,
    h('div', { class: 'two' },
      h('label', { class: 'field' }, h('span', null, 'Test text'), text),
      h('div', { class: 'field' }, h('span', null, 'Matches'), preview)),
    table,
    h('div', { class: 'panel panel-pad tool-body' },
      h('label', { class: 'field' }, h('span', null, 'Replace with (optional) · use $1, $<name>, $&'), replacement),
      replaceWrap));

  run();
  return () => { clearTimeout(timer); worker?.terminate(); if (workerUrl) URL.revokeObjectURL(workerUrl); };
}
