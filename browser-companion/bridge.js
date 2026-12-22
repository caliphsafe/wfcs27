(() => {
 if (!/^\/scan\/?$/.test(location.pathname)) return;
 const respond=(m,result)=>window.postMessage({channel:'WFCS_COMPANION_RESPONSE',id:m.id,result},location.origin);
 window.addEventListener('message', async e => {
  const m=e.data;
  if(e.source!==window||e.origin!==location.origin||m?.channel!=='WFCS_COMPANION_REQUEST'||typeof m.id!=='string'||m.id.length>100||!['ping','connect','lookup','queue-enable','queue-disable'].includes(m.action))return;
  try{
   if(m.action!=='ping'){
    const session=await fetch('/api/scan-import',{credentials:'same-origin',cache:'no-store'});
    if(!session.ok)return respond(m,{ok:false,code:'staff_required',message:'Sign in to the staff scanner first.'});
   }
   if(m.action==='queue-enable'){
    // Pair through the same-origin staff-authenticated API. The token
    // remains inside the extension, never in a page message or Sheet.
    const r=await fetch('/api/sheet-worker',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'pair',workerId:crypto.randomUUID()})});
    const d=await r.json();
    if(!r.ok||!d.ok)return respond(m,{ok:false,message:d.error||'Spreadsheet worker pairing failed.'});
    const paired=await chrome.runtime.sendMessage({action:'queue-enable',workerId:d.workerId,token:d.token});
    return respond(m,{ok:!!paired?.ok,queueEnabled:!!paired?.queueEnabled,message:paired?.message||'Spreadsheet pairing did not complete.'});
   }
   respond(m,await chrome.runtime.sendMessage({action:m.action,cert:m.cert,grader:m.grader}));
  }catch{respond(m,{ok:false,code:'companion_disconnected',message:'Reload the scanner after installing or updating its Chrome companion.'})}
 });
})();
