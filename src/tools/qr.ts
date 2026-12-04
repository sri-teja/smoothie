import QRCode from 'qrcode';
import { canvasToBlob, debounce, download, field, h, seg } from '../lib';

type Kind = 'url' | 'text' | 'wifi' | 'email' | 'tel' | 'vcard';
const esc = (s: string) => s.replace(/([\;,:"])/g, '\\$1');

export default function (root: HTMLElement) {
  let kind: Kind = 'url';
  const inp = (ph: string, type = 'text') => h('input', { class: 'input', placeholder: ph, type });
  const f = {
    url: inp('https://example.com', 'url'), text: h('textarea', { class: 'input', style: 'min-height:120px;font-family:var(--font)', placeholder: 'Any text' }),
    ssid: inp('Network name'), pass: inp('Password'), sec: h('select', { class: 'select' }, ...['WPA', 'WEP', 'nopass'].map((v) => h('option', { value: v }, v === 'nopass' ? 'None' : v))), hidden: h('input', { type: 'checkbox' }),
    to: inp('name@example.com', 'email'), subject: inp('Subject'), body: inp('Message'),
    tel: inp('+1 555 123 4567', 'tel'),
    name: inp('Full name'), org: inp('Company'), phone: inp('Phone', 'tel'), mail: inp('Email', 'email'), site: inp('Website'),
  };
  f.url.value = 'https://example.com';
  const groups: Record<Kind, HTMLElement> = {
    url: field('Link', f.url),
    text: field('Text', f.text),
    wifi: h('div', { class: 'tool-body' }, field('Network name (SSID)', f.ssid), field('Password', f.pass), field('Security', f.sec), h('label', { class: 'check' }, f.hidden, 'Hidden network')),
    email: h('div', { class: 'tool-body' }, field('To', f.to), field('Subject', f.subject), field('Message', f.body)),
    tel: field('Phone number', f.tel),
    vcard: h('div', { class: 'tool-body' }, field('Name', f.name), field('Company', f.org), field('Phone', f.phone), field('Email', f.mail), field('Website', f.site)),
  };

  const size = h('select', { class: 'select' }, ...[256, 512, 1024, 2048].map((v) => h('option', { value: v, selected: v === 1024 }, `${v} px`)));
  const ec = h('select', { class: 'select' }, ...[['L', 'Low (7%)'], ['M', 'Medium (15%)'], ['Q', 'Quartile (25%)'], ['H', 'High (30%)']].map(([v, l]) => h('option', { value: v, selected: v === 'M' }, l)));
  const fg = h('input', { type: 'color', value: '#141414', class: 'input', style: 'padding:4px' });
  const bg = h('input', { type: 'color', value: '#ffffff', class: 'input', style: 'padding:4px' });
  const margin = h('select', { class: 'select' }, ...[0, 1, 2, 4].map((v) => h('option', { value: v, selected: v === 2 }, String(v))));
  const canvas = h('canvas');
  const msg = h('div', { class: 'muted' });
  const pngBtn = h('button', { class: 'btn btn-dark', onclick: () => save('png') }, 'Download PNG');
  const svgBtn = h('button', { class: 'btn btn-line', onclick: () => save('svg') }, 'Download SVG');

  function payload(): string {
    switch (kind) {
      case 'url': return f.url.value.trim();
      case 'text': return f.text.value;
      case 'wifi': return f.ssid.value ? `WIFI:T:${f.sec.value};S:${esc(f.ssid.value)};${f.sec.value !== 'nopass' ? `P:${esc(f.pass.value)};` : ''}${f.hidden.checked ? 'H:true;' : ''};` : '';
      case 'email': {
        if (!f.to.value) return '';
        const q = new URLSearchParams();
        if (f.subject.value) q.set('subject', f.subject.value);
        if (f.body.value) q.set('body', f.body.value);
        const qs = q.toString().replace(/\+/g, '%20');
        return `mailto:${f.to.value}${qs ? `?${qs}` : ''}`;
      }
      case 'tel': return f.tel.value ? `tel:${f.tel.value.replace(/[^\d+]/g, '')}` : '';
      case 'vcard': {
        if (!f.name.value) return '';
        const v = (s: string) => s.replace(/([\;,])/g, '\\$1');
        return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${v(f.name.value)}`, `N:${v(f.name.value)};;;;`,
          f.org.value && `ORG:${v(f.org.value)}`, f.phone.value && `TEL:${f.phone.value}`,
          f.mail.value && `EMAIL:${f.mail.value}`, f.site.value && `URL:${f.site.value}`, 'END:VCARD'].filter(Boolean).join('\n');
      }
    }
  }
  const opts = () => ({ errorCorrectionLevel: ec.value as 'L' | 'M' | 'Q' | 'H', margin: +margin.value, width: +size.value, color: { dark: fg.value, light: bg.value } });

  async function render() {
    const text = payload();
    pngBtn.disabled = svgBtn.disabled = !text;
    if (!text) { canvas.classList.add('hidden'); msg.textContent = 'Fill in the fields to see your QR code.'; return; }
    try {
      await QRCode.toCanvas(canvas, text, { ...opts(), width: 300 });
      canvas.classList.remove('hidden');
      msg.textContent = `${text.length} characters encoded`;
    } catch (e) {
      canvas.classList.add('hidden');
      msg.textContent = (e as Error).message.includes('too big') ? 'Too much data for a QR code. Shorten it or lower the error correction.' : (e as Error).message;
    }
  }
  async function save(type: 'png' | 'svg') {
    const text = payload();
    if (!text) return;
    if (type === 'svg') download(await QRCode.toString(text, { ...opts(), type: 'svg' }), 'qr-code.svg', 'image/svg+xml');
    else { const c = h('canvas'); await QRCode.toCanvas(c, text, opts()); download(await canvasToBlob(c, 'image/png'), 'qr-code.png'); }
  }

  const live = debounce(render, 120);
  const inputs = h('div', { class: 'tool-body' }, ...Object.values(groups));
  const show = () => (Object.keys(groups) as Kind[]).forEach((k) => groups[k].classList.toggle('hidden', k !== kind));
  inputs.addEventListener('input', live);
  inputs.addEventListener('change', live);

  const options = h('div', { class: 'row' }, field('Size', size, 'width:120px'), field('Error correction', ec, 'width:150px'), field('Margin', margin, 'width:80px'), field('Color', fg, 'width:64px'), field('Background', bg, 'width:64px'));
  options.addEventListener('input', live);
  options.addEventListener('change', live);

  root.append(h('div', { class: 'two' },
    h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
      seg<Kind>([['url', 'Link'], ['text', 'Text'], ['wifi', 'Wi-Fi'], ['email', 'Email'], ['tel', 'Phone'], ['vcard', 'Contact']], kind, (v) => { kind = v; show(); render(); }),
      inputs, options),
    h('div', { class: 'panel panel-pad tool-body', style: 'align-content:start' },
      h('div', { class: 'qr-out' }, canvas, msg), h('div', { class: 'row' }, pngBtn, svgBtn))));
  show();
  render();
}
