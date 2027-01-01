import { convert, powerAt } from './power.js';
import { number, directionsOf } from './project.js';

// Only agreements for a new point can be compared on both sides. A grant,
// an installed rating or a storage duration in hours is never a substitute.
const fmt = (n, unit) => (n == null ? 'offen' : number(n) + ' ' + unit);
const names = { draw: 'Bezug', feed: 'Einspeisung' };
const value = (n) => fmt(n, 'MW');
function decision(state, summary, note, route, other = null) {
  return { state, summary, note, route, other, canAddress: state === 'inside' };
}

function battery(h, r) {
  const lower = h.branch === 'up-to';
  const upper = convert(h.boundary[0], h.boundary[1], 'MW');
  const minimum = convert(h.minimum[0], h.minimum[1], 'MW');
  const area = lower ? 'energis' : 'VSE Verteilnetz';
  const other = lower ? 'VSE Verteilnetz' : 'energis';
  const intro =
    'Für den Antrag nennt energis ab ' +
    fmt(...h.minimum) +
    ' bis einschließlich ' +
    value(upper) +
    ' den eigenen Zugang. Darüber verweist der Betreiber auf VSE Verteilnetz.';
  if (r.change !== 'new')
    return decision(
      'check',
      'Bei Erhöhung die Zuständigkeit vorab klären.',
      'Bisherige, neue und endgültige Anschlussleistung für beide Richtungen getrennt belegen. Die Angaben zum Antrag für Neuanlagen klären die Zurechnung bei einer Erhöhung nicht.',
      null,
    );
  const requested = directionsOf(r).map((dir) => ({ dir, mw: powerAt(r, 'MW', 'additional', dir) }));
  const note = requested.map((x) => names[x.dir] + ' ' + value(x.mw)).join(' · ');
  if (requested.some((q) => q.mw === null))
    return decision(
      'check',
      'Wirkleistung für beide Richtungen klären.',
      note +
        '. Für die Zuordnung fehlen Angaben in kW oder MW. Scheinleistung und Energieinhalt ersetzen sie nicht.',
      null,
    );
  if (requested.length === 1 && !(r.storage === 'green' && r.direction === 'feed'))
    return decision(
      'check',
      'Die zweite Leistungsrichtung bestätigen.',
      note +
        '. Eine einzelne Angabe schließt eine abweichende Zuständigkeit für den Gegenfluss nicht aus. ' +
        intro,
      null,
    );
  const high = requested.filter((x) => x.mw > upper).length;
  if (high > 0 && high < requested.length)
    return decision(
      'check',
      'Bezug und Einspeisung führen zu unterschiedlichen Antragswegen.',
      note +
        '. Netzpunkt und gemeinsame Zuständigkeit mit energis und VSE Verteilnetz abstimmen. Die beiden Leistungen weder addieren noch verrechnen.',
      null,
      h.other,
    );
  if (requested.every((x) => x.mw < minimum))
    return decision(
      'below',
      'Gesonderten Zugang für kleinere Speicher prüfen.',
      note + '. Das veröffentlichte Formular für große Speicher beginnt bei ' + fmt(...h.minimum) + '.',
      null,
    );
  if (requested.some((x) => x.mw < minimum))
    return decision(
      'check',
      'Leistungsrichtungen an der Untergrenze klären.',
      note + '. Eine Angabe liegt unterhalb des veröffentlichten Bereichs. ' + intro,
      null,
    );
  if (requested.some((x) => x.mw === upper))
    return decision(
      'check',
      'Genau ' + value(upper) + ' · Antragsweg laut Haupttext bei energis.',
      note + '. Die VSE nennt an dieser Grenze beide Kontaktbereiche. Zuständigkeit vorab bestätigen.',
      'eg',
      lower ? null : 'eg',
    );
  if (r.storage === 'green' && r.direction === 'both')
    return decision(
      'check',
      'Hilfsenergie und Beladung abgrenzen.',
      note + '. Den Netzbezug des Grünstromspeichers und den maßgeblichen Anschlusswert klären.',
      null,
    );
  if (Boolean(high) === lower)
    return decision(
      'other',
      'Antragsweg bei ' + other + ' prüfen.',
      note + '. ' + intro + ' Spannungsebene und örtliche Zuständigkeit bestätigen lassen.',
      h.other,
      h.other,
    );
  return decision(
    'inside',
    'Antragsweg laut Betreiber bei ' + area + '.',
    note + '. ' + intro + ' Der Netzpunkt erfordert eine eigene Prüfung.',
    h.operator,
  );
}
function generation(t, r) {
  const n = powerAt(r, 'MW', 'additional', 'feed');
  if (n === null || r.change !== 'new')
    return decision(
      'check',
      'Einspeiseleistung am Netzpunkt klären.',
      'Maßgeblich ist die Einspeisung in MW. Installierte Generatorleistung und Scheinleistung sind dafür kein Ersatz.',
      null,
    );
  if (n === t.value)
    return decision(
      'check',
      'Genau ' + value(n) + ' · örtlichen Ansprechpartner bestätigen.',
      'Der VSE-Antrag verweist bis einschließlich dieser Leistung an den örtlichen Netzbetreiber. Die Überschriften der Kontaktbereiche überschneiden sich.',
      null,
    );
  const above = n > t.value;
  const expected = above ? 'VSE Verteilnetz' : 'dem örtlichen Netzbetreiber';
  const target = above ? 'vse' : null;
  const note =
    'Angefragte Einspeisung ' +
    value(n) +
    '. Die VSE beschreibt den Weg für EEG-Anlagen mit mehr als ' +
    value(t.value) +
    ' Einspeisung. Netzpunkt und EEG-Zuordnung bestätigen lassen.';
  if (above !== (t.side === 'upstream'))
    return decision('other', 'Antragsweg bei ' + expected + ' prüfen.', note, target, target);
  return decision('inside', 'Einspeisung im beschriebenen Leistungsbereich.', note, target);
}

export function routingFor(eligibility, req) {
  if (!eligibility.projects?.includes(req.project)) return null;
  if (eligibility.handoff) return battery(eligibility.handoff, req);
  if (eligibility.feedTransition && directionsOf(req).includes('feed'))
    return generation(eligibility.feedTransition, req);
  return null;
}
