import { h } from '../lib';

const CURRENCIES: Record<string, [string, string]> = {
  INR: ['₹ INR', 'en-IN'], USD: ['$ USD', 'en-US'], EUR: ['€ EUR', 'en-IE'], GBP: ['£ GBP', 'en-GB'],
  AUD: ['A$ AUD', 'en-AU'], CAD: ['C$ CAD', 'en-CA'], SGD: ['S$ SGD', 'en-SG'], AED: ['AED', 'en-AE'], JPY: ['¥ JPY', 'en-US'],
};
const KEY = 'smoothie.runway.v1';
const HORIZON = 120; // months simulated for the runway answer
const CHART = 36; // months drawn

type Inputs = { cash: number; revenue: number; revGrowth: number; expenses: number; expGrowth: number; currency: string };
type Month = { i: number; date: Date; revenue: number; expenses: number; net: number; cash: number };

function guessCurrency() {
  const l = navigator.language || '';
  return l.endsWith('IN') ? 'INR' : l.endsWith('GB') ? 'GBP' : /^(de|fr|es|it|nl|pt)/.test(l) ? 'EUR' : 'USD';
}

function simulate(v: Inputs) {
  const months: Month[] = [];
  const start = new Date();
  start.setDate(1);
  let cash = v.cash;
  for (let i = 1; i <= HORIZON; i++) {
    const revenue = v.revenue * (1 + v.revGrowth / 100) ** (i - 1);
    const expenses = v.expenses * (1 + v.expGrowth / 100) ** (i - 1);
    const net = revenue - expenses;
    cash += net;
    const date = new Date(start.getFullYear(), start.getMonth() + i, 1);
    months.push({ i, date, revenue, expenses, net, cash });
  }
  const profitableAt = months.find((m) => m.net >= 0);
  const brokeAt = months.find((m) => m.cash < 0);
  let runway: number | null = null; // fractional months until cash hits zero
  if (brokeAt) {
    const before = brokeAt.i === 1 ? v.cash : months[brokeAt.i - 2].cash;
    runway = brokeAt.i - 1 + Math.max(0, Math.min(1, before / -brokeAt.net));
  }
  // "Default alive": revenue overtakes expenses before the money runs out.
  const alive = !!profitableAt && (!brokeAt || profitableAt.i < brokeAt.i);
  return { months, profitableAt, brokeAt, runway, alive };
}

export default function (root: HTMLElement) {
  let v: Inputs = { cash: 500000, revenue: 8000, revGrowth: 8, expenses: 40000, expGrowth: 2, currency: guessCurrency() };
  try { v = { ...v, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* ignore */ }

  const fmt = (n: number, compact = false) => new Intl.NumberFormat(CURRENCIES[v.currency]?.[1] ?? 'en-US', {
    style: 'currency', currency: v.currency, maximumFractionDigits: compact ? 1 : 0, ...(compact ? { notation: 'compact' } : {}),
  }).format(n);
  const monthName = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

  const num = (k: keyof Omit<Inputs, 'currency'>, label: string, suffix?: string) => {
    const el = h('input', { class: 'input num', type: 'number', step: 'any', value: String(v[k]) });
    el.addEventListener('input', () => { v[k] = el.value === '' ? 0 : +el.value; update(); });
    return h('label', { class: 'field' }, h('span', null, label),
      suffix ? h('div', { class: 'biz-suffix' }, el, h('span', null, suffix)) : el);
  };
  const currency = h('select', { class: 'select' }, ...Object.entries(CURRENCIES).map(([c, [l]]) => h('option', { value: c, selected: c === v.currency }, l)));
  currency.addEventListener('change', () => { v.currency = currency.value; update(); });

  const stats = h('div', { class: 'biz-stats' });
  const verdict = h('div', { class: 'biz-verdict' });
  const chart = h('div', { class: 'biz-chart' });
  const tableBody = h('tbody');

  root.append(
    h('div', { class: 'panel panel-pad' },
      h('div', { class: 'biz-inputs' },
        num('cash', 'Cash in bank'),
        num('revenue', 'Monthly revenue'),
        num('revGrowth', 'Revenue growth / month', '%'),
        num('expenses', 'Monthly expenses'),
        num('expGrowth', 'Expense growth / month', '%'),
        h('label', { class: 'field' }, h('span', null, 'Currency'), currency))),
    verdict,
    stats,
    h('div', { class: 'panel panel-pad' },
      h('div', { class: 'row between', style: 'margin-bottom:8px' }, h('b', { style: 'font-weight:500' }, 'Cash balance'), h('span', { class: 'muted' }, `Next ${CHART} months`)),
      chart),
    h('details', { class: 'panel biz-details' },
      h('summary', null, 'Monthly breakdown'),
      h('div', { class: 'biz-table-wrap' },
        h('table', { class: 'biz-table' },
          h('thead', null, h('tr', null, ...['Month', 'Revenue', 'Expenses', 'Net', 'Cash'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
          tableBody))));

  function stat(label: string, value: string, note = '') {
    return h('div', null, h('span', null, label), h('b', { class: 'num' }, value), note ? h('small', null, note) : null);
  }

  function update() {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ }
    const r = simulate(v);
    const burn = v.expenses - v.revenue;

    let runwayText: string, runwayNote = '';
    if (burn <= 0) runwayText = 'Profitable';
    else if (r.runway === null) { runwayText = '10+ years'; }
    else {
      runwayText = r.runway >= 24 ? `${(r.runway / 12).toFixed(1)} years` : `${r.runway.toFixed(1)} months`;
      runwayNote = r.alive ? 'Profitable before cash runs out' : '';
    }
    const zeroDate = r.brokeAt ? monthName(r.brokeAt.date) : '—';
    const profit = burn <= 0 ? 'Now' : r.profitableAt ? monthName(r.profitableAt.date) : 'Not in 10 years';

    stats.replaceChildren(
      stat(burn > 0 ? 'Net burn / month' : 'Net profit / month', fmt(Math.abs(burn))),
      stat('Runway', runwayText, runwayNote),
      stat('Cash runs out', zeroDate, r.brokeAt ? `Month ${r.brokeAt.i}` : 'Not within 10 years'),
      stat('Profitable', profit, r.profitableAt && burn > 0 ? `Month ${r.profitableAt.i}` : ''));

    const alive = burn <= 0 || r.alive;
    verdict.className = `biz-verdict ${alive ? 'alive' : 'dead'}`;
    verdict.replaceChildren(
      h('span', { class: 'biz-dot' }),
      h('div', null,
        h('b', null, alive ? 'Default alive' : 'Default dead'),
        h('span', null, burn <= 0
          ? 'Revenue already covers expenses. Every month adds to the bank.'
          : alive
            ? `At these growth rates you turn profitable in ${monthName(r.profitableAt!.date)}, with ${fmt(r.months[r.profitableAt!.i - 1].cash)} left in the bank.`
            : r.brokeAt
              ? `At these growth rates the money runs out in ${monthName(r.brokeAt.date)}, before revenue catches up. Raise, cut costs or grow faster.`
              : 'Cash lasts beyond 10 years at these rates.')));

    chart.replaceChildren(drawChart(r.months.slice(0, CHART), v.cash, fmt));
    tableBody.replaceChildren(...r.months.slice(0, CHART).map((m) => h('tr', { class: m.cash < 0 ? 'neg' : '' },
      h('td', null, monthName(m.date)),
      h('td', { class: 'num' }, fmt(m.revenue)),
      h('td', { class: 'num' }, fmt(m.expenses)),
      h('td', { class: 'num' }, `${m.net < 0 ? '−' : ''}${fmt(Math.abs(m.net))}`),
      h('td', { class: 'num' }, fmt(m.cash)))));
  }

  update();
}

/** Plain SVG line chart: ink line, lime area, dashed zero line, month ticks. */
function drawChart(months: Month[], startCash: number, fmt: (n: number, compact?: boolean) => string) {
  const W = 720, H = 240, L = 64, R = 12, T = 12, B = 28;
  const pts = [{ x: 0, cash: startCash, date: null as Date | null }, ...months.map((m) => ({ x: m.i, cash: m.cash, date: m.date }))];
  const max = Math.max(0, ...pts.map((p) => p.cash));
  const min = Math.min(0, ...pts.map((p) => p.cash));
  const span = max - min || 1;
  const X = (i: number) => L + (i / months.length) * (W - L - R);
  const Y = (c: number) => T + ((max - c) / span) * (H - T - B);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.cash).toFixed(1)}`).join('');
  const area = `${line}L${X(months.length).toFixed(1)},${Y(0).toFixed(1)}L${X(0).toFixed(1)},${Y(0).toFixed(1)}Z`;

  const ticks: string[] = [];
  for (let i = 0; i <= months.length; i += 6) {
    const d = i === 0 ? 'Now' : months[i - 1].date.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
    ticks.push(`<line x1="${X(i)}" x2="${X(i)}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--line-2)"/><text x="${X(i)}" y="${H - 8}" text-anchor="middle">${d}</text>`);
  }
  const yTicks = [max, (max + min) / 2, min].filter((v, i, a) => a.indexOf(v) === i)
    .map((v) => `<text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v, true)}</text><line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/>`);

  const wrap = h('div');
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cash balance over the next ${months.length} months" style="display:block;font:11px var(--font);fill:var(--ink-3)">
    ${yTicks.join('')}
    <path d="${area}" fill="var(--accent)" fill-opacity=".28"/>
    ${min < 0 ? `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--bad)" stroke-dasharray="4 4" stroke-width="1"/>` : ''}
    <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/>
    ${ticks.join('')}
  </svg>`;
  return wrap;
}
