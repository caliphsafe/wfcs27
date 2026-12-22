'use strict';
const S=require('../lib/scan-security.cjs');
const direct=require('../lib/cardladder-direct.cjs');
module.exports=function(req,res){
 S.headers(res);
 try{if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required'})}
 catch{return S.send(res,401,{error:'Staff sign-in required'})}
 if(req.method!=='GET')return S.send(res,405,{error:'Method not allowed'});
 return S.send(res,200,{configured:direct.configured(),provider:'Card Ladder Pro (direct)',sheetPairing:S.configured(),note:'Credential presence is not a successful authentication. Run a cert lookup to verify.'});
};
