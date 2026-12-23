'use strict';
(()=>{
 const $=id=>document.getElementById(id),pending=new Map();
 let installed=false,active=null,queueEnabled=false,workerBusy=false,lookupBusy=false,connectedVersion='';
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
 function state(id,label,kind='neutral'){const n=$(id);n.textContent=label;n.dataset.state=kind}
 async function ping(){
  const r=await request('ping',{},1500);
  const v=String(r?.version||'').split('.').map(Number);
  installed=!!r?.ok&&(v[0]>1||v[0]===1&&(v[1]>1||v[1]===1&&v[2]>=2));
  connectedVersion=installed?r.version:'';
  state('companion-state',installed?'Installed':r?.ok?'Update needed':'Remote mode',installed?'ok':'warning');
  message(installed?'Version '+connectedVersion+'. Uses your signed-in Card Ladder session.':r?.ok?'Download version 1.1.2, replace the old files and reload the extension.':'Lookups are sent to the connected shop computer.');
  $('companion-connect').disabled=!installed||lookupBusy;
  $('companion-install').hidden=installed||/iPhone|iPad|Android/i.test(navigator.userAgent);$('companion-guide').hidden=$('companion-install').hidden;
  $('companion-install').textContent=r?.ok&&!installed?'Download companion update':'Download companion';
  queueEnabled=installed&&!!r.queueEnabled;
  showWorker();
  return installed;
 }
 function showWorker(note){
  $('sheet-worker-toggle').disabled=!installed||workerBusy||lookupBusy;
  $('sheet-worker-toggle').textContent=queueEnabled?'Pause spreadsheet lookups':'Enable spreadsheet lookups';
  state('sheet-worker-state',queueEnabled?'Enabled':installed?'Paused':'Unavailable',queueEnabled?'ok':installed?'neutral':'warning');
  $('sheet-worker-status').textContent=note||(queueEnabled?'Enter cert numbers in the sheet. Keep Chrome running; this page can be closed.':'Enable to process certificates entered directly into the private Google Sheet.');
 }
 $('sheet-worker-toggle').addEventListener('click',async()=>{
  if(workerBusy||lookupBusy)return;
  workerBusy=true;showWorker(queueEnabled?'Pausing spreadsheet lookups…':'Connecting spreadsheet worker…');
  try{const r=await request(queueEnabled?'queue-disable':'queue-enable');if(r?.ok)queueEnabled=!!r.queueEnabled;showWorker(r?.ok?undefined:r?.message||'Spreadsheet pairing failed.')}
  finally{workerBusy=false;$('sheet-worker-toggle').disabled=!installed||lookupBusy}
 });
 async function remote(cert,grader){
  const q=await api({action:'remote_enqueue',cert,grader});
  if(!Number.isSafeInteger(q.row))throw Error('Queue did not confirm the request.');
  const m=$('sheet-sync-message');m.textContent='Queued in Google Sheet. Waiting for the shop computer.';
  document.dispatchEvent(new CustomEvent('wfcs:inventory-changed'));
  const deadline=Date.now()+300000;
  while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,5000));
   const d=await api({action:'remote_status',cert,grader,row:q.row});
   if(d.result){showSheet({ok:true,message:'Saved to Google Sheet.'});document.dispatchEvent(new CustomEvent('wfcs:inventory-changed'));return d.result}
   m.textContent=d.status||'Waiting for shop computer.';
   $('status').textContent=m.textContent;
   if(d.status==='Pending - retry')throw Error('Desktop lookup did not complete. Please retry.');
  }
  throw Error('Still queued or processing. Check the inventory later; the request remains in the spreadsheet.');
 }
 async function connect(){
  $('companion-connect').disabled=true;
  try{const r=await request('connect',{},10000);message(r?.ok?'Sign in on the official Card Ladder tab, then return here.':r?.message||'Unable to open Card Ladder.')}
  finally{$('companion-connect').disabled=!installed||lookupBusy}
 }
 async function api(payload){
  const r=await fetch('/api/scan-import',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const d=await r.json();
  if(!r.ok)throw Object.assign(Error(d.error||'Unable to save lookup.'),{auth:r.status===401});
  return d;
 }
 function showSheet(sheet){
  const m=$('sheet-sync-message');m.textContent=sheet?.message||'Google Sheet write not confirmed.';
  m.dataset.state=sheet?.ok?'ok':'error';
  $('sheet-sync-retry').hidden=!!sheet?.ok||!active;
 }
 function reset(){
  active=null;$('sheet-sync-retry').hidden=true;
  $('sheet-sync-message').textContent='Verified lookup results are saved to Google Sheets.';$('sheet-sync-message').dataset.state='neutral';
 }
 async function sync(payload){
  active=payload;$('sheet-sync-retry').hidden=true;$('sheet-sync-message').textContent='Saving to Google Sheet…';$('sheet-sync-message').dataset.state='neutral';
  try{const d=await api(payload);if(active===payload){showSheet(d.sheet);if(d.sheet?.ok){active=null;document.dispatchEvent(new CustomEvent('wfcs:inventory-changed'))}}return d}
  catch(e){if(active===payload)showSheet({message:e.message});throw e}
 }
 $('companion-connect').addEventListener('click',connect);
 $('sheet-sync-retry').addEventListener('click',async()=>{if(!active)return;try{await sync(active)}catch{}});
 $('logout').addEventListener('click',reset);
 new MutationObserver(()=>{
  if($('workspace').hidden)return;
  void ping();
  fetch('/api/scan-import',{credentials:'same-origin',cache:'no-store'}).then(async r=>{
   const d=await r.json();const configured=r.ok&&d.configured;
   state('sheet-receiver-state',configured?'Configured':'Setup needed',configured?'ok':'warning');
   $('sheet-receiver-status').textContent=configured?'New results are sent to the private sheet.':'Open Google Sheet setup to configure the receiver.';
  }).catch(()=>{state('sheet-receiver-state','Unavailable','warning');$('sheet-receiver-status').textContent='Could not check the spreadsheet receiver.'});
 }).observe($('workspace'),{attributes:true,attributeFilter:['hidden']});
 window.WFCSCompanion={
  async lookup(cert,grader){
   grader=grader.toUpperCase();
   if(!installed&&!await ping())return remote(cert,grader);
   const result=await request('lookup',{cert,grader});
   if(!result?.ok){
    if(!['busy','staff_required','companion_missing','companion_disconnected'].includes(result?.code))try{await sync({action:'failure',cert,grader,detail:result?.message||'Lookup not completed.'})}catch{}
    throw Object.assign(Error(result?.message||'Card Ladder did not return verified data.'),{code:result?.code});
   }
   const d=await sync({action:'result',cert,grader,result});
   return d.result;
  },connect,ping,reset,
  setLookupBusy(value){lookupBusy=value;$('companion-connect').disabled=!installed||value;$('sheet-worker-toggle').disabled=!installed||value||workerBusy}
 };
})();
