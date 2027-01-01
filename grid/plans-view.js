import { download } from './csv.js';
import { escapeHTML as h } from './markup.js';
import { number, formatDay } from './project.js';
import { source, sources } from './evidence.js';
import { planningDay } from './power.js';
import {
  PLAN_TECH,
  PLAN_VOLTAGE,
  PLAN_QUARTER,
  PLAN_FIELDS,
  actorNames,
  planPower,
  planReport,
  planShare,
  plansCSV,
} from './plans.js';

const labels = {
  region: 'Bundesland',
  tech: 'Anlagenart',
  actor: 'Netzbetreiber',
  voltage: 'Netzebene',
  quarter: 'Quartal',
};
const every = {
  region: 'Deutschland',
  tech: 'Alle Anlagenarten',
  actor: 'Alle Zuordnungen',
  voltage: 'Alle Netzebenen',
  quarter: 'Ganzes Jahr',
};
const fields = ['region', 'tech', 'actor', 'voltage', 'quarter'];
const order = ['tech', 'region', 'actor', 'voltage', 'quarter'];
const option = (key, value, current) =>
  `<option value="${h(key)}"${key === String(current) ? ' selected' : ''}>${h(value)}</option>`;
const visible = (s) => Object.fromEntries(Object.entries(s).sort((a, b) => a[1].localeCompare(b[1], 'de')));
function choices(grid, regions) {
  return {
    tech: visible(PLAN_TECH),
    region: visible(regions),
    actor: actorNames(grid),
    voltage: PLAN_VOLTAGE,
    quarter: PLAN_QUARTER,
  };
}
const valueTip = (w) => number(w / 1000, 3) + ' kW';

function filtersUI(opts, s) {
  return fields
    .map(
      (key) =>
        `<div><label for="plans-${key}">${labels[key]}</label><select data-plan-field="${key}" id="plans-${key}">${option('', every[key], s.filters[key])}${Object.entries(
          opts[key],
        )
          .map(([code, text]) => option(code, text, s.filters[key]))
          .join('')}</select></div>`,
    )
    .join('');
}
function tableHeader(s) {
  return `<div class="plans-split"><h3 id="plans-heading">Anteil an der gemeldeten Leistung</h3><div class="plans-grouping" role="group" aria-label="Ergebnisse gruppieren">${order.map((key) => `<button type="button" data-plan-split="${key}" aria-pressed="${key === s.split}">${h(labels[key])}</button>`).join('')}</div></div>`;
}
function metric(label, value, context) {
  return `<div><dt>${h(label)}</dt><dd>${h(value)}</dd><dd>${h(context)}</dd></div>`;
}

export function planTotals(report) {
  const { total, influence, withoutLargest, open, multi, level } = report;
  if (!total.count)
    return '<p class="notice warn">Keine Meldungen für diese Auswahl. Filter ändern oder zurücksetzen. Die Anschlusslage ist offen.</p>';
  const identified = total.count - open.count - multi.count;
  const dominant = withoutLargest && influence >= 0.2;
  return `<dl class="plan-totals">
 ${metric('Nettonennleistung', planPower(total.netW), number(total.count) + ' ' + (total.count === 1 ? 'Einheit' : 'Einheiten') + ' in Planung')}
 ${metric('Größte Einheit', planPower(total.largestW), planShare(influence) + ' der Leistung')}
 ${metric('Eindeutige Betreiberangabe', number(identified), identified === total.count ? 'Bei allen Meldungen' : [open.count ? number(open.count) + ' ohne Angabe' : '', multi.count ? number(multi.count) + ' mehrdeutig' : ''].filter(Boolean).join(' · '))}
 </dl>
 ${dominant ? `<p class="plan-warning">Ohne die größte Meldung wären es ${planPower(withoutLargest)}. Die Summe hängt stark von einer einzelnen Planung ab.</p>` : ''}
 ${level.count ? `<p class="level-count">${number(level.count)} ${level.count === 1 ? 'Einheit hat' : 'Einheiten haben'} keine eindeutige Netzebene.</p>` : ''}`;
}

function displayRow(opts, report, entry, filter) {
  const { split } = report;
  const { code, netW, count, largestW, share } = entry;
  const selected = String(filter[split]) === code;
  const label = opts[split][code] || code;
  return `<tr>
 <th scope="row"><button data-plan-pick="${h(code)}" title="${selected ? 'Filter lösen' : 'Auswahl eingrenzen'}" aria-label="${h(label)} · ${selected ? 'Filter lösen' : 'Auswahl eingrenzen'}">${h(label)}<span aria-hidden="true">${selected ? '×' : '›'}</span></button></th>
 <td data-field="Einheiten">${number(count)}</td>
 <td data-field="Leistung" title="${valueTip(netW)}"><strong>${planPower(netW)}</strong></td>
 <td data-field="Anteil"><div class="graph-share"><span aria-hidden="true"><i style="width: ${share * 100}%"></i></span><b>${planShare(share)}</b></div></td>
 <td data-field="Größte Einheit" title="${valueTip(largestW)}">${planPower(largestW)}</td></tr>`;
}
export function plansTable(opts, report, filter, shown) {
  if (!report.total.count) return '';
  const { groups, split } = report;
  const subset = groups.slice(0, shown);
  return `<table aria-labelledby="plans-heading"><thead><tr><th scope="col">${h(labels[split])}</th><th scope="col">Einheiten</th><th scope="col">Leistung</th><th scope="col">Anteil</th><th scope="col">Größte Einheit</th></tr></thead>
 <tbody>${subset.map((g) => displayRow(opts, report, g, filter)).join('')}</tbody></table>
 ${groups.length > shown ? `<button type="button" class="text-button" data-plan-more>Weitere ${Math.min(groups.length - shown, 25)} zeigen · ${subset.length} von ${groups.length}</button>` : ''}`;
}

function provenance(grid, report) {
  const id = 'mastr-plans-' + report.year;
  return `<aside class="plans-notes"><h3>Wie die Werte zu lesen sind</h3>
 <p>Eine Einheit ist eine einzelne Registermeldung. Ein Windpark kann mehrere enthalten. Einheiten ohne eindeutigen Betreiber zählen in der Gesamtauswahl einmal. Bei einer Beschränkung auf einen Betreiber werden nur Meldungen mit genau dieser Betreiberkennung berücksichtigt.</p>
 <p>Der Betriebsstatus „In Planung“ erfasst auch Vorhaben, die später verschoben oder aufgegeben werden können. Der Auszug ist kein Verzeichnis aller Vorhaben. Stromverbraucher wie Rechenzentren sind in diesem Auszug der Stromerzeugungseinheiten nicht enthalten. Die Speicherleistung beschreibt die Erzeugungsseite.</p>
 <p>Bundesnetzagentur · ${source(grid, id, 'Marktstammdatenregister, erweiterte Einheitenübersicht')} · ${source(grid, 'gov-lic', 'Datenlizenz Deutschland – Namensnennung – Version 2.0')}. Auswahl, Umrechnung von kW in W und Gruppierung durch Anschluss1. Ansicht gerundet, Export in Watt. In der Datei stehen die gefilterten Gruppen vor der Zusammenfassung.</p>
 ${sources(grid, [id, 'mastr-planning', 'mastr-filter', 'mastr-field', 'mastr-terms', 'gov-lic'])}</aside>`;
}

function downloadCSV(report, grid, regions) {
  download(
    'Anschluss1-Planungen-' + report.year + '-Stand-' + report.proof.observed + '.csv',
    plansCSV(report, grid, regions),
  );
}
export function attachPlans(body, grid, regions, s, now = planningDay()) {
  const opts = choices(grid, regions),
    years = [...new Set(grid.plans.map((p) => p.year))].sort();
  if (!years.includes(s.year)) s.year = years[0];
  function mount() {
    const initial = planReport(grid, s.year);
    const proof = initial.proof;
    const chooseYear =
      years.length === 1
        ? ''
        : `<label>Planjahr <select id="plans-year">${years.map((y) => option(String(y), y, s.year)).join('')}</select></label>`;
    body.innerHTML = `<section class="atlas-group plans-ui">
   <div class="plans-top"><div><h2>Geplante Inbetriebnahmen ${s.year}</h2><p class="lead">Erzeugungsanlagen und Speicher über 1 MW je Einheit. Die gemeldeten Leistungen lassen keine Rückschlüsse auf freie Anschlüsse, Zusagen oder Stromverbrauch zu.</p></div>
   <div class="plans-proof"><span>${source(grid, 'mastr-plans-' + s.year, 'Marktstammdatenregister')}</span><span>Stand ${formatDay(proof.observed)}</span>${proof.reviewOn <= now ? '<strong>Aktualisierung fällig</strong>' : ''}${chooseYear}</div></div>
   <div class="plans-controls">${filtersUI(opts, s)}<button type="button" class="text-button" data-plan-clear>Zurücksetzen</button></div>
   <div class="plans-values" id="plans-summary" tabindex="-1" aria-live="polite" aria-atomic="true"></div>
   <div id="plans-jump"></div>
   <div class="paper plans-report">${tableHeader(s)}<div class="plans-grid"></div><div class="plans-actions"><button type="button" class="text-button" data-plan-export>Auswahl als CSV</button><button type="button" class="text-button" data-screen="stats">Anfragen und Vergaben ansehen →</button></div></div>
   ${provenance(grid, initial)}</section>`;
    const section = body.querySelector('.plans-ui');
    const summary = section.querySelector('#plans-summary'),
      output = section.querySelector('.plans-grid');
    function render(focus = false, more = false) {
      const r = planReport(grid, s.year, s.filters, s.split);
      const currentCount = output.querySelectorAll('tbody tr').length;
      summary.innerHTML = planTotals(r);
      const target = grid.operators.find((o) => o.mastr === s.filters.actor);
      section.querySelector('#plans-jump').innerHTML = target
        ? `<button class="text-button" type="button" data-plans-op="${h(target.id)}">Verfahren bei ${h(target.name)} ansehen →</button>`
        : '';
      section
        .querySelectorAll('[data-plan-split]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.planSplit === s.split)));
      output.innerHTML = plansTable(opts, r, s.filters, s.shown);
      section.querySelector('[data-plan-export]').disabled = !r.total.count;
      section.querySelector('[data-plan-clear]').disabled = !r.active;
      if (focus) {
        summary.focus({ preventScroll: true });
        section.querySelector('.plans-controls').scrollIntoView({ block: 'nearest' });
        summary.scrollIntoView({ block: 'nearest' });
      } else if (more) output.querySelectorAll('tbody button')[currentCount]?.focus();
    }
    render();
    section.addEventListener('change', (e) => {
      if (e.target.id === 'plans-year') {
        s.year = Number(e.target.value);
        s.shown = 25;
        mount();
        body.querySelector('#plans-year')?.focus();
        return;
      }
      const field = e.target.dataset.planField;
      if (!PLAN_FIELDS.includes(field)) return;
      s.filters[field] = e.target.value;
      s.shown = 25;
      render();
    });
    section.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const d = button.dataset;
      if ('planClear' in d) {
        s.filters = {};
        s.shown = 25;
        section.querySelectorAll('[data-plan-field]').forEach((el) => {
          el.value = '';
        });
        render();
        section.querySelector('#plans-region').focus();
        return;
      }
      if ('planExport' in d) {
        downloadCSV(planReport(grid, s.year, s.filters, s.split), grid, regions);
        return;
      }
      if ('planMore' in d) {
        s.shown += 25;
        render(false, true);
        return;
      }
      if (PLAN_FIELDS.includes(d.planSplit)) {
        s.split = d.planSplit;
        s.shown = 25;
        render();
        return;
      }
      if (d.planPick && Object.hasOwn(opts[s.split], d.planPick)) {
        const field = s.split,
          change = s.filters[field] !== d.planPick;
        s.filters[field] = change ? d.planPick : '';
        section.querySelector('#plans-' + field).value = s.filters[field];
        s.shown = 25;
        if (change) s.split = field === 'tech' ? 'region' : 'tech';
        render(true);
      }
    });
  }
  mount();
}
