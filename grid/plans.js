import { csvFile } from './csv.js';
import { number } from './project.js';

export const PLAN_TECH = {
  onshore: 'Wind an Land',
  offshore: 'Wind auf See',
  battery: 'Batteriespeicher',
  solar: 'Photovoltaik',
  bio: 'Biomasse',
  gas: 'Erdgas',
  waste: 'Nicht biogener Abfall',
  hydro: 'Wasserkraft',
  pumped: 'Pumpspeicher',
  geothermal: 'Geothermie',
};
export const PLAN_VOLTAGE = {
  ehv: 'Höchstspannung',
  'ehv-hv': 'Umspannung Höchst-/Hochspannung',
  hv: 'Hochspannung',
  'hv-mv': 'Umspannung Hoch-/Mittelspannung',
  mv: 'Mittelspannung',
  'mv-lv': 'Umspannung Mittel-/Niederspannung',
  lv: 'Niederspannung',
  missing: 'Keine Netzebene',
  multiple: 'Mehrere Netzebenen',
};
export const PLAN_QUARTER = { 1: '1. Quartal', 2: '2. Quartal', 3: '3. Quartal', 4: '4. Quartal' };
export const PLAN_FIELDS = ['region', 'tech', 'actor', 'voltage', 'quarter'];
const special = { missing: 'Betreiber fehlt', multiple: 'Mehrere Betreiber' };
export const fraction = (a, b) => (b > 0 ? a / b : null);
export function planPower(watts) {
  if (!Number.isSafeInteger(watts) || watts <= 0) return 'Offen';
  if (watts >= 1e9) return number(watts / 1e9, 2) + ' GW';
  return number(watts / 1e6, 2) + ' MW';
}
export const planShare = (v) =>
  v == null ? '–' : v > 0 && v < 0.0005 ? '< 0,1 %' : number(v * 100, 1) + ' %';

const index = new WeakMap();
export function actorNames(grid) {
  if (index.has(grid)) return index.get(grid);
  const active = new Set(grid.plans.map((row) => row.actor));
  const list = Object.fromEntries(
    grid.actors
      .filter((a) => active.has(a.id))
      .map((a) => [a.id, a.name || a.id + ' · Name offen'])
      .sort((a, b) => a[1].localeCompare(b[1], 'de')),
  );
  const names = Object.freeze({ ...list, ...special });
  index.set(grid, names);
  return names;
}

function blank(code = '') {
  return { code, count: 0, netW: 0, largestW: 0 };
}
function add(sum, r) {
  sum.count += r.count;
  sum.netW += r.netW;
  sum.largestW = Math.max(sum.largestW, r.largestW);
}

// Each unit belongs to one aggregate. Mixed operator assignments are a separate bucket.
export function planReport(grid, year, filters = {}, split = 'tech') {
  if (!Number.isInteger(year) || year < 2027 || !PLAN_FIELDS.includes(split))
    throw Error('Planjahr und Gruppierung prüfen.');
  const proof = grid.sources['mastr-plans-' + year];
  if (!proof || proof.policy !== 'register') throw Error('Registerbeleg für das Jahr fehlt.');
  const rows = [],
    sums = new Map(),
    total = blank(),
    open = blank(),
    multi = blank(),
    level = blank();
  const active = PLAN_FIELDS.filter(
    (key) => filters[key] !== undefined && filters[key] !== null && filters[key] !== '',
  );
  for (const r of grid.plans) {
    if (r.year !== year || active.some((key) => String(filters[key]) !== String(r[key]))) continue;
    const code = String(r[split]);
    if (!sums.has(code)) sums.set(code, blank(code));
    add(sums.get(code), r);
    add(total, r);
    rows.push(r);
    if (r.actor === 'missing') add(open, r);
    else if (r.actor === 'multiple') add(multi, r);
    if (['missing', 'multiple'].includes(r.voltage)) add(level, r);
  }
  const groups = [...sums.values()]
    .map((g) => ({ ...g, share: fraction(g.netW, total.netW), influence: fraction(g.largestW, g.netW) }))
    .sort((a, b) =>
      split === 'quarter'
        ? Number(a.code) - Number(b.code)
        : b.netW - a.netW || a.code.localeCompare(b.code, 'de'),
    );
  return {
    year,
    proof,
    total,
    rows,
    open,
    multi,
    level,
    groups,
    split,
    active: active.length,
    influence: fraction(total.largestW, total.netW),
    withoutLargest: total.count > 1 ? total.netW - total.largestW : null,
  };
}

export function plansCSV(report, grid, regions) {
  if (!report.rows.length) throw Error('Auswahl ohne Meldungen');
  const actors = actorNames(grid);
  const columns = [
    'Planjahr',
    'Quartal',
    'Bundesland',
    'Gruppe',
    'Netzbetreiber',
    'Zuordnung',
    'Netzebene',
    'Einheiten',
    'Nettonennleistung zusammen in W',
    'Größte Einheit in W',
    'Abgrenzung',
    'Quelle',
    'Stand',
    'Quelle im Register',
    'Lizenz',
    'Bearbeitung',
  ];
  const rows = report.rows.map((r) => [
    r.year,
    r.quarter,
    regions[r.region],
    PLAN_TECH[r.tech],
    actors[r.actor],
    r.actor.startsWith('SNB') ? r.actor : special[r.actor],
    PLAN_VOLTAGE[r.voltage],
    r.count,
    r.netW,
    r.largestW,
    'In Planung, über 1 MW je Einheit. Keine Aussage zu freier Leistung oder Nutzung.',
    'Bundesnetzagentur · Marktstammdatenregister',
    report.proof.observed,
    report.proof.url,
    grid.sources['gov-lic'].url,
    'Anschluss1 · Deutschland, Auswahl, Umrechnung kW in W und Gruppierung',
  ]);
  return csvFile(columns, rows);
}
