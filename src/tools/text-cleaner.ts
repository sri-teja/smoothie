import { copy, debounce, download, field, h, seg } from '../lib';

type Sort = 'none' | 'az' | 'za' | 'natural' | 'length' | 'shuffle';

const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function shuffle<T>(a: T[]) {
  const r = new Uint32Array(1);
  for (let i = a.length - 1; i > 0; i--) {
    crypto.getRandomValues(r);
    const j = r[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function (root: HTMLElement, initial?: File[]) {
  const input = h('textarea', { class: 'input', placeholder: 'Paste a list or any text, one item per line…', style: 'min-height:320px' });
  const output = h('textarea', { class: 'input', readonly: true, style: 'min-height:320px' });
  const stats = h('span', { class: 'muted' });

  const box = (label: string, on = false) => {
    const el = h('input', { type: 'checkbox', checked: on });
    el.addEventListener('change', run);
    return { el, node: h('label', { class: 'check' }, el, label) };
  };
  const trim = box('Trim each line', true);
  const spaces = box('Collapse repeated spaces');
  const empty = box('Remove empty lines', true);
  const dedupe = box('Remove duplicate lines', true);
  const dedupeCase = box('Ignore case for duplicates');
  const reverse = box('Reverse order');
  const join = box('Remove line breaks');
  const number = box('Number lines');

  const text = (placeholder: string) => {
    const el = h('input', { class: 'input', placeholder });
    el.addEventListener('input', debounce(run, 120));
    return el;
  };
  const prefix = text('e.g. - ');
  const suffix = text('e.g. ,');
  const without = text('Drop lines with…');
  const only = text('Keep lines with…');

  let sort: Sort = 'none';
  const sortSeg = seg<Sort>(
    [['none', 'None'], ['az', 'A → Z'], ['za', 'Z → A'], ['natural', 'Natural'], ['length', 'By length'], ['shuffle', 'Shuffle']],
    sort, (v) => { sort = v; run(); });

  function run() {
    const src = input.value;
    let lines = src ? src.replace(/\r\n?/g, '\n').split('\n') : [];
    const before = lines.length;

    if (trim.el.checked) lines = lines.map((l) => l.trim());
    if (spaces.el.checked) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
    if (empty.el.checked) lines = lines.filter((l) => l.trim() !== '');
    const drop = without.value, keep = only.value;
    if (drop) lines = lines.filter((l) => !l.toLowerCase().includes(drop.toLowerCase()));
    if (keep) lines = lines.filter((l) => l.toLowerCase().includes(keep.toLowerCase()));

    let dupes = 0;
    if (dedupe.el.checked) {
      const seen = new Set<string>();
      lines = lines.filter((l) => {
        const k = dedupeCase.el.checked ? l.toLowerCase() : l;
        if (seen.has(k)) { dupes++; return false; }
        seen.add(k);
        return true;
      });
    }

    if (sort === 'az') lines.sort(collator.compare);
    else if (sort === 'za') lines.sort((a, b) => collator.compare(b, a));
    else if (sort === 'natural') lines.sort(natural.compare);
    else if (sort === 'length') lines.sort((a, b) => a.length - b.length || collator.compare(a, b));
    else if (sort === 'shuffle') shuffle(lines);
    if (reverse.el.checked) lines.reverse();

    const pre = prefix.value, suf = suffix.value;
    const width = String(lines.length).length;
    lines = lines.map((l, i) => `${number.el.checked ? `${String(i + 1).padStart(width, ' ')}. ` : ''}${pre}${l}${suf}`);

    output.value = join.el.checked ? lines.join(' ') : lines.join('\n');
    const after = join.el.checked ? (lines.length ? 1 : 0) : lines.length;
    stats.textContent = `${before.toLocaleString()} line${before === 1 ? '' : 's'} → ${after.toLocaleString()} line${after === 1 ? '' : 's'}`
      + (dedupe.el.checked ? ` · ${dupes.toLocaleString()} duplicate${dupes === 1 ? '' : 's'} removed` : '');
  }

  input.addEventListener('input', debounce(run, 80));

  const options = h('div', { class: 'panel panel-pad tool-body' },
    h('div', { class: 'tc-checks' }, trim.node, spaces.node, empty.node, dedupe.node, dedupeCase.node, reverse.node, join.node, number.node),
    h('div', { class: 'field' }, h('span', null, 'Sort'), sortSeg),
    h('div', { class: 'tc-fields' },
      field('Add prefix', prefix), field('Add suffix', suffix),
      field('Remove lines containing', without), field('Keep only lines containing', only)));

  const actions = h('div', { class: 'row between' },
    stats,
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { input.value = output.value; run(); } }, 'Use output as input'),
      h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(output.value) }, 'Copy'),
      h('button', { class: 'btn btn-dark btn-sm', onclick: () => download(output.value, 'cleaned.txt') }, 'Download .txt')));

  root.append(options, actions,
    h('div', { class: 'two' }, field('Input', input), field('Output', output)));

  run();
  if (initial?.[0]) initial[0].text().then((t) => { input.value = t; run(); });
  input.focus();
}
