/** Private Waterfront Card Ladder receiver and user-entered certificate queue. */
const WFCS_TAB='Card Ladder';
const WFCS_HEADERS=['Certification number','Grader','Status','Card','Grade','Card Ladder value','Comp 1','Comp 1 date','Comp 2','Comp 2 date','Comp 3','Comp 3 date','Average comp','Comp count','Source','Checked at (UTC)','Card Ladder link','Details'];
const WFCS_QUEUE_HEADERS=['WFCS Queue ID','WFCS Ready At','WFCS Claim ID','WFCS Lease Until'];
const WFCS_QUEUE_COL=19;
const WFCS_SOURCE='Card Ladder Pro (browser companion)';
const WFCS_GRADERS=['PSA','CGC','BGS','SGC'];
const WFCS_LEASE_MS=5*60*1000;
function onOpen(){
 SpreadsheetApp.getUi().createMenu('Card Ladder').addItem('Connect scanner receiver','setupCompanionReceiver').addItem('Retry selected certificates','retryWaterfrontSelection').addToUi();
}
function setupWaterfront(){setupCompanionReceiver()}
function digestKey(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('')}
function headerOK(s){return s&&s.getRange(1,1,1,WFCS_HEADERS.length).getDisplayValues()[0].join('|')===WFCS_HEADERS.join('|')}
function queueOK(s){return s.getMaxColumns()>=22&&s.getRange(1,WFCS_QUEUE_COL,1,4).getDisplayValues()[0].join('|')===WFCS_QUEUE_HEADERS.join('|')}
function initializeQueue(s){
 if(s.getMaxColumns()<22)s.insertColumnsAfter(s.getMaxColumns(),22-s.getMaxColumns());
 if(!queueOK(s)){
  const existing=s.getRange(1,WFCS_QUEUE_COL,Math.max(1,s.getLastRow()),4).getDisplayValues();
  if(existing.some(r=>r.some(Boolean)))return false;
  s.getRange(1,WFCS_QUEUE_COL,1,4).setValues([WFCS_QUEUE_HEADERS]);
 }
 s.hideColumns(WFCS_QUEUE_COL,4);return true;
}
function setupCompanionReceiver(){
 const ui=SpreadsheetApp.getUi(),ss=SpreadsheetApp.getActive();
 let token=PropertiesService.getUserProperties().getProperty('WFCS_PRIVATE_SHEET_KEY');
 // Existing deployments already hold the key hash. Reuse it without asking
 // the spreadsheet owner to paste the private credential again.
 const props=PropertiesService.getScriptProperties();
 let tokenHash=props.getProperty('WFCS_RECEIVER_KEY_HASH');
 if(!/^[a-f0-9]{64}$/i.test(tokenHash||'')){
  if(!token||!/^[a-f0-9]{64}$/i.test(token)){
   const p=ui.prompt('Connect private scanner','Paste the private Google Sheet key from /scan. Do not enter a Gmail or Card Ladder password.',ui.ButtonSet.OK_CANCEL);
   if(p.getSelectedButton()!==ui.Button.OK)return;
   token=p.getResponseText().trim();
  }
  if(!/^[a-f0-9]{64}$/i.test(token)){ui.alert('Invalid private key.');return}
  tokenHash=digestKey(token);
 }
 let s=ss.getSheetByName(WFCS_TAB)||ss.insertSheet(WFCS_TAB);
 if(s.getLastRow()===0)s.getRange(1,1,1,WFCS_HEADERS.length).setValues([WFCS_HEADERS]).setFontWeight('bold').setBackground('#0C1A2C').setFontColor('#ffffff');
 else if(!headerOK(s)){ui.alert('The Card Ladder tab contains different columns. Rename the tab first; no data was overwritten.');return}
 if(!initializeQueue(s)){ui.alert('Columns S–V already contain other information. Move that information to other columns before enabling spreadsheet lookups. Nothing was overwritten.');return}
 s.setFrozenRows(1);s.setColumnWidth(1,165);s.setColumnWidth(2,80);s.setColumnWidth(3,190);s.setColumnWidth(4,325);s.setColumnWidth(18,350);
 s.getRange(2,1,s.getMaxRows()-1,1).setNumberFormat('@');
 s.getRange(2,2,s.getMaxRows()-1,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(WFCS_GRADERS,true).setAllowInvalid(false).build());
 [6,7,9,11,13].forEach(c=>s.getRange(2,c,s.getMaxRows()-1,1).setNumberFormat('$#,##0.00'));
 props.setProperties({WFCS_SPREADSHEET_ID:ss.getId(),WFCS_RECEIVER_KEY_HASH:tokenHash});
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='waterfrontEdited').forEach(t=>ScriptApp.deleteTrigger(t));
 ss.setActiveSheet(s);ui.alert('Spreadsheet lookups configured. Update the existing web app deployment to a new version, keeping its /exec URL. Enable spreadsheet lookups on the staff scanner once, then enter certificates in column A.');
}
function identity(cert,grader){
 cert=String(cert||'').trim();grader=String(grader||'').trim().toUpperCase()||'PSA';
 return /^[a-z0-9-]{5,24}$/i.test(cert)&&WFCS_GRADERS.includes(grader)?{cert,grader}:null;
}
function queueRows(s,first,last,retry=false){
 if(!headerOK(s)||!queueOK(s))return false;
 if(last-first+1>20){SpreadsheetApp.getActive().toast('Enter or retry at most 20 rows at once.','Card Ladder');return false}
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(5000)){SpreadsheetApp.getActive().toast('Receiver busy. Select the rows and choose Card Ladder > Retry selected certificates.','Card Ladder');return false}
 try{
  for(let row=Math.max(2,first);row<=last;row++){
   const [cert,grader]=s.getRange(row,1,1,2).getDisplayValues()[0],id=identity(cert,grader);
   if(!retry)s.getRange(row,3,1,16).clearContent();
   s.getRange(row,WFCS_QUEUE_COL,1,4).clearContent();
   if(!String(cert).trim()){s.getRange(row,3,1,16).clearContent();continue}
   if(!id){s.getRange(row,3).setValue('Invalid certificate or grader');continue}
   s.getRange(row,1).setNumberFormat('@');
   s.getRange(row,2).setValue(id.grader);
   s.getRange(row,3).setValue('Queued');
   s.getRange(row,18).setValue('Waiting for the connected Chrome companion.');
   s.getRange(row,WFCS_QUEUE_COL,1,4).setValues([[Utilities.getUuid(),Date.now()+10000,'','']]);
  }
  SpreadsheetApp.flush();return true;
 }finally{lock.releaseLock()}
}
function onEdit(e){
 if(!e||!e.range)return;
 const r=e.range,s=r.getSheet();
 if(s.getName()!==WFCS_TAB||r.getColumn()>2||r.getLastRow()<2)return;
 if(!queueRows(s,r.getRow(),r.getLastRow()))SpreadsheetApp.getActive().toast('If the row did not queue, run the new receiver setup or retry the selected row.','Card Ladder');
}
function retryWaterfrontSelection(){
 const r=SpreadsheetApp.getActiveRange();
 if(r&&r.getSheet().getName()===WFCS_TAB&&r.getLastRow()>=2)queueRows(r.getSheet(),r.getRow(),r.getLastRow(),true);
}
function jsonReply(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)}
function safeSheetText(v){const s=String(v==null?'':v).slice(0,350);return /^[=+\-@\t\r]/.test(s)?"'"+s:s}
function amount(v){return typeof v==='number'&&isFinite(v)&&v>0&&v<1e9?v:''}
function tokenMatches(a,b){if(typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
function validResult(d,id){
 return d&&d.cert===id.cert&&d.grader===id.grader&&d.source===WFCS_SOURCE&&d.valueSource==='cardladder'&&d.isFallback===false&&d.card&&typeof d.card.label==='string'&&new RegExp('^'+id.grader+' (?:10|[1-9](?:\\.5)?)$').test(d.card.grade)&&Array.isArray(d.comps)&&d.comps.length>=1&&d.comps.length<=3&&!d.comps.some(c=>!amount(c.price)||!/^\d{4}-\d{2}-\d{2}$/.test(c.date));
}
function saveResult(s,row,d){
 const c=d.comps,avg=Math.round(c.reduce((a,x)=>a+x.price,0)/c.length*100)/100;
 const data=[d.completeness==='complete'?'Complete':'Partial Card Ladder data',safeSheetText(d.card.label),safeSheetText(d.card.grade),amount(d.cardLadderValue),amount(c[0]?.price),safeSheetText(c[0]?.date),amount(c[1]?.price),safeSheetText(c[1]?.date),amount(c[2]?.price),safeSheetText(c[2]?.date),avg,c.length,WFCS_SOURCE,new Date().toISOString(),safeSheetText(/^https:\/\/app\.cardladder\.com\//.test(d.profileUrl||'')?d.profileUrl:''),''];
 s.getRange(row,3,1,data.length).setValues([data]);
 [6,7,9,11,13].forEach(col=>s.getRange(row,col).setNumberFormat('$#,##0.00'));
 if(queueOK(s))s.getRange(row,WFCS_QUEUE_COL,1,4).clearContent();
}
function uuid(v){return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}
function claimJob(s){
 const count=s.getLastRow()-1;
 if(count<1)return {ok:true,job:null};
 const q=s.getRange(2,WFCS_QUEUE_COL,count,4).getValues(),inputs=s.getRange(2,1,count,2).getDisplayValues(),now=Date.now();
 for(let i=0;i<q.length;i++){
  const [jobId,ready,oldClaim,lease]=q[i];
  if(!uuid(jobId)||!Number(ready)||Number(ready)>now||(oldClaim&&Number(lease)>now))continue;
  const row=i+2,id=identity(inputs[i][0],inputs[i][1]);
  if(!id){s.getRange(row,WFCS_QUEUE_COL,1,4).clearContent();continue}
  // A claim is exclusive until the lease expires. The random claim ID
  // prevents an old worker from overwriting results after a retry/edit.
  const claimId=Utilities.getUuid();
  s.getRange(row,WFCS_QUEUE_COL,1,4).setValues([[jobId,ready,claimId,now+WFCS_LEASE_MS]]);
  s.getRange(row,3).setValue('Looking up…');s.getRange(row,18).setValue('Card Ladder lookup in progress.');
  return {ok:true,job:{jobId,claimId,cert:id.cert,grader:id.grader}};
 }
 return {ok:true,job:null};
}
function finishJob(s,b,id){
 if(!uuid(b.jobId)||!uuid(b.claimId))return {ok:false};
 const count=s.getLastRow()-1;
 if(count<1)return {ok:true,stale:true};
 const q=s.getRange(2,WFCS_QUEUE_COL,count,4).getValues();
 const i=q.findIndex(r=>r[0]===b.jobId&&r[2]===b.claimId);
 if(i<0)return {ok:true,stale:true};
 const row=i+2,current=identity(...s.getRange(row,1,1,2).getDisplayValues()[0]);
 if(!current||current.cert!==id.cert||current.grader!==id.grader)return {ok:true,stale:true};
 if(b.action==='queue_result')saveResult(s,row,b.result);
 else if(b.retryable===true){
  s.getRange(row,WFCS_QUEUE_COL,1,4).setValues([[b.jobId,Date.now()+120000,'','']]);
  s.getRange(row,3).setValue('Waiting for Card Ladder sign-in');
  s.getRange(row,18).setValue(safeSheetText(b.detail||'Sign in to Card Ladder on the connected computer.'));
 }else{
  s.getRange(row,WFCS_QUEUE_COL,1,4).clearContent();
  s.getRange(row,3).setValue('Pending - retry');
  s.getRange(row,18).setValue(safeSheetText(b.detail||'Lookup did not complete. Select this row and choose Card Ladder > Retry selected certificates.'));
 }
 return {ok:true,row};
}
// Read-only, bounded view of the visible inventory columns. Hidden queue
// columns, the connection token, and other tabs are never returned.
function inventoryPage(s,b){
 const last=s.getLastRow(),before=b.before==null?last+1:Number(b.before);
 if(!Number.isSafeInteger(before)||before<2)return {ok:false};
 const end=Math.min(last,before-1),start=Math.max(2,end-49);
 const rows=end>=2?s.getRange(start,1,end-start+1,WFCS_HEADERS.length).getDisplayValues().map((cells,i)=>({row:start+i,cells})).filter(r=>String(r.cells[0]||'').trim()).reverse():[];
 return {ok:true,rows,nextBefore:start>2?start:null};
}
function remoteLookup(s,b,id){
 const count=s.getLastRow()-1;
 if(b.action==='remote_status'){
  const row=Number(b.row);
  if(!Number.isSafeInteger(row)||row<2||row>s.getLastRow())return {ok:false};
  const cells=s.getRange(row,1,1,18).getValues()[0],current=identity(cells[0],cells[1]);
  if(!current||current.cert!==id.cert||current.grader!==id.grader)return {ok:false};
  return {ok:true,status:String(cells[2]),cells:cells.map(v=>v instanceof Date?v.toISOString():v)};
 }
 if(!queueOK(s))return {ok:false,code:'queue_not_configured'};
 const inputs=count>0?s.getRange(2,1,count,2).getDisplayValues():[];
 const i=inputs.findIndex(r=>r[0].trim()===id.cert&&(r[1].trim().toUpperCase()||'PSA')===id.grader);
 const row=i>=0?i+2:s.getLastRow()+1;
 if(row>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),1);
 if(s.getRange(row,19).getValue())return {ok:true,row};
 s.getRange(row,1).setNumberFormat('@').setValue(id.cert);
 s.getRange(row,2).setValue(id.grader);
 s.getRange(row,3).setValue('Queued');
 s.getRange(row,18).setValue('Waiting for the connected Chrome companion.');
 s.getRange(row,19,1,4).setValues([[Utilities.getUuid(),Date.now(),'','']]);
 SpreadsheetApp.flush();return {ok:true,row};
}
function doPost(e){
 let b;try{b=JSON.parse(e.postData.contents)}catch(err){return jsonReply({ok:false})}
 const p=PropertiesService.getScriptProperties();
 if(typeof b?.token!=='string'||!/^[a-f0-9]{64}$/i.test(b.token)||!tokenMatches(digestKey(b.token),p.getProperty('WFCS_RECEIVER_KEY_HASH')))return jsonReply({ok:false});
 const actions=['pending','failure','result','queue_status','claim','queue_result','queue_failure','inventory','remote_enqueue','remote_status'];
 if(!actions.includes(b.action))return jsonReply({ok:false});
 const queueAction=b.action.startsWith('queue_')||b.action==='claim',id=identity(b.cert,b.grader);
 if(!['queue_status','claim','inventory'].includes(b.action)&&!id)return jsonReply({ok:false});
 if(['result','queue_result'].includes(b.action)&&!validResult(b.result,id))return jsonReply({ok:false});
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(15000))return jsonReply({ok:false});
 try{
  const s=SpreadsheetApp.openById(p.getProperty('WFCS_SPREADSHEET_ID')).getSheetByName(WFCS_TAB);
  if(!headerOK(s))return jsonReply({ok:false});
  if(b.action==='inventory')return jsonReply(inventoryPage(s,b));
  if(['remote_enqueue','remote_status'].includes(b.action))return jsonReply(remoteLookup(s,b,id));
  if(queueAction){
   if(!queueOK(s))return jsonReply({ok:false,code:'queue_not_configured'});
   if(b.action==='queue_status')return jsonReply({ok:true,queueConfigured:true});
   const out=b.action==='claim'?claimJob(s):finishJob(s,b,id);
   SpreadsheetApp.flush();return jsonReply(out);
  }
  const {cert,grader}=id;
  const rows=s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,2).getDisplayValues():[];
  const index=rows.findIndex(r=>r[0].trim().toUpperCase()===cert.toUpperCase()&&(r[1].trim().toUpperCase()||'PSA')===grader);
  const row=index>=0?index+2:s.getLastRow()+1;
  if(row>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),1);
  s.getRange(row,1).setNumberFormat('@').setValue(safeSheetText(cert));s.getRange(row,2).setValue(grader);
  if(b.action==='result')saveResult(s,row,b.result);
  else if(!queueOK(s)||!s.getRange(row,WFCS_QUEUE_COL).getValue()){
   const existing=s.getRange(row,4,1,12).getDisplayValues()[0].some(Boolean);
   s.getRange(row,3).setValue(b.action==='pending'?'Looking up…':'Pending - retry');
   s.getRange(row,18).setValue(safeSheetText((existing?'Earlier results retained. ':'')+(b.detail||'Lookup requested from scanner.')));
  }
  SpreadsheetApp.flush();return jsonReply({ok:true,row});
 }catch(err){return jsonReply({ok:false})}
 finally{lock.releaseLock()}
}
