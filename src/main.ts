import '@fontsource-variable/inter';
import './styles.css';
import { copy, h, icon, matches, toast } from './lib';
import { CATEGORIES, TOOLS, byId, type Category, type Tool } from './registry';
import { watchNetwork, type NetStats } from './netwatch';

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
        installBtn(),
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

/* ---------------- Share menu ---------------- */

type ShareApp = { name: string; bg: string; glyph: string; href: (url: string, text: string) => string };
const enc = encodeURIComponent;
/** Simple white marks on each app's colour, drawn inline so the menu loads nothing from anywhere. */
const mark = (inner: string) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${inner}</svg>`;
const letter = (t: string, size = 15) => mark(`<text x="12" y="12" dy=".36em" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="${size}" fill="#fff">${t}</text>`);
const SHARE_APPS: ShareApp[] = [
  { name: 'WhatsApp', bg: '#25d366', glyph: mark('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8Z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'),
    href: (u, t) => `https://wa.me/?text=${enc(`${t} ${u}`)}` },
  { name: 'X', bg: '#141414', glyph: mark('<path d="M5 4.5h4l10 15h-4z" fill="#fff"/><path d="M18.5 4.5 13.3 10.4M10.7 13.6 5.5 19.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>'),
    href: (u, t) => `https://x.com/intent/tweet?text=${enc(t)}&url=${enc(u)}` },
  { name: 'LinkedIn', bg: '#0a66c2', glyph: letter('in', 15),
    href: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${enc(u)}` },
  { name: 'Facebook', bg: '#1877f2', glyph: letter('f', 20),
    href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${enc(u)}` },
  { name: 'Telegram', bg: '#229ed9', glyph: mark('<path d="M20.5 4 3 11l6 2.2L18 7l-7 7.6.4 5.4 3.2-4 4.4 3.2z" fill="#fff"/>'),
    href: (u, t) => `https://t.me/share/url?url=${enc(u)}&text=${enc(t)}` },
  { name: 'Email', bg: '#85837d', glyph: mark('<rect x="3.5" y="5.5" width="17" height="13" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>'),
    href: (u, t) => `mailto:?subject=${enc(document.title)}&body=${enc(`${t}\n\n${u}`)}` },
];

/* A small panel anchored to a button (share menu, install help). On phones the CSS makes it a bottom sheet. */
let popover: HTMLElement | null = null;
function closePopover() {
  popover?.remove();
  popover = null;
}

function openPopover(anchor: HTMLElement, label: string, ...content: (Node | null)[]) {
  const wasOpen = popover;
  closePopover();
  if (wasOpen?.dataset.anchor === anchor.dataset.pop) return; // second click on the same button closes it
  anchor.dataset.pop ||= String(Math.random());
  const panel = h('div', { class: 'popover', role: 'dialog', 'aria-label': label, 'data-anchor': anchor.dataset.pop }, ...content);
  document.body.append(panel);
  popover = panel;

  // Under the button, lined up with its outer edge, kept on screen; flips above when there is no room below.
  if (innerWidth > 560) {
    const r = anchor.getBoundingClientRect();
    const w = panel.offsetWidth, hgt = panel.offsetHeight;
    const want = r.left + r.width / 2 < innerWidth / 2 ? r.left : r.right - w;
    const left = Math.min(Math.max(12, want), innerWidth - w - 12);
    const below = r.bottom + 8 + hgt < innerHeight;
    panel.style.left = `${left + scrollX}px`;
    panel.style.top = `${(below ? r.bottom + 8 : r.top - 8 - hgt) + scrollY}px`;
  }
  setTimeout(() => addEventListener('click', outside), 0);
  function outside(e: Event) {
    if (popover !== panel) { removeEventListener('click', outside); return; }
    if (!panel.contains(e.target as Node)) { removeEventListener('click', outside); closePopover(); }
  }
}

function openShare(anchor: HTMLElement, heading: string, text: string) {
  const url = location.href;
  const copyBtnEl = h('button', { class: 'btn btn-dark btn-sm' }, 'Copy');
  copyBtnEl.addEventListener('click', async () => {
    await copy(url);
    toast('Link copied');
    copyBtnEl.textContent = 'Copied';
  });
  openPopover(anchor, heading,
    h('div', { class: 'pop-title' }, heading),
    h('div', { class: 'share-apps' }, SHARE_APPS.map((a) => {
      const tile = h('span', { class: 'share-tile', style: `background:${a.bg}`, 'aria-hidden': 'true' });
      tile.innerHTML = a.glyph;
      return h('a', { href: a.href(url, text), target: '_blank', rel: 'noopener noreferrer', onclick: closePopover }, tile, a.name);
    })),
    h('div', { class: 'share-link' }, h('span', null, url.replace(/^https?:\/\//, '')), copyBtnEl));
}

function shareBtn(heading: string, text: string, cls = 'btn btn-line btn-sm', label = 'Share') {
  const btn = h('button', { class: `${cls} share-btn`, 'aria-haspopup': 'dialog' }, icon('share', 15), label);
  btn.addEventListener('click', (e) => { e.stopPropagation(); openShare(btn, heading, text); });
  return btn;
}

/* ---------------- Install as an app ---------------- */

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
/** Chrome, Edge and Android hand us this event when the site can be installed. Safari never does. */
let installEvent: InstallPrompt | null = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canInstall = () => !isStandalone() && (installEvent !== null || isIOS);

function refreshInstall() {
  document.querySelectorAll('.install-btn').forEach((b) => b.classList.toggle('hidden', !canInstall()));
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallPrompt; refreshInstall(); });
addEventListener('appinstalled', () => { installEvent = null; refreshInstall(); toast(`${BRAND} is installed`); });

function installBtn() {
  const btn = h('button', { class: `btn btn-line install-btn${canInstall() ? '' : ' hidden'}`, 'aria-label': 'Install app' },
    icon('install', 16), h('span', null, 'Install app'));
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (installEvent) {
      const ev = installEvent;
      installEvent = null; // the browser only lets us show its prompt once
      await ev.prompt();
      await ev.userChoice;
      refreshInstall();
    } else {
      // Safari on iPhone and iPad has no install prompt; the only way is Add to Home Screen.
      openPopover(btn, `Install ${BRAND}`,
        h('div', { class: 'pop-title' }, `Install ${BRAND}`),
        h('p', { class: 'pop-text' }, 'In Safari, tap the Share button, then choose ', h('b', null, 'Add to Home Screen'), `. ${BRAND} then opens like an app and keeps working offline.`));
    }
  });
  return btn;
}

/* ---------------- Live network proof ---------------- */

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Runs fn on every network change while el is on the page, and stops once it is gone. */
function live(el: HTMLElement, fn: (s: NetStats) => void) {
  let shown = false;
  const stop = watchNetwork((s) => {
    if (el.isConnected) shown = true;
    else if (shown) { stop(); return; }
    fn(s);
  });
}

function netProof() {
  const label = h('span');
  const own = h('b');
  const warn = h('p', { class: 'net-warn hidden' });
  const box = h('details', { class: 'net-proof' },
    h('summary', null, h('span', { class: 'dot' }), label, h('small', null, 'Live · how we know')),
    h('div', null,
      h('p', null, 'Your browser keeps a list of every network request this page makes, and this counter reads it as you work. ',
        own, ` came from this site: ${BRAND}'s own code, loaded the first time you open each tool. Your files are read inside this tab, so they never appear in that list.`),
      h('p', null, "Check it yourself: open your browser's developer tools and watch the Network tab while you use a tool."),
      warn));
  live(box, (s) => {
    label.textContent = `${plural(s.other, 'request')} to other servers`;
    own.textContent = plural(s.own, 'request');
    box.classList.toggle('bad', s.other > 0);
    warn.classList.toggle('hidden', !s.other);
    warn.textContent = s.other ? `Requested from elsewhere: ${s.otherUrls.slice(-3).join(', ')}` : '';
  });
  return box;
}

function liveStat() {
  const n = h('b', null, '0');
  const stat = h('div', { class: 'stat' }, n, h('span', null, 'Requests to other servers, counted live in this tab'));
  live(stat, (s) => { n.textContent = String(s.other); });
  return stat;
}

/** A few everyday jobs, one tap away, above the full tool list. */
const COMMON = ['compress-image', 'merge-pdf', 'pdf-to-images', 'heic-to-jpg', 'sign-pdf', 'json'];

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
      h('span', { class: 'eyebrow' }, h('span', { class: 'dot' }), `${TOOLS.length} free tools · No uploads · No sign-up`),
      h('h1', null, 'Stop uploading your files', h('br'), h('span', { class: 'soft' }, 'to random websites.')),
      h('p', { class: 'lede' }, `Compress images, merge PDFs, format JSON and ${TOOLS.length - 3} more, right in your browser. Your files never leave your device. Open a tool, turn off your Wi-Fi, and it keeps working.`),
      h('div', { class: 'dropstage' }, drop),
      h('nav', { class: 'common', 'aria-label': 'Common tasks' },
        h('span', null, 'Common tasks'),
        COMMON.map(byId).filter((t): t is Tool => !!t).map((t) =>
          h('a', { class: 'common-link', href: `#/${t.id}` }, h('span', { class: 'glyph sm', style: fruitStyle(t.cat) }, icon(t.icon, 14)), t.name))),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', null, TOOLS.length), h('span', null, 'Tools on the menu, each doing one job well')),
        liveStat(),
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
          h('p', null, 'The production build ships with a Content-Security-Policy that blocks every outgoing request. Even if we wanted to upload your files, the browser would refuse.'),
          h('div', { class: 'share-cta' },
            h('p', null, 'Know someone who still uploads files to random websites?'),
            shareBtn(`Share ${BRAND}`, `${TOOLS.length} free file tools that run in your browser. Your files never get uploaded.`, 'btn btn-accent', `Share ${BRAND}`))),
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
        h('span', { class: 'local-badge' }, h('span', { class: 'dot' }), 'Runs locally'),
        shareBtn(`Share ${t.name}`, `${t.name} that runs in your browser. Free, no sign-up, and your files never get uploaded.`)),
      h('h1', null, t.name),
      h('p', null, t.desc),
      netProof()),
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
  closePopover();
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
  if (e.key === 'Escape') { closePalette(); closePopover(); }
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
