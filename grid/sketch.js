// Equirectangular approximation for a local sketch. Use the same scale on
// both axes. It is not suitable for surveying or ordering a cable route.
export function sketchFrame(site, stations) {
  const points = [site, ...stations, ...(site.polygon ?? [])];
  const extent = (f) =>
    points.reduce(([lo, hi], p) => [Math.min(lo, f(p)), Math.max(hi, f(p))], [Infinity, -Infinity]);
  const [south, north] = extent((p) => p.lat),
    [west, east] = extent((p) => p.lon);
  const mid = (south + north) / 2,
    lon = (west + east) / 2;
  const cos = Math.cos((mid * Math.PI) / 180);
  const pxPerDegree = Math.min(
    620 / Math.max(0.015, (east - west) * cos),
    202 / Math.max(0.015, north - south),
  );
  const xy = (p) => [385 + (p.lon - lon) * cos * pxPerDegree, 165 - (p.lat - mid) * pxPerDegree];
  const maxMetres = (124 * 111195) / pxPerDegree;
  const order = 10 ** Math.floor(Math.log10(maxMetres));
  const metres = [5, 2, 1].map((n) => n * order).find((x) => x <= maxMetres);
  const width = (pxPerDegree * metres) / 111195;
  const visible = (path) => {
    let prev = null;
    for (const [lat, lon] of path) {
      const [x, y] = xy({ lat, lon });
      if (x >= 0 && x <= 800 && y >= 0 && y <= 330) return true;
      if (
        prev &&
        Math.min(prev[0], x) < 800 &&
        Math.max(prev[0], x) > 0 &&
        Math.min(prev[1], y) < 330 &&
        Math.max(prev[1], y) > 0
      )
        return true;
      prev = [x, y];
    }
    return false;
  };
  return { xy, metres, width, visible };
}
