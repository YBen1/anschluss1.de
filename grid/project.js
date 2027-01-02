import { previousMainz } from './mainz.js';
import {
  convert,
  LEVELS,
  BILLING,
  positive,
  MIN_DATE,
  validDay,
  planningDay,
  powerAt,
  pairedUnit,
} from './power.js';

export const PROJECT_TYPES = {
  storage: 'Batteriespeicher',
  datacenter: 'Rechenzentrum',
  industry: 'Industrie',
  commercial: 'Gewerbeimmobilie',
  charging: 'Ladepark',
  solar: 'PV-Freifläche',
  wind: 'Windpark',
  electrolyser: 'Elektrolyseur',
  heat: 'Großwärmepumpe',
  mixed: 'Mischanlage',
  generation: 'Weitere Erzeugung',
};
export const DIRECTIONS = { draw: 'Bezug', feed: 'Einspeisung', both: 'Bezug und Einspeisung' };
export const UNITS = ['MW', 'kW', 'MVA', 'kVA'];
export const BASES = ['selected', 'directory', 'verified'];
const numberFormats = new Map();
export function number(x, precision = 6) {
  let formatter = numberFormats.get(precision);
  if (!formatter) {
    formatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: precision });
    if (Number.isInteger(precision) && precision >= 0 && precision <= 10)
      numberFormats.set(precision, formatter);
  }
  return formatter.format(x);
}
export const directionsOf = (req) => (req.direction === 'both' ? ['draw', 'feed'] : [req.direction]);
export const explicitOperator = (req) => BASES.includes(req.operatorBasis) && Boolean(req.operator);
export const formatDay = (day) => (validDay(day) ? day.split('-').reverse().join('.') : 'offen');
const empty = (v) => v == null || v === '';
function pick(value, options, initial, label) {
  const v = empty(value) ? initial : value;
  if (!options.includes(v)) throw Error('Bitte ' + label + ' prüfen.');
  return v;
}
function measurement(value, unit, label, optional = false) {
  if (empty(value) && optional) return null;
  const n = positive(value);
  if (n === null || !UNITS.includes(unit) || n > (unit.startsWith('k') ? 1e6 : 1000))
    throw Error(
      label +
        ' größer als 0 und höchstens 1.000 MW bzw. MVA angeben. Bis zu sechs Nachkommastellen sind möglich.',
    );
  return n;
}
function months(v, label) {
  if (empty(v)) return null;
  const n = positive(v);
  if (!Number.isInteger(n) || n > 1200)
    throw Error(label + ' in ganzen Monaten zwischen 1 und 1.200 angeben.');
  return n;
}
// A confirmed zero is distinct from an unknown share of the existing contract.
function agreedSinceStart(raw, operator, change, direction, existing, existingUnit) {
  if (operator !== 'wwn' || change !== 'increase' || direction === 'feed' || empty(raw.agreedSinceMW))
    return null;
  const n = raw.agreedSinceMW;
  const zero =
    (typeof n === 'number' || typeof n === 'string') && /^0+(?:[,.]0{1,6})?$/.test(String(n).trim());
  const amount = zero ? 0 : positive(n);
  if (amount === null || amount > 1000)
    throw Object.assign(
      Error('Seit Verfahrensbeginn vereinbarte Bezugsleistung zwischen 0 und 1.000 MW angeben.'),
      { field: 'agreedSinceMW' },
    );
  // Do not infer kW from kVA. An active component cannot exceed the contract in either measure.
  const upper =
    existing === null ? null : convert(existing, existingUnit, existingUnit.endsWith('VA') ? 'MVA' : 'MW');
  if (upper !== null && amount > upper + 1e-10)
    throw Object.assign(
      Error(
        'Der seit Verfahrensbeginn vereinbarte Teil kann den gesamten bisherigen Bezug nicht überschreiten.',
      ),
      { field: 'agreedSinceMW' },
    );
  return amount;
}

// Reference dates here are already documented facts. A project target date is not a substitute.
function feedFacts(raw, project, direction, now) {
  const applies = ['wind', 'solar'].includes(project) && direction !== 'draw';
  const wind = applies && project === 'wind';
  const windSite = wind
    ? pick(raw.windSite, ['unknown', 'land', 'sea'], 'unknown', 'den Windstandort')
    : 'unknown';
  const active = applies && (!wind || windSite === 'land');
  const date = (key, label) => {
    const d = raw[key];
    if (!active || empty(d)) return null;
    if (!validDay(d) || d > planningDay(now) || d < '1900-01-01')
      throw Object.assign(
        Error(
          label + ' als belegtes Datum bis heute eintragen. Geplante Termine gehören zum Wunschtermin.',
        ),
        { field: key },
      );
    return d;
  };
  const rotorArea = wind && active && !empty(raw.rotorArea) ? positive(raw.rotorArea) : null;
  if (wind && active && !empty(raw.rotorArea) && (rotorArea === null || rotorArea > 10000000))
    throw Object.assign(
      Error('Rotorfläche aller Anlagen in m² prüfen. Maximal 10.000.000 m² pro Berechnung.'),
      { field: 'rotorArea' },
    );
  return {
    windSite,
    rotorArea,
    feedArea: active
      ? pick(
          raw.feedArea,
          ['unknown', 'ordinary', 'limited', 'expired'],
          'unknown',
          'die Gebietsausweisung am Netzpunkt',
        )
      : 'unknown',
    permitDate: wind ? date('permitDate', 'BImSchG-Genehmigung') : null,
    awardBidDate: date('awardBidDate', 'Gebotstermin des wirksamen Zuschlags'),
    operationDate: date('operationDate', 'Inbetriebnahme'),
  };
}

export function saxonInverter(operator, project, level) {
  return (
    project === 'storage' &&
    ((operator === 'sdd' && level === 'mv') || (operator === 'sos' && ['mv', 'hv'].includes(level)))
  );
}

// The operator publishes separate criteria for registration and for
// reserving injection. The nameplate and the grid limit are independent.
export function saxonFormRoute(q) {
  if (!saxonInverter(q.operator, q.project, q.level)) return null;
  if (!Number.isFinite(q.generatorKW) || q.generatorKW <= 0) return 'missing';
  return q.generatorKW > 135 ? 'large' : 'clarify';
}

export function normalizeProject(raw, now = new Date()) {
  if (!raw || typeof raw !== 'object') throw Error('Projektangaben fehlen.');
  const legacy = raw.power === undefined && raw.unit === undefined;
  const unit = legacy ? 'MW' : pick(raw.unit, UNITS, null, 'die Leistungseinheit');
  const power = measurement(legacy ? raw.mw : raw.power, unit, 'Leistung');
  // Only for the same, explicitly specified draw. Never infer a power factor or use a nameplate rating.
  const secondUnit = pairedUnit(unit);
  const pairedPower =
    raw.direction === 'feed' ? null : measurement(raw.pairedPower, secondUnit, 'Zweite Bezugsangabe', true);
  if (pairedPower !== null) {
    if (raw.pairedUnit !== secondUnit)
      throw Object.assign(Error('Zweite Bezugsangabe in ' + secondUnit + ' prüfen.'), {
        field: 'pairedPower',
      });
    const [active, apparent] = unit.endsWith('VA') ? [pairedPower, power] : [power, pairedPower];
    if (active > apparent)
      throw Object.assign(
        Error('Die Wirkleistung überschreitet die Scheinleistung. Beide Bestellwerte prüfen.'),
        { field: 'pairedPower' },
      );
  }
  const mw = convert(power, unit, 'MW') ?? convert(pairedPower, secondUnit, 'MW');
  if (raw.mw != null && (mw === null || !Number.isFinite(raw.mw) || Math.abs(mw - raw.mw) > 1e-10))
    throw Error('Die Angaben zur Wirkleistung widersprechen einander.');
  const project = pick(raw.project, Object.keys(PROJECT_TYPES), null, 'die Projektart');
  const direction = pick(raw.direction, Object.keys(DIRECTIONS), null, 'die Energierichtung');
  const level = pick(raw.level, ['auto', ...Object.keys(LEVELS)], null, 'die Spannungsebene');
  const redundancy = pick(raw.redundancy, ['single', 'n1'], null, 'die Versorgung');
  const change = pick(raw.change, ['new', 'increase'], 'new', 'den Anschlusstyp');
  const feedUnit = pick(raw.feedUnit, UNITS, unit, 'die Einheit der Einspeisung');
  const feedPower =
    direction === 'both' ? measurement(raw.feedPower, feedUnit, 'Einspeiseleistung', true) : null;
  const existingUnit = pick(raw.existingUnit, UNITS, unit, 'die Einheit des Bestands');
  const existing =
    change === 'increase' && direction !== 'feed'
      ? measurement(raw.existing, existingUnit, 'Bisheriger Bezug', true)
      : null;
  const ratedUnit = pick(raw.ratedUnit, ['MW', 'kW'], 'MW', 'die Einheit der Nennleistung');
  const ratedPower = measurement(raw.ratedPower, ratedUnit, 'Maßgebliche Anlagenleistung', true);
  const hasStorage = ['storage', 'mixed'].includes(project);
  const energyMWh = hasStorage && !empty(raw.energyMWh) ? positive(raw.energyMWh) : null;
  if (hasStorage && !empty(raw.energyMWh) && energyMWh === null)
    throw Error('Kapazität in MWh als positive Zahl angeben.');
  const service = pick(
    raw.service,
    ['unknown', 'ordinary', 'granted'],
    'unknown',
    'die Einstufung zur Daseinsvorsorge',
  );
  const storage =
    hasStorage || ['solar', 'wind'].includes(project)
      ? pick(raw.storage, ['unknown', 'grid', 'green'], 'unknown', 'die Ladestromquelle')
      : 'unknown';
  const duration = pick(
    raw.duration,
    ['unknown', 'permanent', 'temporary'],
    'unknown',
    'die Anschlussdauer',
  );
  const durationMonths = duration === 'temporary' ? months(raw.durationMonths, 'Befristung') : null;
  const horizonMonths = months(raw.horizonMonths, 'Zeit bis zur Inbetriebnahme');
  const combined = pick(raw.combined, ['unknown', 'yes', 'no'], 'unknown', 'den gemeinsamen Netzpunkt');
  const aggregate = pick(
    raw.aggregate,
    ['unknown', 'yes', 'no'],
    'unknown',
    'die zusammengefasste Leistung',
  );
  const support = pick(
    raw.support,
    ['unknown', 'yes', 'no'],
    'unknown',
    'die Einordnung nach EEG oder KWKG',
  );
  const operator =
    typeof raw.operator === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(raw.operator)
      ? raw.operator
      : null;
  const operatorBasis = operator && BASES.includes(raw.operatorBasis) ? raw.operatorBasis : null;
  const works =
    operator === 'ewm' && change === 'increase' && direction !== 'feed' && level === 'mv'
      ? pick(raw.works, ['unknown', 'yes', 'no'], 'unknown', 'die bauliche Erweiterung')
      : 'unknown';
  const maxActiveKW =
    ((operator === 'ewm' && change === 'new') || operator === 'obn') &&
    direction !== 'draw' &&
    ['solar', 'wind', 'generation'].includes(project)
      ? measurement(raw.maxActiveKW, 'kW', 'Maximale Wirkleistung der Erzeugungsanlage', true)
      : null;
  const generatorKW =
    (operator === 'eg' &&
      direction !== 'draw' &&
      ['solar', 'wind', 'storage', 'generation'].includes(project)) ||
    saxonInverter(operator, project, level)
      ? measurement(raw.generatorKW, 'kW', 'Wirkleistung des neuen Generators oder Wechselrichters', true)
      : null;
  const agreedSinceMW = agreedSinceStart(raw, operator, change, direction, existing, existingUnit);
  const berlinSetup =
    operator === 'ber' && level === 'mv' && change === 'new' && direction !== 'feed'
      ? pick(
          raw.berlinSetup,
          ['unknown', 'ringOne', 'ringMany', 'other'],
          'unknown',
          'das Berliner Anschlusskonzept',
        )
      : null;
  const mdRoute =
    operator === 'md' &&
    level === 'lv' &&
    change === 'new' &&
    (project === 'storage' || (direction !== 'draw' && ['solar', 'wind', 'generation'].includes(project)))
      ? pick(raw.mdRoute, ['standard', 'simple'], 'standard', 'den Anmeldeweg in Magdeburg')
      : null;
  const priorAllocation =
    operator === 'nrm'
      ? pick(
          raw.priorAllocation,
          ['unknown', 'yes', 'no'],
          'unknown',
          'eine frühere Bewerbung derselben Liegenschaft',
        )
      : 'unknown';
  const billing = pick(raw.billing, ['auto', ...Object.keys(BILLING)], 'auto', 'die Abrechnungsebene');
  const priceYear = empty(raw.priceYear) ? Number(planningDay(now).slice(0, 4)) : Number(raw.priceYear);
  if (!Number.isSafeInteger(priceYear) || priceYear < 2027 || priceYear > 9999)
    throw Error('Bitte ein Preisjahr ab 2027 angeben.');
  const targetDate = empty(raw.targetDate) ? null : raw.targetDate;
  if (targetDate && (!validDay(targetDate) || targetDate < MIN_DATE))
    throw Error('Gewünschter Termin muss ein Datum ab dem 01.01.2027 sein.');
  // The installer can work on a different date from commissioning. Only the former
  // is the reference date for local instructions about when to file before installation.
  const bernauPV =
    operator === 'beu' && project === 'solar' && level === 'lv' && direction === 'feed' && change === 'new';
  const installationDate = bernauPV && !empty(raw.installationDate) ? raw.installationDate : null;
  if (installationDate && (!validDay(installationDate) || installationDate < MIN_DATE))
    throw Error('Bitte für die Installation ein Datum ab dem 01.01.2027 angeben.');
  if (installationDate && targetDate && installationDate > targetDate)
    throw Error('Die Installation liegt nach der gewünschten Inbetriebnahme. Bitte beide Termine prüfen.');
  const req = {
    ...(installationDate ? { installationDate } : {}),
    ...(mdRoute ? { mdRoute } : {}),
    ...(berlinSetup ? { berlinSetup } : {}),
    ...feedFacts(raw, project, direction, now),
    power,
    unit,
    pairedPower,
    pairedUnit: secondUnit,
    mw,
    direction,
    project,
    level,
    redundancy,
    change,
    feedPower,
    feedUnit,
    existing,
    existingUnit,
    ratedPower,
    ratedUnit,
    generatorKW,
    works,
    maxActiveKW,
    energyMWh,
    chargingKVA:
      project === 'charging' && level === 'lv' && direction !== 'feed'
        ? measurement(raw.chargingKVA, 'kVA', 'Summenbemessungsleistung der Ladeeinrichtungen', true)
        : null,
    service,
    storage,
    duration,
    durationMonths,
    horizonMonths,
    combined,
    aggregate,
    support,
    operator,
    operatorBasis,
    locality:
      operatorBasis &&
      typeof raw.locality === 'string' &&
      raw.locality.startsWith(operator + ':') &&
      /^[a-z0-9-]+:[a-z][a-z0-9-]{0,40}$/.test(raw.locality)
        ? raw.locality
        : '',
    priorAllocation,
    agreedSinceMW,
    priorRequestMW: previousMainz(raw, operator, direction, level),
    billing,
    priceYear,
    targetDate,
  };
  if (
    (change === 'increase' && powerAt(req, 'MW', 'total') > 1000) ||
    (change === 'increase' && powerAt(req, 'MVA', 'total') > 1000)
  )
    throw Error('Gesamtbezug höchstens 1.000 MW bzw. MVA. Größere Projekte erfordern eine Einzelprüfung.');
  return req;
}
export function projectLabel(req) {
  const { power, unit, direction, feedPower, feedUnit, energyMWh, change } = req;
  const stated =
    number(power) +
    ' ' +
    unit +
    (req.pairedPower ? ' und ' + number(req.pairedPower) + ' ' + req.pairedUnit : '');
  const parts = [stated + ' ' + (direction === 'feed' ? 'Einspeisung' : 'Bezug')];
  if (direction === 'both')
    parts.push(feedPower ? number(feedPower) + ' ' + feedUnit + ' Einspeisung' : 'Einspeisung offen');
  if (energyMWh) parts.push(number(energyMWh) + ' MWh');
  return (change === 'increase' ? 'Zusätzlich · ' : '') + parts.join(' · ');
}
export function openInputs(req) {
  const todo = [];
  if (!explicitOperator(req)) todo.push('Netzbetreiber für den Standort und die Netzebene bestimmen.');
  if (req.level === 'auto')
    todo.push('Anschlussebene beim Betreiber klären. Der Kartenfilter bestimmt keine Zuständigkeit.');
  if (req.direction === 'both' && req.feedPower === null)
    todo.push('Höchste Einspeiseleistung am Netzpunkt ergänzen.');
  if (req.direction !== 'feed' && req.change === 'increase' && req.existing === null)
    todo.push('Vertraglich vereinbarten Bezug vor der Erhöhung prüfen.');
  if (req.existing !== null && powerAt(req, req.existingUnit, 'total') === null)
    todo.push('Bisherigen und zusätzlichen Bezug in vergleichbaren Einheiten erfragen.');
  if (req.project === 'storage' || req.project === 'mixed') {
    if (!req.energyMWh) todo.push('Nutzbare Speicherkapazität in MWh klären.');
    if (req.storage === 'unknown')
      todo.push('Netzladung oder ausschließliche Ladung aus erneuerbarer Erzeugung angeben.');
    if (req.direction !== 'both') todo.push('Speicherbetrieb für Bezug und Einspeisung getrennt darlegen.');
    if (req.storage === 'green' && req.direction !== 'feed')
      todo.push(
        'Öffentlichen Bezug von Hilfsenergie und Beladung abgrenzen. Einstufung bestätigen lassen.',
      );
  }
  if (req.redundancy === 'n1') todo.push('Zweiten unabhängigen Netzpfad und Mehrkosten prüfen.');
  return todo;
}

// The applicant may switch after reviewing a source. The hit itself does
// not confirm a connection point or the supplying company's identity.
export function districtTarget(op, grid, level, day) {
  const area = op?.localities,
    source = grid?.sources?.[area?.source];
  if (
    !area?.outsideOperator ||
    !validDay(area.through) ||
    !validDay(day) ||
    day > area.through ||
    !source ||
    source.policy !== 'manual' ||
    !validDay(source.checked) ||
    source.checked > day ||
    !validDay(source.reviewOn) ||
    day >= source.reviewOn ||
    !op.sources.includes(area.source) ||
    !['auto', 'mv', 'lv'].includes(level)
  )
    return null;
  const target = grid.operators.find((row) => row.id === area.outsideOperator);
  if (
    !target ||
    target.id === op.id ||
    target.role !== 'vnb' ||
    !target.states.some((s) => op.states.includes(s)) ||
    (level !== 'auto' && (!target.levels.includes(level) || !op.levels.includes(level)))
  )
    return null;
  return { id: target.id, name: target.name, source: area.source, through: area.through };
}
