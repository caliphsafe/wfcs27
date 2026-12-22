'use strict';
const SOURCE='Card Ladder Pro (browser companion)';
const identity=b=>{
 const cert=String(b?.cert||'').trim(),grader=String(b?.grader||'').toUpperCase();
 if(!/^[a-z0-9-]{5,24}$/i.test(cert)||!['PSA','CGC','BGS','SGC'].includes(grader))throw Error('Invalid certificate or grading company.');
 return {cert,grader};
};
function official(value){try{const u=new URL(value);return u.origin==='https://app.cardladder.com'&&!u.username&&!u.password?u.origin+u.pathname:null}catch{return null}}
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<1e9;
function normalize(b){
 const {cert,grader}=identity(b);
 const r=b.result;
 if(r?.ok!==true||r.sameGrade!==true||r.cert!==cert||r.grader!==grader||!official(r.profileUrl)||typeof r.card?.label!=='string'||!r.card.label.trim()||r.card.label.length>220||!new RegExp('^'+grader+' (?:10|[1-9](?:\\.5)?)$').test(r.card.grade||''))throw Error('Card Ladder match could not be verified.');
 if(!Array.isArray(r.comps)||r.comps.length<1||r.comps.length>3)throw Error('No verified sale records.');
 const comps=r.comps.map(c=>{
  if(!positive(c.price)||typeof c.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!Number.isFinite(Date.parse(c.date))||new Date(c.date).toISOString().slice(0,10)!==c.date||Date.parse(c.date)>Date.now()+86400000||c.grade!==r.card.grade)throw Error('Unverified sale record.');
  return {price:c.price,date:c.date,platform:'Recorded sale',url:official(c.url),saleType:'completed'};
 });
 if(comps.some((c,i)=>i>0&&c.date>comps[i-1].date))throw Error('Sales not in newest-first order.');
 const value=positive(r.cardLadderValue)?r.cardLadderValue:null;
 return {cert,grader,card:{label:r.card.label.trim(),grade:r.card.grade},cardLadderValue:value,cardLadderValueUpdatedAt:null,lastSaleEstimate:comps[0].price,comps,averageComp:Math.round(comps.reduce((a,c)=>a+c.price,0)/comps.length*100)/100,averageCount:comps.length,source:SOURCE,valueSource:'cardladder',isFallback:false,dataStatus:'live',completeness:comps.length===3&&value!==null?'complete':'partial',retrievedAt:new Date().toISOString(),profileUrl:official(r.profileUrl)};
}
module.exports={SOURCE,identity,normalize,official};
