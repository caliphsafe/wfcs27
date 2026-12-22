'use strict';
const S=require('../lib/scan-security.cjs');
const {sheetToken}=require('../lib/sheet-receiver.cjs');
module.exports=async(req,res)=>{
 S.headers(res);
 if(req.method!=='POST')return S.send(res,405,{error:'POST required.'});
 let b=req.body;
 if(typeof b==='string'){try{b=JSON.parse(b)}catch{return S.send(res,400,{error:'Invalid JSON.'})}}
 if(b?.action==='pair'){
  if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
  const token=sheetToken();
  return token?S.send(res,200,{token}):S.send(res,503,{error:'Private sheet pairing is not configured.'});
 }
 const token=sheetToken(), auth=String(req.headers.authorization||'');
 if(!token||!auth.startsWith('Bearer ')||!S.equals(auth.slice(7),token))return S.send(res,401,{error:'Invalid or missing private sheet key.'});
 return S.send(res,409,{error:'The Google Sheet now receives verified results from the Chrome companion. Update the Apps Script using the setup guide.',code:'companion_required'});
};
