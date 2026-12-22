'use strict';
const crypto=require('node:crypto');
const S=require('../lib/scan-security.cjs');
const direct=require('../lib/cardladder-direct.cjs');
function sheetToken(){
 const dedicated=process.env.WFCS_SHEET_TOKEN;
 if(dedicated&&/^[a-f0-9]{64}$/i.test(dedicated))return dedicated;
 const key=process.env.WFCS_SCAN_SESSION_SECRET;
 if(!key||key.length<32)return null;
 return crypto.createHmac('sha256',key).update('wfcs:private-google-sheet:lookup:v1').digest('hex');
}
function authorized(req){
 const t=sheetToken(),auth=String(req.headers.authorization||'');
 return !!(t&&auth.startsWith('Bearer ')&&S.equals(auth.slice(7),t));
}
function staff(req){try{return S.valid(req)}catch{return false}}
module.exports=async function(req,res){
 S.headers(res);
 if(req.method!=='POST')return S.send(res,405,{error:'POST required.'});
 let b=req.body;
 if(typeof b==='string'){try{b=JSON.parse(b)}catch{return S.send(res,400,{error:'Invalid JSON.'})}}
 if(b?.action==='pair'){
  if(!staff(req))return S.send(res,401,{error:'Staff sign-in required.'});
  const token=sheetToken();
  return token?S.send(res,200,{token,endpoint:'https://wfcs27.vercel.app/api/sheet-lookup'}):S.send(res,503,{error:'Private sheet pairing is not configured.'});
 }
 if(!authorized(req))return S.send(res,401,{error:'Invalid or missing private sheet key.'});
 try{
  const data=await direct.lookup(b?.cert,b?.grader,{refresh:b?.refresh===true});
  return S.send(res,200,data);
 }catch(e){return S.send(res,e.status||503,{error:e.code?e.message:'Card Ladder lookup did not complete.',code:e.code||'cardladder_unavailable'})}
};
