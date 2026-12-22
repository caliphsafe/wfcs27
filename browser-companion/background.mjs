import { readCardLadder } from './cardladder-page.mjs';
const scannerOrigins=new Set(['https://wfcs27.vercel.app','https://waterfrontcard.com','https://www.waterfrontcard.com']);
const official='https://app.cardladder.com/sales-history';
let busy=false;
const fail=(code,message)=>({ok:false,code,message});
function allowed(sender){
 try{const u=new URL(sender.url);return sender.frameId===0&&scannerOrigins.has(u.origin)&&/^\/scan\/?$/.test(u.pathname)&&Number.isInteger(sender.tab?.id)}catch{return false}
}
async function cardTab(interactive=false){
 const {cardTabId}=await chrome.storage.session.get('cardTabId');
 let tab;
 if(Number.isInteger(cardTabId))try{tab=await chrome.tabs.get(cardTabId)}catch{}
 if(!tab||!/^https:\/\/(app\.|www\.)?cardladder\.com\//.test(tab.url||'')){
  tab=await chrome.tabs.create({url:official,active:interactive});
  await chrome.storage.session.set({cardTabId:tab.id});
 }else{
  tab=await chrome.tabs.update(tab.id,{url:official,...(interactive?{active:true}:{})});
 }
 return tab.id;
}
async function focus(tabId){try{const t=await chrome.tabs.get(tabId);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(tabId,{active:true})}catch{}}
async function loaded(id){
 for(let i=0;i<100;i++){const t=await chrome.tabs.get(id);if(t.status==='complete')return t;await new Promise(r=>setTimeout(r,250))}
 throw Error('Card Ladder did not finish opening.');
}
async function handle(m,sender){
 if(m.action==='ping')return {ok:true,version:chrome.runtime.getManifest().version};
 if(busy)return fail('busy','A Card Ladder lookup is already running.');
 if(m.action==='lookup'&&(!/^[a-z0-9-]{5,24}$/i.test(m.cert||'')||!['PSA','CGC','BGS','SGC'].includes(m.grader)))return fail('invalid','Invalid certification number or grader.');
 busy=true;
 try{
  const interactive=m.action==='connect';
  const id=await cardTab(interactive);
  if(interactive){await focus(id);return {ok:true,message:'Sign in on the official Card Ladder tab, then return to the scanner.'}}
  const tab=await loaded(id);
  if(!String(tab.url).startsWith('https://app.cardladder.com/')){
   await focus(id);return fail('login_required','Sign in on the official Card Ladder tab, then return to the scanner and retry.');
  }
  const [response]=await chrome.scripting.executeScript({target:{tabId:id},func:readCardLadder,args:[{cert:m.cert,grader:m.grader}]});
  const result=response?.result||fail('no_response','Card Ladder page did not return a result.');
  if(['login_required','verification_required'].includes(result.code))await focus(id);
  return result;
 }catch{return fail('browser_error','Card Ladder could not complete the browser lookup. Make sure its tab is open and retry.')}
 finally{busy=false}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!allowed(sender)||!['ping','connect','lookup'].includes(m?.action))return;
 handle(m,sender).then(reply,()=>reply(fail('browser_error','The browser companion encountered an issue.')));return true;
});
