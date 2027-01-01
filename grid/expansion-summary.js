import { escapeHTML as h } from './markup.js';
import { regionNames } from './regions.js';

// Cite the work only. The project linked to a work can be a third party's private connection.
export function networkSummary(rows, cite, print = false) {
  if (!rows?.length) return '';
  const region = regionNames[rows[0].item.state];
  const title = 'Ausbauvorhaben in ' + h(region) + ' · ' + rows.length;
  const list = rows
    .map(({ item, all, review, hasService }) => {
      const milestones = all
        .map(
          (m) =>
            `<li><b>${h(m.when)}</b> · ${h(m.label)}${m.elapsed ? ' · Zeitraum verstrichen, Status offen' : ''}</li>`,
        )
        .join('');
      return `<div><p><strong>${h(item.site)}</strong>${review ? ' · Prüfung fällig' : ''}</p>
    <ul>${milestones}</ul><p>${hasService ? '' : 'Inbetriebnahme offen. '}${h(item.note)}</p>${cite(item.sources)}</div>`;
    })
    .join('');
  const content = `<p>Auswahl von Planungen beim gewählten Betreiber im Bundesland. Ob Ihr Anschluss davon abhängt, ist offen. Die Termine belegen keine freie Leistung.</p>${list}`;
  return print
    ? '<h3>' + title + '</h3>' + content
    : '<details class="evidence work-context"><summary>' + title + '</summary>' + content + '</details>';
}
