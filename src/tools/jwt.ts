import { copyBtn, h } from '../lib';

function b64url(s: string) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function rel(ms: number) {
  const d = ms - Date.now();
  const abs = Math.abs(d) / 1000;
  const units: [number, Intl.RelativeTimeFormatUnit][] = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute'], [1, 'second']];
  const [s, u] = units.find(([s]) => abs >= s) ?? [1, 'second'];
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(d / 1000 / s), u);
}

const LABELS: Record<string, string> = { iss: 'Issuer', sub: 'Subject', aud: 'Audience', exp: 'Expires', nbf: 'Not before', iat: 'Issued at' };

export default function (root: HTMLElement) {
  const input = h('textarea', { class: 'input', spellcheck: false, placeholder: 'Paste a JWT (eyJhbGciOi…)', style: 'min-height:120px' });
  const out = h('div', { class: 'tool-body' });

  function block(title: string, obj: unknown) {
    const text = JSON.stringify(obj, null, 2);
    return h('div', { class: 'tool-body', style: 'gap:8px' },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, title), copyBtn(() => text)),
      h('div', { class: 'out' }, text));
  }

  function run() {
    const tok = input.value.trim().replace(/^Bearer\s+/i, '');
    if (!tok) { out.replaceChildren(); return; }
    const parts = tok.split('.');
    let header: Record<string, unknown>, payload: Record<string, unknown>;
    try {
      if (parts.length !== 3) throw new Error(`A JWT has 3 parts separated by dots; this has ${parts.length}.`);
      header = JSON.parse(b64url(parts[0]));
      payload = JSON.parse(b64url(parts[1]));
    } catch (e) {
      out.replaceChildren(h('div', { class: 'bad' }, e instanceof SyntaxError || e instanceof DOMException ? 'Could not decode this token. Check that it was pasted in full.' : (e as Error).message));
      return;
    }

    const now = Date.now();
    const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    const nbf = typeof payload.nbf === 'number' ? payload.nbf * 1000 : null;
    const pill = nbf && nbf > now ? h('span', { class: 'pill warn' }, `Not yet valid · ${rel(nbf)}`)
      : exp && exp < now ? h('span', { class: 'pill warn', style: 'background:#fbe4e1;color:#b42318' }, `Expired ${rel(exp)}`)
      : exp ? h('span', { class: 'pill' }, `Valid until ${new Date(exp).toLocaleString()}`)
      : h('span', { class: 'pill' }, 'No expiry');

    const claims = Object.keys(LABELS).filter((k) => k in payload).flatMap((k) => {
      const v = payload[k];
      const val = ['exp', 'nbf', 'iat'].includes(k) && typeof v === 'number'
        ? `${new Date(v * 1000).toLocaleString()} (${rel(v * 1000)})` : Array.isArray(v) ? v.join(', ') : String(v);
      return [h('div', { class: 'k' }, `${LABELS[k]} · ${k}`), h('div', { class: 'v' }, val), h('div')];
    });

    out.replaceChildren(
      h('div', { class: 'row', style: 'align-items:center' }, pill,
        h('span', { class: 'muted' }, `Algorithm ${header.alg ?? '?'} · signature not verified`)),
      ...(claims.length ? [h('div', { class: 'kv' }, claims)] : []),
      h('div', { class: 'two' }, block('Header', header), block('Payload', payload)));
  }

  input.addEventListener('input', run);
  root.append(input, out, h('p', { class: 'muted' }, 'Decoding happens in this tab. Tokens are never sent anywhere, but treat production tokens as secrets all the same.'));
}
