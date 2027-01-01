import { number, formatDay } from './project.js';
import { powerAt, validDay } from './power.js';

// Exact arithmetic for the six decimal places accepted by the project form.
// The comparison unit is a microwatt. With the input bounds the largest
// intermediate value (10,000,000 m² × 280 × 10⁶) still fits a safe integer.
function display(micro) {
  const n = Math.abs(micro);
  if (n >= 1e12) return number(n / 1e12, 12) + ' MW';
  if (n >= 1e9) return number(n / 1e9, 9) + ' kW';
  return number(n / 1e6, 6) + ' W';
}

function scenario(label, factor, wind, amount, request) {
  const micro = wind ? amount * factor : amount * factor * 10;
  if (!Number.isSafeInteger(micro) || micro <= 0)
    throw Error('Bereich der Rechenhilfe für die Einspeisung prüfen.');
  const diff = request == null ? null : request - micro;
  return {
    label,
    factor,
    unit: wind ? 'W/m²' : '%',
    limitMW: micro / 1e12,
    value: display(micro),
    relation: diff == null ? 'unknown' : diff > 0 ? 'above' : diff < 0 ? 'below' : 'equal',
    gapMW: diff == null ? null : diff / 1e12,
    detail:
      diff == null
        ? 'Wirkleistung offen'
        : diff === 0
          ? 'Wunsch entspricht dem Rechenwert'
          : display(diff) + (diff > 0 ? ' darüber' : ' darunter'),
  };
}

function transition(req, rule, wind) {
  const c = rule.constraints;
  const early = (date, cutoff) => Boolean(date && date < cutoff);
  const award = early(req.awardBidDate, c.transitionBefore);
  const operated = early(req.operationDate, c.transitionBefore);
  const approved = wind && early(req.permitDate, c.permitBefore);
  const proof = [
    req.permitDate && 'Genehmigung ' + formatDay(req.permitDate),
    req.awardBidDate && 'Gebotstermin mit Zuschlag ' + formatDay(req.awardBidDate),
    req.operationDate && 'Inbetriebnahme ' + formatDay(req.operationDate),
  ].filter(Boolean);
  const anchor = formatDay(c.transitionBefore);
  const test = wind
    ? 'Genehmigung vor ' +
      formatDay(c.permitBefore) +
      ' und Zuschlag zum Gebotstermin oder Inbetriebnahme vor ' +
      anchor +
      ' prüfen.'
    : 'Gebotstermin mit wirksamem Zuschlag oder Inbetriebnahme vor ' + anchor + ' prüfen.';
  const uncertain = wind && operated && !approved;
  // Where readings of the conjunction in §8(1a) no.2 may differ, never assume either outcome.
  const indication = (award || operated) && (!wind || approved);
  const legacy = early(req.awardBidDate, '2027-01-01') || early(req.operationDate, '2027-01-01');
  const flags = legacy ? 'Zusätzlich das Übergangsrecht nach § 100 EEG klären.' : '';
  const label = indication
    ? 'Eine Übergangsausnahme ist nach Ihren Angaben möglich. Vor einer Begrenzung Belege prüfen.'
    : uncertain
      ? 'Frühe Inbetriebnahme ohne belegte frühe Genehmigung. § 8 Abs. 1a Nr. 2 im Einzelfall klären.'
      : req.targetDate && req.targetDate < c.transitionBefore
        ? 'Ihr Wunschtermin allein belegt keine Übergangsausnahme.'
        : 'Weitere Nachweise können die Anwendung ändern.';
  return { proof, test, indication, uncertain, legacy, note: [label, flags].filter(Boolean).join(' ') };
}

const areaNotes = {
  unknown: 'Ob bei der Ermittlung des Netzpunkts eine Ausweisung für diese Technik galt, ist offen.',
  limited:
    'Laut Eingabe bestand bei Ermittlung des Netzpunkts eine einschlägige Ausweisung und sie gilt noch.',
  expired: 'Laut Eingabe ist die Ausweisung abgelaufen. Danach gilt wieder der reguläre Maßstab.',
  ordinary: 'Laut Eingabe war bei Ermittlung des Netzpunkts keine einschlägige Ausweisung in Kraft.',
};
const header = 'Einspeisung am Netzpunkt · § 8 EEG';
export function assessFeed(req, rules) {
  if (!['solar', 'wind'].includes(req.project) || req.direction === 'draw') return null;
  const wind = req.project === 'wind';
  const main = wind ? 'eeg-wind' : 'eeg-pv';
  const ids = [main, 'enwg-limited', 'eeg-share', 'eeg-transition', 'eeg-limits-control'];
  const refs = ids.map((id) => rules.find((v) => v.rule.id === id));
  const sources = [...new Set(refs.flatMap((v) => v?.rule.sources ?? []))];
  const base = {
    header,
    sources,
    rows: [],
    active: null,
    history: null,
    basis: '',
    requested: '',
    note: '',
    areaNote: '',
    area: 'unknown',
    extra: '',
    task: '',
  };
  if (wind && req.windSite !== 'land')
    return {
      ...base,
      state: 'location',
      task:
        req.windSite === 'sea'
          ? 'Wind auf See erfordert eine gesonderte Prüfung. Die Rechenhilfe für Wind an Land ist hier nicht anwendbar.'
          : 'Im Projekt angeben, ob der Windpark an Land liegt.',
    };
  const c = refs[0]?.rule.constraints;
  if (
    refs.some((v) => !v?.proof.current || v.scope === 'future' || v.rule.status !== 'effective') ||
    !c ||
    !validDay(c.transitionBefore) ||
    (wind && !validDay(c.permitBefore)) ||
    c.unit !== (wind ? 'W/m²' : 'percent') ||
    !(
      Number.isSafeInteger(c.normal) &&
      Number.isSafeInteger(c.limited) &&
      c.normal > c.limited &&
      c.limited > 0 &&
      c.normal <= (wind ? 900 : 100)
    )
  )
    return {
      ...base,
      state: 'review',
      task: 'Rechtsgrundlagen für das Projekt erneut prüfen. Bis dahin bleiben die Leistungswerte offen.',
    };
  const history = transition(req, refs[0].rule, wind);
  const amount = wind ? req.rotorArea : req.ratedPower;
  const area = req.feedArea ?? 'unknown';
  const basis = amount
    ? wind
      ? number(amount) + ' m² gesamte Rotorfläche'
      : number(amount) + ' ' + req.ratedUnit + ' installierte PV-Leistung'
    : '';
  const result = {
    ...base,
    history,
    basis,
    area,
    areaNote: areaNotes[area],
    note: 'Maßgeblich ist die gleichzeitige Wirkleistung aller betroffenen Anlagen am selben Punkt. Die Werte sind keine Auskunft über freie Netzkapazität. Eine andere Begrenzung kann nach § 8a vereinbart werden.',
  };
  if (req.combined === 'yes' || req.change === 'increase')
    return {
      ...result,
      state: 'shared',
      task:
        req.change === 'increase'
          ? 'Bei einer Erhöhung den Bestand und die zusätzliche Einspeisung gemeinsam am Netzpunkt prüfen.'
          : 'Gemeinsamer Netzpunkt mit Speicher. Gleichzeitige Einspeisung, Messkonzept und abweichende Vereinbarung individuell prüfen.',
    };
  if (history.indication || history.uncertain || history.legacy)
    return {
      ...result,
      state: 'exception',
      task: 'Vor Anwendung der Rechenwerte die Voraussetzungen der Übergangsausnahme je Anlage durch den Betreiber klären lassen.',
    };
  if (!basis)
    return {
      ...result,
      state: 'missing',
      task: wind
        ? 'Für den Windpark die Summe der überstrichenen Rotorflächen in m² aus den Datenblättern übernehmen.'
        : 'Die installierte PV-Leistung in „Leistung & Sonderfälle“ ergänzen. Die beantragte Einspeisung ist eine eigene Größe.',
    };
  const units = wind
    ? Math.round(amount * 1e6)
    : Math.round(amount * 1e6) * (req.ratedUnit === 'MW' ? 1000 : 1);
  const desired = powerAt(req, 'MW', 'total', 'feed');
  const request = desired === null ? null : Math.round(desired * 1e9) * 1000;
  const rows = [
    scenario('Regulär', c.normal, wind, units, request),
    scenario('Während der Ausweisung', c.limited, wind, units, request),
  ];
  const active = area === 'unknown' ? null : area === 'limited' ? 1 : 0;
  const above =
    active === null ? rows.every((s) => s.relation === 'above') : rows[active].relation === 'above';
  const task =
    request === null
      ? 'Die beantragte Einspeisung als Wirkleistung in kW oder MW ermitteln. Aus kVA oder MVA ergibt sie sich nicht.'
      : above
        ? 'Die gewünschte Einspeisung liegt über dem Prüfwert. Übergang, Begrenzung oder flexible Anschlussvereinbarung mit dem Betreiber klären.'
        : area === 'unknown'
          ? 'Förmliche Ausweisung für den Netzpunkt und diese Technologie zum Zeitpunkt der Ermittlung belegen lassen.'
          : 'Anwendbarkeit und zulässige gleichzeitige Einspeisung schriftlich klären.';
  const small = !wind && units < 1e8;
  const extra = small
    ? 'Bei PV unter 100 kW können bis zur erfolgreichen Steuerprüfung weitere Grenzen nach § 9 greifen. Direktvermarktung und Anlagengröße prüfen.'
    : 'Mess- und Steuertechnik sowie Anforderungen aus § 9 getrennt prüfen.';
  return {
    ...result,
    state: 'scenario',
    rows,
    active,
    requested: request === null ? '' : display(request),
    task,
    extra,
  };
}
