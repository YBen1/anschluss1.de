import { escapeHTML as h } from './markup.js';
import { directionsOf, explicitOperator } from './project.js';
import { validDay } from './power.js';

// These are publication horizons, never a service date, waiting time or capacity assertion.
export function mapYearsFor(grid, result, check) {
  const { req, day, operator } = result;
  if (
    !operator ||
    !explicitOperator(req) ||
    result.outOfArea ||
    result.levelConflict ||
    req.level === 'auto'
  )
    return null;
  const requested = directionsOf(req);
  const rows = (grid.access ?? []).filter(
    (r) =>
      r.kind === 'outlook' &&
      r.grade === 'listed' &&
      r.operator === operator.id &&
      r.levels.includes(req.level) &&
      requested.some((x) => r.directions.includes(x)),
  );
  if (rows.length !== 1) return null;
  const item = rows[0],
    years = item.years;
  const sources = [...new Set(item.sources)];
  const proof = check(sources);
  const directions = requested.filter((x) => item.directions.includes(x));
  const scope =
    directions.length === 2 ? 'Bezug und Einspeisung' : directions[0] === 'draw' ? 'Bezug' : 'Einspeisung';
  const partial = directions.length !== requested.length;
  const target =
    validDay(req.targetDate) && req.targetDate >= day ? Number(req.targetDate.slice(0, 4)) : null;
  const current =
    proof.current &&
    validDay(item.observed) &&
    item.observed <= day &&
    validDay(item.nextReview) &&
    day < item.nextReview &&
    grid.sources[item.link]?.checked <= day &&
    grid.sources[item.link]?.reviewOn > day;
  const base = { sources, proof, scope, partial, target, pointCapacity: null, completionDate: null };
  const question =
    'Für welches Jahr ist der Anschluss am gewünschten Punkt für ' +
    scope +
    ' technisch und zeitlich realistisch?' +
    (partial ? ' Bitte beurteilen Sie auch die Gegenrichtung getrennt.' : '');
  if (!current)
    return {
      ...base,
      status: 'review',
      label: 'Ausblick erneut prüfen',
      period: null,
      detail: 'Stand des Verzeichnisses oder Kartenverweis neu prüfen. Ein belastbarer Zeitrahmen fehlt.',
      question,
    };
  const range = item.window === 'range';
  const period = years.join(range ? ' bis ' : ' oder ');
  const status =
    target === null
      ? 'overview'
      : target < years[0]
        ? 'before'
        : target > years.at(-1)
          ? 'after'
          : range
            ? 'range'
            : years.includes(target)
              ? 'listed'
              : 'gap';
  const labels = {
    overview: 'Zieljahre laut Verzeichnis',
    before: 'Wunschjahr ' + target + ' liegt davor',
    after: 'Wunschjahr ' + target + ' liegt danach',
    range: 'Wunschjahr ' + target + ' liegt in der Spanne',
    listed: target + ' ist als Zieljahr genannt',
    gap: 'Für ' + target + ' fehlt eine Angabe',
  };
  const detail =
    (range
      ? 'Die Spanne beschreibt mögliche Inbetriebnahmejahre.'
      : 'Aus den Zieljahren lässt sich kein durchgehender Zeitraum ableiten.') +
    ' ' +
    item.note +
    (partial ? ' Die Gegenrichtung ist gesondert zu prüfen.' : '');
  return { ...base, status, label: labels[status], period, detail, question };
}

export function mapYearsHTML(t, see) {
  if (!t) return '';
  return (
    '<h3>Ausblick zur Anschlusskarte</h3><p><strong>' +
    h(t.label) +
    '</strong>' +
    (t.period ? ' · ' + h(t.scope) + ' · ' + h(t.period) : '') +
    '</p><p>' +
    h(t.detail) +
    '</p>' +
    '<p class="hint">Standortleistung und Inbetriebnahme bleiben offen.</p>' +
    see(t.sources)
  );
}
