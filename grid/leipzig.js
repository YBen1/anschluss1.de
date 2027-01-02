import {powerAt,validDay,leipzigScope} from './power.js';
import {explicitOperator} from './project.js';

const million=1000000n;
function roundCents(n,d){
 const v=(n+d/2n)/d;
 return v<=BigInt(Number.MAX_SAFE_INTEGER)?Number(v):null;
}
function micro(value){
 const n=Math.round(value*1e6);
 return value>0&&value<=1e6&&Number.isSafeInteger(n)&&Math.abs(value-n/1e6)<1e-10?BigInt(n):null;
}
// For an entry in apparent power, the published table defines a price
// equivalent only. Its value never enters the main quote, ranking or forms.
// Never compute the reservation from the discounted tranche by itself.
export function leipzigExample(r){
 const q=r?.req,t=r?.quote?.tariff;
 if(!q||!explicitOperator(q)||q.operator!=='lzg'||r.operator?.id!==q.operator||
    r.state!=='DE-SN'||q.level!=='mv'||q.billing!=='mv'||!leipzigScope(q,t)||
    r.outOfArea||r.levelConflict||r.routeGate||r.held||r.pending?.length||r.holds?.length||
    r.zeroRound?.length||r.locality?.canAddress===false||r.transfer?.canAddress===false||
    !validDay(r.day)||r.day<t.from||r.day>'2027-12-31'||!validDay(q.targetDate)||
    q.targetDate<r.day||q.targetDate>'2027-12-31'||!Array.isArray(r.applicable))return null;
 const matches=r.applicable.filter(x=>x.profile?.id==='lzg-new-mv');
 if(matches.length!==1)return null;
 const row=matches[0],p=row.profile;
 if(row.onDay!==r.day||row.fit!=='possible'||row.blocked||!row.proof?.current||
    p.method!=='application'||p.channel!=='email'||!p.sources.includes(t.source)||
    p.operators?.length!==1||p.operators[0]!=='lzg'||p.levels?.length!==1||p.levels[0]!=='mv'||
    !p.eligibility?.projects?.includes(q.project))return null;
 const b=t.flexReservation,rate=t.netCents.mv;
 const kw=powerAt(q,'kW'),kva=powerAt(q,'kVA');
 const derived=kw===null;
 if(derived?r.quote.status!=='dimension':r.quote.status!=='example')return null;
 if(derived&&micro(kva)===null)return null;
 const amount=micro(derived?kva*b.ratioPermille/1000:kw);
 if(!amount)return null;
 const net=roundCents(amount*BigInt(rate),million);
 if(net===null||net<1||(!derived&&Math.round(r.quote.net*100)!==net))return null;
 const due=amount>=BigInt(b.fromKW)*million;
 const reserve=due?roundCents(BigInt(net)*BigInt(b.reservationBasisPoints),10000n):null;
 return {net,reserve,derived,kva,kw:Number(amount)/1e6,rate,terms:b,sources:[b.source],
 task:'Netz Leipzig um eine Bestätigung der bestellten Wirkleistung und der Entnahmegrenze bitten. '+(due?'Reservierung und spätere Verrechnung klären.':'Die maßgebliche Leistung für die Reservierung prüfen.')};
}

export function leipzigLimit(r,input){
 const ex=leipzigExample(r);
 if(!ex)return null;
 if(typeof input!=='string'||input.length>20)return null;
 const raw=input.trim();
 if(!/^(?:0|[1-9]\d{0,6})(?:[,.]\d{1,6})?$/.test(raw))return null;
 const kw=Number(raw.replace(',','.'));
 const low=micro(kw),high=micro(ex.kw);
 if(!low||!high||low>=high)return null;
 const rest=high-low;
 const units=low*10000n+rest*BigInt(ex.terms.additionalBasisPoints);
 const net=roundCents(units*BigInt(ex.rate),million*10000n);
 if(net===null||net<1)return null;
 const reserve=ex.reserve===null?null:roundCents(BigInt(net)*BigInt(ex.terms.reservationBasisPoints),10000n);
 return {low:kw,rest:Number(rest)/1e6,net,reserve,saving:ex.net-net};
}
