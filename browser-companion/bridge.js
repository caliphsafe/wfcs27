(() => {
  if (!/^\/scan\/?$/.test(location.pathname)) return;
  window.addEventListener('message', async e => {
    const m=e.data;
    if(e.source!==window||e.origin!==location.origin||m?.channel!=='WFCS_COMPANION_REQUEST'||typeof m.id!=='string'||m.id.length>100||!['ping','connect','lookup'].includes(m.action))return;
    let result;
    try{if(m.action!=='ping'){const session=await fetch('/api/scan-import',{credentials:'same-origin',cache:'no-store'});if(!session.ok){window.postMessage({channel:'WFCS_COMPANION_RESPONSE',id:m.id,result:{ok:false,code:'staff_required',message:'Sign in to the staff scanner first.'}},location.origin);return}}result=await chrome.runtime.sendMessage({action:m.action,cert:m.cert,grader:m.grader});}
    catch{result={ok:false,code:'companion_disconnected',message:'Reload the scanner after installing or updating its Chrome companion.'};}
    window.postMessage({channel:'WFCS_COMPANION_RESPONSE',id:m.id,result},location.origin);
  });
})();
