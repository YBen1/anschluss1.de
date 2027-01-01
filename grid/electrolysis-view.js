import { escapeHTML as h } from './markup.js';
import { number, formatDay } from './project.js';
import { source, sources } from './evidence.js';
import { download } from './csv.js';
import { EL_STAGES, EL_ORDER, electrolysisReport, electrolysisCSV } from './electrolysis.js';

export function planningSwitch(active) {
  return (
    '<div class="capacity-switch plan-switch" role="group" aria-label="Planungsdaten">' +
    [
      ['register', 'Inbetriebnahmen 2027'],
      ['hydrogen', 'Elektrolyse an Land'],
    ]
      .map(
        ([key, title]) =>
          '<button type="button" aria-pressed="' +
          (active === key) +
          '" data-plan-mode="' +
          key +
          '">' +
          title +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
const amount = (x) => (x ? number(x.kw / 1000, 3) + ' MW' : 'Keine Zeile');
function countText(x) {
  if (!x) return 'Keine veröffentlichte Zeile in der Auswahl';
  return (
    number(x.rows) +
    (x.rows === 1 ? ' Zeile' : ' Zeilen') +
    ' · ' +
    number(x.identifiers) +
    (x.identifiers === 1 ? ' Kennung' : ' Kennungen') +
    (x.zeros ? ' · ' + number(x.zeros) + (x.zeros === 1 ? ' Nullwert' : ' Nullwerte') : '')
  );
}
function select(field, title, entries, value) {
  return (
    '<div><label for="electro-' +
    field +
    '">' +
    h(title) +
    '</label><select data-electro-filter="' +
    field +
    '" id="electro-' +
    field +
    '">' +
    Object.entries(entries)
      .map(
        ([v, n]) =>
          '<option value="' + h(v) + '"' + (v === value ? ' selected' : '') + '>' + h(n) + '</option>',
      )
      .join('') +
    '</select></div>'
  );
}
function headline(heading, d) {
  return (
    '<div><div>' +
    h(heading) +
    '</div><strong>' +
    h(amount(d)) +
    '</strong><small>' +
    h(countText(d)) +
    '</small></div>'
  );
}
function cell(group, label, max, weight = '') {
  const val = group ? '<b>' + h(amount(group)) + '</b>' : '<span class="electro-empty">Keine Zeile</span>';
  const width = max > 0 && group && group.kw > 0 ? (group.kw * 100) / max : 0;
  return (
    '<span class="electro-cell ' +
    weight +
    '"><small>' +
    h(label) +
    '</small>' +
    val +
    '<span class="electro-line" aria-hidden="true"><i style="width:' +
    width +
    '%"></i></span></span>'
  );
}
function item(row, max, stage) {
  const content =
    '<span class="electro-name">' +
    h(row.name) +
    '</span>' +
    cell(row.listed, 'Veröffentlicht', max) +
    cell(row.joint, 'Davon gemeinsam', max, 'joint');
  if (!row.listed) {
    return (
      '<div class="electro-row electro-absent"><span class="electro-name">' +
      h(row.name) +
      '</span><span>' +
      (row.published ? 'Keine Zeile für diesen Status' : 'Kein Eintrag in der öffentlichen Liste') +
      '</span></div>'
    );
  }
  return (
    '<details class="electro-record" data-electro-region="' +
    h(row.code) +
    '"><summary class="electro-row">' +
    content +
    '</summary>' +
    breakdown(row, stage, false) +
    '</details>'
  );
}
function breakdown(row, stage, selected) {
  const groups = stage === 'all' ? row.parts : row.parts.filter((g) => g.stage === stage);
  const info = selected
    ? ''
    : '<p>Veröffentlicht · ' +
      h(countText(row.listed)) +
      '<br>Gemeinsames Szenario · ' +
      h(countText(row.joint)) +
      '</p>';
  const head = selected ? '' : '<h3>Projektstatus</h3>';
  return (
    '<div class="electro-breakdown' +
    (selected ? ' paper electro-single' : '') +
    '">' +
    head +
    info +
    '<table aria-label="' +
    h(row.name) +
    ' nach Projektstatus"><thead><tr><th scope="col">Status</th><th scope="col">Veröffentlicht</th><th scope="col">Davon gemeinsam</th></tr></thead><tbody>' +
    groups
      .map(
        (g) =>
          '<tr><th scope="row">' +
          h(EL_STAGES[g.stage]) +
          '</th><td>' +
          h(amount(g.listed)) +
          '</td><td>' +
          h(amount(g.joint)) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><p>Kennungen können mehrere Ausbaustufen umfassen. Der Status allein belegt weder einen Betriebsbeginn noch einen Anschlussvertrag.</p></div>'
  );
}
export function electrolysisResults(report) {
  if (!report)
    return '<p class="pub-empty" role="alert">Die Quelldaten sind unvollständig. Bitte Original prüfen.</p>';
  if (!report.listed) {
    const area = report.region ? report.rows[0].name : 'Deutschland';
    return (
      '<p role="status" class="pub-empty">' +
      h(area) +
      ' · Keine veröffentlichten Zeilen in dieser Auswahl. Zur verfügbaren Anschlussleistung lässt sich daraus keine Aussage treffen.</p>'
    );
  }
  const top = Math.max(...report.rows.map((r) => r.listed?.kw ?? 0));
  const region = report.region
    ? report.rows[0].name
    : report.covered + ' von ' + report.rows.length + ' Bundesländern mit Angaben';
  return `<div role="status" aria-atomic="true">
 <div class="electro-overview">${headline('Veröffentlichte elektrische Leistung', report.listed)}${headline('Davon im gemeinsamen Szenario', report.joint)}</div>
 <div class="electro-caption"><strong>${h(region)}</strong> · ${h(EL_STAGES[report.stage] || 'Alle Projektstufen')}</div>
 </div>
 ${
   report.region
     ? breakdown(report.rows[0], report.stage, true)
     : ` <div class="paper electro-records">
 <div class="electro-row electro-head" aria-hidden="true"><span>Bundesland</span><span>Veröffentlicht</span><span>Davon gemeinsam</span></div>
 ${report.rows.map((r) => item(r, top, report.stage)).join('')}
 </div>`
 }
 <div class="electro-toolbar"><button type="button" class="text-button" data-export-electro>Auswahl als CSV</button>
 <small>${report.region ? '„Keine Zeile“ bedeutet, dass es zu dieser Auswahl keinen öffentlichen Eintrag gibt.' : 'Die Balken haben in beiden Spalten dieselbe Skala. Öffnen Sie ein Bundesland für die einzelnen Projektstufen.'}</small></div>`;
}
function provenance(grid, proof, offshore, day) {
  return `<aside class="electro-source"><h3>Wie lese ich die Tabelle?</h3>
 <p>Die Auswahl „gemeinsam“ folgt der Kennzeichnung in der Originaldatei. Sie bezeichnet den für die gemeinsame Netzplanung berücksichtigten Teil. Der Planungszyklus 2027 betrachtet die Zieljahre 2040 und 2045. Für einzelne Vorhaben nennt die Liste hier keinen Inbetriebnahmetermin.</p>
 <p>Jede öffentliche Zeile wird je Auswahl einmal gezählt. Gleiche Kennungen können mehrere Ausbaustufen umfassen. Manche Vorhaben sind laut Quellenhinweis nicht öffentlich. Die Summenzeilen der Szenarien bleiben deshalb außen vor.</p>
 ${offshore.listed ? '<p>Nordsee gesondert · ' + h(amount(offshore.listed)) + ' in ' + h(offshore.listed.rows) + ' Zeilen der gesamten Liste. Diese Offshore-Projekte benötigen laut Methodik auf Seite 94 keinen Stromnetzanschluss und fehlen deshalb im Landvergleich.</p>' : ''}
 <p>Bundesnetzagentur · ${source(grid, 'bn-el27', 'Gemeinsame Elektrolyseurliste')} · ${source(grid, 'gov-lic', 'dl-de/by-2-0')}. Von Anschluss1 nach Land und Projektstatus gruppiert, von MW in kW umgerechnet und summiert. Maßgeblich ist die elektrische Leistung in Spalte B. Werte in MWth sind ausgeschlossen.</p>
 <p>Sichtung ${h(formatDay(proof.observed))} · ${day >= proof.reviewOn ? 'Überprüfung fällig' : 'Wiedervorlage ' + h(formatDay(proof.reviewOn))}</p>
 ${sources(grid, ['bn-el27', 'bn-gas-27', 'bn-scenarios', 'bn-data-terms', 'gov-lic'])}</aside>`;
}
export function attachElectrolysis(body, grid, regions, state, day) {
  const evaluate = () => electrolysisReport(grid, regions, state);
  const report = evaluate();
  if (!report) {
    body.innerHTML = electrolysisResults(report);
    return;
  }
  body.innerHTML = `<section class="atlas-group electrolysis">
 <h2>Elektrolyse an Land</h2>
 <p class="lead">Der Entwurf 2027 betrachtet die Jahre 2040 und 2045. Das gemeinsame Szenario umfasst einen Teil der gemeldeten Leistung. Die freie Anschlussleistung bleibt offen.</p>
 <div class="electro-filters paper">
 ${select('region', 'Gebiet', { '': 'Alle Bundesländer', ...regions }, state.region)}
 ${select('stage', 'Projektstatus', { all: 'Alle Stufen', ...EL_STAGES }, state.stage)}
 ${select('order', 'Sortieren nach', EL_ORDER, state.order)}
 <button type="button" class="text-button" data-reset-electro>Zurücksetzen</button>
 </div><div id="electro-results">${electrolysisResults(report)}</div>
 ${provenance(grid, report.proof, report.offshore, day)}
 <button type="button" class="text-button" data-screen="stats">Anfragen und Vergaben ansehen →</button></section>`;
  const ui = body.querySelector('.electrolysis');
  const reset = ui.querySelector('[data-reset-electro]');
  const enable = () => {
    ui.querySelector('#electro-order').disabled = Boolean(state.region);
    reset.disabled = !state.region && state.stage === 'all' && state.order === 'joint';
  };
  enable();
  function render() {
    ui.querySelector('#electro-results').innerHTML = electrolysisResults(evaluate());
    enable();
  }
  ui.addEventListener('change', (e) => {
    const field = e.target.dataset.electroFilter;
    if (!field || !Object.hasOwn(state, field)) return;
    state[field] = e.target.value;
    render();
  });
  ui.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === reset) {
      Object.assign(state, { stage: 'all', region: '', order: 'joint' });
      for (const el of ui.querySelectorAll('[data-electro-filter]'))
        el.value = state[el.dataset.electroFilter];
      render();
      ui.querySelector('#electro-region').focus();
    }
    if (b.hasAttribute('data-export-electro')) {
      const selected = evaluate();
      if (selected?.listed)
        download(
          'Anschluss1-Elektrolyse-Planung-2027-' + selected.proof.observed + '.csv',
          electrolysisCSV(selected, grid),
        );
    }
  });
}
