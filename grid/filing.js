import { powerAt } from './power.js';
import { number } from './project.js';

// The precedence of two submissions by one applicant is unrelated to queue priority.
// The technical entry threshold and the units on the operator's form may differ.
export function filingCheck(profile, request) {
  const rule = profile.filing;
  if (
    !rule ||
    !['first', 'last'].includes(rule.precedence) ||
    !['project', 'plot'].includes(rule.scope) ||
    !['MW', 'MVA'].includes(rule.partialUnit) ||
    !profile.sources.includes(rule.source) ||
    (rule.totalUnit != null && !['MW', 'MVA'].includes(rule.totalUnit))
  )
    return null;
  const place = rule.scope === 'plot' ? 'dasselbe Grundstück' : 'dasselbe Vorhaben';
  const order = rule.precedence === 'first' ? 'erste' : 'letzte';
  const priority =
    'Bei mehreren Anfragen eines Antragstellers für ' +
    place +
    ' zählt der ' +
    order +
    ' Eingang.' +
    (rule.acrossAreas ? ' Das gilt auch bei Alternativen in mehreren Umspannwerksbereichen.' : '');
  const amount =
    rule.totalUnit && request.change === 'new' ? powerAt(request, rule.totalUnit, 'total') : null;
  const total = !rule.totalUnit
    ? null
    : amount
      ? 'Gewünschter Gesamtbezug laut Eingabe · ' +
        number(amount, 6) +
        ' ' +
        rule.totalUnit +
        '. Abgleich mit dem Formular erforderlich.'
      : request.change === 'increase'
        ? 'Gesamtleistung in ' +
          rule.totalUnit +
          ' für das Formular mit dem Betreiber abgrenzen. Bisherige Leistung und Zuwachs getrennt belegen.'
        : 'Für das Formular fehlt die Gesamtleistung in ' +
          rule.totalUnit +
          '. Als zweite Bezugsangabe ergänzen.';
  const partial =
    'Vorab entscheiden, ob eine Teilzuteilung infrage kommt. Nur dann die Mindestleistung in ' +
    rule.partialUnit +
    ' festlegen.';
  return {
    priority,
    total,
    partial,
    clause: rule.clause,
    source: rule.source,
    totalValue: amount,
    totalUnit: rule.totalUnit,
    partialUnit: rule.partialUnit,
  };
}

export function filingSteps(row) {
  const check = row.filing;
  if (!check || row.fit === 'outside') return [];
  if (!row.proof.current)
    return ['Aktuelle Bedingungen zu Mehrfachanfragen und Teilzuteilung bestätigen lassen.'];
  if (row.phase === 'follow' || row.phase === 'closed')
    return ['Bereits eingereichte Fassung und genannte Mindestleistung prüfen. ' + check.priority];
  return [check.priority, check.total, check.partial].filter(Boolean);
}

export function questionsForFiling(r) {
  if (
    r.outOfArea ||
    r.levelConflict ||
    r.transfer?.canAddress === false ||
    r.locality?.canAddress === false
  )
    return [];
  return [
    ...new Set(
      (r.applicable ?? []).flatMap((row) => {
        if (
          !row.filing ||
          row.blocked ||
          !row.proof.current ||
          row.fit !== 'possible' ||
          ['follow', 'closed', 'maintenance', 'hold'].includes(row.phase)
        )
          return [];
        const unit = row.filing.partialUnit;
        return [
          'Bitte bestätigen Sie den Weg für Korrekturen einer eingereichten Fassung und die Angabe der Mindestteilleistung in ' +
            unit +
            '. Mit dieser Voranfrage erklären wir keine Teilannahme.',
        ];
      }),
    ),
  ];
}
