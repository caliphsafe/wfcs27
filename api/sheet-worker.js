'use strict';
const crypto=require('node:crypto');
const S=require('../lib/scan-security.cjs');
const R=require('../lib/companion-result.cjs');
const {sheetToken,requestSheet}=require('../lib/sheet-receiver.cjs');
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function workerToken(workerId){const key=sheetToken();return key&&S.configured()&&uuid(workerId)?crypto.createHmac('sha256',key).update('wfcs:private-sheet-worker:v1:'+workerId).digest('hex'):null}
function validJob(job){if(!job||!uuid(job.jobId)||!uuid(job.claimId))throw Error('Invalid spreadsheet job.');return {jobId:job.jobId,claimId:job.claimId,...R.identity(job)}}
function errorSheet(res,d){return S.send(res,503,{error:'Spreadsheet receiver is not ready. Update the Google Apps Script, run its setup, and deploy a new version of the existing web app.',code:d.code||'sheet_not_ready'})}
module.exports=async(req,res)=>{
 S.headers(res);
 if(req.method!=='POST')return S.send(res,405,{error:'POST required.'});
 try{
  let b=req.body;if(typeof b==='string')b=JSON.parse(b);
  const token=workerToken(b?.workerId);
  if(b?.action==='pair'){
   if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
   if(!token)return S.send(res,400,{error:'Invalid worker or private sheet configuration.'});
   const d=await requestSheet({action:'queue_status'});
   if(!d.ok||d.queueConfigured!==true)return errorSheet(res,d);
   return S.send(res,200,{ok:true,token,workerId:b.workerId});
  }
  const auth=String(req.headers.authorization||'');
  if(!token||!/^Bearer [a-f0-9]{64}$/i.test(auth)||!S.equals(auth.slice(7),token))return S.send(res,401,{error:'Spreadsheet worker is not authorized.',code:'worker_unauthorized'});
  if(b.action==='claim'){
   const d=await requestSheet({action:'claim'});
   if(!d.ok)return errorSheet(res,d);
   return S.send(res,200,{ok:true,job:d.job?validJob(d.job):null});
  }
  if(!['complete','failure'].includes(b.action))return S.send(res,400,{error:'Unknown worksheet action.'});
  const job=validJob(b.job);
  const record=b.action==='complete'?{action:'queue_result',...job,result:R.normalize({...job,result:b.result})}:{action:'queue_failure',...job,detail:String(b.detail||'Lookup did not complete.').slice(0,220),retryable:['login_required','verification_required'].includes(b.code)};
  const d=await requestSheet(record);
  if(!d.ok)return errorSheet(res,d);
  return S.send(res,200,{ok:true,stale:d.stale===true,row:Number(d.row)||null});
 }catch(e){return S.send(res,400,{error:e.message||'Invalid worksheet request.'})}
};
