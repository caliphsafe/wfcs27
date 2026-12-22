'use strict';
const S=require('../lib/scan-security.cjs');
const {webhook}=require('../lib/sheet-receiver.cjs');
module.exports=(req,res)=>{
 S.headers(res);
 if(!S.valid(req))return S.send(res,401,{error:'Staff sign-in required.'});
 if(req.method!=='GET')return S.send(res,405,{error:'Method not allowed.'});
 return S.send(res,200,{provider:'Card Ladder Pro (browser companion)',sheetReceiver:!!webhook(),note:'A live lookup verifies the client browser session.'});
};
