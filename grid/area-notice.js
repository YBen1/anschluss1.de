// A regional constraint on new allocations says nothing quantitative about
// the chosen point. The upstream boundary and the project's feed leg can differ.
import { powerAt, validDay } from './power.js';
import { number, formatDay } from './project.js';
import { escapeHTML as h } from './markup.js';

const labels = {
  lv: 'Niederspannung',
  mv: 'Mittelspannungsnetz',
  substation: 'Schaltgerüst am Umspannwerk',
};

export function areaNotice(r, check) {
  const op = r.operator,
    q = r.req,
    a = op?.advisory;
  if (
    op?.id !== 'lah' ||
    !q ||
    r.outOfArea ||
    r.levelConflict ||
    r.locality?.canAddress === false ||
    r.transfer?.canAddress === false
  )
    return null;
  const storage =
      ['storage', 'mixed'].includes(q.project) ||
      (q.combined === 'yes' && ['solar', 'wind', 'generation'].includes(q.project)),
    draw = q.direction !== 'feed';
  if (!draw && !storage) return null;
  const sources = ['lah-net', 'lah-allocation'];
  const proof = check(sources);
  const details = [],
    documents = [];
  let explanation = '';
  const answer = (state, title, task, question, blocked = true) => ({
    explanation: ['restricted', 'check'].includes(state) ? explanation : '',
    state,
    title,
    task,
    question,
    blocked,
    sources,
    proof,
    details,
    documents,
    observed: a?.checked || null,
    reviewOn: a?.reviewOn || null,
    pointPower: null,
    availableFrom: null,
  });
  if (
    !a ||
    !proof.current ||
    a.kind !== 'upstream-exhausted' ||
    a.scope !== 'area' ||
    a.direction !== 'draw' ||
    a.availablePower !== null ||
    !validDay(a.checked) ||
    !validDay(a.reviewOn) ||
    !validDay(a.from) ||
    r.day < a.from ||
    r.day < a.checked ||
    r.day >= a.reviewOn ||
    a.sources?.join() !== sources.join() ||
    a.thresholds?.length !== 3
  )
    return answer(
      'review',
      'Bezugslage neu prüfen',
      'Hinweis und Vergabeordnung der Stadtwerke Landshut vor der Planung neu abgleichen.',
      'Welcher aktuelle Vergabestand gilt für Bezug und Einspeisung am vorgesehenen Anschlusspunkt?',
    );
  if (storage) {
    documents.push(
      'Ladequelle und Fahrplan mit Ladung und Abgabe getrennt darstellen',
      'Gültiges Mess- und Bilanzierungskonzept und mögliche Begrenzungen beider Richtungen klären',
    );
    if (!['green', 'grid'].includes(q.storage))
      return answer(
        'mode',
        'Ladequelle klären',
        'Speicher mit Netzbezug und reine Grünstromspeicher haben unterschiedliche Voraussetzungen.',
        'Welche Nachweise zur Ladequelle benötigen Sie für die gesonderte Prüfung des Speichers?',
      );
    if (q.storage === 'green') {
      details.push(
        'Das Verfahren lässt Anträge für reine Grünstromspeicher in der Niederspannung ausdrücklich zu. Eine positive Anschlussprüfung steht aus.',
      );
      const separate = q.direction !== 'feed';
      return answer(
        'green',
        'Grünstromspeicher einzeln prüfen',
        q.level !== 'lv'
          ? 'Der Hinweis zu reinen Grünstromspeichern beschränkt sich auf Niederspannung. Netzebene und Betriebsweise bestätigen.'
          : separate
            ? 'Den separat angefragten Netzbezug vom Speicherbetrieb abgrenzen. Vorgelagerte Bezugslage klären.'
            : 'Reine Grünstromladung belegen und die Einspeisung getrennt prüfen lassen.',
        'Wie sind die reine Grünstromladung, ein etwaiger separater Bezug und die Einspeisegrenzen am Netzpunkt nachzuweisen?',
        q.level !== 'lv' || separate,
      );
    }
  }
  const kva = powerAt(q, 'kVA', 'total', 'draw');
  const level = q.level;
  const band = level === 'lv' || level === 'mv' ? a.thresholds.find((t) => t.node === level) : null;
  const station = a.thresholds.find((t) => t.node === 'substation');
  // Do not infer the physical connection from a tariff category. Report the
  // switchgear limit only as a conditional, separate case.
  const hit = band && kva != null ? (band.op === 'gt' ? kva > band.value : kva <= 1000 * band.value) : null;
  const magnitude =
    band && kva != null ? number(band.unit === 'kVA' ? kva : kva / 1000, 9) + ' ' + band.unit : null;
  const heading = 'Vorgelagertes Netz ausgelastet';
  const question =
    'Bitte prüfen Sie das Vorhaben im Einzelfall und teilen Sie uns mit, ob eine Erhöhung beim vorgelagerten Betreiber beantragt werden kann und welcher Zeitrahmen dafür gilt.';
  details.push(
    'Das vorgelagerte Netz hat laut Betreiber keine zusätzliche Bezugskapazität. Die Prüfung kann mehrere Monate dauern. Bis zu einer positiven Rückmeldung wird für die betroffenen Anfragen nichts vorgemerkt.',
  );
  if (draw) {
    if (!band)
      details.push('Anschlussebene zwischen Niederspannung, Mittelspannungsnetz und Umspannwerk klären.');
    else {
      const limit =
        labels[level] +
        ' · ' +
        (band.op === 'gt' ? 'über ' : 'bis einschließlich ') +
        number(band.value) +
        ' ' +
        band.unit;
      if (magnitude) {
        const scope = level === 'lv' ? 'in der Niederspannung' : 'im Mittelspannungsnetz';
        const edge = number(band.value) + ' ' + band.unit;
        explanation = hit
          ? 'Der Gesamtbezug von ' +
            magnitude +
            ' fällt unter die Einschränkung ' +
            scope +
            (band.op === 'gt' ? ' über ' : ' bis einschließlich ') +
            edge +
            '.'
          : 'Der Bedarf von ' +
            magnitude +
            ' übersteigt die Schwelle von ' +
            edge +
            ' ' +
            scope +
            (band.op === 'gt' ? ' nicht.' : '.') +
            ' Auch hier ist keine zusätzliche Bezugsleistung belegt.';
        if (level === 'mv' && station && kva <= station.value * 1000)
          explanation +=
            ' Am Schaltgerüst eines Umspannwerks gilt die Einschränkung bis einschließlich ' +
            number(station.value) +
            ' MVA.';
      }
      details.push(
        limit +
          ' nennt die Vergabeordnung als eingeschränkten Bereich.' +
          (magnitude
            ? ' Der angegebene Gesamtbezug von ' +
              magnitude +
              ' liegt ' +
              (hit ? 'darin.' : 'außerhalb dieser Fallgruppe. Daraus folgt keine Freigabe.')
            : ' Gesamtbezug in kVA oder MVA bestätigen. Eine Umrechnung aus kW ist nicht möglich.'),
      );
    }
    if (level !== 'lv' && station)
      details.push(
        labels.substation +
          ' · Eigene Einschränkung bis einschließlich ' +
          number(station.value) +
          ' ' +
          station.unit +
          '. Den tatsächlichen Übergabepunkt erfragen.',
      );
    if (q.direction === 'both')
      details.push(
        'Die Einspeisung muss separat geprüft werden. Der Engpass beim Bezug ist kein Nachweis zur Einspeisung.',
      );
  }
  details.push(
    'Restmengen werden vorrangig für Haushalte und Kleingewerbe berücksichtigt. Die Stadtwerke nennen außerdem Wärmepumpen. Daraus folgt keine Zusage für ein konkretes Projekt.',
  );
  documents.push(
    'Bedarf je Richtung und Anschlusspunkt belegen und Prüfung des vorgelagerten Netzes anfragen',
  );
  if (storage && q.storage === 'grid')
    return answer(
      'storage',
      'Keine neue Zusage für Netzladung',
      'Stadtwerke um Einzelfallprüfung für den Speicher bitten. Keine Reservierung aus dem Eingang ableiten.',
      question,
    );
  if (q.project === 'charging')
    return answer(
      'charging',
      'Ladesäulen derzeit ohne Anschlusszusage',
      'Vor der Detailplanung eine Einzelfallprüfung des Netzbezugs anfragen.',
      question,
    );
  if (q.change === 'increase' && ['industry', 'commercial'].includes(q.project))
    return answer(
      'increase',
      'Erhöhung derzeit ohne Zusage',
      'Bisherigen Vertrag und zusätzlichen Bedarf getrennt belegen. Prüfung beim vorgelagerten Betreiber anfragen.',
      question,
    );
  if (q.project === 'heat')
    return answer(
      'heat',
      'Großwärmepumpe abklären',
      'Die Erwähnung von Wärmepumpen ist kein Beleg für die angefragte Großanlage. Bezug und Übergabe prüfen lassen.',
      question,
    );
  if (!band || kva === null)
    return answer(
      'basis',
      heading,
      !band
        ? 'Ebene, Übergabepunkt und vorgelagerte Prüfung klären.'
        : 'Gesamtbezug in kVA oder MVA und Einzelfall mit dem Betreiber klären.',
      question,
    );
  return answer(
    hit ? 'restricted' : 'check',
    heading,
    'Übergabepunkt bei den Stadtwerken bestätigen und eine Einzelfallprüfung anfragen.',
    question,
  );
}

export function areaNoticeHTML(note, refs = '') {
  if (!note) return '';
  return (
    '<section class="reading"><h3>Hinweis zur Vergabe</h3>' +
    (note.state === 'review'
      ? '<p>Die aktuelle Lage ist offen.</p>'
      : '<p class="hint">Stand der Prüfung ' +
        h(formatDay(note.observed)) +
        ' · erneuter Abgleich bis ' +
        h(formatDay(note.reviewOn)) +
        '</p>' +
        '<ul>' +
        note.details.map((v) => '<li>' + h(v) + '</li>').join('') +
        '</ul>' +
        '<p>Die genannten Schwellen betreffen die aktuelle Vergabe. Sie beschreiben weder die Technik am Netzpunkt noch eine freie Leistung.</p>') +
    refs +
    '</section>'
  );
}
