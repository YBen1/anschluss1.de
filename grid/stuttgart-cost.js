import {stuttgartTable,stuttgartFuse} from './stuttgart.js';
const money=n=>(n/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});

export function stuttgartResult(r,value){
 if(value==='')return 'Nur eine abgestimmte Sicherungsstufe auswählen. Die Software legt den Anschluss nicht aus.';
 const result=stuttgartFuse(r,value);
 if(!result)return 'Die gewählte Tabellenstufe und der eingetragene Bedarf passen nicht zusammen oder die Wirkleistung fehlt. Auslegung und Zuschuss beim Betreiber klären.';
 return 'Baukostenzuschuss für 3 × '+result.amp+' A · '+money(result.net)+' netto. Laut Tabelle entsprechen dieser Stufe '+result.kw+' kW. Die ersten 30 kW sind bereits ausgenommen.';
}

export function stuttgartHTML(r,see){
 const t=stuttgartTable(r);
 if(!t)return '';
 return '<details class="evidence house-cost" data-stg-fuse><summary>Zuschuss nach Sicherungsstufe · Stuttgart 2027</summary>'+
  '<p>Für neue gewerbliche Hausanschlüsse in Niederspannung nennt der Betreiber feste Stufen. Die Sicherung muss mit dem Fachbetrieb abgestimmt sein.</p>'+
  '<label>Bestätigte Netzanschlusssicherung<select data-stg-amps><option value="">Noch offen</option>'+
  t.rows.map(([a])=>'<option value="'+a+'">3 × '+a+' A</option>').join('')+
  '</select></label><p role="status" aria-atomic="true" data-stg-amount>'+stuttgartResult(r,'')+'</p>'+
  '<p class="hint">Nur ein Rechenbeispiel. Herstellung, Leitungsweg und höhere Sicherungsstufen individuell prüfen. Die Auswahl ändert keine Antragsdaten.</p>'+
  see([t.source,'stg-bkz',t.law])+'</details>';
}
export function bindStuttgart(body,r){
 const el=body.querySelector('[data-stg-fuse]');
 if(!el)return;
 const choice=el.querySelector('[data-stg-amps]'),out=el.querySelector('[data-stg-amount]');
 if(choice&&out)choice.onchange=()=>{out.textContent=stuttgartResult(r,choice.value);};
}
