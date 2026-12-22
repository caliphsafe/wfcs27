'use strict';
const S=require('../lib/scan-security.cjs');
module.exports=(req,res)=>{
 S.headers(res);
 if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
 return S.send(res,409,{error:'Use the Chrome Card Ladder companion on /scan to look up certificates.',code:'companion_required'});
};
