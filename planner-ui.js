// Presentation state only: project data and calculations remain in app.js.
export function setupPlannerUI({ map, getSite, getSearchLevel, validate, fitHome }) {
  const $ = (id) => document.getElementById(id),
    workspace = $('workspace'),
    sidebar = document.querySelector('.sidebar');
  const mobile = matchMedia('(max-width: 760px)');
  let step = 'location',
    height = 'middle',
    drag = null,
    suppressClick = false;
  const titles = {
    location: 'Standort wählen',
    project: 'Vorhaben beschreiben',
    results: 'Anschlussmöglichkeiten',
    application: 'Anmeldung vorbereiten',
  };
  document.querySelector('.results-section').dataset.plannerPanel = 'results';
  document.querySelector('.local-save').before(document.querySelector('.results-section'));
  const actionBar = $('planner-action');
  const actions = {
    location: $('continue-project'),
    project: $('analyze'),
    results: $('continue-application'),
  };
  actionBar.append(...Object.values(actions));
  const panels = () => document.querySelectorAll('[data-planner-panel]');
  function resizeMap(home = false) {
    requestAnimationFrame(() => {
      if (!map.getContainer().clientHeight || workspace.hidden) return;
      map.invalidateSize({ pan: true, animate: false });
      if (home) fitHome();
    });
  }
  new ResizeObserver(() => resizeMap()).observe(map.getContainer());
  function setHeight(value) {
    height = value;
    sidebar.dataset.sheet = value;
    document.querySelector('.main-surface').inert = mobile.matches && value === 'expanded';
    resizeMap(mobile.matches && value !== 'expanded');
    const collapsed = mobile.matches && value === 'collapsed';
    for (const el of [
      document.querySelector('.planner-steps'),
      $('planner-content'),
      actionBar,
      $('show-map'),
    ]) {
      el.inert = collapsed;
    }
    $('sheet-toggle').setAttribute('aria-expanded', String(!collapsed));
    $('sheet-toggle').setAttribute(
      'aria-label',
      value === 'expanded' ? 'Eingabemaske verkleinern' : 'Eingabemaske vergrößern',
    );
  }
  function focusPanel() {
    const heading = sidebar.querySelector('[data-planner-panel]:not([hidden]) :is(h1,h2)');
    heading?.focus({ preventScroll: true });
  }
  function setStep(value, { focus = false } = {}) {
    if (value !== 'location' && !getSite()) return;
    if (['results', 'application'].includes(value) && !validate()) {
      setStep('project', { focus: true });
      $('project-errors').hidden = false;
      if (!$('project-errors').textContent)
        $('project-errors').textContent = 'Bitte prüfen Sie die Eingaben.';
      const error = $('project-fields').querySelector('[aria-errormessage="project-errors"]');
      if (error) {
        error.focus({ preventScroll: true });
        error.closest('[data-row]').scrollIntoView({ block: 'center' });
      } else $('project-errors').scrollIntoView({ block: 'center' });
      return;
    }
    step = value;
    Object.entries(actions).forEach(([name, button]) => {
      button.hidden = name !== step;
    });
    actionBar.hidden = !actions[step];
    panels().forEach((p) => (p.hidden = p.dataset.plannerPanel !== value));
    document.querySelectorAll('[data-planner-step]').forEach((b) => {
      const active = b.dataset.plannerStep === value;
      b.classList.toggle('active', active);
      b.classList.toggle(
        'complete',
        Object.keys(titles).indexOf(b.dataset.plannerStep) < Object.keys(titles).indexOf(value),
      );
      if (active) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    $('sheet-title').textContent = titles[value];
    $('planner-content').scrollTop = 0;
    workspace.classList.remove('sidebar-collapsed');
    sidebar.inert = false;
    $('sidebar-toggle').setAttribute('aria-expanded', 'true');
    $('sidebar-toggle').title = 'Planung ausblenden';
    $('sidebar-toggle').setAttribute('aria-label', 'Planung ausblenden');
    if (mobile.matches) setHeight(value === 'location' ? 'middle' : 'expanded');
    if (focus) focusPanel();
    document.dispatchEvent(new CustomEvent('planner:step', { detail: value }));
    resizeMap();
  }
  function update() {
    const hasSite = !!getSite();
    document
      .querySelectorAll('[data-planner-step]')
      .forEach((b) => (b.disabled = b.dataset.plannerStep !== 'location' && !hasSite));
    $('continue-project').disabled = !hasSite;
    $('selected-site').hidden = !hasSite;
    $('no-location').hidden =
      hasSite ||
      document.body.classList.contains('parcel-selecting') ||
      $('draw-mode').classList.contains('selected');
    if (!hasSite && step !== 'location') setStep('location');
    $('project-site').textContent = hasSite
      ? getSite().name || `${getSite().lat.toFixed(5)}, ${getSite().lon.toFixed(5)}`
      : 'Noch kein Standort gewählt';
    const filter = $('voltage-filter');
    $('visible-voltage').textContent = `Karte: ${filter.selectedOptions[0].textContent}`;
    $('search-voltage').textContent = `Anschlusssuche: ${getSearchLevel()}`;
  }
  document
    .querySelectorAll('[data-planner-step]')
    .forEach((b) => b.addEventListener('click', () => setStep(b.dataset.plannerStep, { focus: true })));
  $('continue-project').onclick = () => setStep('project', { focus: true });
  $('back-location').onclick = () => setStep('location', { focus: true });
  $('back-results').onclick = () => setStep('results', { focus: true });
  $('back-project').onclick = () => setStep('project', { focus: true });
  $('continue-application').onclick = () => setStep('application', { focus: true });
  $('analyze').addEventListener('click', () => {
    if (getSite()) setStep('results', { focus: true });
  });
  $('sidebar-toggle').onclick = () => {
    const collapsed = workspace.classList.toggle('sidebar-collapsed');
    $('sidebar-toggle').setAttribute('aria-expanded', String(!collapsed));
    $('sidebar-toggle').title = collapsed ? 'Planung öffnen' : 'Planung ausblenden';
    $('sidebar-toggle').setAttribute('aria-label', $('sidebar-toggle').title);
    sidebar.inert = collapsed;
    resizeMap();
  };
  $('sheet-toggle').onclick = () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    setHeight(height === 'expanded' ? 'middle' : height === 'collapsed' ? 'middle' : 'expanded');
  };
  $('sheet-toggle').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      setHeight(e.key === 'ArrowUp' ? 'expanded' : 'collapsed');
    }
  });
  $('sheet-toggle').addEventListener('pointerdown', (e) => {
    if (!mobile.matches) return;
    drag = { y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  });
  $('sheet-toggle').addEventListener('pointerup', (e) => {
    if (!drag) return;
    const delta = e.clientY - drag.y;
    drag = null;
    if (Math.abs(delta) > 35) {
      e.preventDefault();
      suppressClick = true;
      setHeight(delta < 0 ? 'expanded' : 'collapsed');
    }
  });
  $('sheet-toggle').addEventListener('pointercancel', () => (drag = null));
  function showMap() {
    if (mobile.matches) setHeight('collapsed');
    else {
      workspace.classList.add('sidebar-collapsed');
      sidebar.inert = true;
      $('sidebar-toggle').title = 'Planung öffnen';
      $('sidebar-toggle').setAttribute('aria-label', 'Planung öffnen');
      $('sidebar-toggle').setAttribute('aria-expanded', 'false');
      resizeMap();
    }
    map.getContainer().focus({ preventScroll: true });
  }
  $('show-map').onclick = showMap;
  document.querySelectorAll('.map-info,.map-filters').forEach((x) =>
    x.addEventListener('toggle', () => {
      if (x.open && mobile.matches) setHeight('collapsed');
    }),
  );
  $('search').addEventListener('focus', () => {
    if (mobile.matches) setHeight('expanded');
  });
  for (const id of ['point-mode', 'draw-mode']) {
    const button = $(id);
    new MutationObserver(() =>
      button.setAttribute('aria-pressed', String(button.classList.contains('selected'))),
    ).observe(button, { attributes: true, attributeFilter: ['class'] });
  }
  // Replace scrolling between distant mobile sections with a persistent sheet.
  document.querySelector('#parcel-selection [data-map]').onclick = showMap;
  $('parcel-selection-back').onclick = () => {
    sidebar.inert = false;
    setStep('location');
    setHeight('expanded');
    $('parcel-selection').scrollIntoView({ block: 'nearest' });
  };
  for (const id of ['point-mode', 'draw-mode', 'parcel-mode'])
    $(id).addEventListener('click', () => {
      if (mobile.matches && !(id === 'parcel-mode' && $(id).getAttribute('aria-pressed') === 'false'))
        showMap();
    });
  const parcelObserver = new MutationObserver(() => {
    if (!mobile.matches || $('parcel-selection').hidden) return;
    if (document.querySelector('#parcel-selection .parcel-result')) setHeight('middle');
  });
  parcelObserver.observe(document.querySelector('#parcel-selection [data-results]'), { childList: true });
  $('location-summary').addEventListener('click', () => {
    if (getSite()) {
      map.setView([getSite().lat, getSite().lon], 17);
      if (mobile.matches) showMap();
    }
  });
  for (const id of ['voltage-filter', 'power', 'unit', 'level']) $(id).addEventListener('change', update);
  document.addEventListener('planner:site', () => {
    update();
    if (mobile.matches && step === 'location' && !document.body.classList.contains('parcel-selecting'))
      setHeight('middle');
  });
  mobile.addEventListener('change', () => {
    workspace.classList.remove('sidebar-collapsed');
    sidebar.inert = false;
    $('sidebar-toggle').setAttribute('aria-expanded', 'true');
    setHeight(mobile.matches && step !== 'location' ? 'expanded' : 'middle');
    resizeMap(true);
  });
  setHeight('middle');
  setStep('location');
  update();
  return { setStep, update, showMap, setHeight };
}
