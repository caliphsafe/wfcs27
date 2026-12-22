'use strict';
const crypto=require('node:crypto');
function sheetToken(){
 const token=process.env.WFCS_SHEET_TOKEN;
 if(token&&/^[a-f0-9]{64}$/i.test(token))return token;
 const key=process.env.WFCS_SCAN_SESSION_SECRET;
 return key&&key.length>=32?crypto.createHmac('sha256',key).update('wfcs:private-google-sheet:lookup:v1').digest('hex'):null;
}
function webhook(){
 try{const u=new URL(process.env.WFCS_SHEET_WEBHOOK_URL);return u.origin==='https://script.google.com'&&/^\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(u.pathname)&&!u.search&&!u.hash?u.href:null}catch{return null}
}
async function requestSheet(record){
 const url=webhook(),token=sheetToken();
 if(!url||!token)return {ok:false,code:'not_configured',message:'Google Sheet receiver is not connected yet.'};
 try{
  let r=await fetch(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(18000),headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,token})});
  if([301,302,303].includes(r.status)){
   const u=new URL(r.headers.get('location'));
   if(u.origin!=='https://script.googleusercontent.com')throw Error('Unexpected sheet response.');
   r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(10000)});
  }
  if(!r.ok)throw Error('Sheet HTTP error.');
  const d=await r.json();
  if(d.ok!==true)return {ok:false,code:d.code==='queue_not_configured'?'queue_not_configured':'sheet_write_failed'};
  return d;
 }catch{return {ok:false,code:'sheet_write_failed'}}
}
async function sendSheet(record){
 const d=await requestSheet(record);
 if(d.ok!==true)return {ok:false,code:d.code,message:d.message||'Google Sheet did not confirm the write. Retry saving; the lookup does not need to be repeated.'};
 return {ok:true,row:Number(d.row)||null,message:'Saved to Google Sheet.'};
}
module.exports={sheetToken,webhook,sendSheet,requestSheet};
