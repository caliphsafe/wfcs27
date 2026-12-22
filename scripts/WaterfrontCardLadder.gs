/** Private, write-only receiver for the staff scanner's Chrome companion. */
const WFCS_TAB='Card Ladder';
const WFCS_HEADERS=['Certification number','Grader','Status','Card','Grade','Card Ladder value','Comp 1','Comp 1 date','Comp 2','Comp 2 date','Comp 3','Comp 3 date','Average comp','Comp count','Source','Checked at (UTC)','Card Ladder link','Details'];
const WFCS_SOURCE='Card Ladder Pro (browser companion)';
function onOpen(){
 SpreadsheetApp.getUi().createMenu('Card Ladder').addItem('Connect scanner receiver','setupCompanionReceiver').addToUi();
}
function setupWaterfront(){setupCompanionReceiver()}
function digestKey(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('')}
function setupCompanionReceiver(){
 const ui=SpreadsheetApp.getUi(),ss=SpreadsheetApp.getActive();
 let token=PropertiesService.getUserProperties().getProperty('WFCS_PRIVATE_SHEET_KEY');
 if(!token||!/^[a-f0-9]{64}$/i.test(token)){
  const p=ui.prompt('Connect private scanner','Paste the private Google Sheet key from /scan. Do not enter a Gmail or Card Ladder password.',ui.ButtonSet.OK_CANCEL);
  if(p.getSelectedButton()!==ui.Button.OK)return;
  token=p.getResponseText().trim();
 }
 if(!/^[a-f0-9]{64}$/i.test(token)){ui.alert('Invalid private key.');return}
 let s=ss.getSheetByName(WFCS_TAB)||ss.insertSheet(WFCS_TAB);
 if(s.getLastRow()===0)s.getRange(1,1,1,WFCS_HEADERS.length).setValues([WFCS_HEADERS]).setFontWeight('bold').setBackground('#0C1A2C').setFontColor('#ffffff');
 else if(s.getRange(1,1,1,WFCS_HEADERS.length).getDisplayValues()[0].join('|')!==WFCS_HEADERS.join('|')){ui.alert('The Card Ladder tab contains different columns. Rename the tab first; no data was overwritten.');return}
 s.setFrozenRows(1);s.setColumnWidth(1,165);s.setColumnWidth(2,80);s.setColumnWidth(3,160);s.setColumnWidth(4,325);s.setColumnWidth(18,350);
 s.getRange(2,1,s.getMaxRows()-1,1).setNumberFormat('@');
 [6,7,9,11,13].forEach(c=>s.getRange(2,c,s.getMaxRows()-1,1).setNumberFormat('$#,##0.00'));
 PropertiesService.getScriptProperties().setProperties({WFCS_SPREADSHEET_ID:ss.getId(),WFCS_RECEIVER_KEY_HASH:digestKey(token)});
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='waterfrontEdited').forEach(t=>ScriptApp.deleteTrigger(t));
 ss.setActiveSheet(s);ui.alert('Receiver configured. Deploy this script as a web app, executing as Me, accessible to Anyone. Connect its /exec URL to the scanner. Start lookups from /scan.');
}
function jsonReply(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)}
function safeSheetText(v){const s=String(v==null?'':v).slice(0,350);return /^[=+\-@\t\r]/.test(s)?"'"+s:s}
function amount(v){return typeof v==='number'&&isFinite(v)&&v>0&&v<1e9?v:''}
function tokenMatches(a,b){if(typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
function doPost(e){
 let b;
 try{b=JSON.parse(e.postData.contents)}catch(err){return jsonReply({ok:false})}
 const p=PropertiesService.getScriptProperties();
 if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/i.test(b.token)||!tokenMatches(digestKey(b.token),p.getProperty('WFCS_RECEIVER_KEY_HASH')))return jsonReply({ok:false});
 const cert=String(b.cert||''),grader=String(b.grader||'');
 if(!/^[a-z0-9-]{5,24}$/i.test(cert)||!['PSA','CGC','BGS','SGC'].includes(grader)||!['pending','failure','result'].includes(b.action))return jsonReply({ok:false});
 const d=b.result;
 if(b.action==='result'&&(!d||d.cert!==cert||d.grader!==grader||d.source!==WFCS_SOURCE||d.valueSource!=='cardladder'||d.isFallback!==false||!d.card||typeof d.card.label!=='string'||!new RegExp('^'+grader+' (?:10|[1-9](?:\\.5)?)$').test(d.card.grade)||!Array.isArray(d.comps)||d.comps.length<1||d.comps.length>3||d.comps.some(c=>!amount(c.price)||!/^\d{4}-\d{2}-\d{2}$/.test(c.date))))return jsonReply({ok:false});
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(15000))return jsonReply({ok:false});
 try{
  const s=SpreadsheetApp.openById(p.getProperty('WFCS_SPREADSHEET_ID')).getSheetByName(WFCS_TAB);
  if(!s||s.getRange(1,1,1,WFCS_HEADERS.length).getDisplayValues()[0].join('|')!==WFCS_HEADERS.join('|'))return jsonReply({ok:false});
  const rows=s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,2).getDisplayValues():[];
  const index=rows.findIndex(r=>r[0].trim().toUpperCase()===cert.toUpperCase()&&(r[1].trim().toUpperCase()||'PSA')===grader);
  const row=index>=0?index+2:s.getLastRow()+1;
  if(row>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),1);
  s.getRange(row,1).setNumberFormat('@').setValue(safeSheetText(cert));
  s.getRange(row,2).setValue(grader);
  if(b.action!=='result'){
   const existing=s.getRange(row,4,1,12).getDisplayValues()[0].some(Boolean);
   s.getRange(row,3).setValue(b.action==='pending'?'Looking up…':'Pending - retry');
   s.getRange(row,18).setValue(safeSheetText((existing?'Earlier results retained. ':'')+(b.detail||'Lookup requested from scanner.')));
  }else{
   const c=d.comps,avg=Math.round(c.reduce((a,x)=>a+x.price,0)/c.length*100)/100;
   const data=[d.completeness==='complete'?'Complete':'Partial Card Ladder data',safeSheetText(d.card.label),safeSheetText(d.card.grade),amount(d.cardLadderValue),amount(c[0]?.price),safeSheetText(c[0]?.date),amount(c[1]?.price),safeSheetText(c[1]?.date),amount(c[2]?.price),safeSheetText(c[2]?.date),avg,c.length,WFCS_SOURCE,new Date().toISOString(),safeSheetText(/^https:\/\/app\.cardladder\.com\//.test(d.profileUrl||'')?d.profileUrl:''),''];
   s.getRange(row,3,1,data.length).setValues([data]);
   [6,7,9,11,13].forEach(col=>s.getRange(row,col).setNumberFormat('$#,##0.00'));
  }
  SpreadsheetApp.flush();
  return jsonReply({ok:true,row:row});
 }catch(err){return jsonReply({ok:false})}
 finally{lock.releaseLock()}
}
