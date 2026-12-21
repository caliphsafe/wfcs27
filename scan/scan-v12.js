'use strict';
/* Waterfront Card Shop / Staff Comp Lab v12: staff worksheet scan notifications. */
const el=id=>document.getElementById(id);
const loginForm=el('login-form'),loginStatus=el('login-status'),gate=el('gate'),workspace=el('workspace');
const logout=el('logout'),cert=el('cert'),grader=el('grader'),status=el('status'),camera=el('camera');
const scanButton=el('scan-btn'),scanNowButton=el('scan-now-btn'),viewfinder=el('viewfinder'),processing=el('processing-screen');
const photoInput=el('photo'),captureInput=el('capture'),uploadPanel=el('upload-received');
let controls=null,latest=null,lookingUp=false,decoding=false,cameraStarting=false,cameraToken=0,scanTimer=null;
let scanBusy=false,previewUrl=null,ocrWorker=null,ocrLoading=null,scannerFeedbackRaw='',lastUnknownAt=0,captureInFlight=false;
const money=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
const date=s=>s&&!Number.isNaN(Date.parse(s))?new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Date unavailable';
function message(node,body,kind=''){node.textContent=body;node.className='scan-message'+(kind?' '+kind:'')}
function cameraHint(body,kind=''){const n=el('camera-hint');n.textContent=body;n.dataset.state=kind}
function signedIn(ok){gate.hidden=ok;workspace.hidden=!ok;logout.hidden=!ok;if(!ok){stopCamera();finishProcess()}}
function updateOfficialLookup(){
 const v=cert.value.trim(),ok=/^[a-z0-9-]{5,24}$/i.test(v);
 el('official-identified').hidden=!ok;
 el('official-cert-label').textContent=ok?grader.value.toUpperCase()+' #'+v:'';
 el('copy-cert-official').disabled=!ok;
 el('process-copy-cert').disabled=!ok;
 el('export-scan-record').disabled=!ok;
}
function copyCert(){
 const v=cert.value.trim();if(!v)return;
 navigator.clipboard.writeText(v)
 .then(()=>message(status,'Certification '+v+' copied. Paste it into Card Ladder’s # search.','success'))
 .catch(()=>message(status,'Certification number: '+v));
}
el('copy-cert-official').addEventListener('click',copyCert);
el('process-copy-cert').addEventListener('click',copyCert);
cert.addEventListener('input',updateOfficialLookup);
grader.addEventListener('change',updateOfficialLookup);

const manualEntry=el('manual-entry');
const mobileMedia=window.matchMedia('(max-width:760px)');
function adjustManualForScreen(){manualEntry.open=!mobileMedia.matches}
adjustManualForScreen();
if(mobileMedia.addEventListener)mobileMedia.addEventListener('change',adjustManualForScreen);

async function authCheck(){
 try{const r=await fetch('/api/scan-auth',{cache:'no-store',credentials:'same-origin'});const d=await r.json();signedIn(r.ok&&d.authenticated);if(!d.authenticated)message(loginStatus,d.configured?'Enter the staff password to continue.':'Staff login is not configured on the server.')}
 catch{signedIn(false);message(loginStatus,'Unable to reach the staff login service.','error')}
}
loginForm.addEventListener('submit',async e=>{
 e.preventDefault();const btn=loginForm.querySelector('button');btn.disabled=true;message(loginStatus,'Checking staff credentials…');
 try{const r=await fetch('/api/scan-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:el('password').value}),credentials:'same-origin',cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Access denied.');el('password').value='';signedIn(true);message(status,'Staff access confirmed. Start scanning, take a photo, or enter a cert.','success')}
 catch(err){message(loginStatus,err.message,'error')}
 finally{btn.disabled=false}
});
logout.addEventListener('click',async()=>{
 await fetch('/api/scan-auth',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});
 latest=null;scanBusy=false;signedIn(false);message(loginStatus,'Signed out. Enter the staff password to continue.');
});
function parseBarcode(raw){
 const t=String(raw||'').trim();if(!t)return null;
 const url=t.match(/(?:psacard\.com\/cert\/|[?&](?:cert|certification)=)(\d{6,13})/i);
 if(url)return {cert:url[1],grader:'psa'};
 const psa=t.match(/(?:PSA|CERT(?:IFICATION)?|CGC|BGS|SGC)[^\d]{0,16}(\d{7,13})/i);
 if(psa)return {cert:psa[1],grader:/PSA/i.test(t)?'psa':undefined};
 // PSA barcodes sometimes include leading padding zeros.
 const digits=t.match(/^\d{7,13}$/);
 if(digits)return {cert:t.length>9&&/^0+/.test(t)?t.replace(/^0+/,''):t};
 const groups=[...t.matchAll(/(?:^|[^\d])(\d{8,12})(?=$|[^\d])/g)].map(m=>m[1]);
 if(groups.length===1)return {cert:groups[0]};
 return null;
}
function processView(stage,detail,percent=12,state='working'){
 processing.hidden=false;
 document.body.classList.add('scan-processing-open');
 if(state!=='error')el('process-retry-pricing').hidden=true;
 el('process-label').textContent=state==='error'?'NEEDS YOUR ATTENTION':state==='success'?'SCAN COMPLETE':'WATERFRONT CARD SHOP / CARD SCANNER';
 el('process-title').textContent=stage;
 el('process-detail').textContent=detail;
 el('process-bar').style.width=Math.max(5,Math.min(100,percent))+'%';
 processing.dataset.state=state;
 el('process-actions').hidden=state!=='error';
}
function finishProcess(){processing.hidden=true;document.body.classList.remove('scan-processing-open');processing.dataset.state='working'}
function processFailure(stage,detail){
 processView(stage,detail,100,'error');
 el('process-retry-pricing').hidden=!(/CARD LADDER|PRICING/i.test(stage));
 message(status,detail,'error');
}
el('process-close').addEventListener('click',()=>{finishProcess();scanBusy=false});
el('process-manual').addEventListener('click',()=>{finishProcess();scanBusy=false;manualEntry.open=true;cert.focus();cert.scrollIntoView({behavior:'smooth',block:'center'})});
el('process-retry').addEventListener('click',()=>{finishProcess();scanBusy=false;void startCamera()});
el('process-retry-pricing').addEventListener('click',()=>{finishProcess();scanBusy=false;void lookup({refresh:true})});
function clearFlash(){el('results-notice').hidden=true}
function notice(body,kind='success'){const n=el('results-notice');n.textContent=body;n.dataset.state=kind;n.hidden=false}
function stopCamera(){
 cameraToken++;
 if(scanTimer){clearInterval(scanTimer);scanTimer=null}
 if(controls){try{controls.stop()}catch{}}
 if(camera.srcObject){camera.srcObject.getTracks().forEach(t=>t.stop());camera.srcObject=null}
 controls=null;viewfinder.classList.remove('active');document.body.classList.remove('scan-camera-active');cameraStarting=false;
 el('camera-state').textContent='CAMERA OFF';scanButton.querySelector('span').textContent='OPEN CAMERA';scanNowButton.disabled=true;
}
async function acceptCert(data,source){
 if(!data||scanBusy)return false;
 scanBusy=true;decoding=true;stopCamera();cert.value=data.cert;
 if(data.grader)grader.value=data.grader;
 updateOfficialLookup();
 const desc=grader.value.toUpperCase()+' CERT #'+data.cert;
 cameraHint('BARCODE FOUND! '+desc,'success');el('camera-state').textContent='BARCODE FOUND';
 message(status,'Barcode detected! '+desc+'. Retrieving completed sales…','success');
 processView(source==='photo'?'CERTIFICATE FOUND!':'BARCODE FOUND!',desc+'. Getting the latest comps.',63,'working');
 try{await lookup({fromScan:true});return true}finally{decoding=false;scanBusy=false}
}
/* The camera only previews. Scanning is explicit: pressing SCAN NOW captures the current video frame,
   then calls the very same still-image barcode/OCR pipeline used by Upload Card Photo. */
async function startCamera(){
 if(cameraStarting||scanBusy||captureInFlight)return;
 if(camera.srcObject){
   stopCamera();
   cameraHint('Camera closed. Open it again to scan another card.');
   return;
 }
 if(!navigator.mediaDevices?.getUserMedia){
   cameraHint('Camera access unavailable. Use TAKE A PHOTO or UPLOAD CARD PHOTO instead.','warning');
   message(status,'This browser does not support live camera access. You can still upload a card photo.','error');
   return;
 }
 const token=++cameraToken;
 cameraStarting=true;scanNowButton.disabled=true;
 scanButton.querySelector('span').textContent='OPENING CAMERA…';scanButton.disabled=true;
 el('camera-state').textContent='OPENING CAMERA';
 cameraHint('Opening the rear camera. Allow camera permission when prompted…');
 try{
   let stream;
   try{
     stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
   }catch(e){
     // Some iOS / embedded WebKit browsers reject the preferred resolution.
     if(e?.name==='OverconstrainedError'||e?.name==='NotFoundError')stream=await navigator.mediaDevices.getUserMedia({audio:false,video:true});
     else throw e;
   }
   if(token!==cameraToken){stream.getTracks().forEach(t=>t.stop());return}
   camera.srcObject=stream;
   camera.muted=true;
   camera.setAttribute('playsinline','');
   await camera.play();
   if(token!==cameraToken){stream.getTracks().forEach(t=>t.stop());return}
   if(!camera.videoWidth||!camera.videoHeight){
     await new Promise(resolve=>{
       const done=()=>{clearTimeout(timer);resolve()};
       const timer=setTimeout(done,1800);
       camera.addEventListener('loadedmetadata',done,{once:true});
     });
   }
   if(!camera.videoWidth||!camera.videoHeight)throw Error('Camera frame is not ready');
   viewfinder.classList.add('active');document.body.classList.add('scan-camera-active');
   el('camera-state').textContent='CAMERA READY';
   scanButton.querySelector('span').textContent='CLOSE CAMERA';
   scanNowButton.disabled=false;
   cameraHint('CAMERA READY. Center the barcode in the yellow guides, hold steady, then tap SCAN NOW.','active');
   message(status,'Camera is ready. Tap SCAN NOW to capture this frame and identify the card.','success');
   if(navigator.vibrate)navigator.vibrate(35);
 }catch(e){
   if(token===cameraToken){
     stopCamera();
     const denied=['NotAllowedError','PermissionDeniedError'].includes(e?.name);
     cameraHint(denied?'Camera access was denied. Allow camera access in Safari settings or take a photo.':'The camera could not open. Use the photo option or try again.','warning');
     message(status,denied?'Camera permission was denied. Allow access in your browser settings.':'Camera unavailable. Take a photo or upload the slab label instead.','error');
   }
 }finally{
   cameraStarting=false;
   scanButton.disabled=false;
 }
}
async function captureVisibleFrame(){
 if(scanNowButton.disabled||captureInFlight||scanBusy||cameraStarting)return;
 if(!camera.srcObject||camera.readyState<2||!camera.videoWidth||!camera.videoHeight){
   cameraHint('Camera image is not ready. Keep the card in view and try SCAN NOW again.','warning');
   return;
 }
 captureInFlight=true;scanNowButton.disabled=true;
 el('camera-state').textContent='CAPTURING…';
 cameraHint('Capturing the visible barcode now…','active');
 try{
   const w=camera.videoWidth,h=camera.videoHeight;
   const canvas=document.createElement('canvas');
   // Full native video frame, not the cropped CSS preview.
   canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   if(!ctx)throw Error('Camera frame capture is unsupported on this device.');
   ctx.drawImage(camera,0,0,w,h);
   const blob=await new Promise((resolve,reject)=>{
     canvas.toBlob(b=>b?resolve(b):reject(Error('Could not capture camera frame.')),'image/jpeg',.96);
   });
   const file=new File([blob],'live-scan-'+Date.now()+'.jpg',{type:'image/jpeg'});
   stopCamera();
   cameraHint('FRAME CAPTURED. Analyzing this exact image now…','success');
   if(navigator.vibrate)navigator.vibrate([60,60,90]);
   await photoChosen(file,'camera');
 }catch(e){
   cameraHint('Could not capture the visible frame. Please reopen the camera.','warning');
   processFailure('CAMERA CAPTURE FAILED',e.message||'Try scanning again or upload a photo.');
 }finally{
   captureInFlight=false;
 }
}
scanButton.addEventListener('click',()=>{void startCamera()});
scanNowButton.addEventListener('click',()=>{void captureVisibleFrame()});
function loadPicture(file){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};
  img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('This image format could not be opened. Try a JPEG or PNG image.'))};
  img.src=url;
 });
}
function cropImage(img,x,y,w,h,targetWidth=1100){
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
 const sx=Math.round(x*iw),sy=Math.round(y*ih),sw=Math.max(1,Math.round(w*iw)),sh=Math.max(1,Math.round(h*ih));
 const canvas=document.createElement('canvas'),ratio=Math.min(3,targetWidth/sw);
 canvas.width=Math.max(1,Math.round(sw*ratio));canvas.height=Math.max(1,Math.round(sh*ratio));
 const cx=canvas.getContext('2d',{willReadFrequently:true});cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';
 cx.fillStyle='#fff';cx.fillRect(0,0,canvas.width,canvas.height);cx.drawImage(img,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
 return canvas;
}
function parseOcrText(raw){
 const s=String(raw||'').replace(/(?<=\d)[ Oo](?=\d)/g,'0');
 const found=[...s.matchAll(/(^|[^\d])(\d{8,12})(?=[^\d]|$)/g)].map(m=>m[2]);
 if(!found.length)return null;
 const matches=found.filter(x=>x.length>=8&&x.length<=12&&x!=='20242024');
 if(!matches.length)return null;
 matches.sort((a,b)=>(Math.abs(a.length-9)-Math.abs(b.length-9))||b.length-a.length);
 return {cert:matches[0],grader:'psa'};
}
async function fromImageBarcodes(img){
 const sets=[
  cropImage(img,0,0,1,1,1700),
  cropImage(img,.1,.08,.85,.36,1500),
  cropImage(img,.2,.12,.55,.16,1600),
  cropImage(img,0,0,1,.52,1600),
  cropImage(img,.06,.25,.88,.5,1600),
  cropImage(img,.06,.42,.88,.48,1600)
 ];
 if(typeof BarcodeDetector!=='undefined'){
  try{
   const supported=await BarcodeDetector.getSupportedFormats();
   const formats=supported.filter(x=>['code_128','code_39','code_93','qr_code','itf','pdf417','codabar','data_matrix'].includes(x));
   if(formats.length){const detector=new BarcodeDetector({formats});
    for(const canvas of sets){for(const hit of await detector.detect(canvas)){const d=parseBarcode(hit.rawValue);if(d)return d}}
   }
  }catch{}
 }
 if(window.ZXingBrowser?.BrowserMultiFormatReader){
  const reader=new ZXingBrowser.BrowserMultiFormatReader();
  for(const canvas of sets){try{
   const result=await reader.decodeFromImageUrl(canvas.toDataURL('image/png'));
   const d=parseBarcode(result.getText());if(d)return d;
  }catch{}}
 }
 return null;
}
function loadOcrScript(){
 if(window.Tesseract?.createWorker)return Promise.resolve();
 if(!ocrLoading)ocrLoading=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.async=true;
  const timer=setTimeout(()=>reject(Error('Text reader is taking too long to load. Check connection and retry.')),25000);
  script.onload=()=>{clearTimeout(timer);window.Tesseract?.createWorker?resolve():reject(Error('Text reader could not start.'))};
  script.onerror=()=>{clearTimeout(timer);reject(Error('Text reader could not load.'))};
  document.head.appendChild(script);
 }).catch(e=>{ocrLoading=null;throw e});
 return ocrLoading;
}
async function fromImageText(img){
 await loadOcrScript();
 if(!ocrWorker)ocrWorker=await window.Tesseract.createWorker('eng',1,{logger:m=>{
  if(m.status==='recognizing text')processView('READING CERTIFICATE','Reading printed grading label… '+Math.round((m.progress||0)*100)+'%',73,'working');
 }});
 // The right-hand side of the upper slab label normally contains the PSA cert number.
 const regions=[
  [.52,.15,.40,.14,1050],
  [.18,.08,.70,.27,1550],
  [0,0,1,.48,1550],
  [.22,.32,.76,.4,1400],
  [0,0,1,1,1450]
 ];
 for(const [x,y,w,h,target] of regions){
  const canvas=cropImage(img,x,y,w,h,target);
  const out=await ocrWorker.recognize(canvas);
  const parsed=parseOcrText(out.data?.text||'');
  if(parsed)return parsed;
 }
 return null;
}
function uploaded(file,source='photo'){
 if(previewUrl)URL.revokeObjectURL(previewUrl);
 previewUrl=URL.createObjectURL(file);el('upload-thumb').src=previewUrl;
 el('upload-filename').textContent=source==='camera'?'Camera frame captured':file.name||'Card photo';
 el('upload-hint').textContent=source==='camera'?'FRAME CAPTURED • CHECKING CERTIFICATE':'PHOTO RECEIVED • CHECKING CERTIFICATE';
 uploadPanel.hidden=false;cameraHint(source==='camera'?'SCAN NOW CAPTURED. Analyzing the visible barcode and card label…':'Card photo received: '+(file.name||'image')+'. Reading barcode and printed label…','success');
}
async function photoChosen(file,source='photo'){
 if(!file||scanBusy)return;
 if(!(file.type.startsWith('image/')||/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name))){
  message(status,'Please select a card photo (JPEG, PNG, HEIC, or WebP).','error');return;
 }
 stopCamera();clearFlash();uploaded(file,source);scanBusy=true;
 processView(source==='camera'?'FRAME CAPTURED!':'PHOTO RECEIVED!',(source==='camera'?'Analyzing the frame captured by SCAN NOW.':'Selected: '+(file.name||'Card photo')+'.')+' Checking for the barcode and PSA label.',16);
 message(status,source==='camera'?'SCANNING NOW: frame captured and being analyzed…':'Photo received: '+(file.name||'Card photo')+'. Processing now…','success');
 try{
  if(file.size>20*1024*1024)throw Error('Image is over 20 MB. Try a smaller photo.');
  const img=await loadPicture(file);
  processView('FINDING BARCODE','Looking for a graded-card barcode in the photo…',35);
  let parsed=await fromImageBarcodes(img);
  if(!parsed){
   processView('READING PSA LABEL','Barcode not found. Reading the printed certification number in the photo…',65);
   parsed=await fromImageText(img);
  }
  if(!parsed){
   el('upload-hint').textContent=(source==='camera'?'FRAME CAPTURED':'PHOTO RECEIVED')+' • CERT NOT FOUND';
   throw Error('Photo received, but no clear certification number was found. Take a closer photo of the top PSA label, or enter the cert number below.');
  }
  el('upload-hint').textContent='CERTIFICATE DETECTED • '+parsed.cert;
  scanBusy=false;
  await acceptCert(parsed,source==='camera'?'camera':'photo');
 }catch(e){
  processFailure(source==='camera'?'SCAN COULD NOT READ CERT':'PHOTO NEEDS A CLOSER LOOK',e.message||'Could not read the barcode. Position the camera closer to the PSA label and try SCAN NOW again.');
 }finally{scanBusy=false}
}
for(const input of [photoInput,captureInput]){
 input.addEventListener('change',e=>{const file=e.target.files?.[0];e.target.value='';if(file)void photoChosen(file)});
}

const text=(tag,value,className)=>{const n=document.createElement(tag);n.textContent=value;if(className)n.className=className;return n};
const CACHE_PREFIX='wfcs-cardladder-only-v2:',CACHE_FRESH=15*60*1000,CACHE_STALE=7*24*60*60*1000;
function cacheKey(grade,code){return CACHE_PREFIX+String(grade).toLowerCase()+':'+String(code).toUpperCase()}
function verifiedCardLadder(data){return Boolean(data&&data.valueSource==='cardladder'&&data.isFallback!==true&&String(data.source||'').toLowerCase().includes('card ladder'))}
function clearPricingPanel(){
 latest=null;
 el('source-banner').hidden=true;el('refresh-comps').hidden=true;
 el('card-title').textContent='AWAITING CARD LADDER';
 el('card-detail').textContent='No verified Card Ladder prices for this lookup yet.';
 el('match-state').textContent='NOT VERIFIED';el('match-state').classList.remove('matched');
 el('cl-value').textContent='—';el('cl-note').textContent='Card Ladder value not available';
 el('avg-value').textContent='—';el('avg-note').textContent='Awaiting verified sold comps';
 el('comps').replaceChildren();
 el('copy').disabled=true;el('csv').disabled=true;
}
function localCopy(grade,code){
 try{const entry=JSON.parse(localStorage.getItem(cacheKey(grade,code))||'null');
  if(!entry||!entry.at||!verifiedCardLadder(entry.data)||Date.now()-entry.at>CACHE_STALE)return null;
  return entry;
 }catch{return null}
}
function remember(data){
 if(!verifiedCardLadder(data)||data.dataStatus==='saved'||!data.card?.label)return;
 try{localStorage.setItem(cacheKey(data.grader,data.cert),JSON.stringify({at:Date.now(),data}));}catch{}
}
function showSource(data){
 const banner=el('source-banner'),saved=data.dataStatus==='saved'||data.cache?.stale===true;
 banner.hidden=false;banner.dataset.source=saved?'saved':'cardladder';
 const retrieved=data.cache?.savedAt||data.retrievedAt;
 if(saved)banner.textContent='SAVED CARD LADDER RESULTS • Retrieved '+date(retrieved)+'. Not live. Refresh before quoting a price.';
 else if(data.dataStatus==='cached')banner.textContent='CARD LADDER • Recently saved Card Ladder sale records. Tap Refresh Live Comps for an updated lookup.';
 else banner.textContent='CARD LADDER VERIFIED SOURCE • Values and sale records come from Card Ladder via CompSniper. Marketplaces shown are the original sale venues.';
}
function render(data){
 latest=data;
 el('match-state').textContent=data.card?'MATCH FOUND':'DETAILS UNAVAILABLE';
 el('match-state').classList.toggle('matched',Boolean(data.card));
 el('card-title').textContent=data.card?.label||'No card title returned';
 el('card-detail').textContent=(data.card?.grade||data.grader)+' · CERT #'+data.cert;
 el('cl-value').textContent=money(data.cardLadderValue);
 el('cl-note').textContent=data.cardLadderValue!==null?'Card Ladder CL Value / updated '+date(data.cardLadderValueUpdatedAt):
   data.lastSaleEstimate!==null?'No CL Value. Card Ladder last reported sale: '+money(data.lastSaleEstimate):
   'No Card Ladder CL Value for this card and grade.';
 el('avg-value').textContent=money(data.averageComp);
 el('avg-note').textContent=data.averageCount?'Average of '+data.averageCount+' completed sale'+(data.averageCount===1?'':'s'):'No completed sales returned';
 const list=el('comps');list.replaceChildren();
 for(let i=0;i<3;i++){
  const s=data.comps?.[i],row=document.createElement('div');row.className='scan-comp';
  row.append(text('b',String(i+1).padStart(2,'0')));
  const middle=document.createElement('div');
  if(s){
   if(s.url){const a=document.createElement('a');a.href=s.url;a.rel='noopener noreferrer';a.target='_blank';a.textContent='Card Ladder • '+(s.platform||'Sale')+' ↗';middle.append(a)}
   else middle.append(text('span','Card Ladder • '+(s.platform||'Sale')));
   middle.append(text('small',date(s.date)+(s.saleType?' · '+s.saleType.replaceAll('_',' '):'')));
  }else{middle.append(text('span',['FIRST COMP','SECOND COMP','THIRD COMP'][i]));middle.append(text('small','No completed sale available'))}
  row.append(middle,text('strong',s?money(s.price):'—'));list.append(row);
 }
 const saved=data.dataStatus==='saved'||data.cache?.stale===true;
 el('results-note').textContent='Source: Card Ladder recorded sales via CompSniper. '+
   'Marketplaces (including eBay when listed) indicate where Card Ladder says each sale happened, not a separate eBay search. '+
   'Average uses up to three completed Card Ladder records. '+
   (saved?'These are previously saved records, not live prices. ':'')+
   'Review the source links before making an offer.';
 showSource(data);
 el('refresh-comps').hidden=false;
 el('copy').disabled=false;el('csv').disabled=false;
}
async function present(data,{saved=false}={}){
 if(!verifiedCardLadder(data))throw Error('Pricing source was not Card Ladder. Unverified values have been rejected.');
 if(saved)data={...data,cache:{savedAt:data.cache?.savedAt||data.retrievedAt||new Date().toISOString(),stale:true},dataStatus:'saved'};
 render(data);
 const count=data.averageCount||0,src='Card Ladder records';
 const txt=count+' completed comp'+(count===1?'':'s')+' from '+src+'.';
 notice(saved?'SAVED VALUATION • '+txt+' Live pricing could not be refreshed.':'CARD MATCHED • '+txt+' Average: '+money(data.averageComp)+'.',saved?'warning':'success');
 message(status,saved?'Live pricing unavailable. Showing your last saved valuation from '+date(data.cache.savedAt)+'.':'Card found! '+txt,'success');
 processView(saved?'SAVED CARD LADDER RESULTS':'CARD LADDER CARD FOUND',saved?'Showing only previously verified Card Ladder sales, not current live data.':'Showing Card Ladder sales and the average comp.',100,'success');
 await new Promise(resolve=>setTimeout(resolve,550));
 finishProcess();
 el('scan-results').scrollIntoView({behavior:'smooth',block:'start'});
 return true;
}
async function lookup({fromScan=false,refresh=false}={}){
 if(lookingUp)return false;
 const c=cert.value.trim();
 if(/^[a-z0-9-]{5,24}$/i.test(c))document.dispatchEvent(new CustomEvent('wfcs:scan',{detail:{grader:grader.value,cert:c}}));
 updateOfficialLookup();
 if(!/^[a-z0-9-]{5,24}$/i.test(c)){
  processFailure('CHECK CERT NUMBER','Enter a valid certification number (5–24 letters, digits, or hyphens).');cert.focus();return false
 }
 const cached=localCopy(grader.value,c);
 clearPricingPanel();
 lookingUp=true;const button=el('lookup-button');button.disabled=true;el('refresh-comps').disabled=true;
 clearFlash();processView('MATCHING YOUR CARD',grader.value.toUpperCase()+' #'+c+' · Checking completed sales…',83);
 message(status,'Looking up '+grader.value.toUpperCase()+' #'+c+'…');
 try{
  if(!refresh&&cached&&Date.now()-cached.at<CACHE_FRESH){
   return await present({...cached.data,dataStatus:'cached',cache:{savedAt:cached.data.retrievedAt,stale:false}});
  }
  const q=new URLSearchParams({cert:c,grader:grader.value});
  if(refresh)q.set('refresh','1');
  const response=await fetch('/api/scan-lookup?'+q,{cache:'no-store',credentials:'same-origin'});
  const d=await response.json();
  if(response.status===401){signedIn(false);throw Object.assign(Error('Staff session expired. Sign in again.'),{auth:true});}
  if(!response.ok)throw Object.assign(Error(d.error||'Card lookup failed. Please retry.'),{code:d.code});
  if(!verifiedCardLadder(d))throw Error('Non-Card-Ladder pricing was rejected. No substitute prices will be displayed.');
  remember(d);
  document.dispatchEvent(new CustomEvent('wfcs:cardladder-comps',{detail:d}));
  return await present(d);
 }catch(e){
  if(!e.auth&&cached&&verifiedCardLadder(cached.data)&&Date.now()-cached.at<CACHE_STALE){
   return await present(cached.data,{saved:true});
  }
  if(!workspace.hidden){
   processFailure(e?.code==='not_found'?'NO MATCH RETURNED':'CARD LADDER UNAVAILABLE',e?.message||'Card Ladder is unavailable. No other pricing source will be used.');
   notice('LOOKUP UNAVAILABLE • '+(e?.message||'Please retry.'),'error');
  }else message(loginStatus,'Your staff session expired. Sign in again.','error');
  return false;
 }finally{lookingUp=false;button.disabled=false;el('refresh-comps').disabled=false}
}

el('lookup-form').addEventListener('submit',e=>{e.preventDefault();stopCamera();void lookup()});
el('sample').addEventListener('click',()=>{grader.value='psa';cert.value='108883373';updateOfficialLookup();stopCamera();void lookup()});
el('sample-giratina').addEventListener('click',()=>{grader.value='psa';cert.value='76348579';updateOfficialLookup();stopCamera();document.dispatchEvent(new CustomEvent('wfcs:scan',{detail:{grader:'psa',cert:'76348579'}}));message(status,'PSA 76348579 loaded. Use the Card Ladder account search to verify Giratina V sales.','success')});
el('refresh-comps').addEventListener('click',()=>{if(!latest)return;grader.value=String(latest.grader||'psa').toLowerCase();cert.value=latest.cert;stopCamera();void lookup({refresh:true})});

function reportText(d){const lines=['WATERFRONT CARD SHOP / CARD COMP REPORT',d.card?.label||'Card not identified','Grade: '+(d.card?.grade||d.grader),'Cert: '+d.cert,'Card Ladder value: '+money(d.cardLadderValue)];for(let i=0;i<3;i++){const c=d.comps[i];lines.push('Comp '+(i+1)+': '+(c?money(c.price)+' | '+c.platform+' | '+date(c.date)+' | '+(c.url||'No sale URL'):'Unavailable'))}lines.push('Average of '+d.averageCount+' sale(s): '+money(d.averageComp),'Source: '+(d.source||'CompSniper reported sales'), 'Status: '+(d.dataStatus||'live'), 'Retrieved: '+d.retrievedAt);return lines.join('\n')}
el('copy').addEventListener('click',async()=>{if(!latest)return;try{await navigator.clipboard.writeText(reportText(latest));message(status,'Comp report copied.','success')}catch{message(status,'Clipboard not accessible. Use Export CSV instead.','error')}});
function csvCell(v){const s=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
el('csv').addEventListener('click',()=>{if(!latest)return;const d=latest,head=['cert','grader','card','grade','card_ladder_value','comp_1_price','comp_1_date','comp_1_url','comp_2_price','comp_2_date','comp_2_url','comp_3_price','comp_3_date','comp_3_url','average_comp','count','retrieved_at','data_source','data_status'];const arr=[d.cert,d.grader,d.card?.label,d.card?.grade,d.cardLadderValue];for(let i=0;i<3;i++)arr.push(d.comps[i]?.price,d.comps[i]?.date,d.comps[i]?.url);arr.push(d.averageComp,d.averageCount,d.retrievedAt,d.source||'',d.dataStatus||'live');const blob=new Blob(['\ufeff'+head.map(csvCell).join(',')+'\r\n'+arr.map(csvCell).join(',')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='waterfront-comps-'+d.grader.toLowerCase()+'-'+d.cert+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200)});

/* Export scanned identity even when the external price provider has no match. */
el('export-scan-record').addEventListener('click',()=>{
 const v=cert.value.trim();if(!/^[a-z0-9-]{5,24}$/i.test(v))return;
 const headers=['Scanned At','Grader','Certification Number','Card','Grade','Card Ladder CL Value',
  'First Comp','Second Comp','Third Comp','Average Comp','Source','Pricing Status'];
 const values=[new Date().toISOString(),grader.value.toUpperCase(),v,
 latest&&latest.cert===v?(latest.card?.label||''):'',
 latest&&latest.cert===v?(latest.card?.grade||''):'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?latest.cardLadderValue:'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?latest.comps?.[0]?.price:'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?latest.comps?.[1]?.price:'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?latest.comps?.[2]?.price:'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?latest.averageComp:'',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?'Card Ladder via CompSniper':'Unverified',
 latest&&latest.cert===v&&latest.valueSource==='cardladder'?'Returned by provider':'Awaiting authorized Card Ladder data'];
 const blob=new Blob(['\ufeff'+headers.map(csvCell).join(',')+'\r\n'+values.map(csvCell).join(',')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='waterfront-card-scan-'+v+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 message(status,'Scan record exported. Blank price fields mean no verified Card Ladder pricing was retrieved.','success');
});

window.addEventListener('pagehide',stopCamera);
void authCheck();