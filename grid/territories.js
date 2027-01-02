// Match only public names and recorded textual coverage. Search is never a point-in-polygon test.
const key = (v) =>
  String(v ?? '')
    .toLocaleLowerCase('de-DE')
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

export { key as areaKey };

export function findAreas(items, value = '', changes = [], alternate = null) {
  const q = String(value ?? '').trim();
  if (!q) return { matches: items, exceptions: [], included: new Map() };
  const parts = q
    .split(/[\s-]+/)
    .map(key)
    .filter(Boolean);
  const hits = (tokens) => parts.length > 0 && parts.every((t) => tokens.some((s) => s.includes(t)));
  const matches = [],
    exceptions = [],
    included = new Map();
  for (const item of items) {
    const { op } = item;
    const provider = [op.name, op.legal, op.mastr, ...(op.aliases || [])].map(key);
    const territory = key(op.area);
    if (hits(provider) || changes.some((row) => row.usable && row.change.after === op.mastr)) {
      matches.push(item);
      continue;
    }
    const points = op.localities;
    if (!points) {
      if (hits([...provider, territory])) matches.push(item);
      continue;
    }
    const test = ([slug, name]) =>
      slug !== 'stadt' &&
      parts.some((t) => t.length >= 3 && key(name).includes(t)) &&
      hits([...provider, key(name)]);
    const no = Object.entries(points.excluded)
      .filter(test)
      .map(([, name]) => name);
    const partial = Object.entries(points.partial ?? {}).some(test);
    const yes = Object.entries(points.included)
      .filter(test)
      .map(([, name]) => name);
    if (no.length) {
      const row = { op, places: no, source: points.source };
      // A complete place name or an explicit city+district is needed for a
      // second candidate. Never make a partial text hit a new connection.
      const exact = no.some((name) =>
        [name, ...name.split('/')].some((place) =>
          key(q) === key(place) ||
          (key(q).includes(key(place)) && hits([...provider, key(place)])),
        ));
      const target = exact ? alternate?.(op) : null;
      if (target && items.some((x) => x.op.id === target.id)) row.alternative = target;
      exceptions.push(row);
    }
    if (yes.length) {
      included.set(op.id, { places: yes, source: points.source });
      matches.push(item);
    } else if (partial || (!no.length && hits([...provider, territory]))) matches.push(item);
  }
  for (const row of exceptions) {
    if (!row.alternative) continue;
    const target = items.find((item) => item.op.id === row.alternative.id);
    if (!target || target.op.id === row.op.id) continue;
    if (!matches.includes(target)) matches.push(target);
    if (!included.has(target.op.id))
      included.set(target.op.id, { places: row.places, source: row.source });
  }
  return { matches, exceptions, included };
}
