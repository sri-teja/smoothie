import { copy, debounce, dropzone, formatBytes, h, seg } from '../lib';

const ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;

export default function (root: HTMLElement, initial?: File[]) {
  let mode: 'text' | 'file' = initial?.length ? 'file' : 'text';
  let enc: 'hex' | 'b64' = 'hex';
  let buf: ArrayBuffer | null = null;
  let digests: Record<string, Uint8Array> = {};
  let run = 0;

  const text = h('textarea', { class: 'input', spellcheck: false, placeholder: 'Type or paste text…', style: 'min-height:140px' });
  const fileInfo = h('div', { class: 'muted' });
  const drop = dropzone({ accept: '*', title: 'Drop a file or click to choose', hint: 'Any type, any size your memory allows. It is read locally.', onFiles: ([f]) => openFile(f) });
  const fileBox = h('div', { class: 'tool-body' }, drop, fileInfo);
  const compare = h('input', { class: 'input', placeholder: 'Paste a checksum to verify (optional)', spellcheck: false });
  const match = h('div', { class: 'muted' });
  const table = h('div', { class: 'kv' });

  const fmt = (b: Uint8Array) => enc === 'hex' ? [...b].map((x) => x.toString(16).padStart(2, '0')).join('') : btoa(String.fromCharCode(...b));

  async function compute() {
    const id = ++run;
    const data = mode === 'text' ? new TextEncoder().encode(text.value) : buf;
    if (!data) { digests = {}; render(); return; }
    const out: Record<string, Uint8Array> = {};
    for (const a of ALGOS) out[a] = new Uint8Array(await crypto.subtle.digest(a, data));
    if (id === run) { digests = out; render(); }
  }

  function render() {
    const want = compare.value.trim().toLowerCase();
    let hit = '';
    table.replaceChildren(...ALGOS.flatMap((a) => {
      const v = digests[a] ? fmt(digests[a]) : '—';
      const isHit = !!want && digests[a] && (fmt(digests[a]).toLowerCase() === want ||
        [...digests[a]].map((x) => x.toString(16).padStart(2, '0')).join('') === want);
      if (isHit) hit = a;
      const style = isHit ? 'background:#e9f4ea' : '';
      return [
        h('div', { class: 'k', style }, a),
        h('div', { class: 'v', style }, v),
        h('div', { class: 'c', style }, h('button', { class: 'btn btn-ghost btn-sm', disabled: !digests[a], onclick: () => copy(v) }, 'Copy')),
      ];
    }));
    match.className = !want ? 'muted' : hit ? 'ok' : 'bad';
    match.textContent = !want ? '' : hit ? `Match · ${hit}` : 'No match';
  }

  async function openFile(f: File) {
    fileInfo.textContent = `Reading ${f.name}…`;
    buf = await f.arrayBuffer();
    fileInfo.textContent = `${f.name} · ${formatBytes(f.size)}`;
    compute();
  }

  const setMode = (m: typeof mode) => {
    mode = m;
    text.classList.toggle('hidden', m !== 'text');
    fileBox.classList.toggle('hidden', m !== 'file');
    compute();
  };

  text.addEventListener('input', debounce(compute, 80));
  compare.addEventListener('input', render);

  root.append(
    h('div', { class: 'panel panel-pad row between' },
      seg([['text', 'Text'], ['file', 'File']], mode, setMode),
      seg([['hex', 'Hex'], ['b64', 'Base64']], enc, (v) => { enc = v; render(); })),
    text, fileBox, table, compare, match);

  setMode(mode);
  if (initial?.[0]) openFile(initial[0]);
  return () => { run++; };
}
