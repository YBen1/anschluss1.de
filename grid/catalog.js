import { verifiedLink } from './markup.js';
import { MIN_DATE } from './power.js';

const REQUIRED =
  'operators procedures capacity rules projects topics tariffs sources policies surveys statistics actors feeds indicators prechecks developments plans statutes publications markets durations access electrolysis expansions transfers casebook templates scorecards'.split(
    ' ',
  );
const corrupt = () => new Error('Der Datenstand ist unvollständig oder veraltet. Bitte neu laden.');
function freezeTree(v) {
  if (v && typeof v === 'object') {
    Object.freeze(v);
    for (const item of Object.values(v)) freezeTree(item);
  }
  return v;
}
async function sha(text) {
  if (!globalThis.crypto?.subtle)
    throw Error('Für die Prüfung der Netzdaten ist eine sichere Verbindung erforderlich.');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
export async function decodeCatalog(content) {
  if (
    typeof content !== 'string' ||
    content.length > 8e6 ||
    !content.startsWith('{"meta":') ||
    !content.endsWith('}\n')
  )
    throw corrupt();
  const marker = ',"data":',
    index = content.indexOf(marker);
  if (index < 0) throw corrupt();
  let meta, data;
  try {
    ({ meta, data } = JSON.parse(content));
  } catch {
    throw corrupt();
  }
  if (
    meta?.schema !== 1 ||
    meta.planningFrom !== MIN_DATE ||
    !Number.isSafeInteger(meta.version) ||
    meta.version < 1 ||
    meta.version !== meta.history?.[0]?.version ||
    !meta.counts ||
    !data
  )
    throw corrupt();
  const bytes = content.slice(index + marker.length, -2);
  if (meta.digest !== (await sha(bytes))) throw corrupt();
  if (meta.scope !== undefined && meta.scope !== 'planning') throw corrupt();
  if ([...Object.keys(data), ...Object.keys(meta.counts)].some((key) => !REQUIRED.includes(key)))
    throw corrupt();
  const result = { meta };
  for (const k of REQUIRED) {
    if (meta.scope === 'planning' && ['templates', 'scorecards'].includes(k)) {
      if (Object.hasOwn(data, k) || Object.hasOwn(meta.counts, k)) throw corrupt();
      result[k] = [];
      continue;
    }
    if (!Object.hasOwn(data, k) || !data[k] || typeof data[k] !== 'object' || Array.isArray(data[k]))
      throw corrupt();
    const values = Object.values(data[k]);
    if (!values.length || values.length !== meta.counts[k]) throw corrupt();
    if (['sources', 'policies'].includes(k)) result[k] = data[k];
    else {
      if (values.some((x) => x == null || !Object.hasOwn(data[k], x.id) || data[k][x.id] !== x))
        throw corrupt();
      result[k] = values;
    }
  }
  for (const source of Object.values(result.sources)) {
    if (!verifiedLink(source.url)) throw corrupt();
  }
  return freezeTree(result);
}
let pending;
export function getCatalog() {
  if (!pending)
    pending = (async () => {
      const signal = AbortSignal.timeout(15000);
      const res = await fetch(new URL('../data/atlas.json', import.meta.url), {
        credentials: 'same-origin',
        cache: 'no-cache',
        signal,
      });
      if (!res.ok) throw corrupt();
      return decodeCatalog(await res.text());
    })().catch((err) => {
      pending = null;
      throw err;
    });
  return pending;
}
export function catalogUpdates(grid, from) {
  if (!Number.isSafeInteger(from) || from < 1 || from >= grid.meta.version) return null;
  const releases = grid.meta.history.filter((x) => x.version > from);
  const sums = {};
  for (const r of releases) for (const [k, n] of Object.entries(r.datasets)) sums[k] = (sums[k] || 0) + n;
  return { releases, sums, complete: releases.length === grid.meta.version - from };
}
