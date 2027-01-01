import { csvFile } from './csv.js';

export const EL_STAGES = {
  idea: 'Projektidee',
  study: 'Grundlagen und Machbarkeit',
  draft: 'Entwurf und Raumordnung',
  permit: 'Detailplanung und Genehmigung',
  build: 'Beschaffung und Bau',
  commission: 'Inbetriebnahme oder Abschluss',
  unknown: 'Status offen',
};
export const EL_ORDER = {
  joint: 'Gemeinsames Szenario',
  listed: 'Alle veröffentlichten Zeilen',
  region: 'Bundesland A–Z',
};
const keys = ['kw', 'rows', 'zeros', 'identifiers'];
function sum(groups) {
  if (!groups.length) return null;
  return Object.fromEntries(keys.map((k) => [k, groups.reduce((s, r) => s + r[k], 0)]));
}

// Only sum one scope and one status within the same cut. IDs may appear across stages.
export function electrolysisReport(grid, regions, options = {}) {
  const { stage = 'all', region = '', order = 'joint' } = options;
  const data = grid.electrolysis;
  const proof = grid.sources['bn-el27'];
  if (
    !data?.length ||
    !proof ||
    !grid.sources['bn-gas-27'] ||
    !grid.sources['bn-data-terms'] ||
    !grid.sources['gov-lic'] ||
    (stage !== 'all' && !Object.hasOwn(EL_STAGES, stage)) ||
    (region && !Object.hasOwn(regions, region)) ||
    !Object.hasOwn(EL_ORDER, order)
  )
    return null;
  const cells = new Map();
  for (const x of data) {
    const k = [x.region, x.stage, x.cohort].join('/');
    if (
      x.source !== 'bn-el27' ||
      x.edition !== 2027 ||
      cells.has(k) ||
      (x.region !== 'offshore' && !Object.hasOwn(regions, x.region)) ||
      (x.stage !== 'all' && !Object.hasOwn(EL_STAGES, x.stage)) ||
      !['joint', 'listed'].includes(x.cohort) ||
      keys.some((f) => !Number.isSafeInteger(x[f]) || x[f] < 0) ||
      x.zeros > x.rows ||
      x.identifiers > x.rows ||
      x.identifiers === 0 ||
      (x.kw === 0) !== (x.rows === x.zeros)
    )
      return null;
    cells.set(k, x);
  }
  const pair = (area, s) => ({
    stage: s,
    listed: cells.get(area + '/' + s + '/listed') || null,
    joint: cells.get(area + '/' + s + '/joint') || null,
  });
  const areas = Object.keys(regions);
  const scopes = [...areas, 'offshore'];
  const byArea = new Map();
  for (const key of scopes) {
    const overview = pair(key, 'all');
    const parts = Object.keys(EL_STAGES).map((code) => pair(key, code));
    for (const block of [overview, ...parts]) {
      if (block.joint && (!block.listed || keys.some((k) => block.joint[k] > block.listed[k]))) return null;
    }
    for (const cut of ['listed', 'joint']) {
      const rows = parts.map((p) => p[cut]).filter(Boolean);
      const values = sum(rows),
        total = overview[cut];
      if (Boolean(total) !== Boolean(values)) return null;
      if (
        total &&
        (['rows', 'zeros', 'kw'].some((k) => total[k] !== values[k]) ||
          total.identifiers > values.identifiers ||
          rows.some((r) => r.identifiers > total.identifiers))
      )
        return null;
    }
    byArea.set(key, {
      code: key,
      name: regions[key] || 'Nordsee',
      ...pair(key, stage),
      parts: parts.filter((r) => r.listed),
      published: !!overview.listed,
    });
  }
  if (scopes.reduce((n, k) => n + (pair(k, 'all').listed?.rows ?? 0), 0) !== proof.rowCount) return null;
  const label = (a, b) => a.name.localeCompare(b.name, 'de');
  const rows = areas
    .filter((k) => !region || k === region)
    .map((k) => byArea.get(k))
    .sort((a, b) => (order === 'region' ? 0 : (b[order]?.kw ?? -1) - (a[order]?.kw ?? -1)) || label(a, b));
  const counts = (cut) => sum(rows.map((r) => r[cut]).filter(Boolean));
  return {
    proof,
    stage,
    region,
    order,
    rows,
    listed: counts('listed'),
    joint: counts('joint'),
    offshore: pair('offshore', 'all'),
    covered: rows.filter((r) => r.listed).length,
  };
}

export function electrolysisCSV(report, grid) {
  if (!report?.listed) throw Error('Auswahl ohne öffentliche Zeilen');
  const source = grid.sources['bn-el27'];
  const columns = [
    'Planungszyklus',
    'Gebiet',
    'Status',
    'Veröffentlichte Zeilen',
    'Kennungen',
    'Elektrische Leistung in kW',
    'Nullwerte',
    'Davon gemeinsame Zeilen',
    'Davon Kennungen',
    'Davon elektrische Leistung in kW',
    'Davon Nullwerte',
    'Anbieter',
    'Quelldatei',
    'Lizenz',
    'Lizenztext',
    'Sichtung',
    'Methodik',
    'Verarbeitung',
    'Einordnung',
  ];
  const fields = (r) => [r?.rows, r?.identifiers, r?.kw, r?.zeros];
  const rows = report.rows
    .filter((r) => r.listed)
    .map((r) => [
      2027,
      r.name,
      EL_STAGES[r.stage] || 'Alle Stufen',
      ...fields(r.listed),
      ...fields(r.joint),
      'Bundesnetzagentur · gemeinsame Elektrolyseurliste',
      source.url,
      'dl-de/by-2-0',
      grid.sources['gov-lic'].url,
      source.observed,
      grid.sources['bn-gas-27'].url,
      'Anschluss1 · Nordsee ausgeklammert, öffentliche Zeilen nach Land und Status gruppiert und von MW in kW umgerechnet.',
      'Planungsentwurf. Gemeinsames Szenario ist eine Teilmenge. Kennungen nicht über Stufen addieren. Leer bedeutet keine passende Zeile. Keine Anschlusszusage.',
    ]);
  return csvFile(columns, rows);
}
