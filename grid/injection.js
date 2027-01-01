import { powerAt } from './power.js';
import { number } from './project.js';
import { escapeHTML as h } from './markup.js';

// These are upper bounds for injection at a single point. There is deliberately
// no capacity, load headroom, sum, power factor or operator for the higher grid.
export function injectionFor(r, check) {
  const d = r.operator?.injectionLimit,
    req = r.req;
  if (
    !d ||
    r.outOfArea ||
    r.levelConflict ||
    r.locality?.canAddress === false ||
    r.transfer?.canAddress === false ||
    req.direction === 'draw' ||
    (req.level !== 'auto' && req.level !== d.level)
  )
    return null;
  const [network, direct] = d.stages;
  const sources = [d.source];
  const apparent = powerAt(req, 'MVA', 'total', 'feed');
  const active = powerAt(req, 'MW', 'total', 'feed');
  if (active !== null) sources.push(d.basis);
  const proof = check(sources);
  const voltage = d.kv + ' kV',
    higher = d.aboveKV + ' kV';
  const base = { sources, proof, voltage, higher, rows: [], input: null };
  const answer = (state, title, task, question, blocked = true) => ({
    ...base,
    state,
    title,
    task,
    question,
    blocked,
  });
  if (!proof.current)
    return answer(
      'review',
      'Einspeisegrenzen erneut prüfen',
      'Aktuellen Hinweis des Betreibers zur Einspeisung prüfen. Den Anschlusspunkt neu bestätigen lassen.',
      'Welche technischen Grenzen gelten heute für die Einspeisung am vorgesehenen Netzpunkt?',
    );
  const lower = apparent ?? active;
  base.rows = d.stages.map((s) => ({
    ...s,
    status:
      lower === null
        ? 'offen'
        : lower > s.max
          ? 'darüber'
          : apparent === null
            ? 'MVA klären'
            : 'nicht überschritten',
  }));
  if (req.change === 'increase')
    return answer(
      'total',
      'Gesamte Einspeisung klären',
      'Einspeisung nach der Erhöhung in MVA je Netzpunkt ermitteln. Die Zusatzleistung allein reicht zur Prüfung nicht aus.',
      'Bitte prüfen Sie die geplante gesamte Einspeiseleistung nach der Erhöhung in MVA [ergänzen].',
    );
  if (lower === null)
    return answer(
      'missing',
      'Einspeisung ergänzen',
      'Maximale Einspeisung je Netzpunkt in MVA angeben. Der Bezugswert bleibt getrennt.',
      'Bitte prüfen Sie die maximale Einspeisung [MVA ergänzen] unabhängig vom Bezug.',
    );
  // |P| <= S can disprove a route. P alone can never prove a fit.
  const input = req.direction === 'both' ? [req.feedPower, req.feedUnit] : [req.power, req.unit];
  base.input = number(input[0], 6) + ' ' + input[1];
  base.lowerBound = apparent === null;
  if (lower > direct.max)
    return answer(
      'higher',
      higher + ' prüfen',
      'Die Einspeisung überschreitet auch die Grenze für den Direktanschluss bei ' +
        voltage +
        '. Zuständigen Betreiber für den höheren Netzanschluss ermitteln.',
      'Bitte nennen Sie für die Einspeisung einen geeigneten Anschlusspunkt im ' +
        d.aboveKV +
        '-kV-Netz und den dafür zuständigen Betreiber.',
    );
  if (apparent === null)
    return answer(
      'apparent',
      active > network.max ? 'Teilnetz scheidet aus · MVA klären' : 'Scheinleistung ergänzen',
      (active > network.max ? 'Das Teilnetz scheidet aus. ' : '') +
        'Maximale Scheinleistung am Netzpunkt in MVA ermitteln und für die Einspeisung angeben.',
      'Welche maximale Scheinleistung darf am Netzpunkt eingespeist werden und ist ein Direktanschluss erforderlich?',
    );
  if (apparent > network.max)
    return answer(
      'direct',
      'Direktanschluss prüfen',
      'Die Einspeisung liegt über der Grenze des Teilnetzes. Direkte Einspeisung an der Station beim Umspannwerk anfragen.',
      'Bitte prüfen Sie die direkte Einspeisung an der Station beim Umspannwerk sowie Kosten und Zeitbedarf.',
    );
  return answer(
    'network',
    'Teilnetz prüfen',
    'Die technische Obergrenze ist eingehalten. Verfügbare Einspeisung im betroffenen Teilnetz schriftlich bestätigen lassen.',
    'Welche Einspeisung ist im örtlichen Teilnetz am konkreten Netzpunkt möglich?',
    req.level === 'auto',
  );
}

export function injectionHTML(item, links = '') {
  if (!item) return '';
  const row = (n) =>
    '<li><span><b>' +
    h(n.node) +
    '</b><small>' +
    h(
      n.status === 'darüber'
        ? 'Obergrenze überschritten'
        : n.status === 'nicht überschritten'
          ? 'Obergrenze eingehalten'
          : n.status === 'MVA klären'
            ? 'Scheinleistung offen'
            : 'Eingabe offen',
    ) +
    '</small></span><strong>bis ' +
    h(number(n.max)) +
    ' MVA</strong></li>';
  const labels = item.rows.length
    ? '<ul>' +
      item.rows.map(row).join('') +
      '</ul>' +
      '<p>Über ' +
      h(number(item.rows[1].max)) +
      ' MVA verweist der Betreiber auf ' +
      h(item.higher) +
      '. Beide Anschlussarten sind Alternativen.</p>'
    : '';
  return (
    '<section class="injection"><h3>Einspeisung · ' +
    (item.rows.length ? h(item.voltage) : 'Quellenstand') +
    '</h3>' +
    (item.input ? '<p>Geplant je Netzpunkt <b>' + h(item.input) + '</b></p>' : '') +
    labels +
    (item.lowerBound
      ? '<p>Die Scheinleistung in MVA ist mindestens so groß wie der Betrag der Wirkleistung in MW. Der genaue Wert ist offen.</p>'
      : '') +
    (item.blocked ? '' : '<p><b>' + h(item.title) + '</b> · ' + h(item.task) + '</p>') +
    '<p class="hint">Technische Orientierung. Verfügbare Leistung und Strombezug bleiben offen.</p>' +
    links +
    '</section>'
  );
}
