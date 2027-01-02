import { convert, powerAt, validDay } from './power.js';
// A first feasibility response is neither a queue position nor a reservation.
// Never add up the periods or start a countdown from the request date.
export function stageAvailability(grid, p, fit, day) {
  if (!p.readiness || fit.fit === 'outside') return;
  const keys = [p.entryLink, ...(p.forms ?? [])];
  if (
    keys.length < 2 ||
    keys.some((k) => {
      const s = grid.sources[k];
      return (
        !s ||
        s.policy !== 'external' ||
        !validDay(s.checked) ||
        s.checked > day ||
        !validDay(s.reviewOn) ||
        s.reviewOn <= day
      );
    })
  ) {
    fit.fit = 'clarify';
    fit.missing.push(
      'Aktuellen Portalzugang und akzeptierte Fassung der Formulare mit WEMAG Netz bestätigen.',
    );
  }
}
export function filingConditions(p, q, reasons, missing) {
  if (!p.readiness || !p.readiness.projects[q.project]) return;
  const rated = convert(q.ratedPower, q.ratedUnit, 'kW'),
    feed = powerAt(q, 'kW', 'additional', 'feed');
  if (
    q.combined === 'yes' ||
    (q.project !== 'storage' && (['green', 'grid'].includes(q.storage) || q.energyMWh > 0))
  )
    missing.push(
      'Bei gemeinsamem Netzpunkt die Nachweise für die beteiligten Anlagen mit WEMAG Netz abstimmen.',
    );
  if (feed != null && rated != null && feed > rated)
    missing.push(
      'Die neue Einspeisung ist höher als die Nennleistung der Einzelanlage. Zusätzliche Erzeugung und die Leistungsangaben prüfen.',
    );
  if (q.direction === 'both')
    reasons.push(
      'Das Stufenverfahren betrifft die Einspeisung. Der Netzbezug muss gesondert bestätigt werden.',
    );
}
export function selectStages(p, q, ready) {
  if (!p.readiness) return p;
  const table = p.readiness.projects[q.project];
  if (!ready || !table || !p.levels.includes(q.level))
    return { ...p, forms: [], formGuide: [], activeStages: null };
  const periods = table.months.map((months, i) => ({
    stage: i + 1,
    months,
    term: months == null ? 'Dauerhaft mit Nachweisen' : months + ' Monate',
    permit: table.permit[i],
    exempt: table.exempt[i],
  }));
  const activeStages = {
    label: table.label,
    source: p.readiness.source,
    asset: p.readiness.asset,
    note: table.note,
    periods,
  };
  return { ...p, activeStages };
}
export function stageList(x) {
  if (x?.blocked || x?.fit !== 'possible' || x?.phase !== 'guide' || !x.proof?.current) return null;
  return x.profile.activeStages ?? null;
}
export function firstStageNotes(x) {
  const data = stageList(x);
  if (!data) return [];
  const first = data.periods[0];
  return [
    'Erstanfrage oder Reservierung festlegen. Nach einer reinen Tagesaussage ist für die Reservierung eine neue Anfrage nötig.',
    'Nur bei Reservierung und Genehmigungspflicht · ' + first.permit,
    'Nur bei Reservierung ohne Genehmigungspflicht · ' + first.exempt,
    'Bei Reservierung · Verknüpfungspunkt annehmen und nächste Frist aus der Bestätigung notieren.',
  ];
}
export function reservationNotes(x) {
  const data = stageList(x);
  if (!data) return [];
  return [
    data.label + ' · Reservierung der Einspeisung',
    'Genehmigungspflicht zuerst klären. Die Zeiträume gelten je Stufe. Die Betreiberbestätigung bestimmt den Termin im Einzelfall.',
    ...data.periods.flatMap((s) => [
      'Stufe ' + s.stage + ' · ' + s.term,
      'Mit Genehmigungspflicht · ' + s.permit,
      'Ohne Genehmigungspflicht · ' + s.exempt,
    ]),
    'Für die dauerhafte Reservierung auch die Belege der Stufen 1 bis 3 einreichen. Nachweise der Errichtungsplanung fristgerecht nachreichen.',
    data.note,
  ];
}
