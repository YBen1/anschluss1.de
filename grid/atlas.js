import { projectStorage } from './project-store.js';
import { candidateRequest, omittedLocalFacts } from './candidate.js';
import { actionPath, nextStepsHTML } from './shortlist.js';
import { scenarioOptions, comparisonChange, updateComparisonOptions } from './scenario.js';
import { attachElectrolysis, planningSwitch } from './electrolysis-view.js';
import { regionNames } from './regions.js';
import { networkPanel, updateNetwork } from './expansion-view.js';
import { accessRows, accessList, accessPanel, capacitySwitch } from './access.js';
import { tenderPanel, tenderRows } from './market-view.js';
import { tracks } from './markets.js';
import { changeMatches, changeHTML } from './operator-changes.js';
import { findAreas } from './territories.js';
import { escapeHTML as h, external } from './markup.js';
import { number, projectLabel, formatDay, PROJECT_TYPES, DIRECTIONS, districtTarget } from './project.js';
import { routeSummary } from './precheck.js';
import { LEVELS, planningDay, dayStatus } from './power.js';
import {
  compareOperators,
  procedureLead,
  windowStatus,
  WINDOW_MODES,
  EVENT_KINDS,
  applicationLabel,
  METHODS,
  evidenceAt,
  FIT,
} from './decision.js';
import { sectorReport, networkReport, surveyRows, SECTORS, NETWORKS } from './statistics.js';
import {
  source,
  sources,
  ruleHTML,
  eventTime,
  GROUPS,
  pill,
  levelsText,
  indicatorHTML,
} from './evidence.js';
import { registerPanel, registerRows, reportingHTML } from './register.js';
import { PLAN_TECH, planPower, planShare, planReport } from './plans.js';
import { publications, publicationPanel, publicationResults } from './publications.js';
import { lawPanel } from './statutes.js';
import { attachPlans } from './plans-view.js';
import { developmentsHTML } from './developments.js';
import { catalogUpdates } from './catalog.js';
export { regionNames } from './regions.js';
const groups = {
  actors: 'MaStR-Einträge',
  feeds: 'Meldestufen',
  indicators: 'Regionalangaben',
  publications: 'Vergabemengen',
  markets: 'Ausschreibungen',
  developments: 'Projektbeispiele',
  expansions: 'Ausbauvorhaben',
  transfers: 'Netzbetreiberwechsel',
  plans: 'Gruppen geplanter Einheiten',
  electrolysis: 'Elektrolyse nach Region und Status',
  statutes: 'Geprüfte XML-Fassungen',
  prechecks: 'Vorabfragen',
  access: 'Auskunftswege',
  operators: 'Betreiberprofile',
  sources: 'Quellen',
  procedures: 'Verfahren',
  rules: 'Regelhinweise',
  tariffs: 'Preisblätter',
  capacity: 'Leistungsangaben',
  statistics: 'Statistikzeilen',
  projects: 'Projektarten',
  policies: 'Nutzungsregeln',
  topics: 'Behördenthemen',
  surveys: 'Erhebungen',
};
const percent = (n) => (n == null ? 'Offen' : number(n, 1) + ' %');
const quantity = (row, key = 'power') =>
  row?.[key] == null ? 'Offen' : number(row[key]) + ' ' + h(row[key === 'power' ? 'unit' : 'energyUnit']);
const tabNames = {
  areas: 'Netzgebiete',
  publications: 'Kapazität',
  actors: 'Betreiber',
  rounds: 'Vergabeverfahren',
  plans: 'Planungen',
  stats: 'Nutzung & Statistik',
  agency: 'Bundesnetzagentur',
  law: 'Regelwerke',
  history: 'Änderungen',
};
const table = (caption, cols, body) =>
  `<div class="table-scroll" tabindex="0" role="region" aria-label="${h(caption)}"><table><thead><tr>${cols.map((c) => '<th scope="col">' + h(c) + '</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const option = (value, label, selected) =>
  `<option value="${h(value)}" ${value === selected ? 'selected' : ''}>${h(label)}</option>`;
const options = (items, selected) =>
  Object.entries(items)
    .map(([v, label]) => option(v, label, selected))
    .join('');
const searchText = (v) =>
  String(v || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss');
const matches = (q, ...texts) =>
  searchText(q)
    .split(/\s+/)
    .every((t) => searchText(texts.join(' ')).includes(t));
const countLabel = (n, term, many = term + 'e') => n + ' ' + (n === 1 ? term : many);
const empty = (message) => '<div class="empty-state">' + h(message) + '</div>';
export const scenarios = {
  storage: {
    label: '20 MW Speicher · Brandenburg',
    state: 'DE-BB',
    values: {
      power: 20,
      unit: 'MW',
      project: 'storage',
      direction: 'both',
      storage: 'unknown',
      level: 'mv',
      energyMWh: 40,
      change: 'new',
      redundancy: 'single',
    },
  },
  datacenter: {
    label: '15 MVA Rechenzentrum · bundesweit',
    state: '',
    values: {
      power: 15,
      unit: 'MVA',
      project: 'datacenter',
      direction: 'draw',
      level: 'mv',
      change: 'new',
      duration: 'permanent',
      service: 'ordinary',
      aggregate: 'yes',
      redundancy: 'single',
    },
  },
};

function usageOverview(data, r) {
  const plans = data.sources['mastr-plans-2027'] && data.plans ? planReport(data, 2027) : null;
  const [biggest, runnerUp] = plans?.groups ?? [];
  const first = biggest && biggest.netW > (runnerUp?.netW ?? 0) ? biggest : null;
  const text = first
    ? h(PLAN_TECH[first.code]) + ' · ' + h(planShare(first.share))
    : 'Keine eindeutige Rangfolge';
  const notice = data.topics.find((e) => e.id === 'mastr-stat');
  const summary = r.leader
    ? h(SECTORS[r.leader.sector]) + ' · ' + h(percent(r.leader.percent))
    : 'Keine eindeutige Rangfolge';
  return `<div class="usage-overview">
  <article>
    <h3>Geplante Anlagen 2027</h3>
    <strong>${text}</strong>
    <p>${plans ? 'Anteil an ' + h(planPower(plans.total.netW)) + ' Nettonennleistung. Nur gemeldete Einheiten über 1 MW.' : 'Registerauszug für die Auswahl fehlt.'}</p>
    ${plans ? '<button type="button" class="text-button" data-usage="plans">Anlagen filtern →</button>' : ''}
  </article>
  <article>
    <h3>Angebote für große Bezüge</h3>
    <strong>${summary}</strong>
    <p>Erste Vergaberunde im Übertragungsnetz. Anteil an ${quantity(r.total)} vom ${formatDay(r.survey.observed)}.</p>
    <button type="button" class="text-button" data-usage="offers">Vergabe im Detail ↓</button>
  </article>
  <article>
    <h3>Gemessener Bezug 2027</h3>
    <strong>Branchenanteile offen</strong>
    <p>Netzlast wird für ein Gebiet ausgewiesen. Die Zuordnung zu Verbrauchsbranchen fehlt hier.</p>
    <button type="button" class="text-button" data-usage="limits" aria-controls="usage-limits">Was zeigen die Quellen?</button>
  </article>
  </div>
  <details class="usage-limits" id="usage-limits"><summary>So lassen sich die Daten einordnen</summary>
   <div><h3>Registrierte Verbrauchseinheiten</h3>
   <p>${h(notice?.effect ?? 'Weitere Angaben über die Abgrenzung werden geprüft.')}</p>
   <h3>Leistung, Energiemenge und Auslastung</h3>
   <p>MW beziffert die Wirkleistung, MVA die Scheinleistung und MWh eine Energiemenge. Um die Auslastung zu bestimmen, bräuchte man Messwerte und die vereinbarte Leistung für dieselben Anschlüsse, Richtungen und Zeiträume.</p>
   ${sources(data, notice?.sources, true)}
   <button type="button" class="text-button" data-usage="reporting">Meldeplan der Bundesnetzagentur ↓</button></div>
  </details>`;
}

function projectEvidenceHTML(data) {
  const poll = sectorReport(data, 'nep-2027');
  if (!poll || !poll.leader || poll.leader.percent == null || poll.survey.basis !== 'project-poll') {
    return data.surveys.some((x) => x.id === 'nep-2027')
      ? '<p class="hint">Projektmeldungen für den Szenariorahmen sind hier nicht vergleichbar.</p>'
      : '';
  }
  const { leader, survey, total } = poll;
  const share = Math.round(leader.percent);
  const title = h(SECTORS[leader.sector]);
  const page = /^Folie (\d{1,3})\b/.exec(poll.source.ref)?.[1];
  const sourceButton = page
    ? external(poll.source.url.split('#')[0] + '#page=' + page, 'Abfrage auf Folie ' + page)
    : source(data, survey.source);
  const unknown = poll.details
    .filter((r) => r.power == null)
    .map((r) => (r.sector === 'otherLoad' ? 'weitere Lasten' : SECTORS[r.sector]))
    .join(', ');
  return `<details class="project-poll">
  <summary><span>Projektmeldungen für die Netzplanung 2027</span><strong>${title} · rund ${share} %</strong></summary>
  <div class="poll-detail"><div>
  <p class="eyebrow">${h(survey.period)}</p>
  <h3>${number(leader.power)} ${h(leader.unit)} von rund ${number(total.power)} ${h(total.unit)}</h3>
  <div class="poll-scale" aria-hidden="true"><i style="width:${share}%"></i></div>
  <p>Der Anteil für ${title} bezieht sich auf gemeldete Projektleistung. Die beiden Werte sind gerundet. Für andere Gruppen wird kein Einzelwert aus Balkenhöhen geschätzt.</p>
  ${unknown ? '<p class="hint">Einzelwerte offen für ' + h(unknown) + '.</p>' : ''}</div>
  <div><h3>Was erfasst die Abfrage?</h3>
  <p>${h(survey.scope)}</p><p>${h(survey.limit)}</p>
  ${data.electrolysis?.length ? '<button type="button" class="text-button" data-plan-mode="hydrogen">Elektrolyse nach Bundesland →</button><br>' : ''}
  ${sourceButton}${sources(data, survey.sources)}</div></div></details>`;
}

export function statsHTML(data) {
  const r = sectorReport(data, 'tso-1'),
    bn = networkReport(data, 'bn-apps'),
    all = networkReport(data, 'bn-grants'),
    stock = surveyRows(data, 'bn-stock');
  if (!r || !bn || !all || !stock)
    return empty('Die Vergleichsdaten sind unvollständig. Bitte Originalangaben prüfen.');
  const applied = r.rows.find((x) => x.stage === 'applied' && x.sector === 'total');
  const headline = r.leader
    ? SECTORS[r.leader.sector] + ' erhielten den größten Anteil der angebotenen Leistung.'
    : 'Die größte Einzelgruppe lässt sich nicht zuverlässig bestimmen.';
  const scale = r.details
    .map(
      (row) => `<div class="bar-item"><div><strong>${h(SECTORS[row.sector])}</strong>
 <span>${quantity(row)}${row.percent == null ? '' : ' · ' + percent(row.percent)}</span></div>
 ${row.percent != null ? `<div class="bar" aria-hidden="true"><i style="width:${row.percent}%"></i></div>` : '<div class="no-measure">Leistung im Einzelnen offen</div>'}
 <small>${number(row.count)} ${row.count === 1 ? 'Angebot' : 'Angebote'} · ${percent(row.byCount)} der Fälle</small></div>`,
    )
    .join('');
  const rows = bn.byNetwork
    .map(
      (n) => `<tr><th scope="row">${h(NETWORKS[n.network])}</th>
 <td>${quantity(n.applied)}<small>${number(n.applied.count)} Anfragen</small></td>
 <td>${quantity(n.committed)}<small>${number(n.committed.count)} Zusagen</small></td>
 <td>${percent(n.byPower)}<small>Anteil der Leistung</small></td><td>${percent(n.byCount)}<small>Anteil der Fälle</small></td></tr>`,
    )
    .join('');
  return `<section class="atlas-group">
 <h2>Wofür wird Anschlussleistung genutzt?</h2>
 <p class="lead">Für 2027 liegt hier noch keine bundesweite Messreihe zur tatsächlichen Nutzung nach Branchen vor. Die Anteile bei Planungen und Angeboten haben unterschiedliche Bezugsgrößen.</p>
 ${usageOverview(data, r)}
 ${projectEvidenceHTML(data)}
 <div class="stats-pair">
 <article class="paper stats-story"><div class="eyebrow">Übertragungsnetz · Angebote</div>
 <h3>${h(headline)}</h3>
 <p>${h(r.survey.period)}. ${h(r.survey.scope)}</p>
 <div class="stat-numbers"><div><strong>${quantity(applied)}</strong><small>${number(applied.count)} Anfragen</small></div><div><strong>${quantity(r.total)}</strong><small>${number(r.total.count)} Angebote</small></div></div>
 <p>${h(r.survey.limit)}</p>
 ${r.remainder ? `<p class="hint">Aus gerundeten Summen verbleiben rechnerisch rund ${number(r.remainder.power)} GW für ${h(r.remainder.sectors.map((x) => SECTORS[x]).join(' und '))} zusammen. Die Einzelwerte sind offen.</p>` : ''}
 ${sources(data, [r.survey.source, 'tso-outcomes-2'])}
 </article>
 <figure class="paper stat-bars"><figcaption>Leistung nach Projektart <small>Anteil an ${quantity(r.total)}</small></figcaption>${scale}<p class="hint">Abgeleitete Anteile aus gerundeten Veröffentlichungen. Sortiert nach bekannter Leistung.</p></figure>
 </div>
 <article class="paper survey"><div class="eyebrow">Bundesnetzagentur · SMARD</div>
 <h3>${h(bn.survey.title)}</h3>
 <p>${h(bn.survey.period)}. ${h(bn.survey.scope)}</p>
 ${table('Großbatterien im selben Jahrgang', ['Netz', 'Beantragt', 'Zugesagt', 'Leistung', 'Anzahl'], rows)}
 <p class="hint">${h(bn.survey.limit)} Der Anteil ist eine Beobachtung des Jahrgangs. Daraus lässt sich keine Erfolgswahrscheinlichkeit für ein einzelnes Projekt ableiten.</p>
 <details class="evidence"><summary>Ältere Anträge und Anlagenbestand einordnen</summary>
 <p><strong>${h(all.survey.period)}</strong> · ${number(all.byNetwork[0].committed.count)} Zusagen über ${quantity(all.byNetwork[0].committed)}. ${h(all.survey.limit)}</p>
 <p><strong>${h(stock.survey.period)}</strong> · ${number(stock.rows[0].count)} Anlagen mit ${quantity(stock.rows[0])} Nettonennleistung und ${quantity(stock.rows[0], 'energy')}. ${h(stock.survey.limit)}</p></details>
 ${sources(data, [bn.survey.source])}</article><article class="paper regional"><div class="eyebrow">Verteilernetze · Regionale Einzelangaben</div><h3>Nachfrage und geplanter Ausbau</h3>
 <p>Diese Beispiele betreffen unterschiedliche Größen. Weder die Anfragen noch der geplante Zuwachs belegen, wie viel Leistung an einem Standort vergeben werden kann.</p>
 ${indicatorHTML(data, data.indicators)}</article>${developmentsHTML(data, regionNames)}${reportingHTML(data)}</section>`;
}
export function activityHTML(grid, lastSeen) {
  const updates = catalogUpdates(grid, lastSeen);
  const today = planningDay();
  const pathDue = accessRows(grid, today, { type: 'review' }).length;
  const due = Object.entries(grid.sources)
    .filter(([, v]) => v.reviewOn <= today)
    .sort((a, b) => a[1].reviewOn.localeCompare(b[1].reviewOn));
  const changes = (obj) =>
    Object.entries(obj)
      .map(([k, v]) => number(v) + ' ' + (groups[k] ?? k))
      .join(' · ');
  return `<section class="atlas-group"><h2>Welcher Stand ist geprüft?</h2>
 <p class="lead">Stand ${grid.meta.version} · Bei jedem neuen Datenpaket vergleicht der Browser die Versionen. Eine Quelle mit fälliger Prüfung wird gekennzeichnet. Die Redaktion prüft Änderungen vor der Übernahme in die Projektregeln.</p>
 ${updates ? '<div class="notice">Seit dem zuletzt angesehenen Stand ' + lastSeen + ' wurden folgende Einträge bearbeitet. ' + h(changes(updates.sums)) + (updates.complete ? '' : ' · Sichtbarer Ausschnitt') + '</div>' : ''}
 ${lawPanel(grid, today)}
 ${pathDue ? '<button type="button" class="text-button" data-capacity-mode="access" data-due-access>Auskunftswege zur Nachprüfung · ' + pathDue + ' →</button>' : ''}
 <article class="paper"><div class="row-title"><h3>Quellen zur Nachprüfung</h3>${pill(due.length + ' fällig', due.length ? 'caution' : '')}</div>
 <p class="hint">Stichtag ${formatDay(today)}. Eine Wiedervorlage zeigt Prüfbedarf an. Der Inhalt kann weiterhin gelten.</p>
 ${
   due.length
     ? sources(
         grid,
         due.map((x) => x[0]),
       )
     : ''
 }</article>
 <article class="paper"><h3>Versionen im Verlauf</h3>
 ${grid.meta.history.map((z) => `<div class="change-line"><strong>Stand ${number(z.version)}</strong><div><small>${h(new Date(z.recorded).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))} Uhr Berlin</small><p>${h(changes(z.datasets))}</p><small>${z.totals.add || 0} neu · ${z.totals.change || 0} geändert · ${z.totals.withdraw || 0} zurückgenommen</small></div></div>`).join('')}
 <p class="hint">Änderungen betreffen auch Quellen und Zuordnungen. Sie sind kein Maß für die Zahl neu verfügbarer Anschlüsse.</p></article></section>`;
}
function areaSecondary(s) {
  const both = s.values.direction === 'both';
  const filter = {
    all: 'Alle Prüfwege',
    window: 'Antragsfrist läuft',
    guide: 'Anmeldeweg ohne Datumsangabe',
    day: 'Mit Tagesauskunft',
    quick: 'Mit Schnellprüfung',
    within: 'Abfragebereich passt',
    clarify: 'Grenze oder Eingabe klären',
    map: 'Mit Übersichtskarte',
    distance: 'Mit Entfernungsprüfung',
  };
  return `<div class="extra-in" ${both ? '' : 'hidden'}><label for="area-feed-power">Einspeiseleistung</label><div class="power-field"><input type="number" step="any" min="0.000001" id="area-feed-power" placeholder="Offen" inputmode="decimal" value="${h(s.values.feedPower)}"><select id="area-feed-unit" aria-label="Einheit der Einspeisung">${options({ MW: 'MW', kW: 'kW', MVA: 'MVA', kVA: 'kVA' }, s.values.feedUnit ?? 'MW')}</select></div>
 <button class="text-button feed-copy" type="button" id="area-copy" ${!both || s.values.feedPower != null || !(Number(s.values.power) > 0) ? 'hidden' : ''}>Bezugswert übernehmen</button></div>
 <div class="extra-in" ${['storage', 'mixed'].includes(s.values.project) ? '' : 'hidden'}><label for="area-energy">Speicherinhalt (MWh)</label><input id="area-energy" type="number" step="any" inputmode="decimal" min="0.000001" placeholder="Offen" value="${h(s.values.energyMWh)}"></div>
 <div class="area-place"><label for="area-place">Ort oder Betreiber</label><input id="area-place" type="search" placeholder="Ortsteil, Name, SNB…" autocomplete="off" spellcheck="false" maxlength="96" aria-controls="scenario-results" value="${h(s.place || '')}"></div>
 <div class="compare-route"><label for="area-route">Prüfweg filtern</label><select id="area-route">${options(filter, s.route || 'all')}</select></div>`;
}
export function fitsView(row, filter) {
  const { result } = row;
  const a = result.prechecks ?? [];
  switch (filter) {
    case 'window':
    case 'guide':
      return actionPath(row)?.kind === filter;
    case 'quick':
    case 'day':
    case 'map':
    case 'distance':
      return a.some((x) => x.route.kind === filter);
    case 'within':
      return (
        a.length > 0 &&
        a.every((x) => x.fit === 'range' && x.proof.current) &&
        (result.req.direction !== 'both' || new Set(a.map((x) => x.route.direction)).size === 2)
      );
    case 'clarify':
      return a.some((x) => !x.proof.current || ['boundary', 'input', 'scope','interrupted'].includes(x.fit));
    default:
      return true;
  }
}
export function areaPanel(s) {
  return `<section class="atlas-group"><div class="area-heading"><div><h2>Welches Netzgebiet kommt infrage?</h2>
 <p class="lead">Prüfwege vergleichen. Die Zusage für den Standort gibt der Betreiber.</p></div>
 <div class="scenario-tools"><span>Beispiele</span>${Object.entries(scenarios)
   .map(
     ([id, e]) => '<button class="button compact" data-scenario="' + id + '">' + h(e.label) + '</button>',
   )
   .join('')}<button class="text-button" data-current="true">Planerwerte nutzen</button></div></div>
 <div class="atlas-query paper">
 <div><label for="area-state">Bundesland</label><select id="area-state">${option('', 'Alle Bundesländer', s.state)}${options(regionNames, s.state)}</select></div>
 <div><label for="area-type">Vorhaben</label><select id="area-type">${options(PROJECT_TYPES, s.values.project)}</select></div>
 <div><label for="area-level">Anschlussebene</label><select id="area-level">${options({ auto: 'Alle Ebenen', ...LEVELS }, s.values.level)}</select></div>
 <div><label for="area-power" id="area-power-label">Anschlussleistung</label><div class="power-field"><input type="number" step="any" min="0.000001" id="area-power" inputmode="decimal" value="${h(s.values.power)}"><select id="area-unit" aria-label="Leistungseinheit im Vergleich">${options({ MW: 'MW', MVA: 'MVA', kW: 'kW', kVA: 'kVA' }, s.values.unit)}</select></div></div>
 ${areaSecondary(s)}
 ${scenarioOptions(s.values)}
 </div>
 <div id="scenario-results"></div></section>`;
}
export function areaRows(data, s, now = new Date()) {
  const all = compareOperators(data, s.values, { state: s.state || null, now });
  const changes = changeMatches(data, s.place, s.state, s.values.level, now);
  const areas = findAreas(all, s.place, changes,
    (op) => districtTarget(op, data, s.values.level, planningDay(now)));
  const results = areas.matches.filter((x) => fitsView(x, s.route));
  const warnings = areas.exceptions
    .map(
      (x) =>
        '<div class="notice warn district-exception"><b>' +
        h(x.places.join(', ')) +
        '</b> · ' +
        (x.alternative
          ? 'Die Ortsteiltabelle von ' + h(x.op.name) + ' nennt ' + h(x.alternative.name) +
            ' als Netzbetreiber. Netzpunkt und Spannungsebene dort bestätigen. '
          : 'Das Gebietsverzeichnis von ' + h(x.op.name) + ' nimmt ' +
             (x.places.length > 1 ? 'diese Ortsteile' : 'diesen Ortsteil') +
             ' ausdrücklich aus. Zuständigkeit am Netzpunkt klären. ') +
        source(data, x.source, 'Gebietshinweis') +
        '</div>',
    )
    .join('');
  const noHits = s.place?.trim() && !areas.matches.length;
  const helper = noHits
    ? areas.exceptions.length
      ? 'Kein weiteres passendes Profil. Die Ausnahme belegt keine andere Zuständigkeit.'
      : 'Kein passendes Profil für die Suche und die gewählten Filter. Ortsteile sind nur für einzelne Betreiber erfasst.'
    : null;
  const rows = results
    .map(({ op, group, why, result: r }) => {
      const locality = areas.included.get(op.id);
      const openDeadline = actionPath({ op, group, result: r })?.event;
      const next = openDeadline ?? r.upcoming[0]?.event;
      const deadline = next
        ? `<strong>${h(eventTime(next))}</strong><small>${h(EVENT_KINDS[next.kind] || 'Termin')} · ${h(next.label)}</small>`
        : '<span>Offen</span>';
      const { entry: q, title } = procedureLead(r);
      const facts = r.capacity.filter((x) => x.context !== 'archive' && x.context !== 'outside');
      const submitted = r.capacity.find(
        (x) =>
          x.context === 'submitted' &&
          r.applicable.some((path) => path.profile.id === x.record.process && path.fit === 'possible'),
      )?.record;
      const zero = r.zeroRound
        .map((x) => h(x.record.original) + ' ' + h(x.record.availability === 'fixed' ? 'fest' : 'flexibel'))
        .join(' · ');
      return `<tr data-operator-row="${h(op.id)}"><td data-label="Betreiber"><strong>${h(op.name)}</strong><small>${h(op.area)}</small>${locality ? '<small>' + h(locality.places.join(', ')) + ' · ' + source(data, locality.source, 'Gebietshinweis') + ' · Netzpunkt bestätigen</small>' : ''}${r.mapYears ? '<small>Kartenjahre laut Verzeichnis · ' + h(r.mapYears.scope) + (r.mapYears.period ? ' · ' + h(r.mapYears.period) : '') + '</small>' + (r.mapYears.status !== 'overview' ? '<span class="route-note">' + h(r.mapYears.label) + '</span>' : '') : ''}</td>
 <td data-label="Verfahren">${pill(GROUPS[group], group === 'checkFirst' ? 'ok' : group === 'alternative' ? 'caution' : '')}
 <small>${q ? h(title) : h(why)}</small>${r.injection?.rows.length ? '<span class="route-note">Einspeisung · ' + h(r.injection.voltage) + '<br>' + h(r.injection.rows.map((n) => (n.kind === 'direct' ? 'Direkt' : 'Teilnetz') + ' bis ' + number(n.max) + ' MVA').join(' · ')) + '</span>' : ''}${q?.missing.length ? '<small>' + h(q.missing[0]) + '</small>' : ''}${r.prechecks?.length ? '<span class="route-note">' + h(routeSummary(r)) + '</span>' : ''}</td>
 <td data-label="${openDeadline ? 'Antrag bis' : 'Nächster Termin'}">${deadline}</td>
 <td data-label="Vergabe & Ort"><strong>${r.held ? 'Reservierungsstopp' : zero || (submitted ? h(submitted.original) + ' · Antragsfrist vorbei' : 'Offen')}</strong><small>${r.holds.length ? 'Status aktuell prüfen' : zero ? 'Nur diese regionale Runde' : submitted ? 'Regionale Runde ' + h(submitted.closedRound.year) + (submitted.availability === 'flexible' ? ' · flexibel' : ' · fest') + '. Restmenge offen.' : facts.length ? 'Bedingungen prüfen' : r.capacity.length ? 'Nur frühere Karte' : 'Keine Standortzusage'}</small></td>
 <td><button class="text-button" data-operator="${h(op.id)}" aria-label="${h(op.name)} im Detail prüfen">Details →</button></td></tr>`;
    })
    .join('');
  const req = all[0]?.result.req ?? s.values;
  const isStorage = req.project === 'storage' || req.project === 'mixed';
  const assumptions = [
    req.change === 'increase' ? 'Erhöhung' : 'Neuanschluss',
    req.duration === 'permanent'
      ? 'Daueranschluss'
      : req.duration === 'temporary'
        ? 'Befristet' + (req.durationMonths ? ' · ' + number(req.durationMonths) + ' Monate' : '')
        : '',
    req.targetDate ? 'Wunsch ' + formatDay(req.targetDate) : '',
    req.combined === 'yes' ? 'Gemeinsamer Netzpunkt' : '',
    req.service === 'ordinary' ? 'reguläres Projekt' : '',
    req.aggregate === 'yes' ? 'zusammengefasster Bedarf' : '',
    isStorage
      ? req.storage === 'grid'
        ? 'Netzladung'
        : req.storage === 'green'
          ? 'Grünstrom'
          : 'Ladestrom offen'
      : '',
    req.works === 'yes' ? 'Mit Erweiterungsbau' : req.works === 'no' ? 'Reine Leistungserhöhung' : '',
    req.maxActiveKW ? 'Maximale Wirkleistung ' + number(req.maxActiveKW) + ' kW' : '',
    req.generatorKW ? 'Neue Generator- oder Wechselrichterleistung ' + number(req.generatorKW) + ' kW' : '',
    req.ratedPower ? 'Anlagenleistung ' + number(req.ratedPower) + ' ' + req.ratedUnit : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="result-caption"><div><strong>${h(projectLabel(req))}</strong><small>${h(assumptions)}</small></div>
 <button class="text-button" data-apply-project>Im Planer bearbeiten →</button></div>
 ${s.omitted?.length ? '<p class="hint">Nur im bisherigen Planer berücksichtigt · ' + h(s.omitted.join(', ')) + '. Diese Angaben werden nicht auf andere Standorte übertragen.</p>' : ''}
 ${warnings}
 ${changeHTML(data, changes)}
 ${nextStepsHTML(results, s.route || 'all')}
 <div class="table-caption"><h3 role="status" aria-live="polite">${results.length}${s.place?.trim() || (s.route && s.route !== 'all') ? ' von ' + all.length : ''} Netzbetreiber im Pilotbestand</h3><span>Sortierung nach Prüfweg, dann Name</span></div>
 ${results.length ? table('Verfahrensvergleich', ['Netzbetreiber', 'Verfahrensstand', 'Frist oder Termin', 'Vergabemenge', 'Details'], rows) : empty(helper || (all.length ? 'Kein Betreiber passt zum ausgewählten Prüfweg. Wählen Sie „Alle Prüfwege“, um auch andere Anmeldewege zu sehen.' : 'Für diese Region und Netzebene liegt im Pilotbestand kein Betreiberprofil vor. Die Zuständigkeit direkt am Standort klären.'))}
 <p class="hint">Vorabfragen belegen keine freie Leistung. Fehlende Mengen sind unbekannt. Betreiberfristen können auch reine Rückmeldetermine sein. Geschlossene Netze sind ausgeblendet. Weitere Betreiber sind möglich.</p>`;
}
export function procedureRows(grid, query = '', operator = '', now = new Date(), when = 'all') {
  const notices = publications(grid, planningDay(now));
  const items = grid.procedures.flatMap((profile) => {
    const info = windowStatus(profile, grid, now);
    if (when !== 'all' && info.mode !== when) return [];
    return profile.operators.map((id) => ({ profile, info, op: grid.operators.find((x) => x.id === id) }));
  });
  const selected = items.filter(
    ({ profile: p, op }) =>
      (!operator || op.id === operator) &&
      matches(query, p.title, op.name, op.area, METHODS[p.method], p.summary, p.qualification),
  );
  const order = (x) => (x.info.next ? x.info.next.date + (x.info.next.time || '23:59') : 'z');
  selected.sort(
    (a, b) =>
      a.info.priority - b.info.priority ||
      (a.info.priority < 4 ? order(a).localeCompare(order(b)) : 0) ||
      a.op.name.localeCompare(b.op.name, 'de'),
  );
  if (!selected.length)
    return empty(
      when === 'all'
        ? 'Kein Verfahrensprofil gefunden. Suchbegriff kürzen oder alle Betreiber wählen.'
        : 'Kein passender Eintrag. Den Zeitraum auf „Alle Verfahren“ stellen oder den Betreiberfilter ändern.',
    );
  return (
    '<p class="listing-total" role="status">' +
    countLabel(selected.length, 'Zuordnung', 'Zuordnungen') +
    ' · ' +
    countLabel(new Set(selected.map((x) => x.profile.id)).size, 'Verfahrensprofil') +
    '</p>' +
    selected
      .map(({ profile: p, op, info }) => {
        const { next, schedule, proof, mode } = info,
          primary = p.operatorSources?.[op.id] || p.sources[0];
        const amounts = proof.current
          ? notices.filter((r) => r.op.id === op.id && r.profile.id === p.id && r.amount !== null)
          : [];
        const allocations = amounts.length
          ? '<p class="round-amount"><strong>Vergabemenge · ' +
            amounts
              .map((r) =>
                h(
                  (r.item.availability === 'fixed'
                    ? 'Fest '
                    : r.item.availability === 'flexible'
                      ? 'Flexibel '
                      : '') + r.record.original,
                ),
              )
              .join(' · ') +
            '</strong><br>' +
            h(amounts[0].item.note) +
            '</p>'
          : mode === 'open'
            ? '<p class="round-amount">Vergabemenge unbekannt. Die Frist belegt keine freie Leistung.</p>'
            : '';
        return `<article class="process-line">
   <div><small>${h(op.name)} · ${h(METHODS[p.method])} · ${h(levelsText(p.levels))}</small><h3>${h(p.title)}</h3><p>${h(p.summary)}</p>${allocations}<small>${h(op.area)}</small>
   <div class="inline-links"><button class="text-button" data-procedure="${h(p.id)}" data-op="${h(op.id)}">Voraussetzungen und Nachweise →</button>${source(grid, primary, 'Original')}</div></div>
   <div class="process-state">${pill(applicationLabel(schedule, proof), !proof.current || info.unconfirmedHour || ['tentative', 'schedule', 'check', 'hold', 'undated', 'maintenance'].includes(schedule.phase) ? 'caution' : '')}
    ${next ? '<b>' + h(eventTime(next)) + '</b><small>' + h(next.label) + '</small>' : '<small>Kein künftiger Termin im Bestand</small>'}
    </div></article>`;
      })
      .join('')
  );
}
export function createAtlas({ data, root, getRequest, getState, onAction }) {
  const day = planningDay(),
    todayYear = Number(day.slice(0, 4));
  const pubState = { operator: '', status: '' };
  let capacityMode = 'notices';
  const worksState = { operator: '', region: '', phase: '', year: '', text: '' };
  const accessState = { operator: '', level: '', type: '', direction: '' };
  const bidState = { track: 'all', year: 'all', hidePast: false, project: false };
  const planState = { filters: {}, year: 2027, split: 'tech', shown: 25 };
  let planMode = 'register';
  const electroState = { stage: 'all', region: '', order: 'joint' };
  let planLink = false;
  const actorState = { query: '', mode: 'all', page: 1 };
  let actorLink = false;
  let current = 'areas',
    lastSeen = null,
    query = '',
    operator = '',
    period = 'all',
    book = '',
    s;
  try {
    lastSeen = Number(projectStorage().getItem('anschluss1.grid.seen.v1')) || null;
  } catch {}
  const adopt = () => {
    const v = getRequest();
    s = {
      state: getState() || '',
      omitted: omittedLocalFacts(v),
      values: { ...candidateRequest(v, null, { fromPlanner: true }), mw: undefined },
    };
  };
  function setScreen(tab) {
    current = Object.hasOwn(tabNames, tab) ? tab : 'areas';
    const updates = catalogUpdates(data, lastSeen);
    root.innerHTML = `<div class="atlas-head"><div><h1>Netzdaten</h1><p>Planung ab ${todayYear} · ${data.actors.length} Registereinträge · ${data.operators.length} Betreiber im Detail · ${data.procedures.length} Verfahrensprofile</p></div>
   <button class="version-select" data-screen="history">Datenstand ${data.meta.version} ${updates ? '· Neu ' : ''}→</button></div>
   <nav class="tabs" aria-label="Bereiche der Netzdaten">${Object.entries(tabNames)
     .map(
       ([k, t]) =>
         '<button data-screen="' +
         k +
         '" ' +
         (current === k ? 'aria-current="page"' : '') +
         '>' +
         h(t) +
         '</button>',
     )
     .join('')}</nav>
   <select id="atlas-section" aria-label="Bereich der Netzdaten">${Object.entries(tabNames)
     .map(([key, title]) => option(key, title, current))
     .join('')}</select>
   <div id="atlas-content"></div>`;
    const body = root.querySelector('#atlas-content');
    if (current === 'publications')
      body.innerHTML =
        capacitySwitch(capacityMode) +
        (capacityMode === 'access'
          ? accessPanel(data, day, accessState)
          : capacityMode === 'works'
            ? networkPanel(data, day, worksState)
            : publicationPanel(data, day, pubState));
    if (current === 'plans') {
      body.innerHTML = planningSwitch(planMode) + '<div id="planning-panel"></div>';
      const panel = body.querySelector('#planning-panel');
      if (planMode === 'hydrogen') attachElectrolysis(panel, data, regionNames, electroState, day);
      else attachPlans(panel, data, regionNames, planState, day);
    }
    if (current === 'stats') body.innerHTML = statsHTML(data);
    if (current === 'actors') {
      body.innerHTML = registerPanel(data, actorState);
      renderActors();
    }
    if (current === 'history') {
      body.innerHTML = activityHTML(data, lastSeen);
      try {
        projectStorage().setItem('anschluss1.grid.seen.v1', String(data.meta.version));
        lastSeen = data.meta.version;
      } catch {}
    }
    if (current === 'agency') body.innerHTML = tenderPanel(data, day, bidState);
    if (current === 'rounds' || current === 'law') {
      const law = current === 'law';
      const opts = law
        ? Array.from(new Set(data.rules.map((u) => u.book)))
            .sort((a, b) => a.localeCompare(b, 'de'))
            .map((k) => option(k, k, book))
            .join('')
        : [...data.operators]
            .sort((a, b) => a.name.localeCompare(b.name, 'de'))
            .map((o) => option(o.id, o.name, operator))
            .join('');
      body.innerHTML = `<section class="atlas-group"><h2>${law ? 'Recht und Technik' : 'Aktuelle Vergabewege'}</h2><p class="lead">${law ? 'Anwendungszeiträume ab 2027. Die Texte fassen projektbezogene Prüfschritte zusammen. Maßgeblich sind die Originalfassungen.' : 'Wählen Sie ein Verfahren, um Ihre Planung mit den veröffentlichten Kriterien abzugleichen. Folgefristen betreffen bereits gestellte Anträge.'}</p>
    ${law ? '<p><a class="text-button" href="/recht" target="_blank" rel="noopener noreferrer">Rechtsprechung zu Vergabe, Ausbau und EEG ↗</a></p>' : ''}
    ${!law && planLink ? '<button class="text-button" data-screen="plans">← Zurück zu den Planungen</button>' : ''}
    ${!law && actorLink ? '<button class="text-button" data-screen="actors">← Zurück zur Betreibersuche</button>' : ''}
    <div class="directory-query ${law ? '' : 'with-window'}"><div><label for="grid-search">Suche</label><input id="grid-search" type="search" placeholder="${law ? 'Gesetz, Norm oder Thema' : 'Betreiber, Region oder Verfahren'}" value="${h(query)}"></div>
    <div><label for="grid-filter">${law ? 'Regelwerk' : 'Netzbetreiber'}</label><select id="grid-filter"><option value="">Alle anzeigen</option>${opts}</select></div>
   ${law ? '' : '<div><label for="grid-window">Antragsfenster</label><select id="grid-window">' + options(WINDOW_MODES, period) + '</select></div>'}</div>
    <div id="directory" class="paper"></div></section>`;
      directory();
    }
    if (current === 'areas') {
      if (!s) {
        try {
          adopt();
        } catch {
          s = structuredClone(scenarios.storage);
          s.initial = true;
        }
      }
      body.innerHTML = areaPanel(s);
      renderScenario();
    }
    root.querySelector('.tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function renderActors(focus = false) {
    const target = root.querySelector('#actor-results');
    if (!target) return;
    target.innerHTML = registerRows(data, actorState);
    if (focus) target.querySelector('.listing-total')?.focus();
  }
  function directory() {
    const list = root.querySelector('#directory');
    if (!list) return;
    if (current === 'rounds') list.innerHTML = procedureRows(data, query, operator, new Date(), period);
    else {
      const rules = data.rules.filter(
        (u) =>
          (!book || u.book === book) &&
          (!u.to || u.to >= day) &&
          matches(query, u.book, u.ref, u.title, u.required, u.impact),
      );
      list.innerHTML = rules.length
        ? '<p class="listing-total">' +
          countLabel(rules.length, 'Hinweis') +
          ' · ' +
          countLabel(new Set(rules.map((u) => u.book)).size, 'Regelwerk') +
          '</p>' +
          rules
            .map((rule) =>
              ruleHTML(data, {
                rule,
                scope: rule.from > day ? 'future' : rule.status === 'draft' ? 'draft' : 'reference',
                proof: evidenceAt(rule.sources, data, day),
              }),
            )
            .join('')
        : empty('Kein Prüfschritt gefunden. Filter ändern oder den Suchbegriff kürzen.');
    }
  }
  function renderScenario() {
    const target = root.querySelector('#scenario-results');
    if (!target) return;
    try {
      root.querySelector('#area-power-label').textContent =
        (s.values.change === 'increase' ? 'Zusätzliche ' : '') +
        (s.values.direction === 'feed' ? 'Einspeiseleistung' : 'Bezugsleistung');
      target.innerHTML =
        (s.initial
          ? '<p class="notice warn">Bitte die Eingaben im Planer prüfen. Hier ist ein Beispiel ausgewählt.</p>'
          : '') + areaRows(data, s);
    } catch (e) {
      target.innerHTML = '<div role="alert">' + h(e.message) + '</div>';
    }
  }
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (current === 'publications' && capacityMode === 'works' && el.id === 'works-text') {
      worksState.text = el.value;
      updateNetwork(root, data, day, worksState);
      return;
    }
    if (el.id === 'area-place') {
      s.place = el.value;
      renderScenario();
      return;
    }
    if (el.id === 'actor-search') {
      actorState.query = el.value;
      actorState.page = 1;
      renderActors();
    }
    if (el.id === 'grid-search') {
      query = el.value;
      directory();
    }
    if (el.id === 'area-feed-power' || el.id === 'area-energy') {
      if (el.id === 'area-feed-power') s.values.feedUnit ??= 'MW';
      s.values[el.id === 'area-feed-power' ? 'feedPower' : 'energyMWh'] = el.value || null;
      if (el.id === 'area-feed-power') updateComparisonOptions(root, s.values);
      renderScenario();
    }
    if (
      ['area-power', 'area-paired', 'area-months', 'area-target'].includes(el.id) &&
      comparisonChange(root, s, el.id, el.value)
    )
      renderScenario();
  });
  function switchArea(tab) {
    const returning = actorLink && tab === 'actors';
    if (planLink) {
      operator = '';
      planLink = false;
    }
    if (actorLink) {
      operator = '';
      actorLink = false;
    }
    query = '';
    setScreen(tab);
    if (returning) root.querySelector('#actor-search')?.focus();
    else {
      const mobile = root.querySelector('#atlas-section');
      const control = mobile?.offsetWidth ? mobile : root.querySelector('.tabs [aria-current]');
      control?.focus({ preventScroll: true });
    }
  }
  root.addEventListener('change', (e) => {
    const { id, value } = e.target;
    if (id === 'atlas-section') {
      switchArea(value);
      return;
    }
    if (current === 'agency' && ['bid-track', 'bid-year', 'bid-future'].includes(id)) {
      if (id === 'bid-track') bidState.track = value;
      if (id === 'bid-year') bidState.year = value;
      if (id === 'bid-future') bidState.hidePast = e.target.checked;
      root.querySelector('#bid-list').innerHTML = tenderRows(data, day, bidState);
      return;
    }
    const wf = e.target.dataset.worksFilter;
    if (current === 'publications' && capacityMode === 'works' && wf && Object.hasOwn(worksState, wf)) {
      worksState[wf] = value;
      updateNetwork(root, data, day, worksState);
      return;
    }
    const field = e.target.dataset.accessFilter;
    if (
      current === 'publications' &&
      capacityMode === 'access' &&
      field &&
      Object.hasOwn(accessState, field)
    ) {
      accessState[field] = value;
      root.querySelector('#access-list').innerHTML = accessList(data, day, accessState);
      return;
    }
    if (id === 'pub-operator' || id === 'pub-status') {
      pubState[id === 'pub-operator' ? 'operator' : 'status'] = value;
      root.querySelector('#pub-list').innerHTML = publicationResults(data, day, pubState);
      return;
    }
    if (id === 'actor-filter') {
      actorState.mode = value;
      actorState.page = 1;
      renderActors();
    }
    if (id === 'grid-window') {
      period = value;
      directory();
    }
    if (id === 'grid-filter') {
      if (current === 'law') book = value;
      else operator = value;
      directory();
    }
    if (id === 'area-feed-unit') {
      s.values.feedUnit = value;
      renderScenario();
    }
    if (
      ['area-storage', 'area-combined', 'area-duration', 'area-service', 'area-aggregate'].includes(id) &&
      comparisonChange(root, s, id, value)
    ) {
      renderScenario();
      return;
    }
    if (id === 'area-route') {
      s.route = value;
      renderScenario();
    }
    if (id === 'area-unit') {
      if (s.values.direction === 'both') s.values.feedUnit ??= 'MW';
      if (comparisonChange(root, s, id, value)) renderScenario();
    }
    if (id === 'area-state') {
      s.state = value;
      renderScenario();
    }
    if (id === 'area-level') {
      s.values.level = value;
      renderScenario();
    }
    if (id === 'area-type') {
      const { power, unit, level } = s.values;
      s.values = {
        power,
        unit,
        level,
        project: value,
        direction: data.projects.find((x) => x.id === value).direction,
        change: 'new',
        redundancy: 'single',
        feedUnit: 'MW',
      };
      const feed = s.values.direction === 'both';
      root.querySelector('#area-feed-power').closest('.extra-in').hidden = !feed;
      root.querySelector('#area-feed-power').value = '';
      root.querySelector('#area-feed-unit').value = 'MW';
      root.querySelector('#area-energy').closest('.extra-in').hidden = !['storage', 'mixed'].includes(
        value,
      );
      root.querySelector('#area-energy').value = '';
      updateComparisonOptions(root, s.values);
      renderScenario();
    }
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.planMode === 'register' || d.planMode === 'hydrogen') {
      planMode = d.planMode;
      switchArea('plans');
      root.querySelector('.plan-switch [aria-pressed=true]')?.focus({ preventScroll: true });
      root.querySelector('.plan-switch')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (b.hasAttribute('data-advanced-access')) {
      b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
      return;
    }
    if (['access', 'notices', 'works'].includes(d.capacityMode)) {
      capacityMode = d.capacityMode;
      if (b.hasAttribute('data-reset-works')) for (const k of Object.keys(worksState)) worksState[k] = '';
      if (d.networkAccess && data.operators.some((op) => op.id === d.networkAccess))
        Object.assign(accessState, { operator: d.networkAccess, level: '', type: '', direction: '' });
      if (b.hasAttribute('data-due-access') || b.hasAttribute('data-clear-access')) {
        Object.assign(accessState, {
          operator: '',
          level: '',
          direction: '',
          type: b.hasAttribute('data-due-access') ? 'review' : '',
        });
      }
      setScreen('publications');
      root
        .querySelector(
          b.hasAttribute('data-reset-works')
            ? '#works-text'
            : b.hasAttribute('data-clear-access') || d.networkAccess
              ? '#access-operator'
              : '[data-capacity-mode="' + capacityMode + '"]',
        )
        ?.focus({ preventScroll: true });
      root.querySelector('.capacity-switch')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (b.hasAttribute('data-market-topics')) {
      const el = root.querySelector('#agency-topics');
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
      return;
    }
    if (b.hasAttribute('data-clear-pubs')) {
      capacityMode = 'notices';
      pubState.operator = '';
      pubState.status = '';
      setScreen('publications');
      root.querySelector('#pub-operator')?.focus();
      return;
    }
    if (d.actorPage) {
      actorState.page = Number(d.actorPage);
      renderActors(true);
      return;
    }
    if (d.lawBook && data.statutes.some((x) => x.book === d.lawBook)) {
      book = d.lawBook;
      switchArea('law');
      root.querySelector('#grid-filter')?.focus();
      return;
    }
    if (d.usage) {
      if (d.usage === 'plans') {
        planMode = 'register';
        switchArea('plans');
        root.querySelector('#plans-region')?.focus();
        return;
      }
      const dest = { limits: '#usage-limits', offers: '.stats-pair', reporting: '.reporting' }[d.usage];
      if (!dest) return;
      const panel = root.querySelector(dest);
      if (!panel) return;
      if (d.usage === 'limits') panel.open = true;
      const focus = panel.querySelector(d.usage === 'limits' ? 'summary' : 'h3');
      if (focus) {
        if (d.usage !== 'limits') focus.tabIndex = -1;
        focus.focus({ preventScroll: true });
      }
      panel.scrollIntoView({ block: 'start' });
      return;
    }
    if (d.plansOp) {
      operator = d.plansOp;
      period = 'all';
      actorLink = false;
      planLink = true;
      query = '';
      setScreen('rounds');
      root.querySelector('#grid-search')?.focus();
      return;
    }
    if (d.actorOp) {
      operator = d.actorOp;
      period = 'all';
      actorLink = true;
      query = '';
      setScreen('rounds');
      root.querySelector('#grid-search')?.focus();
      return;
    }
    if (d.screen) {
      switchArea(d.screen);
      return;
    }
    if (d.routeFilter) {
      const filter = root.querySelector('#area-route');
      filter.value = d.routeFilter;
      filter.dispatchEvent(new Event('change', { bubbles: true }));
      filter.focus();
      return;
    }
    if (d.need) {
      const field = root.querySelector('#area-' + d.need);
      if (field) {
        const fold = field.closest('details');
        if (fold) fold.open = true;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'center' });
      }
      return;
    }
    if (d.openResult) {
      onAction({ operator: d.openResult, scenario: s });
      return;
    }
    if (b.id === 'area-copy') {
      if (comparisonChange(root, s, b.id)) renderScenario();
      return;
    }
    if (d.scenario) {
      s = structuredClone(scenarios[d.scenario]);
      setScreen('areas');
      return;
    }
    if (d.current) {
      try {
        adopt();
        setScreen('areas');
      } catch (e) {
        onAction({ error: e.message });
      }
      return;
    }
    if (d.operator || d.procedure || b.hasAttribute('data-apply-project'))
      onAction({
        operator: d.operator ?? d.op,
        procedure: d.procedure,
        scenario: s,
        apply: b.hasAttribute('data-apply-project'),
      });
  });
  return {
    open: (tab = current) => {
      if (tab && typeof tab === 'object' && Object.hasOwn(tracks, tab.market)) {
        Object.assign(bidState, { track: tab.market, year: 'all', hidePast: true, project: true });
        tab = 'agency';
      } else if (bidState.project) {
        Object.assign(bidState, { track: 'all', year: 'all', hidePast: false, project: false });
      }
      if (tab !== current) query = '';
      setScreen(tab);
    },
    adopt: () => {
      adopt();
      setScreen('areas');
    },
  };
}
