import { baseName, copy, download, dropzone, formatBytes, h, toast } from '../lib';
import { isPasswordError, loadPdf } from '../pdfjs';

type Item = { str: string; x: number; y: number; w: number; size: number; eol: boolean };

/** Rebuild readable lines from pdf.js text items: group by baseline, order by x, add spaces at gaps. */
function pageText(items: Item[]): string {
  const sorted = items.filter((i) => i.str.length).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; size: number; items: Item[] }[] = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < Math.max(2, Math.min(l.size, it.size) * 0.5));
    if (line) line.items.push(it);
    else lines.push({ y: it.y, size: it.size, items: [it] });
  }
  lines.sort((a, b) => b.y - a.y);
  const out: string[] = [];
  let prev: (typeof lines)[number] | null = null;
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    let s = '';
    let end = -Infinity;
    for (const it of l.items) {
      const gap = it.x - end;
      if (s && gap > it.size * 0.3 && !/\s$/.test(s) && !/^\s/.test(it.str)) s += ' ';
      s += it.str;
      end = it.x + it.w;
    }
    // A bigger vertical jump than normal line spacing starts a new paragraph.
    if (prev && prev.y - l.y > Math.max(prev.size, l.size) * 1.8 && out.length && out[out.length - 1] !== '') out.push('');
    out.push(s.replace(/\s+$/, ''));
    prev = l;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let texts: string[] = [];
  let runId = 0;

  const sepBox = h('input', { type: 'checkbox', checked: true });
  const out = h('textarea', { class: 'input', readonly: true, style: 'min-height:420px;font-family:var(--font);font-size:14px', spellcheck: false });
  const status = h('div', { class: 'muted' });
  const counts = h('span', { class: 'muted' });
  const copyB = h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(out.value) }, 'Copy');
  const dl = h('button', { class: 'btn btn-dark btn-sm', onclick: () => file && download(out.value, `${baseName(file.name)}.txt`) }, 'Download .txt');

  const editor = h('div', { class: 'tool-body hidden' },
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, status, h('button', { class: 'btn btn-ghost btn-sm', onclick: reset }, 'Choose another')),
      h('div', { class: 'row between' },
        h('label', { class: 'check' }, sepBox, 'Mark where each page starts'),
        h('div', { class: 'row', style: 'align-items:center' }, counts, copyB, dl)),
      out,
      h('div', { class: 'muted' }, 'Scanned PDFs are pictures of pages and contain no text. Those would need OCR, which this tool does not do.')));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'Every word comes out as plain text, page by page.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);
  sepBox.addEventListener('change', compose);

  function compose() {
    out.value = texts.map((t, i) => (sepBox.checked ? `--- Page ${i + 1} ---\n${t}` : t)).join(sepBox.checked ? '\n\n' : '\n\n');
    const words = out.value.match(/\S+/g)?.length ?? 0;
    counts.textContent = `${words.toLocaleString()} words · ${out.value.length.toLocaleString()} characters`;
    const has = texts.some((t) => t.trim());
    copyB.disabled = dl.disabled = !has;
  }

  async function open(f: File) {
    const id = ++runId;
    let doc;
    try {
      doc = await loadPdf(await f.arrayBuffer());
    } catch (e) {
      toast(isPasswordError(e) ? 'This PDF is password-protected. Unlock it first.' : 'Not a readable PDF');
      return;
    }
    file = f;
    texts = [];
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
    out.value = '';
    compose();
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        if (id !== runId) return;
        status.textContent = `${f.name} · Reading page ${p} of ${doc.numPages}…`;
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        const items: Item[] = [];
        for (const it of tc.items) {
          if (!('str' in it)) continue;
          const [a, b, , , x, y] = it.transform as number[];
          items.push({ str: it.str, x, y, w: it.width, size: Math.hypot(a, b) || it.height || 10, eol: it.hasEOL });
        }
        texts.push(pageText(items));
        page.cleanup();
        compose();
      }
      const empty = !texts.some((t) => t.trim());
      status.textContent = `${f.name} · ${doc.numPages} page${doc.numPages === 1 ? '' : 's'} · ${formatBytes(f.size)}${empty ? ' · No text found (probably a scan)' : ''}`;
    } catch {
      status.textContent = `${f.name} · Stopped: part of this PDF could not be read`;
    } finally {
      doc.loadingTask.destroy();
    }
  }

  function reset() {
    runId++;
    file = null; texts = [];
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  if (initial?.[0]) open(initial[0]);
  return () => { runId++; };
}
