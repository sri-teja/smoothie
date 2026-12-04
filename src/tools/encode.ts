import { copy, dropzone, formatBytes, h, seg } from '../lib';

type Kind = 'b64' | 'url' | 'html';

function b64enc(s: string, urlSafe: boolean) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const out = btoa(bin);
  return urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out;
}
function b64dec(s: string) {
  let t = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (t.startsWith('data:')) t = t.slice(t.indexOf(',') + 1);
  while (t.length % 4) t += '=';
  const bin = atob(t);
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const htmlEnc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
function htmlDec(s: string) {
  const d = new DOMParser().parseFromString(`<!doctype html><body>${s.replace(/</g, '&lt;')}`, 'text/html');
  return d.body.textContent ?? '';
}

export default function (root: HTMLElement) {
  let kind: Kind = 'b64';
  let dir: 'enc' | 'dec' = 'enc';
  const input = h('textarea', { class: 'input', spellcheck: false, placeholder: 'Type or paste text…' });
  const output = h('textarea', { class: 'input', spellcheck: false, readonly: true });
  const status = h('div', { class: 'muted' });
  const urlSafe = h('input', { type: 'checkbox' });
  const b64Opts = h('label', { class: 'check' }, urlSafe, 'URL-safe');

  function run() {
    status.textContent = '';
    status.className = 'muted';
    const s = input.value;
    try {
      if (kind === 'b64') output.value = dir === 'enc' ? b64enc(s, urlSafe.checked) : b64dec(s);
      else if (kind === 'url') output.value = dir === 'enc' ? encodeURIComponent(s) : decodeURIComponent(s.replace(/\+/g, ' '));
      else output.value = dir === 'enc' ? htmlEnc(s) : htmlDec(s);
    } catch {
      output.value = '';
      status.className = 'bad';
      status.textContent = kind === 'b64' ? 'Not valid Base64 (or it is binary data, not UTF-8 text).' : 'Input could not be decoded.';
    }
  }

  const dirSeg = seg<'enc' | 'dec'>([['enc', 'Encode'], ['dec', 'Decode']], dir, (v) => { dir = v; run(); });
  const fileDrop = dropzone({
    accept: '*', title: 'Or drop a file to get its Base64', hint: 'The result is a data URL you can paste into HTML or CSS.',
    onFiles: ([f]) => {
      const r = new FileReader();
      r.onload = () => {
        output.value = String(r.result);
        input.value = '';
        status.className = 'muted';
        status.textContent = `${f.name} · ${formatBytes(f.size)} → ${formatBytes(output.value.length)} as data URL`;
      };
      r.readAsDataURL(f);
    },
  });

  input.addEventListener('input', run);
  urlSafe.addEventListener('change', run);

  root.append(
    h('div', { class: 'panel panel-pad row between' },
      h('div', { class: 'row', style: 'align-items:center' },
        seg<Kind>([['b64', 'Base64'], ['url', 'URL'], ['html', 'HTML entities']], kind, (v) => {
          kind = v; b64Opts.classList.toggle('hidden', v !== 'b64'); fileDrop.classList.toggle('hidden', v !== 'b64'); run();
        }),
        dirSeg, b64Opts),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => {
          input.value = output.value; dir = dir === 'enc' ? 'dec' : 'enc';
          dirSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === dir));
          run();
        } }, 'Swap'),
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => output.value && copy(output.value) }, 'Copy output'))),
    status,
    h('div', { class: 'two' }, input, output),
    fileDrop);
}
