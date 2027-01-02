import { validDay } from './power.js';
import { number } from './project.js';
import { escapeHTML as h } from './markup.js';

// These are operator descriptions of individual stages. Never add them together.
const START = {
  signedReceived: 'Ab Eingang des gegengezeichneten Angebots beim Betreiber',
  project: 'Ab Projektstart beim Betreiber',
  opening: 'Ab freigegebenem Beginn',
  closing: 'Ab Ende des Antragsfensters',
  allocation: 'Nach Zuteilung',
  receipt: 'Ab Antragseingang',
  studyIssued: 'Ab Angebot der Kostenstudie',
  connectionIssued: 'Ab verbindlichem Anschlussangebot',
  complete: 'Ab Eingang vollständiger Unterlagen',
  offer: 'Ab Datum des schriftlichen Angebots',
};
const SEQUENCE = [
  'application',
  'missing',
  'connectionPoint',
  'connectionOffer',
  'allocation',
  'offer',
  'acceptance',
  'rough',
  'processing',
  'construction',
  'commission',
];
const UNITS = { businessDays: 'Arbeitstage', workingDays: 'Werktage', weeks: 'Wochen', months: 'Monate', years: 'Jahre' };
const QUALITY = { about: 'ca. ', within: 'max. ', window: '', validity: '', orMore: '' };
function timeLabel(record) {
  return (
    QUALITY[record.qualifier] +
    number(record.value, 1) +
    ' ' +
    UNITS[record.unit] +
    (record.qualifier === 'orMore' ? ' oder länger' : '')
  );
}

// The earliest year given within an earlier cycle is a reason to ask, not a hard lower bound.
function startOutlook(result, check) {
  const { operator, req, applicable, day } = result;
  if (
    req.change !== 'new' ||
    req.level !== 'ehv' ||
    req.direction === 'feed' ||
    req.project === 'mixed' ||
    ['generation', 'solar', 'wind'].includes(req.project) ||
    (req.project === 'storage' && (req.storage !== 'grid' || req.combined === 'yes'))
  )
    return null;
  const prior = applicable.find(
    (p) =>
      p.fit === 'possible' &&
      p.profile.startOutlook?.operator === operator.id &&
      p.profile.method === 'maturity' &&
      p.profile.status === 'follow-up',
  );
  const tip = prior?.profile.startOutlook;
  if (
    !tip ||
    tip.status !== 'indicative' ||
    !Number.isInteger(tip.startYear) ||
    day.slice(0, 4) >= String(tip.startYear) ||
    !check([tip.source, ...prior.profile.sources]).current
  )
    return null;
  return tip;
}
const index = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

// Quarter precision prevents a hypothetical target becoming a hard filing deadline.
export function startQuarter(target, months, today) {
  if (
    !validDay(target) ||
    !validDay(today) ||
    target < today ||
    !Number.isSafeInteger(months) ||
    months < 1 ||
    months > 600
  )
    return null;
  const start = Math.floor((index(target) - months) / 3);
  const current = Math.floor(index(today) / 3);
  return {
    label: 'Q' + ((start % 4) + 1) + ' ' + Math.floor(start / 4),
    period: start < current ? 'past' : start === current ? 'now' : 'future',
  };
}
export function timePlan(grid, result, check) {
  const { operator, req, applicable, day } = result;
  if (!operator || result.levelConflict || result.outOfArea || req.level === 'auto') return null;
  const rows = [],
    due = new Set();
  for (const entry of grid.durations ?? []) {
    if (entry.operator !== operator.id || !entry.levels.includes(req.level)) continue;
    const process = entry.process
      ? applicable.find((p) => p.profile.id === entry.process && p.fit === 'possible')
      : null;
    if (entry.process && (!process || ['closed', 'hold', 'follow', 'undated'].includes(process.phase)))
      continue;
    // An upstream intake still to clarify must not start a local countdown.
    if (process?.intakeDependent) continue;
    const proof = check([...entry.sources, ...(process?.profile.sources ?? [])]);
    if (!proof.current) {
      entry.sources.forEach((s) => due.add(s));
      continue;
    }
    const months =
      entry.stage === 'commission' ? (entry.unit === 'years' ? entry.value * 12 : entry.value) : null;
    rows.push({
      entry,
      months,
      amount: timeLabel(entry),
      start: START[entry.anchor],
      tentative: process?.phase === 'tentative',
      back: months ? startQuarter(req.targetDate, months, day) : null,
    });
  }
  if (!rows.length && !due.size) return null;
  // Two distinct contracts may both have an acceptance period. Do not rely on catalogue ID order.
  const offerStep = (r) => ({ studyIssued: 1, connectionIssued: 2 })[r.entry.anchor] ?? 0;
  rows.sort(
    (a, b) =>
      SEQUENCE.indexOf(a.entry.stage) - SEQUENCE.indexOf(b.entry.stage) ||
      offerStep(a) - offerStep(b) ||
      a.months - b.months,
  );
  const build = rows.filter((r) => r.months);
  const elapsed = build.some((r) => r.back?.period === 'past');
  const outlook = build.length ? startOutlook(result, check) : null;
  const beforeOutlook = outlook
    ? build
        .filter((r) => r.back && Math.floor((index(req.targetDate) - r.months) / 12) < outlook.startYear)
        .map((r) => r.entry.id)
    : [];
  const rough = rows.some((r) => r.entry.stage === 'rough');
  const reference = build.length
    ? 'Bauvariante, Grundstücksbedarf und tatsächlichen Projektstart beim Netzbetreiber klären.'
    : rough
      ? 'Antragseingang und Dauer bis zur Grobplanung bestätigen lassen. Weitere Schritte gesondert abstimmen.'
      : 'Zeitpunkt für Baubeginn und Inbetriebnahme getrennt beim Betreiber erfragen.';
  const task = due.size
    ? 'Zeitangaben vor der Terminplanung beim Betreiber aktualisieren.'
    : elapsed
      ? 'Für mindestens eine Ausbauvariante liegt der errechnete Projektstart in der Vergangenheit. Projektstand und Zieltermin abgleichen.'
      : beforeOutlook.length
        ? 'Der errechnete Projektstart liegt für mindestens eine Ausbauvariante vor dem Betreiberhinweis. Konzeptphase und Zieltermin aktuell bestätigen lassen.'
        : reference;
  const overview = !build.length
    ? ''
    : build.length === 1
      ? build[0].amount
      : build.every((r) => r.entry.unit === build[0].entry.unit)
        ? 'ca. ' +
          number(build[0].entry.value, 1) +
          ' bis ' +
          number(build.at(-1).entry.value, 1) +
          ' ' +
          UNITS[build.at(-1).entry.unit]
        : 'ca. ' + number(build[0].months) + ' bis ' + number(build.at(-1).months) + ' Monate';
  return {
    rows,
    build: build.length,
    overview,
    task,
    elapsed,
    rough,
    outlook,
    beforeOutlook,
    due: [...due],
    tentative: rows.some((r) => r.tentative),
    sources: [
      ...new Set([...rows.flatMap((r) => r.entry.sources), ...(outlook ? [outlook.source] : []), ...due]),
    ],
  };
}

export function timingQuestion(plan) {
  if (!plan) return '';
  if (plan.rows?.some((r) => r.entry.stage === 'connectionPoint'))
    return 'Welche Unterlagen müssen für die Stellungnahme zum Netzpunkt und später für das Angebot jeweils vollständig vorliegen? Bitte nennen Sie die beiden Startzeitpunkte.';
  if (plan.rows?.some((r) => r.entry.anchor === 'signedReceived'))
    return 'Wann ist das gegengezeichnete Angebot bei Ihnen eingegangen? Welche Vorleistungen sind nötig und ab wann ist die Inbetriebsetzung möglich?';
  if (plan.rows?.some((r) => r.entry.anchor === 'studyIssued'))
    return 'Ab welchem Datum gelten die getrennten Bindefristen für die Studie und das Anschlussangebot? Wie wird die Reservierungsgebühr angerechnet?';
  if (plan.rough)
    return 'Ab wann gilt unser Antrag als eingegangen? Welche Unterlagen benötigen Sie für die Grobplanung und wann können Sie Netzpunkt, Ausbaubedarf und Kosten benennen?';
  if (plan.outlook)
    return (
      'Gilt der Hinweis aus der ersten Vergaberunde zum voraussichtlichen Projektstart erst ab ' +
      plan.outlook.startYear +
      ' auch für unser Vorhaben? Welche Ausbauvariante ist nötig und wann können die Konzeptphase und der Betrieb jeweils beginnen?'
    );
  if (plan.build)
    return 'Welche Ausbauvariante und welche Flächen wären erforderlich? Wann kann die Konzeptphase beginnen und welche Vorlaufzeit ist bis dahin einzuplanen? Wann wäre die Inbetriebnahme realistisch?';
  return 'Welche Fristen gelten aktuell für die einzelnen Bearbeitungsschritte und wann wäre danach eine tatsächliche Inbetriebnahme möglich?';
}

export function timingHTML(plan, cite) {
  if (!plan) return '';
  const reverse = plan.rows.some((r) => r.back);
  const lead = plan.build
    ? 'Die Bauvarianten sind Alternativen. Die Zeit bis zur Inbetriebnahme läuft ab der Konzeptphase beim Betreiber. Antragsprüfung und Vorbereitung kommen hinzu.'
    : plan.tentative
      ? 'Die Runde ist noch in Vorbereitung. Maßgeblich sind die endgültigen Unterlagen.'
      : 'Die Angaben beziehen sich auf die jeweilige Verfahrensstufe.';
  const body = plan.rows
    .map(({ entry, amount, start, back }) => {
      const flag =
        back?.period === 'past'
          ? ' · bereits verstrichen'
          : back?.period === 'now'
            ? ' · laufendes Quartal'
            : '';
      return (
        '<li><div><strong>' +
        h(entry.title) +
        '</strong><b>' +
        h(amount) +
        '</b></div><p>' +
        (back ? 'Rechnerischer Projektstart · <strong>' + h(back.label + flag) + '</strong>' : h(start)) +
        '</p><p>' +
        h(entry.note) +
        '</p>' +
        (plan.beforeOutlook?.includes(entry.id)
          ? '<p class="notice warn">Dieser Projektstart läge vor dem vom Betreiber genannten Jahr. Termin bestätigen lassen.</p>'
          : '') +
        '</li>'
      );
    })
    .join('');
  const note = reverse
    ? '<p>Die Quartale zeigen den aus Ihrem Wunschdatum zurückgerechneten ungefähren Projektstart. Sie sind keine Antragsfristen oder Zusagen.</p>'
    : '';
  return (
    '<div class="duration-plan">' +
    (plan.outlook
      ? '<p class="notice warn"><strong>Erste Vergaberunde · Projektstart voraussichtlich erst ab ' +
        h(plan.outlook.startYear) +
        '</strong><br>' +
        h(plan.outlook.note) +
        ' Ein Anschlusstermin ist damit nicht zugesagt.</p>'
      : '') +
    (body ? '<p>' + h(lead) + '</p>' + note + '<ol>' + body + '</ol>' : '') +
    (plan.due.length
      ? '<p>Prüftermin erreicht oder Quelle fehlt. Betroffene Zeitwerte bleiben bis zur Prüfung offen.</p>'
      : '') +
    cite(plan.sources) +
    '</div>'
  );
}
