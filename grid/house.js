// WEMAG Netz, Niederspannung. Eine Abschätzung der Herstellung ist kein BKZ.
// Nie aus kW / kVA eine Sicherung oder aus einer Kartenentfernung die Trasse ableiten.
import {validDay, powerAt} from './power.js';
import {explicitOperator} from './project.js';

export function houseDocuments(p,q){
 const set=p.house?.plans?.[q.change];
 if(p.id!=='wem-demand-lv'||!['increase','new'].includes(q.change)||!set)return p;
 return {...p, documents:[...p.documents,...set.documents,...set.tasks,set.conditional]};
}

export function houseRoute(r){
 const q=r?.req;
 if(!q||!explicitOperator(q)||r.operator?.id!=='wem'||q.operator!=='wem'||q.direction!=='draw'||q.level!=='lv'||
   q.duration!=='permanent'||!['new','increase'].includes(q.change)||q.redundancy==='n1'||q.combined==='yes'||
   q.energyMWh>0||['green','grid'].includes(q.storage)||r.outOfArea||r.levelConflict||r.routeGate||r.held||
   r.pending?.length||r.holds?.length||r.zeroRound?.length||r.locality?.canAddress===false||r.transfer?.canAddress===false||
   !validDay(r.day)||!r.operator.states?.includes(r.state)||!Array.isArray(r.applicable))return null;
 const matches=r.applicable.filter(t=>t.profile?.id==='wem-demand-lv');
 if(matches.length!==1)return null;
 const x=matches[0];
 if(x.onDay!==r.day||x.profile.method!=='application'||x.profile.channel!=='portal')return null;
 const p=x?.profile,pack=p?.house;
 if(!pack||x.fit!=='possible'||x.blocked||!x.proof?.current||!pack.plans?.[q.change]||
    p.operators?.length!==1||p.operators[0]!=='wem'||p.levels?.length!==1||p.levels[0]!=='lv'||
    !p.eligibility?.projects?.includes(q.project)||p.entryLink!=='weg-portal')return null;
 return p;
}

// Used for the public calculation and the separate private aid. The estimate
// is never added to manually entered scenarios. The year limits the example,
// not the possible date of a request or any agreement with the operator.
export function houseTariff(r){
 const t=houseRoute(r)?.house.tariff,q=r?.req;
 if(q?.change!=='new'||t?.id!=='wem-house-2027'||t.basis!=='net-cents'||t.currency!=='EUR'||
   r.day<t.from||r.day>t.through||!validDay(q.targetDate)||q.targetDate<t.from||q.targetDate>t.through||
   q.targetDate<r.day || !(powerAt(q, 'kW')>0||powerAt(q,'kVA')>0))return null;
 return t;
}
const numberOf=(val,pattern)=>{
 if(!['number','string'].includes(typeof val))return null;
 const s=String(val).trim();
 if(!pattern.test(s))return null;
 return Number(s.replace(',','.'));
};
const missing=reason=>({netCents:null,reason});

export function houseExample(r,input={}){
 const t=houseTariff(r);
 const answer=housePrice(t,input);
 if(answer.netCents===null)return answer;
 // Only a necessary condition at rated voltage. No sizing of fuses, estimated
 // power factor or substitution of apparent and active power for each other.
 const amps=Number(input.amps);
 const ceiling=Math.sqrt(3)*.4*amps;
 const p=powerAt(r.req,'kW'),s=powerAt(r.req,'kVA');
 if((p!=null&&p>ceiling)||(s!=null&&s>ceiling))return missing('Leistung und Absicherung passen im Modell mit 400 V Drehstrom nicht zusammen. Beide Angaben vom Fachbetrieb prüfen lassen.');
 return answer;
}

export function housePrice(t,input={}){
 if(!t||t.id!=='wem-house-2027'||t.basis!=='net-cents'||t.currency!=='EUR')return missing('Kein geprüftes Preisbeispiel für dieses Projekt.');
 if(!['building','pillar'].includes(input.end))return missing('Bitte Lage des Anschlusses wählen.');
 const amps=numberOf(input.amps,/^[1-9]\d{0,3}$/),metres=numberOf(input.length,/^(?:0|[1-9]\d{0,4})(?:[.,]\d{1,2})?$/);
 if(!amps||!metres)return missing('Absicherung je Phase in A und bestätigte Anschlusslänge in m ergänzen.');
 if(metres>=t.individualFromMetres)return missing('Ab 100 m kalkuliert WEMAG Netz individuell. Die Betragszeilen reichen bis 100 m. Die Sonderregel nennt bereits 100 m.');
 if(input.scope==='special')return missing('Sonderaufwand erfordert eine individuelle Kalkulation durch WEMAG Netz.');
 if(input.scope!=='standard')return missing('Anwendbarkeit und Grabenprofil für einen einzelnen, dauerhaften Hausanschluss bestätigen.');
 const column=input.end==='pillar';
 const tier=column?t.pillar:t.tiers.find(row=>amps<=row.upToAmps);
 if(!tier||amps>tier.upToAmps||(column&&metres>tier.upToMetres))
  return missing(column?'Die Pauschale für die gestellte Säule setzt höchstens 3 × 100 A und höchstens 10 m voraus.':'Oberhalb 3 × 200 A ist ein individuelles Angebot nötig.');
 if(!['none','credit'].includes(input.excavation))return missing('Eigenleistung klären, damit kein Betrag unterstellt wird.');
 const credit=input.excavation==='credit';
 if(credit&&column)return missing('Eine Gutschrift zusammen mit der Säulenpauschale bei WEMAG Netz klären.');
 const own=credit?numberOf(input.own,/^[1-9]\d?$/):0;
 if(credit&&(own===null||own>metres))return missing('Nur bestätigte ganze Meter eigener Grabenarbeit bis zur Anschlusslänge ansetzen.');
 const full=Math.floor(metres),line=column?0:tier.perFullMetre*full,minus=own*t.trenchCreditPerMetre;
 const amount=tier.base+line-minus;
 if(!Number.isSafeInteger(amount)||amount<=0)return missing('Preisbestandteile beim Netzbetreiber prüfen.');
 return {netCents:amount,base:tier.base,line,minus,own,full,rate:column?null:tier.perFullMetre,column};
}

export function houseQuestions(r) {
 const p=houseRoute(r);
 if(!p)return [];
 return [
  r.req.change==='increase'?
  'Für die Erhöhung planen wir Flurkartenauszug, Lageplan mit Gebäude und Geschosszeichnung des Anschlussraums ein. Welche Nachweise zum bisherigen Vertrag und welche Zustimmung benötigen Sie zusätzlich?':
  'Für den Neuanschluss planen wir Lageplan oder Flurkarte mit Gebäude und Geschosszeichnung des Anschlussplatzes ein. Benötigen Sie auch den einpoligen Übersichtsplan der Hauptstromversorgung?',
  'Bitte bestätigen Sie den Anschlussweg, die technischen Anforderungen und Termine. Bitte trennen Sie im Kostenangebot Netzanschluss und einen etwaigen Baukostenzuschuss.'
 ];
}
