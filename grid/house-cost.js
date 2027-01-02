import {houseExample,houseTariff} from './house.js';
import {escapeHTML as h} from './markup.js';
const money=n=>(n/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});

export function houseHTML(r,sources){
 const t=houseTariff(r);
 if(!t)return '';
 return '<details class="evidence house-cost" data-house-cost><summary>Hausanschluss · Herstellung 2027 abschätzen</summary>'+
 '<p>Beispiel für einen neuen, dauerhaften Hausanschluss bei WEMAG Netz. Für die angesetzte Größe und den Anschlussort die Geltung des Preisblatts mit dem Fachbetrieb prüfen.</p>'+
 '<div class="house-fields">'+
 '<label>Endpunkt<select data-house="end"><option value="">Bitte wählen</option><option value="building">Hausanschlusskasten</option><option value="pillar">Eigene Zähleranschlusssäule an der Grenze</option></select></label>'+
 '<label>Absicherung je Phase (A)<input inputmode="numeric" data-house="amps" placeholder="z. B. 63" maxlength="4" autocomplete="off"></label>'+
 '<label>Anschlusslänge (m)<input inputmode="decimal" data-house="length" maxlength="8" placeholder="z. B. 20,8" autocomplete="off"></label>'+
 '<label>Kabelgraben<select data-house="excavation"><option value="">Eigenleistung klären</option><option value="none">Ohne Eigenleistung</option><option value="credit">Mit bestätigter Gutschrift</option></select></label>'+
 '<label hidden data-house-own>Eigener Graben (ganze m)<input inputmode="numeric" data-house="own" maxlength="3" autocomplete="off"></label>'+
 '</div><p class="hint">Länge vom Abzweig im Niederspannungsnetz bis zur Hausanschlusssicherung. Die Säulenpauschale gilt für eine selbst gestellte Zähleranschlusssäule bis 3 × 100 A und 10 m.</p>'+
 '<p>Standard für dieses Beispiel · ein Anschluss, 400 V Drehstrom, Graben 30 cm breit und 70 cm tief, höchstens 3,5 m² Oberflächenaufbruch und keine Sonderarbeiten.</p>'+
 '<label>Preisblatt und Standardfall<select data-house="scope"><option value="">Noch zu prüfen</option><option value="standard">Geltung und Standardfall bestätigt</option><option value="special">Abweichung oder Mehraufwand</option></select></label>'+
 '<div class="house-answer" role="status" aria-atomic="true" data-house-answer></div>'+
 '<p class="hint">Nur Herstellung netto. Baukostenzuschuss, Kundentechnik und weitere Kosten separat prüfen. Diese Eingaben bleiben bis zum Schließen hier und ändern die Projektkalkulation nicht.</p>'+
 '<details><summary>Wie wird geprüft?</summary><p>Beim Hausanschlusskasten zählen volle Meter. Für den gewählten Strom prüfen wir bei symmetrischer Last die rechnerische Obergrenze von √3 × 0,4 kV × Strom je Phase. Auch die Wirkleistung darf diese Grenze zahlenmäßig nicht überschreiten. Das ersetzt keine Auslegung.</p>'+
 sources([t.priceSource,t.termsSource,'weg-lv-tab27','ac-symmetric'])+'</details></details>';
}
export function houseResult(answer,t){
 if(answer.netCents===null)return '<p>'+h(answer.reason)+'</p>';
 const base=answer.column?'Säulenpauschale '+money(answer.base):'Grundpreis '+money(answer.base)+' + '+answer.full+' m × '+money(answer.rate);
 const credit=answer.minus?' − '+answer.own+' m × '+money(t.trenchCreditPerMetre):'';
 return '<p><strong>'+h(money(answer.netCents))+' netto</strong> · Preisbeispiel</p><p>'+h(base+credit)+'</p>';
}
export function bindHouse(body,r){
 const root=body.querySelector('[data-house-cost]');
 if(!root)return;
 const t=houseTariff(r);
 if(!t){root.remove();return}
 const q=k=>root.querySelector('[data-house="'+k+'"]');
 const paint=()=>{
 const data=Object.fromEntries(['end','length','amps','excavation','own','scope'].map(k=>[k,q(k).value]));
 const own=data.excavation==='credit'&&data.end==='building';
 root.querySelector('[data-house-own]').hidden=!own;
 if(!own)q('own').value='';
 root.querySelector('[data-house-answer]').innerHTML=houseResult(houseExample(r,data),t);
 };
 root.addEventListener('input',paint);
 root.addEventListener('change',paint);
 paint();
}
