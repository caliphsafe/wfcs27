'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const R=require('../lib/companion-result.cjs');const S=require('../lib/scan-security.cjs');
const result={ok:true,cert:'00123456',grader:'PSA',sameGrade:true,card:{label:'2024 Test card PSA 10',grade:'PSA 10'},profileUrl:'https://app.cardladder.com/sales-history',cardLadderValue:105,comps:[{price:120,date:'2026-11-03',grade:'PSA 10'},{price:100,date:'2026-11-02',grade:'PSA 10'},{price:80,date:'2026-11-01',grade:'PSA 10'}]};
const body={cert:result.cert,grader:'PSA',action:'result',result};
test('normalizes browser result and calculates the average',()=>{const d=R.normalize(body);assert.equal(d.averageComp,100);assert.equal(d.cert,'00123456');assert.equal(d.completeness,'complete');assert.equal(d.source,R.SOURCE)});
test('large expanded Card Ladder values remain numeric and complete',()=>{const d=R.normalize({...body,result:{...result,cardLadderValue:917390}});assert.equal(d.cardLadderValue,917390);assert.equal(d.completeness,'complete')});
test('rejects uncertified matches and mixed grade, future or invalid dates',()=>{for(const r of [{...result,sameGrade:false},{...result,cert:'00999999'},{...result,comps:[{...result.comps[0],grade:'PSA 9'}]},{...result,comps:[{...result.comps[0],date:'2026-02-30'}]}])assert.throws(()=>R.normalize({...body,result:r}))});
test('missing Card Ladder value remains blank',()=>{const d=R.normalize({...body,result:{...result,cardLadderValue:null}});assert.equal(d.cardLadderValue,null);assert.equal(d.completeness,'partial')});
test('sheet webhook allowlists the official Google execution endpoint',()=>{const {webhook}=require('../lib/sheet-receiver.cjs');process.env.WFCS_SHEET_WEBHOOK_URL='https://evil.example/macros/s/123/exec';assert.equal(webhook(),null);process.env.WFCS_SHEET_WEBHOOK_URL='https://script.google.com/macros/s/test_123/exec';assert.ok(webhook());delete process.env.WFCS_SHEET_WEBHOOK_URL});
test('import is staff-only and exposes no secret; missing sheet is reported',async()=>{const h=require('../api/scan-import');const res=()=>({setHeader(){},status(n){this.code=n;return this},json(d){this.body=d;return this}});let r=res();await h({method:'POST',headers:{},body},r);assert.equal(r.code,401);process.env.WFCS_SCAN_PASSWORD='test';process.env.WFCS_SCAN_SESSION_SECRET='a-test-only-session-secret-0123456789';r=res();await h({method:'POST',headers:{cookie:'wfcs_scan_session='+S.mint()},body},r);assert.equal(r.code,200);assert.equal(r.body.result.averageComp,100);assert.equal(r.body.sheet.code,'not_configured');delete process.env.WFCS_SCAN_PASSWORD;delete process.env.WFCS_SCAN_SESSION_SECRET});
test('browser reads rendered exact-grade sale rows and refuses mixed grades',async()=>{
 const {chromium:pw}=await import('playwright-core');const {default:chromium}=await import('@sparticuz/chromium');const {readCardLadder}=await import('../browser-companion/cardladder-page.mjs');
 const browser=await pw.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
 try{const page=await browser.newPage();
 const fixture=grade=>`<button id="open">#</button><div id="root"></div><script>document.getElementById('open').onclick=()=>{document.getElementById('root').innerHTML='<form><input placeholder="Certification number"><select><option>PSA</option><option>CGC</option></select><select><option>All grades</option><option>Same Grade</option></select><button type="button" id="search">Search</button></form>';document.getElementById('search').onclick=()=>{document.getElementById('root').innerHTML='<h2>Cert #00123456</h2><h3>2024 Test card PSA 10</h3><div>CL Value $105</div><article>2024 Test card PSA 10 Nov 3, 2026 $120</article><article>2024 Test card PSA ${grade} Nov 2, 2026 $100</article><article>2024 Test card PSA 10 Nov 1, 2026 $80</article>'}}</script>`;
 await page.setContent(fixture('10'));const r=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(r.ok,true,JSON.stringify(r));assert.deepEqual(r.comps.map(c=>c.price),[120,100,80]);assert.equal(r.cardLadderValue,105);
 // Current Sales History layout: icon-only control within the listing-title
 // input and a distinct filters button immediately outside.
 const liveLayout=fixture('10').replace('<button id="open">#</button>',`<div><input placeholder="Search" /><div style="display:flex;align-items:center;width:560px;height:48px"><input placeholder="Search listing titles" style="width:520px;height:40px"><button id="open" style="width:36px;height:40px"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/><line x1="11" y1="3" x2="7" y2="21"/><line x1="17" y1="3" x2="13" y2="21"/></svg></button></div><button aria-label="Filters">Filters</button></div>`);
 await page.setContent(liveLayout);const iconResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(iconResult.ok,true,JSON.stringify(iconResult));assert.equal(iconResult.comps.length,3);
 const unnamedLayout=liveLayout.replace(/<line[^>]*\/>/g,'<path d="M5 5L18 18"/>');
 await page.setContent(unnamedLayout);const geomResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(geomResult.ok,true,JSON.stringify(geomResult));
 // Match the signed-in modal labels shown by the user, including the
 // checked same-grade-only checkbox and a preselected grading company.
 const observedModal=unnamedLayout.replace('<input placeholder="Certification number"><select><option>PSA</option><option>CGC</option></select><select><option>All grades</option><option>Same Grade</option></select><button type="button" id="search">Search</button>','<h2>SEARCH SALES BY CERT #</h2><label>Cert #<input placeholder="63444200"></label><button type="button" role="combobox" aria-label="Grader">PSA</button><label><input type="checkbox" checked>Show sales from this grade only</label><button type="button" id="search">Submit</button>');
 await page.setContent(observedModal);const modalResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(modalResult.ok,true,JSON.stringify(modalResult));assert.equal(modalResult.sameGrade,true);
 // Result layout in the signed-in screenshot: no cert heading; a new
 // Grade/Grader/Profile filter summary and labeled sale list items.
 const observedResults=observedModal.replace('<h2>Cert #00123456</h2><h3>2024 Test card PSA 10</h3><div>CL Value $105</div>','<div>Grade: 10, Grader: PSA, Profile: 2024 Test card (Pop 123)</div><div>CL Value $105</div>').replace(/<article>(.*?) Nov (\d), 2026 \$([0-9]+)<\/article>/g,'<div><div>$1</div><div>Date Sold <strong>Nov $2, 2026</strong></div><div>Type Auction</div><div>Price <strong>$$$3</strong></div></div>');
 await page.setContent(observedResults);const profileResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(profileResult.ok,true,JSON.stringify(profileResult));assert.equal(profileResult.card.label,'2024 Test card');assert.equal(profileResult.cardLadderValue,105);assert.deepEqual(profileResult.comps.map(c=>c.price),[120,100,80]);
 // Actual live icon markup from DevTools (Material Icons ligature "tag").
 // The click is wired on its enclosing div, not an accessible button.
 const inspected=observedResults.replace(/<button id="open"[^>]*><svg[\s\S]*?<\/svg><\/button>/,'<div id="open"><i data-v-65d8b516="" data-v-520a4414="" class="icon material-icons icon" style="font-size: 20px;">tag</i></div>');
 await page.setContent(inspected);const inspectedResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(inspectedResult.ok,true,JSON.stringify(inspectedResult));assert.equal(inspectedResult.cardLadderValue,105);
 const customModal=inspected.replace('<button type="button" role="combobox" aria-label="Grader">PSA</button>','<div><span>Grader</span><div><span>PSA</span><i class="material-icons">expand_more</i></div></div>').replace('<label><input type="checkbox" checked>Show sales from this grade only</label>','<div><div class="checkbox"><i data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i></div><span>Show sales from this grade only</span></div>');
 await page.setContent(customModal);const customResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(customResult.ok,true,JSON.stringify(customResult));assert.equal(customResult.cardLadderValue,105);
 // Actual failure: the checkbox has inline text, and the dialog is
 // removed on submit. The new explicit Grade/Grader/Profile summary
 // still proves the exact-grade restriction.
 const inline=customModal.replace('<div class="checkbox"><i data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i></div><span>Show sales from this grade only</span>','<i data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i>Show sales from this grade only');
 await page.setContent(inline);const inlineResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(inlineResult.ok,true,JSON.stringify(inlineResult));
 // The live CL Value label is a wordmark image (dark and light variants)
 // rather than literal text. Its unique viewBox + path prefixes identify
 // it while the adjacent amount stays separate from the latest sale.
 const logoSvg=encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80.388 13.467"><path d="M12.978-12.636,8.5 L10 10"/><path d="M6.607,13.147 L5 5"/></svg>');
 const imageValue=customModal.replace('<div>CL Value $105</div>',`<div><img width="80" height="14" class="dark-only" src="data:image/svg+xml,${logoSvg}"><img width="80" height="14" class="light-only" style="display:none" src="data:image/svg+xml,${logoSvg}"><strong>$105.25</strong><i class="material-icons">help_outline</i></div>`);
 await page.setContent(imageValue);const imageResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(imageResult.ok,true,JSON.stringify(imageResult));assert.equal(imageResult.cardLadderValue,105.25);assert.deepEqual(imageResult.comps.map(c=>c.price),[120,100,80]);
 // Large values may be formatted in thousands or millions. Both the
 // wordmark and text label layouts must expand the displayed number.
 for(const [display,amount] of [['$917.39k',917390],['$1.25M',1250000],['$2,600.00',2600],['$917.39 K',917390]]){
  await page.setContent(imageValue.replace('$105.25',()=>display));
  const large=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});
  assert.equal(large.ok,true,JSON.stringify(large));assert.equal(large.cardLadderValue,amount,display);
  assert.deepEqual(large.comps.map(c=>c.price),[120,100,80]);
 }
 await page.setContent(observedResults.replace('CL Value $105','CL Value $1.25m').replace('>$120</strong>','>$1.2M</strong>'));
 const million=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});
 assert.equal(million.ok,true,JSON.stringify(million));assert.equal(million.cardLadderValue,1250000);
 assert.equal(million.comps[0].price,1200000);
 const reordered=imageValue.replace('Grade: 10, Grader: PSA, Profile: 2024 Test card (Pop 123)','Profile: 2024 Test card (Pop 123), Grader: PSA, Grade: 10');
 await page.setContent(reordered);const reorderResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(reorderResult.ok,true,JSON.stringify(reorderResult));assert.equal(reorderResult.card.label,'2024 Test card');assert.equal(reorderResult.cardLadderValue,105.25);
 // Some profile summaries render separately from the explicit grade and
 // grader URL filters. Only a new cert-submitted result with both is valid.
 const filtered=imageValue.replace('Grade: 10, Grader: PSA, Profile: 2024 Test card (Pop 123)','Profile: 2024 Test card (Pop 123)').replace("document.getElementById('search').onclick=()=>{","document.getElementById('search').onclick=()=>{history.replaceState(null,'','?filters=grader%3Apsa%7Cgrade%3A10%7CprofileId%3Amatched-123');");
 await page.route('https://app.cardladder.com/sales-history',r=>r.fulfill({contentType:'text/html',body:filtered}));
 await page.goto('https://app.cardladder.com/sales-history');
 const urlResult=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(urlResult.ok,true,JSON.stringify(urlResult));assert.equal(urlResult.card.grade,'PSA 10');assert.equal(urlResult.cardLadderValue,105.25);
 await page.goto('about:blank');
 // Regression: a custom checked checkbox must never be clicked, while
 // an unchecked one must receive exactly one click and become checked.
 const toggleFixture=customModal.replace('<div class="checkbox"><i data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i></div><span>Show sales from this grade only</span>','<div id="grade-toggle"><i id="grade-glyph" data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i><span>Show sales from this grade only</span></div>').replace("document.getElementById('search').onclick=()=>{","window.__gradeClicks=0;document.getElementById('grade-toggle').onclick=()=>{window.__gradeClicks++;const g=document.getElementById('grade-glyph');g.textContent=g.textContent==='check_box'?'check_box_outline_blank':'check_box';g.classList.toggle('active')};document.getElementById('search').onclick=()=>{if(document.getElementById('grade-glyph').textContent!=='check_box'){document.getElementById('root').innerHTML='<div>Profile: 2024 Test card</div>';return;}");
 await page.setContent(toggleFixture);const kept=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(kept.ok,true,JSON.stringify(kept));assert.equal(await page.evaluate(()=>window.__gradeClicks),0);
 await page.setContent(toggleFixture.replace('class="icon material-icons icon active">check_box</i>','class="icon material-icons icon">check_box_outline_blank</i>'));const enabled=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(enabled.ok,true,JSON.stringify(enabled));assert.equal(await page.evaluate(()=>window.__gradeClicks),1);

 const missingControl=customModal.replace('<div class="checkbox"><i data-v-65d8b516="" data-v-333e8f26="" class="icon material-icons icon active">check_box</i></div><span>Show sales from this grade only</span>','<span>Show sales from this grade only</span>');
 await page.setContent(missingControl);const returnedFilter=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(returnedFilter.ok,true,JSON.stringify(returnedFilter));assert.equal(returnedFilter.sameGrade,true);
 const noFilter=missingControl.replace('<div>Grade: 10, Grader: PSA, Profile: 2024 Test card (Pop 123)</div>','<h2>Cert #00123456</h2><h3>2024 Test card PSA 10</h3>');
 await page.setContent(noFilter);const rejected=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(rejected.code,'same_grade');






 await page.setContent(fixture('9'));const wrong=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(wrong.code,'mixed_grade');
 await page.setContent('<input type="password">');const login=await page.evaluate(readCardLadder,{cert:'00123456',grader:'PSA'});assert.equal(login.code,'login_required');
 }finally{await browser.close()}
});

test('companion reuses a background tab for lookups and focuses Card Ladder only for connect or sign-in',async()=>{
 const calls=[];let listener,tab,storedId,reply={ok:true},id=22;
 global.chrome={
  storage:{session:{get:async()=>({cardTabId:storedId}),set:async v=>{storedId=v.cardTabId}}},
  tabs:{
   create:async opts=>{calls.push(['create',opts]);tab={id,windowId:7,status:'complete',url:opts.url};return tab},
   get:async()=>tab,
   update:async (tid,opts)=>{calls.push(['update',opts]);if(opts.url)tab.url=opts.url;return tab}
  },windows:{update:async (wid,opts)=>{calls.push(['focus',opts])}},
  runtime:{onMessage:{addListener:fn=>{listener=fn}},getManifest:()=>({version:'1.0.3'})},
  scripting:{executeScript:async()=>[{result:reply}]}
 };
 try{
  await import('../browser-companion/background.mjs');
  const send=(action)=>new Promise(resolve=>listener({action,cert:'00123456',grader:'PSA'},{url:'https://wfcs27.vercel.app/scan',frameId:0,tab:{id:55}},resolve));
  assert.equal((await send('lookup')).ok,true);assert.equal(calls[0][1].active,false);assert.equal(calls.some(c=>c[0]==='focus'),false);
  calls.length=0;assert.equal((await send('lookup')).ok,true);assert.equal(calls[0][1].active,undefined);assert.equal(calls.some(c=>c[0]==='focus'),false);
  calls.length=0;reply={ok:false,code:'login_required'};assert.equal((await send('lookup')).code,'login_required');assert.ok(calls.some(c=>c[0]==='focus'));
  calls.length=0;assert.equal((await send('connect')).ok,true);assert.ok(calls.some(c=>c[0]==='focus'));
 }finally{delete global.chrome}
});

test('repeated lookup waits for a fresh route and retries a transient profile failure once',async()=>{
 let listener,storedId=22,tab={id:22,windowId:7,status:'complete',url:'https://app.cardladder.com/sales-history?filters=profileId%3Aold'},reads=0,updates=0,attempts=0,nav=false;
 global.chrome={
  storage:{session:{get:async()=>({cardTabId:storedId}),set:async v=>{storedId=v.cardTabId}}},
  tabs:{get:async()=>{if(nav&&++reads>=3){tab.url='https://app.cardladder.com/sales-history';nav=false}return {...tab}},update:async(_,opts)=>{assert.equal(opts.active,undefined);assert.equal(opts.url,'https://app.cardladder.com/sales-history');reads=0;nav=true;updates++;return {...tab}}},
  windows:{update:async()=>{throw Error('Unexpected foreground activation')}},
  runtime:{onMessage:{addListener:fn=>{listener=fn}},getManifest:()=>({version:'1.1.1'})},
  scripting:{executeScript:async()=>{assert.equal(tab.url,'https://app.cardladder.com/sales-history');assert.ok(reads>=3);tab.url+='?filters=profileId%3Aresult';return [{result:++attempts===1?{ok:false,code:'cert_match'}:{ok:true}}]}}
 };
 try{
  await import('../browser-companion/background.mjs?fresh-navigation-test');
  const r=await new Promise(resolve=>listener({action:'lookup',cert:'108883373',grader:'PSA'},{url:'https://wfcs27.vercel.app/scan',frameId:0,tab:{id:55}},resolve));
  assert.equal(r.ok,true);assert.equal(updates,2);assert.equal(attempts,2);
 }finally{delete global.chrome}
});

test('enabled spreadsheet worker claims and completes a queued certificate without opening the scanner',async()=>{
 const crypto=require('node:crypto');
 const origFetch=global.fetch;const local={},calls=[];let listener,alarmHandler,tab,storedId,alarm,claimOnce=true,waitComplete;
 const finished=new Promise(resolve=>{waitComplete=resolve});
 const job={jobId:crypto.randomUUID(),claimId:crypto.randomUUID(),cert:'00123456',grader:'PSA'},workerId=crypto.randomUUID();
 global.chrome={
  storage:{
   local:{get:async k=>({[k]:local[k]}),set:async v=>Object.assign(local,v),remove:async k=>{delete local[k]},setAccessLevel:async()=>{}},
   session:{get:async()=>({cardTabId:storedId}),set:async v=>{storedId=v.cardTabId}}
  },
  tabs:{create:async opt=>{calls.push(['tab',opt]);tab={id:22,url:opt.url,status:'complete',windowId:1};return tab},get:async()=>tab,update:async(_,opt)=>{calls.push(['tab-update',opt]);if(opt.url)tab.url=opt.url;return tab}},
  windows:{update:async()=>{calls.push(['focus'])}},
  runtime:{onMessage:{addListener:f=>{listener=f}},onStartup:{addListener(){}},onInstalled:{addListener(){}},getManifest:()=>({version:'1.1.0'})},
  alarms:{get:async()=>alarm,create:async(name,opts)=>{alarm={name,...opts}},clear:async()=>{alarm=null},onAlarm:{addListener:f=>{alarmHandler=f}}},
  scripting:{executeScript:async()=>[{result:{ok:true,cert:job.cert,grader:job.grader,sameGrade:true}}]}
 };
 global.fetch=async(url,options)=>{
  assert.equal(url,'https://wfcs27.vercel.app/api/sheet-worker');assert.equal(options.credentials,'omit');
  assert.equal(options.headers.Authorization,'Bearer '+'a'.repeat(64));const b=JSON.parse(options.body);assert.equal(b.workerId,workerId);
  calls.push(['request',b.action]);
  if(b.action==='claim'){const next=claimOnce?job:null;claimOnce=false;return new Response(JSON.stringify({ok:true,job:next}),{status:200})}
  if(b.action==='complete'){assert.equal(b.job.jobId,job.jobId);waitComplete();return new Response(JSON.stringify({ok:true,row:2}),{status:200})}
  throw Error('Unexpected action');
 };
 try{
  await import('../browser-companion/background.mjs?queue-test');
  const send=(msg)=>new Promise(resolve=>listener(msg,{url:'https://wfcs27.vercel.app/scan',frameId:0,tab:{id:55}},resolve));
  const enabled=await send({action:'queue-enable',workerId,token:'a'.repeat(64)});
  assert.equal(enabled.queueEnabled,true);assert.equal(enabled.token,undefined);assert.equal(alarm.periodInMinutes,.5);
  await Promise.race([finished,new Promise((_,reject)=>setTimeout(()=>reject(Error('Queue did not complete.')),3000))]);await new Promise(r=>setTimeout(r,30));
  assert.equal(local.wfcsPendingCompletion,undefined);assert.equal(calls.find(c=>c[0]==='tab')[1].active,false);assert.equal(calls.some(c=>c[0]==='focus'),false);
  assert.equal((await send({action:'ping'})).queueEnabled,true);
  const disabled=await send({action:'queue-disable'});assert.equal(disabled.queueEnabled,false);assert.equal(alarm,null);assert.equal(local.wfcsSheetWorker,undefined);
 }finally{delete global.chrome;global.fetch=origFetch}
});
