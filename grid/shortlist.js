import { directionsOf } from './project.js';
import { missingDrawUnit, pairedUnit } from './power.js';
import { escapeHTML as h } from './markup.js';
import { eventTime } from './evidence.js';

// Count operators, never matching rows or megawatts. A dated window for one
// direction is useful only if all required directions have a supported route.
const dateOrder = (a, b) =>
  (a.event.date + (a.event.time ?? '24:00')).localeCompare(b.event.date + (b.event.time ?? '24:00')) ||
  a.op.name.localeCompare(b.op.name, 'de');
const handles = (p, d) => ['either', d].includes(p.profile.eligibility.direction);

export function actionPath(row) {
  const { op, group, result: r } = row;
  if (
    group !== 'checkFirst' ||
    !r?.req ||
    !op ||
    r.outOfArea ||
    r.levelConflict ||
    r.held ||
    r.transfer?.canAddress === false ||
    r.locality?.canAddress === false ||
    r.zeroRound?.length ||
    r.holds?.length ||
    r.pending?.length ||
    r.req.level === 'auto'
  )
    return null;
  const dirs = directionsOf(r.req);
  if (r.req.direction === 'both' && !(r.req.feedPower > 0)) return null;
  const matched = (r.applicable ?? []).filter(
    (p) =>
      p.fit === 'possible' &&
      p.proof?.current &&
      !p.intakeDependent &&
      !p.blocked &&
      (p.phase === 'guide' || (p.phase === 'open' && p.withinWindow)) &&
      dirs.some((d) => handles(p, d)),
  );
  if (!dirs.every((d) => matched.some((p) => handles(p, d)))) return null;
  const events = matched
    .filter((p) => p.phase === 'open')
    .flatMap((p) =>
      p.submission
        .filter((e) => e.kind === 'deadline' && (e.state === 'future' || (e.state === 'today' && e.time)))
        .map((event) => ({ op, event, id: p.profile.id, direction: p.profile.eligibility.direction })),
    )
    .sort(dateOrder);
  if (events.length) return { kind: 'window', ...events[0] };
  if (dirs.every((d) => matched.some((p) => p.phase === 'guide' && handles(p, d))))
    return { kind: 'guide', op };
  return null;
}

function needsSecondValue(row) {
  const { result: r } = row,
    req = r?.req;
  if (
    !req ||
    req.direction === 'feed' ||
    req.pairedPower != null ||
    r.outOfArea ||
    r.levelConflict ||
    r.held ||
    r.zeroRound?.length ||
    r.transfer?.canAddress === false
  )
    return false;
  // A checklist can require total active power before any application is suggested.
  if (r.checklist?.state === 'power' && missingDrawUnit(r)) return true;
  const other = (u) => u && u.endsWith('VA') !== req.unit.endsWith('VA');
  return (r.applicable ?? []).some(
    (p) =>
      p.fit !== 'outside' &&
      p.proof?.current &&
      !p.blocked &&
      !['follow', 'closed', 'maintenance', 'hold'].includes(p.phase) &&
      handles(p, 'draw') &&
      ((req.change === 'new' && other(p.filing?.totalUnit)) ||
        [p.threshold, ...(p.secondary ?? [])].some(
          (t) => t?.pass === null && ['additional', 'total'].includes(t.basis) && other(t.unit),
        )),
  );
}

export function comparisonSummary(rows) {
  const paths = rows.map(actionPath).filter(Boolean);
  const windows = paths.filter((x) => x.kind === 'window').sort(dateOrder);
  return {
    windows,
    guides: paths.length - windows.length,
    routes: paths.filter((x) => x.kind === 'guide'),
    unconfirmed: rows.length - paths.length,
    needsPair: rows.filter(needsSecondValue).length,
  };
}

export function nextStepsHTML(rows, filter = 'all') {
  if (!rows.length) return '';
  const { windows, guides, routes, needsPair } = comparisonSummary(rows);
  const req = rows[0].result.req;
  const plural = (n, one, many) => String(n) + ' ' + (n === 1 ? one : many);
  const help =
    req.level === 'auto'
      ? ['level', 'Anschlussebene eingrenzen']
      : req.direction === 'both' && !(req.feedPower > 0)
        ? ['feed-power', 'Einspeiseleistung ergänzen']
        : needsPair
          ? ['paired', pairedUnit(req.unit) + ' ergänzen']
          : null;
  const message =
    help?.[0] === 'level'
      ? 'Die Wege hängen von der Anschlussebene ab.'
      : help?.[0] === 'feed-power'
        ? 'Für die gemeinsame Prüfung fehlen die Angaben zur Einspeisung.'
        : needsPair
          ? 'Bei ' +
            plural(needsPair, 'Betreiber fehlt', 'Betreibern fehlt') +
            ' eine zweite Bezugsangabe für die Schwelle oder das Formular.'
          : null;
  if (help?.[0] === 'level' || help?.[0] === 'feed-power')
    return (
      '<aside class="comparison-answer"><p>' +
      h(message) +
      ' <button type="button" class="text-button" data-need="' +
      help[0] +
      '">' +
      h(help[1]) +
      ' →</button></p></aside>'
    );
  const head = windows.length
    ? windows.length + ' Betreiber mit laufender Antragsfrist'
    : 'Keine passende laufende Antragsfrist belegt';
  const later = guides ? ' · ' + guides + ' mit Anmeldeweg ohne hinterlegte Frist' : '';
  const details = windows
    .slice(0, 3)
    .map((w) => {
      const dir =
        req.direction === 'both' && w.direction !== 'either'
          ? w.direction === 'feed'
            ? 'Einspeisung · '
            : 'Bezug · '
          : '';
      return (
        '<li><button type="button" class="text-button" data-open-result="' +
        h(w.op.id) +
        '">' +
        h(w.op.name) +
        ' →</button> <span>' +
        dir +
        'bis ' +
        h(eventTime(w.event)) +
        '</span></li>'
      );
    })
    .join('');
  const alternate =
    filter !== 'all' && (windows.length > 3 || guides > 3)
      ? ''
      : windows.length > 3
        ? '<button type="button" class="text-button" data-route-filter="window">Alle laufenden Fristen ansehen →</button>'
        : windows.length || !guides
          ? ''
          : guides > 3
            ? '<button type="button" class="text-button" data-route-filter="guide">Anmeldewege filtern →</button>'
            : '<ul aria-label="Betreiber mit Anmeldeweg">' +
              routes
                .map(
                  ({ op }) =>
                    '<li><button type="button" class="text-button" data-open-result="' +
                    h(op.id) +
                    '">' +
                    h(op.name) +
                    ' →</button></li>',
                )
                .join('') +
              '</ul>';
  const reminder = message
    ? '<p>' +
      h(message) +
      ' <button type="button" class="text-button" data-need="' +
      help[0] +
      '">' +
      h(help[1]) +
      ' →</button></p>'
    : '';
  return (
    '<aside class="comparison-answer"><p><strong>' +
    h(head) +
    '</strong>' +
    h(later) +
    '</p>' +
    (details ? '<ul aria-label="Nächste Antragsfristen">' + details + '</ul>' : '') +
    alternate +
    reminder +
    (windows.length || guides
      ? '<small>Nur Antragswege im gewählten Ausschnitt. Die verfügbare Leistung am Netzpunkt bleibt offen.</small>'
      : '') +
    '</aside>'
  );
}
