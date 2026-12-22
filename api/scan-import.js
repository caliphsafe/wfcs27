'use strict';
const S=require('../lib/scan-security.cjs');
const R=require('../lib/companion-result.cjs');
const {webhook,sendSheet}=require('../lib/sheet-receiver.cjs');
module.exports=async(req,res)=>{
 S.headers(res);
 if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
 if(req.method==='GET')return S.send(res,200,{configured:!!webhook()});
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
