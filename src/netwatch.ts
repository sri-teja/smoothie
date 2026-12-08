/**
 * Live proof for the privacy claim: watches every network request this tab makes
 * (the browser's own Resource Timing list) and splits them into two groups:
 *   - own:   Smoothie's code, styles and fonts, loaded from the site you are on
 *   - other: anything sent to any other server. This should always stay at 0.
 * Files you open are read inside the tab (blob: and data: URLs), which never show up here.
 */
export type NetStats = { own: number; other: number; otherUrls: string[] };

const stats: NetStats = { own: 0, other: 0, otherUrls: [] };
const listeners = new Set<(s: NetStats) => void>();

function record(entries: PerformanceEntryList) {
  for (const e of entries) {
    let origin: string;
    try { origin = new URL(e.name).origin; } catch { continue; }
    if (origin === 'null' || e.name.startsWith('blob:') || e.name.startsWith('data:')) continue;
    if (origin === location.origin) stats.own++;
    else { stats.other++; stats.otherUrls.push(e.name); }
  }
  listeners.forEach((fn) => fn(stats));
}

if ('PerformanceObserver' in window) {
  try {
    new PerformanceObserver((list) => record(list.getEntries())).observe({ type: 'resource', buffered: true });
  } catch { /* very old browser: the counter just stays where it is */ }
  // The page document itself is a request to this site too.
  stats.own += performance.getEntriesByType('navigation').length;
}

/** Calls fn now and on every new request. Returns an unsubscribe function. */
export function watchNetwork(fn: (s: NetStats) => void) {
  listeners.add(fn);
  fn(stats);
  return () => listeners.delete(fn);
}
