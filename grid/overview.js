// Vector context for the national map. Never used for a site, cost or capacity calculation.
const HOME_BOUNDS = [
  [47.22, 5.75],
  [55.14, 15.1],
];
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function fitOverview(map) {
  const { x, y } = map.getSize();
  const small = x < 610 || y < 490;
  map.fitBounds(HOME_BOUNDS, {
    paddingTopLeft: small ? [25, 13] : [60, 40],
    paddingBottomRight: small ? [25, 23] : [60, 54],
    animate: false,
  });
}
export function lineVisibility(zoom, selected, filters) {
  return (
    zoom < 9 &&
    !selected &&
    filters.type !== 'station' &&
    filters.operator === 'all' &&
    ['all', 'ehv'].includes(filters.voltage)
  );
}
export function selectLabels(items, zoom, project, size) {
  const labels = [],
    boxes = [];
  for (const [name, lat, lon, minZoom] of items) {
    if (zoom < minZoom || (size.y < 330 && minZoom > 4)) continue;
    const { x, y } = project([lat, lon]),
      width = 12 + name.length * (zoom >= 6 ? 7.1 : 6.5);
    if (x < 5 || x + width > size.x - 6 || y < 12 || y > size.y - 12) continue;
    const left = x - 6,
      right = x + width,
      top = y - 10,
      bottom = y + 10;
    if (boxes.some((b) => !(b.right < left || b.left > right || b.bottom < top || b.top > bottom)))
      continue;
    boxes.push({ left, right, top, bottom });
    labels.push({ name, lat, lon });
  }
  return labels;
}
export function createOverview(map, tiles, getFilters, getState) {
  const L = globalThis.L;
  const mapNode = map.getContainer();
  const base = L.layerGroup(),
    grid = L.layerGroup(),
    labels = L.layerGroup().addTo(map);
  let ready = false,
    active = false,
    context = null,
    network = null;
  const makePane = (id, z) => {
    const el = map.createPane(id);
    el.style.zIndex = String(z);
    el.style.pointerEvents = 'none';
  };
  makePane('countryBase', 210);
  makePane('transmissionLines', 380);
  makePane('cityNames', 460);
  const baseRenderer = L.canvas({ pane: 'countryBase', padding: 0.3 });
  const networkRenderer = L.canvas({ pane: 'transmissionLines', padding: 0.25 });
  const set = (layer, on) => {
    if (on && !map.hasLayer(layer)) layer.addTo(map);
    if (!on && map.hasLayer(layer)) map.removeLayer(layer);
  };
  const status = () => document.getElementById('overview-status');
  function draw() {
    if (!ready) return;
    const zoom = map.getZoom(),
      low = zoom < 9,
      overview = low && !getState();
    const wires = active && lineVisibility(zoom, getState(), getFilters());
    mapNode.classList.toggle('overview', low && !!context);
    mapNode.closest('.map-section')?.classList.toggle('national', overview);
    mapNode.closest('.map-section')?.classList.toggle('with-lines', wires);
    set(base, low && !!context);
    set(tiles, !low || !context);
    set(grid, wires);
    labels.clearLayers();
    if (low && context) {
      const items = selectLabels(context.cities, zoom, (p) => map.latLngToContainerPoint(p), map.getSize());
      for (const { lat, lon, name } of items)
        L.marker([lat, lon], {
          pane: 'cityNames',
          keyboard: false,
          interactive: false,
          icon: L.divIcon({
            className: 'place-label',
            html: '<span>' + escape(name) + '</span>',
            iconSize: [1, 1],
            iconAnchor: [0, 0],
          }),
        }).addTo(labels);
    }
    if (status())
      status().textContent = wires
        ? map.getSize().x < 610
          ? 'Ab 220 kV'
          : 'Höchstspannung · ab 220 kV'
        : overview
          ? map.getSize().x < 610
            ? 'Übersicht'
            : 'Deutschland · Übersicht'
          : 'Netz vor Ort';
    for (const layer of grid.getLayers())
      layer.setStyle({ weight: zoom < 5.7 ? 0.92 : layer.options.color === '#65ae99' ? 1 : 1.45 });
  }
  function renderContext() {
    const countries = [[], []];
    for (const [code, poly] of context.land)
      countries[code === 'DEU' ? 1 : 0].push(poly.map((ring) => ring.map(([lon, lat]) => [lat, lon])));
    for (const [index, paths] of countries.entries())
      L.polygon(paths, {
        renderer: baseRenderer,
        interactive: false,
        weight: index ? 1.4 : 1,
        color: index ? '#9fb5ac' : '#cbd7d1',
        fillColor: index ? '#fdfdfa' : '#edf1ee',
        fillOpacity: 1,
        smoothFactor: 0.65,
      }).addTo(base);
    L.polyline(
      context.rivers.map((line) => line.map(([lon, lat]) => [lat, lon])),
      {
        renderer: baseRenderer,
        interactive: false,
        weight: 1.55,
        color: '#b9dbe3',
        opacity: 0.8,
        smoothFactor: 0.7,
      },
    ).addTo(base);
  }
  function renderNetwork() {
    for (const key of ['220', '380'])
      L.polyline(network[key], {
        renderer: networkRenderer,
        interactive: false,
        smoothFactor: 0.65,
        color: key === '220' ? '#65ae99' : '#00796a',
        weight: key === '220' ? 1 : 1.45,
        opacity: key === '220' ? 0.75 : 0.84,
      }).addTo(grid);
  }
  async function start(snapshot) {
    const read = async (file) => {
      const res = await fetch('data/' + file + '.json', { credentials: 'omit' });
      if (!res.ok) throw Error('Kartenausschnitt fehlt.');
      return res.json();
    };
    const views = await Promise.allSettled([read('context'), read('transmission')]);
    if (views[0].status === 'fulfilled') {
      context = views[0].value;
      try {
        renderContext();
      } catch {
        context = null;
        base.clearLayers();
      }
    }
    if (views[1].status === 'fulfilled' && views[1].value.snapshot === snapshot) {
      network = views[1].value;
      try {
        renderNetwork();
        active = true;
      } catch {
        active = false;
        grid.clearLayers();
      }
    }
    ready = true;
    draw();
    return { local: !!context, network: active };
  }
  map.on('zoomend moveend resize', draw);
  return { start, draw };
}
