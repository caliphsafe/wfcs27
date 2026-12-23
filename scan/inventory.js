'use strict';
(()=>{
 const $=id=>document.getElementById(id),workspace=$('workspace');
 let before=null,next=null,history=[],generation=0,loading=false,refreshPending=false;
 const status=$('inventory-status'),table=$('inventory-table'),body=$('inventory-rows');
 const controls=()=>{$('inventory-refresh').disabled=loading;$('inventory-prev').disabled=loading||!history.length;$('inventory-next').disabled=loading||!next};
 const text=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value||'—';if(cls)el.className=cls;return el};
 function td(row,value,cls,detail){const cell=text('td',value,cls);if(detail)cell.append(text('small',detail));row.append(cell);return cell}
 function render(rows){
  body.replaceChildren();
  for(const {cells:c} of rows){
   const row=document.createElement('tr');td(row,c[0]);td(row,c[1],null,c[4]);td(row,c[3]);td(row,c[2]);
   td(row,c[5],'amount');td(row,c[6],'amount',c[7]);td(row,c[8],'amount',c[9]);td(row,c[10],'amount',c[11]);td(row,c[12],'amount',c[13]?c[13]+' sales':null);
   const checked=td(row,c[15],null,c[14]);
   try{const url=new URL(c[16]);if(url.origin==='https://app.cardladder.com'&&!url.username&&!url.password){const a=text('a','Card Ladder');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';checked.append(a)}}catch{}
   td(row,c[17]);body.append(row);
  }
  table.hidden=!rows.length;
 }
 async function load(){
  if(workspace.hidden)return;
  if(loading){refreshPending=true;return}
  loading=true;controls();const id=++generation;status.dataset.state='neutral';status.textContent='Loading inventory…';
  try{
   const params=new URLSearchParams({inventory:'1'});if(before!==null)params.set('before',String(before));
   const res=await fetch('/api/scan-import?'+params,{credentials:'same-origin',cache:'no-store'});
   const data=await res.json();
   if(id!==generation||workspace.hidden)return;
   if(!res.ok||!Array.isArray(data.rows))throw Error(data.error||'Unable to load inventory.');
   next=data.nextBefore;render(data.rows);
   status.textContent=data.rows.length?data.rows.length+' records on this page · newest sheet rows first':'No records on this page.';
   $('inventory-pagination').hidden=!history.length&&!next;
   $('inventory-page').textContent='Page '+(history.length+1);
  }catch(e){
   if(id!==generation||workspace.hidden)return;
   status.textContent=e.message||'Inventory unavailable. Refresh to retry.';status.dataset.state='error';
   table.hidden=true;body.replaceChildren();next=null;
   $('inventory-pagination').hidden=!history.length;
  }finally{
   if(id===generation){loading=false;controls();if(refreshPending){refreshPending=false;void load()}}
  }
 }
 function reset(){
  generation++;before=null;next=null;history=[];loading=false;refreshPending=false;body.replaceChildren();table.hidden=true;$('inventory-pagination').hidden=true;status.textContent='Loading spreadsheet…';controls();
 }
 $('inventory-refresh').addEventListener('click',()=>{before=null;history=[];void load()});
 $('inventory-next').addEventListener('click',()=>{if(loading||!next)return;history.push(before);before=next;void load()});
 $('inventory-prev').addEventListener('click',()=>{if(loading||!history.length)return;before=history.pop();void load()});
 document.addEventListener('wfcs:inventory-changed',()=>{if(!workspace.hidden)void load()});
 new MutationObserver(()=>{if(workspace.hidden)reset();else{reset();void load()}}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
 if(!workspace.hidden)void load();
})();
