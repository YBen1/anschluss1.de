// Mainz uses the requested active draw per connection. Never add injection,
// a contracted historic load or an amount expressed in MVA to the reservation.
import { powerAt, positive } from './power.js';

export function previousMainz(raw, operator, direction, level) {
  if (
    operator !== 'mzn' ||
    direction === 'feed' ||
    !['mv', 'hv'].includes(level) ||
    !['storage', 'datacenter', 'industry', 'commercial', 'charging', 'heat', 'electrolyser'].includes(
      raw.project,
    )
  )
    return null;
  const n = raw?.priorRequestMW;
  if (n == null || n === '') return null;
  const zero =
    (typeof n === 'number' || typeof n === 'string') && /^0+(?:[,.]0{1,6})?$/.test(String(n).trim());
  const value = zero ? 0 : positive(n);
  if (value === null || value > 1e6)
    throw Object.assign(
      Error('Frühere Anfragen am selben Anschluss in MW angeben. Ohne frühere Anfragen 0 eintragen.'),
      { field: 'priorRequestMW' },
    );
  return value;
}

function display(n) {
  return n
    .toFixed(9)
    .replace(/\.?0+$/, '')
    .replace('.', ',');
}

export function mainzReserve(p, q) {
  const t = p?.drawReservation;
  if (
    !t ||
    !['mzn-large', 'mzn-industry'].includes(p.id) ||
    q?.operator !== 'mzn' ||
    q.direction === 'feed' ||
    !['mv', 'hv'].includes(q.level) ||
    q.duration !== 'permanent' ||
    !p.eligibility.projects.includes(q.project) ||
    t.unit !== 'MW' ||
    t.mode !== 'gt' ||
    t.basis !== 'sameConnection' ||
    t.atLimit !== 'clarify' ||
    t.value !== 10 ||
    t.lookbackMonths !== 24
  )
    return null;
  const latest = powerAt(q, 'MW', 'additional', 'draw'),
    earlier = q.priorRequestMW;
  const known = Number.isFinite(earlier) && earlier >= 0 && earlier <= 1e6;
  const total = known && latest != null ? Math.round((latest + earlier) * 1e9) / 1e9 : null;
  let mode, notice;
  if (latest == null) {
    mode = 'power';
    notice =
      'Die Schwelle für E0031 bezieht sich auf den Netzbezug in MW. Die Wirkleistung ergänzen. Eine Angabe in MVA reicht dafür nicht.';
  } else if (!known) {
    mode = 'history';
    notice =
      (latest > t.value
        ? 'Der Einzelwert von ' + display(latest) + ' MW liegt bereits über der Grenze. '
        : '') +
      'Frühere Reservierungsanfragen der letzten 24 Monate für denselben Anschluss ergänzen. Bei gesichertem Fehlen 0 MW angeben.';
  } else {
    const detail =
      (earlier
        ? display(latest) + ' MW aktuell und ' + display(earlier) + ' MW früher ergeben '
        : 'Bezugsanfrage über ') +
      display(total) +
      ' MW. ';
    if (total === t.value) {
      mode = 'border';
      notice =
        detail +
        'Genau 10 MW sind im Vertragswortlaut nicht eindeutig zugeordnet. Kosten und Verfahren schriftlich klären.';
    } else if (total < t.value) {
      mode = 'below';
      notice =
        detail +
        'Unter 10 MW ist laut Betreiber eine zeitlich befristete, entgeltfreie Reservierung vorgesehen. Bedingungen und Dauer bestätigen lassen.';
    } else {
      mode = 'option';
      notice =
        detail +
        'Für eine verbindliche Bezugsreservierung über 10 MW ist die gesonderte Vereinbarung E0031 zu prüfen. Die gebührenpflichtige Basis kann die gesamte angefragte Leistung umfassen.';
    }
  }
  return { mode, latest, earlier: known ? earlier : null, total, notice };
}

export function mainzStep(p, q, current) {
  const r = mainzReserve(p, q);
  if (!r || !current) return { ...p, forms: [], formGuide: [] };
  const t = p.drawReservation;
  const option = r.mode === 'option';
  const contract = option
    ? ' ' +
      t.termMonths +
      ' Monate nach dem Vertragstext. Beginn, vollständigen Eingang und Zahlung bestätigen lassen. Die Verlängerung um bis zu ' +
      t.extensionMonths +
      ' Monate ist einmalig möglich und setzt Belege, freie Kapazität und Zustimmung voraus.'
    : '';
  return {
    ...p,
    mainzReview: r,
    forms: option ? p.forms : [],
    formGuide: option ? p.formGuide : [],
    reservation: r.notice + contract,
    next: option
      ? 'Reservierung und Anschlussauftrag trennen. Der verbindliche Anschlussantrag muss bis Ablauf eingehen. Anrechnung, Rückgabe und Fristen des Vertrags prüfen.'
      : p.next,
    documents: [
      ...p.documents,
      r.notice,
      ...(option
        ? [
            'Nur bei beabsichtigter Reservierung E0031 samt Antrag auf Seite 7 vorab mit dem Betreiber abstimmen. Eine vollständige digitale Anfrage genügt dafür nicht.',
          ]
        : []),
    ],
  };
}
