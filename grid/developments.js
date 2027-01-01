import { escapeHTML as h } from './markup.js';
import { periodBounds as span } from './period.js';
import { number } from './project.js';
import { source, sources } from './evidence.js';
import { planningDay } from './power.js';

export const PROJECT_BASIS = {
  'flex-contract': 'Flexibler Vertrag',
  contract: 'Anschlussvertrag gemeldet',
  'operator-plan': 'Anbindung laut Netzbetreiber',
  'link-limit': 'Höchstwert der Anbindung',
  equipment: 'Anlagenleistung',
};
const SECTOR = {
  storage: 'Batteriespeicher',
  datacenter: 'Rechenzentrum',
  offshore: 'Wind auf See',
  solar: 'Photovoltaik',
  wind: 'Wind an Land',
  industry: 'Industrie',
  electrolyser: 'Elektrolyse',
};
const STEP = { supply: 'Versorgung', build: 'Bau', service: 'Betrieb', link: 'Netzanbindung' };

// Only compare expected dates of the same milestone for an individual project.
// A year overlaps each of its quarters. A group start cannot date an individual site.
export function evidenceTiming(item) {
  const schedule = item.schedule.filter((s) => s.scope === 'site');
  const conflicting = new Set();
  for (const a of schedule) {
    const [, until] = span(a.period);
    for (const b of schedule) {
      if (a.step === b.step && until < span(b.period)[0]) conflicting.add(a.step);
    }
  }
  return {
    conflicting: [...conflicting],
    groupOnly: schedule.length === 0,
    site: schedule.filter((s) => !conflicting.has(s.step)),
  };
}

export function evidenceRows(grid, query = {}, day = planningDay()) {
  return (grid.developments ?? [])
    .filter(
      (r) =>
        (!query.state || r.state === query.state) &&
        (!query.operator || r.operator === query.operator) &&
        (!query.segment || r.segment === query.segment),
    )
    .map((item) => ({
      item,
      operator: grid.operators.find((o) => o.id === item.operator)?.name ?? 'Betreiber offen',
      timing: evidenceTiming(item),
      review: item.sources.some((id) => !grid.sources[id] || grid.sources[id].reviewOn <= day),
      available: null,
    }))
    .sort((a, b) => a.item.site.localeCompare(b.item.site, 'de'));
}
export function developmentsHTML(grid, regions, query = {}, day = planningDay()) {
  const rows = evidenceRows(grid, query, day);
  if (!rows.length) return '';
  const content = rows
    .map(({ item, operator, timing, review }) => {
      const next = timing.conflicting.length
        ? 'Betriebsstart widersprüchlich'
        : timing.groupOnly
          ? 'Einzeltermin offen'
          : 'Planung';
      const times = item.schedule
        .map(
          (t) =>
            '<li><span>' +
            h(STEP[t.step]) +
            (t.scope === 'group' ? ' · Gruppe' : '') +
            '</span><div>' +
            h(t.label) +
            ' ' +
            source(grid, t.source, 'Beleg') +
            '</div></li>',
        )
        .join('');
      const size = (item.basis === 'link-limit' ? 'Max. ' : '') + number(item.value) + ' ' + h(item.unit);
      const context =
        h(operator) + ' · ' + h(SECTOR[item.segment]) + (item.kv ? ' · ' + number(item.kv) + ' kV' : '');
      const project = h(item.site);
      const label = h(PROJECT_BASIS[item.basis]);
      return (
        '<details class="case-evidence"><summary><span><strong>' +
        project +
        '</strong><small>' +
        h(regions[item.state] || item.state) +
        ' · ' +
        context +
        '</small></span><span><strong>' +
        size +
        '</strong><small>' +
        label +
        '</small></span><span class="' +
        (review || timing.conflicting.length ? 'review' : '') +
        '">' +
        h(review ? 'Stand nachprüfen' : next) +
        '</span></summary><div class="case-body"><p>' +
        h(item.qualification) +
        '</p><ul>' +
        times +
        '</ul>' +
        sources(grid, item.sources) +
        '</div></details>'
      );
    })
    .join('');
  return (
    '<article class="paper examples"><div class="eyebrow">Belegte Projekte ab 2027</div><h3>Welche Leistung ist einzelnen Vorhaben zugeordnet?</h3><p>Diese Beispiele zeigen Vertragsgrößen und Planungsstände. Die freie Leistung für weitere Projekte bleibt an allen genannten Orten offen.</p>' +
    content +
    '</article>'
  );
}
