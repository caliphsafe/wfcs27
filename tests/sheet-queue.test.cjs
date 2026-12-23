'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const vm=require('node:vm');
const headers=['Certification number','Grader','Status','Card','Grade','Card Ladder value','Comp 1','Comp 1 date','Comp 2','Comp 2 date','Comp 3','Comp 3 date','Average comp','Comp count','Source','Checked at (UTC)','Card Ladder link','Details','WFCS Queue ID','WFCS Ready At','WFCS Claim ID','WFCS Lease Until'];
const token='b'.repeat(64);
function spreadsheet(){
 const cells=[headers.slice(),Array(22).fill(''),Array(22).fill(''),Array(22).fill('')];
 const get=(r,c)=>cells[r-1]?.[c-1]??'';
 function set(r,c,v){while(cells.length<r)cells.push(Array(22).fill(''));cells[r-1][c-1]=v}
 const sheet={
  getName:()=> 'Card Ladder',getMaxColumns:()=>22,getMaxRows:()=>cells.length,
  getLastRow:()=>cells.reduce((n,r,i)=>r.some(v=>v!==''&&v!==null&&v!==undefined)?i+1:n,1),
  getRange(r,c,n=1,m=1){
   const range={
    getSheet:()=>sheet,getColumn:()=>c,getRow:()=>r,getLastRow:()=>r+n-1,
    getValue:()=>get(r,c),getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>get(r+i,c+j))),
    getDisplayValues:()=>range.getValues().map(row=>row.map(String)),
    setValue:v=>{set(r,c,v);return range},
    setValues:v=>{v.forEach((row,i)=>row.forEach((x,j)=>set(r+i,c+j,x)));return range},
    clearContent:()=>{for(let i=0;i<n;i++)for(let j=0;j<m;j++)set(r+i,c+j,'');return range},
    setNumberFormat:()=>range
   };return range
  }
 };
 const ss={getSheetByName:()=>sheet,toast(){}};
 const props={WFCS_SPREADSHEET_ID:'fixture',WFCS_RECEIVER_KEY_HASH:crypto.createHash('sha256').update(token).digest('hex')};
 const context=vm.createContext({Date,Math,RegExp,Array,String,Number,Boolean,JSON,
  SpreadsheetApp:{getActive:()=>ss,openById:()=>ss,flush(){}},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
  Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest())},
  ContentService:{MimeType:{JSON:'JSON'},createTextOutput:content=>({content,setMimeType(){return this}})}
 });
 vm.runInContext(fs.readFileSync('scripts/WaterfrontCardLadder.gs','utf8'),context);
 const edit=(r,c,v)=>{set(r,c,v);context.onEdit({range:sheet.getRange(r,c)});if(get(r,19))set(r,20,Date.now()-1)};
 const call=b=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({token,...b})}}).content);
 return {get,set,edit,call,sheet};
}
const result=(cert='00123456',grader='PSA')=>({cert,grader,source:'Card Ladder Pro (browser companion)',valueSource:'cardladder',isFallback:false,card:{label:'Test card',grade:grader+' 10'},cardLadderValue:105,comps:[{price:120,date:'2026-11-03'},{price:100,date:'2026-11-02'},{price:80,date:'2026-11-01'}],completeness:'complete',profileUrl:'https://app.cardladder.com/sales-history'});
test('sheet entry queues certificate and defaults PSA, claims exclusively, then writes exact row',()=>{
 const s=spreadsheet();assert.equal(s.call({action:'queue_status'}).queueConfigured,true);
 s.edit(2,1,'00123456');assert.equal(s.get(2,2),'PSA');assert.equal(s.get(2,3),'Queued');
 const {job}=s.call({action:'claim'});assert.equal(job.cert,'00123456');assert.equal(s.get(2,3),'Looking up…');assert.equal(s.call({action:'claim'}).job,null);
 assert.equal(s.call({action:'queue_result',...job,result:result()}).row,2);
 assert.equal(s.get(2,3),'Complete');assert.equal(s.get(2,13),100);assert.equal(s.get(2,19),'');
});
test('editing a claimed row invalidates the old job and preserves the new certificate',()=>{
 const s=spreadsheet();s.edit(2,1,'00123456');const old=s.call({action:'claim'}).job;
 s.edit(2,1,'00999999');assert.notEqual(s.get(2,19),old.jobId);
 assert.equal(s.call({action:'queue_result',...old,result:result()}).stale,true);
 assert.equal(s.get(2,1),'00999999');assert.equal(s.get(2,4),'');assert.equal(s.get(2,3),'Queued');
});
test('duplicate certificates in separate spreadsheet rows get separate jobs and exact-row writes',()=>{
 const s=spreadsheet();s.edit(2,1,'00123456');s.edit(3,1,'00123456');
 const a=s.call({action:'claim'}).job,b=s.call({action:'claim'}).job;assert.notEqual(a.jobId,b.jobId);
 assert.equal(s.call({action:'queue_result',...b,result:result()}).row,3);assert.equal(s.get(2,3),'Looking up…');assert.equal(s.get(3,3),'Complete');
});
test('expired leases may be reclaimed and earlier claim IDs never overwrite newer results',()=>{
 const s=spreadsheet();s.edit(2,1,'00123456');const old=s.call({action:'claim'}).job;s.set(2,22,Date.now()-1);
 const fresh=s.call({action:'claim'}).job;assert.notEqual(old.claimId,fresh.claimId);
 assert.equal(s.call({action:'queue_result',...old,result:result()}).stale,true);
 assert.equal(s.call({action:'queue_result',...fresh,result:result()}).ok,true);
});
test('sign-in failure requeues with delay, other failures require an explicit retry',()=>{
 const s=spreadsheet();s.edit(2,1,'00123456');const a=s.call({action:'claim'}).job;
 assert.equal(s.call({action:'queue_failure',...a,retryable:true,detail:'Sign in'}).ok,true);assert.equal(s.get(2,3),'Waiting for Card Ladder sign-in');assert.equal(s.call({action:'claim'}).job,null);
 s.set(2,20,Date.now()-1);const b=s.call({action:'claim'}).job;s.call({action:'queue_failure',...b,detail:'No sale records'});assert.equal(s.get(2,3),'Pending - retry');assert.equal(s.get(2,19),'');
});
test('private receiver rejects unauthorized requests and scanner writes remain compatible',()=>{
 const s=spreadsheet();assert.equal(s.call({action:'claim',token:'a'.repeat(64)}).ok,false);
 assert.equal(s.call({action:'result',cert:'00123456',grader:'PSA',result:result()}).ok,true);assert.equal(s.get(2,13),100);
});
test('inventory reads only visible columns, preserves certification strings and paginates without writing',()=>{
 const s=spreadsheet();for(let row=2;row<=55;row++){s.set(row,1,'00'+row);s.set(row,2,'PSA');s.set(row,19,'private-queue-id')}
 const first=s.call({action:'inventory'});assert.equal(first.ok,true);assert.equal(first.rows.length,50);assert.equal(first.rows[0].cells[0],'0055');assert.equal(first.rows[0].cells.length,18);assert.equal(first.nextBefore,6);
 const second=s.call({action:'inventory',before:first.nextBefore});assert.equal(second.rows.length,4);assert.equal(second.rows.at(-1).cells[0],'002');assert.equal(second.nextBefore,null);assert.equal(s.get(55,19),'private-queue-id');
 assert.equal(s.call({action:'inventory',token:'a'.repeat(64)}).ok,false);assert.equal(s.call({action:'inventory',before:-1}).ok,false);
});
test('staff inventory API rejects anonymous reads and never returns hidden columns or the sheet token',async()=>{
 const S=require('../lib/scan-security.cjs'),handler=require('../api/scan-import');
 Object.assign(process.env,{WFCS_SCAN_PASSWORD:'fixture',WFCS_SCAN_SESSION_SECRET:'only-fixture-01234567890123456789012345',WFCS_SHEET_TOKEN:token,WFCS_SHEET_WEBHOOK_URL:'https://script.google.com/macros/s/fixture/exec'});
 const original=global.fetch;let calls=0;
 global.fetch=async(_,opts)=>{calls++;const b=JSON.parse(opts.body);assert.equal(b.action,'inventory');assert.equal(b.token,token);assert.equal(b.before,6);return new Response(JSON.stringify({ok:true,rows:[{row:5,cells:['00123456',...Array(17).fill('')]},{row:4,cells:Array(22).fill('secret')}],nextBefore:null,token}),{status:200})};
 const call=async(headers={},query={inventory:'1',before:'6'})=>{const res={setHeader(){},status(n){this.code=n;return this},json(d){this.body=d;return this}};await handler({method:'GET',headers,query},res);return res};
 try{
  assert.equal((await call()).code,401);assert.equal(calls,0);
  const auth={cookie:'wfcs_scan_session='+S.mint()};
  assert.equal((await call(auth,{inventory:'1',before:'bad'})).code,400);assert.equal(calls,0);
  const r=await call(auth);assert.equal(r.code,200);assert.equal(r.body.rows.length,1);assert.equal(r.body.rows[0].cells[0],'00123456');assert.equal(r.body.token,undefined);assert.equal(r.body.rows[0].cells.length,18);
 }finally{global.fetch=original;for(const k of ['WFCS_SCAN_PASSWORD','WFCS_SCAN_SESSION_SECRET','WFCS_SHEET_TOKEN','WFCS_SHEET_WEBHOOK_URL'])delete process.env[k]}
});
test('worker API pairing is staff-only, scoped credential grants only queue actions',async()=>{
 const S=require('../lib/scan-security.cjs'),handler=require('../api/sheet-worker');
 const env=process.env;Object.assign(env,{WFCS_SCAN_PASSWORD:'fixture',WFCS_SCAN_SESSION_SECRET:'only-fixture-01234567890123456789012345',WFCS_SHEET_TOKEN:token,WFCS_SHEET_WEBHOOK_URL:'https://script.google.com/macros/s/fixture/exec'});
 const workerId=crypto.randomUUID(),job={jobId:crypto.randomUUID(),claimId:crypto.randomUUID(),cert:'00123456',grader:'PSA'};
 const orig=global.fetch;let seen;
 global.fetch=async(url,opts)=>{const data=JSON.parse(opts.body);seen=data;assert.equal(data.token,token);return new Response(JSON.stringify(data.action==='queue_status'?{ok:true,queueConfigured:true}:data.action==='claim'?{ok:true,job}:{ok:true,row:2}),{status:200})};
 const call=async(body,headers={})=>{const r={setHeader(){},status(n){this.code=n;return this},json(d){this.body=d;return this}};await handler({method:'POST',headers,body:{workerId,...body}},r);return r};
 try{
  assert.equal((await call({action:'pair'})).code,401);
  const paired=await call({action:'pair'},{cookie:'wfcs_scan_session='+S.mint()});assert.equal(paired.code,200);assert.match(paired.body.token,/^[a-f0-9]{64}$/);assert.notEqual(paired.body.token,token);
  const auth={authorization:'Bearer '+paired.body.token};assert.equal((await call({action:'claim'},auth)).body.job.jobId,job.jobId);assert.equal((await call({action:'unrelated'},auth)).code,400);
  const raw={ok:true,sameGrade:true,cert:job.cert,grader:job.grader,card:{label:'Test card',grade:'PSA 10'},profileUrl:'https://app.cardladder.com/sales-history',cardLadderValue:105,comps:[{price:100,date:'2026-11-02',grade:'PSA 10'}]};
  const done=await call({action:'complete',job,result:raw},auth);assert.equal(done.code,200);assert.equal(seen.action,'queue_result');assert.equal(seen.result.averageComp,100);
  assert.equal((await call({action:'complete',job,result:{...raw,sameGrade:false}},auth)).code,400);
 }finally{global.fetch=orig;for(const k of ['WFCS_SCAN_PASSWORD','WFCS_SCAN_SESSION_SECRET','WFCS_SHEET_TOKEN','WFCS_SHEET_WEBHOOK_URL'])delete env[k]}
});
