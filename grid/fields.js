import { PROJECT_TYPES, DIRECTIONS, UNITS, normalizeProject, districtTarget, saxonInverter } from './project.js';
import { LEVELS, BILLING, planningDay, pairedUnit } from './power.js';
import { escapeHTML as h } from './markup.js';

const units = Object.fromEntries(UNITS.map((x) => [x, x]));
const yesNo = { unknown: 'Noch offen', yes: 'Ja', no: 'Nein' };
const directions = { storage: 'both', mixed: 'both', solar: 'feed', wind: 'feed', generation: 'feed' };
const defaults = {
  power: 5,
  unit: 'MW',
  project: 'commercial',
  direction: 'draw',
  level: 'auto',
  change: 'new',
  redundancy: 'single',
  storage: 'unknown',
  windSite: 'unknown',
  feedArea: 'unknown',
  duration: 'unknown',
  service: 'unknown',
  aggregate: 'unknown',
  works: 'unknown',
  priorAllocation: 'unknown',
  mdRoute: 'standard',
  berlinSetup: 'unknown',
  combined: 'unknown',
  support: 'unknown',
  feedUnit: 'MW',
  ratedUnit: 'MW',
  existingUnit: 'MW',
  billing: 'auto',
  priceYear: planningDay().slice(0, 4),
};
const optional = '<span class="optional">optional</span>';
const options = (items, selected) =>
  Object.entries(items)
    .map(
      ([v, t]) =>
        '<option value="' + h(v) + '"' + (selected === v ? ' selected' : '') + '>' + h(t) + '</option>',
    )
    .join('');
const wrap = (k, title, html, extra = '') =>
  `<div class="field" data-row="${k}"><label for="${k}">${title}</label>${html}${extra}</div>`;
const dropdown = (k, title, items, extra) =>
  wrap(k, title, `<select id="${k}">${options(items, defaults[k])}</select>`, extra);
const field = (k, title, attrs) => wrap(k, title, `<input id="${k}" ${attrs}>`);
function powerField(k, u, title, types = units, required = false) {
  return wrap(
    k,
    title,
    `<div class="power-field"><input id="${k}" type="number" inputmode="decimal" min="0.000001" step="any" ${required ? 'required value="5"' : 'placeholder="Offen"'}><select id="${u}" aria-label="${u === 'unit' ? 'Leistungseinheit' : u === 'ratedUnit' ? 'Einheit der Anlagenleistung' : u === 'feedUnit' ? 'Einheit Einspeisung' : 'Einheit des Bestands'}">${options(types, defaults[u])}</select></div>`,
  );
}
const months = 'type="number" inputmode="numeric" min="1" max="1200" placeholder="Offen"';
export function projectHTML() {
  const proofDate = 'type="date" min="1900-01-01" max="' + planningDay() + '"';
  return `
 ${dropdown('project', 'Projektart', PROJECT_TYPES)}
 <div class="field-grid">${dropdown('change', 'Anschluss', { new: 'Neuanschluss', increase: 'Erhöhung' })}${dropdown('direction', 'Stromrichtung', { ...DIRECTIONS, both: 'Beide' })}</div>
 ${powerField('power', 'unit', 'Bezugsleistung', units, true)}
 ${powerField('feedPower', 'feedUnit', 'Einspeiseleistung ' + optional)}
 ${powerField('existing', 'existingUnit', 'Vereinbarter Bezug im Bestand ' + optional)}
 ${field('energyMWh', 'Speicherkapazität in MWh ' + optional, 'type="number" min="0.000001" step="any" inputmode="decimal" placeholder="Offen"')}
 ${wrap('chargingKVA', 'Summe der Ladeeinrichtungen in kVA ' + optional, '<input id="chargingKVA" type="number" min="0.000001" max="1000000" step="any" inputmode="decimal" placeholder="Offen" aria-describedby="charging-help">', '<p id="charging-help" class="hint">Bemessungsleistungen je elektrischer Anlage addieren. Den Gesamtbezug des Grundstücks separat angeben.</p>')}
 ${dropdown('storage', 'Ladestrom für den Speicher', { unknown: 'Noch offen', grid: 'Mit Netzbezug', green: 'Nur erneuerbare Erzeugung' })}
 ${dropdown('windSite', 'Lage des Windparks', { unknown: 'Noch offen', land: 'An Land', sea: 'Auf See' })}
 ${wrap('rotorArea', 'Gesamte Rotorfläche in m² ' + optional, '<input id="rotorArea" type="number" step="any" min="0.000001" max="10000000" inputmode="decimal" placeholder="Offen" aria-describedby="rotor-help">', '<p class="hint" id="rotor-help">Überstrichene Flächen laut Datenblättern für alle Anlagen am selben Netzpunkt addieren.</p>')}
 ${dropdown('level', 'Anschlussebene', { auto: 'Offen · Kartenfilter automatisch', ...LEVELS })}
 ${wrap(
   'operator',
   'Netzbetreiber ' + optional,
   '<select id="operator"><option value="">Zuständigkeit noch offen</option></select>',
   '<p id="operator-basis" class="hint">Auswahl für die Vorprüfung. Die Zuständigkeit lässt sich im nächsten Schritt abfragen.</p>',
 )}
 ${wrap('locality', 'Ortsteil am Netzanschluss', '<select id="locality" aria-describedby="locality-help"><option value="">Ortsteil noch offen</option></select>', '<p id="locality-help" class="hint" aria-live="polite"></p><button id="locality-switch" type="button" class="text-button" hidden></button>')}
 ${dropdown('berlinSetup', 'Anschlusskonzept in Berlin', { unknown: 'Noch offen', ringOne: 'Offener 10-kV-Ring · 1 Transformator', ringMany: 'Offener 10-kV-Ring · mehrere Transformatoren', other: 'Anderer Netzaufbau' }, '<p class="hint">Nur für neue Anschlüsse bis 800 kVA. Das Netzkonzept mit dem Elektroplaner abgleichen.</p>')}
 ${dropdown('mdRoute', 'Anmeldung in Magdeburg', { standard: 'Standardverfahren', simple: 'Vereinfachtes Verfahren bis 30 kW' }, '<p class="hint">Für die vereinfachte Anmeldung unter „Leistung &amp; Sonderfälle“ die maßgebliche Anlagenleistung eintragen. Im Zweifel zuerst den Fachbetrieb fragen.</p>')}
 ${dropdown('priorAllocation', 'Bewerbung für dieselbe Liegenschaft im NRM-Verfahren innerhalb der letzten fünf Jahre?', yesNo)}
 ${wrap('priorRequestMW', 'Frühere Bezugsreservierungen am selben Anschluss (MW)', '<input id="priorRequestMW" type="number" inputmode="decimal" min="0" max="1000000" step="any" placeholder="Noch offen" aria-describedby="mainz-help">', '<p id="mainz-help" class="hint">Nur frühere Reservierungsanfragen dieses Antragstellers aus den letzten 24 Monaten zusammenzählen. Aktuelle Anfrage und bisherigen vertraglichen Bezug weglassen. Keine früheren Anfragen? 0 eintragen.</p>')}
 ${wrap('agreedSinceMW', 'Seit Beginn des Verfahrens vereinbarter Bezug (MW)', '<input id="agreedSinceMW" type="number" inputmode="decimal" min="0" max="1000" step="any" placeholder="Anteil offen" aria-describedby="agreed-since-hint">', '<p id="agreed-since-hint" class="hint">Nur den Anteil am bisherigen Bezug seit Einführung der Repartierung zählen. Lag der gesamte Bestand vor dem Verfahren, 0 eintragen. Im Zweifel leer lassen.</p>')}
 <details class="advanced-settings"><summary>Leistung &amp; Sonderfälle</summary>
 ${wrap('pairedPower', 'Zweite Bezugsangabe', '<input id="pairedPower" type="number" inputmode="decimal" min="0.000001" step="any" placeholder="Offen" aria-describedby="paired-hint">', '<p class="hint" id="paired-hint">Nur ausfüllen, wenn beide Leistungswerte für denselben Bezug vorliegen. Nennleistung und Speicherkapazität separat angeben.</p>')}
 ${powerField('ratedPower', 'ratedUnit', 'Nenn- oder Systemleistung', { MW: 'MW', kW: 'kW' })}
 <p class="hint" id="rated-power-hint">Für Schwellen mit eigener Bemessungsgrundlage. Bei Speichern die maßgebliche Systemleistung bestätigen lassen.</p>
 ${dropdown('works', 'Erweiterungs- oder Zubau geplant?', { unknown: 'Noch offen', no: 'Nein, nur mehr Leistung', yes: 'Ja, mit baulicher Erweiterung' })}
 ${wrap('maxActiveKW', 'Maximale Wirkleistung der Erzeugungsanlage in kW', '<input id="maxActiveKW" type="number" inputmode="decimal" min="0.000001" max="1000000" step="any" placeholder="Offen" aria-describedby="max-active-help">', '<p id="max-active-help" class="hint">E-Werk Netze wählt damit den Anmeldeweg. Die am Netzpunkt geplante Einspeisung kann abweichen.</p>')}
 ${wrap('generatorKW', 'Neue Generator- oder Wechselrichterleistung in kW', '<input id="generatorKW" type="number" min="0.000001" max="1000000" step="any" inputmode="decimal" placeholder="Offen" aria-describedby="generator-help">', '<p id="generator-help" class="hint">Für die Reservierung bei energis zählt die Wirkleistung des neu angeschlossenen Geräts. Geplante Einspeisung und gesamte Anlagenleistung getrennt angeben.</p>')}
 ${dropdown('aggregate', 'Ist der Bedarf des Grundstücks bzw. aller zusammengehörigen Vorhaben enthalten?', yesNo)}
 ${dropdown('service', 'Ortsnotwendige Daseinsvorsorge', { unknown: 'Einstufung offen', ordinary: 'Reguläres Projekt', granted: 'Betreiber bestätigt Ausnahme' })}
 ${dropdown('duration', 'Nutzungsdauer', { unknown: 'Noch offen', permanent: 'Dauerhafter Anschluss', temporary: 'Befristeter Anschluss' })}
 ${field('durationMonths', 'Befristung in Monaten', months)}
 ${field('horizonMonths', 'Geplante Umsetzung in Monaten', months)}
 ${dropdown('combined', 'Gemeinsamer Netzpunkt für Erzeugungsanlage und Speicher?', yesNo)}
 ${dropdown('support', 'Einstufung nach EEG oder KWKG bestätigt?', yesNo)}
 ${dropdown('redundancy', 'Versorgung', { single: 'Einfach', n1: 'N−1 gewünscht' })}
 </details>
 <details class="feed-settings" data-row="feed-settings"><summary>Übergang &amp; Gebietsausweisung</summary>
 <p class="hint">Nur für den vorgesehenen Netzpunkt und Anlagen mit gleichen Voraussetzungen. Offene Nachweise leer lassen.</p>
 ${dropdown('feedArea', 'Förmliche Ausweisung für diese Technik bei Ermittlung des Netzpunkts?', { unknown: 'Noch offen', ordinary: 'Keine Ausweisung', limited: 'Ausgewiesen und weiter gültig', expired: 'Ausweisung ausgelaufen' }, '<p class="hint">Quelle und Zeitraum beim Betreiber prüfen. Eine Kartenfarbe reicht dafür nicht aus.</p>')}
 ${field('permitDate', 'BImSchG-Genehmigung erteilt am', proofDate)}
 ${field('awardBidDate', 'Gebotstermin des wirksamen Zuschlags', proofDate)}
 ${field('operationDate', 'Tatsächliche Inbetriebnahme', proofDate)}
 <p class="hint">Nur belegte Daten eintragen. Das geplante Datum gehört zu „Wunschtermin &amp; Kosten“.</p>
 </details>
 <details class="billing-settings"><summary>Wunschtermin &amp; Kosten</summary>
 ${field('targetDate', 'Gewünschte Inbetriebnahme', 'type="date" min="2027-01-01"')}
 ${field('installationDate', 'Geplante PV-Installation in Bernau ' + optional, 'type="date" min="2027-01-01"')}
 ${dropdown('billing', 'Abrechnungsebene für den Baukostenzuschuss', { auto: 'Noch offen', ...BILLING })}
 ${field('priceYear', 'Preisjahr', 'type="number" min="2027" max="9999" step="1" value="' + h(defaults.priceYear) + '"')}
 <p class="hint">Die Rechenhilfe nutzt nur ein geprüftes Preisblatt für das gewählte Jahr, den Betreiber und die richtige Leistungseinheit.</p>
 </details>`;
}

export function projectControls(root) {
  root.innerHTML = projectHTML();
  const el = (k) => root.querySelector('#' + k);
  const inputs = Array.from(root.querySelectorAll('input,select'));
  let catalogue = null,
    operators = [],
    origin = null,
    queued = null;
  const visible = (id, yes) => {
    root.querySelector('[data-row="' + id + '"]').hidden = !yes;
  };
  function set(k, v) {
    const node = el(k);
    if (!node || v == null) return;
    const s = String(v);
    if (node.nodeName === 'SELECT' && ![...node.options].some((o) => o.value === s)) return;
    node.value = s;
  }
  function localityOptions(groups, selected = '') {
    const node = el('locality');
    const active = el('operator').value;
    if (node.dataset.forOperator !== active) {
      node.dataset.forOperator = active;
      node.replaceChildren(new Option('Ortsteil noch offen', ''));
      for (const [list, title] of [
        ['included', 'Im Gebietshinweis'],
        ['partial', 'Nur teilweise im Netzgebiet'],
        ['excluded', active === 'evc' ? 'Nicht im Stromverzeichnis' : 'Ausdrücklich ausgenommen'],
      ]) {
        const rows = Object.entries(groups?.[list] ?? {});
        if (!rows.length) continue;
        const group = document.createElement('optgroup');
        group.label = title;
        for (const [key, name] of rows) group.append(new Option(name, active + ':' + key));
        node.append(group);
      }
    }
    node.value = '';
    if (groups && selected) set('locality', selected);
    visible('locality', Boolean(groups));
  }
  function operator(id, basis = 'selected', locality = '') {
    if (id && !operators.length) {
      queued = { id, basis, locality };
      return;
    }
    queued = null;
    const found = operators.find((x) => x.id === id);
    el('operator').value = found ? id : '';
    localityOptions(found?.localities, locality);
    origin = found && basis === 'directory' ? 'directory' : found ? 'selected' : null;
  }
  function refresh() {
    const p = el('project').value,
      dir = el('direction').value,
      inc = el('change').value === 'increase';
    const battery = ['mixed', 'storage'].includes(p);
    const wind = p === 'wind' && dir !== 'draw';
    const land = wind && el('windSite').value === 'land';
    const pv = p === 'solar' && dir !== 'draw';
    visible('windSite', wind);
    visible('rotorArea', land);
    visible('feed-settings', land || pv);
    visible('permitDate', land);
    root.querySelector('label[for="ratedPower"]').textContent = pv
      ? 'Installierte PV-Leistung'
      : 'Nenn- oder Systemleistung';
    el('rated-power-hint').textContent = pv
      ? 'Für die Prüfung nach § 8 EEG die gesamte installierte Leistung der Freiflächenanlagen am selben Netzpunkt eintragen.'
      : 'Für Schwellen mit eigener Bemessungsgrundlage. Bei Speichern die maßgebliche Systemleistung bestätigen lassen.';
    visible('energyMWh', battery);
    visible('chargingKVA', p === 'charging' && el('level').value === 'lv' && dir !== 'feed');
    visible('storage', battery);
    visible('combined', battery || ['solar', 'wind', 'generation'].includes(p));
    visible('existing', inc && dir !== 'feed');
    visible('pairedPower', dir !== 'feed');
    const second = pairedUnit(el('unit').value);
    el('pairedPower').max = second.startsWith('k') ? '1000000' : '1000';
    root.querySelector('label[for="pairedPower"]').textContent =
      (inc ? 'Zusätzlicher ' : '') + 'Bezug auch in ' + second + ' · optional';
    visible('feedPower', dir === 'both');
    visible('durationMonths', el('duration').value === 'temporary');
    const label = root.querySelector('label[for="power"]');
    label.textContent =
      (inc ? 'Zusätzliche ' : '') + (dir === 'feed' ? 'Einspeiseleistung' : 'Bezugsleistung');
    root.querySelector('label[for="feedPower"]').textContent =
      (inc ? 'Zusätzliche ' : '') + 'Einspeiseleistung · optional';
    for (const [k, u] of [
      ['power', 'unit'],
      ['existing', 'existingUnit'],
      ['feedPower', 'feedUnit'],
      ['ratedPower', 'ratedUnit'],
    ]) {
      el(k).max = el(u).value.startsWith('k') ? '1000000' : '1000';
    }
    const op = operators.find((x) => x.id === el('operator').value);
    const groups = op?.localities;
    visible(
      'installationDate',
      op?.id === 'beu' && p === 'solar' && dir === 'feed' && !inc && el('level').value === 'lv',
    );
    showBerlinSetup();
    visible(
      'mdRoute',
      op?.id === 'md' &&
        el('level').value === 'lv' &&
        !inc &&
        (p === 'storage' || (dir !== 'draw' && ['solar', 'wind', 'generation'].includes(p))),
    );
    visible('locality', Boolean(groups));
    const slug = el('locality').value.split(':')[1];
    const outside = Boolean(groups && Object.hasOwn(groups.excluded, slug));
    const partial = Boolean(groups?.partial && Object.hasOwn(groups.partial, slug));
    const next = outside ? districtTarget(op, catalogue, el('level').value, planningDay()) : null;
    const switcher = el('locality-switch');
    switcher.hidden = !next;
    switcher.textContent = next ? next.name + ' als Kandidaten auswählen →' : '';
    el('locality-help').textContent = !groups
      ? ''
      : op.id === 'evc' && outside
        ? 'Der Ortsteil fehlt im Stromverzeichnis der EVC. Adresse für Strom prüfen. Auch MITNETZ STROM kommt infrage.'
        : outside
        ? next
          ? 'Laut Ortsteiltabelle betreibt ' + next.name + ' das örtliche Stromnetz. Netzpunkt und Ebene bestätigen. Lieferant und Netzbetreiber können abweichen.'
          : 'Vom Betreiber ausdrücklich ausgenommen. Anderen Netzbetreiber ermitteln.'
        : partial
          ? 'Nur Teile des Ortsteils gehören zum Netzgebiet. Zuständigkeit an der genauen Adresse prüfen.'
          : slug
            ? 'Ortsteil im Gebietshinweis. Zuständigkeit am Netzpunkt bestätigen lassen.'
            : op.id === 'evc'
              ? 'Die EVC nennt sieben Stadtteile für Strom. Wählen Sie den Standort oder prüfen Sie die Adresse.'
            : groups.scope === 'city'
              ? 'Gesamtes Stadtgebiet laut Betreiberhinweis. Bitte Lage am Netzpunkt bestätigen.'
              : 'Der Stadtname allein reicht hier für die Zuordnung nicht aus.';
    el('locality-help').classList.toggle('notice', outside || partial);
    el('locality-help').classList.toggle('warn', outside || partial);
    visible(
      'maxActiveKW',
      ((op?.id === 'ewm' && !inc) || op?.id === 'obn') &&
        dir !== 'draw' && ['solar', 'wind', 'generation'].includes(p),
    );
    el('max-active-help').textContent = op?.id === 'obn'
      ? 'Für den Anmeldeweg ab 135 kW die maßgebliche Anlagenleistung mit dem Fachbetrieb prüfen. Die Einspeisung am Netzpunkt und die Modulleistung können abweichen.'
      : 'E-Werk Netze wählt damit den Anmeldeweg. Die am Netzpunkt geplante Einspeisung kann abweichen.';
    if (op?.id === 'obn' && p === 'storage')
      el('rated-power-hint').textContent =
        'Für das Speicherverfahren ab 135 kW die maßgebliche Anlagenleistung bestätigen lassen. Der Energieinhalt in MWh beschreibt eine andere Größe.';
    visible('works', op?.id === 'ewm' && inc && dir !== 'feed' && el('level').value === 'mv');
    for (const [k, v] of [
      ['mv', 'Mittelspannung · 20 kV'],
      ['hv-mv', 'Umspannung · 110/20 kV'],
    ]) {
      const option = el('billing').querySelector('option[value="' + k + '"]');
      const title = op?.id === 'ewm' ? v : BILLING[k];
      if (option.textContent !== title) option.textContent = title;
    }
    const saxon = saxonInverter(op?.id, p, el('level').value);
    const inverter = saxon || (op?.id === 'eg' && dir !== 'draw' && ['solar','wind','storage','generation'].includes(p));
    visible('generatorKW', inverter);
    if (inverter) {
      root.querySelector('label[for="generatorKW"]').textContent = saxon
        ? 'Wechselrichterleistung des Speichers in kW'
        : 'Neue Generator- oder Wechselrichterleistung in kW';
      el('generator-help').textContent = saxon
        ? 'Für die Wahl der Unterlagen ist die Wechselrichterleistung maßgeblich. Den Bezug oder die Einspeisung am Netzpunkt dafür nicht übernehmen.'
        : 'Für die Reservierung bei energis zählt die Wirkleistung des neu angeschlossenen Geräts. Geplante Einspeisung und gesamte Anlagenleistung getrennt angeben.';
    }
    visible('priorRequestMW', op?.id === 'mzn' && dir !== 'feed' &&
      ['mv','hv'].includes(el('level').value) &&
      ['storage','datacenter','industry','commercial','charging','heat','electrolyser'].includes(p));
    visible('agreedSinceMW', op?.id === 'wwn' && inc && dir !== 'feed');
    visible('priorAllocation', op?.id === 'nrm' && dir !== 'feed');
    el('operator-basis').textContent = !op
      ? 'Zuständigkeit bei der Prüfung abfragen oder einen Betreiber für ein Szenario auswählen.'
      : (origin === 'directory'
          ? 'VNBdigital · Vorschlag am Standort, bitte bestätigen. '
          : 'Manuelle Auswahl · Zuständigkeit offen. ') +
        (el('level').value !== 'auto' && !op.levels.includes(el('level').value)
          ? 'Für diese Ebene fehlt ein passendes Profil.'
          : op.area.replace(/\.*$/, '.'));
  }
  function snapshot() {
    const settings = Object.fromEntries(inputs.map((x) => [x.id, x.value]));
    settings.operator = queued?.id || settings.operator;
    if (queued) settings.locality = queued.locality || '';
    // A prior suggestion is never promoted to verified or reused as a fresh query.
    settings.operatorBasis = queued?.basis || origin;
    settings.pairedUnit = pairedUnit(settings.unit);
    return settings;
  }
  function read() {
    const values = snapshot();
    for (const item of inputs)
      if (item.validity?.badInput && !item.closest('[hidden][data-row]'))
        throw Error(
          'Zahleneingabe bei „' + item.closest('.field').querySelector('label').textContent + '“ prüfen.',
        );
    return normalizeProject(values);
  }
  function restore(s = {}) {
    for (const node of inputs)
      if (node.id !== 'operator') set(node.id, s[node.id] ?? defaults[node.id] ?? '');
    if (s.pairedUnit !== pairedUnit(el('unit').value)) set('pairedPower', '');
    operator(s.operator || '', s.operatorBasis === 'directory' ? 'directory' : 'selected', s.locality);
    refresh();
  }
  function attach(grid) {
    catalogue = grid;
    operators = [...grid.operators].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const prior = queued ?? { id: el('operator').value, basis: origin, locality: el('locality').value };
    el('operator').innerHTML =
      '<option value="">Zuständigkeit noch offen</option>' +
      options(Object.fromEntries(operators.map((o) => [o.id, o.name])));
    operator(prior.id, prior.basis, prior.locality);
    refresh();
  }
  function clearFeedFacts() {
    for (const k of ['permitDate', 'awardBidDate', 'operationDate']) set(k, '');
    set('feedArea', 'unknown');
  }
  function showBerlinSetup() {
    const unit = el('unit').value;
    const value = Number(el('power').value);
    const above =
      (['kVA', 'kW'].includes(unit) && value > 800) || (['MVA', 'MW'].includes(unit) && value > 0.8);
    visible(
      'berlinSetup',
      el('operator').value === 'ber' &&
        el('level').value === 'mv' &&
        el('change').value === 'new' &&
        el('direction').value !== 'feed' &&
        !above,
    );
  }
  function clearLocalPower() {
    set('priorRequestMW', '');
    set('installationDate', '');
    set('berlinSetup', defaults.berlinSetup);
    set('mdRoute', defaults.mdRoute);
    set('feedArea', 'unknown');
    set('generatorKW', '');
    set('maxActiveKW', '');
    set('works', defaults.works);
  }
  function changeOperator(op, basis = 'selected') {
    if ((queued?.id || el('operator').value) !== (op || '')) {
      set('billing', 'auto');
      set('priorAllocation', 'unknown');
      clearLocalPower();
      set('agreedSinceMW', '');
    }
    operator(op, basis, op === el('operator').value ? el('locality').value : '');
    refresh();
  }
  function move() {
    clearFeedFacts();
    operator(null);
    set('billing', 'auto');
    set('priorAllocation', 'unknown');
    set('aggregate', 'unknown');
    set('existing', '');
    set('agreedSinceMW', '');
    set('combined', 'unknown');
    set('support', 'unknown');
    clearLocalPower();
    if (el('service').value === 'granted') set('service', 'unknown');
    refresh();
  }
  function assign(op, basis = 'selected') {
    changeOperator(op, basis);
    refresh();
    root.dispatchEvent(new CustomEvent('planning:change', { bubbles: true }));
  }
  el('locality-switch').addEventListener('click', () => {
    const op = operators.find((x) => x.id === el('operator').value);
    const [id, slug] = el('locality').value.split(':');
    if (!op?.localities || op.id !== id || !Object.hasOwn(op.localities.excluded, slug)) return;
    const target = districtTarget(op, catalogue, el('level').value, planningDay());
    if (!target) { refresh(); return; }
    assign(target.id);
    el('operator').focus();
  });
  for (const node of inputs)
    node.addEventListener('change', () => {
      if (['project', 'direction', 'level'].includes(node.id)) set('chargingKVA', '');
      if (['project', 'direction', 'windSite', 'change'].includes(node.id)) {
        clearFeedFacts();
        if (node.id !== 'change') set('rotorArea', '');
        if (['project', 'direction'].includes(node.id)) set('windSite', 'unknown');
      }
      if (node.id === 'locality') clearFeedFacts();
      if (node.id === 'project') {
        const next = directions[node.value] || 'draw';
        set('direction', next);
        for (const key of [
          'energyMWh',
          'ratedPower',
          'feedPower',
          'existing',
          'horizonMonths',
          'targetDate',
          'durationMonths',
        ])
          set(key, '');
        for (const key of [
          'storage',
          'combined',
          'support',
          'duration',
          'service',
          'billing',
          'aggregate',
          'priorAllocation',
        ])
          set(key, defaults[key]);
      }
      if (node.id === 'level' || node.id === 'operator') {
        if (node.id === 'level' && origin === 'directory') changeOperator(null);
        if (node.id === 'operator') {
          operator(node.value);
          set('priorAllocation', 'unknown');
        }
        set('billing', 'auto');
      }
      if (['level', 'operator', 'direction', 'project', 'change', 'existingUnit'].includes(node.id))
        set('agreedSinceMW', '');
      if (['operator', 'direction', 'project', 'change', 'level'].includes(node.id)) clearLocalPower();
      if (['unit', 'direction', 'project', 'change'].includes(node.id)) set('pairedPower', '');
      if (node.id === 'mdRoute' && node.value === 'simple' && !el('ratedPower').value)
        el('ratedPower').closest('details').open = true;
      if (node.id === 'unit') {
        if (!el('feedPower').value) set('feedUnit', node.value);
        if (!el('existing').value) set('existingUnit', node.value);
      }
      refresh();
    });
  el('power').addEventListener('input', () => {
    showBerlinSetup();
    if (el('pairedPower').value) set('pairedPower', '');
  });
  refresh();
  return { inputs, refresh, snapshot, restore, attach, assign, read, operator, changeOperator, move };
}
