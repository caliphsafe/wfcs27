'use strict';
/* Card Comp Lab pricing adapter. Card Ladder is preferred; verified PSA sold comps provide a
   clearly marked backup when Card Ladder's upstream is unavailable. Never invent valuations. */
const API='https://api.compsniper.com/v1';
const graders=new Set(['psa','cgc','bgs','sgc']);
const memory=new Map();
const FRESH_MS=45*60*1000,STALE_MS=7*24*60*60*1000,MAX_CACHE=400;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fail(message,status,code,extra={}){const e=new Error(message);e.status=status;e.code=code;Object.assign(e,extra);throw e}
function number(value){if(value===undefined||value===null||value==='')return null;const n=Number(value);return Number.isFinite(n)&&n>=0?n:null}
function link(value){try{const u=new URL(value);return u.protocol==='https:'?u.href:null}catch{return null}}
function saleList(sales,source='cl'){
 return (Array.isArray(sales)?sales:[])
   .map(x=>({date:typeof (source==='psa'?x?.saleDate:x?.date)==='string'?(source==='psa'?x.saleDate:x.date):null,
      price:number(source==='psa'?x?.salePrice:x?.price),
      platform:String(source==='psa'?(x?.marketplace||'PSA recorded sale'):(x?.platform||'Marketplace')),
      saleType:String(x?.saleType||''),url:link(x?.url)}))
   .filter(x=>x.price!==null&&x.price>0)
   .sort((a,b)=>(Date.parse(b.date||'')||0)-(Date.parse(a.date||'')||0))
   .slice(0,3)
}
function average(comps){return comps.length?Math.round(comps.reduce((total,x)=>total+x.price,0)/comps.length*100)/100:null}
function summary(raw,cert,grader){
 const d=raw&&typeof raw==='object'?raw:{},card=d.card&&typeof d.card==='object'?d.card:null;
 const comps=saleList(d.sales),cl=number(d.clValue);
 return {cert,grader:grader.toUpperCase(),card:card?{label:card.label||null,grade:card.gradeLabel||[grader.toUpperCase(),card.grade].filter(Boolean).join(' ')||null,year:card.year||null,set:card.set||null,number:card.number||null}:null,
  cardLadderValue:cl,cardLadderValueUpdatedAt:d.clValueUpdatedAt||null,
  lastSaleEstimate:cl===null?number(d.estimatedValue):null,
  comps,averageComp:average(comps),averageCount:comps.length,
  retrievedAt:new Date().toISOString(),source:'Card Ladder via CompSniper',
  valueSource:'cardladder',isFallback:false};
}
function psaSummary(raw,cert){
 const d=raw&&typeof raw==='object'?raw:{},card=d.card&&typeof d.card==='object'?d.card:null;
 if(!card||!card.description)fail('PSA returned no graded card details for this certification.',404,'not_found');
 const grade=String(d.grade||'').trim();
 const eligible=(Array.isArray(d.items)?d.items:[]).filter(x=>x&&(!x.grade||!grade||String(x.grade).trim()===grade));
 const comps=saleList(eligible,'psa');
 return {cert,grader:'PSA',card:{label:String(card.description),grade:d.gradeLabel?('PSA '+String(d.gradeLabel).replace(/^PSA\s+/i,'')):('PSA '+grade),year:card.year||null,set:card.brand||null,number:card.cardNumber||null},
  cardLadderValue:null,cardLadderValueUpdatedAt:null,lastSaleEstimate:null,psaEstimate:number(d.estimate?.value),
  comps,averageComp:average(comps),averageCount:comps.length,
  retrievedAt:new Date().toISOString(),source:'PSA graded-card sales via CompSniper (backup, not Card Ladder)',
  valueSource:'psa',isFallback:true};
}
function putCache(key,data){
 memory.set(key,{at:Date.now(),data});
 if(memory.size>MAX_CACHE)memory.delete(memory.keys().next().value);
}
function cached(entry,stale){
 return {...entry.data,cache:{savedAt:new Date(entry.at).toISOString(),stale},dataStatus:stale?'saved':'cached'};
}
async function call(path,key,timeout=17000){
 let response;
 try {response=await fetch(API+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(timeout)});}
 catch(e){return {status:0,code:e?.name==='TimeoutError'?'timeout':'unreachable',retryAfter:null,data:null}}
 let data={};try{data=await response.json()}catch{}
 const code=typeof data?.code==='string'?data.code:null;
 const h=Number(response.headers.get('retry-after'));
 const retryAfter=Number.isFinite(h)&&h>0?h:(number(data?.retry_after)||null);
 return {status:response.status,code,retryAfter,data,requestId:response.headers.get('x-request-id')||null};
}
function nonRetryable(r){return r.status===401||r.status===403||r.status===402||r.code==='quota_exceeded'||r.code==='invalid_params'||r.status===400}
async function primaryCall(path,key){
 let r=await call(path,key);
 // A short retry only for immediately recoverable transient errors. If provider asks for a
 // long wait (e.g. retry_after=60), do NOT lock the scanner; use the PSA backup instead.
 if(([0,500,502,503].includes(r.status)||r.code==='rate_limited')&&(!r.retryAfter||r.retryAfter<=2.5)){
  await delay(r.retryAfter?Math.round(r.retryAfter*1000):700);
  r=await call(path,key);
 }
 return r;
}
function explain(r){
 if(r.code==='quota_exceeded')return {code:'provider_quota',status:503,error:'CompSniper monthly request allowance is exhausted. Upgrade its plan or wait for the reset to restore new live lookups.',resetAt:r.data?.reset_at||null};
 if(r.status===402||r.code==='payment_required')return {code:'provider_billing',status:503,error:'CompSniper billing is on hold. Update the account payment details.'};
 if(r.status===401||r.status===403)return {code:'provider_auth',status:503,error:'The pricing service rejected the API key. Check the CompSniper connection.'};
 if(r.status===429||r.code==='rate_limited')return {code:'provider_rate',status:503,error:'Pricing requests are temporarily rate-limited. Please retry shortly.',retryAfter:r.retryAfter||null};
 if(r.status===404||r.code==='not_found')return {code:'not_found',status:404,error:'The grading service could not identify this certification number. Check the grader and cert.'};
 if(r.status===400||r.code==='invalid_params')return {code:'invalid_cert',status:400,error:'The provider did not accept this certification number or grader.'};
 return {code:'provider_busy',status:503,error:'Live sales data is temporarily unavailable from the pricing provider. Try again shortly.',retryAfter:r.retryAfter||null};
}
async function lookup(cert,grader,{refresh=false}={}){
 if(typeof cert!=='string'||!/^[a-z0-9-]{5,24}$/i.test(cert))fail('Invalid certification number.',400,'invalid_cert');
 grader=String(grader||'psa').toLowerCase();
 if(!graders.has(grader))fail('Unsupported grading company.',400,'invalid_grader');
 const key=process.env.COMPSNIPER_API_KEY;
 if(!key)fail('Live pricing is not connected. Add COMPSNIPER_API_KEY in Vercel.',503,'provider_not_configured');
 const ck=grader+':'+cert.toUpperCase(),now=Date.now(),stored=memory.get(ck);
 if(!refresh&&stored&&now-stored.at<FRESH_MS)return cached(stored,false);
 const url=new URL(API+'/cardladder/cert');url.searchParams.set('cert',cert);url.searchParams.set('grader',grader);
 const p=await primaryCall(url.pathname+url.search,key);
 if(p.status>=200&&p.status<300){
  const data=summary(p.data,cert,grader);
  putCache(ck,data);return {...data,dataStatus:'live'};
 }
 console.warn('[Card Comp Lab] Card Ladder unavailable:',p.status,p.code||'unknown','retryAfter:',p.retryAfter||0,'requestId:',p.requestId||'n/a');
 if(nonRetryable(p)){
  const info=explain(p);
  if(stored&&now-stored.at<STALE_MS&&info.status>=500)return cached(stored,true);
  fail(info.error,info.status,info.code,{retryAfter:info.retryAfter,resetAt:info.resetAt});
 }
 // PSA offers an independent sale feed. Keep it accurately labeled and never use its
 // estimate as the Card Ladder CL Value.
 if(grader==='psa'&&/^\d{5,12}$/.test(cert)){
  const backup=await primaryCall('/psa/cert?cert='+encodeURIComponent(cert)+'&count=10',key);
  if(backup.status>=200&&backup.status<300){
   const data=psaSummary(backup.data,cert);
   putCache(ck,data);return {...data,dataStatus:'live'};
  }
  console.warn('[Card Comp Lab] PSA backup unavailable:',backup.status,backup.code||'unknown');
  if(nonRetryable(backup)){
   const info=explain(backup);
   if(stored&&now-stored.at<STALE_MS&&info.status>=500)return cached(stored,true);
   fail(info.error,info.status,info.code,{retryAfter:info.retryAfter,resetAt:info.resetAt});
  }
 }
 if(stored&&now-stored.at<STALE_MS)return cached(stored,true);
 const info=explain(p);
 fail(grader==='psa'?'Both live Card Ladder and PSA sales feeds are temporarily unavailable. Try again shortly.':'Card Ladder live sales are temporarily unavailable. Try again shortly.',info.status,'provider_busy',{retryAfter:info.retryAfter});
}
module.exports={lookup,summary,psaSummary,saleList,average,explain};
