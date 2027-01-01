import { escapeHTML as h } from './markup.js';
import { networkWorks, networkYears, workKinds, phases, workPeriod } from './expansions.js';
import { regionNames } from './regions.js';
import { formatDay, number } from './project.js';
import { pill, source, sources } from './evidence.js';
import { PROJECT_BASIS, evidenceTiming } from './developments.js';

function control(name, title, empty, values, selected) {
  const options = [['', empty], ...values]
    .map(
      ([value, label]) =>
        `<option value="${h(value)}"${value === selected ? ' selected' : ''}>${h(label)}</option>`,
    )
    .join('');
  return `<div><label for="works-${name}">${h(title)}</label><select id="works-${name}" data-works-filter="${name}">${options}</select></div>`;
}
function projectNote(grid, p, day) {
  if (!p) return '';
  const time = evidenceTiming(p);
  const review = p.sources.some((k) => !grid.sources[k]?.reviewOn || grid.sources[k].reviewOn <= day);
  return `<h4>Verknüpftes Einzelprojekt</h4>
    <p><b>${h(p.site)} · ${number(p.value)} ${h(p.unit)}</b><br>${h(PROJECT_BASIS[p.basis])}. ${h(p.qualification)}</p>
    ${time.conflicting.length ? '<p>Terminangaben widersprechen sich. Betreiber fragen.</p>' : ''}
    ${time.site.map((t) => `<p>${h(t.label)}${t.label.includes(t.period) ? '' : ' · ' + h(workPeriod(t))}. ${source(grid, t.source, 'Terminbeleg')}</p>`).join('')}
    ${review ? '<p>Projektangaben erneut prüfen.</p>' : ''}${sources(grid, p.sources)}`;
}
function rowHTML(grid, day, row) {
  const { item: w, op, next, all, review, hasService, project } = row;
  const voltage = w.kv.length ? w.kv.join('/') + ' kV' : 'Spannung offen';
  const date = all.find((m) => m.phase === 'service');
  const flag = next.elapsed ? 'Status offen' : review ? 'Prüfung fällig' : 'Geplant';
  const route = grid.access?.some((x) => x.operator === op.id);
  // A match refers to this milestone alone. Other phases remain visible for context.
  const timeline = all
    .map(
      (m) => `<li${m.match ? ' class="work-hit"' : ''}>
   <div><b>${h(m.when)}</b> · ${h(phases[m.phase])}${m.elapsed ? ' · Planzeitraum verstrichen, Umsetzung offen' : ''}</div>
   <p>${h(m.label)} · ${source(grid, m.source, 'Beleg')}</p></li>`,
    )
    .join('');
  return `<details class="access-item work-row" data-work-id="${h(w.id)}">
  <summary>
   <span><strong>${h(w.site)}</strong><small>${h(regionNames[w.state])} · ${h(op.name)}</small></span>
   <span>${h(workKinds[w.kind])}<small>${h(voltage)}</small></span>
   <span><strong>${h(next.when)}</strong><small>${h(phases[next.phase])}</small></span>
   ${pill(flag, next.elapsed || review ? 'caution' : '')}
  </summary>
  <div class="access-body">
   <div><h3>${hasService ? 'Inbetriebnahme ' + (date.elapsed ? 'war für ' : 'geplant für ') + h(date.when) : 'Inbetriebnahme offen'}</h3>
   <p>${h(w.note)}</p><ol class="work-timeline">${timeline}</ol>
   ${projectNote(grid, project, day)}</div>
   <div class="access-meta"><h4>Quellen und Planungsstand</h4>
   <p>${review ? 'Quellenprüfung fällig seit' : 'Erneut prüfen bis'} <b>${h(formatDay(row.due))}</b></p>
   ${sources(grid, w.sources, true)}
   <h4>Für Ihren Standort klären</h4><p>Welcher Netzverknüpfungspunkt ist vorgesehen? Hängt der Anschluss von diesem Ausbau ab? Bezug und Einspeisung getrennt bestätigen lassen.</p>
   ${route ? `<button class="text-button" type="button" data-capacity-mode="access" data-network-access="${h(op.id)}">Zu den Auskünften von ${h(op.name)} →</button>` : op.portal ? source(grid, op.portal, 'Zum Netzbetreiber') : ''}
   </div></div></details>`;
}

function networkResult(grid, day, q) {
  const rows = networkWorks(grid, day, q);
  const matches = rows.reduce((n, r) => n + r.matches.length, 0);
  const line = rows.length + ' Bauvorhaben · ' + matches + ' ' + (matches === 1 ? 'Termin' : 'Termine');
  return {
    line,
    body: rows.length
      ? rows.map((r) => rowHTML(grid, day, r)).join('')
      : '<p class="pub-empty">Für diese Auswahl ist kein Bauvorhaben dokumentiert. Erweitern Sie die Suche oder prüfen Sie die Betreiberseite. Die Anschlussmöglichkeit bleibt offen.</p>',
  };
}
export function updateNetwork(root, grid, day, q) {
  const result = networkResult(grid, day, q);
  root.querySelector('#works-count').textContent = result.line;
  root.querySelector('#works-list').innerHTML = result.body;
}
export function networkPanel(grid, day, q = {}) {
  const rows = grid.expansions ?? [];
  const result = networkResult(grid, day, q);
  const ops = grid.operators
    .filter((op) => rows.some((w) => w.operator === op.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((o) => [o.id, o.name]);
  return `<section class="atlas-group works"><h2>Geplanter Netzausbau</h2>
  <p class="lead">Ausgewählte Leitungen und Umspannwerke ab 2027. Die Pläne belegen keine freie Anschlussleistung.</p>
  <div class="work-filters paper">
  <div><label for="works-text">Ort, Leitung oder Stichwort</label><input id="works-text" type="search" maxlength="96" autocomplete="off" placeholder="z. B. Oranienburg" value="${h(q.text ?? '')}"></div>
  ${control('region', 'Bundesland', 'Alle Bundesländer', Object.entries(regionNames), q.region)}
  ${control('operator', 'Netzbetreiber', 'Alle Betreiber', ops, q.operator)}
  ${control('phase', 'Phase', 'Alle Phasen', Object.entries(phases), q.phase)}
  ${control(
    'year',
    'Planjahr',
    'Alle Jahre',
    networkYears(rows).map((y) => [y, y]),
    q.year,
  )}
  </div>
  <div class="access-count"><p><strong id="works-count" role="status">${h(result.line)}</strong> · Zeitplan und Quellen aufklappen.</p>
  <button type="button" class="text-button" data-capacity-mode="works" data-reset-works>Filter zurücksetzen</button></div>
  <div id="works-list">${result.body}</div>
  <p class="hint">Die Liste nennt je Projekt den nächsten passenden Termin. Abgelaufene Planzeiträume belegen keine Fertigstellung. Die Jahresauswahl erfasst auch mehrjährige Zeitfenster. Projekte von Übertragungsnetzbetreibern belegen keine örtliche Zuständigkeit.</p>
  </section>`;
}
