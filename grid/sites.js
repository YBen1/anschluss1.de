import { normalizeProject, explicitOperator, projectLabel, PROJECT_TYPES } from './project.js';
import { evaluate } from './decision.js';
import { LEVELS } from './power.js';

export const SITE_LIMIT = 6;
const point = (x) =>
  x && Number.isFinite(x.lat) && Number.isFinite(x.lon) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180;
const name = (value) => (typeof value === 'string' ? value.trim().slice(0, 100) : '');

// Do not transfer a checklist from a point to a different plot at the same centre.
export function geometryKey(site) {
  const p = site.parcel;
  const parcels = p
    ? (p.parcels?.length ? p.parcels : [p]).map((x) => [
        x.source ?? '',
        x.reference ?? '',
        x.district ?? '',
        x.section ?? '',
        x.number ?? '',
      ])
    : [];
  return [site.lat, site.lon, parcels, (site.polygon ?? []).map((x) => [x.lat, x.lon])];
}
export function siteTaskKey(version, site, req) {
  return JSON.stringify([version, geometryKey(site), req]);
}
// Adjacent plots, and different outlines drawn around the same point, can have different rights.
export function sameSite(a, b) {
  if (!point(a) || !point(b) || a.lat !== b.lat || a.lon !== b.lon) return false;
  return JSON.stringify(geometryKey(a)) === JSON.stringify(geometryKey(b));
}

export function physicalSite(site) {
  if (!point(site)) throw Error('Standortkoordinaten fehlen.');
  return {
    lat: site.lat,
    lon: site.lon,
    name: name(site.name),
    polygon: structuredClone(site.polygon ?? null),
    parcel: structuredClone(site.parcel ?? null),
  };
}

// Local data must not be able to assert that an operator verified a site.
function asLocalRequest(values) {
  const req = normalizeProject(values);
  if (!explicitOperator(req))
    return {
      ...req,
      operator: null,
      operatorBasis: null,
      locality: '',
      billing: 'auto',
      priorAllocation: 'unknown',
      agreedSinceMW: null,
      priorRequestMW: null,
      generatorKW: null,
      works: 'unknown',
      maxActiveKW: null,
    };
  return { ...req, operatorBasis: req.operatorBasis === 'directory' ? 'directory' : 'selected' };
}
const hasRevision = (v) => Number.isSafeInteger(v) && v > 0;
const safeId = (s) => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,88}$/.test(s);

// Old saved points lacked an operator. Keep their geometry, never attach the last one's assumptions.
export function restoreSites(raw, inArea, uuid = () => crypto.randomUUID()) {
  const result = [],
    keys = new Set();
  if (!Array.isArray(raw)) return result;
  for (const original of raw) {
    if (result.length >= SITE_LIMIT) break;
    if (!point(original) || !inArea(original)) continue;
    if (original.polygon && (!Array.isArray(original.polygon) || !original.polygon.every(point))) continue;
    let req = null;
    if (original.input) {
      try {
        req = asLocalRequest(original.input);
      } catch {
        /* Retain the location and disclose that inputs need review. */
      }
    }
    const id = safeId(original.id) && !keys.has(original.id) ? original.id : uuid();
    if (!safeId(id) || keys.has(id)) continue;
    keys.add(id);
    result.push({
      ...physicalSite(original),
      id,
      input: req,
      name: name(original.name) || 'Standort ' + (result.length + 1),
      savedVersion: hasRevision(original.savedVersion) ? original.savedVersion : null,
    });
  }
  return result;
}
export function saveForComparison(saved, site, input, version, uuid = () => crypto.randomUUID()) {
  const current = physicalSite(site);
  const existing = saved.findIndex((x) => sameSite(current, x));
  if (existing < 0 && saved.length >= SITE_LIMIT)
    throw Error('Bis zu sechs Standorte sind möglich. Bitte zuerst einen entfernen.');
  const index = existing < 0 ? saved.length : existing;
  const result = saved.slice();
  const item = {
    ...current,
    id: result[index]?.id ?? uuid(),
    name: current.name || result[index]?.name || 'Standort ' + (index + 1),
    input: asLocalRequest(input),
    savedVersion: hasRevision(version) ? version : null,
  };
  if (!safeId(item.id) || saved.some((s, i) => s.id === item.id && i !== index))
    throw Error('Die Standortkennung ist ungültig.');
  result[index] = item;
  return { sites: result, updated: existing >= 0 };
}

export function evaluateSite(grid, input, state, now = new Date()) {
  return evaluate(grid, input, now, { state });
}

export function requestForSite(s, base, mode = 'shared') {
  const recorded = s.input ? asLocalRequest(s.input) : null;
  if (mode === 'individual' && recorded)
    return {
      req: recorded,
      explanation: s.active ? 'Aktuelle Eingabe' : 'Gespeichertes Vorhaben',
      recorded: true,
    };
  const common = asLocalRequest(base);
  const sameContext =
    recorded && ['project', 'direction', 'change'].every((k) => common[k] === recorded[k]);
  const sameLevel = recorded && recorded.level === common.level;
  const useOperator = Boolean(recorded?.operator && sameLevel);
  const eligible = sameContext && useOperator;
  // The current project's power is shared. Every operator selection, eligibility
  // exception and contractual assumption belongs to one site and one level only.
  const input = {
    ...common,
    operator: useOperator ? recorded.operator : null,
    operatorBasis: useOperator ? recorded.operatorBasis : null,
    locality: useOperator ? recorded.locality : '',
    // Technical dimensions can follow the scenario. Official determinations, permits and
    // actual commissioning belong to a specific site, voltage level and technology.
    feedArea: eligible && common.windSite === recorded.windSite ? recorded.feedArea : 'unknown',
    permitDate:
      sameContext && sameLevel && common.windSite === recorded.windSite ? recorded.permitDate : null,
    awardBidDate:
      sameContext && sameLevel && common.windSite === recorded.windSite ? recorded.awardBidDate : null,
    operationDate:
      sameContext && sameLevel && common.windSite === recorded.windSite ? recorded.operationDate : null,
    billing: eligible ? recorded.billing : 'auto',
    agreedSinceMW: eligible ? recorded.agreedSinceMW : null,
    priorRequestMW: eligible && sameLevel ? recorded.priorRequestMW : null,
    works: eligible ? recorded.works : 'unknown',
    maxActiveKW: eligible ? recorded.maxActiveKW : null,
    generatorKW: eligible && recorded.storage === common.storage ? recorded.generatorKW : null,
    priorAllocation: eligible ? recorded.priorAllocation : 'unknown',
    existing: eligible ? recorded.existing : null,
    existingUnit: eligible ? recorded.existingUnit : common.unit,
    service: sameContext && sameLevel ? recorded.service : 'unknown',
    aggregate: sameContext && sameLevel ? recorded.aggregate : 'unknown',
    combined: sameContext && sameLevel ? recorded.combined : 'unknown',
    support: sameContext && sameLevel ? recorded.support : 'unknown',
  };
  const explanation = !recorded
    ? 'Nur Standort gespeichert. Örtliche Angaben ergänzen.'
    : !sameLevel
      ? 'Abweichende Netzebene. Betreiber und Abrechnung erneut wählen.'
      : !sameContext
        ? 'Anderes Vorhaben. Örtliche Sonderbedingungen erneut prüfen.'
        : 'Aktueller Bedarf mit örtlichen Angaben';
  return { req: normalizeProject(input), explanation, recorded: false };
}

export function comparisonEntry(grid, s, base, mode, state, now = new Date()) {
  const { req, explanation, recorded } = requestForSite(s, base, mode);
  const result = evaluateSite(grid, req, state, now);
  const changed = Boolean(s.savedVersion && s.savedVersion !== grid.meta.version);
  const label = [PROJECT_TYPES[req.project], projectLabel(req), LEVELS[req.level] || 'Ebene offen'].join(
    ' · ',
  );
  return { site: s, result, changed, label, explanation, recorded };
}
// When printing from the planner, include the live draft in place of its stored version.
// On the comparison screen always print exactly the visible selections.
export function reportSites(saved, site, req, fromComparison = false) {
  const rows = structuredClone(saved);
  if (fromComparison || !site) return rows;
  const index = rows.findIndex((s) => sameSite(s, site));
  const live = {
    ...physicalSite(site),
    name: name(site.name) || rows[index]?.name || 'Aktueller Standort',
    id: rows[index]?.id ?? 'active',
    input: asLocalRequest(req),
    active: true,
  };
  if (index < 0) rows.push(live);
  else rows[index] = live;
  return rows;
}
