import { copy, h, icon, toast } from '../lib';

const FIELDS = [
  ['source', 'utm_source', 'Source', 'google, newsletter, linkedin', true],
  ['medium', 'utm_medium', 'Medium', 'cpc, email, social', false],
  ['campaign', 'utm_campaign', 'Campaign', 'spring_launch', false],
  ['term', 'utm_term', 'Term', 'paid keyword (optional)', false],
  ['content', 'utm_content', 'Content', 'hero_button (optional)', false],
  ['id', 'utm_id', 'Campaign ID', 'optional', false],
] as const;
type Key = (typeof FIELDS)[number][0];

const PRESETS: [string, string, string][] = [
  ['Google Ads', 'google', 'cpc'], ['Newsletter', 'newsletter', 'email'], ['LinkedIn', 'linkedin', 'social'],
  ['X', 'x', 'social'], ['Product Hunt', 'producthunt', 'referral'], ['Facebook', 'facebook', 'social'],
];
const HISTORY = 'smoothie.utm.history';

const readHistory = (): string[] => { try { const v = JSON.parse(localStorage.getItem(HISTORY) || '[]'); return Array.isArray(v) ? v.slice(0, 10) : []; } catch { return []; } };
const writeHistory = (list: string[]) => { try { localStorage.setItem(HISTORY, JSON.stringify(list.slice(0, 10))); } catch { /* ignore */ } };

export default function (root: HTMLElement) {
  const vals: Record<Key, string> = { source: '', medium: '', campaign: '', term: '', content: '', id: '' };
  let normalize = true;
  let history = readHistory();

  const urlIn = h('input', { class: 'input', placeholder: 'https://yoursite.com/pricing', spellcheck: false });
  const inputs = {} as Record<Key, HTMLInputElement>;
  const fieldEls = FIELDS.map(([k, , label, ph, req]) => {
    const el = h('input', { class: 'input', placeholder: ph, spellcheck: false });
    el.addEventListener('input', () => { vals[k] = el.value; build(); });
    inputs[k] = el;
    return h('label', { class: 'field' }, h('span', null, label, req ? h('i', { class: 'biz-req' }, ' required') : ''), el);
  });
  urlIn.addEventListener('input', build);

  const normBox = h('input', { type: 'checkbox', checked: true });
  normBox.addEventListener('change', () => { normalize = normBox.checked; build(); });

  const out = h('div', { class: 'out biz-url' });
  const status = h('div', { class: 'muted' });
  const copyBtn = h('button', { class: 'btn btn-dark', type: 'button', onclick: () => { const u = build(); if (u) { copy(u); remember(u); } } }, 'Copy link');
  const qrBox = h('input', { type: 'checkbox' });
  const qrWrap = h('div', { class: 'qr-out hidden', style: 'min-height:0' });
  qrBox.addEventListener('change', build);

  const parseIn = h('input', { class: 'input', placeholder: 'Paste a tagged link to edit it', spellcheck: false });
  parseIn.addEventListener('input', () => {
    const u = toUrl(parseIn.value.trim());
    if (!u) return;
    for (const [k, p] of FIELDS) { vals[k] = u.searchParams.get(p) ?? ''; inputs[k].value = vals[k]; u.searchParams.delete(p); }
    urlIn.value = u.toString();
    build();
    toast('Fields filled from the link');
  });

  const historyList = h('div', { class: 'biz-history' });

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      h('label', { class: 'field' }, h('span', null, 'Website URL'), urlIn),
      h('div', { class: 'row', style: 'gap:6px;align-items:center' }, h('span', { class: 'muted' }, 'Presets'),
        ...PRESETS.map(([label, src, med]) => h('button', {
          class: 'chip', type: 'button',
          onclick: () => { vals.source = src; vals.medium = med; inputs.source.value = src; inputs.medium.value = med; build(); },
        }, label))),
      h('div', { class: 'biz-3' }, ...fieldEls),
      h('label', { class: 'check' }, normBox, 'Lowercase values and replace spaces with dashes')),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row between' }, h('b', { style: 'font-weight:500' }, 'Your link'), status),
      out,
      h('div', { class: 'row', style: 'align-items:center' }, copyBtn, h('label', { class: 'check' }, qrBox, 'Show QR code')),
      qrWrap),
    h('div', { class: 'panel panel-pad tool-body' },
      h('label', { class: 'field' }, h('span', null, 'Edit an existing link'), parseIn)),
    historyList);

  function toUrl(raw: string): URL | null {
    if (!raw) return null;
    try { return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  }

  function clean(v: string) {
    v = v.trim();
    return normalize ? v.toLowerCase().replace(/\s+/g, '-') : v;
  }

  function build(): string {
    const u = toUrl(urlIn.value.trim());
    if (!u) {
      out.textContent = urlIn.value.trim() ? 'That does not look like a valid URL.' : 'Fill in the website URL and a source.';
      out.classList.add('muted');
      status.textContent = '';
      copyBtn.disabled = true;
      qrWrap.classList.add('hidden');
      return '';
    }
    for (const [k, p] of FIELDS) {
      const v = clean(vals[k]);
      if (v) u.searchParams.set(p, v); else u.searchParams.delete(p);
    }
    const url = u.toString();
    out.textContent = url;
    out.classList.remove('muted');
    const missing = (['source', 'medium', 'campaign'] as Key[]).filter((k) => !clean(vals[k]));
    status.textContent = missing.length ? `Missing ${missing.join(', ')}` : `${url.length} characters`;
    status.className = missing.includes('source') ? 'bad' : 'muted';
    copyBtn.disabled = !clean(vals.source);
    renderQr(url);
    return url;
  }

  async function renderQr(url: string) {
    qrWrap.classList.toggle('hidden', !qrBox.checked);
    if (!qrBox.checked) return;
    const QR = (await import('qrcode')).default;
    const c = h('canvas');
    try { await QR.toCanvas(c, url, { width: 220, margin: 1 }); qrWrap.replaceChildren(c); } catch { qrWrap.replaceChildren(h('span', { class: 'muted' }, 'Link too long for a QR code')); }
  }

  function remember(url: string) {
    history = [url, ...history.filter((x) => x !== url)].slice(0, 10);
    writeHistory(history);
    renderHistory();
  }

  function renderHistory() {
    historyList.replaceChildren(...(history.length ? [
      h('div', { class: 'row between', style: 'margin-bottom:8px' },
        h('b', { style: 'font-weight:500' }, 'Recent links'),
        h('span', { class: 'muted' }, 'Kept in this browser only')),
      ...history.map((url, i) => h('div', { class: 'file', style: 'grid-template-columns:1fr auto' },
        h('div', { class: 'name mono', style: 'font-size:13px', title: url }, url),
        h('div', { class: 'acts' },
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => copy(url) }, 'Copy'),
          h('button', { class: 'icon-btn', type: 'button', title: 'Remove', onclick: () => { history.splice(i, 1); writeHistory(history); renderHistory(); } }, icon('x', 16))))),
    ] : []));
    historyList.className = history.length ? 'panel panel-pad files' : '';
  }

  build();
  renderHistory();
}
