import { houseRoute } from './house.js';
import { reservationNotes } from './filing-stages.js';
import { filingSteps } from './filing.js';
import { leipzigHTML } from './leipzig-cost.js';
import { advanceHTML } from './advance.js';
import { studyHTML } from './study-price.js';
import { networkSummary } from './expansion-summary.js';
import { mapYearsHTML } from './map-years.js';
import { timingHTML } from './durations.js';
import { areaNoticeHTML } from './area-notice.js';
import { injectionHTML } from './injection.js';
import { feedHTML } from './feed-view.js';
import { lawNotice } from './statutes.js';
import { escapeHTML as h, external } from './markup.js';
import { comparisonFacts, operatorLabel } from './compare.js';
import { formatDay, number, projectLabel, PROJECT_TYPES } from './project.js';
import {
  eventTime,
  STATUS,
  euro,
  billText,
  CONTEXT,
  operatorPortal,
  operatorMap,
  applicationLinks,
  preparationPortal,
  lowVoltageHTML,
  tariffBasisHTML,
} from './evidence.js';
import { EVENT_KINDS, applicationLabel, METHODS } from './decision.js';
import { tasksFor, projectSources } from './request.js';
import { berlinClock, LEVELS } from './power.js';

const mark =
  '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><rect width="48" height="48" rx="12" fill="#006657"/><path d="M8 34h4.5q3 0 5-3l11-18h4v22" stroke="white" fill="none" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 21l8-10" stroke="#9EF2BC" fill="none" stroke-width="4.2" stroke-linecap="round"/><circle cx="33" cy="35" r="4.8" fill="#B7FA79"/></svg>';
const dateFormat = (now) =>
  new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  }).format(now);
const price = (v) => (Number.isFinite(v) ? euro(v) : 'offen');
const unique = (items) => Array.from(new Set(items.filter(Boolean)));
const list = (items) =>
  items.length ? '<ul>' + items.map((x) => '<li>' + h(x) + '</li>').join('') + '</ul>' : '';
const safeId = (n) => 'evidence-' + (n + 1);
const directCite = (grid, key, label = 'Quelle') => {
  const s = grid.sources[key];
  return s ? external(s.url, label) : '';
};
function citations(grid, ids, seen) {
  const links = unique(ids).map((k) => {
    const ref = grid.sources[k];
    if (!ref) return '';
    if (!seen.includes(k)) seen.push(k);
    const n = seen.indexOf(k);
    return (
      '<a class="cite" aria-label="Quelle ' + (n + 1) + '" href="#' + safeId(n) + '">[' + (n + 1) + ']</a>'
    );
  });
  return links.length ? ' ' + links.join(' ') : '';
}
function legalTrace(grid, rule, see) {
  const item = lawNotice(grid, rule);
  return item ? '<br><span class="note">' + h(item.note) + see(item.ids) + '</span>' : '';
}
function refList(grid, seen, day) {
  return `<section class="ref-list"><h2>Quellen und Prüfstand</h2><p>Die eckigen Klammern verweisen auf diese Liste. Die Originalbelege öffnen sich nur auf Auswahl. Alle Termine sind in deutscher Ortszeit angegeben.</p>
 <ol>${seen
   .map((k, i) => {
     const s = grid.sources[k];
     return `<li id="${safeId(i)}">${directCite(grid, k, s.title)}
  <span>${h(s.publisher)} · ${h(s.ref)}</span>
  <small>${s.published ? 'Veröffentlicht ' + formatDay(s.published) + ' · ' : ''}Geprüft ${formatDay(s.checked)} · ${s.reviewOn <= day ? 'Aktualisierung fällig' : 'Wiedervorlage'} ${formatDay(s.reviewOn)}</small></li>`;
   })
   .join('')}</ol>
 <p class="note">Registerbezug · Bundesnetzagentur, ${directCite(grid, 'mastr-actors', 'Marktstammdatenregister, öffentliche Marktakteure')}. ${directCite(grid, 'gov-lic', 'Datenlizenz Deutschland – Namensnennung – Version 2.0')}. Anschluss1 hat aktive Stromnetzbetreiber ausgewählt, Felder gekürzt, mehrdeutige Namen ausgelassen und Verfahrensprofile zugeordnet.</p></section>`;
}
export function reportOverview(grid, entries, mode, now) {
  const header = entries.length > 1 ? 'Standorte im Vergleich' : 'Standortprüfung';
  const shared = entries[0].result.req;
  const day = entries[0].result.day;
  return `<header class="mast"><div>${mark}<b>anschluss<span>1</span></b></div><div>Standortbericht<br>${dateFormat(now)} Uhr · Berlin</div></header>
 <section class="introduction"><small>Vorprüfung · Datenstand ${grid.meta.version} · Planung ab ${formatDay(day)}</small>
 <h1>${header}</h1>
 <p class="lede">${mode === 'shared' || entries.length === 1 ? h(PROJECT_TYPES[shared.project]) + ' · ' + h(projectLabel(shared)) + ' · ' + h(LEVELS[shared.level] || 'Netzebene offen') : 'Je Standort gelten die dort angegebenen Projektwerte. Leistungsbedarf und Netzebene können abweichen.'}</p>
 <p>Diese Vorprüfung ist unverbindlich. Für keinen der Standorte liegt hier eine Anschlusszusage vor. Alle Preise und Termine sind vor einer Investitionsentscheidung beim Betreiber zu prüfen.</p></section>
 <div class="table-scroll"><table class="comparison"><thead><tr><th>Standort und Auswahl</th><th>Verfahren</th><th>Termin</th><th>Baukostenzuschuss</th></tr></thead><tbody>
 ${entries
   .map((item, i) => {
     const r = item.result,
       f = comparisonFacts(r);
     return `<tr><th scope="row"><a href="#site-${i + 1}">${h(item.site.name || 'Standort ' + (i + 1))}</a><small>${h(r.operator?.name || 'Betreiber offen')}</small></th>
 <td>${h(f.status)}<small>${h(f.title)}</small></td>
 <td>${h(f.date)}<small>${h(f.timeNote)}</small></td>
 <td>${h(f.amount)}<small>${h(f.amountNote)}</small></td></tr>`;
   })
   .join('')}</tbody></table></div>
 <p class="note">Die Tabelle trennt die Auswahl des Betreibers von der örtlichen Zuständigkeit. Ein rechnerischer Baukostenzuschuss ist ein Teilbetrag. Offene Werte fließen nicht als null in eine Summe ein. Die Kartendistanzen und Modellkosten befinden sich im Anhang.</p>
 <h2>Als Nächstes klären</h2>
 ${entries.map((e) => `<p class="step"><b>${h(e.site.name)}</b> · ${h(comparisonFacts(e.result).action)}</p>`).join('')}`;
}
function proceedings(item, grid, see) {
  const r = item.result;
  if (r.outOfArea || r.levelConflict)
    return '<p>Bitte zuerst die Zuständigkeit für Standort und Spannungsebene prüfen. Bis dahin bleiben Fristen, regionale Mengen und Preise für diesen Standort offen.</p>';
  if (!r.applicable.length)
    return '<p>Im geprüften Ausschnitt ist noch kein Verfahren für diesen Bedarf belegt.</p>';
  return r.applicable
    .map((q) => {
      const p = q.profile;
      const override = p.operatorSources?.[r.operator.id];
      const refs = override
        ? p.sources.filter((k) => k === override || !Object.values(p.operatorSources).includes(k))
        : p.sources;
      const explanation = unique([...q.reasons, ...q.missing, ...filingSteps(q), ...reservationNotes(q), ...(q.fit === 'possible' && q.phase === 'guide' && q.proof.current && !q.blocked ? p.storageHints || [] : []), ...(houseRoute(r)?.id === p.id ? p.documents : [])]);
      const registration = preparationPortal(grid, q);
      return `<article class="process"><h3>${h(p.title)}${see([...refs, ...applicationLinks(grid, q)])}</h3>
  <p class="meta">${h(METHODS[p.method])} · ${h(applicationLabel(q))} · ${q.fit === 'possible' ? 'Profil passt zur Eingabe' : 'Zuordnung klären'}${!q.proof.current ? ' · Quelle erneut prüfen' : ''}</p>
  <p>${h(p.summary)}</p>${list(explanation)}
  ${registration ? '<p>Zur Vorbereitung im Hausanschlussportal registrieren und Annahme prüfen.' + see([registration]) + '</p>' : ''}
  ${q.next.map((e) => `<p><b>${h(eventTime(e))}</b> · ${h(EVENT_KINDS[e.kind])} · ${h(e.label)}${see([e.source])}</p>`).join('')}
  <p><b>Nächster Schritt</b> · ${h(q.routeGate || p.next)}</p>
  ${p.fees ? '<p><b>Kosten und Sicherheiten</b> · ' + h(p.fees) + '</p>' : ''}
  ${p.reservation ? '<p><b>Bindung und Verfall</b> · ' + h(p.reservation) + '</p>' : ''}
  <p><b>Alternative</b> · ${h(p.alternative)}</p></article>`;
    })
    .join('');
}
function contextRows(r, see) {
  if (r.outOfArea || r.levelConflict) return '';
  const local = r.capacity.filter((x) => x.context !== 'outside');
  const rows = local.filter((x) => x.context !== 'archive');
  const archive = local.filter((x) => x.context === 'archive');
  // Pair fixed and flexible amounts only if their full scope and evidence agree.
  const groups = new Map();
  for (const { record, context } of rows) {
    const { id, availability, original, value, ...scope } = record;
    const key = JSON.stringify([context, scope]);
    if (!groups.has(key)) groups.set(key, { record, context, parts: [] });
    groups
      .get(key)
      .parts.push(
        h(original) + (availability === 'fixed' ? ' fest' : availability === 'flexible' ? ' flexibel' : ''),
      );
  }
  const descriptions = [...groups.values()]
    .map(
      ({ record: c, context, parts }) =>
        `<p>${h(CONTEXT[context])} · ${h(c.area)} · <b>${parts.join(' und ')}</b> · ${h(c.direction === 'feed' ? 'Einspeisung' : 'Bezug')} · ${formatDay(c.asOf)}. ${h(c.restriction)}${see(c.closedRound ? [c.source, c.closedRound.terms] : [c.source])}</p>`,
    )
    .join('');
  const indicators = r.indicators.map((i) => {
    const op = { gt: 'mehr als', gte: 'mindestens', exact: '', approximate: 'rund' }[i.comparison];
    return `<p>${h(i.title)} · ${op} ${number(i.value)} ${h(i.unit)} · ${h(i.period)}. ${h(i.qualification)}${see([i.source])}</p>`;
  });
  return `<h3>Leistung am Standort bleibt offen</h3>
 ${descriptions || '<p>Es liegt keine belastbare Angabe zur regionalen Vergabemenge für dieses Vorhaben vor.</p>'}
 ${archive.length ? '<p>' + archive.length + ' ältere Kartenangaben sind als historische Hinweise erfasst. Sie begründen keine Verfügbarkeit ab 2027.' + see(archive.map((c) => c.record.source)) + '</p>' : ''}
 ${indicators.join('')}`;
}
function routeBlock(r, see) {
  if (!r.prechecks?.length || r.outOfArea || r.levelConflict) return '';
  return (
    '<h3>Unverbindliche Vorprüfung</h3><p>Die Eingabegrenzen eines Portals sagen nichts über die freie Leistung am Standort aus.</p>' +
    r.prechecks
      .map(
        (x) =>
          `<p><b>${h(x.direction)}${x.reason ? ' · ' + h(x.reason) : ''} · ${h(x.status)}</b> · ${h(x.route.title)} · ${h(x.range)}. ${h(x.next)} ${h(x.detail)} ${h(x.route.caveat)}${see(x.route.sources)}</p>`,
      )
      .join('')
  );
}
function quoteBlock(r, see) {
  if (r.quote.study) return studyHTML(r.quote, see, euro);
  const q = r.quote,
    t = q.tariff;
  return `<h3>Baukostenzuschuss</h3>
 ${q.net != null ? `<p><b>${price(q.net)} netto</b> · ${number(q.count)} ${h(q.unit)} × ${euro(q.rate)} je ${h(q.unit)} · ${h(billText(r.req.billing))} · ${t.provisional ? 'vorläufiger Preis' : 'Preisstand'} ${t.referenceYear}${see(q.evidence ?? [t.source])}</p>` : ''}
 <p>${h(q.message)}${(t || q.evidence) && q.net == null ? see(q.evidence ?? [t.source]) : ''}</p>
 ${lowVoltageHTML(q)}${tariffBasisHTML(q, r.req)}
 ${t ? '<p class="note">' + h(t.qualification) + '</p>' : ''}`;
}
function sitePage(entry, index, grid, see, origin, marked) {
  const r = entry.result;
  const site = entry.site;
  const req = r.req;
  const conflict = r.levelConflict || r.outOfArea;
  const notes = unique([
    req.targetDate ? 'Gewünschte Inbetriebnahme ' + formatDay(req.targetDate) : null,
    req.horizonMonths ? 'Zeithorizont ' + number(req.horizonMonths) + ' Monate' : null,
    req.works === 'yes' ? 'Mit Erweiterungsbau' : req.works === 'no' ? 'Reine Leistungserhöhung' : null,
    req.maxActiveKW ? 'Maximale Wirkleistung ' + number(req.maxActiveKW) + ' kW' : null,
    req.generatorKW
      ? 'Neue Generator- oder Wechselrichterleistung ' + number(req.generatorKW) + ' kW'
      : null,
    req.ratedPower ? 'Anlagenleistung ' + number(req.ratedPower) + ' ' + req.ratedUnit : null,
    req.existing ? 'Vertraglicher Bezug ' + number(req.existing) + ' ' + req.existingUnit : null,
    req.priorRequestMW != null
      ? 'Frühere Mainzer Reservierungsanfragen am selben Anschluss in 24 Monaten · ' + number(req.priorRequestMW) + ' MW'
      : null,
    req.agreedSinceMW != null
      ? 'Davon seit Beginn der Repartierung bei Westfalen Weser vereinbart ' +
        number(req.agreedSinceMW) +
        ' MW'
      : null,
    req.duration === 'temporary'
      ? 'Befristung ' + (req.durationMonths ? req.durationMonths + ' Monate' : 'offen')
      : null,
    req.direction !== 'feed' && ['storage', 'mixed'].includes(req.project)
      ? { grid: 'Netzladung vorgesehen', green: 'Nur erneuerbare Beladung' }[req.storage] ||
        'Ladestrom offen'
      : null,
    req.redundancy === 'n1' ? 'Redundanz N−1 gewünscht' : null,
  ]);
  const district = r.locality ? [r.locality.source] : [];
  if (r.operator?.id === 'evc' && r.locality) {
    if (r.locality.excluded) district.push('evc-city');
    if (operatorMap(grid, r) === 'evc-lookup') district.push('evc-lookup');
  }
  const groups = tasksFor(r);
  const scoped = conflict
    ? []
    : r.rules.filter(
        (x) =>
          x.scope !== 'future' &&
          x.rule.status !== 'draft' &&
          (x.rule.operators?.length || x.rule.projects?.length || x.rule.levels?.length),
      );
  const ordered = scoped.sort(
    (a, b) =>
      Number(!!b.rule.operators) - Number(!!a.rule.operators) ||
      Number(!!b.rule.projects) - Number(!!a.rule.projects),
  );
  return `<section class="project" id="site-${index + 1}">
 <small>Standort ${index + 1} · ${h(entry.explanation)}${entry.changed ? ' · Datenstand seit Ablage geändert' : ''}</small>
 <h2>${h(site.name)}</h2>
 <p class="lede">${h(entry.label)}</p>
 <p class="meta">WGS84 · ${number(site.lat, 6)}° N, ${number(site.lon, 6)}° E · ${origin}</p>
 ${notes.length ? '<p>' + h(notes.join(' · ')) + '</p>' : ''}
 <p><b>${h(r.operator?.legal || 'Betreiber offen')}</b>${r.operator ? ' · ' + h(operatorLabel(req)) + ' · ' + h(r.operator.mastr) + see([r.operator.registry, operatorPortal(grid, r)].filter(Boolean)) : ''}</p>
 <p class="notice${conflict || r.routeGate || r.holds.length || r.zeroRound.length || r.pending?.length ? ' warn' : ''}">${h(r.message)}</p>
 ${r.locality && r.message.includes(r.locality.task) ? see(district) : r.locality ? '<p><b>Gebietshinweis</b> · ' + h(r.locality.task) + see(district) + '</p>' : ''}
 ${areaNoticeHTML(r.areaNotice, r.areaNotice ? see(r.areaNotice.sources) : '')}
 ${r.checklist ? see(r.checklist.sources) : ''}
 ${injectionHTML(r.injection, r.injection ? see(r.injection.sources) : '')}
 ${feedHTML(r.feedCheck, r.feedCheck ? see(r.feedCheck.sources) : '')}
 ${r.charging ? '<p><b>Ladeeinrichtungen</b> · ' + h(r.charging.task) + see(r.charging.sources) + '</p>' : ''}
 ${r.referral && !conflict ? '<p><b>Nach der lokalen Prüfung</b> · ' + h(r.referral.reason) + ' · ' + h(r.referral.task) + (r.referral.example ? ' ' + h(r.referral.example) : '') + see([r.referral.source]) + '</p>' : ''}
 ${r.transfer && !conflict ? '<p><b>Antragsweg</b> · ' + h(r.transfer.note) + see(r.transfer.sources) + '</p>' : ''}
 ${routeBlock(r, see)}${mapYearsHTML(r.mapYears, see)}${proceedings(entry, grid, see)}
 ${contextRows(r, see)}${networkSummary(r.works, see, true)}${advanceHTML(r.advance, see, euro)}${quoteBlock(r, see)}${leipzigHTML(r, see, true)}
 ${r.timePlan ? '<h3>Zeitrahmen</h3>' + timingHTML(r.timePlan, see) : ''}
 <p class="note">Der Termin für Planung, Bau und Inbetriebnahme ist offen. Antragsstichtage oder angekündigte Rückmeldungen ersetzen keine verbindliche Bauzeit.</p>
 </section>
 <section class="checklist">
 <small>Standort ${index + 1} · Arbeitsstand</small><h2>Nachweise für ${h(site.name)}</h2>
 <p>${h(r.project.question)} ${h(r.project.attention)}${see(projectSources(grid, r))}</p>
 <p class="note">Ein Haken zeigt den persönlichen Bearbeitungsstand dieser Variante. Er belegt weder die Vollständigkeit des Nachweises noch eine Prüfung durch den Betreiber.</p>
 <div class="columns">${groups
   .filter((g) => !conflict || !g.source)
   .map(
     (g) => `<section class="task"><h3>${h(g.title)}${g.source ? see([g.source]) : ''}</h3>
 ${g.items.map((t) => '<p class="task-item"><span>' + (marked.has(JSON.stringify([g.title, t])) ? '✓' : '□') + '</span>' + h(t) + '</p>').join('')}</section>`,
   )
   .join('')}</div>
 ${
   ordered.length
     ? `<h3>Auswahl fachlicher Prüfpunkte</h3>${ordered
         .slice(0, 4)
         .map(
           ({ rule: u, scope, proof }) =>
             `<p><b>${h(u.book)} · ${h(u.ref)}</b> · ${h(STATUS[u.status])}${scope === 'conditional' ? ' · Anwendbarkeit offen' : ''}${!proof.current ? ' · Stand prüfen' : ''} · ${h(u.required)}${see(u.sources)}${legalTrace(grid, u, see)}</p>`,
         )
         .join(
           '',
         )}<p class="note">Die Auswahl enthält höchstens vier projektspezifische Hinweise. Maßgeblich sind die zum Anwendungszeitpunkt geltenden Originalfassungen und die konkreten Anschlussbedingungen.</p>`
     : ''
 }
 </section>`;
}
export function buildBody({ grid, entries, mode, now, origin, marks, appendix, methods }) {
  if (!entries.length) throw Error('Bitte einen Standort auswählen.');
  const keys = [],
    see = (refs) => citations(grid, refs, keys);
  const sites = entries
    .map((entry, i) => sitePage(entry, i, grid, see, origin(entry.site), marks?.(entry) ?? new Set()))
    .join('');
  return (
    reportOverview(grid, entries, mode, now) +
    sites +
    refList(grid, keys, entries[0].result.day) +
    methods +
    appendix
  );
}

const print = "document.getElementById('print').addEventListener('click',()=>window.print())";
export async function selfContainedReport(body, css) {
  if (!css || /(@import|url\s*\(|<\/style)/i.test(css))
    throw Error('Die Druckvorlage kann nicht geprüft werden.');
  // Only the fixed print handler is executable. No network resources or form submission.
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(print));
  const hash = btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const policy =
    "default-src 'none'; script-src 'sha256-" +
    hash +
    "'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Anschluss1 · Standortbericht</title><style>${css}</style></head>
 <body><div class="no-print"><span>Lokale Datei · enthält Projektangaben</span><button id="print" type="button">Drucken oder als PDF sichern</button></div><main id="print-report">${body}</main>
 <script>${print}</script></body></html>`;
}

export async function reportTemplate() {
  const response = await fetch(new URL('./report.css', import.meta.url), { credentials: 'omit' });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/css'))
    throw Error('Die Druckvorlage konnte nicht geladen werden.');
  return response.text();
}
export const reportDate = (now) => berlinClock(now).day;
