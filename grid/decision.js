import { storageStep } from './mitnetz.js';
import { mainzStep } from './mainz.js';
import { stageAvailability, filingConditions, selectStages } from './filing-stages.js';
import { filingCheck } from './filing.js';
import { candidateRequest } from './candidate.js';
import { stuttgartDocuments } from './stuttgart.js';
import { houseDocuments } from './house.js';
import { leipzigExample } from './leipzig.js';
import { advanceFor } from './advance.js';
import { studyQuote } from './study-price.js';
import { timePlan } from './durations.js';
import { mapYearsFor } from './map-years.js';
import { checklistFor } from './checklist.js';
import { areaNotice } from './area-notice.js';
import { injectionFor } from './injection.js';
import { assessFeed } from './feedlimit.js';
import { routingFor } from './transfer.js';
// The eligibility test, timing and evidence status are deliberately independent.
// A deadline, a map entry or a proximity match can never amount to a connection offer.
import { contextWorks } from './expansions.js';
import { lookupRoutes } from './precheck.js';
import { powerAt, convert, dayStatus, planningDay, validDay, MIN_DATE, quoteBKZ } from './power.js';
import {
  districtTarget,
  explicitOperator,
  openInputs,
  number,
  directionsOf,
  normalizeProject,
  formatDay,
} from './project.js';

export const METHODS = {
  repartition: 'Repartierung',
  prorata: 'Pro Rata je Netzknoten',
  criteria: 'Kriterienverfahren',
  maturity: 'Reifegradverfahren',
  queue: 'Reihenfolge des Eingangs',
  screening: 'Unverbindliche Vorprüfung',
  application: 'Anschlussanfrage',
  flexible: 'Flexible Vereinbarung',
  individual: 'Einzelfallprüfung',
  reservation: 'Reservierung',
};
export const EVENT_KINDS = {
  open: 'Antragsbeginn',
  deadline: 'Antragsschluss',
  publication: 'Veröffentlichung',
  decision: 'Rückmeldung',
  conditional: 'Bei erfüllten Bedingungen',
  operator: 'Betreiberfrist',
  announced: 'Ankündigung',
  tentative: 'Voraussichtlicher Termin',
  'cycle-end': 'Ende der Runde',
  maintenance: 'Beginn der Portalwartung',
  'service-review': 'Portalstatus prüfen',
};
export const PHASES = {
  closed: 'Frist beendet',
  future: 'Späterer Beginn',
  open: 'Antragsphase',
  waiting: 'Ankündigung',
  tentative: 'Vorläufiger Termin',
  schedule: 'Jahresrhythmus',
  follow: 'Nur laufende Anträge',
  guide: 'Verfahrenshinweis',
  maintenance: 'Portalwartung angekündigt',
  hold: 'Reservierung ausgesetzt',
  undated: 'Kein neuer Termin belegt',
  check: 'Zeitpunkt prüfen',
};
export const FIT = {
  possible: 'Kriterien passen',
  clarify: 'Klärung nötig',
  outside: 'Außerhalb des Profils',
};
export const ORIGINS = {
  additional: 'Zusatzbezug',
  total: 'Gesamtbezug',
  rated: 'Anlagenleistung',
  maxActive: 'Maximale Wirkleistung der Erzeugungsanlage',
  generator: 'Neue Generator- oder Wechselrichterleistung',
  sinceStart: 'Bedarf seit Verfahrensbeginn',
};

export function thresholdFor(list, req) {
  const threshold =
    list?.find((t) => t.project === req.project) ?? list?.find((t) => t.project === 'default');
  return threshold ?? null;
}
// WWN ignores the part agreed before the allocation process began. When the history
// is missing, use only defensible bounds. A range straddling a threshold stays open.
function sinceStartThreshold(t, req) {
  if (t.unit !== 'MW' || !['gte', 'lt'].includes(t.op) || req.operator !== 'wwn') return null;
  const extra = powerAt(req, 'MW', 'additional');
  const prior = req.change === 'new' ? 0 : req.agreedSinceMW;
  const activeTotal = powerAt(req, 'MW', 'total');
  const deltaKnown = extra !== null;
  const exact = deltaKnown && Number.isFinite(prior) && prior >= 0;
  const actual = exact ? Math.round((prior + extra) * 1e9) / 1e9 : null;
  const atLeast = actual ?? (deltaKnown ? extra : null);
  const atMost = actual ?? activeTotal;
  const reaches =
    atLeast !== null && atLeast >= t.value ? true : atMost !== null && atMost < t.value ? false : null;
  const pass = reaches === null ? null : t.op === 'gte' ? reaches : !reaches;
  const expected = (t.op === 'gte' ? '≥ ' : '< ') + number(t.value) + ' MW';
  const breakdown =
    actual !== null
      ? (req.change === 'increase'
          ? number(prior) + ' MW seit Verfahrensbeginn + ' + number(extra) + ' MW zusätzlich = '
          : '') +
        number(actual) +
        ' MW'
      : !deltaKnown
        ? 'Wirkleistung in MW offen'
        : 'Mindestens ' +
          number(extra) +
          ' MW' +
          (atMost !== null ? ' und höchstens ' + number(atMost) + ' MW' : '') +
          '. Anteil seit Verfahrensbeginn offen';
  return {
    actual,
    unit: t.unit,
    pass,
    expected,
    boundary: actual === t.value,
    basis: t.basis,
    reason: breakdown + ' · Schwelle ' + expected,
  };
}

export function thresholdResult(t, req) {
  if (
    !t ||
    !['gt', 'gte', 'lt', 'lte'].includes(t.op) ||
    !Object.hasOwn(ORIGINS, t.basis) ||
    !Number.isFinite(t.value)
  )
    return null;
  if (t.basis === 'sinceStart') return sinceStartThreshold(t, req);
  const n =
    t.basis === 'maxActive'
      ? convert(req.maxActiveKW, 'kW', t.unit)
      : t.basis === 'generator'
        ? convert(req.generatorKW, 'kW', t.unit)
        : t.basis === 'rated'
          ? convert(req.ratedPower, req.ratedUnit, t.unit)
          : powerAt(req, t.unit, t.basis);
  const any =
    t.anyDraw === true &&
    t.basis === 'additional' &&
    t.op === 'gt' &&
    t.value === 0 &&
    directionsOf(req).includes('draw') &&
    req.power > 0;
  const checks = { gt: n > t.value, gte: n >= t.value, lt: n < t.value, lte: n <= t.value };
  const pass = any ? true : n === null ? null : checks[t.op];
  const expected = any
    ? 'zusätzlicher Netzbezug'
    : { gt: '> ', gte: '≥ ', lt: '< ', lte: '≤ ' }[t.op] + number(t.value) + ' ' + t.unit;
  const actual = n === null ? null : number(n) + ' ' + t.unit;
  const reason = any
    ? 'Zusätzlicher Netzbezug angegeben.'
    : ORIGINS[t.basis] + ' ' + (actual ?? 'in ' + t.unit + ' offen') + ' · Schwelle ' + expected;
  return { actual: n, unit: t.unit, pass, expected, boundary: n === t.value, reason, basis: t.basis };
}
export function evidenceAt(ids, grid, day) {
  const absent = [],
    due = [];
  for (const id of new Set(ids)) {
    const s = grid.sources[id];
    if (!s || s.policy === 'external' || !validDay(s.checked) || s.checked > day || !validDay(s.reviewOn))
      absent.push(id);
    else if (s.reviewOn <= day) due.push(id);
  }
  return { absent, due, current: absent.length === 0 && due.length === 0 && ids.length > 0 };
}
function allowedByException(code, r, eligibility) {
  switch (code) {
    case 'ee-or-kwk':
      return r.support === 'yes';
    case 'green-storage':
      return r.storage === 'green' && ['storage', 'mixed'].includes(r.project);
    case 'service':
      return r.service === 'granted';
    case 'feed-only-increase':
      return r.change === 'increase' && r.direction === 'feed';
    case 'temporary12':
      return r.duration === 'temporary' && r.durationMonths > 0 && r.durationMonths <= 12;
    case 'small-draw': {
      const kw = powerAt(r, 'kW', 'total');
      return !['mixed', 'storage'].includes(r.project) && kw !== null && kw < eligibility.smallDrawKW;
    }
    default:
      return false;
  }
}
// The consumption threshold assigns a priority procedure. It cannot determine
// the voltage of a storage system, the feed-in route or a capacity allocation.
function saarbrueckenNotes(p, r, reasons, missing) {
  if (r.operator !== 'sb' || !p.operators.includes('sb') || !p.levels.includes(r.level)) return;
  if (r.change === 'increase')
    reasons.push(
      'Für die 1-MW-Grenze zählen die vertragliche Bezugsleistung und der beantragte Zuwachs zusammen.',
    );
  if (r.level === 'mv') {
    if (r.targetDate && r.targetDate > '2027-09-30')
      reasons.push(
        'Der geplante Termin liegt hinter der örtlichen Übergangsfrist. Die aktuelle TAB Mittelspannung abgleichen.',
      );
    else
      reasons.push(
        'Für die frühere örtliche TAB sind die vollständige E.4 bis 30.03.2027 und die Inbetriebnahme bis 30.09.2027 gemeinsam nachzuweisen.',
      );
  }
  if (r.project === 'datacenter')
    reasons.push(
      'Der Betreiber nennt Rechenzentren an fünfter Stelle. Das ist keine Aussage zur Wartezeit.',
    );
  if (r.project !== 'storage') return;
  if (r.direction !== 'both' || r.feedPower == null)
    missing.push(
      'Einspeisung getrennt angeben oder das Anschlusskonzept ohne Einspeisung mit dem Betreiber klären.',
    );
  if (r.combined === 'yes')
    missing.push(
      'Bei gemeinsamem Netzpunkt die Rolle als Großbatterie oder Mischanlage und die maßgebliche Leistung klären.',
    );
  const rated = convert(r.ratedPower, r.ratedUnit, 'MW');
  const consumption = powerAt(r, 'MW', 'total');
  const injection = powerAt(r, 'MW', 'additional', 'feed');
  if (rated == null)
    missing.push('Systemleistung des Speichers in MW ergänzen und für die Unterlagen bestätigen lassen.');
  // A mismatch or a split across ranges needs confirmation by the operator.
  // Never infer an installed rating from a contract, a C-rate or stored energy.
  if (rated != null && rated > 30 !== (r.level === 'hv'))
    missing.push(
      'Über 30 MW ist ein eigener Hochspannungsweg genannt. Systemleistung und Anschlussebene beim Betreiber abgleichen.',
    );
  if (
    rated != null &&
    (rated < 1 ||
      (r.change === 'new' &&
        ((consumption != null && consumption > rated) || (injection != null && injection > rated))))
  )
    missing.push(
      'Vertragswerte, Leistungsumfang der Großbatterie und Nebenverbraucher stimmen nicht eindeutig überein. Vorlagen bestätigen lassen.',
    );
  if (r.change === 'increase')
    missing.push(
      'Der Bestand zählt für die Priorisierung mit. Vor der Formularauswahl klären, welche Speicherdaten nur den Ausbau betreffen.',
    );
  reasons.push(
    'Der Betreiber nennt Großbatterien in Gruppe 6. Betriebsweise und Einordnung gesondert klären. Die Einspeisung ist zusätzlich zu prüfen.',
  );
}

// Portal URLs are deliberately absent in the first-planning view. The
// verification of the user's inputs must be identical before and after login.
const OBERHAUSEN_INTAKE = new Set(['obn-store-ns', 'obn-store-ms', 'obn-feed-ns', 'obn-feed-ms']);

function exceedsPlantRating(r) {
  const kw = r.project === 'storage' ? convert(r.ratedPower, r.ratedUnit, 'kW') : r.maxActiveKW;
  const exported = directionsOf(r).includes('feed') ? powerAt(r, 'kW', 'additional', 'feed') : null;
  return kw != null && exported != null && exported > kw;
}

export function applicability(p, r) {
  const e = p.eligibility;
  const reasons = [],
    missing = [],
    exclusions = [];
  if (!explicitOperator(r) || !p.operators.includes(r.operator))
    exclusions.push('Anderer oder ungeklärter Betreiber.');
  if (r.level === 'auto') missing.push('Anschlussebene auswählen.');
  else if (!p.levels.includes(r.level)) exclusions.push('Das Profil umfasst andere Spannungsebenen.');
  if (!e.changes.includes(r.change)) exclusions.push('Der Anschlusstyp ist hier nicht erfasst.');
  if (e.direction !== 'either' && !directionsOf(r).includes(e.direction))
    exclusions.push(e.direction === 'draw' ? 'Nur für Bezug.' : 'Nur für Einspeisung.');
  if (e.projects && !e.projects.includes(r.project))
    exclusions.push('Die Projektart gehört zu einem anderen Verfahren.');
  if (e.mixed === 'clarify' && r.project === 'mixed')
    missing.push('Einordnung der Mischanlage und gemeinsame Leistung klären.');
  for (const test of e.reviewFor ?? []) {
    if (test.projects?.includes(r.project) || test.levels?.includes(r.level)) missing.push(test.note);
  }
  // A lower bound can rule out a route. It is never a substitute for the
  // requested apparent power or a positive qualification for a procedure.
  const boundedBattery =
    p.id === 'dui-storage' && r.project === 'storage' && r.storage === 'grid' && r.combined !== 'yes';
  if ((e.berlinPath || boundedBattery) && r.change === 'new' && powerAt(r, 'kVA', 'total') == null) {
    const active = powerAt(r, 'kW', 'total');
    const ceiling = convert(e.ceiling.value, e.ceiling.unit, 'kVA');
    if (active != null && ceiling != null && active > ceiling)
      exclusions.push(
        'Die Wirkleistung liegt schon über der Obergrenze. Vertragsleistung in kVA getrennt klären.',
      );
  }
  if (e.berlinPath && e.berlinPath !== 'high' && r.change === 'new') {
    const total = powerAt(r, 'kVA', 'total');
    const ring = e.berlinPath === 'ring';
    if (total != null && total <= 800) {
      if (!r.berlinSetup || r.berlinSetup === 'unknown')
        missing.push('Bei höchstens 800 kVA den Ring und die Transformatorzahl unter „Vorhaben“ ergänzen.');
      else if (ring !== (r.berlinSetup === 'ringOne'))
        exclusions.push(
          ring
            ? 'Das Portal setzt einen offenen 10-kV-Ring mit einem Transformator voraus.'
            : 'Für diese Kombination aus offenem 10-kV-Ring, einem Transformator und Leistung gilt der Portalweg.',
        );
      else if (r.berlinSetup === 'other')
        missing.push('Den abweichenden Netzaufbau vor der Einreichung mit Stromnetz Berlin klären.');
    }
  }
  filingConditions(p, r, reasons, missing);
  if (['beu-pv-lv', 'syna-pv-lv'].includes(p.id) && r.project === 'solar') {
    const kw = convert(r.ratedPower, r.ratedUnit, 'kW');
    const net = powerAt(r, 'kW', 'additional', 'feed');
    if (r.direction === 'both')
      missing.push('Der PV-Weg betrifft die Einspeisung. Zusätzlichen Bezug gesondert klären.');
    if (r.combined !== 'yes' && net !== null && kw !== null && net > kw)
      missing.push(
        'Die Einspeisung übersteigt die installierte PV-Leistung. Weitere Erzeugung oder einen Speicher am Netzpunkt mit dem Fachbetrieb prüfen.',
      );
  }
  if (p.operators.includes('sb') && e.projects?.includes(r.project))
    saarbrueckenNotes(p, r, reasons, missing);
  if (e.mdRoute && e.mdRoute !== (r.mdRoute || 'standard'))
    exclusions.push(
      e.mdRoute === 'simple'
        ? 'Für das vereinfachte Verfahren in Magdeburg den Anmeldeweg unter „Vorhaben“ wechseln.'
        : 'Das Standardverfahren bleibt wählbar. Bei Bedarf unter „Vorhaben“ umstellen.',
    );
  if (
    p.operators.includes('md') &&
    ['solar', 'wind', 'generation'].includes(r.project) &&
    r.direction === 'draw'
  )
    exclusions.push('Für die Erzeugungsanlage die Einspeiseseite abgleichen.');
  if (['md-feed-lv', 'md-simple-lv', 'md-feed-mv', 'md-generate-mv'].includes(p.id)) {
    const plant = convert(r.ratedPower, r.ratedUnit, 'kW');
    const exported = powerAt(r, 'kW', 'additional', 'feed');
    if (r.combined === 'yes')
      missing.push(
        'Gemeinsamen Netzpunkt für Speicher und Erzeugung als Mischanlage mit dem Fachbetrieb prüfen.',
      );
    if (plant != null && exported != null && exported > plant)
      missing.push(
        'Die beantragte Einspeisung ist höher als die Anlagenleistung. Bezugspunkt und Ausbaustufe vor der Formularwahl prüfen.',
      );
    if (r.direction === 'both' && ['solar', 'wind', 'generation'].includes(r.project))
      missing.push('Zusätzlichen Netzbezug und die Zuordnung als Mischanlage mit dem Betreiber klären.');
  }
  if (OBERHAUSEN_INTAKE.has(p.id)) {
    const store = r.project === 'storage';
    if (r.combined === 'yes' || (!store && r.direction === 'both'))
      missing.push('Netzbezug, Einspeisung und die Unterlagen für den gemeinsamen Netzpunkt in Oberhausen abstimmen.');
    if (exceedsPlantRating(r))
      missing.push('Die Einspeisung übersteigt die angegebene Anlagenleistung. Bezugspunkt und Ausbaustufe vor der Formularwahl prüfen.');
    if (r.change === 'increase')
      missing.push('Bestand und Zubau getrennt angeben. Maßgebliche Leistung an der Grenze von 135 kW für die Erweiterung bestätigen lassen.');
    if (store && r.direction !== 'feed')
      missing.push('Speicher über den vorgesehenen Betreiberweg klären. Netzbezug und dessen Genehmigung vorab separat bestätigen lassen.');
  }
  if (e.scopeCheck) missing.push(e.scopeCheck);
  if (p.id?.startsWith('edis-lv-') && r.duration === 'unknown')
    missing.push('Dauer des Netzanschlusses für den regulären digitalen Weg bestätigen.');
  if (p.id === 'edis-lv-feed-route' && (r.combined === 'yes' || r.direction === 'both'))
    missing.push('Gemeinsamen Netzpunkt sowie Bezug und Einspeisung vor einer Übernahme abstimmen.');
  if (e.service) {
    // A confirmed request for essential local services stays in Fair Grid.
    // Other procedures can explicitly exclude it and direct it to a separate route.
    if (r.service === 'granted') {
      if (!hamburgPriority(p, r)) exclusions.push('Bestätigte Daseinsvorsorge gesondert prüfen.');
    } else if (r.service !== 'ordinary')
      missing.push(
        p.id === 'hh-fair'
          ? 'Einstufung klären. Für eine Priorisierung im Antrag die ortsnotwendige Daseinsvorsorge begründen und belegen. HNE entscheidet.'
          : 'Ausnahme für ortsnotwendige Daseinsvorsorge prüfen.',
      );
  }
  if (e.siteGroup && r.aggregate !== 'yes') {
    missing.push(
      e.siteGroup === 'plot'
        ? 'Gesamten Bedarf des Grundstücks bestätigen.'
        : 'Leistungsbedarf aller zusammengehörigen Vorhaben bestätigen.',
    );
  }
  if (e.temporary) {
    if (r.duration === 'unknown') missing.push('Daueranschluss oder Befristung angeben.');
    if (r.duration === 'temporary') {
      if (
        e.temporary === 'exclude' ||
        (e.temporary === 'exclude12' && r.durationMonths && r.durationMonths <= 12)
      )
        exclusions.push('Befristeten Anschluss gesondert prüfen.');
      else if (!r.durationMonths) missing.push('Dauer der Befristung klären.');
    }
  }
  if (e.storage && (['storage', 'mixed'].includes(r.project) || e.combined)) {
    if (r.storage === 'unknown') missing.push('Ladestromquelle und Einstufung des Speichers klären.');
    else if (e.storage !== r.storage)
      exclusions.push(e.storage === 'green' ? 'Nur für Grünstromspeicher.' : 'Netzladung erforderlich.');
    else if (r.storage === 'green' && r.direction === 'both')
      missing.push('Bezug für Hilfsenergie und Beladung abgrenzen.');
  }
  if (e.standalone) {
    if (r.combined === 'yes') exclusions.push('Das Modell setzt einen eigenen Speicheranschluss voraus.');
    else if (r.combined !== 'no') missing.push('Eigenen Anschluss ohne gemeinsame EEG-Anlage bestätigen.');
  }
  if (e.requiresBoth && (r.direction !== 'both' || r.feedPower === null))
    missing.push('Bezug und Einspeisung der Speicheranlage angeben.');
  if (e.combined) {
    if (r.combined === 'no')
      exclusions.push('Gemeinsamer Netzpunkt mit erneuerbarer Erzeugung erforderlich.');
    else if (r.combined !== 'yes')
      missing.push('Gemeinsame Einspeisung aus Speicher und erneuerbarer Erzeugung bestätigen.');
  }
  if (e.maxMonths) {
    if (!r.horizonMonths) missing.push('Umsetzung innerhalb von ' + e.maxMonths + ' Monaten prüfen.');
    else if (r.horizonMonths > e.maxMonths)
      exclusions.push('Zeithorizont über ' + e.maxMonths + ' Monate.');
  }
  if (e.excludeSupport && r.support === 'yes')
    exclusions.push('Bestätigten EEG- oder KWKG-Fall im eigenen Verfahren verfolgen.');
  if (e.anyOf && !e.anyOf.some((c) => allowedByException(c, r, e))) {
    const unclear = {
      'ee-or-kwk':
        r.support === 'unknown' && ['solar', 'wind', 'mixed', 'storage', 'generation'].includes(r.project),
      'green-storage': r.storage === 'unknown' && ['storage', 'mixed'].includes(r.project),
      service: r.service === 'unknown',
      temporary12: r.duration === 'unknown' || (r.duration === 'temporary' && !r.durationMonths),
      'small-draw':
        !['mixed', 'storage'].includes(r.project) &&
        directionsOf(r).includes('draw') &&
        powerAt(r, 'kW', 'total') === null,
    };
    if (e.onlyExceptions && !e.anyOf.some((c) => unclear[c]))
      exclusions.push('Keine der erfassten Ausnahmen für eine fortlaufende Bearbeitung trifft zu.');
    else missing.push('Voraussetzungen des fortlaufenden Verfahrens beim Betreiber bestätigen.');
  }
  if (e.confirmBasis) missing.push(e.confirmBasis);
  if (p.buildingDocuments && r.change === 'increase' && r.works === 'unknown')
    missing.push('Reine Erhöhung oder Erweiterungsbau klären. Davon hängen die Nachweise ab.');
  if (e.reentry && r.priorAllocation === 'yes')
    reasons.push(
      'Frühere Bewerbung dieser Liegenschaft im Bindungszeitraum. Der Verfahrensweg gilt unabhängig von der Leistung.',
    );
  const transfer = routingFor(e, r);
  if (transfer) {
    reasons.push(transfer.note);
    if (transfer.state === 'below' || transfer.state === 'other') exclusions.push(transfer.summary);
    else if (transfer.state === 'check') missing.push(transfer.summary);
    else reasons.push(transfer.summary);
  }
  const secondary = [];
  for (const limit of [e.ceiling, r.change === 'increase' ? e.onIncrease : null].filter(Boolean)) {
    const test = thresholdResult(limit, r);
    if (!test) {
      missing.push('Weitere Leistungsgrenze klären.');
      continue;
    }
    secondary.push(test);
    reasons.push(test.reason);
    if (test.pass === null)
      missing.push(
        ORIGINS[limit.basis] + ' in ' + limit.unit + ' zur Prüfung der Zusatzbedingung ergänzen.',
      );
    else if (e.berlinPath && e.berlinPath !== 'ring' && limit === e.ceiling && test.boundary)
      missing.push('Bei genau 3,5 MVA den zuständigen Anmeldeweg bei Stromnetz Berlin bestätigen lassen.');
    else if (
      !test.pass &&
      limit === e.ceiling &&
      e.reviewIncrease &&
      r.change === 'increase' &&
      limit.basis === 'total' &&
      thresholdResult({ ...limit, basis: 'additional' }, r)?.pass === true
    ) {
      missing.push(
        'Der Zuwachs allein liegt im Bereich, der Gesamtbedarf erreicht die Obergrenze. Maßgebliche Leistung beim Betreiber bestätigen.',
      );
    } else if (!test.pass)
      exclusions.push(
        limit === e.ceiling
          ? limit.op === 'lt'
            ? 'Obergrenze dieses Verfahrens erreicht oder überschritten.'
            : 'Obergrenze dieses Verfahrens überschritten.'
          : 'Erhöhung für die Teilnahme zu klein.',
      );
  }
  const t = thresholdFor(e.thresholds, r),
    threshold = thresholdResult(t, r);
  if (e.thresholds && !threshold) missing.push('Leistungsschwelle ungeklärt.');
  if (threshold) {
    reasons.push(threshold.reason);
    if (e.reviewIncrease && r.change === 'increase' && t.basis === 'total') {
      const addition = thresholdResult({ ...t, basis: 'additional' }, r);
      if (addition?.pass === false && threshold.pass === true) {
        reasons.push(addition.reason);
        missing.push(
          'Nur die Gesamtleistung überschreitet die Schwelle. Beim Betreiber bestätigen lassen, ob Gesamtleistung oder Zuwachs maßgeblich ist.',
        );
      }
    }
    if (e.reviewAtLimit && threshold.boundary)
      missing.push(
        t.basis === 'additional' && p.id === 'enervie-equal'
          ? 'Genau 5 MVA Bezug. Die Vergabeseite schließt den Grenzwert ein. Wegen abweichender allgemeiner Hinweise Zuordnung bestätigen und den Januarstichtag vorsorglich einhalten.'
          : 'Genaue Grenze von ' +
              number(t.value) +
              ' ' +
              t.unit +
              ' erreicht. Passenden Zugang und Nachweisklasse bestätigen lassen.',
      );
    if (e.reentry && r.priorAllocation === 'yes') {
      // A prior application in the binding period overrides size, never level or direction.
    } else if (threshold.pass === null) {
      if (
        t.basis === 'sinceStart' &&
        r.change === 'increase' &&
        r.agreedSinceMW == null &&
        powerAt(r, 'MW', 'additional') !== null
      )
        missing.push(
          'Seit Einführung der Repartierung vereinbarten Bezug in MW ergänzen. Für reinen Altbestand 0 eintragen.',
        );
      else if (t.basis === 'maxActive')
        missing.push('Maximale Wirkleistung der Erzeugungsanlage in kW ergänzen.');
      else if (t.basis === 'generator')
        missing.push(
          'Wirkleistung des neu anzuschließenden Generators oder Wechselrichters in kW ergänzen.',
        );
      else if (t.basis === 'rated') missing.push('Maßgebliche Anlagenleistung in ' + t.unit + ' ergänzen.');
      else if (t.basis === 'total' && r.change === 'increase' && r.existing == null)
        missing.push('Bisherigen vertraglichen Bezug ergänzen.');
      else
        missing.push(ORIGINS[t.basis] + ' in ' + t.unit + ' klären. MW und MVA sind verschiedene Größen.');
    } else if (!threshold.pass) {
      const local = e.local && thresholdResult(e.local, r);
      let exception = false;
      if (threshold.boundary && e.strictBoundary === 'review') {
        missing.push('Genauer Grenzwert. Maßgebliche Teilnahmebedingungen bestätigen lassen.');
        exception = true;
      }
      if (local?.pass) {
        missing.push(
          'Knoten ' +
            e.local.node +
            ' prüfen. Bis zur ' +
            e.local.until +
            ' gilt dort eine Einzelfallprüfung schon bei ' +
            local.expected +
            '.',
        );
        exception = true;
      }
      if (e.reentry && r.priorAllocation !== 'no') {
        missing.push(
          'Gab es für die Liegenschaft in den letzten ' +
            e.reentry.years +
            ' Jahren eine Bewerbung in diesem Verfahren?',
        );
        exception = true;
      }
      if (e.siteGroup && r.aggregate !== 'yes')
        missing.push('Die Einzelangabe erreicht die Schwelle nicht. Zusammenrechnung prüfen.');
      else if (!exception)
        exclusions.push(
          t.op === 'lte' || t.op === 'lt'
            ? 'Die Leistung überschreitet die Verfahrensgrenze.'
            : 'Die Leistung erreicht die Verfahrensschwelle nicht.',
        );
    }
  }
  if (r.direction === 'both' && e.direction !== 'either')
    reasons.push(
      e.direction === 'draw'
        ? 'Für die Einspeisung ist ein eigener Prüfschritt erforderlich.'
        : 'Den Bezug gesondert prüfen.',
    );
  return {
    fit: exclusions.length ? 'outside' : missing.length ? 'clarify' : 'possible',
    reasons,
    missing,
    exclusions,
    threshold,
    secondary,
    transfer,
  };
}
export const WINDOW_MODES = {
  all: 'Alle Verfahren',
  open: 'Antragsfenster läuft',
  future: 'Künftiges Antragsfenster',
  schedule: 'Termin vorbehaltlich Bestätigung',
  follow: 'Rückmeldung zu früheren Anträgen',
  review: 'Quellenprüfung fällig',
};
export function windowStatus(profile, grid, now = new Date()) {
  const schedule = procedurePhase(profile, now);
  const proof = evidenceAt(profile.sources, grid, planningDay(now));
  const end = schedule.submission.find((e) => e.kind === 'deadline');
  const unconfirmedHour = requiresHour(schedule);
  let mode = 'other';
  if (!proof.current) mode = 'review';
  else if (schedule.phase === 'open' && end) mode = unconfirmedHour ? 'schedule' : 'open';
  else if (schedule.phase === 'future' && schedule.submission.some((e) => e.kind === 'open'))
    mode = 'future';
  else if (['tentative', 'schedule'].includes(schedule.phase)) mode = 'schedule';
  else if (
    ['follow', 'closed'].includes(schedule.phase) &&
    schedule.next.some((e) => e.kind === 'decision')
  )
    mode = 'follow';
  const next =
    mode === 'open' || unconfirmedHour
      ? end
      : mode === 'future'
        ? schedule.submission[0]
        : mode === 'follow'
          ? schedule.next.find((e) => e.kind === 'decision')
          : schedule.next[0];
  return {
    mode,
    next,
    proof,
    schedule,
    unconfirmedHour,
    priority: { open: 0, future: 1, schedule: 2, follow: 3, other: 4, review: 5 }[mode],
  };
}
export function requiresHour(schedule) {
  return (
    schedule.phase === 'open' &&
    schedule.submission?.some((e) => e.kind === 'deadline' && e.state === 'today' && !e.time)
  );
}
export function applicationLabel(row, proof = row.proof) {
  if (!proof?.current) return 'Quelle prüfen';
  if (row.routeGate) return row.routeGate;
  if (row.intakeDependent) return 'Zuerst Zuteilung klären';
  if (requiresHour(row)) return 'Heute · Uhrzeit klären';
  if (row.phase === 'open' && row.fit === 'clarify') return 'Antragsphase · Kriterien offen';
  return PHASES[row.phase];
}

export function procedurePhase(p, now = new Date()) {
  const day = planningDay(now);
  const dated = p.events
    .filter((x) => validDay(x.date) && x.date >= MIN_DATE)
    .map((e) => ({ ...e, state: dayStatus(e, now) }))
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  // A later collection period can still be relevant after an earlier deadline.
  const deadlines = dated.filter((e) => e.kind === 'deadline');
  const end = deadlines.find((e) => e.state !== 'past') ?? deadlines.at(-1);
  const start = dated.filter((e) => e.kind === 'open' && (!end || e.date <= end.date)).at(-1);
  const past = !!(p.validThrough && day > p.validThrough);
  const pending = !!(p.validFrom && day < p.validFrom);
  let phase = 'check';
  if (past) phase = 'closed';
  else if (pending) phase = 'future';
  else if (p.status === 'undated') phase = 'undated';
  else if (p.status === 'hold') phase = 'hold';
  else if (p.status === 'follow-up') phase = 'follow';
  else if (p.status === 'announced') phase = 'waiting';
  else if (p.status === 'tentative') phase = 'tentative';
  else if (p.status === 'operator-guide' && dated.some((e) => e.kind === 'maintenance' && e.date <= day))
    phase = 'maintenance';
  else if (p.status === 'operator-guide') phase = 'guide';
  else if (end?.state === 'past') phase = 'closed';
  else if (p.status === 'recurring') phase = 'schedule';
  else if (start && (start.state === 'future' || (start.time && start.state === 'today'))) phase = 'future';
  else if (p.status === 'cycle' && end && ['today', 'future'].includes(end.state)) phase = 'open';
  const next = dated.filter((e) => ['today', 'future'].includes(e.state));
  const submission = next.filter((e) => e.kind === 'open' || e.kind === 'deadline');
  return { phase, dated, next, submission, past, canApplyByDate: phase === 'open' };
}
// A pure power increase at this site needs fewer documents than construction work.
// Preserve the original documents in the directory and derive a copy for a project.
// The operator publishes lead times in calendar weeks before installation.
// They are neither statutory response periods nor an estimate of commissioning.
export function filingLead(p, r, day) {
  const lead = p.installationLead;
  if (
    p.id !== 'beu-pv-lv' ||
    r.operator !== 'beu' ||
    r.project !== 'solar' ||
    !lead ||
    lead.anchor !== 'installation' ||
    lead.basis !== 'rated' ||
    lead.unit !== 'kW'
  )
    return null;
  const kw = convert(r.ratedPower, r.ratedUnit, lead.unit);
  const band = kw !== null && kw > 0.8 && lead.bands.find((b) => kw <= b.upTo);
  if (!band || !validDay(day)) return null;
  const scheduled = r.installationDate;
  const due = validDay(scheduled)
    ? new Date(Date.parse(scheduled + 'T00:00:00Z') - band.weeks * 7 * 86400000).toISOString().slice(0, 10)
    : null;
  return {
    weeks: band.weeks,
    source: lead.source,
    scheduled: due ? scheduled : null,
    due: due && due >= MIN_DATE ? due : null,
    passed: !!due && due < day,
  };
}

function bernauPV(p, r, lead) {
  const kw = convert(r.ratedPower, r.ratedUnit, 'kW');
  const storage = r.combined !== 'no';
  const forms = p.forms.filter((k) => storage || k !== 'beu-storage');
  const formGuide = p.formGuide.filter((t) => forms.includes(t.source));
  const documents = [...p.documents];
  if (r.combined === 'yes')
    documents.push('Datenblatt Stromspeicher samt ZEREZ-Angaben und Schutzkonzept ergänzen');
  else if (storage)
    documents.push(
      'Klären, ob der Anschluss einen Speicher umfasst und dessen Datenblatt erforderlich ist',
    );
  if (lead) {
    const prefix = lead.weeks + ' Wochen vor der Installation';
    if (lead.passed)
      documents.unshift(
        'Der vorgesehene Vorlauf von ' +
          lead.weeks +
          ' Wochen ist unterschritten. Bearbeitung und Installationstermin mit dem Betreiber klären',
      );
    else if (lead.due)
      documents.unshift(
        'Unterlagen bis ' +
          formatDay(lead.due) +
          ' vorbereiten und einreichen · ' +
          prefix +
          ' laut Checkliste. Annahmezeiten prüfen',
      );
    else
      documents.unshift(
        'Laut Checkliste ' +
          prefix +
          ' einreichen. Bei bekanntem Installationstermin diesen unter „Vorhaben“ ergänzen',
      );
  } else if (kw > 100)
    documents.unshift(
      'Über 100 kWp nennt die Checkliste keinen Vorlauf für die Einreichung. Termin individuell bestätigen lassen',
    );
  if (kw !== null && kw <= 30)
    documents.push(
      'Bei bestehendem Grundstücksanschluss und höchstens 30 kW insgesamt die Antwortfrist von einem Monat ab Eingang des Anschlussbegehrens nach § 8 Abs. 7 EEG prüfen',
    );
  return { ...p, forms, formGuide, documents };
}

function hamburgPriority(p, r) {
  return (
    p.id === 'hh-fair' &&
    p.eligibility.service === 'exception' &&
    r.operator === 'hne' &&
    r.service === 'granted'
  );
}
// The split in Anlage 1 selects a checklist only, never the network point or its voltage.
export function hamburgSheet(r) {
  const total = powerAt(r, 'kVA', 'total', 'draw');
  if (
    r.operator !== 'hne' ||
    !directionsOf(r).includes('draw') ||
    r.aggregate !== 'yes' ||
    total === null ||
    total <= (r.project === 'storage' ? 300 : 1500)
  )
    return null;
  if (total <= 12000 && r.level === 'mv') return 'ms';
  if (total > 12000 && r.level === 'hv') return 'hs';
  return null;
}

function hamburgDocuments(p, r) {
  if (!p.forms?.length || !p.formGuide?.length) return p;
  const sheet = hamburgSheet(r);
  const scope = sheet === 'ms' ? 'Mittelspannung · S. 4–5' : 'Hochspannung · S. 6–7';
  const keep = ['hh-application', 'hh-evidence', 'hh-privacy'];
  const forms = p.forms.filter((id) => keep.includes(id) || (sheet && id.startsWith('hh-' + sheet + '-')));
  const formGuide = p.formGuide.filter((item) => forms.includes(item.source));
  const documents = p.documents.filter((v) => !(r.service === 'ordinary' && v.startsWith('DV ·')));
  const condition = sheet === 'ms' ? 'E.8' : 'E.6';
  const heading = sheet
    ? 'Anlage 1 · ' + scope + '. Die Checkliste folgt der Bezugsleistung. HNE legt den tatsächlichen Anschluss fest.'
    : 'Vor der Formularwahl Gesamtbezug in kVA oder MVA, gemeinsame Bedarfe und Spannung klären. Die Checkliste in Anlage 1 unterscheidet bis einschließlich 12 MVA und darüber. Bei Abweichung HNE fragen.';
  if (r.change === 'increase')
    documents.splice(1, 0, 'Bei Erhöhung die Checkliste für Bestand plus Mehrbedarf mit HNE bestätigen. Bisherigen Wert, neuen Wert und Endausbau getrennt mit HNE abgleichen');
  if (sheet)
    documents.splice(1, 0,
      'E.1 und E.2 · Technischen Antrag und Netzrückwirkungen zusätzlich zu Anlage 1 vollständig ausfüllen und unterschreiben',
      'E.4 · Maßstäblichen Lageplan mit Übergabestation, Einheiten, Straße, Flurstück, Grenzen, Bebauung und Leitungstrasse beifügen' + (sheet === 'ms' ? ' (mindestens 1:500)' : ''),
      condition + ' · Für Erzeugung oder Notstrom ausgefüllt und unterschrieben beifügen. Bei reinem Speicher den Umfang mit HNE klären'
    );
  return { ...p, forms, formGuide, documents: [heading, ...documents] };
}

function projectProcedure(p, r, lead, allowStages, fit) {
  if (p.entryLink === 'obn-producer' && fit.fit !== 'outside') {
    // The operator's two document lists cover disjoint plant ratings. The
    // requested feed-in at the connection point cannot choose one of them.
    if (fit.threshold?.pass !== true || exceedsPlantRating(r)) {
      p = { ...p,
        summary: 'Der Weg hängt von der Anlagenleistung ab. Den Wert in kW mit dem Fachbetrieb prüfen, bevor Sie die Antragsunterlagen zusammenstellen.',
        documents: ['Leistungsangaben der Anlage, gewünschte Einspeisung und Netzebene abgleichen'],
        next: 'Anlagenleistung und Netzebene bestätigen. Danach die Unterlagen im Einspeiserportal prüfen.',
      };
      delete p.entryLink;
      delete p.forms;
      delete p.formGuide;
    }
  }
  if (p.drawReservation) p = mainzStep(p, r, allowStages);
  if (p.id === 'hh-fair') p = hamburgDocuments(p, r);
  if (hamburgPriority(p, r)) {
    p = {
      ...p,
      method: 'criteria',
      title: 'Fair Grid · ortsnotwendige Daseinsvorsorge',
      summary:
        'Laut Ihrer Angabe liegt die Bestätigung von HNE vor. Es gilt eine eigene Rangfolge nach Planungsreife ohne Repartierung. Die Leistung ist offen.',
      next:
        'Nachweise zur Zuordnung und zur Planungsreife mit der Bestätigung von HNE abgleichen. Eine Kapazitätszuteilung gesondert klären.',
    };
  }
  if (p.house) p = houseDocuments(p, r);
  if(p.operators?.includes('stg')) p=stuttgartDocuments(p,r);
  if (p.storageGuide) p = storageStep(p, r, allowStages);
  if (p.readiness) p = selectStages(p, r, allowStages);
  if (p.id === 'beu-pv-lv') p = bernauPV(p, r, lead);
  if (p.id === 'edis-lv-draw') {
    const prep = r.change === 'increase'
      ? ['Bisher vereinbarten Bezug und beantragte Erhöhung am selben Netzpunkt getrennt bestätigen',
         'Prüfen, ob ein Umbau oder eine Erweiterung der Netzkapazität benötigt wird']
      : ['Lageplan oder Flurkarte in passendem Maßstab mit eingezeichnetem Gebäude',
         'Grundriss mit gewünschtem Netzanschluss und gegebenenfalls Zählerplatz'];
    p = { ...p, documents: [...prep, ...p.documents] };
  }
  if (p.id === 'edis-lv-feed-route' && r.change === 'increase')
    p = { ...p, documents: ['Bisherige Leistung und neue Gesamtleistung einschließlich vorhandener Einheiten dokumentieren', ...p.documents] };
  if (p.id === 'swd-pv-lv') {
    const kw = convert(r.ratedPower, r.ratedUnit, 'kW');
    const note = kw == null
      ? 'Installierte Gesamtleistung in kWp ergänzen und einen bestehenden Grundstücksanschluss klären.'
      : kw <= 30
        ? 'Bei bestehendem Grundstücksanschluss und höchstens 30 kW insgesamt die Antwortfrist von einem Monat ab Eingang nach § 8 Abs. 7 EEG sowie den Portalweg vorrangig prüfen.'
        : 'Anlagengröße, vorhandenen Anschluss und die besondere Regelung des § 8 Abs. 6a EEG bei mehr als 30 bis 100 kW prüfen.';
    const scope = kw == null || kw <= 135
      ? 'Die Wechselrichter-Scheinleistung separat abgleichen. Eine kWp-Angabe allein entscheidet die Prüfliste nicht.'
      : 'Über 135 kWp den erweiterten Abschnitt der Checkliste und die Netzebene mit der Technik bestätigen.';
    p = { ...p, documents: [...(kw == null || kw <= 100 ? [note] : []), scope, ...p.documents] };
  }
  if (p.id === 'dus-repart') {
    const technical =
      r.level === 'mv'
        ? 'Technische Antragsblätter für Mittelspannung nach 4110 mit der örtlichen TAB abgleichen'
        : r.level === 'hv'
          ? 'Technische Antragsblätter für Hochspannung nach 4120 mit der örtlichen TAB abgleichen'
          : 'Spannungsebene bestätigen und die passenden technischen Antragsblätter auswählen';
    const documents = [technical, ...p.documents];
    if (r.change === 'increase')
      documents.push(
        'Bestehenden Anschluss kennzeichnen und die vertragliche Gesamtleistung des Grundstücks belegen',
      );
    p = { ...p, documents };
  }

  if (p.id === 'ber-repart' && ['mv', 'hv'].includes(r.level)) {
    const technical =
      r.level === 'mv'
        ? 'Mittelspannung · E.1, E.2 und gegebenenfalls E.8 nach 4110 vorbereiten'
        : 'Hochspannung · E.1, E.2 und gegebenenfalls E.6 nach 4120, Pläne gemäß E.4 prüfen';
    p = { ...p, documents: [...p.documents, technical] };
  }
  if (p.formGuide) {
    // Keep applicationLinks, the text export and the visible suggestions in sync.
    const formGuide = p.formGuide.filter(
      (item) =>
        (!item.levels || item.levels.includes(r.level)) &&
        (!item.projects || item.projects.includes(r.project)) &&
        (!item.directions || item.directions.includes(r.direction)),
    );
    const forms = p.forms.filter((key) => formGuide.some((item) => item.source === key));
    p = { ...p, forms, formGuide };
  }
  if (!p.buildingDocuments || (r.change === 'increase' && r.works === 'no')) return p;
  const showCondition = r.change === 'increase' && r.works !== 'yes';
  const added = p.buildingDocuments.map((d) =>
    showCondition ? 'Nur bei Erweiterungs- oder Zubau · ' + d : d,
  );
  return { ...p, documents: [...p.documents, ...added] };
}
export function proceduresFor(grid, r, now = new Date()) {
  if (!explicitOperator(r)) return [];
  const day = planningDay(now);
  return grid.procedures
    .filter((p) => p.operators.includes(r.operator))
    .map((p) => {
      const fit = applicability(p, r);
      stageAvailability(grid, p, fit, day);
      const schedule = procedurePhase(p, now);
      const proof = evidenceAt(p.sources, grid, day);
      const lead =
        fit.fit === 'possible' && proof.current && schedule.phase === 'guide'
          ? filingLead(p, r, day)
          : null;
      return {
        onDay: day,
        ...(lead ? { installationLead: lead } : {}),
        profile: projectProcedure(
          p,
          r,
          lead,
          fit.fit === 'possible' && proof.current && schedule.phase === 'guide',
          fit,
        ),
        filing: fit.fit === 'outside' ? null : filingCheck(p, r),
        ...fit,
        ...schedule,
        proof,
        withinWindow:
          schedule.canApplyByDate && !requiresHour(schedule) && fit.fit === 'possible' && proof.current,
      };
    });
}

export function ruleCheck(rule, r, day) {
  if (rule.scope === 'data-catalog') return 'outside';
  if (rule.condition === 'standalone-contract' && (r.storage === 'green' || r.combined === 'yes'))
    return 'outside';
  if (
    (rule.projects && !rule.projects.includes(r.project)) ||
    (rule.changes && !rule.changes.includes(r.change)) ||
    (rule.directions && !rule.directions.includes(r.direction)) ||
    (rule.operators && (!explicitOperator(r) || !rule.operators.includes(r.operator))) ||
    (rule.to && rule.to < day)
  )
    return 'outside';
  if (rule.levels && r.level !== 'auto' && !rule.levels.includes(r.level)) return 'outside';
  if (rule.scope === 'mv-including-transformers' && ['lv', 'hv'].includes(r.level) && r.billing === r.level)
    return 'outside';
  if (rule.book === 'KraftNAV' && r.project === 'storage') return 'exception';
  const threshold = rule.threshold ?? null;
  const result = thresholdResult(threshold, r);
  if (result?.pass === false) return 'outside';
  if (
    rule.condition === 'kraftnav' &&
    convert(r.ratedPower, r.ratedUnit, 'MW') != null &&
    convert(r.ratedPower, r.ratedUnit, 'MW') < 100
  )
    return 'outside';
  if (rule.status === 'draft') return 'draft';
  if (rule.from > day) return 'future';
  if (
    rule.minKV ||
    rule.condition ||
    result?.pass === null ||
    (rule.levels && r.level === 'auto') ||
    (rule.scope === 'mv-including-transformers' &&
      r.level !== 'mv' &&
      !((r.level === 'hv' && r.billing === 'hv-mv') || (r.level === 'lv' && r.billing === 'mv-lv')))
  )
    return 'conditional';
  return 'reference';
}
export function rulesFor(grid, r, day) {
  return grid.rules
    .map((rule) => ({ rule, scope: ruleCheck(rule, r, day), proof: evidenceAt(rule.sources, grid, day) }))
    .filter((x) => x.scope !== 'outside');
}
export function capacityFor(grid, r, procedures, day) {
  if (!explicitOperator(r)) return [];
  return grid.capacity
    .filter(
      (c) =>
        c.operator === r.operator &&
        directionsOf(r).includes(c.direction) &&
        (r.level === 'auto' || c.levels.includes(r.level)),
    )
    .map((record) => {
      const procedure = procedures.find((x) => x.profile.id === record.process);
      const closed = record.closedRound;
      const proof = evidenceAt(closed ? [record.source, closed.terms] : [record.source], grid, day);
      const archive =
        (record.asOf < MIN_DATE && !record.validThrough) ||
        (record.validThrough && record.validThrough < day);
      const planned = record.kind === 'planned' || (record.availableFrom && record.availableFrom > day);
      const stale = !proof.current || record.reviewOn <= day || !procedure?.proof.current;
      const relevant =
        procedure?.fit === 'possible' &&
        !!record.validThrough &&
        record.validThrough >= day &&
        record.asOf <= day &&
        r.level !== 'auto' &&
        !procedure.past &&
        !archive &&
        !planned;
      // A published amount for a round remains a regional budget, including when it is zero.
      let context = 'indication';
      if (closed) {
        // A regional volume published for existing applicants is never open inventory.
        if (procedure?.fit === 'outside') context = 'outside';
        else context = stale || day.slice(0, 4) !== String(closed.year) ? 'pastRound' : 'submitted';
      } else if (archive) context = 'archive';
      else if (record.appliesTo === 'hh-regular' && r.service === 'granted') context = 'outside';
      else if (planned) context = 'planned';
      else if (procedure?.fit === 'outside') context = 'outside';
      else if (stale || record.asOf > day) context = 'review';
      else if (record.kind === 'allocation')
        context = relevant && procedure.withinWindow ? 'allocation' : 'conditional';
      return { record, proof, context, stale, pointCapacity: null };
    });
}
const matchesDirection = (p, direction) => ['either', direction].includes(p.profile.eligibility.direction);
const waitingForIntake = (p) => ['closed', 'follow', 'waiting', 'undated'].includes(p.phase);
function pendingDirections(req, applicable) {
  return directionsOf(req).filter((direction) => {
    const entries = applicable.filter((p) => matchesDirection(p, direction));
    // Preparing documents locally cannot open an upstream operator's intake.
    const paths = entries.filter(
      (item) =>
        !item.profile.intakeGate || !entries.some((other) => other.profile.id === item.profile.intakeGate),
    );
    return paths.length && paths.every(waitingForIntake);
  });
}

// District exceptions can veto a routing suggestion. An inclusion remains indicative.
function localEvidence(operator, r, grid, day) {
  const groups = operator?.localities;
  if (!groups) return null;
  const slug = r.locality?.split(':')[1];
  if (slug && groups.partial && Object.hasOwn(groups.partial, slug)) {
    const name = groups.partial[slug];
    return {
      name,
      partial: true,
      excluded: false,
      current: evidenceAt([groups.source], grid, day).current,
      canAddress: false,
      task: name + ' liegt nur teilweise im Netzgebiet. Zuständigkeit anhand der genauen Anschlussadresse prüfen.',
      source: groups.source,
    };
  }
  const excluded = !!slug && Object.hasOwn(groups.excluded, slug);
  const known = !!slug && (excluded || Object.hasOwn(groups.included, slug));
  const name = known ? (excluded ? groups.excluded : groups.included)[slug] : null;
  const current = evidenceAt([groups.source], grid, day).current &&
    (!groups.through || (validDay(groups.through) && day <= groups.through));
  const alternative = excluded && current ? districtTarget(operator, grid, r.level, day) : null;
  const task = operator.id === 'evc' && (!known || excluded)
    ? excluded
      ? 'Dieser Ortsteil steht außerhalb der Stromliste der EVC. Adresse für Strom prüfen. MITNETZ STROM kommt als weiterer Betreiber infrage.'
      : 'Für Cottbus den Stadtteil auswählen und die Adresse in der Sparte Strom prüfen. Gas und Fernwärme haben andere Netzgrenzen.'
    : excluded
    ? alternative
      ? name + ' · Die Ortsteiltabelle nennt ' + alternative.name +
        ' als Netzbetreiber. Grundversorger und Netzbetreiber können abweichen. Anschlussort und Netzebene dort bestätigen.'
      : name + ' ist im Gebietshinweis ausdrücklich ausgenommen. Anderen Netzbetreiber ermitteln.'
    : !known
      ? groups.scope === 'city'
        ? 'Gesamtes Stadtgebiet als Hinweis. Ortsteil und Zuständigkeit am Netzpunkt bestätigen.'
        : 'Ortsteil am Netzanschluss klären. Der Stadtname allein reicht für die Zuordnung nicht aus.'
      : current
        ? name +
          ' liegt laut Gebietshinweis im Versorgungsbereich. Netzpunkt vom Betreiber bestätigen lassen.'
        : 'Gebietshinweis für ' + name + ' vor Verwendung erneut abgleichen.';
  return {
    name,
    excluded,
    current,
    task,
    ...(alternative ? { alternative } : {}),
    canAddress: known && !excluded && current,
    source: groups.source,
  };
}

// An operator may forward a complete application after the local technical review.
// No deposit is due merely by entering a power or by reaching the calendar window.
function reviewReferral(procedure, r, grid, locality) {
  if (!procedure) return null;
  const rule = procedure.profile.referral;
  const limit = thresholdFor(rule.thresholds, r);
  const test = thresholdResult(limit, r);
  const addition = thresholdResult({ ...limit, basis: 'additional' }, r);
  const asymmetric =
    r.direction === 'both' &&
    (powerAt(r, 'MW', 'additional', 'feed') === null ||
      powerAt(r, 'MW', 'additional', 'feed') !== powerAt(r, 'MW', 'additional', 'draw'));
  const target = grid.operators.find((x) => x.id === rule.operator);
  const unknown =
    !target ||
    !test ||
    test.pass === null ||
    !procedure.proof.current ||
    procedure.fit !== 'possible' ||
    (r.change === 'increase' && test.pass !== addition?.pass) ||
    asymmetric ||
    (locality && !locality.canAddress);
  const state = unknown ? 'check' : test.pass ? 'conditional' : 'below';
  const label = target?.name || 'den vorgelagerten Netzbetreiber';
  const task =
    state === 'check'
      ? 'Zuständigkeit, maßgebliche Leistung und mögliche Weiterleitung an ' +
        label +
        ' bei der lokalen Stelle klären.'
      : state === 'below'
        ? 'Die angegebene Bezugsleistung erreicht die Bedingung für die zusätzliche Weiterleitung nicht.'
        : 'Erst lokal einreichen. Nach positiver Netzprüfung Weiterleitung an ' +
          label +
          ' und die Bedingungen der Kaution bestätigen lassen.';
  const base = powerAt(r, 'MW', 'additional');
  const example =
    state === 'conditional' && r.change === 'new' && base !== null && rule.security.tax === 'unknown'
      ? 'Falls ' +
        number(base) +
        ' MW als Basis gelten, ergeben ' +
        number(rule.security.amount) +
        ' €/MW rechnerisch ' +
        number(Math.round(base * rule.security.amount * 100) / 100) +
        ' € Kaution. Steuerbasis, Fälligkeit und Rückzahlung offen. Kein Baukostenzuschuss.'
      : null;
  return {
    state,
    task,
    example,
    operator: rule.operator,
    reason: test?.reason ?? 'Schwelle offen',
    source: rule.source,
  };
}

function chargePointStep(req, rules) {
  if (req.project !== 'charging' || req.level !== 'lv' || req.direction === 'feed') return null;
  const review = rules.find((x) => x.rule.id === 'nav-charge');
  if (!review) return null;
  const measured = req.chargingKVA;
  const line = measured ? number(measured, 6) + ' kVA je elektrischer Anlage. ' : '';
  const current =
    review.proof.current &&
    review.rule.status === 'effective' &&
    !['future', 'draft', 'exception'].includes(review.scope);
  const task = !current
    ? 'Aktuelle Vorgaben zur Mitteilung und Zustimmung nach § 19 NAV vor Inbetriebnahme bestätigen.'
    : !measured
      ? 'Ladeeinrichtungen vor der Inbetriebnahme mitteilen. Für die Zustimmung die Summe der Bemessungsleistungen je elektrischer Anlage in kVA ergänzen.'
      : measured > 12
        ? 'Vor Inbetriebnahme mitteilen und vorherige Zustimmung einholen. Die Äußerungsfrist des Netzbetreibers beträgt zwei Monate nach Eingang. Keine automatische Freigabe.'
        : 'Vor Inbetriebnahme mitteilen. Die zusätzliche Zustimmungsschwelle über 12 kVA nach § 19 Abs. 2 NAV ist damit nicht überschritten. Weitere Anforderungen separat prüfen.';
  return {
    value: measured,
    consent: !current || !measured ? null : measured > 12,
    task: line + task,
    sources: review.rule.sources,
  };
}

function applyLocationCheck(result, state) {
  const { operator: op, req } = result;
  result.state = state;
  result.outOfArea = Boolean(
    result.locality?.excluded || (op && op.states.length && state && !op.states.includes(state)),
  );
  result.levelConflict = Boolean(op && req.level !== 'auto' && !op.levels.includes(req.level));
  if (result.outOfArea || result.levelConflict) {
    const reason = result.locality?.excluded
      ? result.locality.task
      : result.outOfArea
        ? 'Gebietshinweis und ausgewählten Betreiber am Standort abgleichen.'
        : 'Die Spannungsebene ist für den ausgewählten Betreiber nicht belegt.';
    result.message = reason + ' Die Auswahl dient nur als Vergleichsszenario.';
    // Preserve project prerequisites. Discard jobs and rules unique to the rejected assignment.
    result.tasks = [
      ...new Set([reason, ...openInputs(req), ...(result.charging ? [result.charging.task] : [])]),
    ];
    if (result.feedCheck) {
      result.feedCheck = assessFeed({ ...req, feedArea: 'unknown' }, result.rules);
      result.tasks.push(result.feedCheck.task);
    }
    result.rules = result.rules.filter(({ rule }) => !rule.operators?.length);
    result.referral = null;
    result.quote = {
      net: null,
      message: 'Zuständigkeit am Standort und auf der gewählten Ebene vor der Preisprüfung klären.',
    };
    result.zeroRound = [];
    result.held = false;
    result.pending = [];
    result.transfer = null;
    result.holds = [];
    result.indicators = [];
    result.prechecks = [];
    result.upcoming = [];
    result.capacity = result.capacity.map((c) => ({ ...c, context: 'outside' }));
    for (const p of result.applicable) {
      p.withinWindow = false;
      p.blocked = true;
      p.fit = 'clarify';
      p.missing.unshift(reason);
    }
  } else if (!op && req.operator) {
    result.tasks.unshift(
      'Die frühere Auswahl ist in diesem Datenstand nicht vorhanden. Betreiber erneut bestimmen.',
    );
  }
  return result;
}

export function evaluate(grid, input, now = new Date(), context) {
  const req = normalizeProject(input, now);
  const day = planningDay(now);
  const operator = explicitOperator(req)
    ? (grid.operators.find((x) => x.id === req.operator) ?? null)
    : null;
  const project = grid.projects.find((x) => x.id === req.project);
  if (!project) throw Error('Das Projektprofil fehlt im Datenpaket.');
  const procedures = proceduresFor(grid, req, now);
  const applicable = procedures
    .filter((p) => p.fit !== 'outside')
    .sort((a, b) => Number(b.fit === 'possible') - Number(a.fit === 'possible'));
  // An undetermined point in an open round must not hide its deadline behind a later round.
  if (applicable.some((p) => p.phase === 'open'))
    applicable.sort((a, b) => Number(a.phase === 'future') - Number(b.phase === 'future'));
  for (const route of applicable) {
    const gate = route.profile.intakeGate;
    if (gate && applicable.some((p) => p.profile.id === gate)) route.intakeDependent = true;
  }
  const capacity = capacityFor(grid, req, procedures, day);
  const rules = rulesFor(grid, req, day);
  const prechecks = operator
    ? lookupRoutes(grid, req, (keys) => evidenceAt(keys, grid, day), applicable, day)
    : [];
  const indicators = operator
    ? (grid.indicators ?? []).filter(
        (f) =>
          f.operator === operator.id &&
          (!f.projects.length || f.projects.includes(req.project)) &&
          (f.direction === 'unknown' || directionsOf(req).includes(f.direction)),
      )
    : [];
  const allocations = capacity.filter((c) => c.context === 'allocation');
  const zeroRound =
    ['fixed', 'flexible'].every((kind) => allocations.some((c) => c.record.availability === kind)) &&
    allocations.every(
      (c) =>
        c.record.value === 0 &&
        c.record.process === allocations[0].record.process &&
        c.record.unit === allocations[0].record.unit,
    )
      ? allocations
      : [];
  const holds = applicable.filter((x) => x.phase === 'hold');
  const held = holds.some((x) => x.fit === 'possible' && x.proof.current);
  const pending = pendingDirections(req, applicable);
  // Surface the unavailable half of a two-way connection before a routine route.
  if (pending.length) {
    const blocked = (p) => pending.some((dir) => matchesDirection(p, dir));
    applicable.sort((a, b) => Number(blocked(b)) - Number(blocked(a)));
  }
  const tasks = openInputs(req);
  const charging = chargePointStep(req, rules);
  if (charging) tasks.push(charging.task);
  const feedCheck = assessFeed(req, rules);
  if (feedCheck) tasks.push(feedCheck.task);
  const locality = localEvidence(operator, req, grid, day);
  if (locality) tasks.unshift(locality.task);
  const referral = reviewReferral(
    applicable.find((p) => p.profile.referral),
    req,
    grid,
    locality,
  );
  if (referral && referral.state !== 'below') tasks.push(referral.task);
  // A transfer between operator levels can also explain why the selected
  // application route was excluded. Keep both pieces of evidence available.
  const owner = procedures.find(
    (q) =>
      q.transfer &&
      q.profile.method === 'application' &&
      q.profile.eligibility.changes.includes(req.change) &&
      (q.fit !== 'outside' || q.transfer.state !== 'inside'),
  );
  const transfer = owner && {
    ...owner.transfer,
    canAddress:
      owner.transfer.canAddress && owner.proof.current && owner.fit === 'possible' && req.level !== 'auto',
    current: owner.proof.current,
    sources: owner.profile.eligibility.handoff ? ['eg-bess', 'vse-bess'] : ['vse-hold'],
  };
  if (transfer?.state === 'inside' && !transfer.canAddress)
    transfer.summary = 'Antragsweg und Voraussetzungen bestätigen.';
  if (transfer && !transfer.current) {
    transfer.summary = 'Verfahrensstand und Zuständigkeit erneut bestätigen.';
    transfer.note = 'Der nächste Prüftermin für mindestens einen Beleg ist erreicht.';
    transfer.route = null;
    transfer.other = null;
  }
  if (transfer && !transfer.canAddress)
    tasks.push('Zuständigkeit klären. ' + transfer.summary + ' ' + transfer.note);
  for (const direction of pending)
    tasks.push(
      (direction === 'draw' ? 'Bezug' : 'Einspeisung') +
        ' · Nächstes Antragsfenster und zu verteilende Leistung beim Betreiber bestätigen lassen.',
    );
  if (holds.length)
    tasks.push('Aktuelle Reservierungslage vor kostenpflichtigen Schritten beim Betreiber klären.');
  if (operator) {
    if (grid.actors?.some((a) => a.id === operator.mastr && a.closed === true))
      tasks.push(
        'Geschlossenes Verteilernetz. Objektzuordnung und Zugang beim Betreiber separat bestätigen.',
      );
    if (req.operatorBasis !== 'verified')
      tasks.push('Zuständigkeit für den konkreten Netzpunkt beim Betreiber bestätigen.');
    if (req.level !== 'auto' && !operator.levels.includes(req.level))
      tasks.push('Für die gewählte Spannungsebene fehlt ein passendes Betreiberprofil.');
    if (!applicable.length && operator.id === 'obn' && ['lv', 'mv'].includes(req.level) &&
        (req.project === 'storage' || (req.direction !== 'draw' && ['solar', 'wind', 'generation'].includes(req.project)))) {
      const basis = req.project === 'storage' ? convert(req.ratedPower, req.ratedUnit, 'kW') : req.maxActiveKW;
      if (basis != null && (basis >= 135) !== (req.level === 'mv'))
        tasks.push('Leistung und Netzebene fallen in unterschiedliche Anmeldewege. Ab 135 kW nennt Oberhausen im Standardverfahren E.1 und E.8 für Mittelspannung. Den Sonderfall im Einspeiserportal klären.');
    }
    if (!applicable.length)
      tasks.push(
        'Bei diesem Betreiber ist für den Bedarf kein passender Ablauf belegt. Individuelle Anfrage klären.',
      );
    for (const p of applicable) {
      tasks.push(...p.missing);
      if (p.profile.mainzReview && p.proof.current && p.phase === 'guide' && !p.blocked)
        tasks.push(p.profile.mainzReview.notice);
      if (requiresHour(p))
        tasks.push('Die Antragsfrist endet heute. Uhrzeit und Annahme der Unterlagen vorab bestätigen.');
      if (!p.proof.current) tasks.push('Verfahrensstand beim Betreiber erneut prüfen.');
    }
    for (const direction of directionsOf(req)) {
      if (!applicable.some((p) => ['either', direction].includes(p.profile.eligibility.direction)))
        tasks.push(
          (direction === 'draw' ? 'Bezugsweg' : 'Einspeiseweg') + ' separat beim Betreiber klären.',
        );
    }
  } else if (explicitOperator(req)) tasks.push('Netzbetreiber im aktuellen Datenstand nicht erfasst.');
  if (req.targetDate && req.targetDate < day)
    tasks.push('Der gewählte Zieltermin ist bereits verstrichen.');
  const maintenance = applicable.find((p) => p.phase === 'maintenance');
  const interruption = maintenance
    ? maintenance.proof.current
      ? 'Wartung angekündigt. Anmeldung und Bearbeitung im Netzportal sind für diesen Zeitraum ausgesetzt. Den Portalstatus prüfen.'
      : 'Die Wiederaufnahme nach der Portalwartung ist noch zu bestätigen. Zuerst den Portalstatus prüfen.'
    : null;
  if (interruption) tasks.unshift(interruption);
  const quote = quoteBKZ(req, grid.tariffs, grid.sources);
  const quoteProof = quote.tariff ? evidenceAt(quote.evidence ?? [quote.tariff.source], grid, day) : null;
  if (quoteProof && !quoteProof.current) tasks.push('Stand und Gültigkeit des Preisblatts erneut prüfen.');
  const quoteResult =
    quoteProof && !quoteProof.current && (quote.net !== null || quote.lowVoltage)
      ? {
          ...quote,
          status: 'review',
          net: null,
          lowVoltage: null,
          message:
            'Die nächste Prüfung des Preisblatts steht an. Aktuellen Stand beim Betreiber bestätigen.',
        }
      : quote;
  const upcoming = applicable
    .flatMap((p) => p.next.map((event) => ({ event, profile: p.profile, fit: p.fit, proof: p.proof })))
    .sort((a, b) =>
      (a.event.date + (a.event.time ?? '')).localeCompare(b.event.date + (b.event.time ?? '')),
    );
  // A later potential round is not evidence that the current application qualifies.
  const currentRound = applicable.find((p) => p.phase === 'open' && !p.blocked && p.profile.id === 'hh-fair');
  const roundNote = !currentRound
    ? ''
    : !currentRound.proof.current
      ? 'Aktuelle Teilnahmebedingungen für diese Runde bei Hamburger Energienetze prüfen.'
      : currentRound.fit === 'clarify'
        ? currentRound.missing[0]
        : hamburgPriority(currentRound.profile, req)
          ? 'Eigene Rangfolge nach Planungsreife laut Ihrer Angabe zum Vorrang. Die Zuteilung bleibt offen.'
          : '';
  const message =
    locality && !locality.canAddress
      ? locality.task
      : transfer && !transfer.canAddress
        ? transfer.summary
        : holds.length
          ? held
            ? 'Für dieses Profil hat der Betreiber neue Reservierungen ausgesetzt. Den aktuellen Stand vor der Antragstellung prüfen.'
            : 'Ein möglicher Reservierungsstopp muss für dieses Vorhaben aktuell geprüft werden.'
          : zeroRound.length
            ? `Der Betreiber weist für die reguläre Zuteilung in dieser Runde jeweils 0 ${zeroRound[0].record.unit} feste und flexible Leistung aus. Andere Anschlusswege klären.`
            : !operator
              ? 'Zuerst die Zuständigkeit für diesen Netzpunkt klären.'
              : !applicable.length
                ? 'Der Weg zur Antragstellung ist für diesen Bedarf noch offen.'
                : interruption
                  ? interruption
                  : pending.length
                    ? req.direction === 'both' && pending.length === 1
                      ? (pending[0] === 'draw' ? 'Für den Bezug' : 'Für die Einspeisung') +
                        ' ist kein neuer Antragszeitraum belegt. Beide Leistungsrichtungen getrennt klären.'
                      : 'Ein neuer Antragszeitraum ist bislang nicht belegt.'
                    : roundNote ||
                      (applicable.some((x) => x.phase !== 'future' && x.fit === 'possible' && x.proof.current)
                        ? 'Passender Verfahrenshinweis. Netzpunkt und Leistung beim Betreiber prüfen lassen.'
                        : 'Voraussetzungen und aktuellen Verfahrensstand prüfen.');
  const result = {
    req,
    operator,
    project,
    day,
    procedures,
    applicable,
    rules,
    capacity,
    indicators,
    prechecks,
    quote: quoteResult,
    upcoming,
    zeroRound,
    holds,
    held,
    pending,
    charging,
    feedCheck,
    locality,
    referral,
    transfer: transfer ?? null,
    pointCapacity: null,
    completionDate: null,
    tasks: [...new Set(tasks)],
    message,
  };
  if (
    context ||
    locality?.excluded ||
    (operator && req.level !== 'auto' && !operator.levels.includes(req.level))
  )
    applyLocationCheck(result, context?.state ?? null);
  // The regional service provider varies with the address. Keep the area
  // lookup available, but never direct a partial area to the filing portal.
  if ((operator?.id === 'rng' || operator?.id === 'evc' || operator?.localities?.outsideOperator) &&
      !result.outOfArea && !result.levelConflict && !locality?.canAddress) {
    for (const route of result.applicable) {
      route.withinWindow = false;
      route.blocked = true;
      route.fit = 'clarify';
      route.missing.unshift(locality?.task || 'Zuständigkeit am Anschlussort klären.');
    }
    result.quote = { net: null, status: 'area', message: 'Zuerst den Ort und die Zuständigkeit für den Stromanschluss klären.' };
  }
  result.mapYears = mapYearsFor(grid, result, (ids) => evidenceAt(ids, grid, day));
  result.injection = injectionFor(result, (ids) => evidenceAt(ids, grid, day));
  result.checklist = checklistFor(result, (ids) => evidenceAt(ids, grid, day));
  result.areaNotice = areaNotice(result, (ids) => evidenceAt(ids, grid, day),grid.sources);
  const warnings = [result.areaNotice, result.injection, result.checklist].filter(Boolean);
  result.routeGate = warnings.find((x) => x.blocked) ?? null;
  result.tasks.unshift(...warnings.map((x) => x.task));
  if (result.routeGate) {
    // Do not open the portal for just the draw half of a joint request.
    const hint = result.routeGate;
    result.message = hint.title + '. ' + (hint.explanation ? hint.explanation + ' ' : '') + hint.task;
    for (const route of result.applicable) {
      route.fit = 'clarify';
      route.withinWindow = false;
      route.blocked = true;
      route.routeGate = hint === result.areaNotice ? 'Einzelfall prüfen' : hint === result.injection ? 'Netzpunkt klären' : 'Antragsweg klären';
      route.missing.unshift(hint.title + '.');
    }
    if (result.checklist) {
      result.quote = {
        net: null,
        status: 'scope',
        message: result.checklist.title + '. ' + result.checklist.task,
      };
    }
  }
  const study = studyQuote(result, (ids) => evidenceAt(ids, grid, day));
  if (study) {
    result.quote = study;
    result.tasks.push(study.message);
  }
  result.works = contextWorks(grid, result);
  const leipzig=leipzigExample(result);
  if (leipzig) result.tasks.push(leipzig.task);
  result.advance = advanceFor(result, (ids) => evidenceAt(ids, grid, day));
  if (result.advance) result.tasks.push(result.advance.task);
  result.timePlan = timePlan(grid, result, (ids) => evidenceAt(ids, grid, day));
  if (result.timePlan) result.tasks.push(result.timePlan.task);
  if (
    result.rules.some(({ rule }) => rule.id === 'kraft-50h') &&
    convert(req.ratedPower, req.ratedUnit, 'MW') === 100
  )
    result.tasks.unshift(
      'Bei genau 100 MW Erzeugernennleistung die abweichende Formulierung von 50Hertz zum Verfahren schriftlich klären.',
    );
  return result;
}
// Avoid silently choosing the first of several unresolved alternatives.
export function procedureLead(r) {
  if (r.outOfArea || r.levelConflict) return { entry: null, title: 'Zuordnung offen', ambiguous: false };
  if (r.routeGate) return { entry: null, title: r.routeGate.title, ambiguous: false };
  const parallel =
    r.req.direction === 'both' &&
    ['draw', 'feed'].every((dir) => r.applicable.some((q) => q.profile.eligibility.direction === dir));
  const live = r.applicable.filter((q) => !waitingForIntake(q));
  if (r.pending?.length && live.length) {
    const waiting = r.applicable.find(
      (q) => waitingForIntake(q) && r.pending.some((dir) => matchesDirection(q, dir)),
    );
    if (waiting)
      return {
        entry: waiting,
        parallel,
        ambiguous: true,
        title:
          r.pending[0] === 'draw'
            ? 'Antragszeitraum für Bezug unbestätigt'
            : 'Antragszeitraum für Einspeisung unbestätigt',
      };
  }
  const active = live.some((p) => p.phase === 'open') ? live.filter((p) => p.phase !== 'future') : live;
  const options = active.length ? active : r.applicable;
  const possible = options.filter((p) => p.fit === 'possible');
  const focus = possible.length ? possible : options;
  const multiple = focus.length > 1 && !r.holds.length && !r.zeroRound.length;
  const entry = r.holds[0] ?? focus[0] ?? null;
  const title = multiple
    ? focus.length + ' Verfahrenswege prüfen'
    : entry?.profile.title || 'Individuell klären';
  return { entry, title, parallel, ambiguous: multiple };
}
const groupRank = { checkFirst: 0, clarify: 1, follow: 2, alternative: 3, unmatched: 4 };
export function compareOperators(grid, input, { state = null, now = new Date() } = {}) {
  const req = normalizeProject(input, now);
  const closed = new Set((grid.actors ?? []).filter((a) => a.closed === true).map((a) => a.id));
  return grid.operators
    .filter((op) => !closed.has(op.mastr))
    .filter((op) => !state || op.states.includes(state))
    .filter((op) => req.level === 'auto' || op.levels.includes(req.level))
    .map((op) => {
      const result = evaluate(grid, candidateRequest(req, op.id), now, { state });
      const p = result.applicable;
      let group = 'clarify',
        why = 'Voraussetzungen oder Aktualität prüfen.';
      if (result.outOfArea || (result.locality && !result.locality.canAddress)) {
        group = result.outOfArea ? 'unmatched' : 'clarify';
        why = result.message;
      } else if (result.routeGate) {
        group = result.injection?.state === 'higher' ? 'alternative' : 'clarify';
        why = result.routeGate.title;
      } else if (!p.length) {
        group = 'unmatched';
        why = result.prechecks.length
          ? 'Nur Vorabinformation. Antrag gesondert klären.'
          : 'Kein passendes Verfahren im geprüften Ausschnitt.';
      } else if (result.holds.length) {
        group = result.held ? 'alternative' : 'clarify';
        why = result.message;
      } else if (result.zeroRound.length) {
        group = 'alternative';
        why = 'In dieser Runde ist die reguläre Vergabemenge null.';
      } else if (result.pending.length) {
        group = 'follow';
        why = result.message;
      } else if (
        directionsOf(result.req).every((direction) =>
          p.some(
            (x) =>
              matchesDirection(x, direction) &&
              x.fit === 'possible' &&
              x.proof.current &&
              ['open', 'guide'].includes(x.phase) &&
              !x.intakeDependent &&
              !requiresHour(x),
          ),
        )
      ) {
        group = 'checkFirst';
        why = 'Ein passender Prüfweg ist belegt. Die Leistung ist offen.';
      }
      return { op, group, why, result };
    })
    .sort((a, b) => groupRank[a.group] - groupRank[b.group] || a.op.name.localeCompare(b.op.name, 'de'));
}
