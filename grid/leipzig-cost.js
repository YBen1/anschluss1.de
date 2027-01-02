import {leipzigExample,leipzigLimit} from './leipzig.js';

const qty=n=>n.toLocaleString('de-DE',{maximumFractionDigits:6});
const money=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});

export function leipzigText(ex){
 const from=ex.derived?
  qty(ex.kva)+' kVA × 0,9 = '+qty(ex.kw)+' kW als Rechengröße laut Preisblatt. Die Wirkleistung für den Antrag bleibt offen. ':
  qty(ex.kw)+' kW aus Ihren Angaben. ';
 const base=qty(ex.kw)+' kW × '+money(ex.rate)+'/kW = '+money(ex.net)+' netto für festen Bezug.';
 const amount=ex.reserve===null?'Unter 135 kW ergibt sich aus Abschnitt 3 keine Reservierungspflicht.':
  'Ab 135 kW ist eine Reservierung vorgesehen. 25 % des Zuschusses entsprechen hier '+money(ex.reserve)+' auf Nettobasis. Die Gebühr wird nach Vertrag verrechnet.';
 return from+base+' '+amount;
}

export function leipzigResult(r,raw){
 const x=leipzigLimit(r,raw);
 if(!x)return typeof raw==='string'&&!raw.trim()?'Geben Sie eine mögliche Grenze für die Entnahme ein.':
  'Bitte in kW angeben, größer als 0 und kleiner als die Leistung im Beispiel. Tausendertrennzeichen weglassen.';
 return qty(x.low)+' kW zum vollen Satz und '+qty(x.rest)+' kW zum halben Satz. '+
  'Beispiel mit Flexibilität · '+money(x.net)+' netto. Unterschied zum festen Bezug · '+money(x.saving)+'. '+
  (x.reserve===null?'':'25 % zur Reservierung · '+money(x.reserve)+' auf Nettobasis, später verrechenbar. ')+
  'Bestellleistung, mögliche Einschränkungen, Berechnungsbasis und Verrechnung schriftlich bestätigen lassen.';
}

export function leipzigHTML(r,see,print=false){
 const ex=leipzigExample(r);
 if(!ex)return '';
 const heading=ex.derived?'Preisbeispiel aus kVA · nur für die Kalkulation':'Flexibler Bezug und Reservierung';
 const core='<p>'+leipzigText(ex)+'</p><p class="hint">Nur für direkten Bezug in Mittelspannung bei Netz Leipzig im Jahr 2027. Die Herstellung wird gesondert kalkuliert. Kosten und Anschlussmöglichkeit sind offen.</p>';
 const note='<p>Nur mit einer entsprechenden Vereinbarung halbiert sich der Zuschuss für den Anteil oberhalb der begrenzten zulässigen Entnahme.</p>';
 if(print)return '<h3>'+heading+'</h3>'+core+note+see(ex.sources);
 return '<details class="evidence house-cost" data-leipzig-cost><summary>'+heading+'</summary>'+core+note+
  '<label>Angenommene Entnahmegrenze in kW<input type="text" inputmode="decimal" maxlength="20" autocomplete="off" data-leipzig-limit></label>'+
  '<p role="status" aria-atomic="true" data-leipzig-result>'+leipzigResult(r,'')+'</p>'+
  '<p class="hint">Dieser Vergleich bleibt im geöffneten Fenster. Er ändert weder die Antragsdaten noch die Standortbewertung.</p>'+see(ex.sources)+'</details>';
}
export function bindLeipzig(body,r){
 const el=body.querySelector('[data-leipzig-cost]');
 if(!el)return;
 const box=el.querySelector('[data-leipzig-limit]'),out=el.querySelector('[data-leipzig-result]');
 if(box&&out)box.oninput=()=>{out.textContent=leipzigResult(r,box.value);};
}
