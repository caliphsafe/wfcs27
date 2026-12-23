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
