'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const connect=$('sheet-connect'),panel=$('sheet-pairing'),input=$('sheet-key'),status=$('sheet-status');
 if(!connect||!panel||!input||!status)return;
 const clear=()=>{input.value='';panel.hidden=true;status.textContent=''};
 connect.addEventListener('click',async()=>{
  clear();connect.disabled=true;
  try{
   const r=await fetch('/api/sheet-lookup',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'pair'})});
   const d=await r.json();
   if(!r.ok||!/^[a-f0-9]{64}$/.test(d.token||''))throw Error(d.error||'Unable to create the private sheet key.');
   input.value=d.token;panel.hidden=false;status.textContent='Private key ready. Copy it into the Google Sheet setup prompt.';
  }catch(e){status.textContent=e.message||'Private sheet pairing failed.'}
  finally{connect.disabled=false}
 });
 $('sheet-copy')?.addEventListener('click',async()=>{
  if(!input.value)return;
  try{await navigator.clipboard.writeText(input.value);status.textContent='Private key copied.'}
  catch{input.type='text';input.select();status.textContent='Copy the selected key. Keep it private.'}
 });
 $('logout')?.addEventListener('click',clear);
 const gate=$('gate');if(gate)new MutationObserver(()=>{if(!gate.hidden)clear()}).observe(gate,{attributes:true,attributeFilter:['hidden']});
})();
