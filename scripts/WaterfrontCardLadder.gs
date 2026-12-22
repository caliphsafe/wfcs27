/**
 * Waterfront Card Shop - private Google Sheet cert lookup.
 * Install on a client-owned sheet: Extensions > Apps Script.
 * Run setupWaterfront once, authorize, then enter cert numbers in column A.
 * Client owns this spreadsheet. No Gmail or Card Ladder password is stored here.
 */
const WFCS_TAB='Card Ladder';
const WFCS_ENDPOINT='https://wfcs27.vercel.app/api/sheet-lookup';
const WFCS_HEADERS=['Certification number','Grader','Status','Card','Grade','Card Ladder value','Comp 1','Comp 1 date','Comp 2','Comp 2 date','Comp 3','Comp 3 date','Average comp','Comp count','Source','Checked at (UTC)','Card Ladder link','Details'];
const WFCS_MAX_BATCH=2;
function onOpen(){
 SpreadsheetApp.getUi().createMenu('Card Ladder')
 .addItem('Connect private lookup','setupWaterfront')
 .addItem('Retry selected rows','retryWaterfrontSelection')
 .addToUi();
}
function setupWaterfront(){
 const ui=SpreadsheetApp.getUi(),ss=SpreadsheetApp.getActive();
 const p=ui.prompt('Connect Card Ladder','Paste the private Google Sheet key from the Waterfront staff scanner. Do not enter your Card Ladder or Gmail password.',ui.ButtonSet.OK_CANCEL);
 if(p.getSelectedButton()!==ui.Button.OK)return;
 const token=p.getResponseText().trim();
 if(!/^[a-f0-9]{64}$/i.test(token)){ui.alert('The private sheet key is invalid.');return}
 let sheet=ss.getSheetByName(WFCS_TAB);
 if(!sheet)sheet=ss.insertSheet(WFCS_TAB);
 if(sheet.getLastRow()===0){
  sheet.getRange(1,1,1,WFCS_HEADERS.length).setValues([WFCS_HEADERS]).setFontWeight('bold').setBackground('#0C1A2C').setFontColor('#ffffff');
 }else if(sheet.getRange(1,1,1,WFCS_HEADERS.length).getDisplayValues()[0].join('|')!==WFCS_HEADERS.join('|')){
  ui.alert('A tab named Card Ladder already contains other data. Rename that tab, then try setup again. Nothing was overwritten.');return;
 }
 sheet.setFrozenRows(1);sheet.setColumnWidth(1,165);sheet.setColumnWidth(2,80);sheet.setColumnWidth(3,150);sheet.setColumnWidth(4,325);sheet.setColumnWidth(18,350);
 const rows=Math.max(1,sheet.getMaxRows()-1);
 sheet.getRange(2,1,rows,1).setNumberFormat('@');
 sheet.getRange(2,2,rows,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['PSA','CGC','BGS','SGC'],true).setAllowInvalid(false).build());
 [6,7,9,11,13].forEach(c=>sheet.getRange(2,c,rows,1).setNumberFormat('$#,##0.00'));
 PropertiesService.getUserProperties().setProperty('WFCS_PRIVATE_SHEET_KEY',token);
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='waterfrontEdited').forEach(t=>ScriptApp.deleteTrigger(t));
 ScriptApp.newTrigger('waterfrontEdited').forSpreadsheet(ss).onEdit().create();
 ss.setActiveSheet(sheet);
 ui.alert('Connected. Enter a certification number in column A. PSA is the default if the grader is blank. Status will show whether Card Ladder returned verified results.');
}
function waterfrontEdited(e){
 if(!e||!e.range)return;
 const r=e.range,s=r.getSheet();
 if(s.getName()!==WFCS_TAB||r.getColumn()>2||r.getLastRow()<2)return;
 const start=Math.max(2,r.getRow()),end=r.getLastRow();
 runWaterfrontRows(s,start,Math.min(end,start+WFCS_MAX_BATCH-1),false);
 if(end>=start+WFCS_MAX_BATCH)s.getRange(start+WFCS_MAX_BATCH,3,end-start-WFCS_MAX_BATCH+1,1).setValue('Pending: select rows and retry');
}
function retryWaterfrontSelection(){
 const r=SpreadsheetApp.getActiveRange();
 if(!r||r.getSheet().getName()!==WFCS_TAB||r.getLastRow()<2)return;
 const first=Math.max(2,r.getRow());
 runWaterfrontRows(r.getSheet(),first,Math.min(r.getLastRow(),first+WFCS_MAX_BATCH-1),true);
 if(r.getLastRow()>=first+WFCS_MAX_BATCH)SpreadsheetApp.getUi().alert('Processed the first '+WFCS_MAX_BATCH+' selected rows. Select the next group to retry.');
}
function runWaterfrontRows(sheet,start,end,refresh){
 const lock=LockService.getDocumentLock();
 if(!lock.tryLock(1000)){
  sheet.getRange(start,3,end-start+1,1).setValue('Pending: retry selected rows');return;
 }
 try{
  const token=PropertiesService.getUserProperties().getProperty('WFCS_PRIVATE_SHEET_KEY');
  // Keep automatic batches small; even large pastes must not lose inputs.
  for(let row=start;row<=end;row++){
   const input=sheet.getRange(row,1,1,2).getDisplayValues()[0];
   const cert=String(input[0]).trim(),grader=(String(input[1]).trim()||'PSA').toUpperCase();
   const output=sheet.getRange(row,3,1,WFCS_HEADERS.length-2);
   output.clearContent();
   if(!cert)continue;
   if(!/^[a-z0-9-]{5,24}$/i.test(cert)||!['PSA','CGC','BGS','SGC'].includes(grader)){
    output.getCell(1,1).setValue('Invalid certification or grader');continue;
   }
   if(!token){output.getCell(1,1).setValue('Not connected');continue}
   if(!input[1])sheet.getRange(row,2).setValue(grader);
   output.getCell(1,1).setValue('Looking up...');
   SpreadsheetApp.flush();
   let result,status,details='';
   try{
    const response=UrlFetchApp.fetch(WFCS_ENDPOINT,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify({cert:cert,grader:grader,refresh:refresh}),muteHttpExceptions:true});
    const data=JSON.parse(response.getContentText());
    if(response.getResponseCode()!==200)throw new Error(data.error||'Lookup failed');
    if(data.valueSource!=='cardladder'||data.isFallback!==false||data.source!=='Card Ladder Pro (direct)'||String(data.cert)!==cert||data.grader!==grader)throw new Error('Unverified or mismatched result');
    result=data;status=data.completeness==='complete'?'Complete':'Partial Card Ladder data';
    if(data.dataStatus==='cached')status+=' (cached)';
   }catch(err){status='Pending - retry';details=String(err.message||'Lookup did not complete').slice(0,220)}
   const current=sheet.getRange(row,1,1,2).getDisplayValues()[0];
   if(String(current[0]).trim()!==cert||(String(current[1]).trim()||'PSA').toUpperCase()!==grader)continue;
   const d=result||{},c=d.comps||[];
   const values=[status,safeSheetText(d.card&&d.card.label),safeSheetText(d.card&&d.card.grade),sheetNumber(d.cardLadderValue),sheetNumber(c[0]&&c[0].price),safeSheetText(c[0]&&c[0].date),sheetNumber(c[1]&&c[1].price),safeSheetText(c[1]&&c[1].date),sheetNumber(c[2]&&c[2].price),safeSheetText(c[2]&&c[2].date),sheetNumber(d.averageComp),sheetNumber(d.averageCount),safeSheetText(d.source),safeSheetText(d.retrievedAt||new Date().toISOString()),safeSheetText(d.profileUrl||'https://app.cardladder.com/sales-history'),safeSheetText(details)];
   output.setValues([values]);
  }
 }finally{lock.releaseLock()}
}
function safeSheetText(value){const s=String(value==null?'':value);return /^[=+\-@\t\r]/.test(s)?"'"+s:s}
function sheetNumber(value){return typeof value==='number'&&isFinite(value)?value:''}
