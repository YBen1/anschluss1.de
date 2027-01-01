import { escapeHTML as h } from './markup.js';
import { number } from './project.js';

export function feedHTML(result, links = '') {
  if (!result) return '';
  const { history, rows } = result;
  const facts = [result.basis, result.requested && 'Gewünscht ' + result.requested]
    .filter(Boolean)
    .join(' · ');
  const line = (t, cls = '') => (t ? '<p class="' + cls + '">' + h(t) + '</p>' : '');
  const details = history ? line(history.proof.join(' · ')) + line(history.test + ' ' + history.note) : '';
  return (
    '<section class="feed-check"><h3>' +
    h(result.header) +
    '</h3>' +
    line(facts, 'feed-basis') +
    (rows.length
      ? '<div class="feed-options">' +
        rows
          .map(
            (row, i) =>
              '<div class="feed-value' +
              (result.active === i ? ' feed-relevant' : '') +
              '">' +
              '<span>' +
              h(row.label) +
              '</span><strong>' +
              h(row.value) +
              '</strong><span>' +
              h(number(row.factor) + ' ' + row.unit) +
              '</span><span class="' +
              (row.relation === 'above' ? 'feed-over' : '') +
              '">' +
              h(row.detail) +
              '</span>' +
              (result.active === i ? '<small>Nach Ihrer Gebietseingabe</small>' : '') +
              '</div>',
          )
          .join('') +
        '</div>'
      : '') +
    line(result.task, 'feed-task') +
    line(result.areaNote) +
    details +
    line(result.note, 'hint') +
    line(result.extra, 'hint') +
    links +
    '</section>'
  );
}
