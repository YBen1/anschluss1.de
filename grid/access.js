import { escapeHTML as h } from './markup.js';
import { LEVELS, planningDay, validDay } from './power.js';
import { formatDay } from './project.js';
import { pill, source, sources } from './evidence.js';
import { precheckRange } from './precheck.js';

const types = {
  overview: 'Übersicht',
  outlook: 'Ausblick',
  check: 'Einzelauskunft',
  distance: 'Netznähe',
  link: 'Portalverweis',
};
const dirLabels = { draw: 'Bezug', feed: 'Einspeisung' };
const readStamp = (v) => (v?.length === 7 ? v.slice(5) + '.' + v.slice(0, 4) : formatDay(v));
const compare = (a, b) => a.localeCompare(b, 'de', { numeric: true });
const listById = (rows) => new Map((rows || []).map((r) => [r.id, r]));
// Joining by operator is only for finding publications. It never creates a capacity fact.
export function accessRows(grid, day = planningDay(), filter = {}) {
  const ops = listById(grid.operators),
    pre = listById(grid.prechecks);
  const items = [];
  for (const entry of grid.access ?? []) {
    const op = ops.get(entry.operator);
    if (!op || (filter.operator && op.id !== filter.operator)) continue;
    if (filter.direction && !entry.directions.includes(filter.direction)) continue;
    if (filter.level && !entry.levels.includes(filter.level)) continue;
    const checks = entry.checks.map((k) => pre.get(k)).filter(Boolean);
    const selection = checks.filter(
      (q) =>
        (!filter.direction || q.direction === filter.direction) &&
        (!filter.level || q.levels.includes(filter.level)),
    );
    if (entry.checks.length && !selection.length && (filter.direction || filter.level)) continue;
    const keys = [
      ...new Set([entry.link, ...entry.sources, ...checks.flatMap((c) => [c.link, ...c.sources])]),
    ];
    const refs = keys.map((k) => grid.sources[k]);
    const stale =
      checks.length !== entry.checks.length ||
      !validDay(day) ||
      !validDay(entry.observed) ||
      entry.observed > day ||
      !validDay(entry.nextReview) ||
      entry.nextReview <= day ||
      refs.some(
        (s) => !s || !validDay(s.checked) || s.checked > day || !validDay(s.reviewOn) || s.reviewOn <= day,
      );
    const conflict =
      entry.grade === 'conflict' || checks.some((c) => c.kind === 'map' && c.access === 'unknown');
    const interrupted = checks.some((c) => c.serviceStatus === 'interrupted');
    const needsReview = stale || conflict || interrupted;
    if (filter.type === 'review' ? !needsReview : filter.type && filter.type !== entry.kind) continue;
    const calendar = entry.years.length
      ? entry.years.join(entry.window === 'range' ? ' bis ' : ' oder ')
      : null;
    const isArchive = entry.sourceStamp && validDay(day) && entry.sourceStamp.slice(0, 4) < day.slice(0, 4);
    const tag = stale
      ? 'Erneut prüfen'
      : interrupted
        ? 'Dienst zuletzt unterbrochen'
        : conflict
          ? 'Zugang offen'
          : entry.grade === 'unverified'
            ? 'Inhalt offen'
            : entry.grade === 'listed'
              ? 'Verzeichnis'
              : isArchive
                ? 'Archiv'
                : 'Betreiberhinweis';
    const period = calendar
      ? 'Zieljahre ' + calendar
      : entry.sourceStamp
        ? 'Stand ' + readStamp(entry.sourceStamp)
        : entry.kind === 'check'
          ? 'Bei Abfrage'
          : entry.kind === 'distance'
            ? 'Nur Entfernung'
            : 'Datum offen';
    items.push({
      op,
      entry,
      checks: selection,
      needsReview,
      tag,
      period,
      pointCapacity: null,
      due: [entry.nextReview, ...refs.map((s) => s?.reviewOn)].filter(validDay).sort()[0],
    });
  }
  return items.sort((a, b) => compare(a.op.name, b.op.name));
}

function details(grid, row) {
  const { entry: e, op, checks, tag, needsReview, period } = row;
  const subtitle = e.directions.map((k) => dirLabels[k]).join(' und ') || 'Richtung offen';
  const levels = e.levels.map((k) => LEVELS[k]).join(' · ') || 'Ebene offen';
  const links = [
    ...new Set([
      e.link,
      ...e.sources,
      ...checks.flatMap((t) => (t.serviceStatus === 'interrupted' ? t.sources : [...t.sources, t.link])),
    ]),
  ];
  const caps = checks.filter((t) => ['day', 'quick'].includes(t.kind));
  const output = caps
    .map(
      (q) =>
        '<li><strong>' +
        h(dirLabels[q.direction]) +
        ' · ' +
        h(precheckRange(q)) +
        '</strong><br><span>' +
        h(q.caveat) +
        '</span>' +
        (q.link !== e.link && !needsReview ? '<br>' + source(grid, q.link, 'Abfrage öffnen') : '') +
        '</li>',
    )
    .join('');
  const href =
    e.grade === 'unverified'
      ? 'Portal prüfen'
      : e.grade === 'listed' && e.link === 'tenRef'
        ? 'Zum Verzeichnis'
        : e.kind === 'check'
          ? 'Zur Vorabfrage'
          : e.kind === 'distance'
            ? 'Zur Entfernungsprüfung'
            : 'Zur Betreiberseite';
  return `<details class="access-item" data-access-op="${h(op.id)}">
 <summary><span><strong>${h(op.name)}</strong><small>${h(op.role === 'tso' ? 'Übertragungsnetz' : 'Verteilnetz')}</small></span><span>${h(types[e.kind])}<small>${h(subtitle)}</small></span><span>${h(period)}<small>${h(levels)}</small></span>
 ${pill(tag, tag === 'Betreiberhinweis' ? '' : 'caution')}</summary>
 <div class="access-body">
 <div><h3>${h(e.title)}</h3><p>${h(e.note)}</p>
 ${output ? '<h4>Abfragegrenzen</h4><ul>' + output + '</ul>' : ''}</div>
 <div class="access-meta"><p>Sichtung <b>${h(formatDay(e.observed))}</b><br>Erneut prüfen bis <b>${h(formatDay(row.due))}</b></p>
 ${needsReview ? '<p class="hint">Stand und Zugang vor einer Entscheidung erneut prüfen.</p>' : source(grid, e.link, href)}
 ${sources(grid, links)}</div></div></details>`;
}

export function accessList(grid, day, filter) {
  const rows = accessRows(grid, day, filter),
    ops = new Set(rows.map((r) => r.op.id));
  const counter = ops.size + ' von ' + grid.operators.length + ' Betreiberprofilen';
  const reset = Object.values(filter || {}).some(Boolean)
    ? '<button type="button" class="text-button" data-capacity-mode="access" data-clear-access>Filter zurücksetzen</button>'
    : '';
  if (!rows.length) {
    const op = grid.operators.find((row) => row.id === filter?.operator);
    const fallback =
      op?.portal && grid.sources[op.portal] && filter.type !== 'review'
        ? '<p>' + source(grid, op.portal, 'Allgemeiner Netzzugang · ' + op.name) + '</p>'
        : '';
    return (
      '<p role="status" class="pub-empty">' +
      (filter?.type === 'review'
        ? 'Für diesen Filter ist keine Wiedervorlage fällig.'
        : 'Für diesen Filter ist kein Auskunftsweg erfasst. Eine fehlende Angabe lässt die verfügbare Leistung offen.') +
      '</p>' +
      fallback +
      reset
    );
  }
  return (
    '<div class="access-count"><p role="status"><strong>' +
    h(counter) +
    '</strong> · Details und Quellen aufklappen.</p>' +
    reset +
    '</div>' +
    rows.map((r) => details(grid, r)).join('')
  );
}

function select(name, caption, values, selected) {
  return (
    '<div><label for="access-' +
    name +
    '">' +
    h(caption) +
    '</label><select id="access-' +
    name +
    '" data-access-filter="' +
    name +
    '">' +
    Object.entries(values)
      .map(
        ([v, title]) =>
          '<option value="' +
          h(v) +
          '"' +
          (selected === v ? ' selected' : '') +
          '>' +
          h(title) +
          '</option>',
      )
      .join('') +
    '</select></div>'
  );
}
export function accessPanel(grid, day, filter = {}) {
  const opNames = Object.fromEntries(
    [...grid.operators].sort((a, b) => compare(a.name, b.name)).map((op) => [op.id, op.name]),
  );
  const expanded = Boolean(filter.direction || filter.level || filter.type);
  return `<section class="atlas-group"><h2>Anschlussmöglichkeiten prüfen</h2>
 <p class="lead">Karten und Vorabfragen liefern Hinweise. Nur der Netzbetreiber kann Ihrem Grundstück Leistung zusagen.</p>
 <div class="access-filters paper">
 ${select('operator', 'Netzbetreiber', { '': 'Alle Betreiber', ...opNames }, filter.operator)}
 <button type="button" class="access-toggle text-button" data-advanced-access aria-expanded="${expanded}" aria-controls="access-options">Richtung, Ebene und Auskunftsart</button>
 <div id="access-options">
 ${select('direction', 'Richtung', { '': 'Alle Richtungen', ...dirLabels }, filter.direction)}
 ${select('level', 'Spannungsebene', { '': 'Alle Ebenen', lv: LEVELS.lv, mv: LEVELS.mv, hv: LEVELS.hv, ehv: LEVELS.ehv }, filter.level)}
 ${select('type', 'Auskunftsart', { '': 'Alle Auskunftsarten', ...types, review: 'Wiedervorlage fällig' }, filter.type)}
 </div></div>
 <div id="access-list">${accessList(grid, day, filter)}</div>
 <p class="hint">Die Sichtung datiert unsere Prüfung. Der Kartenstand stammt vom Betreiber. Zieljahre sind mögliche Inbetriebnahmen. Eine Portalgrenze bezeichnet zulässige Eingaben. Freie Leistung für ein Grundstück erfordert einen eigenen Nachweis. Aufrufe öffnen die externe Seite ohne Übergabe Ihrer Projektdaten.</p>
 <button type="button" class="text-button" data-screen="areas">Vorhaben nach Leistung prüfen →</button></section>`;
}
export function capacitySwitch(active = 'notices') {
  return (
    '<div role="group" aria-label="Kapazitätsansicht" class="capacity-switch">' +
    [
      ['notices', 'Vergabemengen'],
      ['access', 'Karten und Portale'],
      ['works', 'Netzausbau'],
    ]
      .map(
        ([key, title]) =>
          '<button type="button" data-capacity-mode="' +
          key +
          '" aria-pressed="' +
          (key === active) +
          '">' +
          title +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
