import { copy, h } from '../lib';

/** A unit is either a linear factor to the category's base unit, or a pair of formulas (temperature). */
type Unit = { id: string; label: string; f?: number; to?: (v: number) => number; from?: (v: number) => number };
type Cat = { id: string; label: string; units: Unit[]; def: [string, string] };

const u = (id: string, label: string, f: number): Unit => ({ id, label, f });

const CATS: Cat[] = [
  { id: 'length', label: 'Length', def: ['m', 'ft'], units: [
    u('mm', 'Millimetre (mm)', 0.001), u('cm', 'Centimetre (cm)', 0.01), u('m', 'Metre (m)', 1), u('km', 'Kilometre (km)', 1000),
    u('in', 'Inch (in)', 0.0254), u('ft', 'Foot (ft)', 0.3048), u('yd', 'Yard (yd)', 0.9144), u('mi', 'Mile (mi)', 1609.344),
    u('nmi', 'Nautical mile', 1852), u('um', 'Micrometre (µm)', 1e-6) ] },
  { id: 'weight', label: 'Weight', def: ['kg', 'lb'], units: [
    u('mg', 'Milligram (mg)', 1e-6), u('g', 'Gram (g)', 0.001), u('kg', 'Kilogram (kg)', 1), u('t', 'Tonne (t)', 1000),
    u('oz', 'Ounce (oz)', 0.028349523125), u('lb', 'Pound (lb)', 0.45359237), u('st', 'Stone (st)', 6.35029318),
    u('ton_us', 'US ton', 907.18474), u('ton_uk', 'UK ton', 1016.0469088), u('ct', 'Carat (ct)', 0.0002) ] },
  { id: 'temp', label: 'Temperature', def: ['c', 'f'], units: [
    { id: 'c', label: 'Celsius (°C)', to: (v) => v, from: (v) => v },
    { id: 'f', label: 'Fahrenheit (°F)', to: (v) => ((v - 32) * 5) / 9, from: (v) => (v * 9) / 5 + 32 },
    { id: 'k', label: 'Kelvin (K)', to: (v) => v - 273.15, from: (v) => v + 273.15 },
    { id: 'r', label: 'Rankine (°R)', to: (v) => ((v - 491.67) * 5) / 9, from: (v) => ((v + 273.15) * 9) / 5 } ] },
  { id: 'area', label: 'Area', def: ['m2', 'ft2'], units: [
    u('cm2', 'Square centimetre (cm²)', 1e-4), u('m2', 'Square metre (m²)', 1), u('km2', 'Square kilometre (km²)', 1e6),
    u('ha', 'Hectare (ha)', 1e4), u('in2', 'Square inch (in²)', 0.00064516), u('ft2', 'Square foot (ft²)', 0.09290304),
    u('yd2', 'Square yard (yd²)', 0.83612736), u('ac', 'Acre (ac)', 4046.8564224), u('mi2', 'Square mile (mi²)', 2589988.110336) ] },
  { id: 'volume', label: 'Volume', def: ['l', 'gal'], units: [
    u('ml', 'Millilitre (ml)', 0.001), u('l', 'Litre (l)', 1), u('m3', 'Cubic metre (m³)', 1000),
    u('tsp', 'US teaspoon', 0.00492892159375), u('tbsp', 'US tablespoon', 0.0147867647825), u('floz', 'US fluid ounce', 0.0295735295625),
    u('cup', 'US cup', 0.2365882365), u('pt', 'US pint', 0.473176473), u('qt', 'US quart', 0.946352946), u('gal', 'US gallon', 3.785411784),
    u('gal_uk', 'UK gallon', 4.54609), u('ft3', 'Cubic foot (ft³)', 28.316846592) ] },
  { id: 'speed', label: 'Speed', def: ['kmh', 'mph'], units: [
    u('ms', 'Metres per second (m/s)', 1), u('kmh', 'Kilometres per hour (km/h)', 1 / 3.6), u('mph', 'Miles per hour (mph)', 0.44704),
    u('fts', 'Feet per second (ft/s)', 0.3048), u('kn', 'Knot (kn)', 1852 / 3600), u('mach', 'Mach (sea level)', 340.29) ] },
  { id: 'data', label: 'Data', def: ['MB', 'MiB'], units: [
    u('b', 'Bit (b)', 0.125), u('B', 'Byte (B)', 1),
    u('kB', 'Kilobyte (kB, 1000)', 1e3), u('MB', 'Megabyte (MB, 1000²)', 1e6), u('GB', 'Gigabyte (GB, 1000³)', 1e9), u('TB', 'Terabyte (TB, 1000⁴)', 1e12),
    u('KiB', 'Kibibyte (KiB, 1024)', 1024), u('MiB', 'Mebibyte (MiB, 1024²)', 1024 ** 2), u('GiB', 'Gibibyte (GiB, 1024³)', 1024 ** 3), u('TiB', 'Tebibyte (TiB, 1024⁴)', 1024 ** 4),
    u('Mb', 'Megabit (Mb)', 1e6 / 8), u('Gb', 'Gigabit (Gb)', 1e9 / 8) ] },
  { id: 'time', label: 'Time', def: ['h', 'min'], units: [
    u('ms', 'Millisecond (ms)', 0.001), u('s', 'Second (s)', 1), u('min', 'Minute (min)', 60), u('h', 'Hour (h)', 3600),
    u('d', 'Day', 86400), u('wk', 'Week', 604800), u('mo', 'Month (avg)', 2629746), u('yr', 'Year (365.2425 d)', 31556952) ] },
  { id: 'pressure', label: 'Pressure', def: ['bar', 'psi'], units: [
    u('pa', 'Pascal (Pa)', 1), u('kpa', 'Kilopascal (kPa)', 1000), u('bar', 'Bar', 1e5), u('atm', 'Atmosphere (atm)', 101325),
    u('psi', 'Pound per sq inch (psi)', 6894.757293168), u('mmhg', 'Millimetre of mercury (mmHg)', 133.322387415), u('inhg', 'Inch of mercury (inHg)', 3386.389) ] },
  { id: 'energy', label: 'Energy', def: ['kj', 'kcal'], units: [
    u('j', 'Joule (J)', 1), u('kj', 'Kilojoule (kJ)', 1000), u('cal', 'Calorie (cal)', 4.184), u('kcal', 'Kilocalorie (kcal)', 4184),
    u('wh', 'Watt-hour (Wh)', 3600), u('kwh', 'Kilowatt-hour (kWh)', 3.6e6), u('btu', 'BTU', 1055.05585262), u('ev', 'Electronvolt (eV)', 1.602176634e-19) ] },
];

const PAIRS: [string, string, string][] = [['weight', 'kg', 'lb'], ['temp', 'c', 'f'], ['length', 'km', 'mi'], ['length', 'cm', 'in'], ['volume', 'l', 'gal'], ['data', 'GB', 'GiB']];

const toBase = (x: Unit, v: number) => (x.to ? x.to(v) : v * x.f!);
const fromBase = (x: Unit, v: number) => (x.from ? x.from(v) : v / x.f!);

function fmt(n: number): string {
  if (!isFinite(n)) return '—';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-6) return n.toExponential(5).replace(/\.?0+e/, 'e');
  return Number(n.toPrecision(6)).toLocaleString(undefined, { maximumFractionDigits: 10 });
}

const KEY = 'smoothie.units';
const load = (): { cat?: string; from?: string; value?: string } => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
};
const save = (s: object) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } };

export default function (root: HTMLElement) {
  const saved = load();
  let cat = CATS.find((c) => c.id === saved.cat) ?? CATS[0];
  let from = cat.units.find((x) => x.id === saved.from) ?? cat.units.find((x) => x.id === cat.def[0])!;
  let highlight = cat.def[1];

  const chips = h('div', { class: 'filters' });
  const valueIn = h('input', { class: 'input', type: 'number', step: 'any', value: saved.value ?? '1', style: 'font-size:18px;height:48px' });
  const fromSel = h('select', { class: 'select', style: 'height:48px' });
  const list = h('div', { class: 'uc-list' });
  const pairs = h('div', { class: 'row', style: 'gap:6px' });

  function setCat(c: Cat, fromId?: string) {
    cat = c;
    from = c.units.find((x) => x.id === (fromId ?? c.def[0])) ?? c.units[0];
    highlight = c.def[1];
    render();
  }

  function render() {
    chips.replaceChildren(...CATS.map((c) =>
      h('button', { class: `chip ${c === cat ? 'on' : ''}`, onclick: () => setCat(c) }, c.label)));
    fromSel.replaceChildren(...cat.units.map((x) => h('option', { value: x.id, selected: x === from }, x.label)));
    const v = parseFloat(valueIn.value);
    const base = isNaN(v) ? NaN : toBase(from, v);
    list.replaceChildren(...cat.units.map((x) => {
      const out = fmt(fromBase(x, base));
      const raw = String(Number(fromBase(x, base).toPrecision(12)));
      return h('div', {
        class: `uc-row ${x === from ? 'from' : ''} ${x.id === highlight && x !== from ? 'hl' : ''}`,
        role: 'button', tabindex: 0, title: 'Convert from this unit',
        onclick: () => { if (x !== from && isFinite(base)) { valueIn.value = raw; from = x; render(); } },
      },
        h('span', { class: 'uc-label' }, x.label),
        h('span', { class: 'uc-val mono' }, out),
        h('button', { class: 'icon-btn', title: 'Copy', onclick: (e: Event) => { e.stopPropagation(); copy(raw); } }, copyIcon()));
    }));
    save({ cat: cat.id, from: from.id, value: valueIn.value });
  }

  pairs.append(h('span', { class: 'muted', style: 'margin-right:4px' }, 'Quick:'), ...PAIRS.map(([c, a, b]) => {
    const C = CATS.find((x) => x.id === c)!;
    const A = C.units.find((x) => x.id === a)!, B = C.units.find((x) => x.id === b)!;
    const short = (x: Unit) => x.label.match(/\(([^,)]+)/)?.[1] ?? x.id;
    return h('button', {
      class: 'btn btn-line btn-sm',
      onclick: () => {
        if (cat === C && from === A) { setCat(C, b); highlight = a; render(); }
        else { setCat(C, a); highlight = b; render(); }
      },
    }, `${short(A)} ↔ ${short(B)}`);
  }));

  valueIn.addEventListener('input', render);
  fromSel.addEventListener('change', () => { from = cat.units.find((x) => x.id === fromSel.value)!; render(); });

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      chips,
      h('div', { class: 'uc-input' }, valueIn, fromSel),
      pairs),
    list);
  render();
  valueIn.focus();
}

function copyIcon() {
  const s = document.createElement('span');
  s.style.display = 'inline-flex';
  s.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  return s;
}
