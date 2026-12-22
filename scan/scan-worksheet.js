'use strict';
/* Local device worksheet: never connects to Card Ladder or stores passwords. */
(()=>{
 const id=x=>document.getElementById(x),KEY='wfcs_cardladder_scan_worksheet_2026',known={
  'psa:76348579':{card:'2022 Pokémon Lost Origin Giratina V #186 Alternate Full Art',url:'https://www.cardladder.com/ladder/card/2022-pokemon-sword-shield-lost-origin-giratina-v-alternate-full-art-186-psa-10'}
 };
 let active=null;
 const money=n=>typeof n==='number'?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
 const read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch{return[]}};
 const save=rows=>{try{localStorage.setItem(KEY,JSON.stringify(rows.slice(0,300)));return true}catch{return false}};
 const number=idName=>{const t=id(idName).value.trim();if(!t)return null;const n=Number(t);return Number.isFinite(n)&&n>=0?n:null};
 function average(){const nums=['ledger-comp1','ledger-comp2','ledger-comp3'].map(number).filter(v=>v!==null);const n=nums.length?Math.round(nums.reduce((a,b)=>a+b,0)/nums.length*100)/100:null;id('ledger-average').textContent=money(n);return n}
 function choose(key){
  const row=read().find(x=>x.key===key);if(!row)return;
  active=key;id('ledger-save').disabled=false;
  id('ledger-selected').textContent=row.grader.toUpperCase()+' #'+row.cert+' • '+(row.reviewedAt?'REVIEW SAVED':'AWAITING REVIEW');
  id('ledger-name').value=row.card||'';id('ledger-value').value=row.clValue??'';
  for(let i=1;i<=3;i++)id('ledger-comp'+i).value=row.comps?.[i-1]??'';
  average();
  const link=known[key]?.url||'https://app.cardladder.com/sales-history';
  id('ledger-open-card').href=link;
  id('ledger-open-card').textContent=known[key]?'OPEN EXACT CARD ON CARD LADDER ↗':'OPEN CARD LADDER SALES HISTORY ↗';
 }
 function rowsRender(){
  const dest=id('ledger-entries');dest.replaceChildren();const rows=read();
  if(!rows.length){const p=document.createElement('p');p.textContent='No saved scans yet.';dest.append(p);return}
  const h=document.createElement('small');h.textContent=rows.length+' scan'+(rows.length===1?'':'s')+' saved on this device';dest.append(h);
  for(const row of rows.slice(0,12)){
   const b=document.createElement('button');b.type='button';b.className='scan-ledger-row';
   const t=document.createElement('strong');t.textContent=row.card||row.grader.toUpperCase()+' #'+row.cert;
   const sm=document.createElement('small');sm.textContent=row.grader.toUpperCase()+' #'+row.cert+' • '+(row.reviewedAt?'Reviewed':'Pending')+' • '+money(row.avg);
   b.append(t,sm);b.addEventListener('click',()=>choose(row.key));dest.append(b);
  }
 }
 function record(grader,cert,card){
  const g=String(grader||'psa').toLowerCase(),c=String(cert||'').trim();
  if(!/^[a-z0-9-]{5,24}$/i.test(c))return;
  const key=g+':'+c.toUpperCase(),rows=read();let row=rows.find(x=>x.key===key);
  if(!row){row={key,grader:g,cert:c,card:known[key]?.card||card||'',created:new Date().toISOString(),clValue:null,comps:[null,null,null],avg:null,source:'Pending',reviewedAt:null};rows.unshift(row)}
  else if(!row.card&&card)row.card=card;
  save(rows);choose(key);rowsRender();
 }
 function csv(v){const s=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
 document.addEventListener('wfcs:scan',e=>{if(e.detail)record(e.detail.grader,e.detail.cert)});
 document.addEventListener('wfcs:cardladder-comps',e=>{
  const d=e.detail;if(!d||d.valueSource!=='cardladder'||d.isFallback||d.source!=='Card Ladder Pro (direct)')return;
  record(d.grader,d.cert,d.card?.label);
  const rows=read(),key=String(d.grader).toLowerCase()+':'+String(d.cert).toUpperCase(),row=rows.find(x=>x.key===key);
  if(!row||row.source==='Manual review from Card Ladder')return;
  row.clValue=typeof d.cardLadderValue==='number'?d.cardLadderValue:null;
  row.comps=[0,1,2].map(i=>typeof d.comps?.[i]?.price==='number'?d.comps[i].price:null);
  row.avg=typeof d.averageComp==='number'?d.averageComp:null;
  row.source=d.source;row.reviewedAt=d.retrievedAt||new Date().toISOString();
  save(rows);choose(key);rowsRender();
 });
 id('ledger-form').addEventListener('input',average);
 id('ledger-form').addEventListener('submit',e=>{
  e.preventDefault();if(!active)return;
  const rows=read(),row=rows.find(x=>x.key===active);if(!row)return;
  row.card=id('ledger-name').value.trim().slice(0,180);row.clValue=number('ledger-value');
  row.comps=['ledger-comp1','ledger-comp2','ledger-comp3'].map(number);
  row.avg=average();row.reviewedAt=new Date().toISOString();
  row.source='Manual review from Card Ladder';save(rows);choose(active);rowsRender();
  id('ledger-message').textContent='Review saved in this browser. Export all scans for a durable spreadsheet copy.';
 });
 id('ledger-export').addEventListener('click',()=>{
  const header=['Scanned At','Grader','Certification Number','Card','Card Ladder Profile','CL Value','Comp 1','Comp 2','Comp 3','Average Comp','Source','Reviewed At'];
  const data=read().map(r=>[r.created,r.grader.toUpperCase(),r.cert,r.card,known[r.key]?.url||'',r.clValue??'',...r.comps.map(x=>x??''),r.avg??'',r.source,r.reviewedAt||''].map(csv).join(','));
  const blob=new Blob(['\ufeff'+header.map(csv).join(',')+'\r\n'+data.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='waterfront-card-ladder-scan-worksheet.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1300);
  id('ledger-message').textContent=data.length+' scans exported to CSV.';
 });
 rowsRender();
})();

