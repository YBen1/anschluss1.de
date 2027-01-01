// A separately published amount with an unresolved tax basis must never
// participate in the comparison of net prices or be added to construction costs.
import { BILLING, powerAt } from './power.js';
import { explicitOperator, number } from './project.js';
import { escapeHTML as h } from './markup.js';

const inScope = { hv: ['hv'], 'hv-mv': ['hv', 'mv'], mv: ['mv'], 'mv-lv': ['mv'] };
const eligible = ['industry', 'commercial', 'datacenter'];
const instruction =
  'Vor Beauftragung Bemessungsleistung, Abrechnungsebene, Steuerbasis sowie Anrechnung und Rückzahlung der Reservierungsgebühr schriftlich klären.';

// Round each illustration once, independently, to cents. No implicit MW conversion.
function amounts(kva, rate, percent) {
  const scaled = Math.round(kva * 1e6);
  if (!Number.isSafeInteger(scaled) || scaled <= 0 || Math.abs(scaled / 1e6 - kva) > 1e-8) return null;
  const n = BigInt(scaled) * BigInt(rate);
  const cents = (n + 500000n) / 1000000n;
  const fee = (n * BigInt(percent) + 50000000n) / 100000000n;
  if (!Number.isSafeInteger(Number(cents)) || !Number.isSafeInteger(Number(fee))) return null;
  return { amount: Number(cents) / 100, reservation: Number(fee) / 100 };
}

export function studyQuote(r, proof) {
  const q = r.req;
  if (
    !explicitOperator(q) ||
    r.quote?.status !== 'unavailable' ||
    r.operator?.id !== q.operator ||
    r.outOfArea ||
    r.levelConflict ||
    r.routeGate ||
    r.locality?.canAddress === false ||
    r.transfer?.canAddress === false ||
    q.direction !== 'draw' ||
    r.held ||
    r.holds?.length ||
    r.zeroRound?.length ||
    r.pending?.length
  )
    return null;
  const matches = r.procedures.filter((x) => x.profile.studyPrice);
  if (matches.length !== 1) return null;
  const row = matches[0],
    p = row.profile,
    b = p.studyPrice;
  if (
    p.id !== 'enervie-equal' ||
    q.operator !== 'enervie' ||
    p.method !== 'repartition' ||
    p.status !== 'recurring' ||
    b.tax !== 'unknown' ||
    b.basis !== 'published' ||
    b.unit !== 'kVA' ||
    b.year !== 2027 ||
    q.priceYear !== b.year ||
    b.reservationPercent !== 50 ||
    b.source !== 'enervie-prices27' ||
    !p.sources.includes(b.source) ||
    !p.sources.includes('enervie-allocation')
  )
    return null;
  const base = { net: null, tariff: null, evidence: [b.source, 'enervie-allocation'], study: null };
  const note = (status, message) => ({ ...base, status, message });
  if (!row.proof.current || !proof(base.evidence).current || row.onDay !== r.day)
    return note(
      'review',
      'Die nächste Quellenprüfung ist fällig. Preisblatt und Bedingungen der Vergabe bei ENERVIE erneut prüfen.',
    );
  if (!r.applicable.includes(row) || row.fit === 'outside')
    return note(
      'scope',
      'Dieser Bezug liegt außerhalb des hier geprüften Vergabeverfahrens. Abrechnung und Antragsweg mit ENERVIE klären.',
    );
  if (q.change !== 'new')
    return note(
      'change',
      'Bei einer Erhöhung die bezahlte Bestandsleistung und den neu abzurechnenden Anteil schriftlich bestätigen lassen.',
    );
  if (
    !eligible.includes(q.project) ||
    q.redundancy === 'n1' ||
    q.combined === 'yes' ||
    !['ordinary', 'unknown', null, undefined].includes(q.service)
  )
    return note(
      'special',
      'Bei dieser Nutzung die Bemessungsleistung und mögliche Sonderbedingungen im Studienangebot klären.',
    );
  const count = powerAt(q, 'kVA', 'total', 'draw');
  if (count === null)
    return note(
      'dimension',
      'Für das Preisblatt eine Bezugsleistung in kVA oder MVA angeben. MW werden nicht in MVA umgerechnet.',
    );
  if (
    row.threshold?.pass !== true ||
    row.threshold.boundary ||
    row.fit !== 'possible' ||
    row.blocked ||
    row.intakeDependent ||
    !['schedule', 'open', 'guide'].includes(row.phase) ||
    count <= 5000
  )
    return note(
      'scope',
      'Zuerst klären, welches Verfahren und welche Preisbedingungen gelten. Vollständigkeit rechtzeitig vor dem Januarstichtag sichern.',
    );
  if (q.duration !== 'permanent')
    return note(
      'duration',
      'Dauerhaften Anschluss unter „Leistung & Sonderfälle“ bestätigen. Für befristete Anschlüsse die Konditionen gesondert erfragen.',
    );
  if (!Object.hasOwn(inScope, q.billing) || !inScope[q.billing].includes(q.level))
    return note(
      'billing',
      'Abrechnungsebene mit ENERVIE abgleichen. Unter „Wunschtermin & Kosten“ lässt sich danach ein Beispiel je kVA berechnen.',
    );
  const rate = b.ratesCents?.[q.billing];
  if (!Number.isSafeInteger(rate) || rate <= 0 || rate >= 1000000)
    return note('data', 'Die Preisposition erneut prüfen.');
  const result = amounts(count, rate, b.reservationPercent);
  if (!result) return note('data', 'Bemessungsleistung vor einer Rechnung prüfen.');
  return {
    ...base,
    status: 'published',
    study: {
      ...result,
      count,
      unit: b.unit,
      rate: rate / 100,
      percent: b.reservationPercent,
      level: BILLING[q.billing],
      year: b.year,
    },
    message: instruction,
  };
}

export function studyHTML(quote, see, euro) {
  const p = quote.study;
  if (!p) return '';
  return (
    '<h3>Baukostenzuschuss · Rechenbeispiel ' +
    p.year +
    '</h3>' +
    '<p><strong>' +
    h(euro(p.amount)) +
    '</strong> · Steuerbasis offen</p>' +
    '<p>' +
    number(p.count) +
    ' kVA × ' +
    h(euro(p.rate)) +
    ' je kVA · ' +
    h(p.level) +
    '. Annahme für den Neuanschluss ist die volle angefragte Leistung. Bau und Anschluss kommen gesondert hinzu.' +
    see([quote.evidence[0]]) +
    '</p>' +
    '<p><strong>Reservierung im Studienangebot</strong> · ' +
    p.percent +
    ' % des tatsächlich anfallenden Zuschusses, im Beispiel ' +
    h(euro(p.reservation)) +
    '. Die beiden Beträge werden nicht addiert. Preis der Studie und Fälligkeit gesondert klären. Der Betrag sagt keine Kapazität zu.' +
    see([quote.evidence[1]]) +
    '</p>' +
    '<p class="hint">' +
    h(quote.message) +
    '</p>'
  );
}
