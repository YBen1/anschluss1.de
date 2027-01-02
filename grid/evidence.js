import { stageList } from './filing-stages.js';
import { caseLinks } from './related-cases.js';
import { filingSteps } from './filing.js';
import { houseHTML } from './house-cost.js';
import { stuttgartHTML } from './stuttgart-cost.js';
import { leipzigHTML } from './leipzig-cost.js';
import { advanceHTML } from './advance.js';
import { studyHTML } from './study-price.js';
import { networkSummary } from './expansion-summary.js';
import { mapYearsHTML } from './map-years.js';
import { timingHTML } from './durations.js';
import { marketPrompt } from './markets.js';
import { areaNoticeHTML } from './area-notice.js';
import { injectionHTML } from './injection.js';
import { feedHTML } from './feed-view.js';
import { publicationNote } from './publications.js';
import { lawNoticeHTML } from './statutes.js';
import { escapeHTML as h, external } from './markup.js';
import { number, formatDay, projectLabel, PROJECT_TYPES, DIRECTIONS } from './project.js';
import { LEVELS, BILLING, dayStatus, planningDay, validDay } from './power.js';
import { EVENT_KINDS, applicationLabel, requiresHour, METHODS, FIT } from './decision.js';

export const STATUS = {
  decision: 'Entscheidung',
  adopted: 'Beschlossen',
  mandate: 'Gesetzlicher Auftrag',
  conditional: 'Bedingt',
  effective: 'In Kraft',
  draft: 'Entwurf',
  guidance: 'Hinweis',
  announced: 'Angekündigt',
  consultation: 'Konsultation',
};
export const CONTEXT = {
  archive: 'Früherer Kartenstand',
  submitted: 'Nur für bereits eingereichte Anträge',
  pastRound: 'Frühere Vergaberunde · Stand prüfen',
  planned: 'Geplant',
  overview: 'Übersicht',
  indication: 'Unverbindlicher Hinweis',
  review: 'Aktualität prüfen',
  conditional: 'Nur unter Bedingungen',
  allocation: 'Regionaler Vergaberahmen',
  outside: 'Hier nicht anwendbar',
};
export const REVIEW = {
  guide: 'Hinweis',
  maintenance: 'Portalstatus prüfen',
  waiting: 'Ankündigung',
  follow: 'Folgetermin',
  tentative: 'Vorläufig',
  schedule: 'Jahresrhythmus',
  open: 'Runde',
  closed: 'Abgelaufen',
  check: 'Zeit prüfen',
};
export const GROUPS = {
  checkFirst: 'Prüfweg belegt',
  clarify: 'Details klären',
  follow: 'Folgerunde prüfen',
  alternative: 'Alternative prüfen',
  unmatched: 'Verfahren offen',
};
const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (Number.isFinite(n) ? money.format(n) : 'Offen');
export const levelsText = (levels) => levels.map((x) => LEVELS[x]).join(' · ');
export const billText = (k) => BILLING[k] ?? 'Offen';
export const pill = (name, tone = '') => '<span class="state ' + tone + '">' + h(name) + '</span>';
export const eventTime = (e) => formatDay(e.date) + (e.time ? ' · ' + e.time + ' Uhr (Berlin)' : '');
export const list = (xs) =>
  '<ul class="plain-list">' +
  xs
    .filter(Boolean)
    .map((y) => '<li>' + h(y) + '</li>')
    .join('') +
  '</ul>';
export const def = (label, value) =>
  '<div><dt>' + h(label) + '</dt><dd>' + h(value || 'Offen') + '</dd></div>';
export function source(grid, id, label) {
  const s = grid.sources[id];
  return s ? external(s.url, label || s.title) : 'Quelle derzeit offen';
}
export function sources(grid, keys = [], full = false) {
  const ids = [...new Set(keys)].filter((k) => grid.sources[k]);
  if (!ids.length) return '<p class="hint">Quellennachweis offen.</p>';
  const day = planningDay();
  const items = ids
    .map((id) => {
      const s = grid.sources[id];
      const version = [s.version, s.published ? 'veröffentlicht ' + formatDay(s.published) : null]
        .filter(Boolean)
        .join(' · ');
      return `<li>${source(grid, id)}<small>${h(s.publisher)} · ${h(s.ref)}</small>${version ? '<small>' + h(version) + '</small>' : ''}<small>Geprüft ${formatDay(s.checked)} · ${day >= s.reviewOn ? 'Überprüfung fällig' : 'Wiedervorlage'} ${formatDay(s.reviewOn)}</small></li>`;
    })
    .join('');
  const rows = '<ul class="evidence-list">' + items + '</ul>';
  return full
    ? rows
    : `<details class="evidence"><summary>${ids.length} ${ids.length === 1 ? 'Quelle' : 'Quellen'} ansehen</summary>${rows}</details>`;
}
export function timeline(events, now = new Date()) {
  if (!events.length) return '';
  return (
    '<ol class="timeline">' +
    events
      .map((e) => {
        const state = dayStatus(e, now);
        return `<li class="${h(state)}"><div><time datetime="${h(e.date)}">${h(eventTime(e))}</time> ${state === 'past' ? pill('Verstrichen') : ''}</div><div><b>${h(EVENT_KINDS[e.kind] || 'Termin')}</b><p>${h(e.label)}</p></div></li>`;
      })
      .join('') +
    '</ol>'
  );
}
export function tariffBasisHTML(quote, req) {
  const t = quote.tariff,
    basis = t?.priceBasis;
  if (!basis || (!quote.lowVoltage && quote.net == null) || quote.lowVoltage?.unit === 'kVA') return '';
  const price = basis.annualCents[req.billing];
  if (!Number.isSafeInteger(price)) return '';
  const note =
    basis.window === 5
      ? 'Der Zuschuss basiert auf dem Mittel der fünf Jahrespreise.'
      : 'Der Zuschuss verwendet diesen Leistungspreis einmal je bestelltem kW.';
  return (
    '<p class="hint"><b>' +
    h(basis.window === 5 ? 'Fünfjahresmittel' : 'Jahresleistungspreis') +
    '</b> · ' +
    h(note) +
    ' Die Referenz ' +
    h(t.referenceYear) +
    ' für die jeweilige Ebene bei mehr als 2.500 Stunden liegt bei ' +
    h(euro(price / 100)) +
    ' je kW und Jahr. Kein zusätzlicher Zuschlag.</p>'
  );
}

export function lowVoltageHTML(quote) {
  const example = quote.lowVoltage;
  if (!example) return '';
  const { demand, exempt, chargeable, options, unit = 'kW' } = example;
  const u = h(unit);
  const formula =
    chargeable > 0
      ? h(number(demand)) +
        ' ' +
        u +
        ' − ' +
        h(number(exempt)) +
        ' ' +
        u +
        ' = ' +
        h(number(chargeable)) +
        ' ' +
        u
      : 'Bis ' + h(number(exempt)) + ' ' + u + ' · 0 ' + u + ' berechenbar';
  const lines =
    chargeable > 0
      ? options
          .map(
            ({ label, net, rate }) =>
              `<li><div><strong>${h(label)}</strong><small>${h(number(chargeable))} ${u} × ${h(euro(rate))} / ${u}</small></div><b>${h(euro(net))}</b></li>`,
          )
          .join('')
      : '';
  return (
    '<div class="lv-amounts">' +
    (example.activeKW != null
      ? '<p>Separat angegeben · ' + h(number(example.activeKW)) + ' kW Wirkleistung</p>'
      : '') +
    '<strong>' +
    formula +
    '</strong>' +
    (lines ? '<ul>' + lines + '</ul>' : '') +
    '<p class="hint">Nur Baukostenzuschuss netto für dauerhaften Gewerbebezug. Bau und Anschluss separat kalkulieren.</p></div>'
  );
}
export function billingNote(grid, quote, req) {
  if (quote.study)
    return '<section class="quote">' + studyHTML(quote, (keys) => sources(grid, keys), euro) + '</section>';
  const { tariff: t } = quote;
  return `<section class="quote"><h3>Baukostenzuschuss</h3>${
    quote.net != null
      ? '<div class="big-number">' +
        h(euro(quote.net)) +
        ' <small>netto</small></div><p>' +
        number(quote.count) +
        ' ' +
        h(quote.unit) +
        ' × ' +
        euro(quote.rate) +
        ' / ' +
        h(quote.unit) +
        ' · ' +
        h(billText(req.billing)) +
        '</p>'
      : ''
  }
 <p>${h(quote.message)}</p>${!t && quote.evidence ? sources(grid, quote.evidence) : ''}
 ${lowVoltageHTML(quote)}${tariffBasisHTML(quote, req)}
 ${t ? `<p class="hint">${t.provisional ? 'Vorläufiges Preisblatt' : 'Preisblatt'} ${t.referenceYear} · ${h(t.qualification)}</p>${sources(grid, quote.evidence ?? [t.source])}` : ''}
 ${quote.net != null ? '<p class="hint">Getrennt von Tiefbau, Verstärkung, übrigen Anschlusskosten und eigenen Szenarien. Nicht doppelt ansetzen.</p>' : ''}</section>`;
}
export function ruleHTML(grid, x) {
  const { rule: u, scope } = x;
  const label = {
    exception: 'Ausnahme',
    conditional: 'Anwendbarkeit prüfen',
    draft: 'Entwurf',
    future: 'Ab ' + formatDay(u.from),
  };
  return `<details class="text-row"><summary><span><small>${h(u.book)} · ${h(u.ref)}</small>${h(u.title)}</span>
 ${pill(label[scope] ?? STATUS[u.status], ['conditional', 'draft', 'future', 'exception'].includes(scope) ? 'caution' : '')}</summary>
 <div class="reading">${!x.proof?.current && x.proof ? '<p class="notice warn">Aktualität der Quelle erneut prüfen.</p>' : ''}
 ${lawNoticeHTML(grid, u)}
 <p>${h(u.impact)}</p><p><strong>Für das Projekt</strong> · ${h(u.required)}</p>
 ${u.to ? '<p class="hint">Im Katalog berücksichtigt bis ' + formatDay(u.to) + '.</p>' : ''}
 ${u.event ? timeline([u.event]) : ''}${sources(grid, u.sources)}</div></details>`;
}
export function topicHTML(grid, u) {
  return `<article class="topic"><div class="row-title"><h3>${h(u.title)}</h3>${pill(STATUS[u.status], ['draft', 'announced', 'consultation'].includes(u.status) ? 'caution' : '')}</div><p>${h(u.effect)}</p>
 ${timeline(u.events || [])}${sources(grid, u.sources)}</article>`;
}
function currentLink(grid, key, day) {
  const ref = grid.sources[key];
  return ref && validDay(ref.checked) && ref.checked <= day && validDay(ref.reviewOn) && ref.reviewOn > day;
}
// A procedure-specific portal belongs to its verified route only. A second
// generic link in the operator heading would bypass the review and scope checks.
export function operatorPortal(grid, r) {
  const key = r.operator?.portal;
  if (!key || r.outOfArea || r.levelConflict || r.locality?.canAddress === false ||
      (r.operator?.id === 'edis' && r.req?.level === 'lv' && key === 'edis-zv') ||
      !currentLink(grid, key, r.day)) return null;
  if (
    r.procedures?.some((x) => x.profile.entryLink === key) ||
    r.prechecks?.some((p) => p.route.link === key)
  )
    return null;
  // A specialised information page can also be the operator's default URL.
  // Show it only when its procedure applies to this project.
  const scoped = r.procedures?.filter((p) => p.profile.sources.includes(key)) ?? [];
  if (
    scoped.length &&
    !scoped.some(
      (p) =>
        p.fit !== 'outside' &&
        p.threshold?.pass !== false &&
        p.proof.current &&
        (p.profile.operatorSources?.[r.operator.id] ?? p.profile.sources[0]) === key,
    )
  )
    return null;
  return key;
}
export function applicationLinks(grid, x) {
  if ((x.profile.eligibility?.berlinPath || x.profile.readiness ||
      ['mit-grey', 'mit-mv-load', 'mit-hv-load'].includes(x.profile.id) ||
      x.profile.id?.startsWith('evc-') || x.profile.id?.startsWith('edis-lv-') || x.profile.id?.startsWith('swd-')) &&
      x.fit !== 'possible') return [];
  if (
    !x.proof.current ||
    x.blocked ||
    x.fit === 'outside' ||
    !['open', 'guide'].includes(x.phase) ||
    requiresHour(x)
  )
    return [];
  return [x.profile.entryLink, ...(x.profile.forms ?? [])].filter(
    (k) => k && currentLink(grid, k, x.onDay),
  );
}
// A published annual deadline does not establish that intake is open.
// Offer registration separately and only for the confirmed operator and route.
export function preparationPortal(grid, x) {
  const key = x.profile.entryLink;
  if (
    x.profile.id !== 'enervie-equal' ||
    key !== 'enervie-portal' ||
    x.profile.channel !== 'portal' ||
    x.phase !== 'schedule' ||
    !x.proof.current ||
    x.blocked ||
    x.intakeDependent ||
    x.fit !== 'possible' ||
    x.threshold?.pass !== true ||
    x.threshold.boundary ||
    !validDay(x.onDay) ||
    x.onDay < '2027-01-01' ||
    !x.next?.some(
      (e) =>
        e.kind === 'deadline' &&
        e.date === '2027-01-31' &&
        e.date > x.onDay &&
        e.source === 'enervie-allocation',
    ) ||
    !currentLink(grid, key, x.onDay) ||
    grid.sources[key].policy !== 'external' ||
    grid.sources[key].url !== 'https://hav.enervie-vernetzt.de/'
  )
    return null;
  return key;
}
const FORM_STAGE = {
  start: 'Anmeldung',
  technical: 'Technische Angaben',
  check: 'Vorab klären',
  voltage: 'Spannung prüfen',
  later: 'Inbetriebnahme',
  design: 'Errichtungsplanung',
  read: 'Information',
};

function guideMarkup(grid, x, links) {
  const p = x.profile;
  if ((p.eligibility?.berlinPath || p.readiness) && x.fit !== 'possible') return '';
  const active = ['open', 'guide'].includes(x.phase) && !requiresHour(x);
  const advance = x.filing && ['schedule', 'future'].includes(x.phase);
  if (!p.formGuide || !x.proof.current || x.blocked || x.fit === 'outside' || (!active && !advance))
    return '';
  const rows = p.formGuide.map((item) => {
    const key = item.source;
    const valid = currentLink(grid, key, x.onDay) && (links.includes(key) || p.sources.includes(key));
    const title = grid.sources[key]?.title || 'Formular';
    const name = valid ? source(grid, key, title) : '<strong>' + h(title) + '</strong>';
    const help = valid
      ? item.help
      : 'Die Ausgabe muss erneut geprüft werden. Aktuelles Blatt beim Betreiber klären.';
    return (
      '<li><span>' +
      h(valid ? FORM_STAGE[item.role] : 'Prüfung fällig') +
      '</span><div>' +
      name +
      '<p>' +
      h(help) +
      '</p></div></li>'
    );
  });
  if (!rows.length) return '';
  const heading = advance
    ? 'Vorlagen zur Vorbereitung'
    : x.fit === 'clarify'
      ? 'Unterlagen nach Klärung'
      : 'Welche Unterlagen passen?';
  return '<div class="form-guide"><h4>' + heading + '</h4><ol>' + rows.join('') + '</ol></div>';
}
function stagesHTML(grid, x) {
  const info = stageList(x);
  if (!info) return '';
  const rows = info.periods
    .map(
      (s) =>
        '<li><div class="row-title"><strong>Stufe ' +
        s.stage +
        '</strong><span>' +
        h(s.term) +
        '</span></div>' +
        '<dl class="facts-list">' +
        def('Mit Genehmigungspflicht', s.permit) +
        def('Ohne Genehmigungspflicht', s.exempt) +
        '</dl></li>',
    )
    .join('');
  return (
    '<details class="evidence filing-stages"><summary>' +
    h(info.label) +
    ' · Vier Stufen bis zur dauerhaften Reservierung</summary>' +
    '<div class="reading"><p>Den vorgeschlagenen Netzpunkt annehmen und alle Nachweise für die erreichte Stufe vorlegen. Zuerst klären, ob das Vorhaben genehmigungspflichtig ist.</p>' +
    '<ol class="filing-periods" role="list">' +
    rows +
    '</ol>' +
    '<p class="hint">Jeder Zeitraum gilt für eine Stufe. Den konkreten Ablauf der Bestätigung entnehmen. Auch für die letzte Stufe sind die Belege der Vorstufen und anschließend die fristgerechte Errichtungsplanung wichtig.</p>' +
    '<p>' +
    h(info.note) +
    '</p>' +
    source(grid, info.source, 'Stufentabelle bei WEMAG Netz prüfen') +
    '</div></details>'
  );
}
export function procedureHTML(grid, x, operator) {
  const links = applicationLinks(grid, x);
  const registration = preparationPortal(grid, x);
  const steps = filingSteps(x);
  const infoForms =
    x.filing &&
    !x.blocked &&
    x.proof.current &&
    x.fit !== 'outside' &&
    ['schedule', 'future'].includes(x.phase)
      ? (x.profile.forms ?? []).filter((k) => currentLink(grid, k, x.onDay))
      : [];
  const guide = guideMarkup(grid, x, [...links, ...infoForms]);
  const p = x.profile,
    special = p.operatorSources?.[operator];
  const keep = special
    ? p.sources.filter((k) => k === special || !Object.values(p.operatorSources).includes(k))
    : p.sources;
  const state =
    x.fit === 'outside'
      ? 'neutral'
      : x.fit === 'possible' &&
          !x.intakeDependent &&
          x.proof.current &&
          !requiresHour(x) &&
          ['guide', 'open'].includes(x.phase)
        ? 'ok'
        : 'caution';
  let fitLabel = FIT[x.fit];
  if (x.fit === 'possible') {
    if (x.phase === 'hold') fitLabel = 'Profil vom Hinweis betroffen';
    else if (!x.proof.current) fitLabel = 'Voraussetzungen erneut prüfen';
    else if (p.operators?.includes('sb') && p.method === 'criteria')
      fitLabel = 'Schwelle für Priorisierung erreicht';
  }
  return `<section class="proceed">
 <div class="row-title"><h3>${h(p.title)}</h3>${pill(applicationLabel(x), state)}</div>
 <small>${h(METHODS[p.method])} · ${h(levelsText(p.levels))}</small>
 <p>${h(p.summary)}</p>
 ${!x.proof.current ? '<p class="notice warn">Erneute Quellenprüfung fällig. Frist vor der Antragstellung bestätigen.</p>' : ''}
 <div class="fit-note ${state}"><strong>${h(fitLabel)}</strong>
 ${list([...x.reasons, ...x.missing, ...x.exclusions])}</div>
 <p><strong>Nächster Schritt</strong> · ${h(x.routeGate || p.next)}</p>
 ${steps.length ? '<div class="filing-note"><strong>Mehrere Anfragen und Teilzuteilung</strong>' + list(steps) + source(grid, x.filing.source, x.filing.clause) + '</div>' : ''}
 ${!guide && infoForms.length ? '<div class="inline-links"><strong>Vorlagen zur Vorbereitung</strong> ' + infoForms.map((k) => source(grid, k, grid.sources[k].title)).join(' ') + '</div>' : ''}
 ${timeline(x.dated)}
 <details class="evidence"><summary>Vergabe, Nachweise &amp; Kosten</summary>
 <div class="reading"><p>${h(p.qualification)}</p>
 ${p.storageHints && x.fit === 'possible' && x.phase === 'guide' && x.proof.current && !x.blocked ? '<div class="filing-note"><strong>Datenblatt und Speicherbetrieb</strong>' + list(p.storageHints) + source(grid, 'mit-store', 'Betriebsvorgaben') + ' · ' + source(grid, 'mit-rule-index', 'Formulare nach Netzebene') + '</div>' : ''}
 <dl class="facts-list">${def('Vergabe', p.allocation)}${p.criteria ? def('Kriterien', p.criteria.join(' · ')) : ''}
 ${def('Kosten oder Sicherheit', p.fees)}${def('Bindung und Verfall', p.reservation)}
 ${def('Bei Engpässen', p.alternative)}${p.contact ? def('Kontakt', p.contact) : ''}</dl>
 <h4>Erforderliche Unterlagen prüfen</h4>${list(p.documents)}</div></details>
 ${stagesHTML(grid, x)}
 ${guide}
 ${registration ? '<div class="inline-links">' + source(grid, registration, 'Für das Hausanschlussportal registrieren') + '</div><p class="hint">Zur Vorbereitung. Die Annahme der Unterlagen im Portal prüfen.</p>' : ''}
 ${links.includes(p.entryLink) ? '<div class="inline-links">' + source(grid, p.entryLink, p.channel === 'form' ? 'Formular beim Betreiber ansehen' : 'Betreiberportal ansehen') + '</div>' : ''}
 ${
   !guide && p.forms?.some((key) => links.includes(key))
     ? '<div class="inline-links">' +
       p.forms
         .filter((key) => links.includes(key))
         .map((key) => source(grid, key, grid.sources[key].title))
         .join(' ') +
       '</div>'
     : ''
 }
 ${sources(grid, keep)}
 </section>`;
}
export function capacityHTML(grid, result) {
  const records = result.capacity.filter((x) => x.context !== 'outside');
  const blank =
    '<p class="hint">Keine aktuelle Leistung für diesen Standort belegt. Eine Netzverträglichkeitsprüfung beim Betreiber anfordern.</p>';
  if (!records.length) return blank;
  const groups = Map.groupBy
    ? Map.groupBy(records, (x) => x.context)
    : records.reduce((m, x) => m.set(x.context, [...(m.get(x.context) || []), x]), new Map());
  return (
    blank +
    Array.from(groups.entries())
      .map(([context, arr]) => {
        const rows = arr
          .map(
            ({
              record: c,
            }) => `<tr><td>${h(c.area)}<small>${c.kv ? c.kv + ' kV' : h(levelsText(c.levels))}</small></td>
 <td>${h(DIRECTIONS[c.direction])}<small>${h({ fixed: 'fest', flexible: 'flexibel' }[c.availability] || 'Bindung offen')}</small></td>
 <td><strong>${h(c.original)}</strong></td><td>${formatDay(c.asOf)}</td></tr>`,
          )
          .join('');
        return `<h4 class="data-group">${h(CONTEXT[context])}</h4>
  <div class="table-scroll" tabindex="0" role="region" aria-label="Regionale Kapazitätsdaten"><table><thead><tr><th>Gebiet</th><th>Richtung</th><th>Angabe</th><th>Stand</th></tr></thead><tbody>${rows}</tbody></table></div>
  ${[...new Set(arr.map((x) => x.record.restriction))].map((x) => '<p class="hint">' + h(x) + '</p>').join('')}
  ${sources(
    grid,
    arr.flatMap(({ record }) =>
      record.closedRound ? [record.source, record.closedRound.terms] : [record.source],
    ),
  )}`;
      })
      .join('')
  );
}
// An operator's default map may cover only one level or direction.
// Never use it to bypass the filter of a more specific route.
export function operatorMap(grid, r) {
  const op = r.operator,
    key = op?.map;
  // The EVC address lookup also resolves negative district matches. It never
  // opens an application and sends no site data on behalf of the user.
  const addressCheck = op?.id === 'evc' && key === 'evc-lookup' && r.locality?.excluded &&
    r.state === 'DE-BB' && r.locality.current;
  if (!key || (r.outOfArea && !addressCheck) || r.levelConflict || key === op.portal || !currentLink(grid, key, r.day))
    return null;
  if (grid.prechecks?.some((x) => x.operator === op.id && x.link === key)) return null;
  const entry = grid.access?.find((x) => x.operator === op.id && x.link === key);
  if (entry?.grade === 'conflict') return null;
  if (!entry || entry.grade === 'unverified') return key;
  if (entry.nextReview <= r.day || entry.observed > r.day || r.mapYears?.status === 'review') return null;
  const levels = r.req?.level === 'auto' || entry.levels.includes(r.req?.level);
  return levels && (r.req?.direction === 'both' || entry.directions.includes(r.req?.direction))
    ? key
    : null;
}
export function operatorHead(grid, r) {
  const op = r.operator;
  if (!op) return '';
  return `<div class="operator-id"><div><h3>${h(op.legal)}</h3><small>${h(op.area)} · ${h(op.mastr)}</small></div><div class="inline-links">
 ${operatorPortal(grid, r) ? source(grid, op.portal, grid.sources[op.portal].title) : ''}
 ${operatorMap(grid, r) ? source(grid, op.map, grid.sources[op.map].title) : ''}
 ${source(grid, op.registry, 'Marktstammdatenregister')}</div></div>`;
}
export function indicatorHTML(grid, rows, day = planningDay()) {
  if (!rows.length) return '';
  const comparison = { gt: 'Über ', gte: 'Mindestens ', exact: '', approximate: 'Etwa ' };
  return rows
    .map((f) => {
      const op = grid.operators.find((o) => o.id === f.operator);
      const ref = grid.sources[f.source];
      const label = f.metric === 'expansion' ? 'Ausbauziel' : 'Nachfrage';
      const value = comparison[f.comparison] + number(f.value) + ' ' + f.unit;
      return `<div class="indicator-line"><div><small>${h(op?.name)} · ${h(label)}</small><strong>${h(value)}</strong><small>${h(f.period)}</small></div>
    <div><h4>${h(f.title)}</h4><p>${h(f.area)}. ${h(f.qualification)}</p><small>${source(grid, f.source, 'Originalangabe')} · Geprüft ${formatDay(ref.checked)}${ref.reviewOn <= day ? ' · Aktualisierung fällig' : ''}</small></div></div>`;
    })
    .join('');
}
export function precheckHTML(grid, r) {
  if (!r.prechecks?.length || r.outOfArea || r.levelConflict) return '';
  return `<section class="prechecks"><h3>Vorabfrage beim Betreiber</h3>
 <p class="hint">Die Grenzen beschreiben, was sich abfragen lässt. Eine freie Leistung am Standort ist damit nicht belegt.</p>
 ${r.prechecks
   .map((x) => {
     const v = x.route,
       manual =
         !x.proof.current || x.interrupted ||
         (v.kind === 'map' && v.access === 'unknown') ||
         ['outside', 'boundary'].includes(x.fit),
       target = grid.sources[manual ? v.sources[0] : v.link];
     const text = ['day', 'quick'].includes(x.route.kind)
       ? 'Auskunft aufrufen'
       : x.route.kind === 'map'
         ? 'Kartenhinweise öffnen'
         : 'Entfernung prüfen';
     const warning = manual || ['input', 'scope'].includes(x.fit);
     return `<article data-route="${h(v.id)}">
   <div class="route-header"><b>${h(x.direction)}${x.reason ? ' · ' + h(x.reason) : ''}</b>${pill(x.status, warning ? 'caution' : '')}</div>
   <p>${h(v.title)} · ${h(['day', 'quick'].includes(v.kind) ? x.range.split(' · ')[0] : x.range)}${r.req.level === 'auto' && ['day', 'quick'].includes(v.kind) ? ' · ' + h(levelsText(v.levels)) : ''}</p>
   <p>${h(x.next)}</p>
   ${x.detail ? '<p>' + h(x.detail) + '</p>' : ''}
   <p class="hint">${h(v.caveat)}</p>
   <div class="inline-links">${target ? external(target.url, manual ? 'Betreiberhinweis' : text) : ''}<small>${h(x.access)}</small></div>
   ${sources(grid, v.sources)}
  </article>`;
   })
   .join('')}
 <p class="hint">Externe Dienste öffnen sich auf Wunsch. Anschluss1 übergibt keine Projektwerte über diese Links.</p>
 </section>`;
}
function localProcedures(grid, r) {
  if (r.outOfArea || r.levelConflict)
    return '<h3>So geht es weiter</h3><p>Unter „Vorhaben“ Ort, Netzebene und Betreiber prüfen. In der Anfrage bleibt der Empfänger offen.</p>';
  return `<h3>Verfahren &amp; Termine</h3>
 ${r.applicable.map((p) => procedureHTML(grid, p, r.operator.id)).join('') || '<p>Für den gewählten Betreiber und Bedarf liegt kein passender Verfahrensnachweis vor.</p>'}
 ${
   r.procedures.length !== r.applicable.length
     ? '<details class="evidence"><summary>Andere Verfahren und Ausschlüsse</summary>' +
       r.procedures
         .filter((x) => x.fit === 'outside')
         .map((p) => procedureHTML(grid, p, r.operator.id))
         .join('') +
       '</details>'
     : ''
 }
 <h3>Leistung am Standort</h3>${capacityHTML(grid, r)}${publicationNote(grid, r)}
 ${networkSummary(r.works, (keys) => sources(grid, keys))}
 ${r.indicators?.length ? '<h3>Regionales Umfeld</h3><p class="hint">Aus diesen Angaben lässt sich keine freie Leistung ableiten.</p>' + indicatorHTML(grid, r.indicators, r.day) : ''}
 ${advanceHTML(r.advance, (keys) => sources(grid, keys), euro)}
 ${houseHTML(r, (keys) => sources(grid, keys))}
 ${billingNote(grid, r.quote, r.req)}
 ${leipzigHTML(r, (keys) => sources(grid, keys))}
 ${stuttgartHTML(r, (keys) => sources(grid, keys))}`;
}
export function assessmentHTML(grid, r) {
  const localMessage = r.locality && r.message.includes(r.locality.task);
  const districtSources = r.locality ? [r.locality.source] : [];
  if (r.operator?.id === 'evc' && r.locality?.excluded) districtSources.push('evc-city');
  const event = marketPrompt(grid, r.req, r.day);
  const remaining = r.tasks.filter(
    (t) =>
      !r.message.includes(t) &&
      t !== r.locality?.task &&
      t !== r.referral?.task &&
      t !== r.charging?.task &&
      t !== r.checklist?.task &&
      t !== r.injection?.task &&
      t !== r.areaNotice?.task &&
      t !== r.feedCheck?.task,
  );
  return `<div class="reading">
 <p class="subline">${h(PROJECT_TYPES[r.req.project])} · ${h(projectLabel(r.req))} · ${h(LEVELS[r.req.level] || 'Netzebene offen')}</p>
 ${operatorHead(grid, r)}
 <p class="notice${r.routeGate || (r.transfer && !r.transfer.canAddress) || (r.locality && !r.locality.canAddress) || r.outOfArea || r.levelConflict || r.holds.length || r.zeroRound.length || r.pending?.length ? ' warn' : ''}">${h(r.message)}</p>
 ${localMessage ? sources(grid, districtSources) : r.locality ? '<section class="district-check"><h3>Gebietshinweis</h3><p>' + h(r.locality.task) + '</p>' + sources(grid, districtSources) + '</section>' : ''}
 ${areaNoticeHTML(r.areaNotice, r.areaNotice ? sources(grid, r.areaNotice.sources) : '')}
 ${r.checklist ? sources(grid, r.checklist.sources) : ''}
 ${injectionHTML(r.injection, r.injection ? sources(grid, r.injection.sources) : '')}
 ${feedHTML(r.feedCheck, r.feedCheck ? sources(grid, r.feedCheck.sources) : '')}
 ${r.charging ? '<section class="charging-review"><h3>Ladeeinrichtungen · § 19 NAV</h3><p>' + h(r.charging.task) + '</p>' + sources(grid, r.charging.sources) + '</section>' : ''}
 ${r.referral ? '<section class="upstream-review"><h3>Nach der lokalen Prüfung</h3><p>' + h(r.referral.reason) + '</p><p>' + h(r.referral.task) + '</p>' + (r.referral.example ? '<p class="notice">' + h(r.referral.example) + '</p>' : '') + sources(grid, [r.referral.source]) + '</section>' : ''}
 ${r.transfer ? '<section class="operator-transfer"><h3>Antragsweg</h3><p>' + (r.transfer.canAddress ? h(r.transfer.summary) + ' ' : '') + h(r.transfer.note) + '</p>' + sources(grid, r.transfer.sources) + '</section>' : ''}
 ${event ? '<section class="next-bid"><h3>Bei geplanter Teilnahme</h3><p><strong>' + h(event.label) + '</strong><br>' + h(event.caption) + '</p><button class="text-button" data-project-market="' + h(event.track) + '">Ausschreibungen vergleichen →</button></section>' : ''}
 ${precheckHTML(grid, r)}
 ${mapYearsHTML(r.mapYears, (keys) => sources(grid, keys))}
 ${localProcedures(grid, r)}
 <h3>${r.timePlan?.rough ? 'Zeitrahmen der Grobplanung' : r.timePlan && !r.timePlan.build ? 'Zeitrahmen des Verfahrens' : 'Inbetriebnahme'}</h3>
 ${timingHTML(r.timePlan, (keys) => sources(grid, keys))}
 <p>${r.req.targetDate ? 'Ihr Wunschdatum ist der ' + formatDay(r.req.targetDate) + '. ' : ''}Ein belastbarer Fertigstellungstermin liegt nicht vor. Antrags- und Antwortfristen sind getrennt von Planung, Beschaffung und Bau zu prüfen.</p>
 ${remaining.length ? '<h3>Offene Punkte</h3>' + list(remaining) : ''}
 ${caseLinks(grid, r)}
 <h3>Recht und Technik</h3><p class="hint">Auswahl von Prüfpunkten für das Vorhaben. Besondere Voraussetzungen und Übergangsregeln am Original prüfen.</p>
 ${r.rules.map((x) => ruleHTML(grid, x)).join('')}</div>`;
}
