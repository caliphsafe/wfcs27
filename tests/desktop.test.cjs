'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
test('desktop workspace supports staff session, certificate lookup, partial/error states, and sheet controls without scanner dependencies',async()=>{
 const {chromium:pw}=await import('playwright-core');
 const {default:chromium}=await import('@sparticuz/chromium');
 const browser=await pw.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],requests=[],lookups=[];
  page.on('pageerror',e=>errors.push(e.message));
  let authenticated=false,partial=false,failSave=false,saved=0;
  const source='Card Ladder Pro (browser companion)';
  const result={ok:true,cert:'00123456',grader:'PSA',sameGrade:true,card:{label:'2022 Pokémon Sword & Shield Lost Origin 186 Full Art Giratina V',grade:'PSA 10'},profileUrl:'https://app.cardladder.com/sales-history',cardLadderValue:917390,comps:[{price:920000,date:'2026-11-03',grade:'PSA 10',url:'https://app.cardladder.com/sales/one'},{price:910000,date:'2026-11-02',grade:'PSA 10'},{price:900000,date:'2026-11-01',grade:'PSA 10'}]};
  await page.addInitScript(r=>{
   let enabled=true;
   window.__requests=[];
   window.addEventListener('message',e=>{
    const m=e.data;if(m?.channel!=='WFCS_COMPANION_REQUEST')return;
    window.__requests.push({action:m.action,cert:m.cert,grader:m.grader});
    let response;
    if(m.action==='ping')response={ok:true,version:'1.1.2',queueEnabled:enabled};
    else if(m.action==='lookup')response=window.__lookupFailure?{ok:false,code:'cert_match',message:'Certificate could not be verified.'}:{...r,cert:m.cert,grader:m.grader,card:{...r.card,grade:m.grader+' 10'},comps:r.comps.map(x=>({...x,grade:m.grader+' 10'}))};
    else if(m.action==='queue-enable'||m.action==='queue-disable'){enabled=m.action==='queue-enable';response={ok:true,queueEnabled:enabled}}
    else if(m.action==='connect')response={ok:true};
    window.postMessage({channel:'WFCS_COMPANION_RESPONSE',id:m.id,result:response},location.origin);
   });
  },result);
  const files={'/scan':'index.html','/scan/desktop.css':'desktop.css','/scan/desktop.js':'desktop.js','/scan/scan-companion.js':'scan-companion.js','/scan/scan-sheet.js':'scan-sheet.js','/scan/inventory.js':'inventory.js'};
  const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript'};
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());requests.push(u.pathname);
   if(u.origin!=='https://wfcs27.vercel.app')return route.abort();
   if(files[u.pathname]){const f=files[u.pathname];return route.fulfill({contentType:mime[path.extname(f)],body:await fs.readFile(path.join(__dirname,'../scan',f))});}
   if(u.pathname==='/assets/logo-420.webp'&&process.env.WFCS_DESKTOP_LOGO)return route.fulfill({contentType:'image/webp',body:await fs.readFile(process.env.WFCS_DESKTOP_LOGO)});
   if(u.pathname==='/api/scan-auth'){
    if(req.method()==='POST'){assert.equal(req.postDataJSON().password,'test-password');authenticated=true;}
    if(req.method()==='DELETE')authenticated=false;
    return route.fulfill({json:{authenticated,configured:true}});
   }
   if(u.pathname==='/api/scan-import'){
    if(!authenticated)return route.fulfill({status:401,json:{error:'Staff sign-in required.'}});
    if(req.method()==='GET'){
     if(u.searchParams.get('inventory')==='1'){
      const cells=['00001234','PSA','Complete','Existing inventory card','PSA 10','$105.00','$120.00','2026-11-03','$100.00','2026-11-02','$80.00','2026-11-01','$100.00','3',source,'2026-12-22','https://app.cardladder.com/sales-history',''];
      return route.fulfill({json:{rows:[{row:2,cells}],nextBefore:null}});
     }
     return route.fulfill({json:{configured:true}});
    }
    const b=req.postDataJSON();lookups.push(b);
    const sheet={ok:!failSave,message:failSave?'Sheet connection temporarily unavailable.':'Saved to Google Sheet.'};
    if(b.action==='failure')return route.fulfill({json:{sheet}});
    const r=b.result;assert.equal(r.cert,b.cert);assert.equal(r.grader,b.grader);
    const comps=partial?r.comps.slice(0,2):r.comps;
    if(!failSave)saved++;
    return route.fulfill({json:{result:{...r,comps,cardLadderValue:partial?null:r.cardLadderValue,averageComp:comps.reduce((a,b)=>a+b.price,0)/comps.length,averageCount:comps.length,source,valueSource:'cardladder',isFallback:false,dataStatus:'live',completeness:partial?'partial':'complete',retrievedAt:'2026-12-22T18:00:00Z'},sheet}});
   }
   if(u.pathname==='/api/sheet-lookup')return route.fulfill({json:{token:'a'.repeat(64)}});
   return route.fulfill({status:204,body:''});
  });
  await page.goto('https://wfcs27.vercel.app/scan');
  await page.getByText('Enter the staff password to continue.').waitFor();
  assert.equal(await page.locator('#workspace').isVisible(),false);
  await page.locator('#password').fill('test-password');
  await page.getByRole('button',{name:'Sign in'}).click();
  await page.locator('#workspace').waitFor({state:'visible'});
  await page.getByText('Version 1.1.2. Uses your signed-in Card Ladder session.').waitFor();
  await page.getByText('New results are sent to the private sheet.').waitFor();
  await page.getByText('Existing inventory card',{exact:true}).waitFor();
  assert.equal(await page.locator('#inventory-rows tr').count(),1);
  assert.equal(await page.locator('#inventory-rows tr td:first-child').textContent(),'00001234');
  assert.equal(await page.locator('#companion-install').isVisible(),false);
  assert.equal(await page.locator('#sheet-settings').evaluate(e=>e.open),false);
  assert.equal(await page.locator('video,input[type=file],#scan-btn,#sample,#csv,#copy').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#cert').fill('00123456');
  await page.getByRole('button',{name:'Get card comps'}).click();
  await page.getByText('Saved to Google Sheet.').waitFor();
  assert.equal(await page.locator('#cl-value').textContent(),'$917,390.00');
  assert.equal(await page.locator('#avg-value').textContent(),'$910,000.00');
  assert.equal(await page.locator('#match-state').textContent(),'Complete');
  assert.equal(await page.locator('#comps tr').count(),3);
  assert.equal(await page.locator('#comps tr:first-child td:nth-child(2)').textContent(),'Nov 3, 2026');
  assert.equal(lookups[0].cert,'00123456');assert.equal(saved,1);
  if(process.env.WFCS_DESKTOP_SCREENSHOT){await page.screenshot({path:process.env.WFCS_DESKTOP_SCREENSHOT,fullPage:true});await page.setViewportSize({width:1024,height:768});await page.screenshot({path:process.env.WFCS_DESKTOP_SCREENSHOT.replace(/\.png$/,'-1024.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.setViewportSize({width:1440,height:900});}
  await page.getByRole('button',{name:'Pause spreadsheet lookups'}).click();
  await page.getByRole('button',{name:'Enable spreadsheet lookups'}).waitFor();
  await page.getByRole('button',{name:'Enable spreadsheet lookups'}).click();
  await page.getByRole('button',{name:'Pause spreadsheet lookups'}).waitFor();
  await page.locator('#sheet-settings summary').click();
  await page.getByRole('button',{name:'Get private sheet key'}).click();
  await page.locator('#sheet-pairing').waitFor({state:'visible'});
  assert.equal(await page.locator('#sheet-key').inputValue(),'a'.repeat(64));
  await page.locator('#sheet-settings summary').click();
  partial=true;failSave=true;
  await page.locator('#cert').fill('50120100');
  await page.getByRole('button',{name:'Get card comps'}).click();
  await page.getByText('Partial data',{exact:true}).waitFor();
  assert.equal(await page.locator('#cl-value').textContent(),'—');
  assert.equal(await page.locator('#result-note').textContent(),'Card Ladder Value was not returned. Only 2 same-grade sales were returned.');
  await page.getByRole('button',{name:'Retry save'}).waitFor();
  failSave=false;await page.getByRole('button',{name:'Retry save'}).click();await page.getByText('Saved to Google Sheet.').waitFor();
  assert.equal(saved,2);
  await page.evaluate(()=>window.__lookupFailure=true);
  await page.locator('#cert').fill('12345678');
  await page.getByRole('button',{name:'Get card comps'}).click();
  await page.getByText('Certificate could not be verified.').waitFor();
  assert.equal(await page.locator('#match-state').textContent(),'Lookup unavailable');
  assert.equal(await page.locator('#avg-value').textContent(),'—');
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.locator('#gate').waitFor({state:'visible'});
  assert.equal(await page.locator('#workspace').isVisible(),false);
  assert.equal(await page.locator('#sheet-key').inputValue(),'');
  assert.equal(await page.locator('#inventory-rows tr').count(),0);
  assert.equal(requests.some(p=>/scan-v12|zxing|tesseract|scan-worksheet/.test(p)),false);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
