// OSM labels refer to drawn objects, not to responsibility for a connection.
function norm(s) {
  return s
    .toLocaleLowerCase('de-DE')
    .replaceAll('ß', 'ss')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');
}
const LIMIT = 40;
export function mapOperators(names, query, selected, limit = LIMIT) {
  const word = norm(query);
  const available = names.filter((name) => !word || norm(name).includes(word));
  if (word)
    available.sort((a, b) => {
      const rank = (s) => {
        const label = norm(s);
        return label === word ? 0 : label.startsWith(word) ? 1 : 2;
      };
      return rank(a) - rank(b);
    });
  const showing = available.slice(0, limit);
  const retain = selected !== 'all' && !showing.includes(selected) && names.includes(selected);
  return {
    rows: retain ? [selected, ...showing] : showing,
    items: available.length,
    shown: showing.length,
    retain,
  };
}
export function attachMapNames(select, search, status, more) {
  const parent = select.closest('details');
  let values = [],
    limit = LIMIT;
  const draw = (value = select.value || 'all') => {
    const selected = value !== 'all' && values.includes(value) ? value : 'all';
    // Keep the active filter when the user narrows the suggestions.
    const { rows, items, shown, retain } = mapOperators(
      values,
      search.value,
      selected,
      parent.open ? limit : 0,
    );
    select.replaceChildren(
      new Option('Alle Betreiber', 'all'),
      ...rows.map((name) => new Option(name, name)),
    );
    select.value = selected;
    status.textContent =
      items === 0
        ? 'Kein passender Kartenname. Suchbegriff kürzen.'
        : shown < items
          ? shown + ' von ' + items + ' Namen. Suchbegriff eingrenzen.'
          : items + (items === 1 ? ' Kartenname' : ' Kartennamen');
    if (retain) status.textContent += ' Der aktive Filter bleibt ausgewählt.';
    more.hidden = !parent.open || shown >= items;
  };
  const clear = (value = 'all') => {
    search.value = '';
    limit = LIMIT;
    draw(value);
  };
  search.addEventListener('input', () => {
    limit = LIMIT;
    draw();
  });
  more.addEventListener('click', () => {
    limit += LIMIT;
    draw();
    select.focus();
  });
  parent.addEventListener('toggle', () => clear(select.value));
  return {
    set(names) {
      values = names;
      clear(select.value);
    },
    restore: clear,
  };
}
