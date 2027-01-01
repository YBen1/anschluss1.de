import { escapeHTML as h } from './markup.js';
import { number, formatDay } from './project.js';
import { marketPlan, tracks } from './markets.js';
import { source, sources, topicHTML } from './evidence.js';

const options = (items, key) =>
  Object.entries(items)
    .map(
      ([v, t]) =>
        '<option value="' + h(v) + '"' + (key === v ? ' selected' : '') + '>' + h(t) + '</option>',
    )
    .join('');
const basis = { installed: 'installiert', nominal: 'nominal', reduced: 'reduziert' };
function marketLine(data, v) {
  const { row: r } = v;
  const labels = r.scheme === 'eeg' ? 'EEG' : 'StromVKG';
  const defined = r.amount != null;
  const calendar = r.stage === 'calendar';
  const amountNote = defined
    ? 'bekanntgemacht'
    : calendar
      ? 'nach Anpassung'
      : r.portion
        ? 'nach Abzügen'
        : 'laut Gesetz';
  const base = r.baseline == null ? '' : number(r.baseline) + ' ' + r.unit;
  const ceiling = defined ? number(r.maximumCt, 2) + ' ct/kWh Höchstwert' : '';
  const prefix = calendar ? 'Ausgangswert vor Anpassung' : defined ? 'Vor Anpassung' : '';
  const pre =
    r.prerequisite === 'pq'
      ? 'Antragszeitraum vom ' +
        formatDay(r.opens) +
        ' bis ' +
        formatDay(r.closes) +
        ' · berechnet, § 26 Abs. 2 StromVKG. Vor Abgabe den gültigen Termin und Fristlauf prüfen.'
      : r.prerequisite === 'permit'
        ? 'Vorfrist am ' + formatDay(r.closes) + ' für Genehmigung und Meldung.'
        : '';
  const eligibility =
    r.scheme === 'eeg'
      ? 'Förderung unter Vorbehalt nach § 104 EEG. Durchführung und tatsächlichen Eingang bei der Bundesnetzagentur prüfen.'
      : 'Netzanschluss oder verbindliche Zusage in Höhe der gebotenen nominalen Leistung erforderlich. 1 MW Mindestleistung nach Reduktion prüfen. Für Pools gelten zusätzliche Bedingungen.';
  const per = r.portion
    ? 'Der Anteil von ' +
      number(r.portion) +
      ' % bezieht sich auf das berechnete Ausschreibungsvolumen nach Abzügen. Die Bundesnetzagentur kann den Gebotstermin ändern.'
    : '';
  const difference =
    defined && r.baseline != null && r.baseline !== r.amount
      ? ' · ' +
        number(Math.abs(r.amount - r.baseline)) +
        ' ' +
        r.unit +
        (r.amount < r.baseline ? ' weniger' : ' mehr')
      : '';
  return (
    '<details class="bid-line" data-bid-id="' +
    h(r.id) +
    '"><summary>' +
    '<span><time datetime="' +
    h(r.date) +
    '">' +
    formatDay(r.date) +
    '</time><small>' +
    h(labels) +
    '</small></span>' +
    '<span><strong>' +
    h(r.title) +
    '</strong><small>' +
    h(v.status) +
    '</small></span>' +
    '<span><strong>' +
    h(v.quantity) +
    '</strong><small>' +
    h(amountNote) +
    '</small></span>' +
    '</summary><div class="bid-info">' +
    (!v.verified
      ? '<p class="notice warn">Die Quellen sind zur erneuten Prüfung fällig. Angaben nur als letzten belegten Stand verwenden.</p>'
      : '') +
    (base && prefix
      ? '<p><b>' + h(prefix) + '</b> · ' + h(base + ' ' + basis[r.basis] + difference) + '</p>'
      : '') +
    (ceiling ? '<p>' + h(ceiling) + '</p>' : '') +
    (pre
      ? '<p class="bid-pre">' + h(pre) + (v.elapsed ? ' Die Vorfrist ist verstrichen.' : '') + '</p>'
      : '') +
    '<p>' +
    h(r.note) +
    '</p>' +
    (per ? '<p>' + h(per) + '</p>' : '') +
    '<p>' +
    h(eligibility) +
    '</p>' +
    '<p>' +
    source(data, r.source, 'Original ansehen') +
    '</p>' +
    sources(data, r.sources) +
    '</div></details>'
  );
}
function systemNote(data) {
  const item = data.topics.find((t) => t.id === 'svkg-system'),
    n = item?.systemNeed;
  if (!n) return '';
  return (
    '<div class="bid-need"><strong>' +
    h(number(n.amount) + ' ' + n.unit) +
    '</strong><div><b>Bundesweiter Gesamtbedarf · reduzierte Leistung</b>' +
    '<p>' +
    formatDay(n.start) +
    ' bis ' +
    formatDay(n.end) +
    '. Erst nach Abzügen steht das Ausschreibungsvolumen fest. Aus dem Bedarf ergibt sich keine örtliche Anschlussleistung. ' +
    source(data, n.source, 'Bedarfsermittlung') +
    '</p></div></div>'
  );
}
export function tenderRows(data, day, state) {
  const { rows, next } = marketPlan(data, day, state);
  if (!rows.length)
    return '<p class="notice">Für diese Auswahl sind keine Termine hinterlegt. Andere Technologie oder ein anderes Jahr wählen.</p>';
  const head = next.length
    ? '<div class="bid-upcoming"><b>' +
      formatDay(next[0].date) +
      '</b><div><small>' +
      (next[0].date === day ? 'Heute' : 'Nächster Termin') +
      '</small>' +
      next
        .map(
          (s) =>
            '<strong>' +
            h(s.title + ' · ' + s.row.title) +
            '</strong>' +
            (s.derived ? '<span>Aus dem gesetzlichen Gebotstag berechnet</span>' : '') +
            (!s.verified ? '<span>Aktualität im Original prüfen</span>' : ''),
        )
        .join('') +
      '</div></div>'
    : '';
  const heading =
    '<div class="bid-caption">' +
    rows.length +
    (rows.length === 1 ? ' Gebotstermin' : ' Gebotstermine') +
    ' · ' +
    rows.filter((v) => v.row.stage === 'notice').length +
    ' mit Einzelbekanntmachung im Katalog</div>';
  const last = rows.some((x) => x.row.category === 'system') ? systemNote(data) : '';
  return head + heading + rows.map((v) => marketLine(data, v)).join('') + last;
}
export function tenderPanel(data, day, state) {
  const years = [...new Set(data.markets.map((r) => r.date.slice(0, 4)))].sort();
  return (
    '<section class="atlas-group" aria-labelledby="agency-title"><h2 id="agency-title">Bundesnetzagentur</h2>' +
    '<p class="lead">Förderung und Versorgungssicherheit werden bundesweit ausgeschrieben. Freie Anschlussleistung muss der Betreiber am konkreten Netzpunkt prüfen.</p>' +
    '<div class="bid-links"><button class="text-button" data-market-topics>Zu den Behördenthemen ↓</button><button class="text-button" data-screen="publications">Zur Netzkapazität →</button>' +
    (state.project
      ? '<button class="text-button" data-market-return>Zurück zur Projektprüfung</button>'
      : '') +
    '</div>' +
    '<section class="paper bids"><h3>Ausschreibungen</h3>' +
    '<div class="bid-filters"><label for="bid-track">Verfahren<select id="bid-track">' +
    options(tracks, state.track) +
    '</select></label>' +
    '<label for="bid-year">Gebotsjahr<select id="bid-year">' +
    options({ all: 'Alle Jahre', ...Object.fromEntries(years.map((y) => [y, y])) }, state.year) +
    '</select></label>' +
    '<label class="bid-future"><input type="checkbox" id="bid-future" ' +
    (state.hidePast ? 'checked' : '') +
    '>Nur anstehende Termine</label></div>' +
    '<div id="bid-list" aria-live="polite">' +
    tenderRows(data, day, state) +
    '</div></section>' +
    '<h3 tabindex="-1" id="agency-topics">Behördenthemen</h3>' +
    '<p class="lead">Beschlüsse, gesetzliche Aufträge und offene Verfahren. Betroffene Projekte und Fristen im Original prüfen.</p>' +
    '<div class="paper agency">' +
    data.topics.map((u) => topicHTML(data, u)).join('') +
    '</div></section>'
  );
}
