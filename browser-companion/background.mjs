import { readCardLadder } from './cardladder-page.mjs';
const scannerOrigins=new Set(['https://wfcs27.vercel.app','https://waterfrontcard.com','https://www.waterfrontcard.com']);
const official='https://app.cardladder.com/sales-history';
const workerURL='https://wfcs27.vercel.app/api/sheet-worker';
const ALARM='wfcs-sheet-queue',LOCAL='wfcsSheetWorker',PENDING='wfcsPendingCompletion';
let busy=false;
const fail=(code,message)=>({ok:false,code,message});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const validIdentity=m=>/^[a-z0-9-]{5,24}$/i.test(m?.cert||'')&&['PSA','CGC','BGS','SGC'].includes(m.grader);
function allowed(sender){
 try{const u=new URL(sender.url);return sender.frameId===0&&scannerOrigins.has(u.origin)&&/^\/scan\/?$/.test(u.pathname)&&Number.isInteger(sender.tab?.id)}catch{return false}
}
async function cardTab(interactive=false){
 const {cardTabId}=await chrome.storage.session.get('cardTabId');
 let tab;
 if(Number.isInteger(cardTabId))try{tab=await chrome.tabs.get(cardTabId)}catch{}
 if(!tab||!/^https:\/\/(app\.|www\.)?cardladder\.com\//.test(tab.url||'')){
  tab=await chrome.tabs.create({url:official,active:interactive});
  await chrome.storage.session.set({cardTabId:tab.id});
 }else{
  tab=await chrome.tabs.update(tab.id,{url:official,...(interactive?{active:true}:{})});
 }
 return tab.id;
}
async function focus(tabId){try{const t=await chrome.tabs.get(tabId);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(tabId,{active:true})}catch{}}
async function loaded(id){
 // tabs.update can resolve before the navigation has actually committed.
 // Never inject into a previous filtered result that still reports complete.
 const until=Date.now()+30000;
 while(Date.now()<until){
  const t=await chrome.tabs.get(id);
  if(t.status==='complete'&&!t.pendingUrl){
   try{
    const u=new URL(t.url);
    if(u.origin!=='https://app.cardladder.com'||/\/login|\/sign-in|\/signin|\/auth\//i.test(u.pathname))return t;
    if(/^\/sales-history\/?$/.test(u.pathname)&&!u.searchParams.get('filters'))return t;
   }catch{}
  }
  await new Promise(r=>setTimeout(r,250));
 }
 throw Error('Card Ladder did not finish opening a fresh Sales History page.');
}
async function lookup(m){
 try{
  // Both scanner and spreadsheet go through the same fresh navigation.
  // A single retry is permitted only when the current UI was not ready;
  // no retry for rejected, mismatched or verification-required results.
  for(let attempt=0;attempt<2;attempt++){
   const id=await cardTab(false);
   const tab=await loaded(id);
   if(!String(tab.url).startsWith('https://app.cardladder.com/')){
    await focus(id);return fail('login_required','Sign in on the official Card Ladder tab, then retry.');
   }
   const [response]=await chrome.scripting.executeScript({target:{tabId:id},func:readCardLadder,args:[{cert:m.cert,grader:m.grader}]});
   const result=response?.result||fail('no_response','Card Ladder page did not return a result.');
   if(['login_required','verification_required'].includes(result.code)){await focus(id);return result}
   if(attempt===0&&['cert_match','sale_rows','no_response'].includes(result.code)){await new Promise(r=>setTimeout(r,750));continue}
   return result;
  }
 }catch{return fail('browser_error','Card Ladder could not complete the browser lookup. Make sure its tab is open and retry.')}
 return fail('browser_error','Card Ladder could not complete the browser lookup.');
}
async function getWorker(){return (await chrome.storage.local?.get(LOCAL))?.[LOCAL]||null}
async function alarmEnabled(){
 const worker=await getWorker();
 if(worker?.token&&!await chrome.alarms?.get(ALARM))await chrome.alarms?.create(ALARM,{periodInMinutes:.5});
}
async function setWorker(m){
 if(!uuid(m.workerId)||!/^([a-f0-9]{64})$/i.test(m.token||''))return fail('worker_invalid','Invalid spreadsheet pairing.');
 await chrome.storage.local.set({[LOCAL]:{workerId:m.workerId,token:m.token,pausedUntil:0}});
 await chrome.alarms.create(ALARM,{periodInMinutes:.5});
 void pollQueue();return {ok:true,queueEnabled:true,message:'Spreadsheet lookups enabled on this computer.'};
}
async function disableWorker(){
 await chrome.alarms.clear(ALARM);await chrome.storage.local.remove(LOCAL);
 return {ok:true,queueEnabled:false,message:'Spreadsheet lookups paused on this computer.'};
}
async function workerRequest(w,record){
 try{
  const r=await fetch(workerURL,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(35000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+w.token},body:JSON.stringify({...record,workerId:w.workerId})});
  const d=await r.json();return {...d,status:r.status};
 }catch{return {ok:false,code:'network_error'};}
}
async function deliverCompletion(w,completion){
 let saved=await workerRequest(w,completion);
 // A price result rejected by server-side verification must not block
 // the queue or be retried forever. Mark that job as failed instead.
 if(saved.status===400&&completion.action==='complete'){
  const failure={action:'failure',job:completion.job,detail:saved.error||'Card Ladder result could not be verified.',code:'invalid_result'};
  await chrome.storage.local.set({[PENDING]:failure});
  saved=await workerRequest(w,failure);
 }
 if(saved.ok||saved.status===400)await chrome.storage.local.remove(PENDING);
 else if(saved.status===401)await disableWorker();
 return saved;
}
async function pollQueue(){
 if(busy)return;busy=true;
 try{
  const w=await getWorker();if(!w?.token||!uuid(w.workerId)||Number(w.pausedUntil)>Date.now())return;
  // A completion is saved locally before transmission. Temporary network
  // failures are retried without fetching the same prices again.
  const pending=(await chrome.storage.local.get(PENDING))[PENDING];
  if(pending){await deliverCompletion(w,pending);return;}
  const claim=await workerRequest(w,{action:'claim'});
  if(!claim.ok){if(claim.status===401)await disableWorker();return;}
  const job=claim.job;
  if(!job||!uuid(job.jobId)||!uuid(job.claimId)||!validIdentity(job))return;
  const result=await lookup(job);
  const completion=result.ok?{action:'complete',job,result}:{action:'failure',job,detail:result.message||'Lookup did not complete.',code:result.code||'lookup_failed'};
  await chrome.storage.local.set({[PENDING]:completion});
  await deliverCompletion(w,completion);
  if(['login_required','verification_required'].includes(result.code)){
   const current=await getWorker();
   if(current?.workerId===w.workerId)await chrome.storage.local.set({[LOCAL]:{...current,pausedUntil:Date.now()+120000}});
  }
 }catch{}finally{busy=false}
}
async function handle(m,sender){
 if(m.action==='ping')return {ok:true,version:chrome.runtime.getManifest().version,queueEnabled:!!(await getWorker())?.token};
 if(m.action==='queue-enable')return setWorker(m);
 if(m.action==='queue-disable')return disableWorker();
 if(busy)return fail('busy','A Card Ladder lookup is already running. Please retry in a moment.');
 if(m.action==='lookup'&&!validIdentity(m))return fail('invalid','Invalid certification number or grader.');
 busy=true;
 try{
  if(m.action==='connect'){
   const id=await cardTab(true);await focus(id);
   return {ok:true,message:'Sign in on the official Card Ladder tab, then return to the scanner.'};
  }
  return await lookup(m);
 }finally{busy=false}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!allowed(sender)||!['ping','connect','lookup','queue-enable','queue-disable'].includes(m?.action))return;
 handle(m,sender).then(reply,()=>reply(fail('browser_error','The browser companion encountered an issue.')));return true;
});
// Keep the sheet worker available while Chrome runs, even if /scan closes.
chrome.storage.local?.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
chrome.alarms?.onAlarm.addListener(a=>{if(a.name===ALARM)void pollQueue()});
chrome.runtime.onStartup?.addListener(()=>{void alarmEnabled()});
chrome.runtime.onInstalled?.addListener(()=>{void alarmEnabled()});
