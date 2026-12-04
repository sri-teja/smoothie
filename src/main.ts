import '@fontsource-variable/inter';
import './styles.css';
import { h, icon, matches, toast } from './lib';
import { CATEGORIES, TOOLS, byId, type Category, type Tool } from './registry';

/** Placeholder until the project is named. Change it here (and in index.html <title>). */
const BRAND = 'Smoothie';

const app = document.getElementById('app')!;
let cleanup: (() => void) | void;
let pendingFiles: File[] | undefined;
let activeCat: Category | 'All' = 'All';
/** Set while the home page is mounted: lets files dropped or pasted anywhere be routed. */
let homeRoute: ((files: File[]) => void) | null = null;

/* ---------------- Chrome ---------------- */

/** Each category gets a fruit: a soft tile colour and a stronger icon colour. */
const FRUIT: Record<Category, [string, string, string]> = {
  Images: ['Strawberry', '#ffe4e8', '#e11d48'],
  PDF: ['Peach', '#ffeddc', '#ea580c'],
  Business: ['Coconut', '#f3ece4', '#8a5a3c'],
  Developer: ['Blueberry', '#e6e9ff', '#4f46e5'],
  Text: ['Kiwi', '#ecf8d4', '#4d7c0f'],
  Security: ['Plum', '#f3e8ff', '#9333ea'],
  Utilities: ['Mango', '#fff1cc', '#c2700a'],
};
const fruitStyle = (c: Category) => `--tile:${FRUIT[c][1]};--tile-ink:${FRUIT[c][2]}`;

/** Cup-and-straw mark, drawn inline so it inherits nothing and needs no request. */
function logo() {
  const span = h('span', { class: 'brand-mark', 'aria-hidden': 'true' });
  span.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M13.4 8.4 16.2 2.6h2.6" fill="none" stroke="#141414" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><rect x="4.4" y="7.4" width="15.2" height="2.8" rx="1.4" fill="#141414"/><path d="M5.8 10.2h12.4l-1.4 10.3a1.4 1.4 0 0 1-1.4 1.2H8.6a1.4 1.4 0 0 1-1.4-1.2z" fill="#e4f222" stroke="#141414" stroke-width="1.5" stroke-linejoin="round"/><circle cx="10.2" cy="14.6" r=".9" fill="#141414" opacity=".4"/><circle cx="13.8" cy="17.4" r=".8" fill="#141414" opacity=".4"/></svg>';
  return span;
}

function nav() {
  const bar = h('header', { class: 'nav' },
    h('div', { class: 'wrap' },
      h('a', { href: '#/', class: 'brand' },
        logo(), BRAND),
      h('nav', { class: 'nav-links' },
        h('a', { href: '#/', onclick: () => jumpTo('tools') }, 'Tools'),
        h('a', { href: '#/', onclick: () => jumpTo('privacy') }, 'Privacy'),
      ),
      h('div', { class: 'nav-right' },
        h('button', { class: 'search-btn', onclick: openPalette, 'aria-label': 'Search tools' },
          icon('search', 16), h('span', null, 'Search tools'), h('kbd', null, navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')),
        h('a', { class: 'btn btn-dark', href: '#/', onclick: () => jumpTo('tools') }, 'Browse tools'),
      ),
    ));
  addEventListener('scroll', () => bar.classList.toggle('scrolled', scrollY > 8), { passive: true });
  return bar;
}

function jumpTo(id: string) {
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
}

function footer() {
  return h('footer', { class: 'footer' },
    h('div', { class: 'wrap' },
      h('span', null, `${BRAND} · open source · MIT`),
      h('span', null, 'Runs entirely in your browser. Nothing is uploaded.')));
}

/* ---------------- Home ---------------- */

function toolCard(t: Tool) {
  return h('a', { class: 'card', href: `#/${t.id}` },
    h('div', { class: 'card-top' },
      h('div', { class: 'glyph', style: fruitStyle(t.cat), title: FRUIT[t.cat][0] }, icon(t.icon)),
      h('span', { class: 'card-go' }, icon('arrow', 18))),
    h('span', { class: 'tag' }, t.cat),
    h('h3', null, t.name),
    h('p', null, t.desc));
}

function home() {
  const fileInput = h('input', { type: 'file', multiple: true, class: 'hidden' });
  const suggest = h('div', { class: 'drop-suggest' });
  const dropTitle = h('h3', null, 'Toss a file in the blender');
  const dropHint = h('p', null, 'Drop, paste or click. Images, PDFs, JSON, text. It stays on this device.');

  const routeFiles = (files: File[]) => {
    if (!files.length) return;
    const fits = TOOLS.filter((t) => t.accepts && t.accepts !== '*' && files.every((f) => matches(f, t.accepts!)));
    const options = fits.length ? fits : TOOLS.filter((t) => t.accepts === '*');
    dropTitle.textContent = files.length === 1 ? files[0].name : `${files.length} files`;
    dropHint.textContent = 'What would you like to do?';
    suggest.replaceChildren(...options.map((t, i) =>
      h('button', {
        class: `btn ${i === 0 ? 'btn-accent' : 'btn-line'} btn-sm`,
        onclick: (e: Event) => { e.stopPropagation(); pendingFiles = files; location.hash = `#/${t.id}`; },
      }, t.name)));
  };

  homeRoute = (files) => { routeFiles(files); drop.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const drop = h('div', { class: 'drop', role: 'button', tabindex: 0 },
    h('div', { class: 'icon' }, icon('upload', 22)), dropTitle, dropHint, suggest, fileInput);
  drop.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => routeFiles([...(fileInput.files ?? [])]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); routeFiles([...(e.dataTransfer?.files ?? [])]); });

  const grid = h('div', { class: 'grid' });
  const chips = h('div', { class: 'filters' });
  const renderGrid = () => {
    const list = activeCat === 'All' ? TOOLS : TOOLS.filter((t) => t.cat === activeCat);
    grid.replaceChildren(...list.map(toolCard));
    chips.replaceChildren(...(['All', ...CATEGORIES] as const).map((c) =>
      h('button', { class: `chip ${c === activeCat ? 'on' : ''}`, onclick: () => { activeCat = c; renderGrid(); } },
        c === 'All' ? null : h('i', { class: 'fruit-dot', style: `background:${FRUIT[c][2]}` }),
        c, h('small', null, c === 'All' ? TOOLS.length : TOOLS.filter((t) => t.cat === c).length))));
  };
  renderGrid();

  const point = (title: string, body: string) =>
    h('li', null, icon('check', 18, '#e4f222'), h('div', null, h('b', null, title), h('span', null, body)));

  return h('main', null,
    h('section', { class: 'wrap hero' },
      h('span', { class: 'eyebrow' }, h('span', { class: 'dot' }), 'Freshly made in your browser · Nothing leaves your device'),
      h('h1', null, 'Blend, split, shrink.', h('br'), h('span', { class: 'soft' }, 'All on your device.')),
      h('p', { class: 'lede' }, `Compress images, merge PDFs, format JSON and ${TOOLS.length - 3} more tools. Everything is mixed right here in your browser, so your files never touch a server.`),
      h('div', { class: 'dropstage' }, drop),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', null, TOOLS.length), h('span', null, 'Tools on the menu, each doing one job well')),
        h('div', { class: 'stat' }, h('b', null, '0'), h('span', null, 'Bytes sent to a server')),
        h('div', { class: 'stat' }, h('b', null, '100%'), h('span', null, 'Open source, free, no account'))),
    ),
    h('section', { class: 'wrap section', id: 'tools' },
      h('div', { class: 'section-head' },
        h('div', null, h('h2', null, 'The menu'), h('p', null, 'Pick a tool, or drop a file above and we will suggest one.')),
        chips),
      grid),
    h('section', { class: 'wrap', id: 'privacy' },
      h('div', { class: 'privacy' },
        h('div', null,
          h('h2', null, 'Private by ', h('em', null, 'construction'), ', not by promise.'),
          h('p', null, 'The production build ships with a Content-Security-Policy that blocks every outgoing request. Even if we wanted to upload your files, the browser would refuse.')),
        h('ul', null,
          point('No uploads', 'Files are read by this tab with standard browser APIs.'),
          point('No accounts, no tracking', 'No analytics, cookies or third-party scripts.'),
          point('Works offline', 'Run it locally with one command, or load it once and pull the plug.'),
          point('Open source', 'Read every line. Fork it. Self-host it.')))),
  );
}

/* ---------------- Tool page ---------------- */

async function toolPage(t: Tool) {
  const body = h('div', { class: 'tool-body' }, h('div', { class: 'muted' }, 'Loading…'));
  const related = TOOLS.filter((x) => x.cat === t.cat && x.id !== t.id).slice(0, 3);
  const page = h('main', { class: 'wrap' },
    h('div', { class: 'tool-head' },
      h('div', { class: 'crumbs' },
        h('a', { href: '#/' }, 'Tools'), h('span', null, '/'),
        h('a', { href: '#/', onclick: () => { activeCat = t.cat; jumpTo('tools'); } }, t.cat),
        h('span', { class: 'local-badge' }, h('span', { class: 'dot' }), 'Runs locally')),
      h('h1', null, t.name),
      h('p', null, t.desc)),
    body,
    related.length ? h('section', { class: 'related' },
      h('h2', null, `More ${t.cat.toLowerCase()} tools`),
      h('div', { class: 'grid' }, related.map(toolCard))) : null);
  mount(page);
  document.title = `${t.name} · ${BRAND}`;

  const files = pendingFiles;
  pendingFiles = undefined;
  try {
    const mod = await t.load();
    body.replaceChildren();
    cleanup = mod.default(body, files);
  } catch (err) {
    console.error(err);
    body.replaceChildren(h('div', { class: 'panel panel-pad bad' }, 'This tool failed to load. Try reloading the page.'));
  }
}

/* ---------------- Router ---------------- */

function mount(main: HTMLElement) {
  app.replaceChildren(nav(), main, footer());
}

function route() {
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  homeRoute = null;
  const id = location.hash.replace(/^#\/?/, '');
  const tool = id ? byId(id) : undefined;
  if (tool) {
    toolPage(tool);
  } else {
    if (id && id !== 'tools' && id !== 'privacy') toast('Tool not found');
    document.title = `${BRAND} · Private, offline file and developer tools`;
    mount(home());
  }
  scrollTo(0, 0);
}

/* ---------------- Command palette ---------------- */

const paletteBg = h('div', { class: 'palette-bg' });
const pInput = h('input', { placeholder: 'Search tools…', 'aria-label': 'Search tools' });
const pList = h('ul');
let pSel = 0;
let pResults: Tool[] = [];
paletteBg.append(h('div', { class: 'palette' }, pInput, pList));
document.body.append(paletteBg);

function score(t: Tool, q: string) {
  const name = t.name.toLowerCase();
  if (name.startsWith(q)) return 3;
  if (name.includes(q)) return 2;
  return q.split(/\s+/).every((w) => `${name} ${t.keywords} ${t.cat}`.toLowerCase().includes(w)) ? 1 : 0;
}

function renderPalette() {
  const q = pInput.value.trim().toLowerCase();
  pResults = q ? TOOLS.map((t) => [t, score(t, q)] as const).filter(([, s]) => s).sort((a, b) => b[1] - a[1]).map(([t]) => t) : TOOLS;
  pSel = Math.min(pSel, Math.max(0, pResults.length - 1));
  pList.replaceChildren(...(pResults.length
    ? pResults.map((t, i) => h('li', { class: i === pSel ? 'sel' : '' },
        h('a', { href: `#/${t.id}`, onclick: closePalette }, h('span', { class: 'glyph sm', style: fruitStyle(t.cat) }, icon(t.icon, 15)), t.name, h('small', null, t.cat))))
    : [h('li', { class: 'empty' }, 'No tools match that search')]));
  pList.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}

function openPalette() {
  pInput.value = ''; pSel = 0; renderPalette();
  paletteBg.classList.add('open');
  pInput.focus();
}
function closePalette() { paletteBg.classList.remove('open'); }

pInput.addEventListener('input', () => { pSel = 0; renderPalette(); });
pInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { pSel = Math.min(pSel + 1, pResults.length - 1); renderPalette(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { pSel = Math.max(pSel - 1, 0); renderPalette(); e.preventDefault(); }
  if (e.key === 'Enter' && pResults[pSel]) { location.hash = `#/${pResults[pSel].id}`; closePalette(); }
});
paletteBg.addEventListener('click', (e) => { if (e.target === paletteBg) closePalette(); });
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); paletteBg.classList.contains('open') ? closePalette() : openPalette(); }
  if (e.key === 'Escape') closePalette();
  if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); openPalette(); }
});

// Files dropped outside a drop zone: route them on the home page, otherwise just
// stop the browser from navigating away to the file.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length && homeRoute) homeRoute(files);
});
addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files ?? [])];
  if (files.length && homeRoute) { e.preventDefault(); homeRoute(files); }
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

addEventListener('hashchange', route);
route();
