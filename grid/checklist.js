import { directionsOf, number } from './project.js';
import { powerAt } from './power.js';

// The operator's checklist describes a paperwork range, not a limit to the grid.
// Use only the requested active power on each side of a bidirectional site.
export function checklistFor(r, check) {
  const d = r.operator?.checklistRange,
    req = r.req;
  if (!d || r.outOfArea || r.levelConflict || !['lv', 'mv', 'auto'].includes(req.level)) return null;
  const sources = [d.source],
    proof = check(sources);
  const review = (state, title, task, question) => ({
    state,
    title,
    task,
    question,
    blocked: true,
    sources,
    proof,
  });
  if (!proof.current)
    return review(
      'review',
      'Checkliste aktualisieren',
      'Aktuelle Leistungsbereiche und Anforderungen beim Netzbetreiber erfragen.',
      'Bitte bestätigen Sie den aktuellen Anmeldeweg für die vorgesehene Leistung.',
    );
  const dirs = directionsOf(req);
  const values = dirs.map((direction) => ({ direction, kw: powerAt(req, 'kW', 'total', direction) }));
  const names = (items) =>
    items.map((v) => (v.direction === 'draw' ? 'Bezug' : 'Einspeisung')).join(' und ');
  const above = values.filter((v) => v.kw !== null && v.kw > d.upperMW * 1000);
  const bound = number(d.upperMW) + ' MW';
  const pivot = number(d.transitionKW) + ' kW';
  if (above.length)
    return review(
      'larger',
      'Anfrage über ' + bound + ' klären',
      names(above) +
        ' über dem Bereich der veröffentlichten Checkliste. Zuständige Stelle, Netzebene und individuelle Unterlagen klären. Die freie Leistung ist unbekannt.',
      'Welches Verfahren und welche Nachweise gelten oberhalb der in der Checkliste beschriebenen ' +
        bound +
        '?',
    );
  const unknown = values.filter((v) => v.kw === null);
  if (unknown.length)
    return review(
      'power',
      'Wirkleistung für ' + names(unknown) + ' ergänzen',
      'Für die Einordnung die gesamte Wirkleistung je Richtung in kW oder MW ermitteln. Die Checkliste beschreibt Mittelspannung bis ' +
        bound +
        '.',
      'Bitte bestätigen Sie die maßgebliche Wirkleistung je Richtung und die zutreffende Checkliste.',
    );
  const peak = Math.max(...values.map((v) => v.kw));
  if (
    req.level === 'auto' ||
    peak === d.transitionKW ||
    (req.level === 'lv' && peak > d.transitionKW) ||
    (req.level === 'mv' && peak < d.transitionKW)
  )
    return review(
      'level',
      'Spannungsebene abstimmen',
      'Rund ' +
        pivot +
        ' dienen nur der Orientierung zwischen Nieder- und Mittelspannung. Richtige Ebene und Formulare vorab bestätigen lassen.',
      'Welche Anschlussebene und welche Unterlagen sind für unseren Bedarf erforderlich?',
    );
  return null;
}
