'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validate,parseRows,summarize}=require('../lib/cardladder-direct.cjs');
const S=require('../lib/scan-security.cjs');
const row=(price,date,id,grade='10')=>({label:'Example trading card PSA '+grade,price,date,url:'https://app.cardladder.com/sales-history/'+id});
test('cert validation preserves leading zeros and supports each grader',()=>{
 assert.deepEqual(validate('00123456','PSA'),{cert:'00123456',grader:'psa'});
 assert.throws(()=>validate('12','psa'),{code:'invalid_cert'});
 assert.throws(()=>validate('00123456','fake'),{code:'invalid_grader'});
});
test('three most recent verified sales average, date ordering, and deduplication',()=>{
 const d=summarize({cert:'00123456',grader:'psa',rows:[row('$40','2026-01-01','1'),row('$100','2026-02-01','2'),row('$80','2026-04-01','3'),row('$90','2026-03-01','4'),row('$90','2026-03-01','4')],value:'$95.00'});
 assert.deepEqual(d.comps.map(c=>c.price),[80,90,100]);assert.equal(d.averageComp,90);assert.equal(d.averageCount,3);assert.equal(d.cardLadderValue,95);assert.equal(d.completeness,'complete');assert.equal(d.source,'Card Ladder Pro (direct)');
});
test('reject unrelated or ambiguous grades, invalid prices, and non-Card Ladder links',()=>{
 assert.throws(()=>parseRows([row('$100','2026-01-01','1'),row('$100','2026-02-01','2','9')],'psa'),{code:'cardladder_grade_ambiguous'});
 assert.throws(()=>parseRows([{...row('$100','2026-01-01','1'),url:'https://www.ebay.com/itm/123'}],'psa'),{code:'cardladder_no_verified_sales'});
 assert.throws(()=>parseRows([row('$100 or $200','2026-01-01','1')],'psa'),{code:'cardladder_no_verified_sales'});
});
test('partial data does not invent estimates or missing comps',()=>{
 const d=summarize({cert:'00123456',grader:'psa',rows:[row('$50','2026-01-01','1')]});
 assert.equal(d.cardLadderValue,null);assert.equal(d.averageComp,50);assert.equal(d.averageCount,1);assert.equal(d.completeness,'partial');
});
function res(){return{statusCode:0,body:null,setHeader(){},status(n){this.statusCode=n;return this},json(b){this.body=b;return this}}}
test('private sheet endpoint refuses anonymous pricing and pairing',async()=>{
 const h=require('../api/sheet-lookup');const a=res();await h({method:'POST',headers:{},body:{cert:'00123456'}},a);assert.equal(a.statusCode,401);
 const b=res();await h({method:'POST',headers:{},body:{action:'pair'}},b);assert.equal(b.statusCode,401);
});
test('staff-only pairing generates a scoped key; bad cert is refused before provider',async()=>{
 process.env.WFCS_SCAN_PASSWORD='fixture-only';process.env.WFCS_SCAN_SESSION_SECRET='test-fixture-no-real-secret-0123456789';
 const h=require('../api/sheet-lookup');const a=res();
 await h({method:'POST',headers:{cookie:'wfcs_scan_session='+S.mint()},body:{action:'pair'}},a);
 assert.equal(a.statusCode,200);assert.match(a.body.token,/^[a-f0-9]{64}$/);
 const b=res();await h({method:'POST',headers:{authorization:'Bearer '+a.body.token},body:{cert:'1',grader:'psa'}},b);assert.equal(b.statusCode,400);assert.equal(b.body.code,'invalid_cert');
 delete process.env.WFCS_SCAN_PASSWORD;delete process.env.WFCS_SCAN_SESSION_SECRET;
});
