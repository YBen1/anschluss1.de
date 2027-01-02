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

export function findAreas(items, value = '', changes = []) {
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
    if (no.length) exceptions.push({ op, places: no, source: points.source });
    if (yes.length) {
      included.set(op.id, { places: yes, source: points.source });
      matches.push(item);
    } else if (partial || (!no.length && hits([...provider, territory]))) matches.push(item);
  }
  return { matches, exceptions, included };
}
