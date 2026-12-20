'use strict';
const S=require('../lib/scan-security.cjs');
const {lookup}=require('../lib/scan-pricing.cjs');
module.exports=async function(req,res){S.headers(res);if(!S.valid(req))return S.send(res,401,{error:'Sign in to the staff scanner to retrieve card pricing.'});if(req.method!=='GET')return S.send(res,405,{error:'Method not allowed.'});try{const data=await lookup(req.query?.cert,req.query?.grader);return S.send(res,200,data)}catch(e){return S.send(res,e.status||500,{error:e.message||'Lookup failed.',code:e.code||'unexpected_error'})}};