import { digest, expand } from './cells.js';

const problem = () => Error('Die Landesgrenze konnte nicht geprüft werden. Bitte aktualisieren.');
const scale = 10_000_000;
const stride = 64;
const validHash = (value) => /^[a-f0-9]{64}$/.test(value);
const hex = (raw) => Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('');

// Blocks of consecutive edges let us skip whole stretches of the border by latitude.
// Crossing and endpoint policy match engine.pointInRing, including horizontal edges.
function indexedRing(points) {
  const edges = points.length / 2 - 1;
  const spans = new Float64Array(2 * Math.ceil(edges / stride));
  for (let first = 0, b = 0; first < edges; first += stride, b += 2) {
    let low = Infinity,
      high = -Infinity;
    for (let i = first * 2 + 1; i <= 2 * Math.min(first + stride, edges) + 1; i += 2) {
      low = Math.min(low, points[i]);
      high = Math.max(high, points[i]);
    }
    spans[b] = low;
    spans[b + 1] = high;
  }
  function contains({ lon: x, lat: y }) {
    let inside = false;
    for (let b = 0; b < spans.length; b += 2) {
      if (y < spans[b] || y >= spans[b + 1]) continue;
      const end = Math.min(b * stride + stride * 2, edges * 2);
      for (let i = b * stride + 2; i <= end; i += 2) {
        const xi = points[i],
          yi = points[i + 1],
          xj = points[i - 2],
          yj = points[i - 1];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  }
  return { points, contains };
}

export function decodeBoundary(raw, manifest) {
  const file = manifest?.boundaryIndex;
  if (
    file?.schema !== 1 ||
    raw.byteLength !== file.expanded ||
    raw.byteLength < 40 ||
    new TextDecoder().decode(raw.subarray(0, 4)) !== 'A1DE' ||
    hex(raw.subarray(4, 36)) !== manifest?.sha256?.boundary
  )
    throw problem();
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let offset = 36,
    nodes = 0;
  function count(limit) {
    if (offset + 4 > view.byteLength) throw problem();
    const n = view.getUint32(offset, true);
    offset += 4;
    if (n === 0 || n > limit) throw problem();
    return n;
  }
  function readRing() {
    const n = count(500000);
    if (n < 4 || offset + 8 * n > view.byteLength) throw problem();
    const points = new Float64Array(n * 2);
    nodes += n;
    let x = 0,
      y = 0;
    for (let i = 0; i < points.length; i += 2, offset += 8) {
      x += view.getInt32(offset, true);
      y += view.getInt32(offset + 4, true);
      if (x < 0 || x > 20 * scale || y < 40 * scale || y > 60 * scale) throw problem();
      points[i] = x / scale;
      points[i + 1] = y / scale;
    }
    if (points[0] !== points[points.length - 2] || points[1] !== points[points.length - 1]) throw problem();
    return indexedRing(points);
  }
  const polygons = Array.from({ length: count(2048) }, () => Array.from({ length: count(2048) }, readRing));
  if (nodes !== file.nodes || offset !== view.byteLength) throw problem();
  return {
    polygons,
    hasPoint(point) {
      return polygons.some(
        (rings) => rings[0].contains(point) && !rings.some((r, i) => i > 0 && r.contains(point)),
      );
    },
  };
}

export async function loadBoundary(manifest, fetcher = fetch) {
  const file = manifest.boundaryIndex;
  const hash = manifest.sha256?.boundary;
  const canCheck = globalThis.crypto?.subtle && validHash(hash);
  if (
    canCheck &&
    globalThis.DecompressionStream &&
    file?.schema === 1 &&
    validHash(file.sha256) &&
    Number.isSafeInteger(file.bytes) &&
    file.bytes > 0 &&
    file.bytes <= 5000000 &&
    Number.isSafeInteger(file.expanded) &&
    file.expanded >= 40 &&
    file.expanded <= 8000000
  ) {
    try {
      const response = await fetcher('data/boundary.bin?v=' + file.sha256.slice(0, 16));
      if (response.ok) return decodeBoundary(await expand(response, file), manifest);
    } catch {
      /* Older deployments and browsers can still use the original snapshot. */
    }
  }
  const source = await fetcher('data/boundary.json');
  if (!source.ok) throw problem();
  const raw = await source.arrayBuffer();
  if (canCheck && (await digest(raw)) !== hash) throw problem();
  const data = JSON.parse(new TextDecoder().decode(raw));
  if (data?.type !== 'MultiPolygon' || !data.coordinates?.length) throw problem();
  return data;
}
