import { external, escapeHTML as h } from './markup.js';
import { formatDay } from './project.js';
import { planningDay } from './power.js';

export const needsReview = ({ state }) => ['review', 'missing', 'empty'].includes(state);
const description = {
  tracked: 'Erststand erfasst',
  matched: 'Suchmerkmale vorhanden',
  review: 'Wortlaut prüfen',
  missing: 'Abschnitt fehlt',
  empty: 'Ohne Regelungstext',
};
export function lawStatus(grid) {
  const books = (grid.statutes ?? [])
    .map((row) => ({ ...row, findings: row.sections.filter(needsReview) }))
    .sort((a, b) => b.findings.length - a.findings.length || a.book.localeCompare(b.book, 'de'));
  return {
    books,
    flagged: books.filter((q) => q.findings.length),
    findings: books.reduce((n, x) => n + x.findings.length, 0),
    sections: books.reduce((n, x) => n + x.sections.length, 0),
  };
}
// Pin citations to the selected book. Cross-references and numerical ranges
// must be checked in both books without treating paragraph numbers as sections.
function mentions(rule) {
  const entries = new Set();
  if (!rule.ref?.startsWith('§')) return entries;
  for (const x of rule.ref.matchAll(/§{1,2}\s*(\d+[a-z]?(?:\s*(?:,|und|–|-)\s*\d+[a-z]?)*)/g)) {
    const part = x[1];
    for (const k of part.match(/\d+[a-z]?/g)) entries.add(rule.book + ' ' + k);
    for (const [, a, b] of part.matchAll(/(\d+)\s*[–-]\s*(\d+)\b/g)) {
      if (+b - +a <= 30) for (let k = +a + 1; k < +b; k++) entries.add(rule.book + ' ' + k);
    }
  }
  // This point cites two different acts. Record the second paragraph under
  // its own law, so a change to KWKG § 8 cannot create a false warning.
  if (rule.id === 'kwk-upgrade' && rule.ref.includes('§ 8 Abs. 3 KraftNAV')) {
    entries.delete(rule.book + ' 8');
    entries.add('KraftNAV 8');
  }
  return entries;
}
export function lawNotice(grid, rule) {
  const refs = mentions(rule);
  if (!refs.size) return null;
  const relevant = (grid.statutes ?? []).flatMap((row) =>
    row.sections
      .filter((s) => refs.has(row.book + ' ' + s.number) && needsReview(s))
      .map((s) => ({ ...s, book: row.book, observed: row.observed })),
  );
  if (!relevant.length) return null;
  const ids = [...new Set(relevant.map((s) => s.act).filter(Boolean))];
  const observed = [...new Set(relevant.map((s) => formatDay(s.observed)))].join(' / ');
  return {
    relevant,
    ids,
    note:
      'XML-Abgleich vom ' +
      observed +
      ' · ' +
      relevant.map((s) => s.book + ' § ' + s.number).join(', ') +
      (ids.length
        ? '. In der konsolidierten Datei fehlen geprüfte Textmerkmale. Die Verkündung für 2027 heranziehen.'
        : '. Den aktuellen Wortlaut gesondert prüfen.'),
  };
}

function link(grid, id, label) {
  const ref = grid.sources[id];
  return ref ? external(ref.url, label) : 'Quelle prüfen';
}
const name = (id) => (id === 'netz27' ? 'Nr. 425' : id === 'ee27' ? 'Nr. 426' : 'Verkündung');
function evidence(grid, s) {
  return s.act ? link(grid, s.act, name(s.act) + ' · ' + s.ref) : 'Basis für Folgeprüfungen';
}
export function lawNoticeHTML(grid, rule) {
  const info = lawNotice(grid, rule);
  if (!info) return '';
  return `<aside class="notice warn statute-note"><strong>Quellenstand beachten</strong> · ${h(info.note)}
 <span>${[...new Set(info.relevant.filter((s) => s.act).map((s) => evidence(grid, s)))].join(' · ')}</span></aside>`;
}
export function lawPanel(grid, day = planningDay()) {
  const { books, flagged, findings, sections } = lawStatus(grid);
  if (!books.length) return '';
  const dates = Array.from(new Set(books.map((b) => b.observed)));
  const rows = books
    .map((b) => {
      const file = grid.sources[b.source];
      const findings = b.findings.length;
      const detail = b.sections
        .map(
          (p) => `<li><strong>§ ${h(p.number)}</strong>
 <span class="${needsReview(p) ? 'clarify' : ''}">${h(description[p.state] ?? 'Erneut prüfen')}</span>
 <span>${evidence(grid, p)}</span></li>`,
        )
        .join('');
      return `<details class="law-entry"><summary><strong>${h(b.book)}</strong>
 <span class="${findings ? 'clarify' : ''}">${findings ? findings + ' von ' + b.sections.length + ' prüfen' : b.sections.length + ' erfasst'}</span>
 <small>${day >= file.reviewOn ? 'Prüfung fällig' : 'Geprüft ' + formatDay(b.observed)}</small></summary>
 <div><p>${link(grid, b.source, 'XML (ZIP)')} · Dateistand ${formatDay(b.built)} · Abruf ${formatDay(b.observed)} · Wiedervorlage ${formatDay(file.reviewOn)}</p><ul>${detail}</ul>
 <button type="button" class="text-button" data-law-book="${h(b.book)}">Prüfpunkte für ${h(b.book)} ansehen →</button></div></details>`;
    })
    .join('');
  const time = dates.length === 1 ? ' · Abruf ' + formatDay(dates[0]) : '';
  return `<article class="paper law-monitor">
  <div class="eyebrow">Bundesrecht · Deutschland${h(time)}</div>
  <h3>Abgleich mit dem Bundesgesetzblatt</h3>
  <p>${sections} Paragrafen aus ${books.length} Gesetzen und Verordnungen. Bei ${findings} Stellen in ${flagged.length} Regelwerken ist der Wortlaut zu prüfen.</p>
  <p class="hint">Das Bundesgesetzblatt kann aktueller sein als die zusammengefasste Gesetzesfassung. Die Stichprobe prüft ausgewählte Textmerkmale. Weitere Abschnitte werden auf spätere Änderungen beobachtet. Ein technischer Treffer bestätigt keine Rechtswirkung.</p>
  <div class="law-watch">${rows}</div>
  <p class="hint">${link(grid, 'gii-access', 'Gesetze im Internet')} · ${link(grid, 'gii-xml', 'Hinweise zum XML-Format')} · ${link(grid, 'gii-feed', 'Aktualitätendienst')}</p>
 </article>`;
}
