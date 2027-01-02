import { convert, powerAt, LEVELS, validDay } from './power.js';
import { number, directionsOf, explicitOperator } from './project.js';
const label = {
  quick: 'Schnellprüfung',
  day: 'Tagesauskunft',
  distance: 'Entfernung zum Netz',
  map: 'Übersichtskarte',
};
const workflow = {
  simple: 'Einfache Abfrage ohne Anmeldung',
  account: 'Anmeldung erforderlich',
  public: 'Öffentliche Übersicht',
  unknown: 'Zugang beim Betreiber prüfen',
};
const fmt = (limit) => number(limit[0]) + ' ' + limit[1];
const kw = (limit) => (limit ? convert(limit[0], limit[1], 'kW') : null);
const textRange = (route) =>
  route.edges === 'unknown'
    ? 'Leistungsgrenzen offen'
    : route.edges === 'high-exclusive'
      ? 'unter ' + fmt(route.high)
      : route.low
        ? fmt(route.low) + ' bis ' + fmt(route.high)
        : route.high
          ? 'bis ' + fmt(route.high)
          : '';

export function precheckRange(route) {
  return [textRange(route), route.levels.map((k) => LEVELS[k]).join(' und ')].filter(Boolean).join(' · ');
}

// Input limits describe the service. They never imply a point allocation.
function routeFor(route, req, proof) {
  const direction = route.direction === 'draw' ? 'Bezug' : 'Einspeisung';
  const increase = req.change === 'increase';
  const uncertainBasis = increase && route.increase === 'clarify';
  const hasRange = route.kind === 'day' || route.kind === 'quick';
  // An operator may ask for the generating plant rating instead of
  // the export limit at the grid connection. Never substitute one for the other.
  const plant = route.basis === 'plant';
  const power =
    hasRange && !uncertainBasis
      ? plant
        ? convert(req.ratedPower, req.ratedUnit, 'kW')
        : powerAt(req, 'kW', route.increase === 'total' ? 'total' : 'additional', route.direction)
      : null;
  const low = kw(route.low),
    high = kw(route.high),
    review = kw(route.reviewBelow);
  const doubts = [];
  let fit = 'reference',
    status = label[route.kind];
  if (req.level === 'auto') doubts.push('Die Spannungsebene fehlt.');
  if (['mixed', 'storage'].includes(req.project))
    doubts.push('Die Behandlung des Speichers und beider Richtungen separat bestätigen lassen.');
  if (plant && req.combined !== 'no')
    doubts.push('Gemeinsamen Netzpunkt mit einem Speicher vor der Auskunft klären.');
  const quick = route.kind === 'quick';
  const rated = quick ? convert(req.ratedPower, req.ratedUnit, 'kW') : null;
  if (quick && rated === null)
    doubts.push('Anlagenleistung unter der Grenze der Schnellprüfung bestätigen.');
  if (route.edges === 'unknown') {
    fit = 'scope';
    status = 'Abfragebereich offen';
    doubts.push(
      'Die Angabe von 135 kW betrifft die Anmeldung. Ob die Tagesauskunft die Projektgröße unterstützt, beim Betreiber prüfen.',
    );
  } else if (hasRange) {
    if (quick && rated !== null && rated >= high) {
      fit = 'outside';
      status = 'Anlage außerhalb des Abfragebereichs';
    } else if (power === null) {
      fit = 'input';
      status = uncertainBasis
        ? 'Bezugsgröße offen'
        : plant
          ? 'Anlagenleistung offen'
          : 'Wirkleistung offen';
      doubts.push(
        uncertainBasis
          ? 'Bei Erhöhung ist offen, ob Zuwachs oder Gesamtleistung einzutragen ist.'
          : plant
            ? 'Die Leistung der Erzeugungsanlage in kW oder MW ergänzen. Die Netzeinspeisung ist dafür kein Ersatz.'
            : 'Für diese Grenze wird die Wirkleistung in kW oder MW benötigt.',
      );
    } else if (
      (low !== null && power < low) ||
      power > high ||
      (route.edges === 'high-exclusive' && power === high)
    ) {
      fit = 'outside';
      status = 'Außerhalb des Abfragebereichs';
    } else if (
      (low !== null && power === low && ['low-review', 'both-review'].includes(route.edges)) ||
      (power === high && ['high-review', 'both-review'].includes(route.edges)) ||
      (review !== null && power < review)
    ) {
      fit = 'boundary';
      status = 'Grenze klären';
    } else if (doubts.length) {
      fit = 'scope';
      status = 'Leistung im Auskunftsbereich · Anwendung klären';
    } else {
      fit = 'range';
      status = 'Im Auskunftsbereich';
    }
  }
  if (route.kind === 'map' && route.access === 'unknown') status = 'Kartenzugang offen';
  const interrupted = route.serviceStatus === 'interrupted';
  if (interrupted && fit === 'range') {
    fit = 'interrupted';
    status = 'Dienst zuletzt unterbrochen';
  }
  if (!proof.current) status = 'Quelle erneut prüfen';
  const reason =
    power === null
      ? null
      : (plant ? 'Anlagenleistung ' : '') +
        (increase ? (route.increase === 'total' ? 'Gesamtbedarf ' : 'Zuwachs ') : '') +
        number(power) +
        ' kW';
  return {
    route,
    direction,
    reason,
    kind: label[route.kind],
    interrupted,
    access: fit === 'outside' || interrupted || !proof.current ? '' : workflow[route.access],
    range: precheckRange(route),
    fit,
    status,
    proof,
    detail: doubts.join(' '),
    next: !proof.current
      ? 'Quelle und Leistungsgrenzen vor Verwendung erneut prüfen.'
      : interrupted
        ? route.fallback
        : ['boundary', 'outside'].includes(fit)
          ? (fit === 'outside' ? (low !== null && power < low ? route.below : route.above) : null) ||
            route.fallback
          : route.effect,
    pointCapacity: null,
  };
}
// The link itself never proves the advertised service limits. Its last
// observed status can expire sooner than the operator's procedure page.
function routeProof(route, grid, proofFor, day) {
  const proof = proofFor(route.sources);
  if (!route.serviceStatus) return proof;
  const s = grid.sources?.[route.link];
  if (
    !validDay(day) ||
    !s ||
    s.policy !== 'external' ||
    !validDay(s.checked) ||
    s.checked > day ||
    !validDay(s.reviewOn)
  )
    return { ...proof, current: false, absent: [...proof.absent, route.link] };
  if (s.reviewOn <= day) return { ...proof, current: false, due: [...proof.due, route.link] };
  return proof;
}
export function lookupRoutes(grid, req, proofFor, procedures = [], day = null) {
  if (!explicitOperator(req)) return [];
  const dirs = directionsOf(req);
  return (grid.prechecks ?? [])
    .filter(
      (r) =>
        r.operator === req.operator &&
        // A map for a defined procedure does not cover every project in the region.
        (!r.procedure ||
          (req.level !== 'auto' &&
            procedures.some((p) => p.profile.id === r.procedure && p.fit === 'possible'))) &&
        (!r.newGenerationOnly ||
          (req.change === 'new' &&
            ['solar', 'wind', 'generation'].includes(req.project) &&
            req.combined !== 'yes')) &&
        ((r.kind !== 'quick' && r.edges !== 'unknown') ||
          (req.change === 'new' && ['solar', 'wind', 'generation'].includes(req.project))) &&
        dirs.includes(r.direction) &&
        (req.level === 'auto' || r.levels.includes(req.level)),
    )
    .map((route) => routeFor(route, req, routeProof(route, grid, proofFor, day)))
    .sort((a, b) => dirs.indexOf(a.route.direction) - dirs.indexOf(b.route.direction));
}
export function routeSummary(result) {
  const a = result.prechecks ?? [];
  if (!a.length) return '';
  if (a.some((t) => !t.proof.current)) return 'Vorabfrage · Stand prüfen';
  if (a.some((t) => t.route.kind === 'map' && t.route.access === 'unknown')) return 'Kartenzugang offen';
  if (a.some((t) => t.fit === 'boundary')) return 'Vorabfrage · Grenze klären';
  if (a.some((t) => t.fit === 'input')) return 'Vorabfrage · Leistung klären';
  if (a.every((t) => t.fit === 'outside')) return 'Vorabfrage außerhalb des Bereichs';
  if (a.some((t) => t.fit === 'outside') && !a.some((t) => t.route.newGenerationOnly))
    return 'Vorabfrage nur teilweise im Bereich';
  if (a.some((t) => t.interrupted)) return 'Vorabfrage · Zugang prüfen';
  if (a.some((t) => t.route.edges === 'unknown')) return 'Tagesauskunft · Abfragebereich offen';
  if (a.some((t) => t.route.kind === 'quick'))
    return a.every((t) => t.fit === 'range')
      ? 'Schnellprüfung im Bereich'
      : 'Schnellprüfung · Anwendung klären';
  if (a.some((t) => t.fit === 'range')) return 'Tagesauskunft im Bereich';
  if (a.some((t) => t.fit === 'scope')) return 'Tagesauskunft · Anwendung klären';
  if (a.every((t) => t.route.kind === 'distance')) return 'Nur Entfernungsprüfung';
  return 'Karte zur Orientierung';
}
