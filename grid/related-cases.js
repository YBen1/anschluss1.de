import { escapeHTML as h } from './markup.js';

// Context for reading, never an input to capacity, eligibility or cost calculations.
export function relatedCases(grid, r) {
  const relevant = [];
  const { req, day } = r;
  const draw = req.direction !== 'feed';
  const supply = req.direction !== 'draw';
  if (
    r.operator?.id === 'ber' &&
    !r.outOfArea &&
    !r.levelConflict &&
    draw &&
    ['hv', 'mv'].includes(req.level)
  ) {
    relevant.push('berlin');
  }
  if (req.project === 'storage' && draw && req.level !== 'lv') {
    relevant.push('speicherkosten');
    if (req.level === 'hv' || req.level === 'ehv') relevant.push('speicher');
  }
  if (supply && req.project === 'wind') relevant.push('wind');
  if (req.level === 'ehv') relevant.push('trasse');
  return relevant
    .map((id) => (grid.casebook ?? []).find((c) => c.id === id))
    .filter(
      (c) =>
        c &&
        c.from <= day &&
        c.checked <= day &&
        c.reviewOn > day &&
        c.sources.every((k) => grid.sources[k]?.checked <= day && grid.sources[k]?.reviewOn > day),
    );
}
export function caseLinks(grid, r) {
  const notes = relatedCases(grid, r);
  if (!notes.length) return '';
  const items = notes.map((c) => {
    const source = c.proof === 'reported' ? 'Bericht des Netzbetreibers' : 'Gerichtsentscheidung';
    return (
      '<li><a href="/recht#' +
      c.id +
      '" target="_blank" rel="noopener noreferrer">' +
      h(c.title) +
      ' ↗</a><small>' +
      h(source + ' · ' + c.authority + ' · ' + c.docket) +
      '</small></li>'
    );
  });
  return '<h3>Rechtsprechung zum Thema</h3><ul class="related-cases">' + items.join('') + '</ul>';
}
