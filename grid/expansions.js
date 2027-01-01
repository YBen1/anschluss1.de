import { planningDay } from './power.js';
import { periodBounds } from './period.js';
import { regionNames } from './regions.js';

export const phases = Object.freeze({
  permit: 'Genehmigungsverfahren',
  prep: 'Bauvorbereitung',
  build: 'Baubeginn',
  equipment: 'Elektrotechnik',
  stage: 'Teilabschnitt',
  service: 'Inbetriebnahme',
  finish: 'Bau- oder Projektabschluss',
});
export const workKinds = Object.freeze({
  new: 'Neubau',
  replace: 'Ersatzneubau',
  upgrade: 'Modernisierung und Ausbau',
  line: 'Leitungsprojekt',
});
export function workPeriod({ period, through }) {
  if (through) return period + '–' + through;
  const [year, part] = period.split('-');
  if (!part) return year;
  if (part.startsWith('Q')) return part + ' ' + year;
  return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(period + '-01T00:00:00Z'),
  );
}

export function networkYears(rows) {
  const values = new Set();
  for (const item of rows || [])
    for (const e of item.milestones) {
      const year = +e.period.slice(0, 4);
      for (let i = year; i <= +(e.through || year); i++) values.add(String(i));
    }
  return Array.from(values).sort();
}
function normalized(raw) {
  return String(raw ?? '')
    .toLocaleLowerCase('de-DE')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function milestoneOrder(a, b) {
  return a.start.localeCompare(b.start) || a.end.localeCompare(b.end);
}

// An operator and a state are filters for project publications only.
// They do not determine the operator of a site or change availability or ranking.
export function networkWorks(grid, day = planningDay(), query = {}) {
  const found = [];
  const operators = new Map((grid.operators || []).map((o) => [o.id, o]));
  const projects = new Map((grid.developments || []).map((x) => [x.id, x]));
  const tokens = normalized(query.text).split(' ').filter(Boolean);
  for (const item of grid.expansions ?? []) {
    const op = operators.get(item.operator);
    if (
      !op ||
      (query.operator && query.operator !== op.id) ||
      (query.region && query.region !== item.state)
    )
      continue;
    const project = projects.get(item.development);
    if (tokens.length) {
      const label = normalized(
        [
          item.site,
          op.name,
          regionNames[item.state],
          project?.site,
          item.kind && workKinds[item.kind],
          item.kv.join(' '),
          item.note,
        ].join(' '),
      );
      if (!tokens.every((t) => label.includes(t))) continue;
    }
    const proofs = item.sources.map((id) => grid.sources[id]);
    if (!proofs.length || proofs.some((p) => !p?.reviewOn || !p?.checked)) continue;
    const due = proofs.map((p) => p.reviewOn).sort()[0];
    const review = due <= day;
    // Both conditions must hold for the same statement, never for two different years.
    const all = item.milestones
      .map((m) => {
        const [start, end] = periodBounds(m.period, m.through);
        const match =
          (!query.phase || query.phase === m.phase) &&
          (!query.year || (start.slice(0, 4) <= query.year && end.slice(0, 4) >= query.year));
        return { ...m, start, end, match, elapsed: day > end, when: workPeriod(m) };
      })
      .sort(milestoneOrder);
    const matches = all.filter((m) => m.match);
    if (!matches.length) continue;
    const next = matches.find((m) => !m.elapsed) || matches.at(-1);
    found.push({
      item,
      op,
      project,
      all,
      matches,
      next,
      due,
      review,
      hasService: all.some((m) => m.phase === 'service'),
    });
  }
  return found.sort(
    (a, b) =>
      Number(a.next.elapsed) - Number(b.next.elapsed) ||
      milestoneOrder(a.next, b.next) ||
      a.item.site.localeCompare(b.item.site, 'de'),
  );
}

export function contextWorks(grid, r) {
  if (!r.operator || r.outOfArea || r.levelConflict) return [];
  // Without a location several states may be possible. Never pick one automatically.
  const region = r.state || (r.operator.states.length === 1 ? r.operator.states[0] : null);
  return region ? networkWorks(grid, r.day, { operator: r.operator.id, region }) : [];
}
