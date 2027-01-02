// Matching uses the actual measurement basis. Apparent and active power are independent.
export const MIN_DATE = '2027-01-01';
const units = new Map([
  ['MW', ['active', 1000]],
  ['kW', ['active', 1]],
  ['MVA', ['apparent', 1000]],
  ['kVA', ['apparent', 1]],
]);

export function validDay(date) {
  return (
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}

// A directory evaluates many events against one clock. Reuse the formatter, never the date.
const berlinTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function berlinClock(now = new Date()) {
  const values = Object.fromEntries(berlinTime.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    day: [values.year, values.month, values.day].join('-'),
    time: values.hour + ':' + values.minute,
  };
}

export function planningDay(now = new Date()) {
  const today = berlinClock(now).day;
  return today < MIN_DATE ? MIN_DATE : today;
}

export function positive(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (!/^\d+(?:[,.]\d{1,6})?$/.test(raw)) return null;
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 1e9 ? n : null;
}

export function convert(value, from, to) {
  const n = positive(value),
    a = units.get(from),
    b = units.get(to);
  if (n === null || !a || !b || a[0] !== b[0]) return null;
  return (n * a[1]) / b[1];
}

// A second explicitly entered measure can complement a power request in either system.
export function pairedUnit(unit) {
  return (
    new Map([
      ['MW', 'MVA'],
      ['MVA', 'MW'],
      ['kW', 'kVA'],
      ['kVA', 'kW'],
    ]).get(unit) ?? null
  );
}
// Only suggest a second draw value when this missing dimension can be entered here.
export function missingDrawUnit(r) {
  const req = r?.req;
  if (
    !req ||
    req.change !== 'new' ||
    req.direction === 'feed' ||
    !(req.power > 0) ||
    req.pairedPower != null
  )
    return null;
  const unit = pairedUnit(req.unit);
  if (!unit) return null;
  return r.quote?.status === 'dimension' || (r.checklist?.state === 'power' && unit.endsWith('W'))
    ? unit
    : null;
}
// Compare at a consistent resolution to avoid threshold drift.
export function powerAt(request, unit, basis = 'additional', direction = 'draw') {
  if (!['draw', 'feed'].includes(direction)) return null;
  if (request.direction !== 'both' && request.direction !== direction) return null;
  const separate = direction === 'feed' && request.direction === 'both';
  const power = separate ? request.feedPower : request.power;
  const u = separate ? request.feedUnit : request.unit;
  let amount = convert(power, u, unit);
  if (
    amount === null &&
    direction === 'draw' &&
    request.pairedUnit === pairedUnit(u) &&
    positive(power) !== null
  ) {
    const mate = positive(request.pairedPower);
    if (mate !== null) {
      const apparent = u.endsWith('VA') ? Number(String(power).replace(',', '.')) : mate;
      const active = u.endsWith('W') ? Number(String(power).replace(',', '.')) : mate;
      if (active <= apparent) amount = convert(mate, request.pairedUnit, unit);
    }
  }
  if (amount === null || !['additional', 'total'].includes(basis)) return null;
  let previous = 0;
  if (basis === 'total') {
    if (request.change === 'increase') {
      previous = convert(request.existing, request.existingUnit, unit);
      if (previous === null || direction === 'feed') return null;
    } else if (request.change !== 'new') return null;
  }
  return Math.round((amount + previous) * 1e9) / 1e9;
}

export const LEVELS = {
  lv: 'Niederspannung',
  mv: 'Mittelspannung',
  hv: 'Hochspannung',
  ehv: 'Höchstspannung',
};
export const BILLING = {
  ...LEVELS,
  'hv-mv': 'Umspannung Hoch- auf Mittelspannung',
  'mv-lv': 'Umspannung Mittel- auf Niederspannung',
};

export function dayStatus(event, now = new Date()) {
  if (!event || !validDay(event.date) || event.date < MIN_DATE) return 'unknown';
  if (
    event.time != null &&
    (typeof event.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(event.time))
  )
    return 'unknown';
  const { day, time } = berlinClock(now);
  if (event.date < day) return 'past';
  if (event.date > day) return 'future';
  if (!event.time) return 'today';
  return event.time <= time ? 'past' : 'today';
}

// Keep published alternatives apart until the operator confirms the customer class.
// Never infer billing, meter type or contracted active power from the apparent load.
function euroAmount(kw, cents) {
  const magnitude = Math.round(kw * 1e6);
  if (!Number.isSafeInteger(magnitude) || magnitude < 0 || !Number.isSafeInteger(cents) || cents < 0)
    return null;
  const charge = (BigInt(magnitude) * BigInt(cents) + 500000n) / 1000000n;
  return charge <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(charge) / 100 : null;
}
// Some operators explicitly publish an apparent-power tariff below medium voltage.
// Only compare independently supplied values. A conflicting pair needs confirmation.
function apparentBranch(request, t, srcs, no) {
  const cfg = t.apparentLV;
  const evidence = [t.source, cfg.law, cfg.guidance];
  const stop = (status, message) => ({ ...no(status, message, t), evidence });
  if (
    cfg.rule !== 'nav-bkz' ||
    cfg.exemptKW !== 30 ||
    t.provisional ||
    !Number.isSafeInteger(cfg.exemptKVA) ||
    cfg.exemptKVA <= 0 ||
    !Number.isSafeInteger(cfg.centsPerKVA) ||
    cfg.centsPerKVA <= 0 ||
    evidence.some((id) => !srcs[id] || srcs[id].policy === 'external' || !validDay(srcs[id].checked))
  )
    return stop('source', 'Preis und Freianteile am konkreten Anschluss bestätigen.');
  if (request.project !== 'commercial' || request.direction !== 'draw' || request.duration !== 'permanent')
    return stop(
      'scope',
      'Nur für dauerhaften, erstmaligen Gewerbebezug am Gebäude im Anwendungsbereich der NAV. Gemischte Bedarfe einzeln abklären.',
    );
  const kw = powerAt(request, 'kW'),
    kva = powerAt(request, 'kVA');
  if (kw === null || kva === null)
    return stop(
      'dimension',
      'Die gleichzeitig benötigte Leistung separat in kW und kVA angeben. Den fehlenden Wert unter „Leistung & Sonderfälle“ ergänzen. Keine Umrechnung mit einem angenommenen Leistungsfaktor.',
    );
  if (kw > kva || kw > cfg.exemptKW !== kva > cfg.exemptKVA)
    return stop(
      'threshold',
      'kW und kVA liegen auf unterschiedlichen Seiten der Freigrenzen. Maßgeblichen Leistungsanteil und Anwendung von § 11 NAV schriftlich bestätigen lassen.',
    );
  const chargeable = Math.max(0, Math.round((kva - cfg.exemptKVA) * 1e6) / 1e6);
  const net = euroAmount(chargeable, cfg.centsPerKVA);
  if (net === null) return stop('precision', 'Scheinleistung und Preisposition bestätigen lassen.');
  return {
    status: 'conditional',
    tariff: t,
    net: null,
    evidence,
    lowVoltage: {
      demand: kva,
      exempt: cfg.exemptKVA,
      chargeable,
      unit: 'kVA',
      activeKW: kw,
      options: [{ label: 'Gewerbebedarf', net, rate: cfg.centsPerKVA / 100 }],
    },
    message:
      'Der Betreiber nennt für Gewerbe einen Freianteil von ' +
      cfg.exemptKVA +
      ' kVA und verweist zugleich auf 30 kW. Das Beispiel setzt eine Bedarfsart voraus. Maßgeblich ist die gleichzeitig benötigte Leistung am Anschluss.',
  };
}

function commercialBranch(request, t, srcs, count, no) {
  const cfg = t.lowVoltage;
  const evidence = [
    t.source,
    cfg.law,
    ...(cfg.guidance ? [cfg.guidance] : []),
    ...(t.priceBasis ? [t.priceBasis.annualSource] : []),
  ];
  if (
    cfg.rule !== 'nav-bkz' ||
    cfg.exemptKW !== 30 ||
    t.provisional ||
    t.per !== 'kW' ||
    evidence.some((id) => !srcs[id] || srcs[id].policy === 'external' || !validDay(srcs[id].checked))
  )
    return no('source', 'Zuschuss und Anwendungsbereich der NAV prüfen.', t);
  if (request.project !== 'commercial' || request.direction !== 'draw' || request.duration !== 'permanent')
    return no(
      'scope',
      'Das Beispiel gilt für den erstmaligen, dauerhaften Gewerbebezug am Gebäude im Anwendungsbereich der NAV. Unter „Leistung & Sonderfälle“ die Nutzungsdauer prüfen.',
      t,
    );
  const taxable = Math.max(0, Math.round((count - cfg.exemptKW) * 1e6) / 1e6);
  const groups = cfg.groups
    ? [
        ['Gewerbe mit Standardlastprofil', cfg.groups.commercial],
        ['Sonderkunde mit registrierender Leistungsmessung', cfg.groups.special],
      ]
    : [['Niederspannung', t.netCents.lv]];
  const options = groups.map(([label, price]) => ({
    label,
    rate: price / 100,
    net: euroAmount(taxable, price),
  }));
  if (options.some((x) => x.net === null || !(x.rate > 0)))
    return no('data', 'Die Preisposition muss geprüft werden.', t);
  return {
    status: 'conditional',
    tariff: t,
    net: null,
    evidence,
    lowVoltage: { demand: count, exempt: cfg.exemptKW, chargeable: taxable, options },
    message: !taxable
      ? 'Bis 30 kW fällt im Beispiel nach § 11 NAV kein Baukostenzuschuss an. Die Herstellung des Anschlusses kann Kosten verursachen.'
      : cfg.groups
        ? 'Zwei alternative Rechenbeispiele. Kundengruppe und Messung beim Betreiber bestätigen lassen.'
        : 'Rechenbeispiel für einen Gewerbeanschluss in der allgemeinen Versorgung. Geltung der NAV und bestellte Leistung bestätigen lassen.',
  };
}

// The Leipzig table relates kVA and kW for pricing only. Never change the
// engineering input or use a price conversion for the technical application.
export function leipzigScope(q,t) {
 const b=t?.flexReservation;
 if(t?.id!=='bkz-lzg-2027'||t.operator!=='lzg'||t.referenceYear!==2027||t.from!=='2027-01-01'||
 t.provisional!==false||t.charge!=='bkz'||t.direction!=='draw'||t.per!=='kW'||t.source!=='lzg-prices27'||
 b?.operator!==t.operator||b.source!==t.source||b.year!==t.referenceYear||
 b.formula!=='kVA = kW / 0.9'||b.ratioPermille!==900||b.flexBilling!=='mv'||
 b.additionalBasisPoints!==5000||b.reservationBasisPoints!==2500||b.fromKW!==135||
 t.netCents?.[q.billing]!==({lv:7714,'mv-lv':9427,mv:9518,'hv-mv':10358})[q.billing]||
 !['lv','mv-lv','mv','hv-mv'].includes(q.billing)) return false;
 if(q.operator!=='lzg'||q.direction!=='draw'||q.duration!=='permanent'||q.change!=='new'||
 !['datacenter','industry','commercial','charging','heat','electrolyser'].includes(q.project)||
 q.combined==='yes'||q.redundancy==='n1'||q.energyMWh>0||['green','grid'].includes(q.storage)||
 !['lv','mv'].includes(q.level)||q.priceYear!==b.year)return false;
 const kw=powerAt(q,'kW'),kva=powerAt(q,'kVA');
 if(q.pairedPower!=null&&(!(kw>0)||!(kva>0)))return false;
 if(kw!==null&&kva!==null&&Math.round(kw*1e6)*1000!==Math.round(kva*1e6)*b.ratioPermille)return false;
 if(q.level==='lv'&&(!(kw>0)||kw>135))return false;
 return true;
}

// RheinNetz prints two separately rounded prices. A project may specify
// both values. Use the entered main unit, never sum or derive a second price.
function rheinPrice(request, matches, sources) {
  const basis = units.get(request.unit)?.[0];
  const proof = sources['rng-price'];
  if (
    !basis || matches.length !== 2 ||
    proof?.sha256 !== '4907e4fbb92c6c2cf25673485108baa1bb33574f8731ae2b23cbd3a19b700422' ||
    proof.policy !== 'manual' ||
    !['kW', 'kVA'].every((per) =>
      matches.some((row) =>
        row.id === 'bkz-rng-2027-' + per.toLowerCase() &&
        row.source === 'rng-price' && row.per === per && row.provisional === false &&
        ['hv', 'hv-mv', 'mv', 'mv-lv', 'lv'].every((key) => Number.isSafeInteger(row.netCents?.[key]) && row.netCents[key] > 0) &&
        (per === 'kW' ? row.lowVoltage?.guidance === 'rng-nav' : !row.lowVoltage)
      )
    )
  ) return null;
  // Low voltage needs an explicitly supplied active demand for the NAV allowance.
  const unit = basis === 'active' || request.billing === 'lv' ? 'kW' : 'kVA';
  return matches.find((t) => t.per === unit);
}

export function quoteBKZ(request, tariffs, sources) {
  const no = (name, message, tariff = null) => ({ status: name, net: null, message, tariff });
  const { operator, billing, priceYear: year } = request;
  if (!operator || !['selected', 'directory', 'verified'].includes(request.operatorBasis))
    return no('operator', 'Wählen Sie für das Rechenbeispiel einen Netzbetreiber.');
  if (!['draw', 'both'].includes(request.direction))
    return no('direction', 'Bei reiner Einspeisung ist der Bezugstarif nicht anwendbar.');
  if (!Number.isInteger(year) || year < 2027) return no('date', 'Ein Preisjahr ab 2027 ist erforderlich.');
  const matches = tariffs.filter(
    (t) =>
      t.operator === operator &&
      t.charge === 'bkz' &&
      t.direction === 'draw' &&
      t.referenceYear === year &&
      t.from === year + '-01-01',
  );
  const dual = operator === 'rng' && year === 2027;
  const t = dual ? rheinPrice(request, matches, sources) : matches.length === 1 ? matches[0] : null;
  if (!t) return no('unavailable', 'Für dieses Jahr liegt kein eindeutiges Preisblatt vor.');
  const src = sources[t.source];
  if (!src || src.policy === 'external' || !validDay(src.checked))
    return no('source', 'Quellennachweis prüfen.');
  const hasLV = billing === 'lv' && Boolean(t.lowVoltage || t.apparentLV);
  if ((!hasLV && !Object.hasOwn(t.netCents, billing)) || !Object.hasOwn(BILLING, billing))
    return no('billing', 'Abrechnungsebene mit dem Netzbetreiber klären.', t);
  const scope = { hv: ['hv'], 'hv-mv': ['mv', 'hv'], mv: ['mv'], 'mv-lv': ['lv', 'mv'], lv: ['lv'] };
  if (!scope[billing]?.includes(request.level))
    return no('billing', 'Abrechnungs- und Spannungsebene explizit abgleichen.', t);
  if (request.change !== 'new')
    return no(
      'change',
      'Bei einer Erhöhung zuerst die bereits bezahlte und neu zu berechnende Leistung klären.',
      t,
    );
  if ((operator==='lzg'||t.flexReservation) && !leipzigScope(request,t)) return no('scope','Für diesen Fall die Grundlage des Zuschusses, bestellte Leistung und Abrechnung mit Netz Leipzig bestätigen. Keine Berechnung bei abweichenden kW- und kVA-Angaben, Mischbetrieb oder Sonderanschlüssen.',t);
  if (operator === 'swd') {
    if (t.source !== 'swd-price' || t.per !== 'kW' || t.provisional !== false ||
        t.netCents.lv !== 15757 || t.netCents.mv !== 10614 || t.netCents['mv-lv'] !== 13283 ||
        t.lowVoltage?.guidance !== 'swd-nav' || t.lowVoltage?.exemptKW !== 30)
      return no('source', 'Ausgabe und Spalten des Schwedter Preisblatts prüfen.', t);
    if (request.duration !== 'permanent' || request.redundancy !== 'single' ||
        request.direction !== 'draw' ||
        !['industry','commercial','charging','heat','electrolyser','datacenter'].includes(request.project))
      return no('scope', 'Nur für einen dauerhaften, einfachen Bezugsanschluss. Sonderfälle mit dem Betreiber klären.', t);
  }
  if (dual) {
    if (request.project === 'storage' || request.project === 'mixed' || request.direction !== 'draw')
      return no('special', 'Speicher und kombinierte Anschlüsse individuell mit RheinNetz klären.', t);
    if (request.duration !== 'permanent' || request.redundancy !== 'single' ||
        !['commercial', 'industry', 'charging', 'heat', 'electrolyser', 'datacenter'].includes(request.project))
      return no('scope', 'Nur für einen einfachen, dauerhaften Bezugsanschluss. Sonderfälle mit RheinNetz klären.', t);
    if (billing === 'lv' && powerAt(request, 'kW') === null)
      return no('dimension', 'Für die 30-kW-Grenze in Niederspannung den tatsächlichen Bezug zusätzlich in kW angeben. Kein angenommener Leistungsfaktor.', t);
  }
  if (billing === 'lv' && t.apparentLV) return apparentBranch(request, t, sources, no);
  if (t.priceBasis) {
    const annual = sources[t.priceBasis.annualSource];
    if (
      !annual ||
      annual.policy === 'external' ||
      !validDay(annual.checked) ||
      ![1, 5].includes(t.priceBasis.window) ||
      !(t.priceBasis.annualCents?.[billing] > 0) ||
      (t.priceBasis.window === 1 && t.priceBasis.annualCents[billing] !== t.netCents[billing])
    )
      return no('source', 'Jahresleistungspreis und Zuschussblatt zusammen prüfen.', t);
  }
  const count = powerAt(request, t.per, 'additional');
  if (count === null)
    return no(
      'dimension',
      'Das Preisblatt rechnet in ' + t.per + ' ab. Passende bestellte Bezugsleistung erforderlich.',
      t,
    );
  if (count > 1e6)
    return no('range', 'Berechnungen sind bis 1.000 MW beziehungsweise 1.000 MVA möglich.', t);
  if (hasLV) return commercialBranch(request, t, sources, count, no);
  if (billing === 'lv')
    return no(
      'threshold',
      'In der Niederspannung sind Schwellen, Freigrenzen und die Vertragsbedingungen zu prüfen.',
      t,
    );
  const store = request.project === 'storage';
  const network = t.networkStorage;
  if (store && network) {
    const evidence = sources[network.source];
    if (
      network.source === t.source ||
      evidence?.policy !== 'manual' ||
      !validDay(evidence.checked) ||
      t.provisional ||
      t.per !== 'kW' ||
      !['mv', 'hv'].includes(billing) ||
      request.level !== billing ||
      !network.billing?.includes(billing)
    )
      return no('special', 'Eine gesonderte Speicherregel für diese Abrechnungsebene ist nicht belegt.', t);
    if (request.storage !== 'grid' || request.combined !== 'no' || request.duration !== 'permanent')
      return no(
        'special',
        'Das Speicherbeispiel gilt nur für einen dauerhaften Netzbezug ohne gemeinsamen Netzpunkt mit einer EE-Anlage. Angaben unter „Leistung & Sonderfälle“ prüfen.',
        t,
      );
  } else if (store || request.project === 'mixed')
    return no(
      'special',
      'Speicher und Mischanlagen erfordern eine gesonderte Prüfung von Bezug, Betriebsweise und Vereinbarung.',
      t,
    );
  const cents = t.netCents[billing];
  if (!Number.isSafeInteger(cents) || cents < 0)
    return no('data', 'Die Preisposition muss geprüft werden.', t);
  const amount = Math.round(count * 1e6);
  if (!Number.isSafeInteger(amount) || !amount) return no('precision', 'Bezugsleistung prüfen.', t);
  // Round once at the end. Integer micro-units prevent half-cent drift.
  const total = euroAmount(count, cents);
  if (total === null) return no('precision', 'Preisposition und Bezugsleistung prüfen.', t);
  return {
    status: t.provisional ? 'provisional' : 'example',
    net: total,
    tariff: t,
    rate: cents / 100,
    count,
    unit: t.per,
    source: src.url,
    evidence: [
      t.source,
      ...(store ? [network.source] : []),
      ...(t.priceBasis ? [t.priceBasis.annualSource] : []),
    ],
    message: dual
      ? 'Rechenbeispiel mit der Hauptangabe in ' + request.unit + '. Nur die Preisspalte je ' + t.per +
        ' wird angesetzt. Die vereinbarte Abrechnung bei RheinNetz klären. Der Betrag sagt nichts über freie Leistung aus.'
      : store
      ? 'Beispiel für einen netzgekoppelten Graustromspeicher. Voller bestellter Netzbezug ohne Nachlass angenommen. Die Einspeisung und der Energieinhalt erhöhen diesen Ansatz nicht. Mit dem Netzbetreiber bestätigen.'
      : 'Rechenbeispiel für den Baukostenzuschuss netto. Abrechnungsebene, Bestellung und Anwendbarkeit bestätigen lassen.',
  };
}
