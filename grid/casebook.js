// All articles and sources are in the HTML. Search stays on this page.
const query = document.getElementById('q');
const rows = [...document.querySelectorAll('article[data-topic]')];
const groups = [...document.querySelectorAll('[data-group]')];
const output = document.getElementById('matches');
const empty = document.getElementById('empty');
let selected = 'all';
const normalize = (text) =>
  text
    .toLocaleLowerCase('de')
    .replace(/ß/g, 'ss')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replace(/repa(r?)tierung(?:sverfahren)?/gu, 'repartierung')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
const index = rows.map((row) => {
  const label = row.querySelector('.docket').textContent;
  const court = label.startsWith('Bundesgerichtshof')
    ? 'BGH '
    : label.startsWith('Bundesverwaltungsgericht')
      ? 'BVerwG '
      : '';
  const heading = row.querySelector('h2').textContent;
  const text = [
    ...row.querySelectorAll(
      '.meta strong, .meta time, .source-type, .case p:not(.review-due,.review), .practical a',
    ),
  ].map((node) => node.textContent);
  const normalized = normalize([label, heading, ...text, court].join(' '));
  return { row, normalized, packed: normalized.replaceAll(' ', '') };
});
function filter() {
  const words = normalize(query.value).split(' ').filter(Boolean);
  let count = 0;
  for (const { row, normalized, packed } of index) {
    const found =
      (selected === 'all' || selected === row.dataset.topic) &&
      words.every((part) => normalized.includes(part) || packed.includes(part));
    row.hidden = !found;
    if (found) count++;
  }
  output.textContent = count === 1 ? '1 Beitrag' : count + ' Beiträge';
  empty.hidden = !!count;
  for (const btn of groups) btn.setAttribute('aria-pressed', String(btn.dataset.group === selected));
}
function reset() {
  query.value = '';
  selected = 'all';
  filter();
}
function follow() {
  const row = rows.find((r) => '#' + r.id === location.hash);
  if (!row) return;
  if (row.hidden) reset();
  const section = row.querySelector('details');
  section.open = true;
  row.scrollIntoView({ block: 'start' });
}
function updateFreshness() {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  for (const row of rows) row.querySelector('.review-due').hidden = today < row.dataset.review;
}
for (const btn of groups)
  btn.addEventListener('click', () => {
    selected = btn.dataset.group;
    filter();
  });
query.addEventListener('input', filter);
query.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    query.value = '';
    filter();
  }
});
document.getElementById('clear').addEventListener('click', () => {
  reset();
  query.focus();
});
for (const row of rows)
  row.querySelector('h2 a').addEventListener('click', () => {
    row.querySelector('details').open = true;
  });
window.addEventListener('hashchange', follow);
document.addEventListener('visibilitychange', updateFreshness);
window.addEventListener('pageshow', () => {
  updateFreshness();
  filter();
});
updateFreshness();
document.querySelector('.filter').hidden = false;
document.querySelector('.find').hidden = false;
filter();
follow();
