import { powerAt } from './power.js';
import { explicitOperator, number } from './project.js';
import { escapeHTML as h } from './markup.js';

const labels = {
  reservation: 'Reservierungsgebühr',
  planning: 'Vorauszahlung für die Planung',
  security: 'Realisierungskaution',
};
const stages = {
  filing: 'Bei Einreichung der Anfrage',
  beforeCheck: 'Vor Beginn der Prüfung',
  invoice: 'Nach Einreichung auf Rechnung',
};

// A deposit affects liquidity, not our estimate of the construction price.
// The operator may assess a different basis. Never derive MW from MVA or MWh.
function example(kw, terms) {
  const scale = 1000000000n; // micro-kW per MW
  const exact = BigInt(Math.round(kw * 1e6));
  const units = terms.rounding === 'started' ? ((exact + scale - 1n) / scale) * scale : exact;
  const cents = (units * BigInt(terms.netCentsPerMW) + scale / 2n) / scale;
  return { net: Number(cents) / 100, requestedMW: Number(exact) / 1e9, billedMW: Number(units) / 1e9 };
}
export function advanceFor(result, proofFor) {
  const { req } = result;
  if (
    !explicitOperator(req) ||
    result.outOfArea ||
    result.levelConflict ||
    req.project !== 'storage' ||
    req.direction === 'feed'
  )
    return null;
  const routes = result.applicable.filter((t) => t.profile.advance);
  if (routes.length !== 1) return null;
  const route = routes[0],
    rule = route.profile.advance;
  const policy = result.rules.find((r) => r.rule.id === rule.rule);
  const proof = proofFor([rule.source]);
  const sources = [rule.source, ...(policy?.rule.sources ?? [])];
  const base = {
    name: labels[rule.kind],
    sources,
    net: null,
    rate: null,
    terms: null,
    stage: stages[rule.due],
    task: 'Vor Einreichung Bemessungsleistung, Fälligkeit, Anrechnung und Rückzahlung schriftlich klären.',
  };
  const pending = (note) => ({ ...base, note });
  if (!proof.current || !route.proof.current || !policy?.proof.current || !base.name || !base.stage)
    return pending('Vor der Kostenplanung den aktuellen Stand von Betreiber und Bundesnetzagentur prüfen.');
  const kw = powerAt(req, 'kW', 'additional');
  const stops = route.profile.status === 'hold' || result.holds.length > 0;
  if (rule.minDrawKW != null && kw !== null && kw < rule.minDrawKW && req.change === 'new') return null;
  base.terms = rule.settlement;
  if (stops)
    return {
      ...pending('Hinweis auf einen Reservierungsstopp. Keine Zahlung aus den Gebührensätzen ableiten.'),
      task: 'Vor jedem Kostenaufwand die Wiederaufnahme des Verfahrens und eine Rückzahlung ohne Angebot klären.',
    };
  if (
    req.change !== 'new' ||
    req.level === 'auto' ||
    req.combined === 'yes' ||
    req.storage !== 'grid' ||
    req.duration === 'temporary'
  )
    return pending('Netzebene, Anschlussart und Betriebsweise vor der Kostenplanung klären.');
  if (route.blocked || route.phase !== 'guide' || result.pending?.length || result.zeroRound?.length)
    return pending('Verfahren und Zuteilungsbedingungen vor einer Kostenschätzung klären.');
  // A 0.1–5 MVA eligibility band cannot be tested with only a requested MW value.
  if (
    route.threshold?.pass === null ||
    (route.profile.eligibility.ceiling && powerAt(req, 'MVA', 'total') === null)
  )
    return pending(
      'Zuerst die Verfahrensgrenzen in MVA bestätigen. Die Kaution wird getrennt in MW bestimmt.',
    );
  if (
    kw === null ||
    kw <= 0 ||
    kw > 1000000 ||
    !Number.isSafeInteger(Math.round(kw * 1e6)) ||
    Math.round(kw * 1e6) === 0
  )
    return pending('Für den Ansatz fehlt eine auswertbare Wirkleistung in kW oder MW.');
  const feed = powerAt(req, 'kW', 'additional', 'feed');
  if (req.direction === 'both' && req.feedPower != null && feed === null)
    return pending(
      'Für den Vergleich fehlt die Wirkleistung der Einspeisung. Unter „Vorhaben“ die Einspeiseleistung in MW oder kW angeben. MVA lassen sich hier nicht umrechnen.',
    );
  if (req.direction !== 'both' || feed === null || kw !== feed || req.combined !== 'no')
    return pending(
      'Für dieses Beispiel sind gleicher Bezug und gleiche Einspeisung in Wirkleistung sowie ein eigener Netzpunkt erforderlich. Bei abweichenden Werten die Bemessung erfragen.',
    );
  if (
    req.aggregate !== 'yes' &&
    result.applicable.some((t) => t !== route && t.profile.eligibility.siteGroup)
  )
    return pending(
      'Vor der Berechnung den Gesamtbedarf bestätigen. Weitere Vorhaben auf demselben Grundstück können das Verfahren ändern.',
    );
  const amount = example(kw, rule);
  const perStarted = rule.rounding === 'started';
  return {
    ...base,
    ...amount,
    rate: rule.netCentsPerMW / 100,
    basis: perStarted ? 'je angefangenem MW' : 'je MW, anteilig gerechnet',
    note:
      'Das Beispiel setzt die übereinstimmende Wirkleistung beider Richtungen an. ' +
      (perStarted ? 'Jedes angefangene MW zählt voll.' : 'Die Rundung ist beim Betreiber zu klären.'),
  };
}

export function advanceHTML(advance, renderSources, euro) {
  if (!advance) return '';
  const a = advance,
    example = a.net != null;
  return (
    '<section class="advance"><h3>' +
    h(a.name) +
    '</h3>' +
    (example
      ? '<p class="advance-total"><strong>' +
        h(euro(a.net)) +
        '</strong> netto · Rechenbeispiel</p>' +
        '<p>' +
        h(a.stage) +
        ' · ' +
        h(number(a.requestedMW, 9)) +
        ' MW · ' +
        h(euro(a.rate)) +
        ' ' +
        h(a.basis) +
        (a.billedMW !== a.requestedMW ? ' · Ansatz ' + h(number(a.billedMW)) + ' MW' : '') +
        '</p>'
      : '') +
    '<p>' +
    h(a.note) +
    '</p>' +
    (a.terms ? '<p>' + h(a.terms) + '</p>' : '') +
    '<p class="hint">Getrennt vom Baukostenzuschuss prüfen. Anrechenbare Vorauszahlungen nur einmal berücksichtigen.</p>' +
    renderSources(a.sources) +
    '</section>'
  );
}
