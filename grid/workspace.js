import { bindStuttgart } from './stuttgart-cost.js';
import { bindLeipzig } from './leipzig-cost.js';
import { bindHouse } from './house-cost.js';
import { projectStorage } from './project-store.js';
import { escapeHTML as h } from './markup.js';
import { candidateRequest, omittedLocalFacts } from './candidate.js';
import { projectLabel, formatDay, normalizeProject } from './project.js';
import { LEVELS, missingDrawUnit } from './power.js';
import { evaluateSite, siteTaskKey } from './sites.js';
import { evaluate, FIT, applicationLabel, procedureLead } from './decision.js';
import { sources, procedureHTML, assessmentHTML, eventTime, euro, pill } from './evidence.js';
import { identifyOperator, tasksFor, requestDraft, draftMode, projectSources } from './request.js';
import { routeSummary } from './precheck.js';
import { previousOperators, changeHTML } from './operator-changes.js';
import { createAtlas } from './atlas.js';
let documents = null;
export function installDocuments(provider) {
  if (documents) throw Error('Anmeldeunterlagen bereits eingerichtet.');
  documents = Object.freeze(provider);
}

const $ = (id) => document.getElementById(id);
function download(name, text) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function synopsis(r, grid) {
  const { req, operator: o } = r;
  const { entry: profile, title, ambiguous, parallel } = procedureLead(r),
    date = r.upcoming[0]?.event;
  const profileStatus =
    r.areaNotice?.blocked ? 'Einzelfall prüfen' : r.holds.length && !r.held
      ? 'Reservierungsstopp prüfen'
      : parallel
        ? 'Bezug und Einspeisung getrennt'
        : ambiguous
          ? 'Wege abgleichen'
          : profile
            ? applicationLabel(profile)
            : 'Offen';
  const quote = r.quote;
  return `<section class="summary-block"><div class="summary-title"><strong>${h(projectLabel(req))}</strong><small>${h(LEVELS[req.level] || 'Ebene noch offen')}</small></div>
 <div class="summary-item"><span>Netzbetreiber</span><strong>${h(o?.name || 'Noch offen')}</strong>${o ? '<small>' + h(req.operatorBasis === 'directory' ? 'VNBdigital · Vorschlag' : 'Manuelle Auswahl') + '</small>' : ''}</div>
 <div class="summary-item"><span>Standortleistung</span><strong>Unbestätigt</strong></div>
 ${
   o
     ? `<div class="summary-item"><span>Verfahren</span><strong>${h(profileStatus)}</strong>
 <small>${h(title)}</small></div>`
     : ''
 }
 ${date ? `<div class="summary-item"><span>Nächster Termin</span><strong>${h(eventTime(date))}</strong><small>${h(date.label)}</small></div>` : ''}
 ${quote.lowVoltage ? '<div class="summary-item"><span>Baukostenzuschuss</span><strong>Rechenbeispiel in den Details</strong></div>' : ''}
 ${quote.study ? `<div class="summary-item"><span>BKZ-Beispiel · ${quote.study.year}</span><strong>${h(euro(quote.study.amount))}</strong><small>Steuerbasis offen · nur Baukostenzuschuss</small></div>` : ''}
 ${quote.net != null ? `<div class="summary-item"><span>BKZ-Beispiel</span><strong>${h(euro(quote.net))}</strong><small>${quote.status === 'provisional' ? 'Vorläufig · ' : ''}netto · nur Baukostenzuschuss</small></div>` : ''}
 ${o ? '<p class="' + (r.outOfArea || r.levelConflict || r.areaNotice?.blocked || (r.locality && !r.locality.canAddress) ? 'notice warn' : 'hint') + '">' + h(r.areaNotice?.blocked && r.message.startsWith(title + '. ') ? r.message.slice(title.length+2) : r.message) + '</p>' : ''}
 ${r.prechecks?.length ? '<div class="summary-item"><span>Vorabfrage</span><strong>' + h(routeSummary(r)) + '</strong></div>' : ''}
 <div class="summary-links"><button class="text-button" data-review-details>Verfahren, Kosten &amp; Regeln →</button></div>
 </section>`;
}
function checklistHTML(r, marked, grid) {
  const draft = draftMode(r);
  const sections = tasksFor(r);
  let count = 0,
    total = 0;
  const html = sections
    .map((section) => {
      const items = section.items
        .map((item) => {
          total++;
          const key = JSON.stringify([section.title, item]);
          if (marked.has(key)) count++;
          return `<label class="task"><input type="checkbox" data-task="${h(key)}" ${marked.has(key) ? 'checked' : ''}><span>${h(item)}</span></label>`;
        })
        .join('');
      return (
        '<details class="task-section"><summary>' + h(section.title) + '</summary>' + items + '</details>'
      );
    })
    .join('');
  const unclear =
    r.outOfArea ||
    r.levelConflict ||
    (r.locality && !r.locality.canAddress) ||
    (r.transfer && !r.transfer.canAddress) ||
    r.injection?.state === 'higher';
  return `<div class="prepare"><h3>${h(unclear ? 'Zuständigkeit offen' : r.operator?.name || 'Betreiber noch offen')}</h3>
 ${unclear ? '<p class="notice warn">' + h(r.message) + '</p>' : ''}
   ${r.routeGate && !unclear ? '<p class="notice warn">' + h(r.message) + '</p>' : ''}
  <p>${h(projectLabel(r.req))}</p><p class="hint">${h(r.project.attention)}</p>
 <button class="text-button" data-review-details>Prüfgrundlagen öffnen →</button>
 ${documents?.start(grid, r) || ''}
 ${documents?.terms?.start(grid,r) || ''}
 ${documents?.annual?.start(grid,r) || ''}
 <div class="row-title"><h3>Unterlagen &amp; Aufgaben</h3><span class="task-count" role="status">${count} / ${total}</span></div>
 <progress id="done-count" value="${count}" max="${total}" aria-label="Erledigte Prüfschritte"></progress>
 ${html}${sources(grid, projectSources(grid, r))}
 <button class="button primary" id="open-draft">${h(draft.button)}</button>
 <p class="hint">${h(draft.hint)}</p></div>`;
}
export function setupNetData({
  getCatalog,
  fields,
  getSite,
  getRequest,
  getState,
  locate,
  showView,
  toast,
  plannerUI,
  persistWorkspace,
  chooseState,
}) {
  const dialog = $('facts-dialog'),
    body = $('facts'),
    lookup = $('application-content');
  let grid = null,
    atlas = null,
    view = 'areas',
    request = null,
    inflight = null;
  const localKey = 'anschluss1.tasks.v1';
  let cache = {};
  try {
    const last = JSON.parse(projectStorage().getItem(localKey) || '{}');
    if (last && typeof last === 'object' && !Array.isArray(last)) cache = last;
  } catch {}
  let taskKey = '',
    marked = new Set();
  function keyFor(site, req) {
    return siteTaskKey(grid.meta.version, site, req);
  }
  function marks(entry) {
    if (!grid) return new Set();
    const key = keyFor(entry.site, entry.result.req);
    return key === taskKey ? new Set(marked) : new Set(Array.isArray(cache[key]) ? cache[key] : []);
  }
  function writeTasks() {
    try {
      cache[taskKey] = [...marked];
      cache = Object.fromEntries(Object.entries(cache).slice(-24));
      projectStorage().setItem(localKey, JSON.stringify(cache));
    } catch {
      toast('Häkchen nur in dieser Sitzung gespeichert.');
    }
  }
  function openDialog(title, html, assessment = null) {
    $('facts-heading').textContent = title;
    body.innerHTML = html;
    if (assessment) { bindHouse(body, assessment); bindLeipzig(body, assessment); bindStuttgart(body, assessment); }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function review() {
    if (!grid || !request) return;
    openDialog(request.operator?.name || 'Projektprüfung', assessmentHTML(grid, request), request);
    const unit = missingDrawUnit(request);
    const quote = body.querySelector('.quote');
    if (!unit || !quote) return;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'text-button';
    edit.dataset.editPaired = '';
    edit.textContent = 'Bezug in ' + unit + ' ergänzen →';
    edit.addEventListener('click', () => {
      dialog.close();
      plannerUI.setStep('project');
      const field = $('pairedPower');
      field.closest('details').open = true;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'center' });
    });
    quote.append(edit);
  }
  function forms(kind) {
    const worksheet = documents?.[kind];
    if (!worksheet) return;
    const site = getSite(),
      result = request;
    if (!grid || !site || !result) return;
    const key = keyFor(site, result.req),
      name = site.name,
      state = getState();
    function isCurrent() {
      try {
        const active = getSite();
        return (
          !document.documentElement.classList.contains('session-verifying') &&
          request === result &&
          !!active &&
          active.name === name &&
          getState() === state &&
          keyFor(active, getRequest()) === key
        );
      } catch {
        return false;
      }
    }
    const html = worksheet.content(grid, result, site);
    if (!html || !isCurrent()) {
      toast('Bitte Standort und Vorhaben erneut prüfen.');
      return;
    }
    openDialog(worksheet.title, html);
    worksheet.mount({ body, dialog, grid, result, site, isCurrent, locate, saveText: download });
  }
  function draft() {
    if (!grid || !request || !getSite()) return;
    const site = getSite(),
      mode = draftMode(request),
      day = request.day,
      text = requestDraft(request, site, grid);
    openDialog(
      mode.title,
      `
    <p>${mode.kind === 'list' ? h(mode.hint) : 'Platzhalter und Angaben prüfen.'} Änderungen im Text gelten für diesen Download.</p>
    <label for="draft-text">Entwurf zur Bearbeitung</label>
    <textarea id="draft-text" spellcheck="true" rows="17">${h(text)}</textarea>
    <div class="draft-actions"><button class="button primary" id="get-draft">Als Textdatei speichern</button>
    <button class="button" id="copy-draft">Text kopieren</button></div>
    <p id="draft-feedback" class="hint" role="status">Kein Versand. Für eine verbindliche Anfrage die offiziellen Formulare des Betreibers verwenden.</p>`,
    );
    $('get-draft').onclick = () => {
      if (!$('draft-text').value.trim()) {
        $('draft-feedback').textContent = 'Der Entwurf ist leer.';
        return;
      }
      download('Anschluss1-' + mode.filename + '-' + day + '.txt', $('draft-text').value);
      $('draft-feedback').textContent = 'Datei zum Speichern übergeben.';
    };
    $('copy-draft').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('draft-text').value);
        $('draft-feedback').textContent = 'Entwurf kopiert.';
      } catch {
        $('draft-text').select();
        $('draft-feedback').textContent =
          'Automatisches Kopieren ist blockiert. Der Text ist zum Kopieren markiert.';
      }
    };
  }
  function directory(results, level) {
    if (!grid || !getSite()) return;
    const changes = previousOperators(grid, results, level);
    if (changes.length) {
      // A stale directory link can route a complete application to the former operator.
      // Keep other matches visible, but never silently replace the user's selection.
      const target = document.createElement('div');
      target.innerHTML = changeHTML(grid, changes, 'directory');
      $('operator-results').append(target);
      return new Set(results.filter((row) => previousOperators(grid, [row], level).length));
    }
    const op = identifyOperator(grid, results, level);
    if (!op) return;
    const existing = getRequest().operator;
    if (existing && existing !== op.id) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'button';
      b.textContent = op.name + ' als Vorschlag übernehmen';
      b.onclick = () => {
        fields.changeOperator(op.id, 'directory');
        persistWorkspace();
        b.remove();
        refresh();
      };
      $('operator-results').append(b);
      return;
    }
    fields.changeOperator(op.id, 'directory');
    persistWorkspace();
    refresh();
  }
  function refresh() {
    const site = getSite();
    if (!site || !grid) {
      request = null;
      return;
    }
    try {
      const r = evaluateSite(grid, getRequest(), getState());
      request = r;
      taskKey = keyFor(site, r.req);
      marked = new Set(Array.isArray(cache[taskKey]) ? cache[taskKey] : []);
      $('review').innerHTML = synopsis(r, grid);
      $('dossier').innerHTML = checklistHTML(r, marked, grid);
    } catch (e) {
      request = null;
      $('review').innerHTML = '<p role="alert">' + h(e.message) + '</p>';
      $('dossier').replaceChildren();
    }
  }
  function apply(values, state, id = null, accepted = false) {
    const next = normalizeProject(candidateRequest(values, id));
    const previous = fields.snapshot();
    const removed = omittedLocalFacts(previous);
    if (previous.operator && previous.operator !== next.operator) removed.unshift('Betreiberauswahl');
    if (!accepted && removed.length) {
      openDialog(
        'Szenario übernehmen?',
        '<div class="reading"><p>' +
          h(projectLabel(next)) +
          '</p><p>Diese Angaben des bisherigen Standorts werden ersetzt oder zurückgesetzt</p><ul>' +
          removed.map((v) => '<li>' + h(v) + '</li>').join('') +
          '</ul><button id="keep-plan" class="button" type="button">Bisherige Angaben behalten</button> <button id="replace-plan" class="text-button" type="button">Szenario übernehmen</button></div>',
      );
      $('keep-plan').onclick = () => dialog.close();
      $('replace-plan').onclick = () => apply(values, state, id, true);
      $('keep-plan').focus();
      return;
    }
    fields.restore(next);
    if (dialog.open) dialog.close();
    showView('plan');
    if (getSite()) {
      plannerUI.setStep('project', { focus: true });
      document.dispatchEvent(new CustomEvent('planning:change'));
      toast('Szenario für den gewählten Standort übernommen. Angaben und Zuständigkeit abgleichen.');
    } else {
      persistWorkspace();
      plannerUI.setStep('location', { focus: true });
      if (state && $('state-filter').options.length > 1) chooseState(state);
      toast('Projektwerte übernommen. Als Nächstes einen Standort wählen.');
    }
  }
  function onAction({ operator, procedure, scenario, apply: use, error }) {
    if (error) return toast(error);
    try {
      if (use) return apply(scenario.values, scenario.state);
      const op = grid.operators.find((x) => x.id === operator);
      if (!op) return;
      const values = procedure ? getRequest() : scenario.values;
      const r = evaluate(grid, candidateRequest(values, operator), new Date(), {
        state: procedure ? getState() || null : scenario.state || null,
      });
      if (procedure) {
        const x = r.procedures.find((q) => q.profile.id === procedure);
        openDialog(
          op.name,
          `<div class="reading"><p class="hint">Abgleich mit Ihren Planerwerten · ${h(projectLabel(r.req))} · ${h(LEVELS[r.req.level] || 'Ebene noch offen')}</p>${procedureHTML(grid, x, operator)}</div>`,
        );
      } else {
        openDialog(
          op.name,
          '<button class="button" type="button" id="adopt-op">Als Szenario im Planer öffnen →</button>' +
            assessmentHTML(grid, r),r,
        );
        $('adopt-op').onclick = () => apply(values, scenario.state, operator);
      }
    } catch (e) {
      toast(e.message);
    }
  }
  function open(tab) {
    if (tab) view = tab;
    if (atlas) atlas.open(tab);
    else if (!inflight) load();
  }
  function load() {
    const target = $('atlas-view');
    const message = '<p class="notice" role="status">Geprüfte Netzdaten werden geladen …</p>';
    target.innerHTML = message;
    $('review').innerHTML = message;
    inflight = getCatalog()
      .then((data) => {
        grid = data;
        fields.attach(grid);
        atlas = createAtlas({ root: target, getRequest, getState, onAction, data: grid });
        refresh();
        if (!target.hidden) atlas.open(view);
      })
      .catch(() => {
        const msg =
          '<div role="alert">Netzdaten konnten nicht geprüft werden. Die Standortkarte bleibt separat verfügbar.</div><button class="button" data-retry-grid>Erneut laden</button>';
        $('review').innerHTML = msg;
        target.innerHTML = msg;
        $('dossier').innerHTML = msg;
      })
      .finally(() => {
        inflight = null;
      });
  }
  document.addEventListener('planner:step', (e) => {
    if (e.detail === 'results') $('review').after(lookup);
    if (e.detail === 'application') $('dossier').after(lookup);
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-review-details]')) review();
    const market = e.target.closest('[data-project-market]');
    if (market) {
      dialog.close();
      showView('atlas', { market: market.dataset.projectMarket });
      $('bid-track')?.focus({ preventScroll: true });
    }
    if (e.target.closest('[data-market-return]')) {
      showView('plan');
      review();
    }
    if (e.target.closest('[data-open-papers]')) forms('technical');
    if (e.target.closest('[data-open-terms]')) forms('terms');
    if (e.target.closest('[data-open-annual]')) forms('annual');
    if (e.target.closest('[data-main-papers]')) forms('forecast');
    if (e.target.closest('[data-open-scores]')) forms('evidence');
    if (e.target.closest('[data-battery-portal]')) forms('battery');
    if (e.target.closest('[data-ed-battery]')) forms('edis');
    if (e.target.closest('[data-dus-start]')) forms('balance');
    if (e.target.closest('[data-plan-ramp]')) forms('ramp');
    const edit = e.target.closest('[data-edit-duration],[data-edit-total],[data-edit-spec]');
    if (edit) {
      const fieldId = edit.hasAttribute('data-edit-total')
        ? 'aggregate'
        : edit.hasAttribute('data-edit-duration')
          ? 'duration'
          : edit.dataset.editSpec;
      if (
        ![
          'aggregate',
          'duration',
          'combined',
          'storage',
          'ratedPower',
          'feedPower',
          'pairedPower',
          'level',
        ].includes(fieldId)
      )
        return;
      const field = $(fieldId);
      if (!field || field.closest('[data-row][hidden]')) return;
      plannerUI.setStep('project');
      const group = field.closest('details');
      if (group) group.open = true;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'center' });
    }
    if (e.target.closest('#open-draft')) draft();
    if (e.target.closest('[data-retry-grid]') && !inflight) load();
  });
  $('dossier').addEventListener('change', (e) => {
    const t = e.target;
    if (!t.matches('[data-task]')) return;
    if (t.checked) marked.add(t.dataset.task);
    else marked.delete(t.dataset.task);
    writeTasks();
    const progress = $('done-count');
    progress.value = $('dossier').querySelectorAll('[data-task]:checked').length;
    $('dossier').querySelector('.task-count').textContent = progress.value + ' / ' + progress.max;
  });
  document.addEventListener('planner:site', () => {
    if (!getSite()) request = null;
  });
  function clear() {
    documents?.replies?.clear();
    cache = {};
    marked.clear();
    request = null;
    try {
      projectStorage().removeItem(localKey);
    } catch {
      toast('Häkchen konnten nicht aus dem Browserspeicher entfernt werden.');
    }
    body.replaceChildren();
  }
  load();
  return {
    open,
    refresh,
    clear,
    directory,
    review,
    inspect: (titleEntry) => {
      if (grid) openDialog(titleEntry.site.name || 'Standort', assessmentHTML(grid, titleEntry.result), titleEntry.result);
    },
    marks,
    comparison(root, entries, version) {
      documents?.replies?.attach({ root, entries, version, body, dialog, openDialog });
    },
    forgetSite(id) {
      documents?.replies?.forget(id);
    },
    getGrid: () => grid,
  };
}
