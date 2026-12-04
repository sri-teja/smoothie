import { copy, field, h, seg } from '../lib';

const WORDS = [...new Set(`able acid aged also area army away baby back bake ball band bank barn base bath bead beam bean bear beat bell belt bend best bike bird bite blue boat body bold bolt bone book boot born boss both bowl brag brim bulb bull bump burn busy cafe cage cake calm came camp cane cape card care cart case cash cast cave cell chef chin chip city clam clay clip club coal coat code coin cold comb cone cook cool cord core corn cost cozy crab crew crop crow cube cult curl cute dare dark dart dash data dawn deal deck deep deer desk dial dice diet dirt dish dive dock doll dome door dose dove down drag draw drip drop drum duck dune dusk dust duty each earl earn ease east easy echo edge epic even exam exit face fact fade fair fall fame farm fast fawn fear feet fern film find fine fire firm fish fist five flag flat flaw flea flip flow foam fold folk font food fork form fort four fowl free frog fuel full fund fuse gain gala game gate gave gear gift glad glow glue goat gold golf gone good gown grab gray grid grin grip grow gulf gust hail hair half hall halo hand hang hard harp have hawk haze head heap heat heel helm help herb herd hero hike hill hint hive hold hole home hood hook hope horn host hour huge hull hunt idea idle inch iron item jade jail jazz jeep jest jolt joke jump june jury just keen keep kept kick kind king kite kiwi knee knit knot lace lady lake lamb lamp land lane last lava lawn lead leaf lean left lens life lift lily lime line link lion list live load loaf loan lock loft logo long loop lord loud love luck lung lure lush mail main make malt mane many maple mask mast math maze meal meat melt memo menu mesh mild milk mill mind mint mist moat mode mole monk mood moon moss moth move much mule muse must myth nail name navy near neat neck need nest news next nice nine node noon norm nose note nova oath oboe odor okay omen open oval oven over pace pack page pail pain pair palm park part past path peak pear peel pier pike pile pine pink pipe plan play plot plow plum poem poet pole pond pony pool pope pork port pose post pour pray prep prey prop pull pulp puma pump pure push quiz race rack raft rail rain rare rash rate rave read real reef rely rent rest rice rich ride ring riot rise risk road roam robe rock role roll roof room root rope rose ruby rule rush rust safe saga sage sail salt sand save scan seal seat seed seek self sell shed ship shoe shop shot show side sign silk sing sink site size skip slab slim slot slow snap snow soap sock soda sofa soft soil sole song soon sort soul soup spin spot star stay stem step stew stir stop suit sung surf swan swap swim tail take tale talk tall tame tank tape task team tear tech tell tend tent term test text tide tidy tile time tiny tire toad toast tone tool tour town tram trap tray tree trim trio trip true tube tuna tune turf turn twin type unit urge used vase vast veil vent verb very vest view vine visa void volt vote wade wage wait wake walk wall wand warm wash wave weed week well west whip wide wife wild will wind wine wing wire wise wish wolf wood wool word work worm wrap yard yarn year yell yoga zero zinc zone zoom acorn actor adapt adobe agent alarm album alert alien alley alpha amber angel angle ankle apple apron arena armor arrow aside atlas audio avoid award bacon badge bagel baker basil basin batch beach berry bingo birch bison blade blank blaze blend bliss block bloom board bonus boost brain brave bread brick bride brook broom brush cabin cable camel canal candy canoe cargo cedar chain chair chalk charm chart chess chest chief chili choir cider cigar civic claim clerk cliff climb clock cloud clown coach coast cobra cocoa comet coral couch crane crate cream creek crisp crown crumb crust curve daisy dance delta denim depot diary dingo disco ditch diver dizzy dough draft drama dream dress drift drill eagle earth easel elbow ember empty enjoy entry equal error event fable fairy feast fence ferry fiber field flame flask fleet flint float flock flora flour fluid flute focus forge forum fox frame fresh frost fruit fudge gecko genre ghost giant glade glass globe glove grain grape grass gravy great green grove guard guest guide habit happy harbor hatch haven hazel heart hedge heron honey horse hotel house humor igloo image inbox index input ivory jewel joker judge juice kayak kebab knife koala label ladle lager laser latch lemon level light lilac linen llama lobby local lodge logic lotus lucky lunar lunch lyric magic mango manor maple march marsh medal melon mercy merit metal meter mimic minor mocha model molar money moose motor mount mouse movie mural music nacho nerve night ninja noble north novel nudge nurse oasis ocean olive omega onion opera orbit order otter outer owner oxide paint panda panel paper party pasta patch pearl pecan pedal penny perch piano pilot pinch pixel pizza plaid plane plant plaza plumb poppy porch pouch power press pride prism prize proof proud pupil puppy quail quart queen quest quiet quilt radar radio rally ranch raven razor relax relay ridge rival river roast robin robot rocky rodeo rover royal rugby ruler salad salon salsa sauce scale scarf scene scout shade shark sheep shelf shell shine shore shrub sight skate skirt slate sleep slice slope smile smoke snack snail solar sonic sound south space spark spice spine spoon sport spray squad stack staff stage stair stamp stand steam steel stone storm story stove straw sugar sunny swamp sweet swift table tango taste teach thorn tiger toast token topaz torch tower toxic track trail train trend tribe truck trunk tulip tutor twist ultra uncle union upper urban usage valid valve vapor vault vegan velvet venue verse video vigor villa vinyl viola viper vivid vocal voice wagon waltz watch water whale wheat wheel whisk world woven wreck yacht yield young zebra`.split(/\s+/))];

const SETS = { upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lower: 'abcdefghijklmnopqrstuvwxyz', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~' };
const AMBIG = /[Il1O0o|`'"]/g;

/** Unbiased integer in [0, n) via rejection sampling. */
function rand(n: number) {
  const max = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= max);
  return buf[0] % n;
}
const pick = <T,>(a: ArrayLike<T>) => a[rand(a.length)];

function crackTime(bits: number) {
  const s = 2 ** bits / 2 / 1e10;
  const units: [number, string][] = [[3.15e7 * 1e9, 'billion years'], [3.15e7 * 1e6, 'million years'], [3.15e7, 'years'], [86400, 'days'], [3600, 'hours'], [60, 'minutes'], [1, 'seconds']];
  if (s < 1) return 'instantly';
  if (s > 3.15e7 * 1e12) return 'longer than the age of the universe';
  for (const [d, u] of units) if (s >= d) return `about ${Math.round(s / d).toLocaleString()} ${u}`;
  return 'instantly';
}

export default function (root: HTMLElement) {
  let mode: 'pw' | 'pp' = 'pw';
  const out = h('div', { class: 'big-out' });
  const meter = h('i');
  const strength = h('span', { class: 'muted' });

  const len = h('input', { type: 'range', min: 8, max: 128, value: 20 });
  const lenLabel = h('span', null);
  const boxes = Object.fromEntries(Object.keys(SETS).map((k) => [k, h('input', { type: 'checkbox', checked: true })])) as Record<keyof typeof SETS, HTMLInputElement>;
  const ambig = h('input', { type: 'checkbox' });
  const pwOpts = h('div', { class: 'tool-body' },
    h('label', { class: 'field' }, lenLabel, len),
    h('div', { class: 'row', style: 'gap:18px' },
      ...(['upper', 'lower', 'digits', 'symbols'] as const).map((k) => h('label', { class: 'check' }, boxes[k], { upper: 'A–Z', lower: 'a–z', digits: '0–9', symbols: '!@#$' }[k])),
      h('label', { class: 'check' }, ambig, 'Avoid look-alikes (I l 1 O 0)')));

  const wc = h('input', { type: 'range', min: 3, max: 12, value: 5 });
  const wcLabel = h('span', null);
  const sep = h('select', { class: 'select' }, ...[['-', 'Hyphen -'], [' ', 'Space'], ['.', 'Dot .'], ['_', 'Underscore _'], ['', 'None']].map(([v, l]) => h('option', { value: v }, l)));
  const capBox = h('input', { type: 'checkbox', checked: true });
  const numBox = h('input', { type: 'checkbox', checked: true });
  const ppOpts = h('div', { class: 'tool-body hidden' },
    h('label', { class: 'field' }, wcLabel, wc),
    h('div', { class: 'row', style: 'gap:18px' }, field('Separator', sep, 'width:180px'),
      h('label', { class: 'check', style: 'height:40px' }, capBox, 'Capitalize'),
      h('label', { class: 'check', style: 'height:40px' }, numBox, 'Add a number')));

  function gen() {
    let value = '', bits = 0;
    if (mode === 'pw') {
      lenLabel.textContent = `Length · ${len.value}`;
      const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => boxes[k].checked)
        .map((k) => (ambig.checked ? SETS[k].replace(AMBIG, '') : SETS[k]));
      if (!sets.length) { out.textContent = 'Pick at least one character set'; meter.style.width = '0'; strength.textContent = ''; return; }
      const all = sets.join('');
      const n = +len.value;
      const chars = sets.map((s) => pick(s));
      while (chars.length < n) chars.push(pick(all));
      for (let i = chars.length - 1; i > 0; i--) { const j = rand(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
      value = chars.join('');
      bits = n * Math.log2(all.length);
    } else {
      wcLabel.textContent = `Words · ${wc.value}`;
      const words = Array.from({ length: +wc.value }, () => { const w = pick(WORDS); return capBox.checked ? w[0].toUpperCase() + w.slice(1) : w; });
      bits = +wc.value * Math.log2(WORDS.length);
      if (numBox.checked) { const i = rand(words.length); words[i] += rand(10); bits += Math.log2(10 * words.length); }
      value = words.join(sep.value);
    }
    out.textContent = value;
    const [label, color] = bits < 50 ? ['Weak', '#b42318'] : bits < 70 ? ['Fair', '#c27c0e'] : bits < 100 ? ['Strong', '#1f7a3a'] : ['Very strong', '#141414'];
    meter.style.width = `${Math.min(100, (bits / 128) * 100)}%`;
    meter.style.background = color;
    strength.textContent = `${label} · ${Math.round(bits)} bits of entropy · cracked in ${crackTime(bits)} at 10 billion guesses/sec`;
  }

  [len, wc].forEach((el) => el.addEventListener('input', gen));
  [...Object.values(boxes), ambig, capBox, numBox, sep].forEach((el) => el.addEventListener('change', gen));

  root.append(
    h('div', { class: 'panel panel-pad tool-body' },
      seg([['pw', 'Password'], ['pp', 'Passphrase']], mode, (v) => { mode = v; pwOpts.classList.toggle('hidden', v !== 'pw'); ppOpts.classList.toggle('hidden', v !== 'pp'); gen(); }),
      out,
      h('div', { class: 'meter' }, meter), strength,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-dark', onclick: () => copy(out.textContent ?? '') }, 'Copy'),
        h('button', { class: 'btn btn-line', onclick: gen }, 'Regenerate'))),
    h('div', { class: 'panel panel-pad' }, pwOpts, ppOpts));
  gen();
}
