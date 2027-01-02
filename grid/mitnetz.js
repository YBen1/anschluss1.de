// The operator defines two different reference quantities. Neither is the
// requested exchange at the grid connection.
export function storageRule(profile) {
  const guide = profile?.storageGuide;
  const op = guide?.operating;
  const ds = guide?.dataSheet;
  const maturity = guide?.maturity;
  const timing = profile?.intervals;
  if (
    profile?.id !== 'mit-grey' ||
    profile?.operators?.length !== 1 ||
    profile.operators[0] !== 'mit' ||
    profile.method !== 'reservation' ||
    profile.channel !== 'portal' ||
    profile.status !== 'operator-guide' ||
    !['mit-res', 'mit-store', 'mit-rule-index', 'mit-check', 'mit-snap', 'mit-fca'].every((k) =>
      profile.sources?.includes(k),
    ) ||
    ds?.source !== 'mit-db-eea' ||
    ds?.reference !== 'mit-rule-index' ||
    ds?.mv !== 'E.8' ||
    ds?.hv !== 'E6' ||
    ds?.per !== 'identicalSet' ||
    op?.source !== 'mit-store' ||
    op.dispatch?.basis !== 'PbInst' ||
    op.dispatch.mode !== 'thirdParty' ||
    op.dispatch.percentPerSecond !== 0.1 ||
    op.dispatch.exception !== 'primaryControl' ||
    op.primaryControl?.basis !== 'customerPinst' ||
    op.primaryControl.percent !== 25 ||
    op.reactiveDraw !== 'underReview' ||
    maturity?.source !== 'mit-res' ||
    maturity.clock?.reply !== 'outboundByOperator' ||
    maturity.clock.received !== 'inboundAtOperator' ||
    maturity.clock.extension !== 'operatorDecision' ||
    timing?.postDelayDays !== 3 ||
    timing.replyDays !== 14 ||
    timing.initialMonths !== 7 ||
    timing.extensionYears !== 3
  )
    return null;
  return guide;
}
export function storageStep(p, req, allowed) {
  if (
    !allowed ||
    req.operator !== 'mit' ||
    !['mv', 'hv'].includes(req.level) ||
    req.storage !== 'grid' ||
    !['storage', 'mixed'].includes(req.project)
  )
    return p;
  const guide = storageRule(p);
  if (!guide) return p;
  const { operating: op, dataSheet } = guide;
  const batteryOnly = req.project === 'storage' && req.combined === 'no';
  const hints = [
    'Speicherdatenblatt ' +
      dataSheet[req.level] +
      ' · je ein Exemplar pro Gruppe baugleicher Anlagen. ' +
      (req.level === 'hv'
        ? 'E8 in Hochspannung gehört zur Inbetriebsetzung.'
        : 'Das Muster E.8.1 gehört erst zur späteren Bestätigung.'),
    'Die Vorprüfung für Bezug und Einspeisung separat klären. Bei Engpässen kann eine flexible Vereinbarung die nutzbare Leistung begrenzen.',
  ];
  if (batteryOnly) {
    hints.push(
      'Bei einem Batteriegroßspeicher mit Sollwerten Dritter in der Direktvermarktung nennt MITNETZ höchstens ' +
        op.dispatch.percentPerSecond.toFixed(2).replace('.', ',') +
        ' % von Pb inst je Sekunde für die Änderung der Wirkleistung.',
      'Primärregelleistung ist von diesem Gradienten ausgenommen. Für sie gilt eine eigene Obergrenze von ' +
        op.primaryControl.percent +
        ' % der installierten Leistung der Kundenanlage (Pinst). Bezugsgrößen mit der Fachplanung klären.',
      'Zusätzliche Anforderungen zur Blindleistung beim Laden sind laut Betreiber in Prüfung.',
    );
  } else
    hints.push(
      'Bei Kombinationen die Zuordnung der Einzelanlagen und die Anforderungen an den Speicher separat mit MITNETZ klären.',
    );
  return { ...p, storageHints: hints };
}
