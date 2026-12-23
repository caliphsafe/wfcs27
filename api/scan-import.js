'use strict';
const S=require('../lib/scan-security.cjs');
const R=require('../lib/companion-result.cjs');
const {webhook,sendSheet,requestSheet}=require('../lib/sheet-receiver.cjs');
module.exports=async(req,res)=>{
 S.headers(res);
 if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
 if(req.method==='GET'){
  if(req.query?.inventory!=='1')return S.send(res,200,{configured:!!webhook()});
  const raw=req.query.before,before=raw==null?null:Number(raw);
  if(raw!=null&&(!/^\d+$/.test(String(raw))||!Number.isSafeInteger(before)||before<2))return S.send(res,400,{error:'Invalid inventory page.'});
  const d=await requestSheet({action:'inventory',before});
  if(!d.ok||!Array.isArray(d.rows)||d.rows.length>50)return S.send(res,503,{error:'Inventory unavailable. Update the existing Google Sheet receiver if needed, then refresh.'});
  const rows=d.rows.filter(r=>Number.isSafeInteger(r.row)&&r.row>=2&&Array.isArray(r.cells)&&r.cells.length===18).map(r=>({row:r.row,cells:r.cells.map(v=>String(v??'').slice(0,500))}));
  return S.send(res,200,{rows,nextBefore:Number.isSafeInteger(d.nextBefore)&&d.nextBefore>2?d.nextBefore:null});
 }
 if(req.method!=='POST')return S.send(res,405,{error:'POST required.'});
 let b=req.body;
 try{
  if(typeof b==='string')b=JSON.parse(b);
  const id=R.identity(b);
  if(['remote_enqueue','remote_status'].includes(b.action)){
   const d=await requestSheet({action:b.action,...id,row:b.row});
   if(!d.ok)return S.send(res,503,{error:'Remote lookup unavailable. Check the Google Sheet receiver and desktop worker.'});
   if(b.action==='remote_enqueue')return S.send(res,200,{row:d.row});
   const c=d.cells||[],status=d.status;
   if(!['Complete','Partial Card Ladder data'].includes(status))return S.send(res,200,{status});
   if(c[14]!=='Card Ladder Pro (browser companion)'||!c[3]||!String(c[4]).startsWith(id.grader+' '))return S.send(res,409,{error:'Stored result could not be verified.'});
   const comps=[6,8,10].filter(i=>Number(c[i])>0).map(i=>({price:Number(c[i]),date:String(c[i+1]).slice(0,10)}));
   if(!comps.length)return S.send(res,409,{error:'No verified sales stored.'});
   return S.send(res,200,{status,result:{...id,card:{label:String(c[3]),grade:String(c[4])},cardLadderValue:Number(c[5])>0?Number(c[5]):null,averageComp:Math.round(comps.reduce((a,x)=>a+x.price,0)/comps.length*100)/100,comps,source:c[14],valueSource:'cardladder',isFallback:false,completeness:status==='Complete'?'complete':'partial',retrievedAt:String(c[15])}});
  }
  if(b.action==='result'){
   const result=R.normalize(b);
   const sheet=await sendSheet({action:'result',...id,result});
   return S.send(res,200,{result,sheet});
  }
  if(!['pending','failure'].includes(b.action))throw Error('Unknown action.');
  const sheet=await sendSheet({action:b.action,...id,detail:String(b.detail||'').slice(0,220)});
  return S.send(res,200,{sheet});
 }catch(e){return S.send(res,400,{error:e.message||'Invalid result.'})}
};
