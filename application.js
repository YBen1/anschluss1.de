import { projectLabel } from './grid/project.js';
import { LEVELS } from './grid/power.js';
const escape = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const levels = { lv: 'Niederspannung', mv: 'Mittelspannung', hv: 'Hochspannung' };
export const operatorQuery =
  'query ($coordinates: String, $filter: vnb_FilterInput) { vnb_coordinates(coordinates: $coordinates) { vnbs(filter: $filter) { _id name types voltageTypes website services { type { name type } title activated options } } } }';
export function officialURL(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : null;
  } catch {
    return null;
  }
}
export function operatorRequest(site, level) {
  if (
    !Number.isFinite(site?.lat) ||
    !Number.isFinite(site?.lon) ||
    Math.abs(site.lat) > 90 ||
    Math.abs(site.lon) > 180 ||
    !Object.hasOwn(levels, level)
  )
    throw Error('Standort und Anschlussebene prüfen.');
  return {
    query: operatorQuery,
    variables: {
      coordinates: `${site.lat.toFixed(6)},${site.lon.toFixed(6)}`,
      filter: { voltageTypes: [levels[level]] },
    },
  };
}
export function parseOperators(response, level) {
  const rows = response?.data?.vnb_coordinates?.vnbs;
  if (
    response?.errors?.length ||
    (response?.errors && !Array.isArray(response.errors)) ||
    !Array.isArray(rows) ||
    !Object.hasOwn(levels, level)
  ) {
    throw Error('Die Netzbetreibersuche hat keine gültige Antwort geliefert.');
  }
  return rows
    .filter(
      (p) =>
        p &&
        typeof p.name === 'string' &&
        p.name.trim() &&
        Array.isArray(p.voltageTypes) &&
        p.voltageTypes.includes(levels[level]),
    )
    .map((p) => ({
      id: String(p._id ?? ''),
      name: p.name.trim(),
      website: officialURL(p.website),
      portals: (Array.isArray(p.services) ? p.services : [])
        .filter(
          (service) =>
            service?.activated === true &&
            service.type?.type === 'link' &&
            service.type.name === 'Netzanschluss' &&
            service.options?.activated !== false,
        )
        .map((service) => ({
          title: service.title || 'Netzanschluss',
          url: officialURL(service.options?.link),
        }))
        .filter((service) => service.url),
    }));
}
export function setupApplication({ container, getSite, getRequest, onResult = () => {} }) {
  let controller = null,
    revision = 0;
  function reset() {
    revision++;
    controller?.abort();
    controller = null;
    render();
  }
  function render() {
    const site = getSite();
    if (!site) {
      container.textContent = 'Bitte zuerst einen Standort auswählen.';
      return;
    }
    let req;
    try {
      req = getRequest();
    } catch (e) {
      container.textContent = e.message;
      return;
    }
    const level = req.level;
    const search = new URL('https://www.vnbdigital.de/overview');
    search.searchParams.set('coordinates', `${site.lat},${site.lon}`);
    container.innerHTML = `<h3>Netzbetreiber am Standort</h3><p class="hint">${escape(projectLabel(req))} · ${escape(LEVELS[level] || 'Ebene noch offen')}</p>
    <button id="find-operator" class="button">Netzbetreiber ermitteln</button>
    <p class="hint" id="operator-privacy">Auf Ihren Klick erhält VNBdigital die Koordinaten und die gewählte Spannungsebene. Es wird kein Antrag gestellt.</p>
    <div id="operator-status" role="status" aria-live="polite"></div><div id="operator-results"></div>
    <p class="hint"><a href="${escape(search.href)}" target="_blank" rel="noopener noreferrer">Direkt bei VNBdigital prüfen ↗</a></p>`;
    const button = container.querySelector('#find-operator'),
      status = container.querySelector('#operator-status'),
      results = container.querySelector('#operator-results');
    if (!Object.hasOwn(levels, level)) {
      button.hidden = true;
      container.querySelector('#operator-privacy').hidden = true;
      container.querySelector('.hint:last-child').hidden = true;
      if (level !== 'ehv') {
        status.innerHTML =
          '<p class="hint">Für eine standortbezogene Abfrage zuerst eine Netzebene wählen. Die automatische Kartenansicht ist nur eine Orientierung.</p><button class="text-button" type="button" id="choose-level">Anschlussebene wählen →</button>';
        container.querySelector('#choose-level').onclick = () => {
          document.querySelector('[data-planner-step="project"]').click();
          document.getElementById('level').focus();
        };
        return;
      }
      button.hidden = true;
      status.innerHTML =
        '<p class="notice">Für Höchstspannungsanschlüsse reicht die Verteilnetzbetreibersuche nicht aus. Klären Sie die Zuständigkeit mit dem zuständigen Übertragungsnetzbetreiber.</p><p><a href="https://www.50hertz.com/" target="_blank" rel="noopener noreferrer">50Hertz</a> · <a href="https://www.amprion.net/" target="_blank" rel="noopener noreferrer">Amprion</a> · <a href="https://www.tennet.eu/de" target="_blank" rel="noopener noreferrer">TenneT</a> · <a href="https://www.transnetbw.de/" target="_blank" rel="noopener noreferrer">TransnetBW</a></p>';
      return;
    }
    button.onclick = async () => {
      const current = ++revision;
      controller?.abort();
      controller = new AbortController();
      const activeController = controller,
        signal = activeController.signal;
      const timeout = setTimeout(() => activeController.abort(), 15000);
      button.disabled = true;
      status.textContent = 'Netzbetreiber wird anhand von Standort und Spannungsebene ermittelt …';
      results.replaceChildren();
      try {
        const r = await fetch('/operator-service', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(operatorRequest(site, level)),
          signal,
        });
        if (!r.ok) throw Error('Die Netzbetreibersuche ist derzeit nicht erreichbar.');
        const operators = parseOperators(await r.json(), level);
        if (current !== revision) return;
        status.textContent =
          operators.length === 1
            ? 'Ein Netzbetreiber laut VNBdigital gefunden.'
            : operators.length
              ? `${operators.length} Netzbetreiber kommen laut VNBdigital infrage. Bitte die Zuständigkeit vor der Anmeldung klären.`
              : 'Keine eindeutige Zuordnung gefunden. Prüfen Sie den Standort direkt bei VNBdigital oder lassen Sie die Zuständigkeit klären.';
        const outdated = onResult(operators, level);
        if (outdated instanceof Set && outdated.size) {
          status.textContent =
            'Hinweis zum Betreiberwechsel. Das Verzeichnis nennt einen bisherigen Betreiber. Bitte die Zuständigkeit für den Netzpunkt prüfen.';
        }
        let visible = 0;
        for (const op of operators) {
          if (outdated instanceof Set && outdated.has(op)) continue;
          visible++;
          const article = document.createElement('article');
          article.className = 'operator-card';
          article.innerHTML = `<h3>${escape(op.name)}</h3><p>${escape(levels[level])} · standortbezogene Auskunft von VNBdigital</p>${op.portals.map((p) => `<a class="button primary" href="${escape(p.url)}" target="_blank" rel="noopener noreferrer">Zur Anschlussanmeldung ↗</a>`).join('') || '<p>Für diesen Betreiber ist keine direkte Anschlussseite hinterlegt.</p>'}<p><a href="https://www.vnbdigital.de/vnb/${encodeURIComponent(op.id)}" target="_blank" rel="noopener noreferrer">Betreiberprofil und Kontaktdaten ↗</a>${op.website ? `<br><a href="${escape(op.website)}" target="_blank" rel="noopener noreferrer">Website des Netzbetreibers ↗</a>` : ''}</p>`;
          results.append(article);
        }
        if (visible) {
          const note = document.createElement('p');
          note.className = 'notice';
          note.textContent =
            'Die Anmeldung erfolgt auf der Website des Netzbetreibers. Wählen Sie dort den passenden Vorgang für Ihr Vorhaben. Das Öffnen des Portals löst keine Anmeldung aus.';
          results.append(note);
        }
      } catch (error) {
        if (current === revision)
          status.textContent = signal.aborted
            ? 'Die Abfrage dauert zu lange. Bitte erneut versuchen.'
            : error.message;
      } finally {
        clearTimeout(timeout);
        if (current === revision) {
          controller = null;
          button.disabled = false;
          button.textContent = 'Netzbetreibersuche erneut ausführen';
        }
      }
    };
  }
  document.addEventListener('planner:site', reset);
  return { reset, lookup: () => container.querySelector('#find-operator:not([hidden])')?.click() };
}
