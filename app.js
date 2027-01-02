import { isTabProject, projectStorage } from './grid/project-store.js';
import { loadBoundary } from './boundary.js';
import { buildBody, selfContainedReport, reportTemplate, reportDate } from './grid/report.js';
import { sketchFrame } from './grid/sketch.js';
import { external } from './grid/markup.js';
import {
  physicalSite,
  restoreSites,
  saveForComparison,
  comparisonEntry,
  reportSites,
} from './grid/sites.js';
import { comparisonCard, comparisonToolbar, compareNotice } from './grid/compare.js';
import { projectControls } from './grid/fields.js';
import { projectLabel, PROJECT_TYPES } from './grid/project.js';
import { LEVELS } from './grid/power.js';
import { getCatalog } from './grid/catalog.js';
import { setupNetData } from './grid/workspace.js';
import { attachMapNames } from './grid/map-operator.js';
import { createOverview, fitOverview } from './grid/overview.js';
import { evidenceHtml, evidenceBadge } from './station-evidence.js';
import { setupApplication } from './application.js';
import { setupPlannerUI } from './planner-ui.js';
import { setupParcelSelection, parcelDescription, parcelSummaryHTML } from './parcel-selection.js';
import { setupParcels } from './parcels.js';
import { keepLocationAddress } from './grid/location-address.js';
import { setupAddressSearch } from './address-search.js';
import { RegionalData } from './regions.js';
import { loadCells } from './cells.js';
import {
  POSITIONS,
  defaultModel,
  voltages,
  bands,
  voltageBand,
  distance,
  targetLevel,
  candidates,
  stationExclusion,
  estimate,
  validateModel,
  inGermany,
  validPolygon,
  representativePoint,
} from './engine.js';
const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    ),
  num = (v, d = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }).format(v),
  euro = (v) =>
    v === null
      ? 'Offen'
      : new Intl.NumberFormat('de-DE', {
          style: 'currency',
          currency: 'EUR',
          maximumFractionDigits: 0,
        }).format(v),
  fmtDate = (d) => (d ? new Date(d).toLocaleDateString('de-DE') : 'Unbekannt');
const fields = projectControls($('project-fields'));
const labels = {
  ...LEVELS,
  ...PROJECT_TYPES,
  auto: 'Spannungsebene offen',
  mv: 'Mittelspannung',
  hv: 'Hochspannung',
  ehv: 'Höchstspannung',
  draw: 'Bezug',
  feed: 'Einspeisung',
  both: 'Bezug & Einspeisung',

  single: 'Einfach',
  n1: 'N−1 gewünscht',
};
const color = { ehv: '#087667', hv: '#2761ad', mv: '#af6423', lv: '#983e63', unknown: '#687379' };
let regions = null,
  stateIndex = null,
  stateLayer = null,
  overviewControl = null,
  selectedState = null,
  mapRevision = 0,
  analysisRevision = 0,
  comparisonRevision = 0;
const rendered = new Map();
let boundary = null,
  manifest = null,
  config = null,
  model = defaultModel(),
  site = null,
  options = [],
  saved = [],
  drawing = false,
  drawPoints = [],
  lastRequest = null,
  activeDetail = null,
  loaded = false,
  renderTimer;
const map = L.map('map', {
  preferCanvas: true,
  minZoom: 4,
  maxZoom: 19,
  zoomControl: false,
  zoomSnap: 0.25,
  zoomDelta: 1,
  maxBounds: [
    [39, -9],
    [64, 29],
  ],
  maxBoundsViscosity: 0.86,
});
fitOverview(map);
L.control
  .zoom({ position: 'bottomright', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' })
  .addTo(map);
map.attributionControl.addAttribution(
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a>',
);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
const parcelControl = setupParcels({
  map,
  checkbox: $('parcels'),
  status: $('parcel-status'),
  zoomButton: $('parcel-zoom'),
  retryButton: $('parcel-retry'),
  getSite: () => site,
});
const parcelSelection = setupParcelSelection({
  map,
  button: $('parcel-mode'),
  panel: $('parcel-selection'),
  checkbox: $('parcels'),
  getProviders: (point) =>
    parcelControl.getProviders().filter((p) => {
      const g = stateIndex?.features.find((f) => f.properties.id === p.id)?.geometry;
      return !g || inGermany(point, g.type === 'Polygon' ? { coordinates: [g.coordinates] } : g);
    }),
  getSite: () => site,
  onMode: (enabled) => {
    document.body.classList.toggle('parcel-selecting', enabled);
    $('parcel-selection-back').hidden = !enabled;
    if (enabled) document.querySelector('.map-filters').open = false;
    drawMode(false);
    $('point-mode').classList.toggle('selected', !enabled);
  },
  onSelect: (point, parcel) =>
    selectSite(point, {
      name: parcel ? parcelDescription(parcel) : 'Manueller Kartenpunkt',
      parcel,
      zoom: false,
    }),
});
const infraLayer = L.layerGroup().addTo(map),
  siteLayer = L.layerGroup().addTo(map),
  candidateLayer = L.layerGroup().addTo(map),
  drawLayer = L.layerGroup().addTo(map);
const toast = (message) => {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('toast').hidden = true), 6000);
};
const name = (o) => o.tags.name || o.tags.ref || `Station ${o.id}`;
const voltageText = (o) =>
  voltages(o).length
    ? voltages(o)
        .map((v) => num(v / 1000, 2) + ' kV')
        .join(' / ') + (!o.tags.voltage ? ' (Betreiberquelle)' : '')
    : 'Spannung unbekannt';
const osmUrl = (o) => `https://www.openstreetmap.org/${o.id}`;
const filters = () => ({
  voltage: $('voltage-filter').value,
  type: $('type-filter').value,
  operator: $('operator-filter').value,
});
function getRequest() {
  return fields.read();
}
function projectProblem(error) {
  const alert = $('project-errors');
  const previous = $('project-fields').querySelector('[aria-errormessage="project-errors"]');
  if (previous) {
    previous.removeAttribute('aria-errormessage');
    previous.removeAttribute('aria-invalid');
  }
  if (!error) {
    alert.hidden = true;
    alert.textContent = '';
    return;
  }
  const field =
    fields.inputs.find((x) => x.id === error.field && !x.closest('[data-row][hidden]')) ??
    fields.inputs.find((x) => !x.validity.valid && !x.closest('[data-row][hidden]'));
  if (field) {
    const section = field.closest('details');
    if (section) section.open = true;
    field.closest('[data-row]').append(alert);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-errormessage', 'project-errors');
  } else $('search-voltage').after(alert);
  if (alert.textContent !== error.message) alert.textContent = error.message;
  alert.hidden = false;
}
$('project-fields').addEventListener('input', () => {
  if (!$('project-errors').hidden) projectProblem(null);
});
function matches(o) {
  const f = filters();
  return (
    (f.voltage === 'all' || bands(o).includes(f.voltage)) &&
    (f.type === 'all' || f.type === o.kind) &&
    (f.operator === 'all' || (o.tags.operator || 'Unbekannt') === f.operator)
  );
}
function info(o) {
  const tags = o.tags;
  const reason = o.kind === 'station' ? stationExclusion(o) : null;
  return `<strong>${esc(name(o))}</strong><p>${esc(o.kind === 'line' ? 'Leitung · kein pauschaler Anschlusspunkt' : 'Umspannwerk / Station')}<br>${esc(voltageText(o))}<br>Betreiber: ${esc(tags.operator || 'Unbekannt')}<br>Typ: ${esc(tags.substation || tags.power || 'Unbekannt')}<br>Frequenz: ${esc(tags.frequency ? tags.frequency + ' Hz' : 'Unbekannt')}<br>Leistung: ${esc(tags.rating || 'Unbekannt')}<br>Stromkreise: ${esc(tags.circuits || 'Unbekannt')}<br><strong>Anschlusskapazität: nicht bestätigt</strong></p>${reason ? '<p class="notice">Außerhalb der allgemeinen Vorauswahl · ' + esc(reason) + '</p>' : ''}<p>OSM-Angaben, nicht vom Betreiber bestätigt.<br>Objektänderung: ${fmtDate(o.updated)}<br>Abruf: ${fmtDate(manifest?.retrievedAt)}<br><a href="${osmUrl(o)}" target="_blank" rel="noopener">Quelle: OpenStreetMap ↗</a></p>${evidenceHtml(o)}`;
}
function chooseState(id) {
  selectedState = id || null;
  $('state-filter').value = id || '';
  const feature = stateIndex.features.find((f) => f.properties.id === id);
  if (feature) {
    const bounds = L.geoJSON(feature).getBounds();
    map.fitBounds(bounds, { padding: [25, 25] });
  } else fitOverview(map);
  renderMap();
}
async function renderMap() {
  const revision = ++mapRevision;
  if (!loaded) return;
  const view = map.getBounds().pad(0.12),
    zoom = map.getZoom();
  const overview = zoom < 9 && !selectedState;
  overviewControl?.draw();
  stateLayer.setStyle({
    fillOpacity: 0,
    weight: overview ? 1 : 0.9,
    opacity: overview ? 0.84 : 0.68,
    dashArray: overview ? '3 3' : null,
  });
  $('retry-data').hidden = true;
  if (overview) {
    infraLayer.clearLayers();
    rendered.clear();
    $('data-status').textContent = '16 Bundesländer · Für Details hineinzoomen';
    return;
  }
  const f = filters(),
    bounds = [view.getSouth(), view.getWest(), view.getNorth(), view.getEast()];
  const features =
    zoom < 9 && selectedState
      ? stateIndex.features.filter((x) => x.properties.id === selectedState)
      : regions.regions(bounds);
  $('data-status').textContent = 'Netzdaten für den Kartenausschnitt werden geladen …';
  try {
    const data = await regions.collect(
      features,
      f.type === 'station' ? ['stations'] : f.type === 'line' ? ['lines'] : ['stations', 'lines'],
    );
    if (revision !== mapRevision) return;
    const wanted = new Set();
    let processed = 0;
    for (const o of [...data.lines, ...data.stations]) {
      if (++processed % 250 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (revision !== mapRevision) return;
      }
      if (!matches(o)) continue;
      const isLine = o.kind === 'line',
        b = o.bounds;
      if (
        isLine
          ? b && (b[2] < bounds[0] || b[0] > bounds[2] || b[3] < bounds[1] || b[1] > bounds[3])
          : !view.contains([o.lat, o.lon])
      )
        continue;
      const band = voltageBand(Math.max(0, ...voltages(o)));
      if (f.voltage === 'all' && band === 'unknown' && zoom < 14) continue;
      if (zoom < (isLine ? 9 : 10) && ['mv', 'lv', 'unknown'].includes(band) && f.voltage === 'all')
        continue;
      wanted.add(o.id);
      const radius = zoom < 9 ? 2.5 : band === 'unknown' ? 2.5 : zoom < 13 ? 3.5 : 4.5;
      if (rendered.has(o.id)) {
        if (!isLine) rendered.get(o.id).setRadius(radius);
        continue;
      }
      const layer = isLine
        ? L.polyline(o.path, {
            color: color[band],
            weight: band === 'ehv' ? 1.5 : 1,
            opacity: 0.65,
            smoothFactor: 1.3,
          })
        : L.circleMarker([o.lat, o.lon], {
            radius,
            weight: 1.1,
            color: '#fff',
            fillColor: color[band],
            fillOpacity: 0.95,
          });
      layer.bindPopup(() => info(o)).addTo(infraLayer);
      rendered.set(o.id, layer);
    }
    for (const [id, layer] of rendered)
      if (!wanted.has(id)) {
        infraLayer.removeLayer(layer);
        rendered.delete(id);
      }
    $('data-status').textContent =
      `${num(wanted.size, 0)} Objekte im Ausschnitt · ${features.length} Bundesländer · OSM ${fmtDate(manifest.snapshot)}${zoom < 14 && f.voltage === 'all' ? ' · Ohne Spannungsangabe ab Zoom 14 oder per Filter' : ''}`;
  } catch (error) {
    if (revision !== mapRevision) return;
    infraLayer.clearLayers();
    rendered.clear();
    $('retry-data').hidden = false;
    $('data-status').textContent = error.message + ' Erneut laden oder Karte bewegen.';
  }
}
map.on('movestart', () => {
  ++mapRevision;
  clearTimeout(renderTimer);
});
map.on('moveend', () => {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderMap, 120);
});
$('state-filter').onchange = () => {
  if (loaded) chooseState($('state-filter').value);
};
$('retry-data').onclick = () => {
  renderMap();
  if (site) runAnalysis(false);
};
function updateSiteMarker() {
  siteLayer.clearLayers();
  if (!site) return;
  if (site.parcel?.geometry)
    L.geoJSON(
      { type: 'Feature', properties: {}, geometry: site.parcel.geometry },
      {
        interactive: false,
        style: { color: '#224d40', weight: 3, fillColor: '#d7f58a', fillOpacity: 0.28 },
      },
    ).addTo(siteLayer);
  if (site.polygon)
    L.polygon(
      site.polygon.map((p) => [p.lat, p.lon]),
      { color: '#224d40', weight: 2, fillColor: '#d7f58a', fillOpacity: 0.28 },
    ).addTo(siteLayer);
  L.marker([site.lat, site.lon], {
    bubblingMouseEvents: true,
    icon: L.divIcon({
      className: '',
      html: '<div class="marker-site"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    }),
  })
    .addTo(siteLayer)
    .bindPopup(
      `<strong>${esc(site.name || 'Projektstandort')}</strong><p>${num(site.lat, 6)}, ${num(site.lon, 6)}<br>${site.parcel ? parcelSummaryHTML(site.parcel) : site.polygon ? 'Manuell gezeichnete Fläche, kein amtliches Flurstück.' : 'Manuell gewählter Standort, keine Grundstücksprüfung.'}</p>`,
    );
}
function selectSite(
  point,
  { name: siteName = '', polygon = null, parcel = null, zoom = true, restoreInput = null, selectionAddress = null } = {},
) {
  if (!boundary) throw Error('Die Netzdaten werden noch geladen. Bitte kurz warten.');
  if (!inGermany(point, boundary))
    throw Error(
      'Bitte einen Standort innerhalb Deutschlands wählen. Grenzprüfung anhand von OSM, keine amtliche Grundstücksprüfung.',
    );
  if (
    !restoringProject &&
    site &&
    (site.lat !== point.lat || site.lon !== point.lon || site.polygon !== polygon || site.parcel !== parcel)
  ) {
    fields.move();
  }
  if (restoreInput) fields.restore(restoreInput);
  site = { lat: point.lat, lon: point.lon, name: siteName, polygon, parcel };
  keepLocationAddress(site, selectionAddress);
  parcelSelection.cancelPending();
  $('site-name').value = siteName;
  $('location-summary').textContent =
    `${siteName ? siteName + ' · ' : ''}${num(point.lat, 5)}° N, ${num(point.lon, 5)}° E${parcel ? ' · amtliches Flurstück' + (parcel.area ? ' · ' + num(Number(parcel.area), 0) + ' m²' : '') : polygon ? ' · gezeichnete Fläche' : ''}`;
  updateSiteMarker();
  document.dispatchEvent(new Event('planner:site'));
  persistWorkspace();
  if (zoom) map.setView([point.lat, point.lon], parcelSelection.enabled ? 17 : 12, { animate: false });
  return runAnalysis(false);
}
map.on('click', (e) => {
  try {
    if (parcelSelection.enabled) {
      parcelSelection.lookup({ lat: e.latlng.lat, lon: e.latlng.lng });
      return;
    }
    if (drawing) {
      const p = { lat: e.latlng.lat, lon: e.latlng.lng };
      if (!boundary || !inGermany(p, boundary))
        throw Error('Flächenpunkte müssen innerhalb Deutschlands liegen.');
      drawPoints.push(p);
      drawLayer.clearLayers();
      L.polyline(
        drawPoints.map((p) => [p.lat, p.lon]),
        { color: '#224d40', dashArray: '5,5' },
      ).addTo(drawLayer);
      drawPoints.forEach((p) =>
        L.circleMarker([p.lat, p.lon], { radius: 4, color: '#224d40' }).addTo(drawLayer),
      );
    } else selectSite({ lat: e.latlng.lat, lon: e.latlng.lng }, { zoom: false });
  } catch (err) {
    toast(err.message);
  }
});
function drawMode(enabled) {
  drawing = enabled;
  drawPoints = [];
  drawLayer.clearLayers();
  $('draw-actions').hidden = !enabled;
  $('point-mode').classList.toggle('selected', !enabled);
  $('draw-mode').classList.toggle('selected', enabled);
  map.getContainer().style.cursor = enabled ? 'crosshair' : '';
}
$('point-mode').onclick = () => {
  parcelSelection.setEnabled(false);
  drawMode(false);
};
$('draw-mode').onclick = () => {
  parcelSelection.setEnabled(false);
  drawMode(true);
};
$('cancel-draw').onclick = () => drawMode(false);
$('finish-draw').onclick = () => {
  if (!validPolygon(drawPoints))
    return toast('Mindestens drei verschiedene Eckpunkte ohne sich kreuzende Kanten erforderlich.');
  const points = [...drawPoints];
  try {
    selectSite(representativePoint(points), { polygon: points, zoom: false });
    drawMode(false);
  } catch (err) {
    toast(err.message);
  }
};
$('fit-germany').onclick = () => {
  if (loaded) chooseState('');
};
$('site-name').onchange = () => {
  if (site) {
    if (site.name !== $('site-name').value.trim()) keepLocationAddress(site, null);
    site.name = $('site-name').value.trim();
    $('location-summary').textContent =
      site.name + ' · ' + num(site.lat, 5) + '° N, ' + num(site.lon, 5) + '° E';
    updateSiteMarker();
    persistWorkspace();
  }
};
function costTable(cost) {
  return `<div class="table-scroll"><table><thead><tr><th>Position / Quelle</th><th>Menge niedrig / mittel / hoch</th><th>Einheitspreis niedrig / mittel / hoch</th><th>Niedrig</th><th>Mittel</th><th>Hoch</th></tr></thead><tbody>${cost.rows.map((r) => `<tr><td>${esc(r.label)}<small>${r.status === 'unknown' ? 'Unbekannt' : 'Eigene Annahme'} · ${r.source.startsWith('https://') ? `<a href="${esc(r.source)}" target="_blank" rel="noopener">Preisquelle ↗</a>` : esc(r.source)}${r.date ? ' · ' + fmtDate(r.date) : ''}</small></td><td>${r.qty.map((x) => (x === null ? 'offen' : num(x, 1))).join(' / ')}</td><td>${r.rates.map((x) => (x === null ? 'offen' : num(x, 2))).join(' / ')}<small>${esc(r.unit)}</small></td>${r.values.map((v) => `<td>${euro(v)}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><th>${cost.total ? 'Modellbandbreite netto' : 'Bekannte Teilkosten netto – kein Gesamtpreis'}</th><td></td><td></td>${cost.subtotal.map((v) => `<th>${cost.knownCount ? euro(v) : 'Offen'}</th>`).join('')}</tr></tfoot></table></div>`;
}
function costNotes(cost, req) {
  return `<div class="notice">${cost.total ? 'Diese Bandbreite beruht auf Ihren eigenen Preisannahmen und ungeprüften Mengen. Keine belastbare Angebotskalkulation.' : `Eine belastbare Gesamtschätzung ist noch nicht möglich. ${cost.missing.length ? 'Offene Positionen: ' + esc(cost.missing.join(', ')) + '. ' : ''}${esc(cost.blockers.join(' '))}`}<br>Trassenrechte, Boden, Altlasten, reale Querungen, Netzverstärkung und Kapazitäten sind nicht untersucht.</div><p class="footnote">${esc(cost.disclaimer)} ${req.direction === 'feed' ? 'Einspeisung: BKZ / Kostenabgrenzung nicht pauschal null; Rechtsgrundlage und Zuständigkeit klären.' : req.project === 'storage' ? 'Speicher: BKZ kann für den Bezug anfallen; Lade- und Entladeleistung getrennt bestätigen lassen.' : 'Bezug: BKZ hängt von Netzebene, bestellter Leistung und Betreiberbedingungen ab.'} ${req.direction === 'both' ? 'Bezugsleistung und Einspeiseleistung sind separat zu prüfen. Fehlende Angaben bleiben offen.' : ''}</p>`;
}
function detailHtml(o, req) {
  const c = estimate(o, req, model);
  return `<p>${esc(o.tags.operator || 'Betreiber unbekannt')} · ${esc(voltageText(o))} · <a href="${osmUrl(o)}" target="_blank" rel="noopener">OSM-Objekt ↗</a></p><div class="detail-metrics"><div><strong>${num(o.km)} km</strong><small>Luftlinie zum OSM-Mittelpunkt</small></div><div><strong>${num(c.route[1] / 1000)} km</strong><small>Trassenmodell · Faktor ${num(model.factors[1], 2)}</small></div><div><strong>Unbestätigt</strong><small>Freie Anschlusskapazität</small></div></div><p>Trassenspanne: ${num(c.route[0] / 1000)}–${num(c.route[2] / 1000)} km. Geometrische Ableitung, keine Trassenplanung. Die gestrichelte Kartenverbindung zeigt ausschließlich die Luftlinie.</p>${costNotes(c, req)}${costTable(c)}<button class="button primary edit-model">Kostenannahmen bearbeiten →</button><p class="footnote">Objektänderung ${fmtDate(o.updated)} · Datenabruf ${fmtDate(manifest.retrievedAt)} · OSM ist keine Betreiberbestätigung. Fehlende technische Felder bleiben unbekannt.</p><details><summary>Technische Angaben und Quellen</summary>${info(o)}</details>`;
}
function showDetail(index) {
  const o = options[index];
  if (!o) return;
  activeDetail = o;
  $('detail-title').textContent = name(o);
  $('detail-content').innerHTML = detailHtml(o, lastRequest);
  $('detail-content').querySelector('.edit-model').onclick = openModel;
  $('detail-dialog').showModal();
  map.panTo([o.lat, o.lon]);
}
async function runAnalysis(fit = true) {
  const revision = ++analysisRevision;
  if (!loaded) return toast('Der Datenbestand wird noch geladen.');
  if (!site) return toast('Bitte zuerst einen Standort auf der Karte auswählen.');
  let req;
  try {
    req = getRequest();
    projectProblem(null);
    netData.refresh();
  } catch (e) {
    projectProblem(e);
    $('review').replaceChildren();
    $('dossier').replaceChildren();
    lastRequest = null;
    options = [];
    candidateLayer.clearLayers();
    $('save-site').disabled = true;
    $('results').innerHTML =
      `<div class="notice" role="alert">${esc(e.message)} Ergebnisse werden erst nach einer gültigen Eingabe neu berechnet.</div>`;
    return;
  }
  lastRequest = null;
  options = [];
  candidateLayer.clearLayers();
  $('save-site').disabled = true;
  const analysisSite = { ...site },
    analysisFilters = filters();
  $('results').innerHTML =
    '<p role="status">Stationen im Umkreis von 50 km werden geladen – einschließlich benachbarter Bundesländer …</p>';
  let stations;
  try {
    ({ stations } = await regions.forSites([analysisSite]));
  } catch (error) {
    if (revision === analysisRevision) {
      $('retry-data').hidden = false;
      $('results').innerHTML =
        `<div class="notice" role="alert">${esc(error.message)} <button class="text-button" id="retry-site">Erneut versuchen</button></div>`;
      $('retry-site').onclick = () => runAnalysis(false);
    }
    return;
  }
  if (revision !== analysisRevision) return;
  lastRequest = req;
  options = candidates(stations, analysisSite, req, analysisFilters);
  $('save-site').disabled = false;
  $('results-title').textContent = site.name || 'Standortprüfung';
  candidateLayer.clearLayers();
  const level = targetLevel(req);
  if (!options.length) {
    $('results').innerHTML =
      `<div class="notice"><strong>Keine ausreichend beschriebenen Kandidaten gefunden.</strong><br>Innerhalb von 50 km entsprechen keine Stationen den aktuellen Filtern und der Orientierungsebene ${labels[level]}. Das bedeutet nicht, dass kein Anschluss möglich ist. Fehlende Spannungstags, nicht erfasste Infrastruktur oder aktive Filter können die Ursache sein. Bitte Filter prüfen und den örtlichen Netzbetreiber nach einem Anschlusspunkt fragen.</div><button class="text-button" id="reset-filters">Kartenfilter zurücksetzen</button>`;
    $('reset-filters').onclick = () => {
      ['voltage-filter', 'type-filter'].forEach((id) => ($(id).value = 'all'));
      mapNames.restore();
      renderMap();
      runAnalysis();
    };
    return;
  }
  options.forEach((o, i) => {
    L.polyline(
      [
        [site.lat, site.lon],
        [o.lat, o.lon],
      ],
      { color: '#365e45', weight: 1.6, dashArray: '5,7', opacity: 0.8 },
    ).addTo(candidateLayer);
    L.marker([o.lat, o.lon], {
      icon: L.divIcon({
        className: '',
        html: `<div class="marker-rank">${i + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      }),
    })
      .addTo(candidateLayer)
      .on('click', () => showDetail(i));
  });
  $('results').innerHTML =
    `<div class="result-tools"><span>${options.length} räumliche Kandidaten · ${labels[level]} · nach Luftlinie sortiert</span><button class="text-button" id="open-model">Kostenannahmen bearbeiten</button></div><div class="candidate-grid">${options
      .map((o, i) => {
        const c = estimate(o, req, model);
        return `<article class="candidate" data-candidate="${i}" data-candidate-card="${i}"><span class="rank">${i + 1}</span><h3>${esc(name(o))}</h3><p>${esc(o.tags.operator || 'Betreiber unbekannt')} · ${esc(evidenceBadge(o))}</p><span class="badge">${esc(voltageText(o))}</span><span class="badge warn">Kapazität ungeprüft</span><div class="distance-row"><div><strong>${num(o.km)} km</strong><small>Luftlinie zum OSM-Objekt</small></div><div><strong>${num(c.route[1] / 1000)} km</strong><small>Trassenmodell</small></div></div><div class="cost-label">${c.total ? 'Unbestätigtes Modellband · netto' : 'Kostenschätzung noch offen'}</div><div class="cost-value">${c.total ? euro(c.total[0]) + ' – ' + euro(c.total[2]) : 'Noch nicht bezifferbar'}</div><p>${c.missing.length ? `${c.missing.length} Kostenpositionen fehlen.` : c.blockers.length ? 'Zusätzlicher Klärungsbedarf.' : 'Eigene Preisannahmen und Mengen.'} Keine Kapazitätsbestätigung.</p><div class="candidate-actions"><button class="button candidate-map" data-map-candidate="${i}">Auf Karte zeigen</button><button class="button" data-details-candidate="${i}">Details und Kosten</button></div></article>`;
      })
      .join(
        '',
      )}</div><p class="hint">Die Automatik nutzt bis 20 MW die Mittelspannung und bis 150 MW die Hochspannung als Suchfilter. Größere Leistungen führen zur Höchstspannung. Sie können die Ebene selbst einstellen. Die Auswahl blendet erkennbare Spezialanlagen, Kabelübergänge und Baustellen aus. Angaben in der Karte können fehlen.</p>`;
  $('open-model').onclick = openModel;
  document
    .querySelectorAll('[data-details-candidate]')
    .forEach((el) => (el.onclick = () => showDetail(Number(el.dataset.detailsCandidate))));
  document.querySelectorAll('[data-map-candidate]').forEach(
    (el) =>
      (el.onclick = () => {
        const o = options[Number(el.dataset.mapCandidate)];
        if (!o) return;
        map.flyTo([o.lat, o.lon], Math.max(13, map.getZoom()), { duration: 0.35 });
        plannerUI.showMap();
      }),
  );
  if (fit)
    map.fitBounds(L.latLngBounds([[site.lat, site.lon], ...options.map((o) => [o.lat, o.lon])]).pad(0.4), {
      maxZoom: 13,
    });
}
$('analyze').onclick = () => runAnalysis();
function projectChanged() {
  plannerUI.update();
  application.reset();
  if (site) runAnalysis(false);
  persistWorkspace();
}
for (const input of fields.inputs) input.addEventListener('change', projectChanged);
document.addEventListener('planning:change', projectChanged);
['voltage-filter', 'type-filter', 'operator-filter'].forEach(
  (id) =>
    ($(id).onchange = () => {
      renderMap();
      if (site) runAnalysis(false);
    }),
);
function openModel() {
  const req = getRequest();
  $('model-scope').textContent =
    `Eigene Preise werden für ${labels[req.project]} · ${labels[req.direction]} erfasst. Bei Änderung der Projektart oder Energierichtung werden diese Preise nicht automatisch übertragen.`;
  if ($('detail-dialog').open) $('detail-dialog').close();
  $('price-level').value = model.level;
  ['low', 'mid', 'high'].forEach((key, i) => ($('route-' + key).value = model.factors[i]));
  $('model-rows').innerHTML = POSITIONS.map(
    (p) =>
      `<tr><td>${esc(p.label)}<small>${esc(p.unit)}</small></td>${['niedrig', 'mittel', 'hoch'].map((s, i) => `<td><input data-price="${p.key}" data-scenario="${i}" type="number" min="0" max="1000000000000" step="any" placeholder="Offen" aria-label="${esc(p.label)} ${s}" value="${model.prices[p.key][i] ?? ''}"></td>`).join('')}</tr>`,
  ).join('');
  $('crossings').value = model.crossings ?? '';
  $('model-source').value = model.source;
  $('price-date').value = model.priceDate;
  $('model-error').textContent = '';
  $('model-dialog').showModal();
}
$('model-form').onsubmit = (e) => {
  e.preventDefault();
  const next = defaultModel();
  const scope = getRequest();
  next.direction = scope.direction;
  next.project = scope.project;
  next.factors = ['low', 'mid', 'high'].map((k) => Number($('route-' + k).value));
  next.level = $('price-level').value;
  document
    .querySelectorAll('[data-price]')
    .forEach(
      (el) =>
        (next.prices[el.dataset.price][Number(el.dataset.scenario)] =
          el.value.trim() === '' ? null : Number(el.value)),
    );
  next.crossings = $('crossings').value === '' ? null : Number($('crossings').value);
  next.source = $('model-source').value.trim();
  next.priceDate = $('price-date').value;
  try {
    validateModel(next);
    model = next;
    persistWorkspace();
    $('model-dialog').close();
    if (site) runAnalysis(false);
    if (!$('compare-view').hidden) renderComparison();
    toast('Annahmen übernommen. Alle Standorte werden mit demselben Modell berechnet.');
  } catch (err) {
    $('model-error').textContent = err.message;
  }
};
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => $(b.dataset.close).close()));
function setNavigation(open = false) {
  document.querySelector('.header').classList.toggle('nav-open', open);
  $('nav-toggle').setAttribute('aria-expanded', String(open));
  $('nav-toggle').setAttribute('aria-label', open ? 'Navigation schließen' : 'Navigation öffnen');
}
$('nav-toggle').onclick = () => setNavigation($('nav-toggle').getAttribute('aria-expanded') !== 'true');
$('mobile-atlas').onclick = () => showView('atlas');
$('no-location').onclick = () => showView('atlas', 'areas');
function closeMenus(e) {
  if (!e.target.closest('.header')) setNavigation();
  for (const detail of document.querySelectorAll('.map-filters,.map-info')) {
    if (!detail.contains(e.target)) detail.open = false;
  }
}
document.addEventListener('pointerdown', closeMenus);
document.addEventListener('focusin', closeMenus);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if ($('nav-toggle').getAttribute('aria-expanded') === 'true') {
    setNavigation();
    $('nav-toggle').focus();
  }
  for (const detail of document.querySelectorAll('.map-filters[open],.map-info[open]')) {
    detail.open = false;
    detail.querySelector('summary').focus();
  }
});
function showView(view, tab) {
  if (!['plan', 'compare', 'sources', 'atlas'].includes(view)) return;
  setNavigation();
  $('toast').hidden = true;
  if (view !== 'compare') ++comparisonRevision;
  $('workspace').hidden = view !== 'plan';
  for (const k of ['compare', 'sources', 'atlas']) $(k + '-view').hidden = k !== view;
  for (const k of ['plan', 'compare', 'sources', 'atlas']) {
    const item = $(k + '-tab');
    item.classList.toggle('active', view === k);
    if (view === k) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  document.body.classList.toggle('planner-hidden', view !== 'plan');
  if (view === 'plan') requestAnimationFrame(() => map.invalidateSize({ pan: true, animate: false }));
  if (view === 'compare') renderComparison();
  if (view === 'sources') renderSources();
  if (view === 'atlas') netData.open(tab);
  window.scrollTo(0, 0);
}
$('atlas-tab').onclick = () => showView('atlas');
$('plan-tab').onclick = () => showView('plan');
$('compare-tab').onclick = () => showView('compare');
$('sources-tab').onclick = () => showView('sources');
$('back-plan').onclick = () => showView('plan');
let comparisonMode = 'shared';
let comparisonRows = [];
function locationState(point) {
  return (
    stateIndex?.features.find(
      (g) =>
        point &&
        inGermany(
          point,
          g.geometry.type === 'Polygon' ? { coordinates: [g.geometry.coordinates] } : g.geometry,
        ),
    )?.properties.id ?? null
  );
}
$('save-site').onclick = () => {
  if (!site) return;
  try {
    const update = saveForComparison(saved, site, getRequest(), netData.getGrid()?.meta.version);
    saved = update.sites;
    $('compare-count').textContent = String(saved.length);
    const local = persistWorkspace();
    toast(
      (update.updated
        ? 'Standort und Angaben aktualisiert.'
        : 'Zum Vergleich hinzugefügt. Öffnen Sie „Vergleich“ oder wählen Sie den nächsten Punkt.') +
        (local === false ? ' Nur in diesem Fenster gespeichert.' : ''),
    );
  } catch (err) {
    toast(err.message);
  }
};
function entriesFor(grid, sites, base, mode, now) {
  return sites.map((s) => comparisonEntry(grid, s, base, mode, locationState(s), now));
}
async function renderComparison(focus = null) {
  const revision = ++comparisonRevision;
  const root = $('comparison');
  comparisonRows = [];
  if (!saved.length) {
    root.innerHTML =
      '<div class="empty-state"><h2>Noch keine Standorte im Vergleich</h2><p>Wählen Sie Ihren Standort auf der Karte. Nach der Prüfung können Sie bis zu sechs Standorte mit ihren Angaben hinzufügen.</p></div>';
    return;
  }
  const current = structuredClone(saved),
    filter = filters();
  root.innerHTML =
    '<p class="listing-total" role="status">Regionale Daten und gespeicherte Angaben werden geprüft …</p>';
  try {
    const grid = netData.getGrid() || (await getCatalog());
    if (revision !== comparisonRevision) return;
    const base = comparisonMode === 'individual' && current.every((s) => s.input) ? null : getRequest(),
      now = new Date();
    const entries = entriesFor(grid, current, base, comparisonMode, now);
    comparisonRows = entries;
    function output(stations, failed = false) {
      const cards = entries
        .map((x) =>
          comparisonCard(
            grid,
            x,
            stations ? candidates(stations, x.site, x.result.req, filter) : null,
            model,
            { name, voltage: voltageText },
          ),
        )
        .join('');
      root.innerHTML =
        comparisonToolbar(base, comparisonMode, entries.length, grid.meta.version) +
        (failed
          ? '<p role="alert" class="notice warn">Die Stationsdaten fehlen. <button class="text-button" data-comparison-retry>Erneut versuchen</button></p>'
          : '') +
        '<div class="comparison-grid">' +
        cards +
        '</div>' +
        compareNotice();
      netData.comparison(root, entries, grid.meta.version);
      if (focus === 'mode') root.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
      if (focus === 'removed')
        (root.querySelector('[data-load]') ?? $('back-plan')).focus({ preventScroll: true });
    }
    let data = null;
    try {
      data = await regions.forSites(current);
    } catch {
      /* site-specific rules still usable */
    }
    if (revision !== comparisonRevision) return;
    output(data?.stations ?? null, !data);
  } catch (e) {
    if (revision !== comparisonRevision) return;
    root.innerHTML =
      '<p class="notice warn" role="alert">' +
      esc(e.message) +
      ' <button class="text-button" data-comparison-retry>Erneut prüfen</button>' +
      (comparisonMode === 'shared' && current.every((s) => s.input)
        ? ' <button class="text-button" data-compare-mode="individual">Gespeicherte Werte verwenden</button>'
        : '') +
      '</p>';
  }
}
$('comparison').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.compareMode) {
    if (d.compareMode !== comparisonMode && ['shared', 'individual'].includes(d.compareMode)) {
      comparisonMode = d.compareMode;
      persistWorkspace();
      renderComparison('mode');
    }
    return;
  }
  if (b.hasAttribute('data-comparison-retry')) {
    renderComparison();
    return;
  }
  const row = comparisonRows.find((x) => x.site.id === (d.remove ?? d.load ?? d.reviewSite));
  if (!row) return;
  if (d.remove) {
    netData.forgetSite(row.site.id);
    saved = saved.filter((x) => x.id !== row.site.id);
    $('compare-count').textContent = String(saved.length);
    persistWorkspace();
    renderComparison('removed');
    if (!saved.length) $('back-plan').focus();
    return;
  }
  if (d.reviewSite) {
    netData.inspect(row);
    return;
  }
  if (d.load) {
    const s = row.site;
    showView('plan');
    try {
      selectSite(s, { ...physicalSite(s), restoreInput: row.result.req });
      plannerUI.setStep('results', { focus: true });
      toast((s.name || 'Standort') + ' mit den angezeigten Werten geöffnet.');
    } catch (error) {
      toast(error.message);
    }
  }
});
const addressSearch = setupAddressSearch({
  input: $('search'),
  form: $('search-form'),
  list: $('search-results'),
  status: $('search-status'),
  getConfig: () => config,
  isReady: () => loaded,
  isAllowed: (point) => inGermany(point, boundary),
  selectSite,
  onError: toast,
});
function renderSources() {
  $('sources-view').innerHTML =
    `<div class="eyebrow">TRANSPARENZ STATT SCHEINGENAUIGKEIT</div><h1>Was die Karte weiß.<br>Und was noch offen ist.</h1><p>Anschluss1 unterstützt das erste Gespräch mit dem Netzbetreiber. Die Anwendung ersetzt weder eine Netzverträglichkeitsprüfung noch eine Planung oder ein verbindliches Angebot.</p><div class="source-grid"><article class="source-card"><h2>01 · Reale Infrastrukturdaten</h2>${manifest?.enrichment ? `<p><strong>Erweiterte UW-Daten:</strong> ${num(manifest.enrichment.stationsWithEquipment, 0)} Stationen mit ${num(manifest.enrichment.transformerCount, 0)} räumlich zugeordneten OSM-Transformatoren. In Berlin ${num(manifest.enrichment.berlinStationsWithOperatorEvidence, 0)} Stationsobjekte mit einzeln geprüften Betreiberquellen (Prüfung ${fmtDate(manifest.enrichment.reviewedAt)}). Projekttermine sind Planungen, keine Kapazitätszusagen. <a href="data/berlin-operator-evidence.json">Berliner Belegliste</a>.</p>` : ''}<p>Quelle: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap-Mitwirkende, ODbL 1.0</a>. Deutschlandweiter OSM-Auszug von <a href="https://download.geofabrik.de/europe/germany.html">Geofabrik</a>. ${manifest ? `${num(manifest.stationCount, 0)} Stationen und ${num(manifest.lineCount, 0)} Leitungsobjekte. Datenbankstand: ${fmtDate(manifest.snapshot)}. Abruf: ${fmtDate(manifest.retrievedAt)}.` : 'Der Datenbestand wird geladen.'}</p><p>Enthalten sind erfasste power=substation sowie power=line; minor_line und cable mit Spannungstag ergänzen Mittelspannungsdaten. Objekte ohne Spannungsangabe bleiben als unbekannt erkennbar. Deutschlandgrenze: OSM-Relation 51477, Stand ${fmtDate(manifest?.boundarySnapshot)}. Aktualität und Vollständigkeit unterscheiden sich regional; unterirdische Leitungen sind häufig unvollständig. Objektänderungsdatum ist kein Datum einer Vor-Ort-Prüfung.</p><p>OSM-Tags sind Quellenangaben, <strong>keine bestätigten Betreiberangaben</strong>. Freie Leistung ist nicht bekannt. Bahn-, Erzeugungs-, Industrie- und Kleinverteilungsstationen sind sichtbar, werden anhand bekannter Tags jedoch nicht als allgemeine Anschlusskandidaten verwendet.</p><p><a href="data/stations.json" download>Stationsdaten herunterladen</a> · <a href="data/manifest.json" download>Datenmanifest</a> · <a href="data/lines.json" download>Leitungsdaten herunterladen</a></p></article><article class="source-card"><h2>02 · Kandidaten & Trassen</h2><p>Verglichen werden bis zu drei nahe Stationen innerhalb 50 km mit passender dokumentierter Spannungsebene. Eine Leitung allein ist kein Anschlusskandidat. Betreiberzuständigkeit, Eigentumsgrenze und zulässige Verknüpfung müssen bestätigt werden.</p><p>Heuristik: ≤ 20 MW Mittelspannung, ≤ 150 MW Hochspannung, darüber Höchstspannung. Diese Orientierungsgrenzen sind keine Norm und können in der Auswahl geändert werden.</p><p>Luftlinie: geodätischer Abstand zum OSM-Objektmittelpunkt. Modelltrasse: Luftlinie × ${model.factors.map((x) => num(x, 2)).join(' / ')}. Die Faktoren sind geometrische Annahmen. Straßen, Bahn und Gewässer sind in der Basiskarte erkennbar, werden aber <strong>nicht automatisch als Querungen oder Umwege ausgewertet</strong>. Ihre Anzahl und Kosten bleiben bis zur Eingabe unbekannt.</p></article><article class="source-card"><h2>03 · Kosten & Preisbelege</h2><p>Keine frei erfundenen Standardpreise. Leere Positionen bleiben unbekannt; Teilkosten werden niemals als Gesamtpreis bezeichnet. Angebote oder eigene Annahmen können für jede Kostenposition mit drei Szenarien, Quelle und Datum eingetragen werden.</p><p>Ab 2027 lassen sich Preisangaben für den Baukostenzuschuss nach Netzbetreiber, Abrechnungsebene und Einheit vergleichen. Ein Eintrag in der Karte belegt weder den Vertragspartner noch den zu zahlenden Betrag. <a href="https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/Speicher/_faq/faq_table4.html" target="_blank" rel="noopener">BNetzA: BKZ bei Speichern</a>. N−1 erfordert einen unabhängig geprüften zweiten Netzpfad; dessen Mehrkosten sind nicht durch Verdoppeln der Entfernung ermittelt.</p></article><article class="source-card"><h2>04 · Flurstücke & Datenlücken</h2><p>Gezeichnete Flächen sind manuelle Projektskizzen, keine amtlichen Flurstücke. Der deutschlandweite BKG-Dienst FS-DE ist für Bundesbehörden / Nutzungsberechtigte nach V GeoBund vorgesehen und wird nicht ungeprüft weiterveröffentlicht. <a href="https://gdz.bkg.bund.de/index.php/default/flurstuecksinformationen-deutschland-fs-de.html" target="_blank" rel="noopener">BKG: FS-DE und Nutzungsbedingungen</a>.</p><p>Regionale offene Katasterdienste können über eigene Quellenadapter ergänzt werden. Für alle 16 Bundesländer sind amtliche Landesdienste ab Zoom 17 eingebunden. Es werden nur die Karten im sichtbaren Ausschnitt geladen. Bayern zeigt eine Parzellarkarte ohne Flurstücksnummern; Baden-Württemberg und Rheinland-Pfalz zusätzlich weitere Katasterinhalte. Die Karten sind eine Orientierung, kein Eigentumsnachweis und keine amtliche Vermessung. Eigene Zeichnungen bleiben manuelle Skizzen. Dienstkonfigurationen und Bildabrufe wurden am 08.10.2026 geprüft; der fachliche Datenstand richtet sich nach dem jeweiligen Landesdienst.</p><ul>${parcelControl.sourcesHtml(esc)}</ul><p></p><p>Eine neue regionale Quelle benötigt dokumentierte Abdeckung, Lizenz, Datum, Objektquelle und einheitliche Einheiten. Unbestätigte Daten werden nicht durch Schätzungen überschrieben.</p></article><article class="source-card"><h2>05 · Datenschutz & externe Dienste</h2><p>${isTabProject() ? 'Der angemeldete Arbeitsbereich speichert die Planung in diesem Tab. Heruntergeladene Entwürfe bleiben auch nach dem Abmelden auf dem Gerät.' : 'Wenn Ihr Browser lokalen Speicher erlaubt, wird die letzte Planung automatisch auf diesem Gerät gespeichert. Andere Personen mit demselben Browserprofil können sie öffnen. Unter „Projekt auf diesem Gerät“ können Sie das lokale Projekt löschen.'} Exportdateien enthalten Ihre eingegebenen Projektdaten.</p><p>Suchvorschläge werden vorübergehend im Arbeitsspeicher gehalten. Wenn Sie Flurstücke einschalten, erhalten die zuständigen Landesdienste den angezeigten Kartenausschnitt und Ihre IP-Adresse. Anschluss1 verwendet keine Analyse-Tracker.</p><p>Die Basiskarte lädt sichtbare Kartenkacheln von OpenStreetMap. Für Adressvorschläge werden Eingaben ab drei Zeichen nach einer kurzen Tipp-Pause an den öffentlichen Photon-Dienst von Komoot übermittelt. Koordinateneingaben werden lokal verarbeitet. Dabei erhalten die Dienste Ihre IP-Adresse und die technisch notwendigen Anfragedaten. Bitte keine vertraulichen Namen in die Adresssuche eingeben. Die Standortbenennung wird nicht an die Suche übertragen.</p><p><a href="https://operations.osmfoundation.org/policies/tiles/">OSM-Kartenrichtlinie</a> · <a href="https://github.com/komoot/photon#demo-server">Photon-Nutzungsrahmen</a> · <a href="https://osmfoundation.org/wiki/Privacy_Policy">OSMF-Datenschutz</a>. Nur moderate Nutzung, keine Verfügbarkeitsgarantie. Für öffentlichen Betrieb mit größerem Verkehr ist ein eigener oder vertraglicher Suchdienst erforderlich.</p></article><article class="source-card"><h2>06 · Die richtige Netzanschlussanfrage</h2><ul><li>Ist der ausgewählte Betreiber für diesen Standort zuständig?</li><li>Welcher technisch zulässige Verknüpfungspunkt und welche Ebene gelten?</li><li>Welche Bezugs- und Einspeiseleistung kann wann zugesagt werden?</li><li>Welche Trasse, Querungen und Leitungsrechte sind erforderlich?</li><li>Welche Schaltfelder, Transformatoren, Schutz- und Messeinrichtungen werden benötigt?</li><li>Wie hoch sind Netzanschlusskosten, BKZ und etwaige Netzverstärkungskosten?</li><li>Wie kann die gewünschte Redundanz nachgewiesen werden?</li></ul></article></div><p class="footnote">Quellen und Nutzungsrahmen geprüft am 05.10.2026. Unverbindliche Vorabschätzung; keine technische, wirtschaftliche oder rechtliche Zusage.</p>`;
}
function reportMap(s, opts, lines, clipId) {
  const { xy, visible, width, metres } = sketchFrame(s, opts);
  let paths = '';
  for (const l of lines) {
    if (!visible(l.path)) continue;
    const points = l.path
      .map((p) =>
        xy({ lat: p[0], lon: p[1] })
          .map((x) => x.toFixed(1))
          .join(','),
      )
      .join(' ');
    paths += `<polyline points="${points}" fill="none" stroke="${color[voltageBand(Math.max(0, ...voltages(l)))]}" stroke-width="1" opacity=".4"/>`;
  }
  const origin = xy(s);
  return `<svg class="report-map" viewBox="0 0 800 330" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schematische Standortkarte mit realen OSM-Leitungsverläufen"><defs><clipPath id="${clipId}"><rect width="800" height="330"/></clipPath></defs><g clip-path="url(#${clipId})">${paths}${s.polygon ? `<polygon points="${s.polygon.map((p) => xy(p).join(',')).join(' ')}" fill="#d7f58a" stroke="#224d40"/>` : ''}${opts
    .map((o, i) => {
      const p = xy(o);
      return `<line x1="${origin[0]}" y1="${origin[1]}" x2="${p[0]}" y2="${p[1]}" stroke="#224d40" stroke-dasharray="5 6"/><circle cx="${p[0]}" cy="${p[1]}" r="11" fill="white" stroke="#224d40"/><text x="${p[0]}" y="${p[1] + 4}" text-anchor="middle">${i + 1}</text>`;
    })
    .join(
      '',
    )}<circle cx="${origin[0]}" cy="${origin[1]}" r="8" fill="#224d40"/><text x="${origin[0] + 13}" y="${origin[1] - 10}">Standort</text></g><text x="20" y="25">N ↑ · Schematische Lagekarte (keine genehmigte Trasse)</text><text x="20" y="309">© OpenStreetMap-Mitwirkende · ODbL · gestrichelt: Luftlinie</text><g transform="translate(646,306)"><rect x="-7" y="-25" width="157" height="42" fill="#fff" opacity=".92"/><path stroke="#224d40" stroke-width="2.5" fill="none" d="M0,0v6h${width}v-6"/><text x="${width / 2}" y="-5" text-anchor="middle">ca. ${metres >= 1000 ? num(metres / 1000, 1) + ' km' : num(metres, 0) + ' m'}</text></g></svg>`;
}
function siteOrigin(s) {
  if (s.parcel) {
    const lot = s.parcel;
    const references = lot.parcels?.length ? lot.parcels : [lot];
    const providers = new Map(references.map((x) => [x.source, x.attribution]));
    return (
      parcelSummaryHTML(lot, false) +
      ' · Bezugspunkt der Auswahl. ' +
      [...providers.entries()]
        .filter(([url]) => url)
        .map(([url, label]) => external(url, label || 'Flurstücksquelle'))
        .join(' · ') +
      (lot.licenseUrl ? ' · ' + external(lot.licenseUrl, lot.license || 'Lizenz') : '')
    );
  }
  if (s.polygon)
    return (
      'Eigene Flächenskizze ohne amtliche Grenzprüfung. Eckpunkte in WGS84 · ' +
      s.polygon.map((p) => num(p.lat, 6) + ' / ' + num(p.lon, 6)).join(' | ')
    );
  return 'Gewählter Kartenpunkt, Grundstücksgrenzen offen.';
}
function reportMethods(m, f) {
  return `<section class="methods"><h2>Grundlagen der Kartenprüfung</h2>
  <p>Stationssuche bis 50 km Luftlinie · Spannung ${esc(f.voltage === 'all' ? 'alle' : labels[f.voltage] || f.voltage)} · Infrastruktur ${esc(f.type === 'all' ? 'alle' : f.type)} · Betreiberfilter ${esc(f.operator === 'all' ? 'alle' : f.operator)}.</p>
  <p>Datenstand OpenStreetMap ${fmtDate(manifest.snapshot)} · Abruf ${fmtDate(manifest.retrievedAt)} · © ${external('https://www.openstreetmap.org/copyright', 'OpenStreetMap-Mitwirkende, ODbL 1.0')}. Die Karte ist schematisch. Die Aufnahme kann Lücken enthalten. Der angegebene Betreiber einer Station muss für das Grundstück nicht zuständig sein.</p>
  <p>Die Vorauswahl blendet erkennbare Bahn- und Kundenanlagen, Kabelübergänge, Umrichter und andere Spezialanlagen aus. Kartierungsmerkmale können fehlen. Die Entfernung belegt weder die Zuständigkeit noch eine technisch geeignete Anschlussstelle.</p>
  <p>Trassenmodell aus Luftlinie zum Stationsmittelpunkt und den Faktoren ${m.factors.map((x) => num(x, 2)).join(' / ')} für niedrige, mittlere und hohe Annahme. Querungen ${m.crossings ?? 'offen'}. Wege, Boden, Hindernisse, Rechte, Genehmigungen und Verstärkungen erfordern gesonderte Prüfung.</p>
  <p>${Object.values(m.prices).some((row) => row.some(Number.isFinite)) ? 'Eigene Preise nur für ' + [labels[m.level], labels[m.project], labels[m.direction], m.source].map(esc).join(' · ') + ' · Stand ' + fmtDate(m.priceDate) + '. Alle Annahmen netto und ohne laufende Kosten.' : 'Keine eigenen Preise hinterlegt. Die Gesamtkosten bleiben offen.'} Ein separat dargestelltes BKZ-Beispiel wird nicht in Modellkosten übernommen.</p>
  <p>Die amtlichen Karten der Landesdienste sind nicht Teil der Datei. Bei einer Flurstücksauswahl stehen Kennzeichen und Quellen am jeweiligen Standort.</p></section>`;
}
function stationAppendix(entry, i, data, m, filter) {
  const s = entry.site,
    req = entry.result.req;
  const prefix = `<section class="station-page"><small>Anhang · Standort ${i + 1}</small><h2>${esc(s.name)}</h2>`;
  if (!data)
    return (
      prefix +
      '<p class="notice warn">Die Stationsdaten waren bei Erstellung nicht erreichbar. Die Netzprüfung ist unvollständig.</p></section>'
    );
  const options = candidates(data.stations, s, req, filter);
  const map = reportMap(s, options, data.lines, 'station-clip-' + i);
  const stations = options
    .map((o, j) => {
      const cost = estimate(o, req, m);
      const amounts =
        cost.knownCount > 0
          ? costTable(cost)
          : '<p>Gesamtpreis offen. Alle ' +
            cost.rows.length +
            ' Preispositionen sind offen oder nicht vollständig anwendbar.</p>';
      return `<article class="station"><h3>${j + 1} · ${esc(name(o))}</h3>
   <p class="meta">${esc(voltageText(o))} · ${esc(o.tags.operator || 'Stationsbetreiber unbekannt')} · ${external(osmUrl(o), 'OSM-Objekt')} · Objektstand ${fmtDate(o.updated)}</p>
   <p>Luftlinie ${num(o.km, 2)} km · Trassenmodell ${cost.route.map((x) => num(x / 1000, 2)).join(' / ')} km.</p>
   ${amounts}
   ${cost.blockers.length ? '<p class="note">' + esc(cost.blockers.join(' ')) + '</p>' : ''}
   <details><summary>Technische Angaben und Belege</summary>${info(o)}${cost.knownCount === 0 ? costTable(cost) : ''}</details>
   </article>`;
    })
    .join('');
  return (
    prefix +
    `<p>${esc(entry.label)}. Die freie Anschlusskapazität bleibt unbestätigt. Eine Stationsleistung oder die Nähe zum Grundstück begründet keine Zuteilung.</p>
 ${map}${stations || '<p>Für die gewählten Filter liegen im Suchbereich keine ausreichend beschriebenen Kandidaten vor. Eine Aussage zur Machbarkeit bleibt offen.</p>'}
 </section>`
  );
}
async function buildReport() {
  if (!site && !saved.length) throw Error('Bitte zuerst einen Standort auswählen.');
  const now = new Date(),
    mode = comparisonMode,
    fromComparison = !$('compare-view').hidden;
  const base =
    (fromComparison || !site) && mode === 'individual' && saved.every((s) => s.input) ? null : getRequest();
  const rows = reportSites(saved, site, base, fromComparison);
  if (!rows.length) throw Error('Bitte über die Karte einen Standort zum Vergleich hinzufügen.');
  const m = structuredClone(model),
    filter = filters();
  const grid = netData.getGrid() ?? (await getCatalog());
  const entries = entriesFor(grid, rows, base, mode, now);
  // Freeze the selection, filters and costs before loading the map. A single
  // failed region must not suppress the rest of the documented sites.
  const checked = entries.map((e) => netData.marks(e));
  const appendix = [];
  for (let i = 0; i < entries.length; i++) {
    let area = null;
    try {
      area = await regions.forSites([entries[i].site], ['stations', 'lines']);
    } catch {
      /* retain an explicit gap for this site */
    }
    appendix.push(stationAppendix(entries[i], i, area, m, filter));
  }
  const html = buildBody({
    grid,
    entries,
    mode,
    now,
    origin: siteOrigin,
    marks: (e) => checked[entries.indexOf(e)],
    methods: reportMethods(m, filter),
    appendix: appendix.join(''),
  });
  return { html, now };
}
let reportRun = 0;
$('export').onclick = async () => {
  const button = $('export');
  if (button.disabled) return;
  const revision = ++reportRun;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  $('print-report').replaceChildren();
  toast('Projektbericht wird zusammengestellt …');
  try {
    const [{ html, now }, css] = await Promise.all([buildReport(), reportTemplate()]);
    const doc = await selfContainedReport(html, css);
    if (revision !== reportRun) return;
    $('print-report').innerHTML = html;
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Anschluss1-Standortbericht-' + reportDate(now) + '.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Bericht zum Download übergeben. Die Datei enthält eine Druckansicht für PDF.');
  } catch (e) {
    if (revision === reportRun) toast(e.message);
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
};
function registerTools() {
  if (!document.modelContext?.registerTool) return;
  const lifecycle = new AbortController();
  window.addEventListener('pagehide', () => lifecycle.abort(), { once: true });
  const tools = [
    {
      name: 'configure_connection_site',
      title: 'Standort und Anschlussbedarf festlegen',
      description:
        'Wählt einen Standort in Deutschland und aktualisiert den sichtbaren Kandidatenvergleich. Speichert keinen Vergleichsstandort.',
      inputSchema: {
        type: 'object',
        properties: {
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          powerMW: { type: 'number', exclusiveMinimum: 0, maximum: 1000 },
        },
        required: ['latitude', 'longitude', 'powerMW'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute: async (input) => {
        if (
          !input ||
          !Number.isFinite(input.latitude) ||
          !Number.isFinite(input.longitude) ||
          !Number.isFinite(input.powerMW) ||
          input.powerMW <= 0 ||
          input.powerMW > 1000
        )
          throw Error('Ungültige Koordinaten oder Leistung');
        if (!loaded || !inGermany({ lat: input.latitude, lon: input.longitude }, boundary))
          throw Error('Daten nicht geladen oder Standort außerhalb Deutschlands');
        $('power').value = input.powerMW;
        $('unit').value = 'MW';
        $('pairedPower').value = '';
        fields.refresh();
        await selectSite({ lat: input.latitude, lon: input.longitude });
        showView('plan');
        return {
          site: { latitude: site.lat, longitude: site.lon },
          powerMW: input.powerMW,
          candidates: options.map((o) => ({
            id: o.id,
            name: name(o),
            distanceKm: o.km,
            capacityConfirmed: false,
          })),
        };
      },
    },
    {
      name: 'read_connection_estimates',
      title: 'Aktuelle Vorabschätzung lesen',
      description:
        'Liest die sichtbaren Anschlusskandidaten, Kostenlücken und ungeprüften Modellbandbreiten.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => ({
        site,
        request: lastRequest,
        results: options.map((o) => {
          const c = estimate(o, lastRequest, model);
          return {
            name: name(o),
            source: osmUrl(o),
            distanceKm: o.km,
            modelRangeNetEUR: c.total,
            missing: c.missing,
            blockers: c.blockers,
            capacityConfirmed: false,
          };
        }),
        disclaimer: 'Unverbindliche Vorabschätzung. Keine Anschlusszusage.',
      }),
    },
  ];
  tools.forEach((t) => {
    try {
      Promise.resolve(document.modelContext.registerTool(t, { signal: lifecycle.signal })).catch(() => {});
    } catch {}
  });
}
const plannerUI = setupPlannerUI({
  map,
  getSite: () => site,
  validate: () => {
    try {
      getRequest();
      return true;
    } catch (e) {
      projectProblem(e);
      return false;
    }
  },
  fitHome: () => {
    if (!selectedState && !site && map.getZoom() < 9) fitOverview(map);
  },
  getSearchLevel: () => {
    try {
      return labels[targetLevel(getRequest())];
    } catch {
      return 'Leistung prüfen';
    }
  },
});
const mapNames = attachMapNames(
  $('operator-filter'),
  $('operator-terms'),
  $('operator-found'),
  $('operator-more'),
);
const storageKey = 'anschluss1.local-project.v1';
let restoringProject = false;
function persistedSettings() {
  return {
    fields: fields.snapshot(),
    voltage: $('voltage-filter').value,
    type: $('type-filter').value,
    operator: $('operator-filter').value,
  };
}
function persistWorkspace() {
  if (!loaded || restoringProject) return;
  try {
    projectStorage().setItem(
      storageKey,
      JSON.stringify({ version: 1, site, saved, comparisonMode, model, settings: persistedSettings() }),
    );
    $('clear-local-project').disabled = false;
    $('local-save-status').textContent = isTabProject() ? 'In diesem Tab gespeichert.' : 'Zuletzt lokal gespeichert.';
    return true;
  } catch {
    $('local-save-status').textContent = 'Lokales Speichern ist in diesem Browser nicht verfügbar.';
    return false;
  }
}
function restoreWorkspace() {
  try {
    const data = JSON.parse(projectStorage().getItem(storageKey) || 'null');
    if (!data || data.version !== 1) return false;
    restoringProject = true;
    const s = data.settings || {};
    fields.restore(s.fields || { ...s, operator: null });
    for (const [id, field] of [
      ['voltage-filter', 'voltage'],
      ['type-filter', 'type'],
    ])
      if (s[field] !== undefined && [...$(id).options].some((opt) => opt.value === s[field]))
        $(id).value = s[field];
    mapNames.restore(s.operator);
    if (data.model) {
      try {
        validateModel(data.model);
        model = data.model;
      } catch {}
    }
    saved = restoreSites(data.saved, (x) => inGermany(x, boundary));
    comparisonMode = data.comparisonMode === 'individual' ? 'individual' : 'shared';
    $('compare-count').textContent = saved.length;
    if (
      data.site &&
      Number.isFinite(data.site.lat) &&
      Number.isFinite(data.site.lon) &&
      inGermany({ lat: data.site.lat, lon: data.site.lon }, boundary)
    ) {
      selectSite(data.site, {
        name: data.site.name || '',
        polygon: data.site.polygon || null,
        parcel: data.site.parcel || null,
        selectionAddress: isTabProject() ? data.selectionAddress ?? null : null,
        zoom: true,
      });
      $('site-name').value = data.site.name || '';
      plannerUI.update();
    }
    if (saved.length) plannerUI.update();
    $('clear-local-project').disabled = !data.site && !saved.length;
    $('local-save-status').textContent = isTabProject() ? 'Planung in diesem Tab geöffnet.' : 'Dieses Projekt wurde aus dem lokalen Browser-Speicher geladen.';
    restoringProject = false;
    return true;
  } catch {
    restoringProject = false;
    $('local-save-status').textContent = 'Gespeichertes Projekt konnte nicht gelesen werden.';
    return false;
  }
}
$('clear-local-project').onclick = () => {
  try {
    projectStorage().removeItem(storageKey);
  } catch {
    toast('Lokalen Stand im Browser prüfen. Entfernen ist blockiert.');
    return;
  }
  ++analysisRevision;
  ++comparisonRevision;
  ++reportRun;
  fields.restore();
  netData.clear();
  mapNames.restore();
  $('search').value = '';
  projectProblem(null);
  addressSearch.close();
  drawMode(false);
  parcelSelection.setEnabled(false);
  for (const id of ['voltage-filter', 'type-filter', 'operator-filter']) $(id).value = 'all';
  $('review').replaceChildren();
  $('dossier').replaceChildren();
  site = null;
  saved = [];
  comparisonRows = [];
  comparisonMode = 'shared';
  $('print-report').replaceChildren();
  $('comparison').replaceChildren();
  model = defaultModel();
  options = [];
  lastRequest = null;
  siteLayer.clearLayers();
  candidateLayer.clearLayers();
  $('results').innerHTML =
    '<div class="empty-state"><div><h3>Wählen Sie einen Standort auf der Karte.</h3></div></div>';
  $('location-summary').textContent = 'Klicken Sie auf die Karte, um Ihren Standort zu wählen.';
  $('site-name').value = '';
  $('compare-count').textContent = '0';
  $('save-site').disabled = true;
  $('clear-local-project').disabled = true;
  $('local-save-status').textContent = isTabProject() ? 'Entwurf im Tab gelöscht.' : 'Lokales Projekt gelöscht.';
  plannerUI.update();
  showView('plan');
  document.dispatchEvent(new Event('planner:site'));
  chooseState('');
};
for (const id of ['voltage-filter', 'type-filter', 'operator-filter'])
  $(id).addEventListener('change', persistWorkspace);
const application = setupApplication({
  container: $('application-content'),
  getSite: () => site,
  getRequest,
  onResult: (ops, level) => netData.directory(ops, level),
});
const netData = setupNetData({
  getCatalog,
  fields,
  getSite: () => site,
  getRequest,
  getState: () => locationState(site),
  locate: (point) => boundary && inGermany(point, boundary) ? locationState(point) : null,
  chooseState,
  showView,
  toast,
  plannerUI,
  persistWorkspace,
  lookup: () => application.lookup(),
  getSaved: () => saved,
});
async function init() {
  try {
    config = await (await fetch('config.json')).json();
    const tiles = L.tileLayer(config.tiles, {
      maxZoom: 19,
      updateWhenIdle: true,
      keepBuffer: 1,
    });
    let tileFailures = 0;
    tiles.on('tileerror', () => {
      if (++tileFailures === 3)
        toast('Die Basiskarte ist derzeit nicht erreichbar. Netzdaten und Standortwahl bleiben nutzbar.');
    });
    overviewControl = createOverview(map, tiles, filters, () => selectedState);
    const readJSON = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw Error(url);
      return r.json();
    };
    const snapshot = readJSON('data/manifest.json');
    const [meta, states, country, cells] = await Promise.all([
      snapshot,
      readJSON('data/states.json'),
      snapshot.then((info) => loadBoundary(info)),
      snapshot
        .then((info) => loadCells(info))
        .catch(() => {
          toast('Kompakte Kartenpakete nicht verfügbar. Regionaldaten der Länder werden verwendet.');
          return null;
        }),
    ]);
    manifest = meta;
    stateIndex = states;
    boundary = country;
    regions = new RegionalData(stateIndex, undefined, 12, cells);
    void overviewControl
      .start(manifest.snapshot)
      .then((x) => {
        if (!x.network)
          toast(
            'Die vereinfachte Leitungsübersicht ist nicht verfügbar. Regionale Detaildaten separat prüfen.',
          );
      })
      .catch(() => {
        tiles.addTo(map);
        toast('Übersicht nicht verfügbar. Die Standardkarte ist aktiviert.');
      });
    stateLayer = L.geoJSON(stateIndex, {
      bubblingMouseEvents: false,
      style: { color: '#88a59c', weight: 1, fillColor: '#62a897', fillOpacity: 0 },
      onEachFeature: (feature, layer) => {
        layer.bindTooltip(feature.properties.name, { sticky: true });
        layer.on('mouseover', () => {
          if (map.getZoom() < 9 && !selectedState && !drawing) layer.setStyle({ fillOpacity: 0.11 });
        });
        layer.on('mouseout', () => layer.setStyle({ fillOpacity: 0 }));
        layer.on('click', (event) => {
          if (map.getZoom() < 9 && !selectedState && !drawing && !parcelSelection.enabled) {
            L.DomEvent.stopPropagation(event);
            chooseState(feature.properties.id);
          } else map.fire('click', { latlng: event.latlng });
        });
      },
    }).addTo(map);
    stateIndex.features.forEach((feature) => {
      const option = document.createElement('option');
      option.value = feature.properties.id;
      option.textContent = feature.properties.name;
      $('state-filter').append(option);
    });
    mapNames.set(stateIndex.operators);
    loaded = true;
    $('map-stamp').textContent =
      'OpenStreetMap · ' +
      fmtDate(manifest.snapshot) +
      '. Leitungsverlauf in der Übersicht vereinfacht. Keine Kapazitätsauskunft.';
    addressSearch.refresh();
    renderMap();
    registerTools();
    restoreWorkspace();
    netData.refresh();
  } catch (e) {
    $('data-status').textContent = 'Netzdaten konnten nicht geladen werden. Bitte Seite neu laden.';
    $('retry-data').hidden = false;
    $('retry-data').onclick = () => location.reload();
    $('results').innerHTML =
      '<div class="notice">Infrastrukturdaten nicht erreichbar. Ohne diese Daten werden keine Kandidaten oder Kosten abgeleitet. Bitte erneut laden oder später versuchen.</div>';
    console.error('Initialisierung fehlgeschlagen', e);
  }
}
init();
