// Small spatial extracts for the same OSM snapshot. The state-based view stays available.
const problem = () => Error('Die Kartendaten passen nicht zum aktuellen Stand. Bitte erneut laden.');
export const digest = async (data) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');

export async function cellIndex(raw, manifest) {
  if (raw.byteLength > 1500000 || !manifest.cellIndex || manifest.cellIndex !== (await digest(raw)))
    throw problem();
  const x = JSON.parse(new TextDecoder().decode(raw));
  if (
    x.schema !== 1 ||
    x.snapshot !== manifest.snapshot ||
    x.input?.stations !== manifest.sha256.stations ||
    x.input?.lines !== manifest.sha256.lines ||
    x.license !== manifest.license ||
    !Array.isArray(x.cells) ||
    x.cells.length === 0 ||
    !(x.dx > 0 && x.dy > 0)
  )
    throw problem();
  const totals = { stations: 0, lines: 0 };
  const seen = new Set();
  const cells = x.cells.map((c) => {
    if (!/^\d{1,3}-\d{1,3}$/.test(c.id) || seen.has(c.id)) throw problem();
    seen.add(c.id);
    const [y, x0] = c.id.split('-').map(Number);
    const box = [y * x.dy, x0 * x.dx, (y + 1) * x.dy, (x0 + 1) * x.dx];
    if (!Array.isArray(c.bounds) || c.bounds.length !== 4 || !box.every((v, i) => c.bounds[i] === v))
      throw problem();
    for (const [kind, file] of Object.entries(c.files)) {
      if (
        !Object.hasOwn(totals, kind) ||
        file.url !== 'data/cells/' + c.id + '-' + kind + '.bin' ||
        !Number.isSafeInteger(file.count) ||
        file.count < 1 ||
        !Number.isSafeInteger(file.bytes) ||
        file.bytes < 1 ||
        file.bytes > 3e6 ||
        !Number.isSafeInteger(file.expanded) ||
        file.expanded < 1 ||
        file.expanded > 12e6 ||
        !/^[0-9a-f]{64}$/.test(file.sha256)
      )
        throw problem();
      totals[kind] += file.count;
    }
    return { properties: { ...c, cell: true, name: 'den Kartenausschnitt' } };
  });
  if (totals.stations !== manifest.stationCount || totals.lines < manifest.lineCount) throw problem();
  return cells;
}

export async function loadCells(manifest, fetcher = fetch) {
  if (!manifest?.cellIndex || !globalThis.crypto?.subtle || !globalThis.DecompressionStream) return null;
  const response = await fetcher('data/cells.json?v=' + manifest.cellIndex.slice(0, 16));
  if (!response.ok) throw problem();
  return cellIndex(await response.arrayBuffer(), manifest);
}

export async function expand(response, file) {
  const packed = await response.arrayBuffer();
  if (packed.byteLength !== file.bytes) throw problem();
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const raw = new Uint8Array(file.expanded);
  let offset = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.byteLength > raw.length) {
      await reader.cancel();
      throw problem();
    }
    raw.set(value, offset);
    offset += value.byteLength;
  }
  if (offset !== file.expanded || (await digest(raw)) !== file.sha256) throw problem();
  return raw;
}

export async function readCell(response, file) {
  const raw = await expand(response, file);
  return JSON.parse(new TextDecoder().decode(raw));
}
