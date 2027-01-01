import { pairedUnit, MIN_DATE } from './power.js';
import { escapeHTML as h } from './markup.js';
import { setDemand } from './candidate.js';

// These are editable project assumptions for a regional comparison. No site-specific exemptions.
const yesNo = { unknown: 'Offen', yes: 'Ja', no: 'Nein' };
const inputs = {
  'area-target': 'targetDate',
  'area-duration': 'duration',
  'area-months': 'durationMonths',
  'area-storage': 'storage',
  'area-combined': 'combined',
  'area-service': 'service',
  'area-aggregate': 'aggregate',
};
const select = (id, label, options, chosen, show = true) =>
  `<div${show ? '' : ' hidden'}><label for="${id}">${h(label)}</label><select id="${id}">${Object.entries(
    options,
  )
    .map(
      ([v, n]) =>
        '<option value="' +
        h(v) +
        '"' +
        ((chosen || 'unknown') === v ? ' selected' : '') +
        '>' +
        h(n) +
        '</option>',
    )
    .join('')}</select></div>`;
const isStorage = (v) => v.project === 'storage' || v.project === 'mixed';
const needPoint = (v) => isStorage(v) || v.project === 'solar' || v.project === 'wind';
const secondLabel = (v) =>
  ((v.unit ?? 'MW').endsWith('VA') ? 'Wirkleistung' : 'Scheinleistung') + ' (' + pairedUnit(v.unit) + ')';

export function scenarioOptions(v) {
  const draw = v.direction !== 'feed';
  return `<details class="scenario-options">
 <summary>Weitere Projektangaben <span>${draw ? 'Zweite Bezugsangabe, Wunschtermin und Bedingungen' : 'Wunschtermin und Bedingungen'}</span></summary>
 <div class="scenario-inputs">
 <div${draw ? '' : ' hidden'}><label id="area-paired-label" for="area-paired">${h(secondLabel(v))}</label>
 <input id="area-paired" type="number" step="any" inputmode="decimal" min="0.000001" aria-describedby="area-pair-tip" placeholder="Falls bekannt" value="${h(v.pairedPower)}">
 <small id="area-pair-tip">Für denselben Bezug am Netzanschluss. Nur einen belegten Wert ergänzen.</small></div>
 <div><label for="area-target">Gewünschte Inbetriebnahme</label><input id="area-target" type="date" min="${MIN_DATE}" value="${h(v.targetDate)}"></div>
 ${select('area-duration', 'Anschlussdauer', { unknown: 'Offen', permanent: 'Dauerhafter Anschluss', temporary: 'Befristet' }, v.duration)}
 <div${v.duration === 'temporary' ? '' : ' hidden'}><label for="area-months">Dauer in Monaten</label><input id="area-months" type="number" step="1" min="1" inputmode="numeric" placeholder="Offen" value="${h(v.durationMonths)}"></div>
 ${select('area-service', 'Daseinsvorsorge', { unknown: 'Einstufung offen', ordinary: 'Reguläres Projekt' }, v.service, draw)}
 ${select('area-storage', 'Ladestrom für den Speicher', { unknown: 'Quelle offen', grid: 'Mit Netzbezug', green: 'Nur erneuerbare Erzeugung' }, v.storage, isStorage(v))}
 ${select('area-combined', 'EE-Anlage und Speicher am selben Netzpunkt?', yesNo, v.combined, needPoint(v))}
 ${select('area-aggregate', 'Gesamter Grundstücks- oder Projektbedarf enthalten?', yesNo, v.aggregate, draw)}
 </div></details>`;
}

// Discard the second measurement only when the reference value actually changes.
// Use the opposite dimension explicitly. A unit selector never determines the power factor.
export function editScenario(v, id, value) {
  if (id === 'area-unit' || id === 'area-power') {
    const prop = id === 'area-unit' ? 'unit' : 'power';
    if (String(v[prop]) === value) return v;
    return setDemand(v, prop, value);
  }
  if (id === 'area-paired' && v.direction !== 'feed')
    return { ...v, pairedPower: value || null, pairedUnit: pairedUnit(v.unit), mw: undefined };
  if (id === 'area-copy' && v.direction === 'both' && v.feedPower == null && Number(v.power) > 0)
    return { ...v, feedUnit: v.unit, feedPower: v.power };
  if (!Object.hasOwn(inputs, id)) return v;
  if (id === 'area-service' && value === 'granted') return v;
  if (String(v[inputs[id]] ?? '') === value) return v;
  const next = { ...v, [inputs[id]]: value || null };
  if (id === 'area-duration' && value !== 'temporary') next.durationMonths = null;
  return next;
}

export function updateComparisonOptions(root, v) {
  const el = (id) => root.querySelector('#' + id);
  if (!el('area-paired')) return;
  const hidden = (id, hide) => {
    el(id).parentElement.hidden = hide;
  };
  const feed = v.direction === 'feed';
  const copy = el('area-copy');
  if (copy) {
    copy.hidden = v.direction !== 'both' || v.feedPower != null || !(Number(v.power) > 0);
  }
  hidden('area-paired', feed);
  hidden('area-service', feed);
  hidden('area-aggregate', feed);
  hidden('area-storage', !isStorage(v));
  hidden('area-combined', !needPoint(v));
  hidden('area-months', v.duration !== 'temporary');
  el('area-paired-label').textContent = secondLabel(v);
  for (const [id, val] of [
    ['area-paired', v.pairedPower],
    ...Object.entries(inputs).map(([id, k]) => [id, v[k]]),
  ]) {
    const f = el(id);
    if (f === document.activeElement) continue;
    const value = val ?? (f.tagName === 'SELECT' ? 'unknown' : '');
    if (f.value !== String(value)) f.value = value;
  }
}

export function comparisonChange(root, s, id, value) {
  const previous = s.values;
  s.values = editScenario(previous, id, value);
  if (s.values === previous) return false;
  if (id === 'area-copy') {
    const f = root.querySelector('#area-feed-power');
    f.value = s.values.feedPower;
    root.querySelector('#area-feed-unit').value = s.values.feedUnit;
    f.focus({ preventScroll: true });
  }
  updateComparisonOptions(root, s.values);
  return true;
}
