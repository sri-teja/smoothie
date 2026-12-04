import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { baseName, copy, debounce, download, h } from '../lib';

const SAMPLE = `# Release notes

Write **Markdown** on the left and see it rendered here. Everything stays in this tab.

## What's new

- [x] Faster image compression
- [x] Split PDFs by range
- [ ] Dark mode (not planned)

> Private by construction, not by promise.

| Tool | Runs locally |
| --- | --- |
| Merge PDF | Yes |
| JSON formatter | Yes |

\`\`\`js
const greet = (name) => \`Hello, \${name}\`;
\`\`\`

Learn more in the [README](https://example.com).
`;

// Never let the preview fetch anything: remote images are replaced by their alt text,
// and every link opens in a new tab without a referrer.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') ?? '';
    if (!/^(data:image\/|blob:)/i.test(src)) {
      const alt = node.getAttribute('alt') || 'image';
      node.replaceWith(Object.assign(document.createElement('span'), { className: 'md-img', textContent: `[${alt}]` }));
    }
  }
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

const render = (md: string) => DOMPurify.sanitize(marked.parse(md, { gfm: true, breaks: false, async: false }) as string);

const DOC_CSS = `body{font:16px/1.6 system-ui,sans-serif;color:#141414;max-width:760px;margin:48px auto;padding:0 20px}
h1,h2,h3{font-weight:500;letter-spacing:-.02em;line-height:1.2}code,pre{font-family:ui-monospace,Menlo,monospace;background:#f5f4f0;border-radius:4px}
code{padding:2px 5px;font-size:.9em}pre{padding:14px;overflow:auto}pre code{padding:0}blockquote{margin:0;padding:2px 16px;border-left:3px solid #d6d3cb;color:#4a4a46}
table{border-collapse:collapse}th,td{border:1px solid #e6e4de;padding:6px 12px;text-align:left}a{color:#141414}`;

export default function (root: HTMLElement, initial?: File[]) {
  let name = 'document';
  const editor = h('textarea', { class: 'input', spellcheck: true, style: 'min-height:520px' }, SAMPLE);
  const preview = h('div', { class: 'md-preview panel panel-pad' });
  const stats = h('span', { class: 'muted' });
  const fileIn = h('input', { type: 'file', accept: '.md,.markdown,text/markdown,text/plain', class: 'hidden' });

  function update() {
    preview.innerHTML = render(editor.value);
    const words = editor.value.trim() ? editor.value.trim().split(/\s+/).length : 0;
    stats.textContent = `${words} word${words === 1 ? '' : 's'} · ${editor.value.length} characters`;
  }
  const live = debounce(update, 80);
  editor.addEventListener('input', live);

  /** Wrap the selection (or insert a placeholder) and keep it selected. */
  function wrap(before: string, after = before, placeholder = 'text') {
    const s = editor.selectionStart, e = editor.selectionEnd;
    const sel = editor.value.slice(s, e) || placeholder;
    editor.setRangeText(before + sel + after, s, e, 'end');
    editor.setSelectionRange(s + before.length, s + before.length + sel.length);
    editor.focus();
    update();
  }
  /** Prefix every selected line. */
  function prefix(p: string) {
    const v = editor.value;
    const s = v.lastIndexOf('\n', editor.selectionStart - 1) + 1;
    let e = v.indexOf('\n', editor.selectionEnd);
    if (e === -1) e = v.length;
    const block = v.slice(s, e).split('\n').map((l) => p + l).join('\n');
    editor.setRangeText(block, s, e, 'select');
    editor.focus();
    update();
  }

  const tb = (label: string, title: string, fn: () => void) =>
    h('button', { class: 'btn btn-line btn-sm', title, type: 'button', onclick: fn }, label);

  editor.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === 'b') { e.preventDefault(); wrap('**'); }
    if (e.key === 'i') { e.preventDefault(); wrap('_'); }
  });

  async function openFile(f: File) {
    name = baseName(f.name);
    editor.value = await f.text();
    update();
  }
  fileIn.addEventListener('change', async () => { const f = fileIn.files?.[0]; if (f) await openFile(f); fileIn.value = ''; });

  const standalone = () => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${name}</title>\n<style>${DOC_CSS}</style>\n</head>\n<body>\n${render(editor.value)}\n</body>\n</html>\n`;

  root.append(
    h('div', { class: 'panel panel-pad row between' },
      h('div', { class: 'row', style: 'gap:6px' },
        tb('B', 'Bold (⌘B)', () => wrap('**')),
        tb('I', 'Italic (⌘I)', () => wrap('_')),
        tb('Link', 'Link', () => wrap('[', '](https://)', 'link text')),
        tb('H2', 'Heading', () => prefix('## ')),
        tb('List', 'Bulleted list', () => prefix('- ')),
        tb('Code', 'Inline code', () => wrap('`')),
        tb('Quote', 'Quote', () => prefix('> '))),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => fileIn.click() }, 'Open file'), fileIn,
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(render(editor.value)) }, 'Copy HTML'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => download(editor.value, `${name}.md`, 'text/markdown') }, 'Download .md'),
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => download(standalone(), `${name}.html`, 'text/html') }, 'Download .html'))),
    stats,
    h('div', { class: 'two' }, editor, preview));

  update();
  if (initial?.[0]) openFile(initial[0]);
}
