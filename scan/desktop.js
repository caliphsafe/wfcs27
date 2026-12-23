'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const gate=$('gate'),workspace=$('workspace'),cert=$('cert'),grader=$('grader');
 let latest=null,busy=false,session=0;
 const money=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
 // YYYY-MM-DD values are sale dates, not instants; avoid a timezone shift.
 const date=s=>s&&!Number.isNaN(Date.parse(s))?new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'—';
 const message=(node,value,state='neutral')=>{node.textContent=value;node.dataset.state=state};
 const match=(value,state='neutral')=>message($('match-state'),value,state);
 const verified=d=>d&&d.valueSource==='cardladder'&&d.isFallback===false&&d.source==='Card Ladder Pro (browser companion)'&&Array.isArray(d.comps);
 const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
 function sourceLink(s){
  try{const u=new URL(s);return u.origin==='https://app.cardladder.com'&&!u.username&&!u.password?u.href:null}catch{return null}
 }
 function sales(list=[]){
  const tbody=$('comps');tbody.replaceChildren();
  for(let i=0;i<3;i++){
   const s=list[i],row=document.createElement('tr');
   row.append(node('td','Comp '+(i+1)),node('td',date(s?.date)),node('td',money(s?.price),'amount'));
   const source=node('td',s?'Card Ladder':'—','sale-source'),url=sourceLink(s?.url);
   if(url){const a=node('a','View sale');a.href=url;a.target='_blank';a.rel='noopener noreferrer';source.replaceChildren(a);}
   row.append(source);tbody.append(row);
  }
  $('sale-count').textContent=list.length?list.length+' of 3 verified sales':'Same grade';
 }
 function clearResult(state='neutral'){
  latest=null;match(state==='working'?'Looking up…':'Awaiting lookup',state);
  $('card-title').textContent=state==='working'?'Finding your card…':'No card selected';
  $('card-detail').textContent=state==='working'?grader.value.toUpperCase()+' · Cert #'+cert.value.trim():'Look up a certification number to view its card details.';
  $('cl-value').textContent='—';$('cl-note').textContent='Not yet retrieved';
  $('avg-value').textContent='—';$('avg-note').textContent='Up to 3 completed sales';
  $('result-note').hidden=true;sales();
 }
 function render(data){
  latest=data;
  const count=data.comps.length,complete=data.completeness==='complete'&&data.cardLadderValue!==null&&count===3;
  match(complete?'Complete':'Partial data',complete?'ok':'warning');
  $('card-title').textContent=data.card?.label||'Card title unavailable';
  $('card-detail').textContent=(data.card?.grade||data.grader)+' · Cert #'+data.cert+' · Retrieved '+date(data.retrievedAt);
  $('cl-value').textContent=money(data.cardLadderValue);
  $('cl-note').textContent=data.cardLadderValue!==null?'Card Ladder Pro valuation':'CL Value not returned';
  $('avg-value').textContent=money(data.averageComp);
  $('avg-note').textContent=count?'Average of '+count+' completed sale'+(count===1?'':'s'):'No completed sales returned';
  sales(data.comps);
  const missing=[];
  if(data.cardLadderValue===null)missing.push('Card Ladder Value was not returned.');
  if(count<3)missing.push('Only '+count+' same-grade sale'+(count===1?' was':'s were')+' returned.');
  $('result-note').hidden=complete;
  if(!complete)message($('result-note'),missing.join(' ')||'Not all requested values were returned.','warning');
 }
 function setBusy(value){
  busy=value;$('lookup-button').disabled=value;cert.disabled=value;grader.disabled=value;
  $('logout').disabled=value;$('lookup-spinner').hidden=!value;$('lookup-icon').hidden=value;
  $('lookup-label').textContent=value?'Looking up…':'Get card comps';
  $('scan-results').setAttribute('aria-busy',String(value));
  window.WFCSCompanion?.setLookupBusy(value);
 }
 function signedIn(ok){
  session++;
  gate.hidden=ok;workspace.hidden=!ok;$('logout').hidden=!ok;
  if(ok){clearResult();message($('status'),'Enter a certificate number to begin.');cert.focus()}
  else{clearResult();cert.value='';grader.value='psa';window.WFCSCompanion?.reset();setBusy(false);}
 }
 async function authCheck(){
  try{const r=await fetch('/api/scan-auth',{cache:'no-store',credentials:'same-origin'});const d=await r.json();signedIn(r.ok&&!!d.authenticated);if(!d.authenticated)message($('login-status'),d.configured?'Enter the staff password to continue.':'Staff login is not configured.','neutral')}
  catch{signedIn(false);message($('login-status'),'Unable to reach the staff login service.','error')}
 }
 $('login-form').addEventListener('submit',async e=>{
  e.preventDefault();const btn=e.currentTarget.querySelector('button');btn.disabled=true;message($('login-status'),'Checking staff credentials…');
  try{const r=await fetch('/api/scan-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value}),credentials:'same-origin',cache:'no-store'});const d=await r.json();if(!r.ok||!d.authenticated)throw Error(d.error||'Access denied.');$('password').value='';signedIn(true)}
  catch(err){message($('login-status'),err.message,'error')}
  finally{btn.disabled=false}
 });
 $('logout').addEventListener('click',async()=>{
  $('logout').disabled=true;
  try{const r=await fetch('/api/scan-auth',{method:'DELETE',credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Sign out failed.');signedIn(false);message($('login-status'),'Signed out. Enter the staff password to continue.')}
  catch{message($('status'),'Could not sign out. Please try again.','error')}
  finally{$('logout').disabled=false}
 });
 async function lookup(){
  if(busy)return;
  const c=cert.value.trim(),g=grader.value,started=session;
  if(!/^[a-z0-9-]{5,24}$/i.test(c)){message($('status'),'Enter a valid 5–24 character certification number.','error');cert.focus();return}
  cert.value=c;window.WFCSCompanion.reset();
  clearResult('working');setBusy(true);
  message($('status'),'Searching Card Ladder for '+g.toUpperCase()+' #'+c+'. Keep Chrome open.','working');
  try{
   const d=await window.WFCSCompanion.lookup(c,g);
   if(started!==session)return;
   if(!verified(d)||d.cert!==c||d.grader!==g.toUpperCase())throw Error('The certificate or source could not be verified. No unverified result was displayed.');
   render(d);message($('status'),'Card found. '+d.comps.length+' same-grade sale'+(d.comps.length===1?'':'s')+' returned.','success');
  }catch(e){
   if(started!==session)return;
   if(e.auth||e.code==='staff_required'){signedIn(false);message($('login-status'),'Your staff session expired. Sign in again.','error');return}
   clearResult();match('Lookup unavailable','error');$('card-title').textContent='No verified result';
   $('card-detail').textContent=g.toUpperCase()+' · Cert #'+c;
   message($('status'),e.message||'Card Ladder lookup could not complete. Please retry.','error');
  }finally{
   if(started===session){setBusy(false);cert.focus();if(latest)cert.select()}
  }
 }
 $('lookup-form').addEventListener('submit',e=>{e.preventDefault();void lookup()});
 clearResult();
 void authCheck();
})();
