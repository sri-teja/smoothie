import { diffArrays } from 'diff';
import { debounce, h } from '../lib';

export default function (root: HTMLElement) {
  const a = h('textarea', { class: 'input', placeholder: 'Paste the original text…', spellcheck: false });
  const b = h('textarea', { class: 'input', placeholder: 'Paste the changed text…', spellcheck: false });
  const ws = h('input', { type: 'checkbox' });
  const ic = h('input', { type: 'checkbox' });
  const summary = h('span', { class: 'muted' });
  const out = h('div', { class: 'diff' });

  const run = () => {
    if (!a.value && !b.value) { out.replaceChildren(h('div', { class: 's' }, '', 'Paste text on both sides to compare.')); summary.textContent = ''; return; }
    const norm = (l: string) => { if (ws.checked) l = l.replace(/\s+/g, ' ').trim(); return ic.checked ? l.toLowerCase() : l; };
    const parts = diffArrays(a.value.split('\n'), b.value.split('\n'), { comparator: (x, y) => norm(x) === norm(y) });
    let add = 0, del = 0;
    const rows: HTMLElement[] = [];
    for (const p of parts) {
      const lines = p.value;
      const cls = p.added ? 'a' : p.removed ? 'd' : 's';
      if (p.added) add += lines.length;
      if (p.removed) del += lines.length;
      for (const l of lines) rows.push(h('div', { class: cls }, h('span', null, p.added ? '+' : p.removed ? '−' : ' '), h('span', null, l || ' ')));
    }
    summary.textContent = add || del ? `+${add} −${del} lines` : 'No differences';
    out.replaceChildren(...(add || del ? rows : [h('div', { class: 's' }, '', 'No differences. The two texts match.')]));
  };
  const live = debounce(run, 200);
  [a, b].forEach((t) => t.addEventListener('input', live));
  [ws, ic].forEach((c) => c.addEventListener('change', run));

  root.append(
    h('div', { class: 'two' },
      h('label', { class: 'field' }, h('span', null, 'Original'), a),
      h('label', { class: 'field' }, h('span', null, 'Changed'), b)),
    h('div', { class: 'row between' },
      h('div', { class: 'row', style: 'gap:18px' },
        h('label', { class: 'check' }, ws, 'Ignore whitespace'),
        h('label', { class: 'check' }, ic, 'Ignore case'), summary),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { [a.value, b.value] = [b.value, a.value]; run(); } }, 'Swap'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { a.value = b.value = ''; run(); } }, 'Clear'))),
    out);
  run();
}
