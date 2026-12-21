'use strict';
const S=require('../lib/scan-security.cjs');
const API='https://api.compsniper.com/v1';
async function get(path,key){
 try {
  const r=await fetch(API+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  let body={};try{body=await r.json()}catch{}
  return {status:r.status,body};
 }catch(e){return {status:0,body:{code:e?.name==='TimeoutError'?'timeout':'unreachable'}}}
}
module.exports=async function(req,res){
 S.headers(res);
 if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required'});
 if(req.method!=='GET')return S.send(res,405,{error:'Method not allowed'});
 const key=process.env.COMPSNIPER_API_KEY;
 if(!key)return S.send(res,503,{configured:false,error:'Pricing key not configured'});
 const [usage,requests,pricing,psa]=await Promise.all([get('/account/usage',key),get('/account/requests',key),req.query?.probe==='1'?get('/cardladder/cert?cert=108883373&grader=psa',key):Promise.resolve(null),req.query?.probe==='1'?get('/psa/cert?cert=108883373&count=5',key):Promise.resolve(null)]);
 const u=usage.body||{};
 const rt=requests.body||{};
 const items=Array.isArray(rt.requests)?rt.requests:Array.isArray(rt.items)?rt.items:[];
 const safeFailures=items.filter(x=>x&&((x.status&&Number(x.status)>=400)||x.code||x.error))
 .slice(0,12).map(x=>({status:Number(x.status)||null,code:String(x.code||x.errorCode||'').slice(0,55),at:x.createdAt||x.created_at||x.timestamp||null}));
 const known=['plan','remaining','quota','limit','used','reset_at','resetAt','monthlyLimit','monthlyUsed','monthlyRemaining','creditsRemaining','creditBalance','requestLimit','requestsRemaining','requestsUsed'];
 const usageSummary={};for(const name of known)if(u[name]!==undefined&&['string','number','boolean'].includes(typeof u[name]))usageSummary[name]=u[name];
 // Nested quota shape is surfaced only with safe counts, never account identifiers.
 for(const k of ['usage','quota','limits','subscription'])if(u[k]&&typeof u[k]==='object'&&!Array.isArray(u[k])){
  const v={};for(const name of known)if(['string','number','boolean'].includes(typeof u[k][name]))v[name]=u[k][name];
  if(Object.keys(v).length)usageSummary[k]=v;
 }
 return S.send(res,200,{configured:true,provider:{usageStatus:usage.status,usageCode:typeof u.code==='string'?u.code:null,usageSummary,requestHistoryStatus:requests.status,recentFailures:safeFailures,probe:pricing?{status:pricing.status,code:typeof pricing.body.code==='string'?pricing.body.code:null,retryAfter:pricing.body.retry_after||null,message:typeof pricing.body.error==='string'?pricing.body.error.slice(0,160):null,hasSales:Array.isArray(pricing.body.sales)}:null,psaProbe:psa?{status:psa.status,code:typeof psa.body.code==='string'?psa.body.code:null,hasSales:Array.isArray(psa.body.items),numberOfSales:Array.isArray(psa.body.items)?psa.body.items.length:null,hasCard:!!psa.body.card}:null},checkedAt:new Date().toISOString()});
};
