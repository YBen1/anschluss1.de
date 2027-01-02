import { houseQuestions } from './house.js';
import { firstStageNotes, stageList } from './filing-stages.js';
import { stuttgartQuestions } from './stuttgart.js';
import { filingSteps, questionsForFiling } from './filing.js';
import { timingQuestion } from './durations.js';
import { PROJECT_TYPES, projectLabel, formatDay, number } from './project.js';
import { LEVELS } from './power.js';

export function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('de-DE')
    .replace(/\s+/g, ' ');
}
export function identifyOperator(data, results, level) {
  // The directory may legitimately contain several overlapping providers.
  if (
    !Array.isArray(results) ||
    results.length !== 1 ||
    !results[0]?.name ||
    !['lv', 'mv', 'hv'].includes(level)
  )
    return null;
  const value = normalizeName(results[0].name);
  const candidates = data.operators.filter(
    (x) =>
      x.role === 'vnb' &&
      !data.actors?.some((a) => a.id === x.mastr && a.closed === true) &&
      x.levels.includes(level) &&
      [x.legal, x.name, ...x.aliases].map(normalizeName).includes(value),
  );
  return candidates.length === 1 ? candidates[0] : null;
}
// The catalogue for a project type contains examples from several areas.
// In a specific dossier, keep only the local provider and applicable evidence.
export function projectSources(grid, result) {
  const local = !result.levelConflict && !result.outOfArea && result.operator;
  return result.project.sources.filter((key) => {
    const owners = grid.operators.filter((o) => o.sources.includes(key));
    if (owners.length && !owners.some((o) => o.id === local?.id)) return false;
    if (
      grid.rules.some((r) => r.sources.includes(key)) &&
      !result.rules.some(({ scope, rule }) => scope !== 'future' && rule.sources.includes(key))
    )
      return false;
    return true;
  });
}
export function tasksFor(r) {
  const sections = [
    {
      title: 'Standort & Antrag',
      items: [
        'Antragsteller, Ansprechpartner und Vertretungsbefugnis',
        'Lageplan mit Standort, Grundstück und vorgesehenem Netzpunkt',
        'Verfügungsrecht, Projektstand, Zeitplan und gewünschte Inbetriebnahme',
      ],
    },
    { title: PROJECT_TYPES[r.req.project], items: [...r.project.documents] },
    {
      title: 'Netzanschluss',
      items: [
        'Leistungsbilanz mit Spitzen, Lastgang und Betriebsweise',
        'Einpoliges Übersichtsschaltbild mit Schutz und Messung',
        'Technische Datenblätter und Nachweise mit dem Betreiber abstimmen',
      ],
    },
  ];
  if (r.areaNotice?.documents.length)
    sections.push({title: 'Prüfung der Bezugslage', items: r.areaNotice.documents, source: r.areaNotice.sources[1]});
  if (r.feedCheck?.history)
    sections.push({
      title: 'Wirkleistung am Netzpunkt · § 8 EEG',
      items: [
        r.feedCheck.history.test,
        r.req.project === 'wind'
          ? 'Datenblätter der Windenergieanlagen und gesamte überstrichene Rotorfläche'
          : 'Installierte PV-Leistung je Anlage und gemeinsame Wirkleistung am Netzpunkt',
        'Gebietsausweisung am ermittelten Netzpunkt, Zeitraum und flexible Begrenzung dokumentieren',
      ],
    });
  if (r.req.change === 'increase')
    sections[0].items.push(
      'Bestehenden Vertrag, bisherigen Leistungsumfang und zusätzlichen Bedarf belegen',
    );
  if (!r.outOfArea && !r.levelConflict) {
    const checks = (r.prechecks ?? []).filter((t) => ['day', 'quick'].includes(t.route.kind));
    if (checks.length)
      sections.push({
        title: 'Vorabfrage klären',
        items: checks.map(
          (t) =>
            t.direction +
            ' · ' +
            t.range +
            ' · ' +
            (t.fit === 'range' && t.proof.current
              ? (t.route.kind === 'quick' ? 'Schnellprüfung' : 'Tagesauskunft') + ' mit Datum sichern'
              : t.fit === 'outside'
                ? 'Alternativen zum Onlinebereich klären'
                : t.status + ' und Zugang abstimmen'),
        ),
      });
  }
  for (const p of r.outOfArea || r.levelConflict || r.routeGate ? [] : r.applicable)
    sections.push({
      title: p.profile.title + (p.fit === 'clarify' ? ' · falls einschlägig' : ''),
      items: [...filingSteps(p), ...p.profile.documents, ...firstStageNotes(p)],
      source:
        stageList(p)?.source ??
        p.filing?.source ??
        p.profile.operatorSources?.[r.operator?.id] ??
        p.profile.sources[0],
    });
  sections.push({ title: 'Offene Prüfschritte', items: r.tasks });
  return sections.filter((s) => s.items.length);
}
// If the operator rejects preliminary enquiries, keep an internal preparation
// list even when the evidence is due for review.
export function draftMode(r) {
  const match =
    r.operator?.id === 'dui' &&
    r.req?.project === 'storage' &&
    !r.outOfArea &&
    !r.levelConflict &&
    r.locality?.canAddress !== false &&
    r.transfer?.canAddress !== false &&
    r.applicable?.some((x) => x.profile.id === 'dui-storage' && x.fit !== 'outside');
  if (match)
    return {
      kind: 'list',
      title: 'Arbeitsliste für den Speicheranschluss',
      button: 'Anmeldeliste vorbereiten →',
      filename: 'Anmeldeliste',
      hint: 'Netze Duisburg bearbeitet in diesem Speicherverfahren keine Vorabanfragen. Diese Liste dient nur Ihrer Vorbereitung.',
    };
  return {
    kind: 'letter',
    title: 'Unverbindliche Voranfrage',
    button: 'Voranfrage entwerfen →',
    filename: 'Voranfrage',
    hint: 'Textentwurf mit Platzhaltern. Die Anwendung versendet keine Anfrage und erteilt keinen Auftrag.',
  };
}

function preparationNote(r, site, mode, grid) {
  const selected = r.applicable.find((x) => x.profile.id === 'dui-storage');
  const current = selected.proof?.current === true;
  const label = String(site.name ?? '')
    .replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ')
    .trim();
  const lines = [
    'INTERNE ARBEITSLISTE · NETZE DUISBURG · BATTERIESPEICHER',
    'Planungsstand · ' + r.day,
    'Standort · ' + (label || '[Grundstück ergänzen]'),
    'Vorhaben · ' + projectLabel(r.req),
    'Eingangsweg und Leistungsgrenze sind vor der Abgabe zu bestätigen.',
    mode.hint,
    '',
    'ZUERST KLÄREN',
    ...(!current ? ['[ ] Betreiberangaben und aktuelle Ausgabe neu prüfen.'] : []),
    ...selected.missing.map((line) => '[ ] ' + line),
    ...r.applicable
      .filter((x) => x !== selected)
      .map((x) => '[ ] Andere mögliche Zuordnung prüfen · ' + x.profile.title),
    '',
    'UNTERLAGEN ZUM ABGLEICH',
    ...selected.profile.documents.map((line) => '[ ] ' + line),
  ];
  if (current)
    lines.push('', 'Kosten und Fristbeginn prüfen', selected.profile.fees, selected.profile.reservation);
  const links = selected.profile.sources
    .filter((k) => ['dui-battery', 'tar-mv-current', 'tar-mv-transition'].includes(k))
    .map((k) => grid?.sources?.[k])
    .filter((x) => x?.url);
  if (links.length) lines.push('', 'Fundstellen', ...links.map((x) => x.title + ' · ' + x.url));
  return lines.join('\n');
}

export function requestDraft(r, site, grid) {
  const house = houseQuestions(r);
  const mode = draftMode(r);
  if (mode.kind === 'list') return preparationNote(r, site, mode, grid);
  const req = r.req;
  const lines = [
    'ENTWURF · UNVERBINDLICHE VORANFRAGE · NICHT VERSANDT',
    'Empfänger zur Prüfung: ' +
      ((!r.outOfArea &&
        !r.levelConflict &&
        (!r.locality || r.locality.canAddress) &&
        (!r.transfer || r.transfer.canAddress) &&
        r.injection?.state !== 'higher' &&
        r.operator?.legal) ||
        '[Netzbetreiber noch zu bestimmen]'),
    'Betreff: ' +
      (req.change === 'increase' ? 'Leistungserhöhung' : 'Netzanschluss') +
      ' für ' +
      PROJECT_TYPES[req.project] +
      ' am Standort ' +
      (site.name || 'laut Koordinaten'),
    '',
    'Sehr geehrte Damen und Herren,',
    '',
    'wir bitten um eine unverbindliche Vorprüfung des geplanten Vorhabens. Bitte bestätigen Sie Ihre Zuständigkeit für den Standort und die Netzebene.',
    '',
    'Standort: ' + (site.name || '[Adresse oder Flurstück ergänzen]'),
    ...(r.locality?.name ? ['Angegebener Ortsteil: ' + r.locality.name] : []),
    ...(req.chargingKVA
      ? [
          'Summe der Bemessungsleistungen der Ladeeinrichtungen je elektrischer Anlage: ' +
            number(req.chargingKVA, 6) +
            ' kVA',
        ]
      : []),
    'WGS84: ' + Number(site.lat).toFixed(6) + ', ' + Number(site.lon).toFixed(6),
    'Vorhaben: ' + PROJECT_TYPES[req.project],
    'Planung: ' + projectLabel(req),
    'Vorgesehene Netzebene: ' + (LEVELS[req.level] || '[bitte geeignete Ebene vorschlagen]'),
  ];
  if (r.mapYears) lines.push(r.mapYears.question);
  if (r.areaNotice) lines.push(r.areaNotice.question);
  if (r.injection) lines.push(r.injection.question);
  if (r.checklist) lines.push(r.checklist.question);
  if (r.referral && r.referral.state !== 'below' && !r.outOfArea && !r.levelConflict)
    lines.push(
      'Bitte teilen Sie uns mit, ob nach Ihrer Prüfung eine Weiterleitung an den vorgelagerten Betreiber erforderlich ist und unter welchen Bedingungen eine Kaution zu stellen wäre.',
    );
  if (req.change === 'increase' && req.direction !== 'feed')
    lines.push(
      'Bisher vereinbarter Bezug: ' +
        (req.existing ? number(req.existing) + ' ' + req.existingUnit : '[ergänzen]'),
    );
  if (
    req.operator === 'wwn' &&
    req.change === 'increase' &&
    req.direction !== 'feed' &&
    !r.outOfArea &&
    !r.levelConflict
  )
    lines.push(
      'Davon seit Einführung der Repartierung bei Westfalen Weser vereinbart: ' +
        (req.agreedSinceMW != null ? number(req.agreedSinceMW) + ' MW' : '[Vertragshistorie klären]'),
    );
  if (r.transfer && !r.transfer.canAddress && !r.outOfArea && !r.levelConflict)
    lines.push(
      'Bitte bestätigen Sie die Zuständigkeit für den angegebenen Leistungsbedarf und nennen Sie gegebenenfalls den zuständigen Netzbetreiber.',
    );
  if (r.feedCheck?.history) {
    if (req.project === 'wind' && req.rotorArea)
      lines.push(
        'Gesamte überstrichene Rotorfläche am geplanten Netzpunkt: ' + number(req.rotorArea) + ' m²',
      );
    if (r.feedCheck.history.proof.length)
      lines.push('Angaben zum Projekt: ' + r.feedCheck.history.proof.join(', ') + '.');
    lines.push(
      'Bitte prüfen Sie die Übergangsvorschriften des § 8 Abs. 1a EEG und teilen Sie uns mit, ob bei Ermittlung des Netzverknüpfungspunkts eine Ausweisung gemäß § 14 Abs. 1d EnWG für diese Technologie besteht und wann sie endet. Welche gleichzeitige Einspeisung ist möglich? Kommt eine flexible Vereinbarung nach § 8a EEG infrage?',
    );
  }
  if (req.works === 'no') lines.push('Reine Leistungserhöhung ohne Erweiterungsbau.');
  if (req.works === 'yes') lines.push('Leistungserhöhung mit Erweiterungs- oder Zubau.');
  if (req.maxActiveKW)
    lines.push('Maximale Wirkleistung der Erzeugungsanlage in kW · ' + number(req.maxActiveKW));
  if (req.generatorKW)
    lines.push('Neue Generator- oder Wechselrichterleistung in kW · ' + number(req.generatorKW));
  if (req.ratedPower)
    lines.push('Angegebene Anlagenleistung: ' + number(req.ratedPower) + ' ' + req.ratedUnit);
  if (['storage', 'mixed'].includes(req.project)) {
    lines.push(
      'Ladung: ' +
        ({ grid: 'auch aus dem Netz', green: 'nur aus erneuerbarer Erzeugung' }[req.storage] ||
          '[Betriebsweise ergänzen]'),
    );
    if (!req.energyMWh) lines.push('Speicherkapazität: [in MWh ergänzen]');
  }
  if (r.holds?.length && !r.outOfArea)
    lines.push(
      'Bitte klären Sie zunächst, ob für neue Vorhaben dieser Art derzeit Reservierungen möglich sind und wann eine erneute Prüfung sinnvoll wäre.',
    );
  if (r.prechecks?.some((p) => p.fit === 'boundary') && !r.outOfArea && !r.levelConflict)
    lines.push(
      'Bitte teilen Sie uns mit, welche Vorprüfung Sie an der genannten Leistungsgrenze verlangen und wie der Nachweis zu erbringen ist.',
    );
  lines.push(...questionsForFiling(r),...stuttgartQuestions(r));
  if (req.redundancy === 'n1') lines.push('Wir wünschen eine Prüfung der N−1-Versorgung.');
  if (req.duration === 'temporary')
    lines.push(
      'Nutzungsdauer: ' + (req.durationMonths ? req.durationMonths + ' Monate' : '[Befristung ergänzen]'),
    );
  lines.push(
    'Gewünschte Inbetriebnahme: ' + (req.targetDate ? formatDay(req.targetDate) : '[Zeitraum ergänzen]'),
    '',
    'Welcher Anschlusspunkt kommt technisch infrage? Welche Leistung ist dort fest oder flexibel nutzbar und welche Einschränkungen oder Ausbauschritte bestehen?',
    ...(['storage', 'mixed'].includes(req.project)
      ? [
          'Bitte weisen Sie freie Leistung für Bezug und Einspeisung getrennt aus. Falls Sie nach Eingang priorisieren, welchen Rang hätte unsere Anfrage und wie viel Leistung wäre vorrangig zu berücksichtigen?',
          'Falls der nächstgelegene Punkt nicht ausreicht, nennen Sie bitte eine Alternative sowie die nach Ausbau erwartete Leistung mit Termin und unverbindlicher Kostenspanne.',
        ]
      : []),
    ...(r.applicable?.some((x) => stageList(x))
      ? [
          'Bitte klären Sie, ob der Stand bereits für eine Reservierung genügt. Welches Datenblatt und welche Nachweise der ersten Stufe akzeptieren Sie? Wie ist der vorgeschlagene Netzpunkt anzunehmen und welche Frist gilt für die folgende Stufe?',
        ]
      : []),
    ...(r.applicable?.some(
      (x) => x.profile.id === 'enervie-equal' && x.proof.current && x.fit !== 'outside',
    )
      ? [
          'Bitte bestätigen Sie den Zugang über das Hausanschlussportal, die für die Spannungsebene angenommenen Formulare und die Zuordnung zum Januarverfahren.',
          'Wie werden eine mögliche Teilleistung und die Mindestleistung berücksichtigt? Bitte teilen Sie uns die Preise der Studie, die Berechnungsbasis des Baukostenzuschusses sowie Steuerbehandlung, Fälligkeit, Anrechnung und Rückzahlung einer Reservierungsgebühr vor Beauftragung mit.',
        ]
      : []),
    ...(r.advance
      ? [
          'Fällt schon vor Bearbeitung eine Vorauszahlung an? Bitte nennen Sie die maßgebliche Leistung und Rundung, die Fälligkeit sowie die Voraussetzungen für Anrechnung, Rückzahlung und Verfall, auch wenn kein Angebot möglich ist.',
        ]
      : []),
    ...(r.timePlan ? [timingQuestion(r.timePlan)] : []),
    ...(r.quote?.lowVoltage?.unit === 'kVA'
      ? [
          'Bitte bestätigen Sie den maßgeblichen Bedarf in kVA und die Berücksichtigung der Freianteile in kW und kVA.',
        ]
      : []),
    ...(r.quote?.lowVoltage
      ? [
          'Bitte bestätigen Sie den Anwendungsbereich von § 11 NAV, die für den Baukostenzuschuss berechenbare Leistung, das Messverfahren und die zutreffende Kundengruppe. Welche Kosten kommen für die Herstellung des Anschlusses hinzu?',
        ]
      : []),
    ...(r.applicable?.some((p) => p.phase === 'maintenance')
      ? [
          'Wann ist das Netzportal wieder nutzbar und welcher Einreichungsweg steht in der Zwischenzeit zur Verfügung?',
        ]
      : []),
    ...(house.length ? house : ['Bitte teilen Sie uns das einschlägige Verfahren, Termine, Voraussetzungen für eine Reservierung, anwendbare Anschlussbedingungen, benötigte Unterlagen und die voraussichtlichen Kosten einschließlich möglicher Sicherheiten mit.']),
    'Bitte informieren Sie uns vorab über etwaige Kosten. Eine kostenpflichtige Prüfung wird hiermit nicht beauftragt.',
    '',
    'Mit freundlichen Grüßen',
    '[Ansprechpartner, Unternehmen und Kontaktdaten]',
    '[Tatsächlich beigefügte Anlagen ergänzen]',
  );
  return lines.join('\n');
}
