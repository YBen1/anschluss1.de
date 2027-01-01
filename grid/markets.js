// National support and adequacy tenders are independent of grid allocation.
import { formatDay, number } from './project.js';
import { validDay } from './power.js';

export const tracks = {
  all: 'Alle Verfahren',
  solar1: 'PV · erstes Segment',
  solar2: 'PV · zweites Segment',
  wind: 'Wind an Land',
  bio: 'Biomasse',
  resilience: 'Resilienzausschreibung',
  svkg: 'Kapazitätsmarkt',
};
export const bidStages = { notice: 'Bekanntmachung', calendar: 'Kalender', statute: 'Gesetzlicher Termin' };
const qualification = (r) =>
  r.prerequisite === 'permit'
    ? 'BImSchG-Genehmigung und MaStR-Meldung'
    : r.prerequisite === 'pq'
      ? 'Antrag auf Präqualifizierung'
      : '';
export function marketDates(r) {
  const dates = [];
  const neutral = (action, date, title, derived = false) =>
    dates.push({ code: r.id, action, date, title, derived });
  if (r.opens) neutral('pq-open', r.opens, 'Antragsbeginn · Präqualifizierung', true);
  if (r.closes)
    neutral(
      r.prerequisite === 'pq' ? 'pq-close' : 'permit',
      r.closes,
      qualification(r),
      r.prerequisite === 'pq',
    );
  neutral('bid', r.date, 'Gebotstermin');
  return dates;
}
const current = (data, r, day) => {
  const keys = new Set([r.source, ...r.sources]);
  for (const key of r.rules) {
    const rule = data.rules?.find((u) => u.id === key);
    if (!rule || rule.status !== 'effective' || rule.from > day || (rule.to && rule.to < day)) return false;
    rule.sources.forEach((id) => keys.add(id));
  }
  for (const id of keys) {
    const s = data.sources[id];
    if (
      !s ||
      s.policy === 'external' ||
      !validDay(s.checked) ||
      s.checked > day ||
      !validDay(s.reviewOn) ||
      s.reviewOn <= day
    )
      return false;
  }
  return true;
};
export function marketVolume(r) {
  if (r.amount != null) return number(r.amount) + ' ' + r.unit;
  if (r.stage === 'statute' && r.baseline != null) return number(r.baseline) + ' ' + r.unit + ' nominal';
  return 'Menge offen';
}
export function marketPlan(data, day, { track = 'all', year = 'all', hidePast = false } = {}) {
  const rows = (data.markets ?? [])
    .filter((r) => {
      if (year !== 'all' && r.date.slice(0, 4) !== String(year)) return false;
      if (hidePast && r.date < day) return false;
      if (track === 'all') return true;
      if (track === 'resilience') return r.category.endsWith('-r');
      if (track === 'svkg') return r.scheme === 'svkg';
      return Object.hasOwn(tracks, track) && (r.category === track || r.category === track + '-r');
    })
    .map((row) => {
      const dates = marketDates(row);
      const elapsed = row.closes && row.closes < day && row.date >= day;
      const verified = current(data, row, day);
      const status =
        row.date < day
          ? 'Termin verstrichen'
          : elapsed
            ? 'Vorfrist verstrichen'
            : !verified
              ? 'Stand prüfen'
              : bidStages[row.stage];
      return { row, dates, elapsed: Boolean(elapsed), verified, status, quantity: marketVolume(row) };
    })
    .sort((a, b) => a.row.date.localeCompare(b.row.date) || a.row.title.localeCompare(b.row.title, 'de'));
  const steps = rows
    .flatMap((v) => v.dates.map((step) => ({ ...step, row: v.row, verified: v.verified })))
    .filter((t) => t.date >= day)
    .sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
  return { rows, steps, next: steps.filter((step) => step.date === steps[0].date) };
}

export function projectTrack(req) {
  if (req.project === 'wind' && req.windSite === 'land' && req.direction !== 'draw') return 'wind';
  if (req.project === 'solar' && req.direction !== 'draw') return 'solar1';
  if (req.project === 'storage') return 'svkg';
  return null;
}
export function marketPrompt(data, req, day) {
  const track = projectTrack(req);
  if (!track || !data.markets) return null;
  const plan = marketPlan(data, day, { track, hidePast: true });
  const step = plan.steps[0];
  if (!step) return null;
  const { row } = step;
  const warning = !step.verified ? 'Datenstand prüfen. ' : '';
  const missed = row.closes && row.closes < day ? 'Vorfrist verstrichen. ' : '';
  const label = step.title + ' am ' + formatDay(step.date);
  const basis =
    row.scheme === 'eeg'
      ? 'Die Förderung steht unter Genehmigungsvorbehalt.'
      : 'Anschlussnachweis und Teilnahmevoraussetzungen gesondert prüfen.';
  return {
    track,
    key: row.source,
    label,
    caption: warning + missed + row.title + ' · ' + basis,
    needsReview: !step.verified || Boolean(missed),
  };
}
