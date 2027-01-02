// Stuttgart Netze, first MS round. No local threshold or score inferred.
import {powerAt,validDay} from './power.js';
import {explicitOperator} from './project.js';
const prefix='stg-ms-';
export function stuttgartDocuments(p,q){
 if(!p.id?.startsWith(prefix)||p.operators.join('/')!=='stg'||p.levels.join('/')!=='mv')return p;
 const docs=p.documents.slice();
 docs.push('Netzrückwirkungen mit der Elektrofachkraft prüfen. Das Antragsblatt nennt Blindleistungskompensation, Lichtbogenöfen, Motoren ab 50 kVA, Schweißmaschinen ab 20 kVA und Stromrichter ab 50 kVA.');
 if(p.id==='stg-ms-feed'||!p.sources.includes('stg-proof')||!p.sources.includes('stg-guide'))return {...p,documents:docs};
 docs.push('Bei Teilnahme die örtlichen Nachweisstufen bestätigen. Die folgenden Punkte orientieren sich an der Empfehlung des VfEW.',
  'Fläche · Gemarkung, Flurstück, aktuellen Grundbuchauszug und exklusive Verhandlung oder weitergehendes Nutzungsrecht für das konkrete Projekt belegen.',
  'Genehmigung · Verfahren, zuständige Behörden und dokumentierte Rückmeldungen zusammenstellen. Genehmigung oder belastbare Einordnung einer Genehmigungsfreiheit beilegen, wenn vorhanden.',
  'Übergabestation · Komponenten, einpoligen Schaltplan und Lieferstand nachweisen. Angebote oder Bindungen dem Vorhaben zuordnen. Sensible Preise schwärzen, zeitliche Verfügbarkeit erkennbar lassen.');
 if(q.change==='increase')docs.push('Standortbindung · Anschlussvertrag, bisherige Nutzung und Zusammenhang mit dem Ausbau des bestehenden Betriebs dokumentieren.');
 if(q.project==='heat')docs.push('Bei einem Wärmenetz die Bindung an das Versorgungsgebiet und die Abnahme anhand von Verträgen oder Vorverträgen und Wärmekonzept klären.');
 docs.push('Wartezeit · Eingang eines vollständigen, prüffähigen Antrags und bisherigen Verlauf nachweisen. Eine erste Auskunft allein zählt im Verbandsmodell nicht.');
 return {...p,documents:docs};
}
function active(r){
 const q=r?.req;
 if(!q||!explicitOperator(q)||r.operator?.id!=='stg'||q.operator!=='stg'||r.state!=='DE-BW'||
    r.outOfArea||r.levelConflict||r.routeGate||r.held||r.pending?.length||r.holds?.length||r.zeroRound?.length||
    r.locality?.canAddress===false||r.transfer?.canAddress===false||!validDay(r.day)||r.applicable?.length!==1)return null;
 const x=r.applicable[0],p=x.profile;
 if(x.onDay!==r.day||x.blocked||!x.proof?.current||!['possible','clarify'].includes(x.fit)||
    p.status!=='operator-guide'||p.operators.join('/')!=='stg'||p.levels.join('/')!==q.level)return null;
 return x;
}
export function stuttgartQuestions(r){
 const x=active(r),p=x?.profile,q=r?.req;
 if(!p||!p.id.startsWith(prefix)||q.level!=='mv'||!p.sources.includes('stg-steps'))return [];
 const lines=['Bitte bestätigen Sie, welche Geräte für die Beurteilung der Netzrückwirkungen anzugeben sind und welche Ausgaben der Anmeldeblätter gelten.'];
 if(p.id==='stg-ms-feed'||!p.sources.includes('stg-guide'))return lines;
 const first=p.events.find(e=>e.kind==='deadline'&&e.source==='stg-steps');
 if(!first||!validDay(first.date))return lines;
 lines.push('Besteht für dieses Vorhaben ein Engpass und gilt das Punkteverfahren? Bitte nennen Sie die vor Ort geltende Leistungsgrenze, die erforderlichen Nachweise und den Übermittlungsweg.');
 if(r.day<=first.date&&first.date==='2027-03-31')lines.push('Zu welcher Uhrzeit müssen am 31. März 2027 alle Unterlagen für die erste Vergabe eingegangen sein?');
 if(p.id==='stg-ms-battery')lines.push('Können wir für den Netzspeicher beide Leistungsrichtungen gemeinsam anmelden? Bitte prüfen Sie den Anschlusspunkt für Bezug und Einspeisung.');
 if(p.id==='stg-ms-mixed')lines.push('Sind bei gemeinsamer Nutzung des Netzpunkts Bezug und eine Einspeisung nach EEG oder KWKG getrennt zu beantragen?');
 return lines;
}
export function stuttgartTable(r){
 const row=active(r),p=row?.profile,t=r?.quote?.tariff,b=t?.fuseTable,q=r?.req;
 if(!p||p.id!=='stg-lv-new'||row.fit!=='possible'||q.change!=='new'||q.direction!=='draw'||q.project!=='commercial'||
    q.duration!=='permanent'||q.redundancy==='n1'||q.combined==='yes'||q.energyMWh>0||['green','grid'].includes(q.storage)||
    q.level!=='lv'||q.billing!=='lv'||q.priceYear!==2027||r.day<t?.from||!validDay(q.targetDate)||q.targetDate<r.day||q.targetDate>'2027-12-31'||
    r.quote.status!=='threshold'||t?.id!=='bkz-stg-2027'||t.operator!=='stg'||t.per!=='kW'||t.provisional!==false||t.netCents.lv!==6481||
    t.source!=='stg-bkz'||t.from!=='2027-01-01'||t.referenceYear!==2027||b?.source!=='stg-nav'||b.type!=='stg-connection-2027'||
    b.law!=='nav-main'||b.rule!=='nav-bkz'||b.exemptKW!==30||b.poles!==3||b.unit!=='net-cents'||
    !p.sources.includes(t.source)||!p.sources.includes(b.law)||!p.sources.includes(b.source)||
    !Array.isArray(b.rows)||b.rows.length!==9)return null;
 const amps=[50,63,80,100,125,160,200,224,250],kw=[30,39,50,62,78,100,125,140,156];
 if(b.rows.some((v,i)=>!Array.isArray(v)||v.length!==3||v[0]!==amps[i]||v[1]!==kw[i]||v[2]!==6481*(kw[i]-30)))return null;
 return b;
}
export function stuttgartFuse(r,input){
 const b=stuttgartTable(r);
 if(!b||typeof input!=='string')return null;
 const row=b.rows.find(v=>String(v[0])===input),kw=powerAt(r.req,'kW');
 if(!row||kw===null||kw<=0||kw>row[1])return null;
 return {amp:row[0],kw:row[1],net:row[2]};
}
