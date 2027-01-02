import { explicitOperator } from './project.js';

// Only technical assumptions that can be carried to another location are shared.
// The requesting site can be the same even if a different operator is considered.
export function candidateRequest(values, operator = null, { fromPlanner = false } = {}) {
  const local = !fromPlanner && operator && operator === values.operator && explicitOperator(values);
  const target = { operator: operator || null, operatorBasis: operator ? 'selected' : null };
  if (local) return { ...values, ...target };
  const detached = Boolean(fromPlanner || values.operator);
  return {
    ...values,
    ...target,
    locality: '',
    existing: null,
    existingUnit: values.unit,
    agreedSinceMW: null,
    priorRequestMW: null,
    billing: 'auto',
    priorAllocation: 'unknown',
    service: values.service === 'granted' ? 'unknown' : values.service,
    support: 'unknown',
    feedArea: 'unknown',
    permitDate: null,
    awardBidDate: null,
    operationDate: null,
    works: 'unknown',
    generatorKW: null,
    maxActiveKW: null,
    // These can be explicitly stated for an unbound scenario, never copied
    // from a site's previous connection or a previous operator.
    aggregate: detached ? 'unknown' : values.aggregate,
    combined: detached ? 'unknown' : values.combined,
  };
}

export function omittedLocalFacts(v) {
  const present = (value) =>
    value !== null && value !== undefined && value !== '' && value !== 'unknown' && value !== 'auto';
  const omitted = [];
  if (v.locality) omitted.push('Ortsteil');
  if ([v.existing, v.agreedSinceMW, v.priorRequestMW, v.priorAllocation].some(present))
    omitted.push('Bestand und frühere Anträge');
  if (present(v.billing)) omitted.push('Abrechnungsebene');
  if (v.service === 'granted' || present(v.support)) omitted.push('bestätigte Einstufungen');
  if ([v.feedArea, v.permitDate, v.awardBidDate, v.operationDate].some(present))
    omitted.push('Einspeisegebiet und Nachweisdaten');
  if ([v.generatorKW, v.maxActiveKW, v.works, v.aggregate, v.combined].some(present))
    omitted.push('örtliche Anschlussbedingungen');
  return omitted;
}

// Edit a copy before recalculation. A second dimension supplied by the user
// cannot survive a change of value/unit without being entered again.
export function setDemand(values, field, value) {
  if (!['power', 'unit'].includes(field)) throw Error('Unbekannte Leistungsangabe');
  return { ...values, [field]: value, pairedPower: null, pairedUnit: undefined, mw: undefined };
}
