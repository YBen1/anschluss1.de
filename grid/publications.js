import { external, escapeHTML as h } from './markup.js';
import { DIRECTIONS, formatDay, number } from './project.js';
import { LEVELS, planningDay } from './power.js';

// The amount is exclusively a reference to a checked allocation record.
// A deadline, a map or a count of unresolved groups never produces a number.
const phase = {
  reported: 'Menge veröffentlicht',
  calculating: 'In Ermittlung',
  pending: 'Angekündigt',
  unscheduled: 'Termin offen',
  unverified: 'Ohne Mengenbeleg',
};
const timing = {
  deadline: 'Antrag bis',
  'cycle-end': 'Rundenende',
  announced: 'Rundenstart',
  tentative: 'Möglicher Start',
  publication: 'Angabe bis',
};
const availability = { fixed: 'fest', flexible: 'flexibel', unknown: '' };
const compare = (a, b) => a.localeCompare(b, 'de', { numeric: true });
export function publications(grid, day = planningDay()) {
  const byId = (list) => new Map((list || []).map((x) => [x.id, x]));
  const profiles = byId(grid.procedures);
  const operators = byId(grid.operators);
  const capacity = byId(grid.capacity);
  const rows = (grid.publications || []).map((p) => {
    const profile = profiles.get(p.process),
      op = operators.get(p.operator),
      ref = grid.sources[p.source];
    const event = profile.events.find((x) => x.kind === p.eventKind);
    const record = p.status === 'reported' ? capacity.get(p.capacity) : null;
    const until = record?.validThrough;
    const closed = record?.closedRound;
    const terms = closed && grid.sources[closed.terms];
    const expired = Boolean((until && day > until) || (closed && day.slice(0, 4) > String(closed.year)));
    const due = [ref.reviewOn, record?.reviewOn, terms?.reviewOn].filter(Boolean).sort()[0];
    const needsReview = Boolean(
      !due ||
      day >= due ||
      (event && event.date < day) ||
      (closed &&
        (!terms?.reviewOn ||
          terms.checked > day ||
          terms.policy !== 'manual' ||
          day.slice(0, 4) !== String(closed.year) ||
          day <= closed.receivedBy)),
    );
    const assessed = record && !expired && !needsReview ? record : null;
    return {
      item: p,
      terms,
      op,
      profile,
      record,
      event,
      expired,
      needsReview,
      ref,
      due,
      amount: assessed?.value ?? null,
      unit: assessed?.unit ?? null,
      state: expired
        ? 'Abgelaufen'
        : needsReview
          ? 'Stand prüfen'
          : closed
            ? 'Antragsschluss vorbei'
            : phase[p.status],
    };
  });
  return rows.sort(
    (a, b) =>
      compare(a.op.name, b.op.name) ||
      compare(a.event?.date || '9999', b.event?.date || '9999') ||
      compare(a.item.area, b.item.area),
  );
}

const statusText = (x) => (x.amount === null ? 'Unbekannt' : x.record.original);
const eventText = (e) =>
  e
    ? timing[e.kind] + ' ' + formatDay(e.date) + (e.time ? ' · ' + e.time + ' Uhr (Berlin)' : '')
    : 'Termin nicht belegt';
const inScope = (x, r) =>
  x.op.id === r.operator?.id && r.applicable.some((q) => q.profile.id === x.profile.id);
const evidence = (x) =>
  external(x.ref.url, 'Original') +
  (x.terms ? ' · ' + external(x.terms.url, 'Teilnahmebedingungen') : '') +
  ' · Geprüft ' +
  formatDay(x.item.checked);
const joinNames = (data) => data.map((k) => h(LEVELS[k])).join(' / ');

// Project notes describe missing publications only. Numeric evidence is
// separately assessed with the site's exceptions and the exact planning day.
export function publicationNote(grid, r) {
  if (!r.operator || r.outOfArea || r.levelConflict || !r.applicable?.length) return '';
  const open = publications(grid, r.day).filter((x) => !x.record && inScope(x, r));
  if (!open.length) return '';
  const groups = new Map();
  for (const x of open) {
    const key = JSON.stringify([x.profile.id, x.item.direction, x.item.note, x.item.source, x.item.status]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  return [...groups.values()]
    .map((xs) => {
      const x = xs[0],
        p = x.item;
      const subject = xs.length === 1 ? p.area : xs.length + ' Gebiete';
      return `<details class="pub-note"><summary>${h(subject)} · ${h(DIRECTIONS[p.direction])} · ${h(x.state)}</summary>
    <p>${h(p.note)}</p>${xs.length > 1 ? '<p>' + xs.map((y) => h(y.item.area)).join(' · ') + '</p>' : ''}
    <p class="hint">${h(eventText(x.event))} · ${evidence(x)}</p></details>`;
    })
    .join('');
}

function groupRows(list) {
  const groups = new Map();
  for (const row of list) {
    const { item: p } = row;
    const key = JSON.stringify([
      p.operator,
      p.process,
      p.source,
      p.checked,
      p.direction,
      p.eventKind,
      p.status,
      p.note,
      p.unit,
      p.availability,
    ]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}

const fmtArea = (x) => h(x.item.area) + ' · ' + h(DIRECTIONS[x.item.direction]);
// Show material exceptions before the user opens a row.
function scopeText(x) {
  const record = x.record;
  if (!record) return x.state;
  if (record.appliesTo !== 'hh-regular') return record.restriction;
  const limits = x.profile.eligibility.thresholds;
  const values = ['default', 'storage'].map((k) => limits.find((y) => y.project === k));
  if (!values.every((q) => q?.op === 'gt' && q.basis === 'total')) return record.restriction;
  const [regular, storage] = values.map((q) => number(q.value) + ' ' + q.unit);
  return 'Über ' + regular + ', für Speicher über ' + storage + '. Ausnahme für örtliche Daseinsvorsorge.';
}
function groupHTML(xs) {
  const x = xs[0],
    p = x.item;
  const amount =
    xs.length === 1 ? statusText(x) : xs.every((y) => y.amount === null) ? 'Unbekannt' : 'Je Gebiet prüfen';
  const service = availability[p.availability];
  const sub = xs.length > 1 ? xs.length + ' Netzgruppen' : fmtArea(x);
  const observation =
    xs.length > 1
      ? `<ul class="pub-groups">${xs.map((y) => ' <li><span>' + h(y.item.area) + '</span><strong>' + h(statusText(y)) + '</strong></li>').join('')}</ul>`
      : x.record
        ? `<p class="hint">Veröffentlicht für diese Runde · ${h(x.record.original)} ${h(service)}
       · Stand ${formatDay(x.record.asOf)} · ${x.record.closedRound ? 'Antragsschluss war am ' + formatDay(x.record.closedRound.receivedBy) : 'gültig bis ' + formatDay(x.record.validThrough)}</p>`
        : '';
  return `<details class="pub-row" data-pub-id="${h(p.id)}">
 <summary>
 <span><strong>${h(x.op.name)}</strong><small>${sub}${xs.length > 1 ? ' · ' + h(DIRECTIONS[p.direction]) : ''}</small></span>
 <span><strong>${h(amount)}${xs.length === 1 && service ? ' ' + h(service) : ''}</strong><small>${h(x.record && x.amount === null ? x.state : scopeText(x))}</small></span>
 <span>${x.record?.closedRound ? 'Antragsschluss vorbei' : h(eventText(x.event))}<small>${joinNames(x.profile.levels)}</small></span>
 </summary>
 <div class="pub-detail">
 <p>${h(p.note)}</p>${x.record && x.amount === null ? '<p>' + h(scopeText(x)) + '</p>' : ''}${observation}
 <p class="hint">${evidence(x)} · Wiedervorlage ${formatDay(x.due)}</p>
 <button class="text-button" data-procedure="${h(x.profile.id)}" data-op="${h(x.op.id)}" type="button">${h(x.profile.title)} →</button>
 </div></details>`;
}

export function overviewEntries(grid, day, filter = {}) {
  const all = publications(grid, day);
  const list = all.filter(
    (x) =>
      (!filter.operator || x.op.id === filter.operator) &&
      (!filter.status ||
        (filter.status === 'review'
          ? x.needsReview || x.expired
          : filter.status === 'open'
            ? x.amount === null
            : x.amount !== null)),
  );
  return { all, list, groups: groupRows(list) };
}
export function publicationResults(grid, day, filter) {
  const { list, groups } = overviewEntries(grid, day, filter);
  const count = new Set(list.map((x) => x.op.id)).size;
  const unknown = list.filter((x) => x.amount === null).length;
  if (!list.length)
    return `<p class="pub-empty">Für diesen Filter ist keine Veröffentlichung hinterlegt.
 Eine fehlende Meldung sagt nichts über die Kapazität aus. <button class="text-button" data-clear-pubs type="button">Filter zurücksetzen</button></p>`;
  return `<p class="listing-total" role="status">${number(count)} Betreiber · ${number(list.length)} ${list.length === 1 ? 'Angabe' : 'Angaben'} ·
  ${number(list.length - unknown)} mit Mengenwert · ${number(unknown)} offen</p>
  <div class="paper pub-table">
    <div class="pub-head" aria-hidden="true"><span>Betreiber und Gebiet</span><span>Vergabemenge</span><span>Termin und Ebene</span></div>
    ${groups.map(groupHTML).join('')}
  </div>`;
}
export function publicationPanel(grid, day, filter) {
  const operators = new Map(publications(grid, day).map((x) => [x.op.id, x.op.name]));
  const option = (id, title, selected) =>
    '<option value="' + h(id) + '" ' + (id === selected ? 'selected' : '') + '>' + h(title) + '</option>';
  return `<section class="atlas-group">
 <h2>Welche Leistung wird vergeben?</h2>
 <p class="lead">Regionale Vergabemengen für den Bezug. Ob der konkrete Standort angeschlossen werden kann, prüft der Netzbetreiber.</p>
 <div class="pub-filters paper">
 <div><label for="pub-operator">Netzbetreiber</label><select id="pub-operator">
 <option value="">Alle erfassten Betreiber</option>
 ${[...operators].map(([id, name]) => option(id, name, filter.operator)).join('')}</select></div>
 <div><label for="pub-status">Nachweis</label><select id="pub-status">
 ${[
   ['', 'Alle Angaben'],
   ['known', 'Menge belegt, auch 0'],
   ['open', 'Menge offen'],
   ['review', 'Prüfung fällig'],
 ]
   .map(([id, name]) => option(id, name, filter.status))
   .join('')}</select></div></div>
 <div id="pub-list">${publicationResults(grid, day, filter)}</div>
 <p class="hint">0 bedeutet, dass der Betreiber für den angegebenen Fall ausdrücklich kein Volumen vergibt. „Unbekannt“ bedeutet, dass uns ein aktueller Mengenbeleg fehlt.
 Vorläufige Termine und Fristen belegen keine Zuteilung. Die Übersicht erfasst einen Teil der deutschen Vergabeverfahren.</p>
 <p class="hint">Für Einspeisung oder einen konkreten Standort zu den <button type="button" class="text-button" data-screen="areas">Netzgebieten und Vorabfragen →</button></p>
 </section>`;
}
