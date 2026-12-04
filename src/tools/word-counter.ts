import { debounce, h } from '../lib';

const STOP = new Set('a an and are as at be but by for from has have he her his i in is it its of on or our she so that the their them they this to was we were what when which who will with you your not do does did can could would should there been if into than then also just about more no yes my me us'.split(' '));

const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
function words(t: string): string[] {
  if (seg) return [...seg.segment(t)].filter((s) => s.isWordLike).map((s) => s.segment);
  return t.match(/[\p{L}\p{N}'’-]+/gu) ?? [];
}
const time = (n: number, wpm: number) => {
  const s = Math.round((n / wpm) * 60);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

export default function (root: HTMLElement, initial?: File[]) {
  const ta = h('textarea', { class: 'input', placeholder: 'Start typing or paste your text…', style: 'min-height:320px;font-family:var(--font);font-size:15px' });
  const counts = h('div', { class: 'counts' });
  const kw = h('div', { class: 'row', style: 'gap:8px' });

  const run = () => {
    const t = ta.value;
    const w = words(t);
    const stat = (v: string | number, l: string) => h('div', null, h('b', null, v), h('span', null, l));
    counts.replaceChildren(
      stat(w.length.toLocaleString(), 'Words'),
      stat([...t].length.toLocaleString(), 'Characters'),
      stat([...t.replace(/\s/g, '')].length.toLocaleString(), 'Characters without spaces'),
      stat((t.match(/[^.!?…]+[.!?…]+(\s|$)/g)?.length ?? (t.trim() ? 1 : 0)).toLocaleString(), 'Sentences'),
      stat(t.split(/\n\s*\n/).filter((p) => p.trim()).length, 'Paragraphs'),
      stat(t ? t.split('\n').length : 0, 'Lines'),
      stat(time(w.length, 238), 'Reading time'),
      stat(time(w.length, 150), 'Speaking time'));
    const freq = new Map<string, number>();
    for (const x of w) { const k = x.toLowerCase(); if (k.length > 2 && !STOP.has(k) && !/^\d+$/.test(k)) freq.set(k, (freq.get(k) ?? 0) + 1); }
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 5);
    kw.replaceChildren(top.length ? h('span', { class: 'muted' }, 'Top keywords') : h('span', { class: 'muted' }, 'Top keywords appear here'),
      ...top.map(([k, n]) => h('span', { class: 'chip', style: 'display:inline-flex;align-items:center' }, k, h('small', null, n))));
  };
  ta.addEventListener('input', debounce(run, 60));
  root.append(ta, counts, kw);
  run();
  if (initial?.[0]) initial[0].text().then((t) => { ta.value = t; run(); });
  ta.focus();
}
