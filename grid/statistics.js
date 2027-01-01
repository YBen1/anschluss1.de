// Same source, same cycle and same stage only. Missing power is never prorated by count.
export const STAGES = {
  reported: 'Projektmeldungen',
  applied: 'Anfragen',
  offered: 'Angebote',
  committed: 'Zusagen',
  operational: 'In Betrieb',
};
export const NETWORKS = { all: 'Gesamt', tso: 'Übertragungsnetz', vnb: 'Verteilnetz' };
export const SECTORS = {
  storage: 'Batteriespeicher',
  datacenter: 'Rechenzentren',
  industry: 'Industrie',
  otherLoad: 'Weitere Lasten',
  electrolyser: 'Elektrolyse',
  mixed: 'Mischprojekte',
  total: 'Gesamt',
};
export const percent = (n, d) =>
  !Number.isFinite(n) || !Number.isFinite(d) || d <= 0 || n < 0 || n > d
    ? null
    : Math.round((n / d) * 1000) / 10;
export function surveyRows(data, id) {
  const survey = data.surveys.find((x) => x.id === id);
  if (!survey || !data.sources[survey.source]) return null;
  const rows = data.statistics.filter((x) => x.survey === id);
  if (
    !rows.length ||
    rows.some(
      (x) => x.unit !== survey.unit || (x.power != null && (!Number.isFinite(x.power) || x.power < 0)),
    )
  )
    return null;
  return { survey, source: data.sources[survey.source], rows };
}
export function sectorReport(data, id) {
  const findings = surveyRows(data, id);
  if (!findings || findings.survey.split !== 'sector') return null;
  const { survey, rows } = findings;
  const subset = rows.filter((x) => x.stage === survey.stage && x.network === survey.network);
  const totals = subset.filter((x) => x.sector === 'total');
  const cats = subset.filter((x) => x.sector !== 'total');
  const total = totals[0];
  const isPoll = survey.basis === 'project-poll';
  if (isPoll) {
    // Published text gives rounded power for only one group. Bar heights do not establish figures.
    const expected = ['storage', 'datacenter', 'electrolyser', 'otherLoad'];
    if (
      survey.stage !== 'reported' ||
      survey.network !== 'all' ||
      survey.direction !== 'unspecified' ||
      survey.group !== 'draft' ||
      survey.unit !== 'GW' ||
      !survey.sources?.includes(survey.source) ||
      new Set(survey.sources).size < 2 ||
      survey.sources.some((k) => !data.sources[k]) ||
      rows.length !== subset.length ||
      !expected.every((name) => cats.some((c) => c.sector === name)) ||
      cats.length !== expected.length ||
      subset.some(
        (row) =>
          row.metric !== 'projectPower' ||
          row.count !== null ||
          row.energy !== null ||
          (row.power != null && (!row.approximate || row.powerDecimals !== 0)) ||
          (row.power == null && !row.note),
      )
    )
      return null;
  } else if (
    subset.some((row) => row.metric !== 'connection' || !Number.isInteger(row.count) || row.count < 0) ||
    !total?.count ||
    cats.reduce((s, x) => s + x.count, 0) !== total.count
  )
    return null;
  if (
    totals.length !== 1 ||
    !cats.length ||
    total.power == null ||
    total.power <= 0 ||
    new Set(cats.map((x) => x.sector)).size !== cats.length
  )
    return null;
  const known = cats.filter((x) => x.power != null);
  const unknown = cats.filter((x) => x.power == null);
  const rest = total.power - known.reduce((s, x) => s + x.power, 0);
  const eps = 0.5 * [total, ...known].reduce((s, x) => s + 10 ** -(x.powerDecimals ?? 0), 0) + 1e-8;
  if (rest < -eps || (!unknown.length && Math.abs(rest) > eps)) return null;
  const details = cats
    .map((row) => ({
      ...row,
      percent: percent(row.power, total.power),
      byCount: percent(row.count, total.count),
    }))
    .sort((a, b) => (b.power ?? -1) - (a.power ?? -1) || b.count - a.count);
  const decimalPlaces = Math.min(...[total, ...known].map((r) => r.powerDecimals ?? 0));
  const remainder =
    rest >= 0 && unknown.length > 0 && known.length
      ? { power: Number(rest.toFixed(decimalPlaces)), sectors: unknown.map((r) => r.sector), derived: true }
      : null;
  // A ranking cannot be inferred if the residual could contain a larger individual observation.
  const leader =
    known.length && details[0].power > Math.max(details[1]?.power ?? 0, rest) + eps ? details[0] : null;
  return { ...findings, total, details, remainder, leader };
}
export function networkReport(data, id) {
  const block = surveyRows(data, id);
  if (!block || block.survey.split !== 'network') return null;
  const { rows, survey } = block;
  const byNetwork = ['all', 'vnb', 'tso'].map((network) => {
    const local = rows.filter((r) => r.network === network);
    if (
      local.some((x) => x.metric !== 'connection') ||
      local.length !== new Set(local.map((r) => r.stage)).size ||
      new Set(local.map((x) => x.sector)).size !== 1
    )
      return null;
    const applied = local.find((x) => x.stage === 'applied');
    const committed = local.find((x) => x.stage === 'committed');
    if (!committed) return null;
    const comparable = survey.basis === 'same-cohort' && !!applied;
    return {
      network,
      applied,
      committed,
      byPower: comparable ? percent(committed.power, applied.power) : null,
      byCount: comparable ? percent(committed.count, applied.count) : null,
    };
  });
  if (byNetwork.includes(null)) return null;
  return { ...block, byNetwork };
}
