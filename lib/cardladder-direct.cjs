'use strict';
// Direct, authorized Card Ladder Pro UI adapter. No hidden API or other pricing provider.
const APP='https://app.cardladder.com';
const SALES=APP+'/sales-history';
const GRADERS=new Set(['psa','cgc','bgs','sgc']);
const cache=new Map(),pending=new Map();
let sessionState=null, sessionAt=0;
function failure(code,message,status=503){return Object.assign(new Error(message),{code,status})}
function validate(cert,grader='psa'){
 if(typeof cert!=='string'||!/^[A-Z0-9-]{5,24}$/i.test(cert.trim()))throw failure('invalid_cert','Enter a valid certification number.',400);
 grader=String(grader).toLowerCase();
 if(!GRADERS.has(grader))throw failure('invalid_grader','Select PSA, CGC, BGS or SGC.',400);
 return {cert:cert.trim(),grader};
}
function configured(){return !!(process.env.CARDLADDER_USERNAME&&process.env.CARDLADDER_PASSWORD)}
function money(v){const m=String(v||'').trim().match(/^\$\s*([\d,]+(?:\.\d{1,2})?)\s*(?:USD)?$/i);if(!m)return null;const n=Number(m[1].replace(/,/g,''));return Number.isFinite(n)&&n>0?n:null}
function saleDate(v){const s=String(v||'').trim();if(!/^(?:\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4})$/i.test(s))return null;const t=Date.parse(s);return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):null}
function sameGrade(text,grader){return new RegExp('\\b'+grader+'\\s*[-:]?\\s*(?:GEM\\s*(?:MINT)?\\s*|MINT\\s*|PRISTINE\\s*)?(10|[1-9](?:\\.5)?)(?![\\d.])','i').exec(String(text||''))?.[1]||null}
function officialLink(value){
 try{const u=new URL(value,APP);return /^https:$/.test(u.protocol)&&!u.username&&!u.password&&['app.cardladder.com','www.cardladder.com','cardladder.com'].includes(u.hostname)?u.origin+u.pathname:null}catch{return null}
}
// Parse only explicit, visible sale rows. Require same grade across the returned
// rows; ambiguous prices, dates, labels and mixed grades are not accepted.
function parseRows(rows,grader){
 const out=[],seen=new Set();
 for(const row of rows||[]){
  const label=String(row.label||'').trim().slice(0,240);
  const grade=sameGrade(label,grader);
  const price=money(row.price),date=saleDate(row.date);
  if(!label||!grade||price===null||!date||!row.url)continue;
  const url=officialLink(row.url);if(!url||seen.has(url))continue;
  seen.add(url);out.push({label,grade,price,date,url,platform:'Card Ladder Sales History',saleType:''});
 }
 if(!out.length)throw failure('cardladder_no_verified_sales','Card Ladder returned no sale rows that could be verified for this grading company.');
 if(new Set(out.map(x=>x.grade)).size!==1)throw failure('cardladder_grade_ambiguous','Card Ladder results contain more than one grade. No prices were imported.');
 return out.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,3);
}
function summarize({cert,grader,rows,value,profile}){
 const sales=parseRows(rows,grader),clValue=money(value),comps=sales.map(({price,date,url,platform,saleType})=>({price,date,url,platform,saleType}));
 return {cert,grader:grader.toUpperCase(),card:{label:sales[0].label,grade:grader.toUpperCase()+' '+sales[0].grade,year:null,set:null,number:null},
  cardLadderValue:clValue,cardLadderValueUpdatedAt:null,lastSaleEstimate:null,profileUrl:officialLink(profile),comps,
  averageComp:Math.round(comps.reduce((sum,c)=>sum+c.price,0)/comps.length*100)/100,averageCount:comps.length,
  retrievedAt:new Date().toISOString(),source:'Card Ladder Pro (direct)',valueSource:'cardladder',isFallback:false,dataStatus:'live',
  completeness:clValue===null||comps.length<3?'partial':'complete'};
}
async function visible(locator){try{return await locator.count()===1&&await locator.isVisible()}catch{return false}}
async function firstVisible(locators){for(const l of locators)if(await visible(l))return l;return null}
async function waitControl(locators,ms=10000){const until=Date.now()+ms;do{const l=await firstVisible(locators);if(l)return l;await new Promise(r=>setTimeout(r,300))}while(Date.now()<until);return null}
async function isSales(page){return new URL(page.url()).origin===APP&&new URL(page.url()).pathname.startsWith('/sales-history')}
// Card Ladder's public login currently renders input#email, input#password,
// and a real submit button. Wait for hydration as well as DOM navigation.
async function loginControls(page,ms=25000){
 const deadline=Date.now()+ms;
 const selectors={
  email:[page.locator('input#email[type="email"]'),page.locator('input[name="email"][type="email"]'),page.getByLabel(/^email$/i),page.locator('input[type=email]')],
  password:[page.locator('input#password[type="password"]'),page.locator('input[name="password"][type="password"]'),page.getByLabel(/^password$/i),page.locator('input[type=password]')],
  submit:[page.locator('form button[type="submit"]').filter({hasText:/^\s*submit\s*$/i}),page.locator('button[type="submit"]').filter({hasText:/^\s*submit\s*$/i}),page.getByRole('button',{name:/^(submit|log in|login|sign in)$/i})]
 };
 do{
  const [email,password,submit]=await Promise.all(Object.values(selectors).map(firstVisible));
  if(email&&password&&submit)return {email,password,submit};
  await new Promise(r=>setTimeout(r,350));
 }while(Date.now()<deadline);
 return null;
}
async function loginPageState(page,status,errors=0){
 // Only public form metadata and booleans. Never log HTML, credentials, cookies,
 // form values, URL queries, account information, or raw JavaScript error text.
 let snapshot={};
 try{
  snapshot=await page.evaluate(()=>{
   const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
   const body=document.body?.innerText||'';
   const count=sel=>[...document.querySelectorAll(sel)].filter(visible).length;
   return {readyState:document.readyState,loginHeading:[...document.querySelectorAll('h1,h2')].some(e=>/^login$/i.test(e.textContent.trim())),
    emailFields:count('input[type=email]'),passwordFields:count('input[type=password]'),submitButtons:count('button[type=submit]'),
    pageEmpty:!body.trim(),challengeText:/verify (?:that )?you are (?:a )?human|checking your browser|complete the security check|security verification|captcha challenge/i.test(body),
    deniedText:/access denied|request blocked|automated (?:access|traffic).*blocked/i.test(body)};
  });
 }catch{}
 let origin='unknown',path='unknown';try{const u=new URL(page.url());origin=u.origin;path=u.pathname==='/login'?'/login':u.pathname==='/sales-history'?'/sales-history':'other'}catch{}
 const info={status:status||null,origin,path,scriptErrorCount:errors,...snapshot};
 console.warn('[Card Ladder direct] login page diagnostics:',JSON.stringify(info));
 return info;
}
async function login(page,ctx,hasSession=false){
 const certControl=()=>page.getByRole('button',{name:/^(#|search by cert(?:ification)?(?: number| #)?|cert(?:ification)? search)$/i});
 const certControls=()=>[certControl(),page.locator('button').filter({hasText:/^\s*#\s*$/}),page.locator('[title]').filter({hasText:/^\s*#\s*$/})];
 // A fresh browser should start on the real login form, not the public
 // subscription page to which Sales History redirects signed-out visitors.
 if(hasSession){
  await page.goto(SALES,{waitUntil:'domcontentloaded'});
  if(await isSales(page)&&await waitControl(certControls(),8000))return;
 }
 let scriptErrors=0;const onError=()=>{scriptErrors++};page.on('pageerror',onError);
 try{
  const response=await page.goto(APP+'/login',{waitUntil:'domcontentloaded',timeout:25000});
  const status=response?.status();
  if(new URL(page.url()).origin!==APP)throw failure('cardladder_login_redirect','Card Ladder sign-in redirected outside the official app.');
  if(status>=400){
   const info=await loginPageState(page,status,scriptErrors);
   if(info.challengeText||info.deniedText)throw failure('cardladder_verification_required','Card Ladder requested security verification or denied the server sign-in. No credentials were submitted.');
   throw failure('cardladder_login_http','Card Ladder sign-in page returned HTTP '+status+'. No credentials were submitted.');
  }
  const controls=await loginControls(page);
  if(!controls){
   const info=await loginPageState(page,status,scriptErrors);
   if(info.challengeText||info.deniedText)throw failure('cardladder_verification_required','Card Ladder requested security verification or denied the server sign-in. No credentials were submitted.');
   throw failure('cardladder_login_unavailable','Card Ladder login form did not finish loading in the server browser. Visible fields: email '+(info.emailFields??'unknown')+', password '+(info.passwordFields??'unknown')+', submit '+(info.submitButtons??'unknown')+'.');
  }
  if(new URL(page.url()).origin!==APP||new URL(page.url()).pathname!=='/login')throw failure('cardladder_login_redirect','Card Ladder login location changed before sign-in.');
  await controls.email.fill(process.env.CARDLADDER_USERNAME);
  await controls.password.fill(process.env.CARDLADDER_PASSWORD);
  await controls.submit.click();
  console.info('[Card Ladder direct] Login form submitted through official page.');
  // Never bypass a human verification or a rejected sign-in.
  try{await page.waitForURL(u=>u.origin===APP&&!u.pathname.startsWith('/login'),{timeout:25000})}
  catch{
   const info=await loginPageState(page,status,scriptErrors);
   if(info.challengeText||info.deniedText)throw failure('cardladder_verification_required','Card Ladder requested security verification or denied the server sign-in. Manual verification may be required.');
   throw failure('cardladder_login_required','Card Ladder did not complete sign-in. The account may require verification or may have rejected the credentials.');
  }
 }finally{page.off('pageerror',onError)}
 await page.goto(SALES,{waitUntil:'domcontentloaded'});
 if(!await waitControl(certControls(),15000)||!await isSales(page))throw failure('cardladder_pro_required','Card Ladder did not open the authenticated Sales History search.');
 sessionState=await ctx.storageState();sessionAt=Date.now();
}
async function selectGrader(scope,page,grader){
 const name=new RegExp('^'+grader+'$','i');
 const native=scope.locator('select');
 if(await visible(native)){
  const labels=await native.locator('option').allTextContents();
  const label=labels.find(x=>name.test(x.trim()));
  if(!label)throw failure('cardladder_grader_control','The requested grader was not listed.');
  await native.selectOption({label});return;
 }
 const radio=scope.getByRole('radio',{name});
 if(await visible(radio)){await radio.check();return}
 const button=scope.getByRole('button',{name});
 if(await visible(button)){await button.click();return}
 const combo=scope.getByRole('combobox');
 if(await visible(combo)){
  await combo.click();const option=await waitControl([page.getByRole('option',{name}),page.getByRole('menuitem',{name}),page.getByText(name,{exact:true})],4000);
  if(!option)throw failure('cardladder_grader_control','The requested grader was not listed.');
  await option.click();return;
 }
 const option=scope.getByText(name,{exact:true});
 if(await visible(option)){await option.click();return}
 throw failure('cardladder_grader_control','Card Ladder grading company selection could not be verified.');
}
async function searchCert(page,cert,grader){
 const control=await waitControl([page.getByRole('button',{name:/^(#|search by cert(?:ification)?(?: number| #)?|cert(?:ification)? search)$/i}),page.locator('button').filter({hasText:/^\s*#\s*$/}),page.locator('[title]').filter({hasText:/^\s*#\s*$/})],10000);
 if(!control)throw failure('cardladder_search_control','Card Ladder certificate search control was not found.');
 await control.click();
 const dialog=page.getByRole('dialog');const scope=await visible(dialog)?dialog:page;
 const input=await waitControl([scope.getByLabel(/cert(?:ification)?(?:\s*(?:number|#))?/i),scope.getByPlaceholder(/cert(?:ification)?/i),scope.locator('input[type=number]')],9000);
 if(!input)throw failure('cardladder_cert_control','The Card Ladder certification field was not found.');
 await input.fill(cert);await selectGrader(scope,page,grader);
 const search=await waitControl([scope.getByRole('button',{name:/^(search|submit|find|find card|search cert|search by cert|lookup)$/i})],6000);
 if(!search)throw failure('cardladder_search_control','Card Ladder certificate search button was not found.');
 await search.click();
 // Require explicit exact-grade mode from Card Ladder's documented cert search.
 const exact=await waitControl([page.getByRole('button',{name:/^same grade$/i}),page.getByRole('radio',{name:/^same grade$/i}),page.getByRole('tab',{name:/^same grade$/i}),page.getByText(/^same grade$/i,{exact:true})],18000);
 if(!exact)throw failure('cardladder_exact_grade_unverified','Card Ladder did not expose the exact-grade result filter. No prices were imported.');
 await exact.click();
 // Wait for rendered results, not network endpoints. No private APIs are used.
 await page.waitForFunction(()=>!document.querySelector('[aria-busy="true"]')&&document.body.innerText.includes('$'),null,{timeout:18000}).catch(()=>{});
 if(!await isSales(page))throw failure('cardladder_search_redirect','Card Ladder left the verified Sales History view.');
}
async function captureSales(page,grader){
 return page.evaluate(({grader})=>{
  const dollars=/\$\s*[\d,]+(?:\.\d{1,2})?\b/g;
  const dates=/(?:\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4})/gi;
  const gradeRE=new RegExp('\\b'+grader+'\\s*[-:]?\\s*(?:(?:GEM(?:\\s+MINT)?|MINT|PRISTINE)\\s+)?(?:10|[1-9](?:\\.5)?)(?![\\d.])','i');
  const seen=new Set(),rows=[];
  // Each candidate must be a visible, distinct first-party sale link within
  // a compact DOM group with exactly one sale price and one date and grade.
  for(const a of document.querySelectorAll('a[href]')){
   const title=(a.getAttribute('aria-label')||a.getAttribute('title')||a.innerText||'').split('\n').map(x=>x.trim()).find(x=>gradeRE.test(x)&&!x.includes('$'))||'';
   if(!gradeRE.test(title)||!a.getClientRects().length)continue;
   let u;try{u=new URL(a.href)}catch{continue}
   if(!['app.cardladder.com','www.cardladder.com','cardladder.com'].includes(u.hostname)||!/(?:sale|sales-history)\b/i.test(u.pathname)||seen.has(u.href))continue;
   for(let e=a,i=0;e&&i<5;e=e.parentElement,i++){
    const t=e.innerText||'';if(t.length>1500)break;
    const prices=[...t.matchAll(dollars)].map(x=>x[0]),ds=[...t.matchAll(dates)].map(x=>x[0]);
    if(prices.length===1&&ds.length===1&&gradeRE.test(t)){
     rows.push({label:title,price:prices[0],date:ds[0],url:u.href});seen.add(u.href);break;
    }
    if(prices.length>1||ds.length>1)break;
   }
  }
  return rows;
 },{grader});
}
async function captureValue(page,url,grader,grade){
 if(!officialLink(url))return null;
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>/Card Ladder Value|CL Value/i.test(document.body?.innerText||''),null,{timeout:8000}).catch(()=>{});
  const value=await page.evaluate(({grader,grade})=>{
   const title=(document.querySelector('h1')?.innerText||document.querySelector('h2')?.innerText||'');
   if(!title.toLowerCase().includes(grader.toLowerCase())||!title.includes(grade))return null;
   // A present, explicitly labeled Card Ladder value only. Don't treat last sale as a value.
   for(const n of document.querySelectorAll('label,dt,h2,h3,h4,span,div,p')){
    if(!/^(?:Card Ladder Value|CL Value)$/i.test((n.innerText||'').trim()))continue;
    const t=n.parentElement?.innerText||'';
    const matches=t.match(/\$\s*[\d,]+(?:\.\d{1,2})?/g)||[];
    if(matches.length===1)return matches[0];
   }
   return null;
  },{grader,grade});return value;
 }catch{return null}
}
async function perform({cert,grader}){
 if(!configured())throw failure('cardladder_not_configured','Card Ladder Pro credentials are not configured.');
 let browser,ctx,page;
 try{
  const {default:chromium}=await import('@sparticuz/chromium');
  const {chromium:pw}=await import('playwright-core');
  browser=await pw.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,timeout:20000});
  const state=Date.now()-sessionAt<15*60*1000?sessionState:null;
  ctx=await browser.newContext({viewport:{width:1366,height:900},...(state?{storageState:state}:{})});
  page=await ctx.newPage();page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(18000);
  await login(page,ctx,!!state);
  await searchCert(page,cert,grader);
  const rows=await captureSales(page,grader);
  const verified=parseRows(rows,grader);
  const value=await captureValue(page,verified[0].url,grader,verified[0].grade);
  return summarize({cert,grader,rows,value,profile:verified[0].url});
 }catch(e){
  if(e?.code&&String(e.code).startsWith('cardladder_')){
   console.warn('[Card Ladder direct] lookup stopped:',e.code);
   if(e.code==='cardladder_login_required'||e.code==='cardladder_pro_required'){sessionState=null;sessionAt=0}
   throw e;
  }
  console.warn('[Card Ladder direct] browser step failed:',e?.name||'Error');
  throw failure('cardladder_browser_unavailable','The direct Card Ladder browser connection could not complete this lookup.');
 }finally{if(ctx)await ctx.close().catch(()=>{});if(browser)await browser.close().catch(()=>{})}
}
async function lookup(cert,grader,{refresh=false}={}){
 const input=validate(cert,grader),key=input.grader+':'+input.cert.toUpperCase(),stored=cache.get(key);
 if(!refresh&&stored&&Date.now()-stored.at<5*60*1000)return {...stored.data,dataStatus:'cached',cache:{stale:false,savedAt:new Date(stored.at).toISOString()}};
 if(pending.has(key))return pending.get(key);
 // Avoid hammering the provider with simultaneous logins within this process.
 if(pending.size)throw failure('cardladder_busy','Another Card Ladder lookup is running. Retry in a moment.',429);
 const work=perform(input).then(data=>{cache.set(key,{at:Date.now(),data});if(cache.size>100)cache.delete(cache.keys().next().value);return data}).finally(()=>pending.delete(key));
 pending.set(key,work);return work;
}
module.exports={lookup,configured,validate,parseRows,summarize,loginControls};
