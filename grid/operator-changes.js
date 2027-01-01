// A registered actor may have handed over a particular area while staying active elsewhere.
// No assignment to a parcel is derived from these published changes.
import { escapeHTML as h } from './markup.js';
import { planningDay } from './power.js';
import { formatDay } from './project.js';
import { regionNames } from './regions.js';
import { evidenceAt } from './decision.js';
import { levelsText, sources } from './evidence.js';
import { areaKey } from './territories.js';

const cache = new WeakMap();
export function changeIndex(grid) {
  if (!grid.transfers?.length) return [];
  let rows = cache.get(grid);
  if (!rows) {
    const actors = new Map(grid.actors.map((x) => [x.id, x]));
    rows = grid.transfers
      .map((change) => {
        const before = actors.get(change.before),
          after = actors.get(change.after);
        const profile = grid.operators.find((o) => o.mastr === change.after);
        if (!before?.name || !after?.name) return null;
        const keywords = [
          ...change.places,
          ...change.formerNames,
          change.area,
          before.name,
          after.name,
          before.id,
          after.id,
        ].map(areaKey);
        return { change, before, after, profile, keywords };
      })
      .filter(Boolean);
    cache.set(grid, rows);
  }
  return rows;
}
export function changeAt(grid, row, now = new Date(), level = 'auto') {
  const day = planningDay(now);
  const proof = evidenceAt(row.change.sources, grid, day);
  const future = row.change.effective > day;
  const levels = row.change.documentedLevels;
  const conflict = level === 'ehv' || (level !== 'auto' && levels.length > 0 && !levels.includes(level));
  const usable = !future && !conflict && proof.current;
  return { ...row, proof, future, conflict, usable };
}

export function changeMatches(grid, query = '', state = '', level = 'auto', now = new Date()) {
  const parts = String(query ?? '')
    .trim()
    .split(/[\s-]+/)
    .map(areaKey)
    .filter(Boolean);
  if (!parts.some((p) => p.length >= 3)) return [];
  return changeIndex(grid)
    .filter(
      (row) =>
        (!state || state === row.change.state) &&
        parts.every((p) => row.keywords.some((k) => k.includes(p))),
    )
    .map((row) => changeAt(grid, row, now, level));
}

// Restrict stale-directory warnings to complete legal names. A partial place-name
// match or an operator based in the same town is insufficient.
const exactName = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('de-DE')
    .replace(/\s+/g, ' ');
export function previousOperators(grid, results, level, now = new Date()) {
  if (!Array.isArray(results) || !['lv', 'mv', 'hv'].includes(level)) return [];
  const names = new Set(results.map((r) => exactName(r?.name)).filter(Boolean));
  return changeIndex(grid)
    .filter(({ before, change }) =>
      [before.name, ...change.formerNames].some((name) => names.has(exactName(name))),
    )
    .map((row) => changeAt(grid, row, now, level))
    .filter((row) => !row.future);
}

export function changeHTML(grid, rows, origin = 'area') {
  if (!rows.length) return '';
  return (
    '<div class="grid-change-list">' +
    rows
      .map(({ change: x, before, after, proof, profile, conflict, future, usable }) => {
        const note = !proof.current
          ? 'Betreiberangaben zur erneuten Prüfung fällig.'
          : future
            ? 'Für diesen Zeitpunkt angekündigt.'
            : conflict
              ? 'Für die gewählte Ebene ist der Wechsel nicht belegt.'
              : 'Zuständigkeit am konkreten Netzpunkt bestätigen lassen.';
        return `<article class="grid-change">
    <div><small>${h(regionNames[x.state])} · ${h(x.area)}</small>
    <h3>Betreiberwechsel ${future ? 'zum' : 'ab'} ${h(formatDay(x.effective))}</h3>
    <p class="grid-new">${h(after.name)}</p><small>Bisher · ${h(before.name)}</small></div>
    <div><p>${h(note)}</p>
    <details class="evidence"><summary>Gebiet und Folgen für die Anmeldung</summary>
     <div class="reading">${x.places.length > 1 ? '<p>' + h(x.places.join(', ')) + '</p>' : ''}
     ${x.documentedLevels.length ? '<p>' + h(levelsText(x.documentedLevels)) + '</p>' : ''}
     <p>${h(x.impact)}</p><p>${h(x.limits)}</p>
     <small>MaStR · ${h(before.id)} → ${h(after.id)}</small></div>
    </details>
    ${sources(grid, x.sources)}
    ${origin === 'register' && usable && profile ? '<button type="button" class="text-button" data-actor-op="' + h(profile.id) + '">Verfahren von ' + h(profile.name) + ' →</button>' : ''}
    ${origin === 'area' && !profile ? '<small>Für den neuen Betreiber ist noch kein Verfahrensprofil hinterlegt.</small>' : ''}
    </div></article>`;
      })
      .join('') +
    '</div>'
  );
}
