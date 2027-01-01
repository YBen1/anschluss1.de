import { changeIndex, changeAt, changeHTML } from './operator-changes.js';
import { escapeHTML as h, external } from './markup.js';
import { number, formatDay } from './project.js';
import { planningDay } from './power.js';
import { source, sources } from './evidence.js';

const perPage = 24;
const fold = (v) =>
  String(v || '')
    .toLocaleLowerCase('de-DE')
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/ue/g, 'u')
    .replace(/oe/g, 'o')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
const directoryCache = new WeakMap();
const closedMark = (actor) => (actor.closed === true ? 'Ja' : actor.closed === false ? 'Nein' : 'Offen');

function indexed(grid) {
  const prior = directoryCache.get(grid);
  if (prior) return prior;
  const profiles = new Map(grid.operators.map((p) => [p.mastr, p]));
  const procedures = new Map(
    grid.operators.map((p) => [p.id, grid.procedures.filter((x) => x.operators.includes(p.id)).length]),
  );
  const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  const transfers = changeIndex(grid);
  const rows = grid.actors
    .map((actor) => {
      const operator = profiles.get(actor.id);
      const count = operator ? procedures.get(operator.id) : 0;
      const changes = transfers.filter(({ change: c }) => [c.before, c.after].includes(actor.id));
      const names = changes.flatMap(({ change: c }) => [
        ...c.places,
        ...(actor.id === c.before ? c.formerNames : []),
      ]);
      const tokens = [actor.name, actor.id, operator?.name, ...(operator?.aliases || []), ...names]
        .filter(Boolean)
        .map(fold);
      return { actor, operator, count, tokens, changes };
    })
    .sort(
      (a, b) =>
        Number(!a.actor.name) - Number(!b.actor.name) ||
        collator.compare(a.actor.name || a.actor.id, b.actor.name || b.actor.id) ||
        a.actor.id.localeCompare(b.actor.id),
    );
  directoryCache.set(grid, rows);
  return rows;
}

export function searchActors(grid, query = '', mode = 'all', page = 1) {
  const parts = query.trim().split(/\s+/).map(fold).filter(Boolean);
  const hits = indexed(grid).filter((row) => {
    if (mode === 'profile' && !row.count) return false;
    if (mode === 'transfers' && !row.changes.length) return false;
    if (mode === 'closed' && row.actor.closed !== true) return false;
    if (mode === 'unspecified' && row.actor.closed !== null) return false;
    return parts.every((t) => row.tokens.some((s) => s.includes(t)));
  });
  const pages = Math.max(1, Math.ceil(hits.length / perPage));
  page = Number.isSafeInteger(page) ? Math.max(1, Math.min(pages, page)) : 1;
  return { page, pages, total: hits.length, rows: hits.slice((page - 1) * perPage, page * perPage) };
}

export function registerPanel(grid, state) {
  const origin = grid.sources['mastr-actors'];
  const filtered = grid.actors.filter((a) => !a.name).length;
  return `<section class="atlas-group actors-group"><h2>Stromnetzbetreiber</h2>
  <p class="lead">${number(grid.actors.length)} Einträge am ${formatDay(origin.checked)} · ${grid.operators.length} mit Verfahren. Zuständigkeit je Adresse und Spannungsebene prüfen.</p>
  ${planningDay() >= origin.reviewOn ? '<p class="notice warn">Die Aktualitätsprüfung des Registers ist fällig.</p>' : ''}
  <div class="directory-query"><div><label for="actor-search">Unternehmen oder MaStR-Nummer</label><input id="actor-search" type="search" autocapitalize="off" autocomplete="off" maxlength="160" placeholder="z. B. E.DIS oder SNB…" value="${h(state.query)}" aria-controls="actor-results"></div>
  <div><label for="actor-filter">Auswahl</label><select id="actor-filter">${[
    ['all', 'Alle Stromnetzbetreiber'],
    ['profile', 'Mit Vergabeverfahren'],
    ...(grid.transfers?.length ? [['transfers', 'Mit Betreiberwechsel']] : []),
    ['closed', 'Geschlossenes Verteilernetz'],
    ['unspecified', 'Netzangabe fehlt'],
  ]
    .map(
      ([key, title]) =>
        '<option value="' +
        key +
        '"' +
        (key === state.mode ? ' selected' : '') +
        '>' +
        h(title) +
        '</option>',
    )
    .join('')}</select></div></div>
  <div class="actor-attribution">Quelle · Bundesnetzagentur, ${source(grid, 'mastr-actors', 'Marktstammdatenregister · Marktakteure')} · ${source(grid, 'gov-lic')}.
  <details><summary>Umfang und Bearbeitung</summary><p>Anschluss1 hat auf aktive Stromnetzbetreiber gefiltert, Felder gekürzt, ${filtered} Namen vorsorglich ausgelassen und Verfahrensprofile zugeordnet. „Nein“ im Registerfeld zum geschlossenen Verteilernetz belegt für sich allein keine allgemeine Versorgungspflicht. ${source(grid, 'mastr-terms', 'Nutzungsbedingungen')}</p></details></div>
  <div id="actor-results" class="paper"></div></section>`;
}
export function registerRows(grid, state, now = new Date()) {
  const r = searchActors(grid, state.query, state.mode, state.page);
  const relevant =
    state.mode === 'transfers' || state.query?.trim().length >= 3
      ? [...new Set(r.rows.flatMap((x) => x.changes))].map((row) => changeAt(grid, row, now))
      : [];
  const buttons =
    r.pages === 1
      ? ''
      : `<div class="register-actions"><button class="text-button" data-actor-page="${r.page - 1}" ${r.page === 1 ? 'disabled' : ''}>Zurück</button><span>${r.page} / ${r.pages}</span><button class="text-button" data-actor-page="${r.page + 1}" ${r.page === r.pages ? 'disabled' : ''}>Weiter</button></div>`;
  return `<div class="row-title"><p class="listing-total" role="status" tabindex="-1">${number(r.total)} ${r.total === 1 ? 'Eintrag' : 'Einträge'}${r.pages > 1 ? ' · Seite ' + r.page : ''}</p>${buttons}</div>
  ${changeHTML(grid, relevant, 'register')}
  ${
    r.total
      ? `<div class="actor-line actor-labels" aria-hidden="true"><span>Unternehmen · MaStR-Nummer</span><span>Geschlossenes Verteilernetz</span><span>Vergabeverfahren</span></div>
  <ul class="actor-list">${r.rows
    .map(
      ({ actor: a, operator: o, count }) => `<li class="actor-line">
    <div><strong>${h(a.name || 'Name ausgeblendet')}</strong><small>${h(a.id)}</small></div>
    <div><span class="actor-tag">Geschlossenes Verteilernetz · </span>${closedMark(a)}</div>
    <div>${count ? `<button class="text-button" data-actor-op="${h(o.id)}" aria-label="Vergabeverfahren von ${h(o.name)} öffnen">${count} Verfahren →</button>` : '<small>Verfahren offen</small>'}</div>
  </li>`,
    )
    .join('')}</ul>`
      : '<p class="empty-state">Kein Eintrag gefunden. Prüfen Sie die Nummer, kürzen Sie den Namen oder ändern Sie die Auswahl.</p>'
  }
  ${r.pages > 1 ? '<div class="register-bottom">' + buttons + '</div>' : ''}`;
}

const types = {
  verified: 'Qualitätsgesichert',
  operational: 'Betrieblich',
  forecast: 'Prognose',
  profile: 'Lastprofil',
  loss: 'Verluste',
};
const reporting = {
  zone: 'Regelzone',
  network: 'Netzgebiet',
  balancing: 'Bilanzierungsgebiet',
  generatingUnit: 'Erzeugungseinheit',
};
const cadence = { quarter: 'viertelstündlich', day: 'täglich', week: 'wöchentlich', month: 'monatlich' };
export function reportingHTML(grid) {
  const feeds = [...grid.feeds].sort(
    (a, b) => a.from.localeCompare(b.from) || a.section.localeCompare(b.section),
  );
  const dates = Array.from(new Set(feeds.map((x) => x.from)));
  return `<article class="paper reporting">
 <div class="eyebrow">Bundesnetzagentur · HEDWIG</div>
 <h3>Wann werden Stromflüsse gemeldet?</h3>
 <p>Die Termine markieren den frühesten Meldebeginn an die Bundesnetzagentur. Für die öffentliche Nutzung muss jede Reihe gesondert geprüft werden. Der Katalog enthält bislang den Meldeplan, keine Messwerte.</p>
 <p class="hint">Auflösung jeweils 15 Minuten. MW beschreibt Leistung, kWh die Energiemenge im Intervall. Betriebsdaten können Schätzungen enthalten. Eine geprüfte Fassung ersetzt die vorläufige Reihe.</p>
 ${dates
   .map((date) => {
     const rows = feeds.filter((f) => f.from === date);
     return `<details class="feed-group"><summary><span>${formatDay(date)}</span><span>${h({ '2027-04-01': 'Netzlast und erste Energieträger', '2027-09-01': 'Batterien, Verbrauch und geprüfte Werte', '2028-01-01': 'Prognosen für Batterien und Wasserstoff', '2028-04-01': 'Frühestens ab Registrierung der Marktlokationen' }[date] || 'Weitere Reihen')}</span><small>${rows.length}</small></summary>${rows
       .map(
         (
           f,
         ) => `<div class="feed-line"><div><strong>${h(f.title)}</strong><small>${h(types[f.metric])} · ${h(f.unit)} · ${h(cadence[f.cycle])}</small></div>
   <div><p>${h(f.caveat)}</p><small>Meldung je ${h(reporting[f.scope])} · Veröffentlichung je ${h(reporting[f.publicationScope])} · ${external(grid.sources[f.source].url + '#page=' + f.pages.split('–')[0], 'Anhang ' + f.section + ', S. ' + f.pages)}</small></div></div>`,
       )
       .join('')}</details>`;
   })
   .join('')}
 ${sources(grid, ['hed-law', 'hed-annex', 'hed-info', 'bn-hub'])}
 </article>`;
}
