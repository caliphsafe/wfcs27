'use strict';
(()=>{
 const $=id=>document.getElementById(id), pending=new Map();
 let installed=false,active=null,queueEnabled=false;
 window.addEventListener('message',e=>{
  if(e.source!==window||e.origin!==location.origin||e.data?.channel!=='WFCS_COMPANION_RESPONSE')return;
  const waiter=pending.get(e.data.id);if(!waiter)return;
  pending.delete(e.data.id);clearTimeout(waiter.timer);waiter.resolve(e.data.result);
 });
 function request(action,body={},ms=action==='lookup'?230000:action==='queue-enable'?45000:3000){
  return new Promise(resolve=>{
   const id=crypto.randomUUID();
   const timer=setTimeout(()=>{pending.delete(id);resolve({ok:false,code:action==='lookup'?'companion_timeout':'companion_missing',message:action==='lookup'?'Card Ladder lookup timed out. Check its browser tab and retry.':'Install the Chrome companion, then reload this page.'})},ms);
   pending.set(id,{resolve,timer});
   window.postMessage({channel:'WFCS_COMPANION_REQUEST',action,id,...body},location.origin);
  });
 }
 const message=t=>{$('companion-status').textContent=t};
 async function ping(){
  const r=await request('ping',{},1500);
  const v=String(r?.version||'').split('.').map(Number);
  installed=!!r?.ok&&(v[0]>1||v[0]===1&&(v[1]>1||v[1]===1&&v[2]>=2));
  message(installed?'Chrome companion '+r.version+' installed. Connect Card Ladder once, then scan or enter a certificate.':r?.ok?'Update required: download Chrome companion 1.1.2, replace its files, and click Reload on chrome://extensions. Then refresh this page.':'Install the Chrome companion on this computer, then reload the scanner.');
  $('companion-connect').disabled=!installed;
  $('companion-install').hidden=installed;
  $('companion-install').textContent=r?.ok&&!installed?'DOWNLOAD COMPANION UPDATE':'DOWNLOAD CHROME COMPANION';
  queueEnabled=installed&&!!r.queueEnabled;
  showWorker();
  return installed;
 }
 function showWorker(note){
  $('sheet-worker-toggle').disabled=!installed;
  $('sheet-worker-toggle').textContent=queueEnabled?'PAUSE SPREADSHEET LOOKUPS':'ENABLE SPREADSHEET LOOKUPS';
  $('sheet-worker-status').textContent=note||(queueEnabled?'Enabled on this computer. Enter a certificate in column A of the Card Ladder sheet. Keep Chrome running; the scanner can be closed.':'Enable once to process new certificate entries directly in Google Sheets.');
 }
 $('sheet-worker-toggle').addEventListener('click',async()=>{
  $('sheet-worker-toggle').disabled=true;
  $('sheet-worker-status').textContent=queueEnabled?'Pausing worksheet lookups…':'Connecting spreadsheet worker…';
  const r=await request(queueEnabled?'queue-disable':'queue-enable');
  if(r?.ok)queueEnabled=!!r.queueEnabled;
  showWorker(r?.ok?undefined:r?.message||'Spreadsheet pairing failed.');
 });
 async function connect(){
  const r=await request('connect',{},10000);
  message(r?.ok?'Sign in on the official Card Ladder tab, then return here.':r?.message||'Unable to open Card Ladder.');
 }
 async function api(payload){
  const r=await fetch('/api/scan-import',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const d=await r.json();
  if(!r.ok)throw Object.assign(Error(d.error||'Unable to save lookup.'),{auth:r.status===401});
  return d;
 }
 function showSheet(sheet){$('sheet-sync-message').textContent=sheet?.message||'Google Sheet write not confirmed.';$('sheet-sync-retry').hidden=!!sheet?.ok||!active;}
 async function sync(payload){
  active=payload;$('sheet-sync-retry').hidden=true;$('sheet-sync-message').textContent='Saving to Google Sheet…';
  try{const d=await api(payload);showSheet(d.sheet);if(d.sheet?.ok)active=null;return d}
  catch(e){showSheet({message:e.message});throw e}
 }
 $('companion-connect').addEventListener('click',connect);
 $('process-connect').addEventListener('click',connect);
 $('sheet-sync-retry').addEventListener('click',async()=>{if(!active)return;try{await sync(active)}catch{}});
 $('logout').addEventListener('click',()=>{active=null;$('sheet-sync-retry').hidden=true});
 new MutationObserver(()=>{if(!$('workspace').hidden){void ping();fetch('/api/scan-import',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()).then(d=>{$('sheet-sync-message').textContent=d.configured?'Google Sheet receiver configured.':'Google Sheet receiver needs one-time setup.'}).catch(()=>{})}}).observe($('workspace'),{attributes:true,attributeFilter:['hidden']});
 window.WFCSCompanion={
  async lookup(cert,grader){
   grader=grader.toUpperCase();
   if(!installed&&!await ping())throw Object.assign(Error('Install the Chrome companion and reload the scanner.'),{code:'companion_missing'});
   message('Card Ladder lookup running in the background…');
   const result=await request('lookup',{cert,grader});
   if(!result?.ok){
    message(result?.message||'Card Ladder did not return data.');
    if(result?.code!=='busy')try{await sync({action:'failure',cert,grader,detail:result?.message||'Lookup not completed.'})}catch{}
    throw Object.assign(Error(result?.message||'Card Ladder did not return verified data.'),{code:result?.code});
   }
   message('Card Ladder returned a matching certificate and same-grade sale records.');
   const d=await sync({action:'result',cert,grader,result});
   return d.result;
  },connect,ping
 };
})();
