import { copy, copyBtn, field, h } from '../lib';

const ZONES = ['local', 'UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Berlin', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];

function rel(ms: number) {
  const d = (ms - Date.now()) / 1000;
  const abs = Math.abs(d);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute'], [1, 'second']];
  const [s, u] = units.find(([s]) => abs >= s) ?? [1, 'second'];
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(d / s), u);
}

export default function (root: HTMLElement) {
  const nowS = h('b', { class: 'mono', style: 'font-size:28px;font-weight:400' });
  const nowMs = h('span', { class: 'mono muted' });
  const tick = () => { const n = Date.now(); nowS.textContent = String(Math.floor(n / 1000)); nowMs.textContent = `${n} ms`; };
  tick();
  const timer = setInterval(tick, 1000);

  const input = h('input', { class: 'input mono', placeholder: 'e.g. 1735689600 or 1735689600000', value: String(Math.floor(Date.now() / 1000)) });
  const zone = h('select', { class: 'select' }, ZONES.map((z) => h('option', { value: z }, z === 'local' ? `Local (${Intl.DateTimeFormat().resolvedOptions().timeZone})` : z)));
  const unit = h('span', { class: 'muted' });
  const table = h('div', { class: 'kv' });

  const dt = h('input', { class: 'input', type: 'datetime-local', step: 1 });
  const back = h('div', { class: 'kv' });

  const row = (k: string, v: string) => [h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'c' }, copyBtn(() => v))];

  function run() {
    const raw = input.value.trim();
    if (!/^-?\d+(\.\d+)?$/.test(raw)) {
      unit.textContent = raw ? 'Enter a number of seconds, milliseconds or microseconds.' : '';
      unit.className = raw ? 'bad' : 'muted';
      table.replaceChildren();
      return;
    }
    const n = +raw;
    const digits = Math.abs(Math.trunc(n)).toString().length;
    const [ms, label] = digits >= 15 ? [n / 1000, 'microseconds'] : digits >= 12 ? [n, 'milliseconds'] : [n * 1000, 'seconds'];
    const d = new Date(ms);
    if (isNaN(d.getTime())) { unit.textContent = 'Out of range.'; unit.className = 'bad'; table.replaceChildren(); return; }
    unit.className = 'muted';
    unit.textContent = `Read as ${label}`;
    const tz = zone.value === 'local' ? undefined : zone.value;
    const opts: Intl.DateTimeFormatOptions = { dateStyle: 'full', timeStyle: 'long', timeZone: tz };
    table.replaceChildren(
      ...row('ISO 8601 (UTC)', d.toISOString()),
      ...row(zone.value === 'local' ? 'Local time' : zone.value, d.toLocaleString('en-US', opts)),
      ...row('Relative', rel(ms)),
      ...row('Unix seconds', String(Math.floor(ms / 1000))),
      ...row('Unix milliseconds', String(Math.round(ms))),
      ...row('Day of year', String(Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5))));
  }

  function runBack() {
    if (!dt.value) { back.replaceChildren(); return; }
    const ms = new Date(dt.value).getTime();
    back.replaceChildren(...row('Unix seconds', String(Math.floor(ms / 1000))), ...row('Unix milliseconds', String(ms)), ...row('ISO 8601 (UTC)', new Date(ms).toISOString()));
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const n = new Date();
  dt.value = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;

  input.addEventListener('input', run);
  zone.addEventListener('change', run);
  dt.addEventListener('input', runBack);

  root.append(
    h('div', { class: 'panel panel-pad row between' },
      h('div', null, h('div', { class: 'label' }, 'Current Unix time'), nowS, h('div', null, nowMs)),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(nowS.textContent ?? '') }, 'Copy seconds'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copy(String(Date.now())) }, 'Copy ms'),
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => { input.value = String(Math.floor(Date.now() / 1000)); run(); } }, 'Use now'))),
    h('div', { class: 'panel panel-pad tool-body' },
      h('div', { class: 'row' }, field('Timestamp', input, 'flex:1;min-width:220px'), field('Timezone', zone, 'min-width:220px')),
      unit, table),
    h('div', { class: 'panel panel-pad tool-body' },
      field('Date and time (local) → Unix', dt, 'max-width:320px'), back));

  run();
  runBack();
  return () => clearInterval(timer);
}
