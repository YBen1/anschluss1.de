import { escapeHTML as h } from './markup.js';
import { EVENT_KINDS, applicationLabel, procedureLead } from './decision.js';
import { euro, billText, pill, eventTime, source } from './evidence.js';
import { number, projectLabel, PROJECT_TYPES } from './project.js';
import { LEVELS } from './power.js';
import { estimate } from '../engine.js';

export function operatorLabel(req) {
  if (!req.operator) return 'Zuständigkeit offen';
  return req.operatorBasis === 'directory' ? 'VNBdigital · Vorschlag' : 'Manuelle Auswahl';
}
export function comparisonFacts(r) {
  const conflict = r.levelConflict || r.outOfArea;
  const { entry: q, title, ambiguous } = procedureLead(r);
  const next = r.upcoming[0];
  const zero = r.zeroRound
    .map((x) => x.record.original + ' ' + (x.record.availability === 'fixed' ? 'fest' : 'flexibel'))
    .join(' · ');
  const status = conflict
    ? 'Zuordnung prüfen'
    : r.held
      ? 'Reservierungsstopp'
      : r.holds.length
        ? 'Reservierung prüfen'
        : zero
          ? 'Keine reguläre Zuteilung'
          : r.routeGate
            ? r.areaNotice?.blocked ? r.areaNotice.title : r.checklist
              ? 'Antragsweg klären'
              : 'Netzpunkt klären'
            : !q
              ? 'Verfahren offen'
              : !q.proof.current
                ? 'Quelle prüfen'
                : q.fit === 'clarify'
                  ? 'Kriterien prüfen'
                  : applicationLabel(q);
  const action =
    conflict || r.holds.length || r.pending?.length || r.routeGate
      ? r.message
      : zero
        ? 'Andere Anschlusswege mit dem Betreiber klären.'
        : ambiguous
          ? 'Verfahrenswege und Bedingungen in den Details abgleichen.'
          : (q?.missing[0] ??
            (!q?.proof.current && q ? 'Aktuellen Verfahrensstand bestätigen lassen.' : q?.profile.next) ??
            r.message);
  const timeNote = next
    ? [
        EVENT_KINDS[next.event.kind],
        next.fit === 'clarify' ? 'unter Vorbehalt' : '',
        !next.proof.current ? 'Quelle prüfen' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Kein Termin belegt';
  const quote = r.quote;
  const sample = quote.lowVoltage;
  return {
    status,
    action,
    zero,
    warning: !!(
      conflict ||
      zero ||
      r.routeGate ||
      r.holds.length ||
      (q && (!q.proof.current || q.phase === 'maintenance'))
    ),
    title,
    source:
      r.routeGate?.sources[0] ??
      r.areaNotice?.sources[0] ??
      r.injection?.sources[0] ??
      (ambiguous ? null : (q?.profile.operatorSources?.[r.operator?.id] ?? q?.profile.sources[0])),
    date: next ? eventTime(next.event) : 'Offen',
    timeNote,
    dateDetail: next?.event.label,
    amount: quote.study
      ? euro(quote.study.amount)
      : sample
        ? sample.chargeable
          ? sample.options.map((opt) => euro(opt.net)).join(' oder ')
          : euro(0)
        : quote.net == null
          ? 'Offen'
          : euro(quote.net),
    amountNote: quote.study
      ? ['Beispiel', quote.study.level, quote.study.year, 'Steuerbasis offen'].join(' · ')
      : sample
        ? 'Rechenbeispiel netto · ' +
          (sample.unit === 'kVA'
            ? 'Niederspannung je kVA'
            : sample.options.length === 1
              ? 'Niederspannung'
              : 'Gewerbe mit Standardlastprofil oder Sonderkunde mit Leistungsmessung') +
          ' · ' +
          quote.tariff.referenceYear +
          ' · Anwendbarkeit prüfen'
        : quote.net == null
          ? quote.message
          : [
              quote.tariff.provisional ? 'Vorläufig' : 'Beispiel',
              'netto',
              billText(r.req.billing),
              quote.tariff.referenceYear,
            ].join(' · '),
  };
}
function costText(cost) {
  if (cost.total) return 'Eigene Schätzung ' + euro(cost.total[0]) + ' bis ' + euro(cost.total[2]);
  if (cost.missing.length)
    return (
      'Gesamtkosten offen · ' +
      cost.missing.length +
      ' fehlende ' +
      (cost.missing.length === 1 ? 'Position' : 'Positionen')
    );
  return 'Gesamtkosten offen · technische Voraussetzung ungeklärt';
}
function stationHTML(opts, req, model, display) {
  if (opts === null)
    return '<p class="hint">Stationsdaten zurzeit nicht verfügbar. Die Verfahrensprüfung bleibt unabhängig davon sichtbar.</p>';
  if (!opts.length)
    return '<p class="hint">Bei den ausgewählten Filtern gibt es im Umkreis von 50 km keine passenden Stationsdaten. Kapazität und Machbarkeit bleiben offen.</p>';
  return `<details class="comp-stations"><summary>${opts.length === 1 ? 'Eine Station' : opts.length + ' Stationen'} im Suchbereich · kürzeste Luftlinie ${number(opts[0].km, 2)} km</summary>
 <ol>${opts
   .map((o) => {
     const cost = estimate(o, req, model);
     return `<li><strong>${h(display.name(o))}</strong><span>${number(o.km, 2)} km Luftlinie · ${h(display.voltage(o))}</span>
    <small>Trassenmodell ${number(cost.route[0] / 1000, 2)} bis ${number(cost.route[2] / 1000, 2)} km · ${h(costText(cost))}</small>
    <small>OSM · ${h(o.tags.operator || 'Betreiber offen')}</small></li>`;
   })
   .join('')}</ol></details>`;
}

export function comparisonCard(grid, entry, opts, model, display) {
  const { result: r, site: s } = entry;
  const f = comparisonFacts(r);
  const title = h(s.name);
  const controls = `<div class="comp-actions"><button type="button" class="button compact" data-review-site="${h(s.id)}" aria-label="Prüfgrundlagen für ${title}">Details</button>
 <button type="button" class="text-button" data-load="${h(s.id)}" aria-label="${title} im Planer öffnen">Im Planer öffnen →</button>
 <button type="button" class="text-button remove-site" data-remove="${h(s.id)}" aria-label="${title} aus dem Vergleich entfernen">Entfernen</button></div>`;
  return `<article class="compare-card" data-comparison-id="${h(s.id)}">
 <header><div><h2>${title}</h2><p>${h(r.operator?.name || 'Betreiber offen')} · ${h(operatorLabel(r.req))}</p></div>
 ${pill(f.status, f.warning ? 'caution' : '')}</header>
 ${entry.recorded ? '<p class="comp-label">' + h(entry.label) + '</p>' : ''}
 ${entry.changed ? '<p class="comp-note">Mit dem aktuellen Datenstand neu berechnet.</p>' : ''}
 ${!s.input || (!entry.recorded && entry.explanation !== 'Aktueller Bedarf mit örtlichen Angaben') ? '<p class="comp-note">' + h(entry.explanation) + '</p>' : ''}
 <dl class="comp-rows">
 <div><dt>Verfahren</dt><dd>${h(f.title)}${f.source ? ' ' + source(grid, f.source, 'Quelle') : ''}</dd></div>
 <div><dt>Nächster Termin</dt><dd>${h(f.date)}<small>${h(f.timeNote)}</small></dd></div>
 ${r.mapYears ? '<div><dt>Ausblick laut Verzeichnis</dt><dd>' + h(r.mapYears.period || 'Angaben offen') + '<small>' + h(r.mapYears.label) + ' · ' + h(r.mapYears.scope) + '. Kein Anschlusstermin.</small></dd></div>' : ''}
 ${r.timePlan?.build ? '<div><dt>Richtwert für Ausbau</dt><dd>' + h(r.timePlan.overview) + '<small>Ab Projektstart, zuzüglich Prüfung und Vorbereitung' + (r.timePlan.elapsed || r.timePlan.beforeOutlook?.length ? ' · Zieltermin prüfen' : '') + '</small></dd></div>' : ''}
 <div><dt>Freie Leistung am Ort</dt><dd>Unbestätigt<small>${f.zero ? 'Reguläre Runde · ' + h(f.zero) : r.held ? 'Derzeit keine neue Reservierung' : r.capacity.some((x) => x.context === 'archive') ? 'Älterer Hinweis verfügbar' : 'Netzprüfung erforderlich'}</small></dd></div>
 ${r.advance ? '<div><dt>' + h(r.advance.name) + '</dt><dd>' + (r.advance.net != null ? h(euro(r.advance.net)) + ' netto<small>Beispiel · ' + h(r.advance.stage) + ' · Anrechnung prüfen</small>' : 'Offen<small>' + h(r.advance.note) + '</small>') + '</dd></div>' : ''}
 <div><dt>Baukostenzuschuss</dt><dd>${h(f.amount)}<small>${h(f.amountNote)}</small></dd></div>
 </dl>
 <div class="comp-next"><span>Nächster Schritt</span><p>${h(f.action)}</p></div>
 <div class="comp-location"><span>WGS84 · ${number(s.lat, 6)}° N, ${number(s.lon, 6)}° E</span>
 ${stationHTML(opts, r.req, model, display)}</div>${controls}</article>`;
}
export function comparisonToolbar(req, mode, count, dataVersion) {
  const shared = mode === 'shared';
  const summary = shared
    ? [PROJECT_TYPES[req.project], projectLabel(req), LEVELS[req.level] || 'Ebene offen'].join(' · ')
    : 'Bedarf und Anschlusswerte je Standort';
  return `<div class="comparison-bar"><div><strong>${h(summary)}</strong>
 <p>${count} ${count === 1 ? 'Standort' : 'Standorte'} · Datenstand ${dataVersion} · ${shared ? 'Lokale Vertragsdaten und Betreiber bleiben getrennt.' : 'Neuberechnung mit dem aktuellen Datenstand.'}</p></div>
 <div class="compare-mode" role="group" aria-label="Berechnungsgrundlage">
 <button type="button" data-compare-mode="shared" aria-pressed="${shared}">Gleicher Bedarf</button>
 <button type="button" data-compare-mode="individual" aria-pressed="${!shared}">Gespeicherte Werte</button></div></div>`;
}
export function compareNotice() {
  return `<p class="comp-disclosure">Für alle Standorte gelten die aktuellen Kartenfilter und eigenen Modellpreise. Entfernungen zu Stationen sind Orientierungshilfen. Das BKZ-Beispiel erfasst nur den Baukostenzuschuss und wird nicht zu den Modellkosten addiert.</p>`;
}
