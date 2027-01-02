'use strict';
/* NEXURA+ v2 CLEAN: no v1 scripts, no v1 storage keys, no cloud credentials. */
// NEXURA+ Frontend Stage 13
const nxAccount =
  window.NexuraAccountStorage.fromPage();
const KEY = nxAccount.key('records');
const tiles=['Diary / Tasks','Staff / Team','Customers / Clients','Finance','File Management','Admin'];
const designations=['Sales Representative','Sales Manager','Senior Sales Manager','Area Manager'];
const stages=['Expected Client/ Customer','Discussion / Submission','Policy Records','Policy Records'];
const metrics=['Fresh/FYP/New Business','Renewal Collection','Persistency %','Number of Policies NOP','Duration/ Affiliation period','Number Of Jonier staff qualifying for promotion to next cadre','Number of jonier staff qualifying Annual Basic Quota','Number of jonier staff qualifying Annual promotion quota'];
const badgeColors=[['#14834b','Green'],['#2563eb','Blue'],['#ea580c','Orange'],['#9333ea','Purple'],['#dc2626','Red'],['#0891b2','Cyan'],['#ca8a04','Gold'],['#db2777','Pink'],['#475569','Slate'],['#0f766e','Teal']];
const badgeColorSelect=(isTarget=false,current='')=>select('color','Completion Tick Color',badgeColors.map(([v,n])=>{const used=!isTarget&&db.criteria.some(x=>x.color===v&&x.color!==current);return '<option value="'+v+'" '+(used?'disabled':'')+' '+(v===current?'selected':'')+'>'+n+(isTarget?' ✔':' ✔*')+(used?' (used)':'')+'</option>'}).join(''));
const tickHTML=(r,isTarget=false)=>`<span title="${esc(r.title||'Completed')}" style="color:${badgeColors.some(([c])=>c===r.color)?r.color:'#14834b'};font-weight:900;font-size:18px;margin-left:5px">${isTarget?'✔':'✔*'} </span>`;
const initial=()=>({tasks:[],staff:[],customers:[],policies:[],criteria:[],targets:[],cashbooks:[],transactions:[],files:[],movements:[],renewals:[],events:[],attachments:[],performanceEntries:[],dispatches:[],customLists:[],customRows:[],taskOccurrences:[],workflowLinks:[],customFieldDefs:[]});
const nxStored=nxAccount.read('records',{});

if (!nxStored || typeof nxStored!=='object' ||
    Array.isArray(nxStored))
  throw Error('Invalid account storage');

for(const key of Object.keys(initial())){
  if(Object.hasOwn(nxStored,key) &&
      !Array.isArray(nxStored[key]))
    throw Error('Invalid stored collection');
}

let db={...initial(),...nxStored};
const nxTaskBefore=new Map(
  db.tasks.map(t=>[t.id,JSON.stringify(t)])
);
let tile=6,tab=null,subtab='',selectedStaff='',selectedBook='',selectedClientStaff='';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const id=()=>crypto.randomUUID?crypto.randomUUID():'nx'+Date.now()+Math.random().toString(36).slice(2);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>nxOfficeDay(), money=n=>'Rs. '+(Number(n)||0).toLocaleString('en-PK',{maximumFractionDigits:2});
// Backfill completion dates for older records retained in the task archive.
function cleanupCompletedTasks(){
 let changed=false;for(const t of db.tasks){if(t.status==='Completed'&&!t.completedAt){t.completedAt=new Date().toISOString();changed=true;}}return changed;
}
function nxLocalDate(date=new Date()){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
const repeatWeekdayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function nxRepeatNext(date,unit,interval,weekdays=''){
 const d=new Date(date+'T12:00:00Z');if(!Number.isFinite(+d)||!Number.isInteger(interval)||interval<1||interval>365)throw Error('Invalid repeat schedule');
 if(unit==='weeks'&&weekdays){
  const selected=weekdays.split(',').map(Number);
  if(selected.some(day=>!Number.isInteger(day)||day<1||day>7))throw Error('Invalid repeat weekdays');
  const weekday=d.getUTCDay()||7;
  const later=selected.filter(day=>day>weekday);
  const offset=later.length?Math.min(...later)-weekday:interval*7-weekday+Math.min(...selected);
  d.setUTCDate(d.getUTCDate()+offset);
  return d.toISOString().slice(0,10);
 }
 if(unit==='days'||unit==='weeks')d.setUTCDate(d.getUTCDate()+interval*(unit==='weeks'?7:1));
 else if(unit==='months'||unit==='years'){const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+interval*(unit==='years'?12:1));const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));}else throw Error('Invalid repeat unit');
 return d.toISOString().slice(0,10);
}
function nxAdvanceRepeat(t,archive=null){const date=t.due||String(t.reminder||'').slice(0,10);if(!date)throw Error('Repeat requires a due date');const next=nxRepeatNext(date,t.repeatUnit,Number(t.repeatInterval),t.repeatWeekdays);
 let reminder='';
 if(t.reminder){
  const reminderDate=new Date(t.reminder.slice(0,10)+'T12:00:00Z');
  const delta=(Date.parse(next+'T12:00:00Z')-Date.parse(date+'T12:00:00Z'))/86400000;
  reminderDate.setUTCDate(reminderDate.getUTCDate()+delta);
  reminder=reminderDate.toISOString().slice(0,10)+t.reminder.slice(10);
 }
 const occurrence={due:date,completedAt:new Date().toISOString(),subtasks:(t.subtasks||[]).map(x=>({...x}))};
 const history=[...(t.repeatHistory||[]),occurrence];
 if(archive){
  archive(history);
  delete t.repeatHistory;
 }else t.repeatHistory=history;
 Object.assign(t,{due:next,reminder,status:'Planned',subtasks:(t.subtasks||[]).map(x=>({...x,done:false}))});
 delete t.completedAt;
}
function nxTaskHistory(task){
 const byDue=new Map((task.repeatHistory||[]).map(row=>[row.due,row]));
 for(const row of db.taskOccurrences)if(row.taskId===task.id)byDue.set(row.due,row);
 return [...byDue.values()].sort((a,b)=>String(b.due).localeCompare(String(a.due)));
}
function nxStoreTaskHistory(task,history){
 const existing=new Set(db.taskOccurrences.filter(row=>row.taskId===task.id).map(row=>row.due));
 for(const row of history){
  if(existing.has(row.due))continue;
  const key=task.id+'-'+row.due;
  db.taskOccurrences.push({...row,id:key.length<=100?key:id(),taskId:task.id});
  existing.add(row.due);
 }
}
function nxTaskUpcoming(t){if(!t.repeatUnit||t.repeatUnit==='none'||!t.due)return true;return t.due<=nxRepeatNext(nxLocalDate(),'months',1);}
let nxSaveSyncTimer,nxAttachmentUploading=0;
const nxSaveNotice=new Map();
function save(createdTaskId=null) {
  cleanupCompletedTasks();
  if(window.NexuraTeamAccess)for(const t of db.tasks)if(!t.staff)t.staff=get('customers',t.customer)?.staff||get('policies',t.policy)?.staff||window.NexuraTeamAccess.staffId;

  try {
    const previous=JSON.parse((nxAccount.cache||localStorage).getItem(KEY)||'{}');
    (nxAccount.cache||localStorage).setItem(KEY,JSON.stringify(db));
    try{window.NexuraRecordSync?.approveNew(previous,db);}catch(e){console.error('Sync approval:',e);}
    if(nxAccount.teamVersion){
     for(const [collection,records] of Object.entries(db)){
      if(!Array.isArray(records))continue;
      const prior=new Map((previous[collection]||[]).map(r=>[r.id,JSON.stringify(r)]));
      for(const r of records)if(prior.get(r.id)!==JSON.stringify(r))nxSaveNotice.set(collection+':'+r.id,{collection,id:r.id});
     }
    }
  }catch(error){
    alert('Local storage full. Export your backup.');
    return false;
  }

  window.NexuraLiveStatus?.pending();clearTimeout(nxSaveSyncTimer);nxSaveSyncTimer=setTimeout(()=>{const engine=window.NexuraRecordSync;if(engine?.hasDirtyRecords?.())engine.refresh();},120);
  if(!window.NexuraTasksSync?.queueTask)
    return true;

  let failures=0;
  const seen=new Set();

  for(const task of db.tasks){
    seen.add(task.id);

    const previous=nxTaskBefore.get(task.id);
    const current=JSON.stringify(task);

    if(previous===current) continue;

    if(window.NexuraTasksSync.queueTask(task,{
      previous:previous===undefined
        ? null : JSON.parse(previous),

      creating:previous===undefined

    })) nxTaskBefore.set(task.id,current);

    else failures++;
  }

  for(const id of nxTaskBefore.keys())
    if(!seen.has(id)) nxTaskBefore.delete(id);

  if(Object.keys(nxAccount.read('taskQueue',{})||{}).length)setTimeout(()=>window.NexuraTaskReview?.refresh(),0);
  if(failures)
    alert('Task synchronization needs review. Your entries are retained; check Records Sync.');

  return true;
}
if(cleanupCompletedTasks())save();
function nxDuplicateKey(collection,r){
  const normalize=value=>String(value??'').trim().toLowerCase().replace(/[\s-]/g,'');
  const key=({staff:'nationalId',customers:'nationalId',policies:'number',files:'number'})[collection];
  return key?normalize(r[key]):'';
}
function nxCheckDuplicate(collection,record,previous){
 const key=nxDuplicateKey(collection,record);
 if(!key||key===nxDuplicateKey(collection,previous||{}))return;
 if(db[collection].some(item=>!item.deletedAt&&item.id!==record.id&&nxDuplicateKey(collection,item)===key))
  throw Error(collection==='staff'?'This registration number is already assigned to another staff member.':'A record with this identifier already exists.');
}
function nxConfirmRepeatedEntry(collection,r){
 const keys=({
  tasks:['title','due','reminder','staff','customer'],cashbooks:['name'],
  transactions:['book','type','amount','date','personId','note'],
  criteria:['title','designation','year'],targets:['title','staff','designation','periodStart'],
  movements:['file','staff','action','date'],performanceEntries:['staff','kind','periodStart','cutoff']
 })[collection];
 if(!keys||!keys.some(key=>r[key]))return true;
 const equal=(a,b)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
 return !db[collection].some(item=>!item.deletedAt&&keys.every(key=>equal(item[key],r[key])))||
  confirm('A similar record already exists. Save this entry anyway?');
}
function add(collection, fields) {
  if(collection==='staff'&&!nxCanManageTeam())throw Error('Team changes require a manager.');if(collection==='criteria'&&!nxCanEditCriteria())throw Error('Unauthorized: Area Manager required.');if(collection==='targets'&&!nxCanEditTarget(null,fields.staff))throw Error('Unauthorized: target must belong to your own or downline profile.');
  if(window.NexuraTeamAccess&&['criteria','targets'].includes(collection))fields={...fields,areaId:window.NexuraTeamAccess.areaId,...(collection==='targets'?{targetOwner:window.NexuraTeamAccess.staffId,designation:get('staff',fields.staff)?.designation}: {})};
  const r = {
    id: id(),
    ...fields,
    createdAt: new Date().toISOString()
  };

  nxCheckDuplicate(collection,r);
  if(!nxConfirmRepeatedEntry(collection,r))throw Error('Duplicate entry not saved.');
  db[collection].push(r);
  if(!save(collection === 'tasks' ? r.id : null)){db[collection]=db[collection].filter(x=>x!==r);throw Error('Record was not saved. Free local storage and retry.');}

  nxShowSuccess('Saved');
  return r;
}
function update(collection, recordId, fields) {
  if(collection==='staff'&&window.NexuraTeamAccess?.staffId===recordId)throw Error('Unauthorized: your own staff identity is managed by your senior or Super Admin.');
  if(collection==='staff'&&!nxCanManageTeam())throw Error('Team changes require a manager.');if(collection==='criteria'&&!nxCanEditCriterion(get('criteria',recordId)))throw Error('Unauthorized: Area Manager required.');if(collection==='targets'&&!nxCanEditTarget(get('targets',recordId),fields.staff))throw Error('Unauthorized: target is read-only or outside your team.');
  const r = db[collection].find(x => x.id === recordId);

  if (r) {
    if(collection==='tasks')fields=nxRescheduleTask(r,fields);
    const snapshot={...r};
    const previous = r.status;
    const occurrenceCount=db.taskOccurrences.length;

    nxCheckDuplicate(collection,{...r,...fields},r);
    Object.assign(r, fields);

    if(collection==='tasks'&&r.status==='Completed'&&previous!=='Completed'&&r.repeatUnit&&r.repeatUnit!=='none'&&!r.repeatEnded){try{nxAdvanceRepeat(r,history=>nxStoreTaskHistory(r,history));}catch(e){db.taskOccurrences.length=occurrenceCount;for(const k of Object.keys(r))delete r[k];Object.assign(r,snapshot);throw e;}}
    if (collection === 'tasks' && previous !== r.status) {
      if (r.status === 'Completed') {
        r.completedAt = new Date().toISOString();
      } else {
        delete r.completedAt;
      }
    }

    if(!save()){db.taskOccurrences.length=occurrenceCount;for(const k of Object.keys(r))delete r[k];Object.assign(r,snapshot);throw Error('Changes were not saved. Retry after freeing storage.');}
    nxShowSuccess('Saved');
  }

  return r;
}
function get(c,i){return db[c].find(x=>x.id===i)}
function staffName(i){const r=get('staff',i);return r?`${r.name} (${r.code})`:'—'}
function clientName(i){return get('customers',i)?.name||'—'}
function option(value,label){return `<option value="${esc(value)}">${esc(label)}</option>`}
function staffOptions(filter=()=>true){return option('','Select staff')+db.staff.filter(person=>!person.deletedAt&&!person.archivedAt&&filter(person)).sort((a,b)=>Number(a.code)-Number(b.code)).map(s=>option(s.id,`${s.name} (${s.code}) · ${s.designation}`)).join('')}
function clientOptions(){return option('','Select customer')+db.customers.filter(c=>!c.deletedAt).map(c=>option(c.id,`${c.name} · ${c.phone||''}`)).join('')}
function nxAppText(text){return typeof nxUi==='function'?nxUi(text):text;}
function field(name,label,type='text',extra=''){const tel=type==='tel'?' inputmode="tel" pattern="\\+[1-9][0-9]{7,14}" title="Use international WhatsApp format, e.g. +923001234567" placeholder="+923001234567"':'';return `<div><label>${esc(nxAppText(label))}</label><input name="${esc(name)}" type="${type}" ${extra}${tel}></div>`}
function select(name,label,options,extra=''){return `<div><label>${esc(nxAppText(label))}</label><select name="${esc(name)}" ${extra}>${options}</select></div>`}
function note(name='note',label='NOTE'){return `<div class="wide"><label>${esc(nxAppText(label))}</label><textarea name="${esc(name)}" rows="2"></textarea></div>`}
function formData(f){return Object.fromEntries(new FormData(f).entries())}
// Binary attachments are stored in this browser's IndexedDB, not localStorage.
const fileDB=()=>new Promise((resolve,reject)=>{const req=indexedDB.open(nxAccount.attachmentDBName,1);req.onupgradeneeded=()=>req.result.createObjectStore('blobs',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
async function fileOperation(mode,id,record){const dbx=await fileDB();return new Promise((resolve,reject)=>{const tx=dbx.transaction('blobs',mode);const store=tx.objectStore('blobs');const req=mode==='readonly'?store.get(id):record===null?store.delete(id):store.put(record);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.oncomplete=()=>dbx.close()})}
async function readAttachment(fid){if(!fid)return null;const remote=await window.NexuraCloudFiles?.download(fid);if(remote||nxAccount.teamVersion)return remote||null;return (await fileOperation('readonly',fid))||null}
async function removeAttachment(fid){if(fid)await fileOperation('readwrite',fid,null)}

// NEXURA+ Security Patch 02
async function attachmentType(file) {
  if (!file || !file.size || file.size > 50 * 1024 * 1024)
    return null;

  const b = new Uint8Array(
    await file.slice(0, 16).arrayBuffer()
  );
  const starts = (...bytes) =>
    bytes.every((v,i) => b[i] === v);
  const text = (a,z) =>
    String.fromCharCode(...b.slice(a,z));

  let type = null;

  if (text(0,5) === '%PDF-')
    type = 'application/pdf';
  else if (starts(255,216,255))
    type = 'image/jpeg';
  else if (starts(137,80,78,71,13,10,26,10))
    type = 'image/png';
  else if (text(0,6) === 'GIF87a' ||
           text(0,6) === 'GIF89a')
    type = 'image/gif';
  else if (text(0,4) === 'RIFF' &&
           text(8,12) === 'WEBP')
    type = 'image/webp';

  const declared = (file.type || '').toLowerCase();
  if (declared && declared !== 'application/octet-stream'
      && declared !== type) return null;

  return type;
}

async function attachmentAllowed(file, collection) {
  if (!file) return true;
  if(!navigator.onLine){alert('Connect to the internet to upload the attachment to the database.');return false;}
  if(nxAccount.teamVersion&&file.size>20*1024*1024){alert('Shared attachments must be 20 MB or smaller.');return false;}
  const type = await attachmentType(file);
  if (!type || (collection === 'staff' &&
                type !== 'application/pdf')) {
    alert('Unsupported or invalid file. Maximum size: 50 MB. Staff: PDF only. Other records: PDF, JPEG, PNG, GIF or WebP.');
    return false;
  }
  return true;
}

function attachmentControls(record,kind){const name=record.attachmentName||record.attachment||'';return `<div class="wide"><label>Attachment ${kind==='staff'?'(PDF only)':'(PDF or image)'}</label><input type="file" id="recordFile" accept="${kind==='staff'?'.pdf,application/pdf':'.pdf,application/pdf,image/jpeg,image/png,image/gif,image/webp'}"><div class="muted" style="margin:7px 0">Existing: ${esc(name||'None')} · Files are uploaded privately to D1 while online.</div>${record.attachmentId?`<div class="row start"><button type="button" class="secondary small" data-file-action="preview">Preview</button><button type="button" class="secondary small" data-file-action="download">Download</button><button type="button" class="secondary small" data-file-action="share">Share</button>${nxAccount.teamVersion?'':'<button type="button" class="secondary small" data-file-action="delete">Delete</button>'}</div>`:''}<small class="muted">To replace, browse for a new file and save the record. The previous attachment stays unchanged if the upload fails.</small></div>`}
function attachFileButtons(collection,recordId){document.querySelectorAll('[data-file-action]').forEach(b=>b.onclick=async()=>{const record=get(collection,recordId);if(!record?.attachmentId){alert('Save the record first.');return}const action=b.dataset.fileAction;const printWindow=action==='print'?window.open('','_blank'):null;try{if(action==='print'&&!printWindow)throw Error('Allow popups to print this attachment.');if(action==='delete'){if(nxAccount.teamVersion){alert('Shared attachment removal requires Super Admin.');return;}if(['customers','transactions','policies','performanceEntries','renewals','events'].includes(collection)){alert('Attachments on business records are protected.');return;}if(!await nxSafeDelete(collection,record,'Detach this attachment from the record? Its cloud copy will be retained.'))return;update(collection,recordId,{attachmentId:'',attachmentName:'',attachment:''});if(collection==='tasks')taskView(recordId);else if(collection==='customers')clientProfile(recordId);else if(collection==='files')fileForm(recordId);else if(collection==='transactions')transactionDetails(recordId);else staffProfile(recordId);return}const data=await readAttachment(record.attachmentId);if(!data?.blob){printWindow?.close();alert('Attachment not available locally or in the cloud. Open the original device or upload the file again.');return}const type=await attachmentType(data.blob);
if(!type){printWindow?.close();alert('Unsafe or unsupported attachment. Replace it with a supported file.');return}
const blob=data.blob.slice(0,data.blob.size,type);
if(action==='share'){const file=new File([blob],data.name,{type});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:data.name})}else{alert('Direct file sharing is unavailable in this browser. Download the file, then share it manually.')}return}const url=URL.createObjectURL(blob);
if(action==='print'){
 printWindow.opener=null;printWindow.document.title=data.name;
 const media=printWindow.document.createElement(type==='application/pdf'?'iframe':'img');
 media.style.cssText=type==='application/pdf'?'width:100%;height:90vh;border:0':'display:block;max-width:100%;max-height:95vh;margin:auto';
 if(type==='application/pdf'){
  const button=printWindow.document.createElement('button');
  button.textContent='Print PDF';button.onclick=()=>{try{media.contentWindow.print();}catch{printWindow.print();}};
  printWindow.document.body.append(button);
 }else media.onload=()=>printWindow.print();
 media.src=url;printWindow.document.body.append(media);
 printWindow.addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});
 return;
}
if(action==='preview'){const a=document.createElement('a');
a.href=url;
a.target='_blank';
a.rel='noopener noreferrer';
a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}else{const a=document.createElement('a');a.href=url;a.download=data.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}}catch(e){printWindow?.close();if(e.name!=='AbortError')alert('Attachment error: '+e.message)}})}
// Parent metadata is saved once. Attachments are uploaded directly to D1 and
// only confirmed after the cloud acknowledges the complete file and its link.
async function saveRecordAttachment(collection,recordId,file){
 if(!file)return true;
 const old=get(collection,recordId),form=$('#editForm');
 if(!old)return false;
 if(form)form.nxAttachmentRetry={collection,recordId};
 if(!await attachmentAllowed(file,collection))return false;
 const status=$('#nx-save-status'),button=form?.querySelector('[type=submit]');
 const previousLabel=button?.textContent;
 nxAttachmentUploading++;
 const progress=message=>{clearTimeout(nxSuccessTimer);if(status){status.textContent=message;status.hidden=false;}if(button)button.textContent=message;};
 try{
  const engine=collection==='tasks'?window.NexuraTaskReview:window.NexuraRecordSync;
  if(!engine||!window.NexuraCloudFiles)throw Error('Database connection unavailable.');
  progress('Uploading to database…');
  if(nxAccount.teamVersion&&!await engine.waitForRecord(collection,recordId))throw Error('Record is not yet confirmed in D1. Retry the attachment when connected.');
  const safeFile=new File([file],file.name,{type:await attachmentType(file)});
  const prior=form?.nxUploadAttempt;const uploadId=prior?.file===file?prior.id:id();if(form)form.nxUploadAttempt={file,id:uploadId};
  const fid=await window.NexuraCloudFiles.uploadToRecord(safeFile,collection,recordId,(done,total)=>progress('Uploading to database… '+Math.round(done/total*100)+'%'),uploadId);
  if(!nxAccount.teamVersion){
   if(get(collection,recordId)?.attachmentId!==fid)update(collection,recordId,{attachmentId:fid,attachmentName:file.name,attachment:file.name});
   if(!await engine.waitForRecord(collection,recordId))throw Error('File uploaded, but its record link is pending. Retry to confirm.');
  }else{
   // Scoped upload endpoint atomically links the file to the saved record.
   void engine.refresh();
  }
  if(form)delete form.nxAttachmentRetry;
  nxSaveNotice.delete(collection+':'+recordId);
  if(status){status.textContent='✓ Saved';status.hidden=false;nxSuccessTimer=setTimeout(()=>{status.hidden=true;status.textContent='';},5500);}
  return true;
 }catch(e){if(status){status.hidden=true;status.textContent='';}alert('Attachment not confirmed: '+e.message+' The record details already saved are retained. Retry the attachment without creating another record.');return false;}
 finally{nxAttachmentUploading--;if(button)button.textContent=previousLabel;}
}

// Deliberate confirmation; never automatically deletes when the timer finishes.
async function nxSafeDelete(collection,record,message){
 if(!record||document.body.classList.contains('nx-session-locked'))return false;
 const baseline=JSON.stringify(record),deadline=Date.now()+5000;
 const dialog=document.createElement('dialog');dialog.className='nx-safe-delete';
 const heading=document.createElement('h2');heading.textContent='Confirm safe removal';
 const detail=document.createElement('p');detail.textContent=message;
 const notice=document.createElement('p');notice.setAttribute('role','status');
 const row=document.createElement('div');row.className='nx-safe-delete-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='Cancel';
 const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.disabled=true;
 row.append(cancel,remove);dialog.append(heading,detail,notice,row);document.body.append(dialog);
 return new Promise(resolve=>{
  let timer;const finish=approved=>{clearInterval(timer);dialog.close();dialog.remove();if(approved&&(document.body.classList.contains('nx-session-locked')||JSON.stringify(get(collection,record.id))!==baseline)){alert('Record changed while you were reviewing. Reopen it and review the latest version.');resolve(false);}else resolve(approved);};
  const tick=()=>{const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));remove.disabled=remaining>0;remove.textContent=remaining?'Remove ('+remaining+'s)':'Confirm removal';notice.textContent=remaining?'Review the record before continuing.':'You may now confirm or cancel.';};
  cancel.onclick=()=>finish(false);remove.onclick=()=>{if(Date.now()>=deadline)finish(true);};
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});tick();timer=setInterval(tick,200);dialog.showModal();cancel.focus();
 });
}

const nxCloseMarkup='<button type="button" class="secondary small nx-modal-close" id="closeModal" aria-label="Close">×</button>';
function nxProfileAdd(host,groups){
 const entries=groups.filter(([,actions])=>actions.length);
 if(!entries.length)return;
 const trigger=document.createElement('button');trigger.type='button';trigger.className='secondary nx-profile-add-trigger';
 trigger.innerHTML='<span class="nx-add-detail-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg></span> Add Details';
 trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
 const menu=document.createElement('dialog');menu.className='nx-profile-add-dialog';menu.setAttribute('aria-label','Add Details');
 const header=document.createElement('div');header.className='nx-profile-add-heading';
 const title=document.createElement('h2');title.textContent='Add Details';
 const close=document.createElement('button');close.type='button';close.className='secondary small';close.setAttribute('aria-label','Close Add Details');close.textContent='×';
 close.onclick=()=>menu.close();header.append(title,close);menu.append(header);
 for(const [name,actions] of entries){
  const module=document.createElement('details');module.className='nx-profile-add-group';
  const heading=document.createElement('summary');heading.textContent=name;module.append(heading);
  for(const [label,action] of actions){
   const button=document.createElement('button');button.type='button';button.className='secondary';
   button.textContent=label;button.onclick=()=>{menu.close();if(!document.body.classList.contains('nx-session-locked'))action();};module.append(button);
  }
  menu.append(module);
 }
 menu.addEventListener('close',()=>trigger.setAttribute('aria-expanded','false'));
 trigger.onclick=()=>{if(document.body.classList.contains('nx-session-locked')||menu.open)return;menu.showModal();trigger.setAttribute('aria-expanded','true');close.focus({preventScroll:true});};
 host.append(trigger,menu);
}
function nxProfileRecords(section,count){
 const host=document.createElement('div');
 if(count>5)host.className='nx-profile-history';
 section.append(host);
 return host;
}
function nxRecentRecords(rows){
 return [...rows].reverse().sort((a,b)=>String(b.createdAt||b.date||b.cutoff||b.due||b.appointment||'').localeCompare(String(a.createdAt||a.date||a.cutoff||a.due||a.appointment||'')));
}
let nxSuccessTimer, nxNoticeJob=false, nxNoticeMessage='';
function nxToast(message,success=true,timeout=5500){
 if(nxAttachmentUploading)return;
 const status=document.getElementById('nx-save-status');if(!status)return;
 clearTimeout(nxSuccessTimer);status.textContent=(success?'✓ ':'')+message;status.hidden=false;
 if(timeout)nxSuccessTimer=setTimeout(()=>{status.hidden=true;status.textContent='';},timeout);
}
function nxShowSuccess(message){
 if($('#modal:not(.hidden) #editForm')?.querySelector('#recordFile')?.files?.length&&window.NexuraWorkspaceGuard?.busy($('#editForm')))return;
 // Team records use a volatile cache. Confirm their D1 revisions before
 // showing a success message; ordinary owner records remain durable locally.
 if(nxAccount.teamVersion&&(nxSaveNotice.size||nxNoticeJob)&&/saved|submitted|assigned|updated|detached|removed|issued/i.test(message)){
  nxNoticeMessage=message;if(!nxNoticeJob)void nxConfirmSaveNotice();return;
 }
 nxToast(message);
}
async function nxConfirmSaveNotice(){
 nxNoticeJob=true;nxToast('Saving…',false,0);
 const deadline=Date.now()+30000;
 try{
  while(Date.now()<deadline&&navigator.onLine&&!document.body.classList.contains('nx-session-locked')){
   for(const [key,{collection,id}] of nxSaveNotice){
    const engine=collection==='tasks'?window.NexuraTaskReview:window.NexuraRecordSync;
    if(engine?.isConfirmed?.(collection,id))nxSaveNotice.delete(key);
   }
   if(!nxSaveNotice.size){nxToast(nxNoticeMessage);return;}
   await new Promise(resolve=>setTimeout(resolve,150));
  }
  nxSaveNotice.clear();nxToast('Save pending — check Records Sync',false);
 }catch{nxSaveNotice.clear();nxToast('Save pending — check Records Sync',false);}
 finally{nxNoticeJob=false;}
}

function nxFileNumberScreen(fileId){
 const body=$('#modalBody');
 body.innerHTML=nxCloseMarkup+'<h2>File Number</h2><p id="nx-issued-file" role="status"></p>'+
  '<div id="nx-file-number-actions" hidden><label for="nx-issued-number">Official file number</label>'+
  '<input id="nx-issued-number" readonly><div class="row start"><button type="button" class="secondary" id="nx-copy-file-number">Copy Number</button>'+
  '<button type="button" class="primary" id="nx-open-issued-file">Open File</button></div></div>'+
  '<button type="button" class="secondary" id="nx-retry-file-number">Retry Sync</button>';
 $('#modal').classList.remove('hidden');
 $('#closeModal').onclick=closeModal;
 const status=$('#nx-issued-file'),retry=$('#nx-retry-file-number'),numberField=$('#nx-issued-number');
 let deadline=0,timer;
 function show(){
  if(!status.isConnected)return;
  const file=get('files',fileId);
  if(file?.number&&!file.numberPending){
   status.className='nx-save-confirmation';status.textContent='File Number Issued';
   numberField.value=file.number;$('#nx-file-number-actions').hidden=false;retry.hidden=true;return;
  }
  retry.hidden=Date.now()<deadline;
  status.textContent=retry.hidden?'Record saved. Waiting for the official file number…':'Saved. Official file number pending.';
  if(!retry.hidden)return;
  timer=setTimeout(show,500);
 }
 retry.onclick=()=>{clearTimeout(timer);deadline=Date.now()+18000;window.NexuraRecordSync?.refresh();show();};
 $('#nx-open-issued-file').onclick=()=>fileForm(fileId);
 $('#nx-copy-file-number').onclick=async()=>{
  try{await navigator.clipboard.writeText(numberField.value);nxShowSuccess('File number copied.');}
  catch{numberField.focus();numberField.select();}
 };
 retry.click();
}
function nxCustomModal(kind,record,title,html,onSubmit){return modal(title,html,onSubmit,{kind,record});}
function modal(title,html,onSubmit,customContext){
 $('#modalBody').innerHTML=`${nxCloseMarkup}<h2>${esc(nxAppText(title))}</h2><form id="editForm">${html}<div class="row start"><button class="primary" type="submit">Save</button></div></form>`;
 $('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;
 const form=$('#editForm');
 const baseline=customContext?.record?.id&&Array.isArray(db[customContext.kind])?JSON.stringify(get(customContext.kind,customContext.record.id)):null;
 if(customContext)window.NexuraCustomFields?.mount(form,customContext.kind,customContext.record);window.NexuraWorkspaceGuard?.track(form);
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('[type=submit]');
  if(!button||button.disabled)return;
  button.disabled=true;window.NexuraWorkspaceGuard?.saving(form,true);
  try{if(form.nxAttachmentRetry){const {collection,recordId}=form.nxAttachmentRetry;const file=form.querySelector('#recordFile')?.files?.[0];if(!file){alert('Choose the attachment again. The record already exists.');return;}if(await saveRecordAttachment(collection,recordId,file)){window.NexuraWorkspaceGuard?.clean(form);closeModal();render();nxShowSuccess('Saved');}return;}if(baseline!=null&&JSON.stringify(get(customContext.kind,customContext.record.id))!==baseline){alert('This record was updated by another user. Your entries are still in this form. Copy any unsaved changes, then reopen the latest record.');return;}const data=formData(form);window.NexuraCustomFields?.collect(form,data);if(await onSubmit(data,form)!==false){
   window.NexuraWorkspaceGuard?.clean(form);closeModal();render();
   if(!form.hasAttribute('data-no-save-shortcut')&&!/^(proceed next|open record|print|view quotation)/i.test(button.textContent.trim()))nxShowSuccess(/^submit/i.test(button.textContent.trim())||data.status==='Submitted'||title.startsWith('Add Submission')?'Submitted':'Saved');
  }}catch(err){alert(nxAppText('Save failed')+': '+nxAppText(err.message))}
  finally{button.disabled=false;window.NexuraWorkspaceGuard?.saving(form,false);}
 };
}

const nxModalBody=$('#modalBody');
if(nxModalBody)new MutationObserver(()=>{
 const close=nxModalBody.querySelector('#closeModal:not(.nx-modal-close)');
 if(!close)return;
 close.setAttribute('aria-label',close.textContent.trim()||'Close');
 close.classList.add('nx-modal-close');close.textContent='×';
}).observe(nxModalBody,{childList:true,subtree:true});
function closeModal(){if(window.NexuraClientProfile?.returnToClient())return;if(window.NexuraStaffProfile?.returnToStaff())return;$('#modal').classList.add('hidden')}
function table(headers,records,renderRow){return `<div class="scroll"><table><thead><tr>${headers.map(h=>`<th data-nx-column="${esc(h)}">${esc(nxAppText(h))}</th>`).join('')}</tr></thead><tbody>${records.length?records.map(renderRow).join(''):`<tr><td colspan="${headers.length}" class="empty">${esc(nxAppText('No records yet'))}</td></tr>`}</tbody></table></div>`}

// NEXURA+ Security Patch 04
function nxCsvCell(value) {
  let text = String(value ?? '');
  const normalized = text.normalize('NFKC');

  const risky =
    /^[\x00-\x1F]/.test(normalized) ||
    /^[=+\-@]/.test(normalized.trimStart());

  if (risky && !(typeof value === 'number' &&
                 Number.isFinite(value))) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g,'""') + '"';
}

function nxReportFilename(label,subject=''){const date=nxOfficeDay();const clean=x=>String(x||'').normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,65);return [clean(window.NexuraReportIdentity?.get()?.office)||'NEXURA+',clean(label)||'Report',clean(subject),date].filter(Boolean).join(' - ');}
function csv(name,head,rows){const q=nxCsvCell;download(nxReportFilename(name.replace(/^nexura-/i,'').replace(/-/g,' '),rows.length===1?rows[0][0]:'')+'.csv','\ufeff'+[head,...rows.map(row=>row.map((value,i)=>typeof value==='number'?value:nxReportDisplay(value,head[i])))].map(a=>a.map(q).join(',')).join('\r\n'),'text/csv')}
function download(name,content,type){const u=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function nxFormatDateTime(value = new Date()) {
  return nxDateDisplay(value) || '—';
}

function nxReportMetadata(identity, date) {
  return [identity.office||'NEXURA+','Generated by: '+(identity.name||'N/A'),date].join('  |  ');
}

function nxReportCellHtml(value, completedLines){
  return String(value).split('\n').map((line,index)=>completedLines?.[index]?'<s>'+esc(line)+'</s>':esc(line)).join('\n');
}
function pdf(title, headers, rows, {orientation, caption, completedLines, preserveBlanks=false} = {}) {
  const w = window.open("", "_blank");

  if (!w) {
    alert("Allow popups to print or save as PDF");
    return;
  }

  w.opener = null;
  const printedOn = nxFormatDateTime();

  const safeTitle = esc(nxAppText(title));
  const identity=window.NexuraReportIdentity?.get()||{};
  rows=rows.map(row=>row.map((value,i)=>{const text=nxReportDisplay(value,headers[i]);return preserveBlanks||/\bnotes?\b/i.test(headers[i])?text:/^\s*(?:—|–|-)?\s*$/.test(text)?"N/A":text;}));

  const reportTable = rows.length===1&&!preserveBlanks?table(["Field","Details"],headers.map((h,i)=>[h,rows[0][i],completedLines?.[0]?.[i]]),r=>`<tr><th>${esc(nxAppText(r[0]))}</th><td dir="auto">${nxReportCellHtml(r[1],r[2])}</td></tr>`):table(
    headers.map(nxAppText),
    rows,
    (r,index) => "<tr>" +
      r.map((x,column) => `<td dir="auto">${nxReportCellHtml(x,completedLines?.[index]?.[column])}</td>`).join("") +
      "</tr>"
  );

  w.document.write(`
    <!doctype html>
    <html lang="${document.documentElement.lang==='ur'?'ur':'en'}" dir="${document.documentElement.dir==='rtl'?'rtl':'ltr'}">
    <head>
      <meta charset="utf-8">
      <title>${esc(nxReportFilename(title,rows.length===1?rows[0][0]:''))}</title>
      <style>
        body {
          font: 12px Arial, sans-serif;
          margin: 15px;
          color: #172a43;
        }

        .report-header {
          border-bottom: 2px solid #173b67;
          padding-bottom: 12px;
          margin-bottom: 18px;
        }

        .report-header h2 {
          margin: 0 0 8px;
        }

        .report-meta {font-size:11px;line-height:1.45;overflow-wrap:anywhere}

        table {
          width: 100%;
          border-collapse: collapse;
        }

        td, th {
          border: 1px solid #bbb;
          padding: 4px;
          text-align: start;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;
        }
        ${preserveBlanks?'tbody td{height:22px}':''}
        thead{display:table-header-group}tr{break-inside:avoid}
        footer{text-align:center;margin-top:12px;font-size:11px}
        @page {
          size: A4 ${orientation||(rows.length===1?'portrait':'landscape')};
          margin: 8mm;
        }
      </style>
    </head>
    <body>
      <div class="report-header">
        <h2 dir="auto">${esc(identity.office||"NEXURA+")}</h2><h3 dir="auto">${safeTitle}</h3>
        <div class="report-meta">${esc(nxReportMetadata(identity,printedOn))}</div>
      </div>
      ${reportTable}
      ${caption?`<p>${esc(caption)}</p>`: ''}
      <footer><strong>NEXURA+</strong><br><small>Tech That Works Your Way</small></footer>
    </body>
    </html>
  `);

  w.document.close();
  setTimeout(() => w.print(), 350);
}
function actions(name,headers,records){return `<button class="secondary small" data-export="${name}">CSV</button> <button class="secondary small" data-print="${name}">PDF</button>`}
function bindExports(name,head,rows){$$(`[data-export="${name}"]`).forEach(b=>b.onclick=()=>csv('nexura-'+name,head,rows));$$(`[data-print="${name}"]`).forEach(b=>b.onclick=()=>pdf(name,head,rows))}
// Keep route keys separate from visible labels (including Staff Listing's empty route).
function nxFunctionTiles(items,selected,attribute='tab',nested=false){
 const entries=items.map(item=>Array.isArray(item)?item:[item,item]);
 const current=entries.find(([value])=>value===selected);
 const buttons=entries.map(([value,label])=>{
  const active=value===selected;
  const warning=attribute==='tab'&&tile===6&&value==="To-Do's"?'<span class="nx-todo-warning" aria-hidden="true">⚠️</span>':'';
  return `<button type="button" class="nx-function-tile${active?' active':''}" data-${attribute}="${esc(value)}" aria-pressed="${active}">${warning}<span class="nx-function-label">${esc(nxAppText(label))}</span></button>`;
 }).join('');
 const headingTag=nested?'h4':'h3';
 return `<div class="tabs nx-function-tiles${nested?' nx-function-tiles-nested':''}" role="group" aria-label="${esc(nxAppText(nested?'Sub-functions':'Module functions'))}">${buttons}</div>`+
  (current?`<${headingTag} class="nx-function-heading${nested?' nx-function-heading-nested':''}" data-nx-current-section>${esc(nxAppText(current[1]))}</${headingTag}>`:'');
}
function tabs(names){return nxFunctionTiles(names,tab);}
function nxFocusFunctionTile(attribute,value){$$('[data-'+attribute+']').find(button=>button.getAttribute('data-'+attribute)===value)?.focus({preventScroll:true});}
function nxRouteChange(go){
 const guard=typeof window!=='undefined'?window.NexuraWorkspaceGuard:null,scope=guard?document.querySelector('[data-nx-guard]'):null;
 if(!scope||scope.offsetParent===null||(!guard?.dirty(scope)&&!guard?.busy(scope))){go();return;}
 const button=scope.querySelector('[data-nx-inline-save]');
 const save=button?()=>button.click():scope.matches('form')?guard.saveForm(scope):null;
 guard.request(scope,go,save?()=>{save();if(!guard.busy(scope)&&!guard.dirty(scope))go();}:null);
}
function bindTabs(){
 $$('[data-tab]').forEach(b=>b.onclick=()=>{
  const next=b.dataset.tab;
  if(tile===5&&next==='User Management'&&document.body.dataset.nxRole!=='super_admin'){alert('Unauthorized: only Super Admin may manage accounts.');return;}
  nxRouteChange(()=>{tab=tab===next?null:next;subtab=tile===6&&tab==="To-Do's"?'today':'';if(tile===3)selectedBook='';render();nxFocusFunctionTile('tab',next);
   if(tile===6&&tab==='Premium Calculator')window.NexuraClientProfile?.premiumCalculator();
   if(tile===5&&tab==='D1 Storage')$('#nx-storage-check')?.click();});
 });
 $$('[data-todo-view]').forEach(b=>b.onclick=()=>{const next=b.dataset.todoView;subtab=next;render();nxFocusFunctionTile('todo-view',next);});
 $$('[data-dashboard-view]').forEach(b=>b.onclick=()=>{const next=b.dataset.dashboardView;subtab=subtab===next?'':next;render();nxFocusFunctionTile('dashboard-view',next);});
}
// Keep creation controls with the currently selected function, not the module title.
function nxPlaceSectionActions(content,actions){
 if(!actions)return {content,remaining:''};
 const headings=[...content.matchAll(/<h([34]) class="nx-function-heading[^"]*" data-nx-current-section>[^<]*<\/h\1>/g)];
 const current=headings.at(-1);
 if(!current)return {content,remaining:actions};
 const heading=current[0],start=current.index;
 return {content:content.slice(0,start)+'<div class="nx-section-toolbar">'+heading+'<div class="nx-section-actions">'+actions+'</div></div>'+content.slice(start+heading.length),remaining:''};
}
function main(title,actions='',content=''){
 const view=nxPlaceSectionActions(content,actions);
 return `<div class="row nx-module-header"><h2>${esc(nxAppText(title))}</h2><div class="row start">${view.remaining}</div></div>${view.content}`;
}
function render(){
 window.NexuraWorkPerf?.consumed();
 if(document.body.dataset.nxRole==='unlinked'){
  tile=6;tab='Dashboard';$('#nav').innerHTML='';$('#app').innerHTML='<section class="panel"><h2>Account authorization required</h2><p>Super Admin must link your Google email to your active staff code or Registration / National ID before you can access team records.</p></section>';return;
 }
 if(document.body.dataset.nxRole==='viewer'){
  tile=6;tab='Office Assignments';
  $('#nav').innerHTML='';
  $('#app').innerHTML='<section class="panel"><h2>Office Assignments</h2><div id="nx-office-inbox">Loading assigned tasks and dispatches…</div></section>';
  return;
 }
 if(document.body.dataset.nxRole==='staff'&&tile===1||!['admin','super_admin'].includes(document.body.dataset.nxRole)&&tile===5){tile=6;tab=null;subtab='';}
 if(tile===6&&tab==='Reports'){tab='Dashboard';subtab='Reports';}
 $('#nav').innerHTML=['Dashboard',...tiles.slice(0,5),'Admin Tools'].map((t,j)=>{const i=j===0?6:j-1;return `<button ${i===5?'data-dashboard-admin':''} class="${(tile===i)?'active':''}" data-tile="${i}">${esc(nxAppText(t))}</button>`}).join('');$$('[data-tile]').forEach(b=>b.onclick=()=>{const next=Number(b.dataset.tile);if(next===5&&!['admin','super_admin'].includes(document.body.dataset.nxRole)||next===1&&document.body.dataset.nxRole==='staff'){alert('Unauthorized: this section is not allowed for your account.');return;}nxRouteChange(()=>{tile=next;selectedBook='';tab=null;subtab='';window.NexuraOfficeTools?.restoreRoute();render()})});const app=$('#app');window.NexuraDashboard?.park();app.innerHTML=tab===null?nxCollapsedModule():[diary,staff,customers,finance,files,adminTile,dashboardTile][tile]();bindTabs();bindGlobal();window.NexuraDashboard?.place();window.NexuraGuests?.refresh();}
function nxRecordAttachmentForm(collection,recordId){
 const record=get(collection,recordId);if(!record||record.deletedAt||record.archivedAt){alert('Record unavailable');return;}
 modal('Attachments',attachmentControls(record,collection),async()=>{const file=$('#recordFile')?.files?.[0];if(!file){alert('Choose a file first.');return false;}return await saveRecordAttachment(collection,recordId,file);});
 attachFileButtons(collection,recordId);
}
function dashboardAdminButton(){return '<button class="secondary" type="button" data-dashboard-admin>Admin Tools</button>'}
function nxDashboardTiles(){return ['Dashboard','Premium Calculator',"To-Do's",'Office Assignments',...(['super_admin','admin','manager','staff'].includes(document.body.dataset.nxRole)?['Guest Visitors']:[])];}
function nxAdminTiles(){return ['Workspace Backup','Promotion Review','Criteria Verification + Diary','User Management','Custom Fields & Form Designer','Language Settings',...(document.body.dataset.nxRole==='super_admin'?['D1 Storage']:[])];}
function nxCollapsedModule(){
 const groups=[
 ['Diary / Tasks','Premium Reminders','Archived Tasks'],
 [['','Staff Listing'],'Hierarchy / Transfers','Targets / Performance / Criteria','Attendance and Leaves'],
 [...new Set(stages),'Proposal Dashboard','Case Tracking'],
 ['Overview','Cashbooks','Receivables','Payables','Budgets','Recurring Transactions','Finance Audit','Payment Reminder','Transfers','Reconciliation'],
 ['File Records','Archived Files','Head Office Dispatch','Custom Lists','Reference Library'],
 nxAdminTiles(),nxDashboardTiles()];
 return `<div class="row"><h2>${esc(nxAppText(tile===6?'Dashboard':tile===5?'Admin Tools':tiles[tile]))}</h2></div>`+tabs(groups[tile]);
}
function dashboardTabs(){return tabs(nxDashboardTiles());}
function dashboardTile(){
 const nav=dashboardTabs();
 if(tab==='Premium Calculator')return main('Dashboard','',nav+'<button type="button" class="primary" id="nx-premium-calculator">Open Premium Calculator</button>');
 if(tab==='Office Assignments')return main('Dashboard','',nav+'<div id="nx-office-inbox" class="panel">Loading office assignments…</div>');
 if(tab==='Guest Visitors'&&['super_admin','admin','manager','staff'].includes(document.body.dataset.nxRole))return main('Dashboard','',nav+'<div id="nx-guest-inbox">Loading guest responses...</div>');
 if(tab==="To-Do's")return dashboardTodos();
 const launches='<div class="nx-function-tiles nx-function-launches">'+
  '<button type="button" class="nx-function-tile'+(subtab==='Reports'?' active':'')+'" data-dashboard-view="Reports" aria-pressed="'+(subtab==='Reports')+'"><span class="nx-function-label">'+esc(nxAppText('Reports'))+'</span></button>'+
  (window.NexuraTeamAccess?.staffId?' <button type="button" class="nx-function-tile" id="nx-my-performance">My Performance / Code Expiry</button> <button type="button" class="nx-function-tile" id="nx-criteria-targets">Criteria &amp; Targets</button> <button type="button" class="nx-function-tile" id="nx-own-backup">Workspace Backup</button>':'')+'</div>';
 return main('Dashboard','',nav+launches+(subtab==='Reports'?'<h4 class="nx-function-heading nx-function-heading-nested" data-nx-current-section>'+esc(nxAppText('Reports'))+'</h4><div id="nx-report-inbox"></div>':`<button type="button" class="secondary" id="nx-guest-notice" hidden></button><div id="nx-dashboard-sync"></div><section class="panel" id="nx-global-search"></section><div class="stats">${[['Tasks',db.tasks.length],['Staff',db.staff.length],['Customers',db.customers.filter(client=>!client.deletedAt).length],['Policies',db.policies.length],['Cashbooks',db.cashbooks.filter(book=>!book.deletedAt).length],['Files',db.files.filter(f=>!f.deletedAt).length]].map(([name,count])=>`<div class="stat"><span>${name}</span><strong>${count}</strong></div>`).join('')}</div><section class="panel" id="nx-manual-entry" aria-label="User manual"></section>`));
}
function nxMyPerformance(){
 const staff=get('staff',window.NexuraTeamAccess?.staffId);
 if(!staff){alert('Your profile is loading from D1. Please retry after synchronization.');return;}
 if(document.body.dataset.nxRole!=='staff'){staffProfile(staff.id);return;}
 const qualification=staffQualification(staff),q=qualification.ach,engine=window.NexuraTeamPerformance.create(db);
 $('#modalBody').innerHTML=nxCloseMarkup+'<h2>My Performance / Code Expiry</h2><p>'+esc(staff.name)+' · '+esc(staff.code)+'</p>'+window.NexuraStaffProfile.currentYearMarkup(staff,engine)+'<h3>All Recorded Performance (all years)</h3>'+table(['Metric','Value'],[['Code expiry',staff.expiryDate||'Not recorded'],['Fresh / FYP',money(q.fresh)],['Renewal',money(q.renewal)],['Number of Policies',q.nop],['Promotion criteria met',qualification.promotion.map(c=>c.title).join(' · ')||'None yet'],['Targets met',qualification.targets.map(t=>t.title).join(' · ')||'None yet']],row=>'<tr><td>'+esc(row[0])+'</td><td>'+esc(row[1])+'</td></tr>');
 const ruleRows=[];
 const rules=[...(db.criteria||[]).filter(r=>nxCriterionApplies(r,staff)&&r.designation===staff.designation).map(r=>[r,'Promotion']),...(db.targets||[]).filter(r=>nxCriterionApplies(r,staff)&&(r.staff===staff.id||!r.staff&&r.designation===staff.designation)).map(r=>[r,'Target'])];
 for(const [rule,type] of rules){
  const assessment=engine.assess(staff.id,rule,{asOf:now()});
  const labels={fresh:'FYP',renewal:'Renewal',nop:'NOP',persistency:'Persistency %',juniorsPromotion:'Junior promotions',juniorsBasic:'Junior basic quota',juniorsAnnual:'Junior annual quota',affiliationMonths:'Affiliation months'};
  for(const c of assessment.checks)ruleRows.push([type+' · '+rule.title,c.period,labels[c.metric],c.actual??'Not recorded',c.required,c.status]);
  for(const warning of assessment.warnings)ruleRows.push([type+' · '+rule.title,'—','Review',warning,'—','Needs review']);
  if(rule.regularPromotion||rule.fieldPromotion?.route){
   const preview=window.NexuraPromotionEngine?.preview(staff,rule,db.performanceEntries||[],now(),y=>engine.calculate(staff.id,{start:y+'-01-01',end:y+'-12-31'}));
   for(const check of preview?.checks||[])if(/FYP|Renewal premium/i.test(check.label)&&typeof check.required==='number')ruleRows.push([type+' · '+rule.title,'Official review',check.label,check.actual,check.required,'Provisional — verified evidence required']);
  }
 }
 if(ruleRows.length)$('#modalBody').insertAdjacentHTML('beforeend','<h3>Criteria &amp; target progress</h3>'+table(['Requirement','Period','Metric','Actual','Required','Status'],ruleRows,row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>'));
 $('#modalBody').insertAdjacentHTML('beforeend',nxReportingChannelMarkup(staff)+(window.NexuraCustomFields?.display('staff',staff)||''));
 $('#modalBody').insertAdjacentHTML('beforeend','<div class="row start"><button type="button" class="secondary" id="nx-own-attachments">My Attachments</button><button type="button" class="secondary" id="nx-own-criteria">Criteria &amp; Targets</button></div>');
 $('#nx-own-attachments').onclick=()=>nxRecordAttachmentForm('staff',staff.id);
 $('#nx-own-criteria').onclick=()=>nxOpenCriteriaTargets();
 $('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;
}
function dashboardTodos(){
 if(!subtab)subtab='today';
 const pending=subtab==='office-pending';
 const views=nxFunctionTiles([['today',"Today's To-Do's"],['office-pending',"Pending Office To-Do's"]],subtab,'todo-view',true);
 return main('Dashboard',pending?'':'<button class="primary" data-open-task="">+ Add Diary / Task</button>',
  dashboardTabs()+views+(pending?
   '<section class="panel" aria-labelledby="nx-pending-office-heading"><h3 id="nx-pending-office-heading">Pending Office To-Do’s</h3><div id="nx-pending-office-actions"></div></section>':
   taskPanel()));
}
function adminTile(){const names=nxAdminTiles();if(!names.includes(tab)){tab=null;return nxCollapsedModule();}if(!['super_admin','admin'].includes(document.body.dataset.nxRole)){alert('Unauthorized: Admin Tools require Area Manager or Super Admin.');return main('Admin Tools','','<p>Unauthorized.</p>');}if(tab==='User Management'&&document.body.dataset.nxRole!=='super_admin'){alert('Unauthorized: only Super Admin may manage accounts.');tab=null;return nxCollapsedModule();}const panels={
'Workspace Backup':`<div class="panel"><h3>Workspace Backup</h3><p class="muted">Import office records, promotion criteria or combined JSON here. Full workspace backup restoration requires separate confirmation.</p><div class="row start"><button class="secondary" onclick="document.querySelector('#backup').click()">Export Backup</button><button class="secondary" onclick="document.querySelector('#import').click()">Import Backup</button></div></div><div class="panel" id="nx-reset-panel" ${document.body.dataset.nxRole==='super_admin'?'':'hidden'}><h3>Reset All Business Data</h3><p class="muted">Permanently removes this account’s business records, tasks and attachments. Login and application settings remain available. Shared workspaces are protected.</p><button type="button" class="danger" id="nx-reset-start">Reset All Business Data</button></div>`,
'Promotion Review':'<div class="nx-function-tiles nx-function-launches"><button type="button" class="secondary" data-nx-tool="review">Individual Review</button><button type="button" class="secondary" data-nx-tool="team-review">Promotion Review By Team</button></div>',
'Criteria Verification + Diary':'',
'D1 Storage':'<section class="panel"><h3>D1 Database Storage</h3><p>Live database size and estimated remaining capacity on the Cloudflare Free plan.</p><button type="button" class="primary" id="nx-storage-check">Check Storage</button><div id="nx-storage-result" role="status"></div></section>',
'Custom Fields & Form Designer':'<section class="panel" id="nx-custom-field-designer"></section>',
'Language Settings':`<section class="panel"><h3>${esc(nxAppText('Language Settings'))}</h3><form id="nx-language-form">${select('language','Language Settings',option('en','English')+option('ur','اردو'))}</form></section>`,
'User Management':'<div class="panel"><h3>Account Management</h3><p class="muted">Super Admin links each Google account to a verified staff designation and its permitted team. Use Access Settings to set an office position, block access or archive an account.</p><div id="nx-account-management">Loading accounts…</div></div>'};return main('Admin Tools','',tabs(names)+panels[tab])}
function bindGlobal(){window.NexuraCustomFields?.renderDesigner();const storageButton=$('#nx-storage-check');if(storageButton)storageButton.onclick=async()=>{storageButton.disabled=true;const output=$('#nx-storage-result');try{const response=await fetch('/api/admin/storage',{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'Storage check failed');output.textContent=data.usedBytes===null?'Live size unavailable. Check Cloudflare Dashboard → D1 → nexura-db.':'Database used: '+(data.usedBytes/1e6).toFixed(2)+' MB. Estimated free-plan space remaining: '+(Math.max(0,data.freePlanDatabaseLimitBytes-data.usedBytes)/1e6).toFixed(2)+' MB.';}catch(e){output.textContent=e.message;}finally{storageButton.disabled=false;}};const backup=$('#nx-own-backup');if(backup)backup.onclick=()=>modal('My Workspace Backup',`<p>Only records available to your permitted team and personal task scope are included.</p><button type="button" class="secondary" onclick="document.querySelector('#backup').click()">Export Backup</button> <button type="button" class="secondary" onclick="document.querySelector('#import').click()">Import Backup</button>`,()=>false);const my=$('#nx-my-performance');if(my)my.onclick=nxMyPerformance;const ct=$('#nx-criteria-targets');if(ct)ct.onclick=()=>nxOpenCriteriaTargets();const calculator=$('#nx-premium-calculator');if(calculator)calculator.onclick=()=>window.NexuraClientProfile?.premiumCalculator(); $$('[data-open-task]').forEach(b=>b.onclick=()=>b.dataset.openTask?taskView(b.dataset.openTask):taskForm());$$('[data-open-staff]').forEach(b=>b.onclick=()=>staffForm(b.dataset.openStaff||''));$$('[data-open-customer]').forEach(b=>b.onclick=()=>customerForm(b.dataset.openCustomer||''));$$('[data-open-policy]').forEach(b=>b.onclick=()=>policyForm(b.dataset.openPolicy||''));$$('[data-open-file]').forEach(b=>b.onclick=()=>fileForm());$$('[data-staff-profile]').forEach(b=>b.onclick=()=>staffProfile(b.dataset.staffProfile));$$('[data-client-profile]').forEach(b=>b.onclick=()=>clientProfile(b.dataset.clientProfile))}
// Tile 1: diary, tasks and to-dos
function diary(){return main('Diary / Tasks','<button class="primary" data-open-task="">+ Add Diary / Task</button>',tabs(['Diary / Tasks','Premium Reminders','Archived Tasks'])+taskPanel())}
function taskPanel(){return `<div class="panel"><div class="row"><span class="muted">${tab==="To-Do's"?'Overdue, due today and active advance reminders':'Diary and planned tasks'}</span><span id="taskOpenCount">0 open</span>${tab==="Diary / Tasks"?'<button type="button" class="secondary small" id="nx-task-window">Show All</button>':''}</div><div class="row start"><label style="flex:1">Live Search <input id="taskSearch" type="search" placeholder="Live Search"></label></div><div class="row start"><button type="button" class="secondary small" id="taskCsv">Download CSV</button><button type="button" class="secondary small" id="taskPdf">PDF / Print</button><span id="taskCount"></span></div><div id="taskTable"></div></div>`}

function nxTaskDue(task){
 return task.due&&task.dueTime?task.due+'T'+task.dueTime:task.due||'';
}
function nxTaskStatus(task,today=now()){
 if(task.status==='Completed')return 'Completed';
 if(task.due&&task.due<today)return 'Overdue';
 if(task.due===today)return 'Due Today';
 if(task.premiumPolicyId)return 'Upcoming';
 return task.status==='In process'?'In process':'Planned';
}
function nxRescheduleTask(previous,fields){
 if(!previous?.due||!Object.hasOwn(fields,'due')||previous.due===fields.due)return fields;
 const next={...fields};
 if(fields.due>now()&&previous.due<now()&&previous.status!=='Completed'&&
    (!fields.status||previous.status===fields.status))next.status='Planned';
 if(previous.reminder&&(!Object.hasOwn(fields,'reminder')||fields.reminder===previous.reminder)){
  const timestamp=Date.parse(previous.reminder.length===10?previous.reminder+'T00:00Z':previous.reminder+'Z');
  const shift=Date.parse(fields.due+'T00:00Z')-Date.parse(previous.due+'T00:00Z');
  if(Number.isFinite(timestamp+shift)){
   next.reminder=new Date(timestamp+shift).toISOString().slice(0,previous.reminder.length);
  }
 }
 return next;
}
function taskTable(records){
 const editable=canEditWorkflow();
 const checkbox=(attrs,checked,label)=>`<input type="checkbox" ${attrs} ${checked?'checked':''} ${editable?'':'disabled'} aria-label="${esc(label)}">`;
 return nxExpandedTable(['Title','Subtasks','Reminder Date & Time','Due Date','Status','Assigned Staff / Phone','Actions'],records,task=>{
  const status=nxTaskStatus(task);
  const key=esc(task.id);
  const subtasks=(task.subtasks||[]).map((item,index)=>`<div class="task-check-row">${checkbox(`data-grid-task="${key}" data-grid-subtask="${index}"`,item.done,item.text)}<span class="${item.done?'task-done':''}">${esc(item.text)}</span></div>`).join('');
  return `<tr class="${task.status==='Completed'?'task-completed':task.due&&task.due<now()?'task-overdue':task.due===now()?'task-today':'task-upcoming'}">
   <td><div class="task-check-row">${task.premiumPolicyId?'':checkbox(`data-grid-task="${key}"`,task.status==='Completed',task.title)}<span class="${task.status==='Completed'?'task-done':''}">${esc(task.title)}</span></div></td>
   <td>${subtasks||'—'}</td><td>${esc(task.reminder||'—')}</td>
   <td>${esc(nxTaskDue(task)||'—')}</td><td>${esc(status)}</td>
   <td>${esc(staffName(task.staff))} ${esc(get('staff',task.staff)?.phone||'')}</td>
   <td>${task.premiumPolicyId?`<button type="button" class="secondary small" data-premium-view="${esc(task.premiumPolicyId)}">View</button>`:`<button type="button" class="secondary small" data-open-task="${key}">View</button>`}</td></tr>`;
 },nxPickColumns('tasks'));
}
function taskCheck(task,checked,index){
 if(!canEditWorkflow()||!task||task.deletedAt||task.expirySuperseded)return;
 if(index===undefined){
  update('tasks',task.id,{status:checked?'Completed':'In process',subtasks:checked?(task.subtasks||[]).map(item=>({...item,done:true})):task.subtasks});
 }else if(task.subtasks?.[index]){
  update('tasks',task.id,{subtasks:task.subtasks.map((item,i)=>i===index?{...item,done:checked}:item)});
 }
}
// Read-only task detail first; subtasks remain directly clickable without opening edit form.
function pinnedStaffIds(customer){
 return Array.isArray(customer?.pinnedStaffIds)?customer.pinnedStaffIds:[];
}
function canEditWorkflow(){
 return !document.body.classList.contains('nx-session-locked')&&
  ['admin','super_admin','editor','member','manager','staff'].includes(document.body.dataset.nxRole);
}
function setCustomerPin(customerId,staffId,pinned){
 const customer=get('customers',customerId);
 const staff=get('staff',staffId);
 if(!canEditWorkflow()||!customer||customer.deletedAt||!staff||staff.deletedAt)return false;
 const current=pinnedStaffIds(customer);
 if(current.includes(staffId)===pinned)return true;
 update('customers',customerId,{pinnedStaffIds:pinned?[...current,staffId]:current.filter(key=>key!==staffId)});
 return true;
}
function completePolicyStep(taskId,index,text,policy,kind,date){
 const task=get('tasks',taskId);
 const step=task?.subtasks?.[index];
 if(!canEditWorkflow()||!policy||policy.deletedAt||!step||step.text!==text||step.done||task.customer!==policy.customer||
    task.status==='Completed'||(task.repeatUnit&&task.repeatUnit!=='none'))return false;
 const subtasks=task.subtasks.map((item,i)=>i===index?{...item,done:true,policyId:policy.id,policyAction:kind,policyDate:date}:item);
 update('tasks',taskId,{subtasks});
 return true;
}
function choosePolicyStep(taskId){
 const task=get('tasks',taskId);
 const customer=get('customers',task?.customer);
 if(!canEditWorkflow()||!customer)return;
 const steps=task.subtasks.map((step,index)=>({step,index})).filter(({step})=>!step.done);
 const policies=db.policies.filter(p=>!p.deletedAt&&p.customer===customer.id);
 if(!steps.length)return;
 modal('Complete Policy Subtask',
  select('stepIndex','Subtask',steps.map(({step,index})=>option(index,step.text)).join(''),'required')+
  select('action','Policy action',option('issue','Issue New Policy')+option('link','Link Already Issued Policy')+option('revival','Confirm Policy Revival'))+
  select('policyId','Existing policy',option('','Select policy')+policies.map(p=>option(p.id,p.number)).join(''))+
  field('confirmedDate','Revival confirmation date','date'), d=>{
   const index=Number(d.stepIndex);
   const choice=steps.find(item=>item.index===index);
   if(!choice)return false;
   const complete=(policy,kind,date)=>completePolicyStep(taskId,index,choice.step.text,policy,kind,date);
   if(d.action==='issue'){
    if(!window.NexuraClientProfile)return false;
    if(!window.NexuraClientProfile.issue(customer,'',policy=>complete(policy,'issued',nxLocalDate())))alert('Policy issuance is unavailable. Check the customer’s assigned Sales Representative.');
    return false;
   }
   const policy=get('policies',d.policyId);
   if(!policy||(d.action==='revival'&&!d.confirmedDate)){alert('Select a policy and enter the revival date when applicable.');return false;}
   if(!complete(policy,d.action==='revival'?'revived':'issued',d.action==='revival'?d.confirmedDate:nxLocalDate())){
    alert('This subtask has changed. Open the task again.');
    return false;
   }
   return true;
  });
 const form=$('#editForm');
 const policy=form.elements.policyId,date=form.elements.confirmedDate;
 const showFields=()=>{
  policy.parentElement.hidden=form.elements.action.value==='issue';
  date.parentElement.hidden=form.elements.action.value!=='revival';
 };
 date.value=nxLocalDate();
 form.elements.action.onchange=showFields;
 showFields();
}
function taskView(recordId){
 const r=get('tasks',recordId);if(!r||r.deletedAt||document.body.classList.contains('nx-session-locked'))return;
 const editable=canEditWorkflow()&&!r.expirySuperseded;
 const canRemoveTask=t=>editable&&!t.expiryManaged&&!t.premiumPolicyId&&!t.policy&&!t.workflowSource&&!(t.subtasks||[]).some(x=>x.policyId)&&!nxTaskHistory(t).length&&!db.files.some(f=>!f.deletedAt&&f.taskId===t.id)&&!db.dispatches.some(d=>!d.deletedAt&&window.NexuraOfficeTools?.dispatchLinksTask(d,t.id));
 const sub=r.subtasks||[];
 const repeatHistory=nxTaskHistory(r);
 const customer=get('customers',r.customer);
 const pinAvailable=canEditWorkflow()&&customer&&get('staff',r.staff);
 const isPinned=pinnedStaffIds(customer).includes(r.staff);
 const linkedDispatches=db.dispatches.filter(d=>!d.deletedAt&&window.NexuraOfficeTools?.dispatchLinksTask(d,r.id));
 const rows=sub.length?sub.map((x,i)=>`<div class="task-check-row"><input type="checkbox" data-subcheck="${i}" aria-label="${esc(x.text)}" ${x.done?'checked':''}><span class="${x.done?'task-done':''}">${esc(x.text)}${x.policyId?' · '+esc((x.policyAction==='revived'?'Revived':'Issued')+' · '+(get('policies',x.policyId)?.number||'Policy')+' · '+x.policyDate):''}</span></div>`).join(''):'<p class="muted">No subtasks added.</p>';
 const info=(label,value,done=false)=>`<div class="task-info"><strong>${label}</strong><span class="${done?'task-done':''}">${esc(value|| (label==='NOTE'?'':'—'))}</span></div>`;
 const content=`<div class="task-view">
 ${info('Title',r.title,r.status==='Completed')}${info('Linked Customer',clientName(r.customer))}${customer?'<button type="button" class="secondary" id="nx-open-task-customer">Open Customer Profile</button>':''}${pinAvailable?'<button type="button" class="secondary" id="nx-pin-task-customer">'+(isPinned?'Unpin Assigned Customer':'Pin Customer to Assigned Staff')+'</button>':''}${info('Repeat',r.repeatUnit&&r.repeatUnit!=='none'?'Every '+r.repeatInterval+' '+r.repeatUnit+(r.repeatUnit==='weeks'&&r.repeatWeekdays?' · '+r.repeatWeekdays.split(',').map(day=>repeatWeekdayNames[Number(day)-1]).join(', '):''):'Does not repeat')}<div class="task-subtasks"><strong>Subtasks — tick to complete</strong>${rows}</div>
 ${info('Due Date',nxTaskDue(r))}${info('Reminder Date & Time',r.reminder)}${r.expiryManaged?'<p class="muted">Expiry reminder comes from the staff profile. Update the registration expiry date in that profile after renewal.</p>':''}${r.expirySuperseded?'<p class="muted">This older or duplicate expiry reminder has been archived.</p>':''}${info('NOTE',r.note)}<details><summary>Linked Files (${db.files.filter(f=>f.taskId===r.id&&!f.deletedAt).length})</summary>${db.files.filter(f=>f.taskId===r.id&&!f.deletedAt).map(f=>'<button type="button" class="secondary" data-linked-file="'+esc(f.id)+'">'+esc((f.number||'Pending number')+' — '+f.title)+'</button>').join('')||'<p>No linked files</p>'}</details><details><summary>Linked Dispatches (${linkedDispatches.length})</summary>${linkedDispatches.map(d=>'<button type="button" class="secondary" data-linked-dispatch="'+esc(d.id)+'">'+esc(d.title+' - '+d.date+(d.archivedAt?' (Archived)':''))+'</button>').join('')||'<p>No linked dispatches</p>'}</details><details><summary>Repeat history (${repeatHistory.length})</summary>${repeatHistory.map(h=>'<p>'+esc(h.due+' — completed '+h.completedAt)+'</p>'+((h.subtasks||[]).length?'<ul>'+h.subtasks.map(step=>'<li>'+esc((step.done?'✓ ':'☐ ')+step.text)+'</li>').join('')+'</ul>':'')).join('')}</details>
 <div class="task-info"><strong>Status</strong><select id="viewTaskStatus">${['Planned','In process','Completed'].map(x=>`<option ${x===r.status?'selected':''}>${x}</option>`).join('')}</select></div>
 <details><summary>Details</summary>${info('Assigned Staff',staffName(r.staff))}${info('Attachment',r.attachmentName||r.attachment)}${r.attachmentId?`<div class="row start"><button class="secondary small" data-file-action="preview">Preview</button><button class="secondary small" data-file-action="download">Download</button><button class="secondary small" data-file-action="share">Share</button><button class="secondary small" data-file-action="delete">Delete</button></div>`:''}${info('Personal Note (private)',r.personalNote)}</details>
 <div class="row start">${editable&&r.repeatUnit&&r.repeatUnit!=='none'&&!r.repeatEnded?'<button type="button" class="secondary" id="nx-end-repeat">End Repetition & Archive</button>':''}${editable?'<button type="button" class="secondary" id="nx-linked-file">Create Linked File</button>':''}${canEditWorkflow()&&customer&&r.status!=='Completed'&&(!r.repeatUnit||r.repeatUnit==='none')&&sub.some(step=>!step.done)?'<button type="button" class="secondary" id="nx-task-policy-step">Complete Policy Subtask</button>':''}${canRemoveTask(r)?'<button type="button" class="danger" id="nx-delete-task">Delete Task</button>':''}<button type="button" class="primary" id="editTaskDetails">Edit Task Details</button><button type="button" class="secondary" id="closeTaskView">Close</button></div></div>`;
 $('#modalBody').innerHTML=`<div class="row"><h2>Diary / Task Details</h2><button class="secondary small" id="closeModal">Close</button></div>${content}${window.NexuraCustomFields?.display('tasks',r)||''}`;
 $('#modal').classList.remove('hidden');
 $('#closeModal').onclick=closeModal;$('#closeTaskView').onclick=closeModal;
 $('#nx-delete-task')?.addEventListener('click',async()=>{if(await nxSafeDelete('tasks',r,'Remove this task and its future reminders?')&&canRemoveTask(r)){update('tasks',recordId,{deletedAt:new Date().toISOString(),repeatEnded:true});closeModal();render();}});
 $('#nx-open-task-customer')?.addEventListener('click',()=>clientProfile(customer.id));
 $('#nx-pin-task-customer')?.addEventListener('click',()=>{
  if(setCustomerPin(customer.id,r.staff,!isPinned))taskView(recordId);
 });
 $('#nx-task-policy-step')?.addEventListener('click',()=>choosePolicyStep(recordId));
 $('#nx-end-repeat')?.addEventListener('click',()=>{if(editable&&canEditWorkflow()&&confirm('End all future repetitions and archive this task?')){update('tasks',recordId,{repeatEnded:true,status:'Completed'});render();taskView(recordId);}});$('#nx-linked-file')?.addEventListener('click',()=>fileForm('',linkedFileSeed('tasks',r)));
 $$('[data-linked-file]').forEach(b=>b.onclick=()=>fileForm(b.dataset.linkedFile));
 $$('[data-linked-dispatch]').forEach(b=>b.onclick=()=>window.NexuraOfficeTools?.openDispatch(b.dataset.linkedDispatch));
 $('#editTaskDetails').hidden=!editable;$('#editTaskDetails').disabled=!editable;$('#editTaskDetails').onclick=()=>taskForm(recordId);attachFileButtons('tasks',recordId);
 const refresh=()=>{render();taskView(recordId)};
 $$('[data-subcheck]').forEach(c=>{c.disabled=!editable;c.onchange=()=>{
   if(get('tasks',recordId)!==r){alert('This task changed on another device. Review the latest details.');refresh();return;}taskCheck(r,c.checked,Number(c.dataset.subcheck));refresh();
 };});
 $('#viewTaskStatus').disabled=!editable;$('#viewTaskStatus').onchange=e=>{if(editable&&canEditWorkflow()){if(get('tasks',recordId)!==r){alert('This task changed on another device. Review the latest details.');refresh();return;}update('tasks',recordId,{status:e.target.value});refresh();}};
}
function taskForm(recordId='',seed={}){
 if(!canEditWorkflow())return;
 const r=get('tasks',recordId)||seed,sub=r.subtasks||[];
 if(r.expirySuperseded){alert('This expiry reminder has been archived.');return;}
 nxCustomModal('tasks',r,r.id?'Edit Task':'Add Task',`<div class="grid">
 ${field('title','Title','text','required')}
 <div class="wide"><label>Subtasks</label><div id="subtaskRows"></div><button type="button" class="secondary small" id="addSubtask">+ Add Subtask</button></div>
 ${field('due','Due Date','date')}${field('dueTime','Due Time (optional)','time')}
 ${select('repeatUnit','Repeat', [['none','Does not repeat'],['days','Every N days'],['weeks','Every N weeks'],['months','Every N months'],['years','Every N years']].map(x=>option(...x)).join(''))}${field('repeatInterval','Repeat interval','number','min="1" max="365" value="1"')}<fieldset id="repeatWeekdays" class="wide" hidden><legend>Repeat on weekdays (optional)</legend>
 ${repeatWeekdayNames.map((name,index)=>`<label><input type="checkbox" name="repeatDay" value="${index+1}"> ${name}</label>`).join(' ')}
 </fieldset>${select('customer','Linked Customer / Client',clientOptions())}
 <div><label>Reminder Date/Time</label><div class="row start"><input style="flex:1;min-width:140px" name="reminderDate" type="date"><input style="width:110px" name="reminderTime" type="time" aria-label="Reminder time"></div><small class="muted">Time picker supports AM/PM according to your device settings.</small></div>
 ${note('note','NOTE')}
 ${select('status','Status',['Planned','In process','Completed'].map(x=>option(x,x)).join(''))}
 <details class="wide"><summary>Details</summary>${select('staff','Assigned Staff',staffOptions())}${attachmentControls(r,'task')}${note('personalNote','Personal Note (excluded from reports)')}</details>
 </div>`,async d=>{
  if(r.expiryManaged){d.title=r.title;d.staff=r.staff;d.due=r.due;d.dueTime='';d.repeatUnit='none';d.repeatInterval='1';d.customer=r.customer||'';}
  if(!d.title.trim())return false;
  if(d.dueTime&&!d.due){alert('Choose a due date before adding a due time.');return false;}
  const subtasks=[...document.querySelectorAll('.subtask-row')].map(row=>({...sub[row.dataset.subIndex],text:row.querySelector('input[type=text]').value.trim(),done:row.querySelector('input[type=checkbox]').checked})).filter(x=>x.text);
  d.subtasks=subtasks;
  if(r.workflowSource)d.workflowSource=r.workflowSource;
  d.repeatWeekdays=d.repeatUnit==='weeks'?$$('#repeatWeekdays input:checked').map(input=>input.value).join(','):'';
  delete d.repeatDay;

  if(d.repeatUnit!=='none'&&(!d.due||!Number.isInteger(Number(d.repeatInterval))||Number(d.repeatInterval)<1||Number(d.repeatInterval)>365)){alert('Set a due date and valid repeat interval');return false;}
  if(d.repeatWeekdays&&!d.repeatWeekdays.split(',').includes(String(new Date(d.due+'T12:00:00Z').getUTCDay()||7))){
   // Existing occurrences can stay on their saved date when the schedule is edited.
   if(d.due!==r.due){alert('Choose a first due date that falls on a selected weekday');return false;}
  }
  if(!r.id&&d.repeatUnit!=='none'&&d.status==='Completed'){alert('Save the repeat schedule as Planned first');return false;}
  if(d.reminderDate&&d.reminderTime)d.reminder=d.reminderDate+'T'+d.reminderTime;
  else d.reminder=d.reminderDate||'';
  if(r.expiryManaged)d.reminder=r.reminder;
  delete d.reminderDate;delete d.reminderTime;
  const chosen=$('#recordFile')?.files?.[0];delete d.recordFile;
  if(!await attachmentAllowed(chosen,'tasks'))return false;
const saved=r.id?update('tasks',r.id,d):add('tasks',d);
  if(chosen&&!(await saveRecordAttachment('tasks',saved.id,chosen)))return false;
 });
 const f=$('#editForm');for(const [k,v] of Object.entries(r)){const el=f.elements.namedItem(k);if(el&&typeof v==='string')el.value=v}
 const weekdays=$('#repeatWeekdays');
 for(const input of weekdays.querySelectorAll('input'))input.checked=(r.repeatWeekdays||'').split(',').includes(input.value);
 const showWeekdays=()=>{weekdays.hidden=f.elements.repeatUnit.value!=='weeks';};
 f.elements.repeatUnit.addEventListener('change',showWeekdays);
 showWeekdays();
 if(r.reminder){const parts=r.reminder.split('T');f.elements.reminderDate.value=parts[0]||'';f.elements.reminderTime.value=parts[1]?.slice(0,5)||''}
 const addRow=(x={text:'',done:false},index)=>{const el=document.createElement('div');if(index!==undefined)el.dataset.subIndex=index;el.className='subtask-row';el.style.cssText='display:flex;gap:8px;align-items:center;margin:7px 0';el.innerHTML=`<input type="checkbox" style="width:22px" ${x.done?'checked':''} aria-label="Subtask complete"><input type="text" placeholder="Subtask" value="${esc(x.text)}" style="flex:1"><button type="button" class="secondary small">Remove</button>`;el.querySelector('button').onclick=()=>el.remove();$('#subtaskRows').append(el)};
 sub.forEach(addRow);$('#addSubtask').onclick=()=>addRow();
 if(r.expiryManaged){for(const key of ['title','due','dueTime','reminderDate','reminderTime','repeatUnit','repeatInterval','staff','customer']){if(f.elements[key])f.elements[key].disabled=true;}f.insertAdjacentHTML('afterbegin','<p class="muted">This expiry schedule is automatic. Edit the staff profile to change the registration expiry date.</p>');}
 if(r.id)attachFileButtons('tasks',r.id);
}

function codeOrder(a,b){return String(a.code||'').localeCompare(String(b.code||''),undefined,{numeric:true,sensitivity:'base'})}
function hierarchy(parent='',depth=0,seen=new Set()){
 if(depth>20)return '';
 const rank={'Area Manager':0,'Senior Sales Manager':1,'Sales Manager':2,'Sales Representative':3};
 const roots=parent?db.staff.filter(s=>s.manager===parent&&!seen.has(s.id)):db.staff.filter(s=>!s.manager||!db.staff.some(m=>m.id===s.manager));
 return roots.sort((a,b)=>(rank[a.designation]??9)-(rank[b.designation]??9)||codeOrder(a,b)).map(s=>{
 seen.add(s.id);
 return `<div style="margin-left:${Math.min(depth,6)*18}px;padding:9px;border-bottom:1px solid #edf0f4"><button class="link" data-staff-profile="${esc(s.id)}">${esc(s.name)} (${esc(s.code)})</button> · ${esc(s.designation)} <button class="secondary small" data-open-staff="${esc(s.id)}">Edit</button></div>`+hierarchy(s.id,depth+1,seen)
 }).join('')
}
function hierarchyOrderedStaff(){
 const rank={'Area Manager':0,'Senior Sales Manager':1,'Sales Manager':2,'Sales Representative':3};
 const out=[],seen=new Set();
 function walk(parent){db.staff.filter(s=>s.manager===parent&&!seen.has(s.id)).sort((a,b)=>(rank[a.designation]??9)-(rank[b.designation]??9)||codeOrder(a,b)).forEach(s=>{seen.add(s.id);out.push(s);walk(s.id)})}
 db.staff.filter(s=>!s.manager||!db.staff.some(m=>m.id===s.manager)).sort((a,b)=>(rank[a.designation]??9)-(rank[b.designation]??9)||codeOrder(a,b)).forEach(s=>{if(!seen.has(s.id)){seen.add(s.id);out.push(s);walk(s.id)}});
 db.staff.filter(s=>!seen.has(s.id)).sort(codeOrder).forEach(s=>out.push(s));
 return out;
}
function staff(){const t=['Hierarchy / Transfers','Targets / Performance / Criteria','Attendance and Leaves'];const actions=(!tab&&nxCanManageTeam()?`<button class="primary" data-open-staff="">+ Add Staff</button>`:'');return main('Staff / Team',actions,tabs([['','Staff Listing'],...t])+(tab===t[0]?`<div class="panel">${tabs2(['Assign Staff Managers','Transfer / Attachment - De Attachment','Hierarchy Check'])}<div id="staffMove"></div></div>`:tab===t[1]?`<div class="panel">${tabs2(['Criteria','Target','Previous Performance'])}<div id="staffTargets"></div></div>`:tab===t[2]?`<div class="panel"><h3>Attendance and Leaves</h3><p class="muted">Reserved for future implementation, as approved. No forms or buttons.</p></div>`:'')+(tab?'':`<div class="panel"><div class="row"><h3>Staff / Team</h3><span class="muted" id="staffCount"></span></div><div class="row start"><label style="flex:1;min-width:200px">Live Search<input id="staffSearch" type="search" placeholder="Live Search"></label></div><div class="row start" style="margin:12px 0"><button class="secondary small" id="nx-hierarchy-audit">Check Hierarchy</button><button class="secondary small" id="staffCsv">Download CSV</button><button class="secondary small" id="staffPdf">Print / Save PDF</button></div><div id="staffListing"></div></div>`))}
function tabs2(names){return nxFunctionTiles(names,subtab,'subtab',true);}
function nxCanManageTeam(){
 return !document.body.classList.contains('nx-session-locked')&&['super_admin','admin','manager'].includes(document.body.dataset.nxRole);
}
function nxCanRecordPreviousPerformance(){return !document.body.classList.contains('nx-session-locked')&&['super_admin','admin','manager'].includes(document.body.dataset.nxRole);}
function staffForm(recordId='',performanceOnly=false){if(!nxCanManageTeam())return;const r=get('staff',recordId)||{};nxCustomModal('staff',r,performanceOnly?'Performance / Staff Details':r.id?'Edit Staff':'Add Staff',`<div class="grid">${performanceOnly?'':`${field('name','Name/Father/Spouse Name','text','required')}${field('phone','Phone number (international WhatsApp format)','tel')}${note('address','Address')}${note('note','Note')}${select('designation','Designation',designations.map(x=>option(x,x)).join(''))}${field('code','Code Number','text','required inputmode="numeric" autocomplete="off" pattern="'+(r.id&&!/^0[0-9]+$/.test(String(r.code))?'[0-9]+':'0[0-9]+')+'" title="Enter a code starting with 0"')}${field('nationalId','Registration Number / National ID')}`}${`<details class="wide" ${performanceOnly?'open':''}><summary>Additional profile details</summary>${field('appointment','Date of Appointment','date')}${field('expiryDate','Code / Designation Expiry Date','date')}${select('education','Education',option('','Not recorded')+['Matric','Intermediate','Bachelor','Master','Doctorate','Below Matric'].map(x=>option(x,x)).join(''))}${select('mmsc','MMSC completed',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('cadreContinuous','Continuous current designation verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('fcMosc','FC and MOSC completed',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('ssmContinuous','Continuous SSM association verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${attachmentControls(r,'staff')}${note('personalNote','Personal Note (excluded from reports)')}</details>`}</div>`,async d=>{if(performanceOnly){for(const k of ['name','phone','address','designation','code','nationalId'])d[k]=r[k]||'';}if(!performanceOnly&&d.phone?.trim()&&!/^\+[1-9]\d{6,14}$/.test(d.phone.replace(/[\s()-]/g,''))){alert('Enter international phone number, e.g. +923001234567');return false;}if(d.phone)d.phone=d.phone.replace(/[\s()-]/g,'');if(d.appointment&&d.expiryDate&&d.expiryDate<d.appointment){alert('Expiry cannot precede appointment');return false;}if(d.appointment){d.cadreSince=d.appointment;if(d.designation==='Senior Sales Manager')d.ssmSince=d.appointment;}if(!performanceOnly&&String(r.code??'')!==d.code&&!/^0[0-9]+$/.test(d.code)){alert('Code Number must start with 0 and contain digits only.');return false;}if(db.staff.some(x=>String(x.code)===d.code&&x.id!==r.id)){alert('Code Number must be unique');return false}const chosen=$('#recordFile')?.files?.[0];delete d.recordFile;if(!await attachmentAllowed(chosen,'staff'))return false;
if(window.NexuraTeamAccess){const ranks=designations,root=get('staff',window.NexuraTeamAccess.staffId);if(!root||r.id===root.id||ranks.indexOf(d.designation)>=ranks.indexOf(root.designation)){alert('Unauthorized: manage only staff below your designation.');return false;}if(!r.id)d.manager=root.id;}const saved=r.id?update('staff',r.id,d):add('staff',d);if(chosen&&!(await saveRecordAttachment('staff',saved.id,chosen)))return false;window.NexuraStaffProfile?.syncPreviousCodes(saved);Promise.resolve(window.NexuraRecordSync?.refresh()).then(()=>window.NexuraTaskReview?.refresh()).catch(()=>{})});if(r.id)attachFileButtons('staff',r.id);for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e&&(typeof v==='string'||k==='code'&&typeof v==='number'))e.value=v}}
// Read-only reporting channel. Never merge the redacted session entries into staff records.
function nxReportingChannel(staff){
 const chain=[],seen=new Set();let current=staff;
 const verified=window.NexuraTeamAccess?.reportingChannel||[];
 const root=window.NexuraTeamAccess?.staffId;
 while(current&&!current.deletedAt&&(!current.archivedAt||current===staff)&&!seen.has(current.id)&&designations.includes(current.designation)){
  chain.push(current);seen.add(current.id);
  if(current.id===root){
   // The session channel describes ONLY this signed-in member's verified manager chain.
   if(verified[0]?.id===root&&verified[0].designation===current.designation&&(!verified[1]||verified[1].id===current.manager)){
    for(const parent of verified.slice(1)){
     if(seen.has(parent.id)||designations.indexOf(parent.designation)<=designations.indexOf(chain.at(-1).designation))break;
     chain.push(parent);seen.add(parent.id);
    }
   }
   break;
  }
  const parent=get('staff',current.manager);
  if(!parent||designations.indexOf(parent.designation)<=designations.indexOf(current.designation))break;
  current=parent;
 }
 return chain;
}
function nxReportingChannelMarkup(staff){
 const rank=designations.indexOf(staff.designation),channel=nxReportingChannel(staff);
 if(rank<0)return '';
 const rows=designations.slice(rank).map(designation=>{
  const person=channel.find(x=>x.designation===designation);
  return '<div><small>'+esc(designation)+'</small><strong>'+esc(person?[person.name,person.code].filter(Boolean).join(' · ')||'—':'Not assigned in reporting channel')+'</strong></div>';
 }).join('');
 return '<section class="nx-staff-section"><h3>Complete Reporting Channel</h3><div class="nx-staff-identifiers">'+rows+'</div></section>';
}
function staffProfile(i){if(document.body.dataset.nxRole==='staff'){alert('Unauthorized: use My Performance / Code Expiry on Dashboard.');return;}if(window.NexuraStaffProfile)return window.NexuraStaffProfile.open(i);return legacyStaffProfile(i);}
function legacyStaffProfile(i){const s=get('staff',i);if(!s)return;const policies=db.policies.filter(p=>p.staff===i),target=db.targets.filter(t=>t.staff===i),trans=db.transactions.filter(t=>t.personId===i&&t.personType==='Staff');$('#modalBody').innerHTML=`<div class="row"><h2>${esc(staffName(i))}</h2><button class="secondary" id="closeModal">Close</button></div><p>${esc(s.designation)} · ${esc(s.phone||'')}</p><p><b>Address:</b> ${esc(s.address||'—')}</p><p><b>Registration Number / National ID:</b> ${esc(s.nationalId||'—')} · <b>Appointment:</b> ${esc(s.appointment||'—')} · <b>Expiry:</b> ${esc(s.expiryDate||'—')}</p>${s.attachmentId?'<h3>Attachment</h3>':''}<p>${esc(s.attachmentName||s.attachment||'No attachment')}</p>${s.attachmentId?'<div class="row start"><button class="secondary small" data-file-action="preview">Preview</button><button class="secondary small" data-file-action="download">Download</button><button class="secondary small" data-file-action="share">Share</button><button class="secondary small" data-file-action="delete">Delete</button></div>':''}<h3>Performance / Targets</h3>${table(['Metric','Target','Achieved'],target,(t)=>`<tr><td>${esc(t.metric)}</td><td>${esc(t.value)}</td><td>${esc(t.achieved||'0')}</td></tr>`)}<h3>Qualification Status</h3>${(db.criteria||[]).filter(c=>(c.regularPromotion||c.fieldPromotion?.route)&&c.designation===s.designation).map(c=>{const result=window.NexuraPromotionEngine?.evaluate(s,c,db.performanceEntries||[]);return result?'<details><summary>'+esc(c.title)+' — '+(result.complete?'Recorded criteria met':'Review required')+'</summary>'+table(['Requirement','Recorded','Required','Status'],result.checks,x=>'<tr><td>'+esc(x.label)+'</td><td>'+esc(x.actual)+'</td><td>'+esc(x.required)+'</td><td>'+esc(x.status)+'</td></tr>')+'</details>':''}).join('')}<p>${staffQualification(s).promotion.length?'<strong style="color:#14834b">✔ Promotion criteria completed: '+staffQualification(s).promotion.map(c=>tickHTML(c,false)+' '+esc(c.title||'Untitled')).join(', ')+'</strong>':'Promotion criteria: not yet verified as completed'}</p><p>${staffQualification(s).targets.length?'<strong style="color:#14834b">✔ Targets completed: '+staffQualification(s).targets.map(t=>tickHTML(t,true)+' '+esc(t.title||'Untitled')).join(', ')+'</strong>':'Assigned targets: not yet verified as completed'}</p><p>Calculated achievements: Fresh ${money(staffQualification(s).ach.fresh)} · Renewal ${money(staffQualification(s).ach.renewal)} · NOP ${staffQualification(s).ach.nop}</p><h3>Historical Performance / Opening Balance</h3>${table(['Type','From','To','Fresh Rs.','Renewal Rs.','NOP','Action'],(db.performanceEntries||[]).filter(e=>e.staff===i && Number((e.cutoff||e.periodStart||'').slice(0,4))>=new Date().getFullYear()-5),e=>`<tr><td>${esc(e.kind)}</td><td>${esc(e.periodStart||'—')}</td><td>${esc(e.cutoff)}</td><td>${money(e.fresh)}</td><td>${money(e.renewal)}</td><td>${esc(e.nop)}</td><td><button class="secondary small" data-profile-edit-performance="${esc(e.id)}">Edit</button></td></tr>`)}<h3>Linked Submissions</h3>${table(['Customer','Submission Date','Submission Amount','Policy Status'],db.customers.filter(c=>c.staff===i&&c.submissionChecked),c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.submissionDate)}</td><td>${money(c.submissionAmount)}</td><td>${db.policies.some(p=>p.customer===c.id)?'Issued':'Pending'}</td></tr>`)}<h3>Linked Customers / Clients</h3>${table(['Name/Father/Spouse Name','Address','Phone number','Policy number','Due date'],policies,p=>`<tr><td>${esc(get('customers',p.customer)?.name||p.name||p.importName||'—')}</td><td>${esc(get('customers',p.customer)?.address||p.address||p.importAddress||'—')}</td><td>${esc(get('customers',p.customer)?.phone||p.phone||p.importPhone||'—')}</td><td>${esc(p.number)}</td><td>${esc(p.due)}</td></tr>`)}<h3>Finance transactions</h3>${table(['Date','Type','Amount'],trans,t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td></tr>`)}<button class="primary" id="editProfile">Edit Staff</button> <button class="secondary" id="profilePerformance">+ Add Previous Performance</button>`;$('#modalBody').insertAdjacentHTML('beforeend',nxReportingChannelMarkup(s));$('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;attachFileButtons('staff',i);$('#editProfile').onclick=()=>staffForm(i);$('#profilePerformance').onclick=()=>performanceForm(i);$$('[data-profile-edit-performance]').forEach(b=>b.onclick=()=>performanceForm('',b.dataset.profileEditPerformance))}
function renderStaffHierarchy(host){
 const isAssignment=subtab==='Assign Staff Managers';
 const levels=[['representative','Sales Representative'],['manager','Sales Manager'],['senior','Senior Sales Manager'],['area','Area Manager']];
 const active=person=>!person.deletedAt&&!person.archivedAt;
 host.innerHTML=(isAssignment?'':select('hierarchyAction','Operation',option('transfer','Transfer / Attach')+option('detach','Detach'))) +
  '<div class="grid" id="nx-hierarchy-levels">'+levels.map(([key,label])=>select(key,label,
   staffOptions(person=>active(person)&&person.designation===label&&(!isAssignment||key!=='representative'||!person.manager)))).join('')+'</div>'+
  (isAssignment?'':'<div id="nx-detach-member" hidden>'+select('staff','Staff member to detach',staffOptions(active))+'</div>')+
  '<button type="button" class="primary" id="assignHierarchy">'+(isAssignment?'Assign Team':'Transfer / Attach')+'</button>';
 host.setAttribute('data-nx-guard','');window.NexuraWorkspaceGuard?.track(host);
 const action=host.querySelector('[name=hierarchyAction]');
 const apply=host.querySelector('#assignHierarchy');apply.setAttribute('data-nx-inline-save','');
 if(action)action.onchange=()=>{
  const detach=action.value==='detach';
  host.querySelector('#nx-hierarchy-levels').hidden=detach;
  host.querySelector('#nx-detach-member').hidden=!detach;
  apply.textContent=detach?'Detach Staff':'Transfer / Attach';
 };
 apply.onclick=()=>{
  if(!nxCanManageTeam())return;
  const chosen=levels.map(([key])=>host.querySelector('[name='+key+']').value);
  const detach=action?.value==='detach';
  const changes=detach?[[host.querySelector('[name=staff]').value,'']]:
   window.NexuraHierarchy.assignments(chosen);
  if(!changes.length||!changes[0][0]){alert(detach?'Select a staff member.':'Select at least two reporting levels.');return;}
  if(isAssignment&&chosen[0]&&get('staff',chosen[0])?.manager){alert('This representative is already assigned. Use Transfer / Attachment.');return;}
  const managers=new Map(db.staff.map(person=>[person.id,person.manager||'']));
  for(const [key,parent] of changes){
   const child=get('staff',key),manager=parent&&get('staff',parent);
   if(!child||!active(child)||(parent&&(!manager||!active(manager)))){alert('Select active staff records.');return;}
   if(detach&&!child.manager){alert('This staff member is already unassigned.');return;}
   managers.set(key,parent);
  }
  for(const [key] of changes){
   const visited=new Set();
   for(let current=key;current;current=managers.get(current)){
    if(visited.has(current)){alert('Circular reporting is not allowed.');return;}
    visited.add(current);
   }
  }
  if(!detach){
   const missing=window.NexuraHierarchy.missingSelections(chosen);
   const proposed=db.staff.map(s=>({...s,manager:managers.get(s.id)}));
   const gaps=window.NexuraHierarchy.audit(proposed).filter(r=>chosen.includes(r.staff.id)&&r.missing.length);
   let message='';
   if(missing.length)message='The following channel fields are empty: '+missing.join(', ')+'.';
   if(gaps.length)message+=(message?'\n\n':'')+'After this assignment: '+gaps.map(r=>r.staff.name+' ('+r.staff.code+') — missing '+r.missing.join(', ')).join('\n');
   if(message&&!confirm(message+'\n\nDo you really want to assign this incomplete channel? Direct reporting is allowed; unselected existing assignments remain unchanged.'))return;
  }
  if(!isAssignment&&!confirm(detach?'Detach the selected staff member?':'Save the updated reporting chain?'))return;
  const previous=db.staff,updates=new Map(changes);
  db.staff=previous.map(person=>updates.has(person.id)?{...person,manager:updates.get(person.id)}:person);
  if(!save()){db.staff=previous;return;}
  window.NexuraWorkspaceGuard?.clean(host);render();nxShowSuccess(detach?'Staff member detached.':isAssignment?'Team assigned successfully.':'Reporting chain updated.');
 };
}
function renderHierarchyCheck(host){
 const audit=window.NexuraHierarchy.audit(db.staff);
 const count=audit.filter(r=>r.missing.includes('Area Manager')).length;
 host.innerHTML='<h3>Hierarchy Check</h3><p class="muted">Shows actual reporting channels and missing senior levels. Direct reporting is permitted.</p><div class="row start"><label>Filter<select id="nx-hierarchy-filter"><option value="am">Missing Area Manager ('+count+')</option><option value="incomplete">All incomplete channels</option><option value="all">All active staff</option></select></label><label>Live Search <input type="search" id="nx-hierarchy-search" placeholder="Live Search"></label></div><div id="nx-hierarchy-results"></div>';
 const output=host.querySelector('#nx-hierarchy-results'),filter=host.querySelector('#nx-hierarchy-filter'),search=host.querySelector('#nx-hierarchy-search');
 function draw(){
  const q=search.value.trim().toLowerCase();
  const rows=audit.filter(r=>(filter.value==='all'||(filter.value==='am'?r.missing.includes('Area Manager'):r.missing.length||r.issue))&&[r.staff.name,r.staff.code,r.staff.designation,...r.chain.map(s=>s.name+' '+s.code)].join(' ').toLowerCase().includes(q));
  output.innerHTML='<p role="status">'+rows.length+' staff member(s)</p>'+table(['Staff','Designation','Actual reporting channel','Missing levels','Status','Action'],rows,r=>'<tr><td>'+esc(r.staff.name+' ('+r.staff.code+')')+'</td><td>'+esc(r.staff.designation)+'</td><td>'+esc([r.staff,...r.chain].map(s=>s.name+' ('+s.code+')').join(' → '))+'</td><td>'+esc(r.missing.join(', ')||'None')+'</td><td>'+esc(r.issue||(r.missing.length?'Incomplete / direct reporting':'Complete'))+'</td><td><button type="button" class="secondary small" data-hierarchy-profile="'+esc(r.staff.id)+'">Profile</button></td></tr>');
  output.querySelectorAll('[data-hierarchy-profile]').forEach(b=>b.onclick=()=>staffProfile(b.dataset.hierarchyProfile));
 }
 filter.onchange=draw;search.oninput=window.NexuraWorkPerf.debounce(draw);draw();
}
function descendants(i,seen=new Set()){const queue=[i],byManager=new Map();for(const staff of db.staff){if(!byManager.has(staff.manager))byManager.set(staff.manager,[]);byManager.get(staff.manager).push(staff.id);}for(let n=0;n<queue.length;n++)for(const child of byManager.get(queue[n])||[]){if(child===i||seen.has(child))continue;seen.add(child);queue.push(child);}return seen}
const periodMetrics=[['fresh','Fresh / FYP (Rs.)'],['renewal','Renewal Collection (Rs.)'],['nop','Number of Policies'],['persistency','Persistency %'],['juniorsPromotion','Junior promotions'],['juniorsBasic','Junior basic quota'],['juniorsAnnual','Junior annual promotion quota'],['affiliationMonths','Affiliation duration (months)']];

const regularRuleLabels={education:'Minimum education',professional:'Professional qualification',association:'Association as SSM',fyp2024:'FYP 2024',fyp2025:'FYP 2025',fyp2026:'FYP 2026',fypTotal:'Combined FYP 2024–2026',syp2025:'Second-year persistency 2025',syp2026:'Second-year persistency 2026',renewal2026:'Renewal premium 2026',renewalPersistency2026:'Renewal persistency 2026',distinctLives:'New policies on different lives',qualifiedSM:'Qualified Sales Managers',productiveSR:'Productive Sales Representatives',srMinimum:'Minimum FYP per productive SR',personalSR:'Personal SR excluded',aggregate:'Pre-interview aggregate marks',interview:'Interview marks',salarySaving:'Salary Saving Plan condition'};
function regularCriteriaDetails(rule){
 if(rule.fieldPromotion)return '<div class="wide"><h3>'+esc(rule.title)+'</h3><p>Source criteria — verified evidence required for automatic assessment.</p><ol>'+rule.fieldPromotion.rules.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol><p>'+esc(rule.fieldPromotion.note)+'</p></div>';
 if(!rule.regularPromotion)return '';
 const p=rule.regularPromotion;
 return '<div class="wide"><h3>Regular Promotion — SSM to AM ('+esc(p.category)+')</h3><p class="muted">Source requirements retained. Eligibility calculated from verified annual evidence; official appointment remains subject to management approval.</p>'+table(['Requirement','Threshold / condition'],Object.entries(p.requirements),([k,v])=>'<tr><td>'+esc(regularRuleLabels[k]||k)+'</td><td>'+esc(v)+'</td></tr>')+'<p>'+esc(p.sourceNotes)+'</p></div>';
}
async function importRegularCriteria(file){
 if(!file||file.size>100000)throw Error('Choose a criteria JSON under 100 KB');
 const payload=JSON.parse(await file.text());
 if(payload.format==='nexura-unified-promotion-v2'){
 const routes={'regular-sr-sm':['Sales Representative','regular-sr-sm'],'regular-sm-ssm':['Sales Manager','regular-sm-ssm'],'regular-ssm-am-a':['Senior Sales Manager','am-a'],'regular-ssm-am-b':['Senior Sales Manager','am-b'],'fast-sr-sm':['Sales Representative','fast-sr-sm'],'fast-sm-ssm':['Sales Manager','fast-sm-ssm']};
 if(!Array.isArray(payload.criteria)||payload.criteria.length!==6||new Set(payload.criteria.map(x=>x?.id)).size!==6)throw Error('Invalid unified package');
 const retired=new Set(['historical-ssm-am-a','historical-ssm-am-b','regular-ssm-am-2027-a','regular-ssm-am-2027-b']);
 const ids=new Set(Object.keys(routes)),remaining=db.criteria.filter(x=>!ids.has(x.id)&&!retired.has(x.id)),incoming=[];
 for(const row of payload.criteria){
 const p=row.fieldPromotion,route=routes[row.id];
 if(!Object.hasOwn(routes,row.id)||row.designation!==route[0]||p?.route!==route[1]||typeof row.title!=='string'||row.title.length>200||!Array.isArray(p.rules)||!p.rules.length||p.rules.length>30||p.rules.some(x=>typeof x!=='string'||x.length>2000)||typeof p.note!=='string'||p.note.length>3000)throw Error('Invalid unified rule');
 const color=badgeColors.find(([v])=>!remaining.some(x=>x.color===v)&&!incoming.some(x=>x.color===v))?.[0];
 if(!color)throw Error('Not enough unused criterion colors');
 incoming.push({id:row.id,title:row.title,designation:row.designation,color,fresh:'',renewal:'',persistency:'',nop:'',yearRules:[],fieldPromotion:{route:p.route,rules:p.rules,note:p.note},createdAt:new Date().toISOString()});
 }
 if(confirm('Install six unified promotion criteria and replace the earlier built-in regular/fast-track templates? Custom criteria and performance records remain unchanged.')){db.criteria=[...remaining,...incoming];save();render();}
 return;
 }
 if(payload.format==='nexura-field-promotion-v1'){
  const routes={'regular-sr-sm':'Sales Representative','regular-sm-ssm':'Sales Manager','historical-ssm-am-a':'Senior Sales Manager','historical-ssm-am-b':'Senior Sales Manager','fast-sr-sm':'Sales Representative','fast-sm-ssm':'Sales Manager'};
  if(!Array.isArray(payload.criteria)||payload.criteria.length!==6||new Set(payload.criteria.map(x=>x?.id)).size!==6)throw Error('Invalid field promotion package');
  const incoming=[];
  for(const row of payload.criteria){
   const p=row.fieldPromotion;
   if(!Object.hasOwn(routes,row.id)||row.designation!==routes[row.id]||typeof row.title!=='string'||row.title.length>200||!p||!Array.isArray(p.rules)||p.rules.length<1||p.rules.length>30||p.rules.some(x=>typeof x!=='string'||x.length>2000)||typeof p.note!=='string'||p.note.length>3000)throw Error('Invalid promotion rule');
   if(db.criteria.some(x=>x.id===row.id))continue;
   const color=badgeColors.find(([v])=>!db.criteria.some(x=>x.color===v)&&!incoming.some(x=>x.color===v))?.[0];
   if(!color)throw Error('No unused criteria colors available');
   incoming.push({id:row.id,title:row.title,designation:row.designation,color,fresh:'',renewal:'',persistency:'',nop:'',yearRules:[],fieldPromotion:{rules:p.rules,note:p.note},createdAt:new Date().toISOString()});
  }
  if(!incoming.length){alert('All criteria already imported.');return;}
  if(confirm('Add '+incoming.length+' source criteria? Existing records remain unchanged.')){db.criteria.push(...incoming);save();render();}
  return;
 }

 if(payload.format!=='nexura-regular-promotion-v1'||!Array.isArray(payload.criteria)||payload.criteria.length!==2)throw Error('Invalid criteria template');
 const expected=['A','B'];const incoming=[];
 for(const category of expected){
  const row=payload.criteria.find(x=>x?.regularPromotion?.category===category);
  if(!row||row.designation!=='Senior Sales Manager'||row.id!=='regular-ssm-am-2027-'+category.toLowerCase()||typeof row.title!=='string'||row.title.length>200)throw Error('Invalid criterion');
  const p=row.regularPromotion;
  if(!p.requirements||Object.keys(p.requirements).length!==Object.keys(regularRuleLabels).length||Object.keys(regularRuleLabels).some(k=>typeof p.requirements[k]!=='string'||p.requirements[k].length>1000)||typeof p.sourceNotes!=='string'||p.sourceNotes.length>3000)throw Error('Invalid source rules');
  if(db.criteria.some(x=>x.id===row.id))continue;
  const color=badgeColors.find(([v])=>!db.criteria.some(x=>x.color===v)&&!incoming.some(x=>x.color===v))?.[0];
  if(!color)throw Error('No unused criteria colors available');
  incoming.push({id:row.id,title:row.title,designation:row.designation,color,fresh:'',renewal:'',persistency:'',nop:'',yearRules:[],regularPromotion:{category,requirements:Object.fromEntries(Object.keys(regularRuleLabels).map(k=>[k,p.requirements[k]])),sourceNotes:p.sourceNotes},createdAt:new Date().toISOString()});
 }
 if(!incoming.length){alert('Both criteria already exist. No duplicate records added.');return;}
 if(!confirm('Add '+incoming.length+' regular promotion criteria? Existing business records will remain unchanged.'))return;
 db.criteria.push(...incoming);save();render();
}

function nxCanEditCriteria(){return !document.body.classList.contains('nx-session-locked')&&['super_admin','admin'].includes(document.body.dataset.nxRole);}
function nxCanEditCriterion(record){return nxCanEditCriteria()&&(!window.NexuraTeamAccess||record?.areaId===window.NexuraTeamAccess.areaId);}
function nxCanEditTarget(record,staffId){
 if(document.body.classList.contains('nx-session-locked'))return false;
 if(!window.NexuraTeamAccess)return nxCanEditCriteria();
 const team=window.NexuraTeamAccess,subject=get('staff',staffId||record?.staff||team.staffId);
 if(!subject||subject.deletedAt||subject.archivedAt)return false;
 if(!record)return true;
 if(record.staff!==subject.id)return false;
 return record.targetOwner?!!get('staff',record.targetOwner):document.body.dataset.nxRole==='admin'&&record.areaId===team.areaId;
}
function criterionForm(isTarget=false,recordId=''){
 const collection=isTarget?'targets':'criteria',r=get(collection,recordId)||{},team=window.NexuraTeamAccess;
 const canEdit=isTarget?nxCanEditTarget(r.id?r:null):r.id?nxCanEditCriterion(r):nxCanEditCriteria();
 if(!r.id&&!canEdit){alert('Unauthorized: you cannot add this requirement.');return;}
 const readOnly=!!r.id&&!canEdit;
 nxCustomModal(collection,r,(readOnly?'View ':r.id?'Edit ':'Add ')+(isTarget?'Target':'Criteria'),`<div class="grid">${regularCriteriaDetails(r)}${field('title',isTarget?'Target Title / Purpose (e.g. Appreciation Certificate)':'Criteria Title (e.g. Regular / Fast Track / Elite)','text','required')}${badgeColorSelect(isTarget,r.color||'')}${isTarget?select('staff',team?'Staff Member (required)':'Specific Staff (optional)',staffOptions(),team?'required':'')+(team?'':select('designation','Or assign to Designation (optional)',option('','Any designation / unassigned')+designations.map(d=>option(d,d)).join(''))):select('designation','Designation',designations.map(d=>option(d,d)).join(''))}${field('fresh','Fresh/FYP/New Business (Rs.)','number','min="0" step="any"')}${field('renewal','Renewal Collection (Rs.)','number','min="0" step="any"')}${field('persistency','Persistency %','number','min="0" max="100" step="any"')}${field('nop','Number of Policies NOP','number','min="0"')}${field('start','Duration/ Affiliation period — Start','date')}${field('end','Duration/ Affiliation period — End','date')}<details class="wide"><summary>Previous Years Business Requirements</summary><p class="muted">Add one or more dated performance conditions for the selected designation. Each condition must be met for criteria completion.</p><div id="nx-year-criteria"></div><button type="button" class="secondary small" id="nx-add-year-criterion">+ Add Year / Period</button></details><details class="wide"><summary>Others</summary>${field('juniorsPromotion','Number Of Jonier staff qualifying for promotion to next cadre','number')}${field('juniorsBasic','Number of jonier staff qualifying Annual Basic Quota','number')}${field('juniorsAnnual','Number of jonier staff qualifying Annual promotion quota','number')}</details></div>`,d=>{if(readOnly)return false;const rules=[...document.querySelectorAll('.nx-year-rule')].map(row=>Object.fromEntries([...row.querySelectorAll('[data-period-field]')].map(el=>[el.dataset.periodField,el.value])));if(rules.some(x=>!x.start||!x.end||x.start>x.end||!periodMetrics.some(([k])=>x[k]!==''))){alert('Each period requires valid dates and at least one performance requirement.');return false;}if(!badgeColors.some(([v])=>v===d.color)||!isTarget&&db[collection].some(x=>x.id!==r.id&&x.color===d.color)){alert('Choose a different completion color for each '+(isTarget?'target':'criterion'));return false;}d.yearRules=rules;if(isTarget&&team&&r.id)d.staff=r.staff;if(r.id)update(collection,r.id,d);else add(collection,d)});for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e&&typeof v==='string')e.value=v};const root=$('#nx-year-criteria');const append=(rule={})=>{const row=document.createElement('div');row.className='nx-year-rule';row.innerHTML='<div class="grid">'+[['start','From','date'],['end','To','date'],...periodMetrics.map(([k,label])=>[k,label,'number'])].map(([k,label,type])=>'<div><label>'+esc(label)+'</label><input data-period-field="'+k+'" type="'+type+'" '+(type==='date'?'required':'min="0" step="any" '+(k==='persistency'?'max="100"':''))+' value="'+esc(rule[k]??'')+'"></div>').join('')+'</div><button type="button" class="secondary small">Remove period</button>';row.querySelector('button').onclick=()=>row.remove();root.append(row);};$('#nx-add-year-criterion').onclick=()=>append();(r.yearRules||[]).forEach(append);
 const f=$('#editForm');
 if(isTarget&&team){if(!r.id)f.elements.staff.value=team.staffId;else f.elements.staff.disabled=true;}
 if(readOnly){f.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=true;if(el.tagName==='BUTTON')el.hidden=true;});f.querySelectorAll('details').forEach(el=>el.open=true);f.insertAdjacentHTML('afterbegin','<p class="muted">Read-only — review the requirements below.</p>');}
}
function performanceForm(staffId='',entryId=''){if(!nxCanRecordPreviousPerformance())return;db.performanceEntries??=[];const r=get('performanceEntries',entryId)||{},originalStaff=get('staff',r.staff);if(entryId&&(!r.id||r.deletedAt)){alert('Previous performance entry is no longer available.');return;}const historicalStaffOptions=staffOptions()+(originalStaff?.archivedAt&&!originalStaff.deletedAt?option(originalStaff.id,originalStaff.name+' ('+originalStaff.code+') — removed staff'):'');nxCustomModal('performanceEntries',r,r.id?'Edit Performance':'Add Previous Performance',`<p class="hint">Previous performance credits only the selected staff member, regardless of designation. It does not credit any senior or junior. If the figures already include team business, choose Inclusive team total. The From and To dates are inclusive: live policy risk dates (and renewal receipt dates) covered by these recorded metrics are not credited again.</p><div class="grid">${select('staff','Staff Member',historicalStaffOptions,'required')}${select('kind','Record Type',option('baseline','Historical opening baseline')+option('adjustment','Manual adjustment (not policy credit)')+option('period','Dated previous performance'))}${select('performanceScope','Recorded figures',option('personal','Personal figures — selected profile only')+option('team','Inclusive team total — selected profile only'))}${field('periodStart','Performance Period — From','date','required')}${field('cutoff','Performance Period — To','date','required')}${field('fresh','Fresh/FYP/New Business (Rs.)','number','min="0" step="any"')}${field('renewal','Renewal Collection (Rs.)','number','min="0" step="any"')}${field('nop','Number of Policies NOP','number','min="0"')}${field('persistency','Persistency %','number','min="0" max="100" step="any"')}${periodMetrics.slice(4).map(([k,label])=>field(k,label,'number','min="0" step="1"')).join('')}${field('renewalPersistency','Renewal persistency %','number','min="0" step="any" max="100"')}${field('distinctLives','New policies on distinct lives','number','min="0" step="any"')}${field('productiveSR','Verified productive SR count','number','min="0" step="any"')}${field('aggregate','Pre-interview aggregate %','number','min="0" step="any" max="100"')}${field('interview','Interview marks','number','min="0" step="any"')}${select('verified','Annual evidence verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('srQuotaVerified','Productive SR quota and personal SR exclusion verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('salarySavingVerified','Salary Saving Plan condition verified / not applicable',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('sourceConfirmed','Source discrepancies confirmed by authorized reviewer',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('livesYear','Confirmed distinct lives year',option('','Unconfirmed')+option('2025','2025')+option('2026','2026'))}${select('smYear','Confirmed qualified SM year',option('','Unconfirmed')+option('2025','2025')+option('2026','2026'))}${select('fypThreshold','Confirmed combined FYP threshold',option('','Unconfirmed')+option('33190923','Rs. 33,190,923')+option('33190924','Rs. 33,190,924'))}${field('amQuota','Applicable annual A-category AM FYP quota','number','min="0" step="1"')}${field('inforceDistinct','In-force policies on distinct lives','number','min="0" step="1"')}${field('newSR','New SR recruits at code issuance','number','min="0" step="1"')}${field('fastPolicies','Fast-track eligible new policies (exclude tables 24/25)','number','min="0" step="1"')}${field('fastAdditionalPolicies','Separate fast-track policy count (exclude tables 24/25)','number','min="0" step="1"')}${select('sypApplicable','Second-year persistency applicable',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('recruitmentVerified','Fast-track recruitment route verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('trainingVerified','FC/MOSC or permitted training window verified',option('','Not verified')+option('yes','Yes')+option('no','No'))}${select('alternativeQuota','Confirmed SM to SSM alternative quota',option('','Unconfirmed')+option('SM','SM quota')+option('SSM','SSM quota'))}${note('note','Source / Verification Note')}</div><p class="muted">One historical baseline per staff member. A historical total replaces overlapping live credits for each entered metric on this profile only. Cutoff date is included; subsequent dated records are credited once. Adjustments are additional credits on this profile; new business continues through the policy reporting channel.</p>`,d=>{if(!nxCanRecordPreviousPerformance())return false;const member=get('staff',d.staff);if(!member||member.deletedAt||(member.archivedAt&&r.staff!==d.staff)){alert('Select an active staff member.');return false;}if(d.verified==='yes'&&!String(d.note||'').trim()){alert('Enter the evidence reference before marking verified.');return false;}if(d.kind==='period'&&db.performanceEntries.some(x=>!x.deletedAt&&x.id!==r.id&&x.staff===d.staff&&x.kind==='period'&&x.periodStart===d.periodStart&&x.cutoff===d.cutoff)){alert('Edit the existing performance period instead.');return false;}if(d.periodStart&&d.cutoff&&d.periodStart>d.cutoff){alert('From date must be on or before To date');return false}if(d.kind==='baseline'&&db.performanceEntries.some(x=>!x.deletedAt&&x.staff===d.staff&&x.kind==='baseline'&&x.id!==r.id)){alert('This staff member already has a historical baseline. Edit that baseline instead.');return false}if(!['personal','team'].includes(d.performanceScope))return false;d.performanceChannel=[{id:member.id,name:member.name,code:member.code,designation:member.designation}];if(r.id)update('performanceEntries',r.id,d);else add('performanceEntries',d)});if(staffId)$('#editForm').elements.staff.value=staffId;for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e&&(typeof v==='string'||typeof v==='number'))e.value=v}const f=$('#editForm');const defaultScope=()=>get('staff',f.elements.staff.value)?.designation==='Sales Representative'?'personal':'team';f.elements.performanceScope.value=r.performanceScope||defaultScope();f.elements.staff.onchange=()=>{f.elements.performanceScope.value=defaultScope();};if(!r.id){f.elements.cutoff.value=now();f.elements.kind.value='period'}}
// Tile 3 customer five-stage workflow
function customers(){
 if(['Proposal Dashboard','Case Tracking'].includes(tab))return main('Customers / Clients','',
  tabs([...new Set(stages),'Proposal Dashboard','Case Tracking'])+'<div class="panel" id="nx-proposal-workspace"></div>');
 return main('Customers / Clients',`<button class="primary" id="customerAddButton">+ Add Customer</button>`,`<div class="panel nx-customer-intro"><h3>Customer Journey & Policy Records</h3><p class="muted">Expected Client → Discussion / Submission → Policy Records.</p></div>`+tabs([...new Set(stages),'Proposal Dashboard','Case Tracking'])+`<div class="panel"><div class="row start"><label style="flex:1;min-width:230px">Live Search <input id="clientSearch" type="search" placeholder="Live Search"></label></div><div class="row start" style="margin:12px 0"><button class="secondary small" id="clientCsv">Download CSV</button><button class="secondary small" id="clientPdf">Print / Save PDF</button><span class="muted" id="clientCount"></span></div><div id="clientTable"></div></div>`) }
function customerHierarchy(staffId){const chain=[];const seen=new Set();let cur=staffId;while(cur&&!seen.has(cur)){seen.add(cur);const s=get('staff',cur);if(!s)break;chain.push(`${s.name} (${s.code})`);cur=s.manager}return chain.join(' / ')}
function customerDateMatch(date,from,to){return (!from||String(date||'')>=from)&&(!to||String(date||'')<=to)}
function shareClientReport(title,head,rows){const textReport=[window.NexuraReportIdentity?.get()?.office||'NEXURA+',title,head.join(' | '),...rows.map(r=>r.join(' | '))].join('\n');if(navigator.share)navigator.share({title,text:textReport}).catch(()=>{});else if(navigator.clipboard?.writeText)navigator.clipboard.writeText(textReport).then(()=>alert('Report copied for sharing.')).catch(()=>alert('Please download CSV to share.'));else alert('Please download CSV to share.')}

function nxPhone(phone){let x=String(phone||'').trim().replace(/[\s().-]/g,'');if(!x)return '';if(/^03\d{9}$/.test(x))return '+92'+x.slice(1);if(/^923\d{9}$/.test(x))return '+'+x;if(/^3\d{9}$/.test(x))return '+92'+x;return x}
function validWhatsapp(phone){return !phone||/^\+[1-9][0-9]{7,14}$/.test(phone.trim())}
function customerForm(recordId='',afterSave=null,staffContext=''){const r=get('customers',recordId)||{};const rep=r.staff||staffContext||selectedClientStaff||$('#customerRep')?.value||'';if(!r.id&&!staffContext&&get('staff',rep)?.designation!=='Sales Representative'){alert('Select a Sales Representative before adding a customer.');return}nxCustomModal('customers',{...r,staff:rep},r.id?'Edit Customer':'Expected Client/ Customer',`<div class="grid">${select('staff','Sales Representative (required)',staffOptions(s=>s.designation==='Sales Representative'||s.id===r.staff),'required')}${field('name','Client Full Name','text','required')}${field('guardianName','Father / Spouse Name')}${field('phone','Phone (Pakistan or international WhatsApp format)','tel')}${note('address','Address')}${field('nationalId','National ID / Form / Policy Number')}${field('dob','Date of Birth','date')}${note('note','Note')}<details class="wide"><summary>Additional details</summary>${field('meeting','Diary / follow-up / meeting date and time','datetime-local')}${field('occupation','Occupation')}${attachmentControls(r,'task')}</details></div>`,async d=>{if(get('staff',d.staff)?.designation!=='Sales Representative'&&!(r.id&&d.staff===r.staff&&get('staff',d.staff))){alert('Select a valid Sales Representative');return false}d.phone=nxPhone(d.phone);if(d.phone&&!validWhatsapp(d.phone)){alert('Check phone number: enter 03XXXXXXXXX or +923XXXXXXXXX');return false}const file=$('#recordFile')?.files?.[0];delete d.recordFile;if(!await attachmentAllowed(file,'customers'))return false;
const saved=r.id?update('customers',r.id,d):add('customers',{...d,stage:stages[0],history:[{event:'Expected client created',date:now()}]});if(file&&!(await saveRecordAttachment('customers',saved.id,file)))return false;if(afterSave){selectedClientStaff='';setTimeout(()=>afterSave(saved.id),0)}});if(r.id)attachFileButtons('customers',r.id);$('#editForm').elements.staff.value=get('staff',rep)?.designation==='Sales Representative'||r.id&&r.staff===rep?rep:'';if(staffContext&&get('staff',rep)?.designation!=='Sales Representative'){$('#editForm').insertAdjacentHTML('afterbegin','<p class="muted">Select the responsible Sales Representative. The existing customer and policy attribution rules remain unchanged.</p>');}for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e&&typeof v==='string')e.value=v}}
function logClient(c,event){c.history??=[];c.history.push({event,date:new Date().toISOString()});save()}
function clientProgressForm(i){const c=get('customers',i);if(!c)return;modal('Proposal Discussed / Submission — '+c.name,`<div class="grid"><div class="wide"><label><input type="checkbox" name="proposalChecked" id="proposalChecked" ${c.proposalChecked?'checked':''}> Proposal Discussed</label></div><div id="proposalFields"><h3>Proposed Plan</h3>${field('plan','Plan')}${field('premiums','Number of premiums','number')}${field('amount','Amount of premium (Rs.)','number','min="0" step="any"')}${select('mode','Mode of premium',['Yearly','Half yearly','Quarterly','Monthly'].map(x=>option(x,x)).join(''))}${field('paymentDate','Payment Date','date')}${note('notes','Notes')}</div><div class="wide"><label><input type="checkbox" name="submissionChecked" id="submissionChecked" ${c.submissionChecked?'checked':''}> Submission</label></div><div id="submissionFields">${field('submissionAmount','Submission Amount (Rs.)','number','min="0.01" step="any"')}${field('submissionDate','Submission Date','date')}</div></div><p class="muted">Policy issuance is available only after both steps are completed.</p>`,d=>{const proposal=$('#proposalChecked').checked,submission=$('#submissionChecked').checked;if(submission&&(!d.submissionDate||!(Number(d.submissionAmount)>0))){alert('Submission date and positive amount are required');return false}const beforeP=!!c.proposalChecked,beforeS=!!c.submissionChecked;delete d.proposalChecked;delete d.submissionChecked;update('customers',i,{...d,proposalChecked:proposal,submissionChecked:submission,stage:stages[1]});if(proposal&&!beforeP)logClient(c,'Proposal discussed');if(submission&&!beforeS)logClient(c,'Submission received: Rs. '+d.submissionAmount);if(!submission&&beforeS)logClient(c,'Submission marked pending / unchecked');if(d.paymentDate&&!db.tasks.some(t=>t.customer===i&&t.autoKey==='payment-followup'))add('tasks',{title:'Premium payment follow-up · '+c.name,due:d.paymentDate,status:'Planned',staff:c.staff,customer:i,autoKey:'payment-followup'});});const f=$('#editForm');for(const k of ['plan','premiums','amount','mode','paymentDate','notes','submissionAmount','submissionDate'])if(f.elements[k]&&c[k]!==undefined)f.elements[k].value=c[k];const toggle=()=>{$('#proposalFields').hidden=!$('#proposalChecked').checked;$('#submissionFields').hidden=!$('#submissionChecked').checked};$('#proposalChecked').onchange=toggle;$('#submissionChecked').onchange=toggle;toggle()}

function clientProfile(i){if(window.NexuraClientProfile)return window.NexuraClientProfile.open(i);const c=get('customers',i);if(!c)return;const policies=db.policies.filter(p=>p.customer===i),tx=db.transactions.filter(t=>t.personId===i&&t.personType==='Customer');$('#modalBody').innerHTML=`<div class="row"><h2>${esc(c.name)}</h2><button class="secondary" id="closeModal">Close</button></div><p><b>Guardian / Father / Spouse:</b> ${esc(c.guardianName||'—')}</p><p>${esc(c.phone)} · ${esc(c.address)} · ${esc(c.stage)}</p><h3>Client Progress / Plan / Submission</h3><p>Proposal discussed: ${c.proposalChecked?'Yes':'No'} · Submission: ${c.submissionChecked?'Yes':'No'}</p><p>Plan: ${esc(c.plan||'—')} · Premium amount: ${money(c.amount)} · Mode: ${esc(c.mode||'—')} · Payment date: ${esc(c.paymentDate||'—')}</p><p>Submission amount: ${money(c.submissionAmount)} · Submission date: ${esc(c.submissionDate||'—')}</p><h3>Activity History</h3>${table(['Date','Event'],c.history||[],h=>`<tr><td>${esc(h.date)}</td><td>${esc(h.event)}</td></tr>`)}<h3>Attachment</h3><p>${esc(c.attachmentName||c.attachment||'No attachment')}</p>${c.attachmentId?'<div class="row start"><button class="secondary small" data-file-action="preview">Preview</button><button class="secondary small" data-file-action="download">Download</button><button class="secondary small" data-file-action="share">Share</button><button class="secondary small" data-file-action="delete">Delete</button></div>':''}<h3>Policies</h3>${table(['Policy Number','Premium','Risk Date','Due Date'],policies,p=>`<tr><td>${esc(p.number)}</td><td>${money(p.premium)}</td><td>${esc(p.risk)}</td><td>${esc(p.due)}</td></tr>`)}<h3>Finance transactions</h3>${table(['Date','Type','Amount'],tx,t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td></tr>`)}<button class="primary" id="editClient">Edit Customer</button>`;$('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;$('#editClient').onclick=()=>customerForm(i);attachFileButtons('customers',i)}
function policyForm(customerId='',direct=false){return window.NexuraClientProfile.choosePolicyCustomer(customerId);}

// Tile 4 finance
function finance(){return main('Finance',tab==='Cashbooks'?`<button class="primary" id="addBook">Add Cashbook</button>`:'',tabs(['Overview','Cashbooks','Receivables','Payables','Budgets','Recurring Transactions','Finance Audit','Payment Reminder','Transfers','Reconciliation'])+`<div id="financeArea"></div>`)}
function bookBalance(i){const b=get('cashbooks',i);return (Number(b?.opening)||0)+db.transactions.filter(t=>t.book===i&&!t.deletedAt).reduce((n,t)=>n+(t.type==='Credit'?1:-1)*Number(t.amount||0),0)}
function bookForm(recordId=''){const r=get('cashbooks',recordId)||{};nxCustomModal('cashbooks',r,r.id?'Edit Cashbook':'Add Cashbook',`<div class="grid">${field('name','Cashbook Name','text','required')}${select('accountType','Account Type',option('cash','Cash')+option('bank','Bank')+option('wallet','Digital Wallet'))}${field('opening','Opening Balance (Rs.) — negative allowed','number','step="any" required')}${field('dueDate','Payment Due Date','date')}${field('reminder','Payment Reminder','datetime-local')}</div>`,d=>{if(!Number.isFinite(Number(d.opening)))return false;if(r.id)update('cashbooks',r.id,d);else add('cashbooks',d)});for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e)e.value=v;}}
function nxStaffCashbook(staffId,create=false){
 const staff=get('staff',staffId);if(!staff||staff.deletedAt||staff.archivedAt)throw Error('Select an active staff member.');
 const label=staff.name+' ('+staff.code+')';
 const active=db.cashbooks.filter(b=>!b.deletedAt);
 const linked=active.find(b=>b.staffId===staffId);
 if(linked)return linked;
 const legacy=active.filter(b=>!b.staffId&&String(b.name||'').trim().toLowerCase()===label.toLowerCase());
 if(legacy.length>1)throw Error('Multiple matching staff cashbooks. Reconcile these books before adding a transaction.');
 if(!create)return legacy[0]||null;
 if(legacy[0]){if(!confirm('Link existing cashbook '+label+' to this staff profile?'))throw Error('Cashbook not linked.');return update('cashbooks',legacy[0].id,{staffId});}
 const bookId='staffbook-'+staffId;
 if(bookId.length>100||db.cashbooks.some(b=>b.id===bookId))throw Error('Staff cashbook ID unavailable; review archived cashbooks.');
 return add('cashbooks',{id:bookId,staffId,name:label,opening:'0',accountType:'cash'});
}
function transactionForm(type='Credit',staffContext='',customerContext='',recordId='',attachmentOnly=false){
const record=get('transactions',recordId);
nxCustomModal(attachmentOnly||record?.transferId?null:'transactions',record||{book:selectedBook,staffId:staffContext},record?(attachmentOnly?'Edit Transaction Attachment':'Edit Transaction'):type+' Transaction',`<div class="grid">${select('book','Cashbook',(staffContext&&!record?option('','Automatic staff cashbook'):option('','Select cashbook'))+db.cashbooks.filter(b=>!b.deletedAt).map(b=>option(b.id,b.name)).join(''),staffContext&&!record?'':'required')}${field('date','Date','date','required')}${select('type','Debit / Credit',(record&&!record.transferId?['Credit','Debit']:[type]).map(value=>option(value,value)).join(''))}${field('amount','Amount (Rs.)','number','required min="0.01" step="any"')}${select('personType','Account / Person',['Other','Staff','Customer'].map(x=>option(x,x)).join(''))}${select('personId','Linked Staff / Customer',option('','None')+db.staff.map(s=>option(s.id,'Staff · '+s.name)).join('')+db.customers.filter(c=>!c.deletedAt).map(c=>option(c.id,'Customer · '+c.name)).join(''))}${field('personName','Other Person Name')}${field('category','Category','text','maxlength="80"')}${field('reference','Voucher / Reference No.','text','maxlength="80"')}${select('reconciled','Reconciliation',option('','Open')+option('yes','Reconciled'))}${note('note','Details / Notes')}${attachmentControls(record||{},'transactions')}</div>`,async d=>{
if(staffContext&&!record){d.personType='Staff';d.personId=staffContext;}
const file=$('#recordFile').files[0];
if(!await attachmentAllowed(file,'transactions'))return false;
if(record&&(attachmentOnly||record.transferId))return !file||await saveRecordAttachment('transactions',record.id,file);
if(!Number.isFinite(Number(d.amount))||Number(d.amount)<=0)return false;const linked=get(d.personType==='Staff'?'staff':'customers',d.personId);if(d.personType!=='Other'&&(!linked|| (d.personType==='Staff'&&!db.staff.some(x=>x.id===d.personId))||(d.personType==='Customer'&&!db.customers.some(x=>x.id===d.personId)))){alert('Select a matching linked person');return false}if(d.personType==='Other')d.personId='';
if(d.personType==='Staff'&&!record){
 const existing=nxStaffCashbook(d.personId,false);
 if(staffContext||existing){
  if(d.book&&d.book!==existing?.id&&!confirm('A staff cashbook '+(existing?'already exists':'will be created')+'. Record this debit/credit in the staff cashbook instead?'))return false;
  d.book=nxStaffCashbook(d.personId,true).id;
 }
}
if(!get('cashbooks',d.book)||get('cashbooks',d.book).deletedAt){alert('Select an active cashbook');return false;}
if(get('cashbooks',d.book)?.staffId&&!(d.personType==='Staff'&&d.personId===get('cashbooks',d.book).staffId)){alert('This cashbook is linked to a different staff member.');return false;}
const saved=record?update('transactions',record.id,d):add('transactions',d);if(file&&!await saveRecordAttachment('transactions',saved.id,file)){transactionDetails(saved.id);alert('Transaction saved. Open Edit Attachment to retry the upload.');return false;}});if(record){const form=$('#editForm');for(const input of form.querySelectorAll('input:not([type=file]),select,textarea')){
 if(input.name&&record[input.name]!==undefined)input.value=record[input.name];
 if(attachmentOnly||record.transferId)input.disabled=true;
}
attachFileButtons('transactions',record.id);return;}$('#editForm').elements.date.value=now();if(selectedBook)$('#editForm').elements.book.value=selectedBook;if(staffContext){$('#editForm').elements.personType.value='Staff';$('#editForm').elements.personId.value=staffContext;$('#editForm').elements.book.value=nxStaffCashbook(staffContext,false)?.id||'';$('#editForm').elements.personType.disabled=true;$('#editForm').elements.personId.disabled=true;}if(customerContext){$('#editForm').elements.personType.value='Customer';$('#editForm').elements.personId.value=customerContext;}}
function transferForm(){modal('Transfer Between Cashbooks',`<div class="grid">${select('from','From Cashbook',db.cashbooks.filter(b=>!b.deletedAt).map(b=>option(b.id,b.name)).join(''))}${select('to','To Cashbook',db.cashbooks.filter(b=>!b.deletedAt).map(b=>option(b.id,b.name)).join(''))}${field('date','Date','date','required')}${field('amount','Amount (Rs.)','number','required min="0.01" step="any"')}${note('note','Details / Notes')}</div>`,d=>{if(!d.from||!d.to||d.from===d.to||get('cashbooks',d.from)?.deletedAt||get('cashbooks',d.to)?.deletedAt){alert('Choose two different active cashbooks');return false}const amount=Number(d.amount);if(!Number.isFinite(amount)||amount<=0||!get('cashbooks',d.from)||!get('cashbooks',d.to))return false;
const transferId=id(),createdAt=new Date().toISOString(),base={date:d.date,amount:d.amount,transferId,createdAt};
const previous=db.transactions;
db.transactions=[...previous,{...base,id:id(),book:d.from,type:'Debit',note:'Transfer out: '+d.note},
 {...base,id:id(),book:d.to,type:'Credit',note:'Transfer in: '+d.note}];
if(!save()){db.transactions=previous;return false;}});$('#editForm').elements.date.value=now()}
// Tile 5 file management

async function deleteFileRecord(recordId){const r=get('files',recordId);if(!r||r.deletedAt)return;if(r.policy||r.customer||r.taskId||db.movements.some(x=>x.file===r.id&&!x.deletedAt)){alert('This linked file is protected. Keep it in the record history.');return;}if(!await nxSafeDelete('files',r,'Remove file '+r.number+' from active listings? The cloud record is retained as a deletion marker.'))return;const marker={...r,deletedAt:new Date().toISOString()};const index=db.files.indexOf(r);db.files[index]=marker;if(!save()){db.files[index]=r;return;}render();}
async function importPolicyHolderFiles(file){
 if(!file||file.size>5000000)throw Error('Select a valid policy holder JSON file under 5 MB');
 const p=JSON.parse(await file.text());
 if(!['nexura-policy-holder-import-v1','nexura-combined-import-v1'].includes(p.format)||!Array.isArray(p.files)||p.files.length>10000)throw Error('Invalid policy holder package');
 const incoming=[],seen=new Set();
 for(const row of p.files){
 const fields=['id','number','name','phone','code','address','title','date','status','note'];
 if(!row||row.type!=='Policy Holder'||fields.some(k=>typeof row[k]!=='string'||row[k].length>20000)||!/^\d+$/.test(row.number)||row.id!=='legacy-file-'+row.number||seen.has(row.number))throw Error('Invalid or duplicate source ID');
 seen.add(row.number);
 const existing=db.files.find(f=>String(f.number)===row.number||f.id===row.id);
 if(existing){if(existing.id!==row.id)throw Error('File ID collision: '+row.number+' — import cancelled');continue;}
 incoming.push(Object.fromEntries([...fields,'type'].map(k=>[k,row[k]])));
 }
 const criteria=[];
 if(p.format==='nexura-combined-import-v1'){
 const routes={'regular-sr-sm':['Sales Representative','regular-sr-sm'],'regular-sm-ssm':['Sales Manager','regular-sm-ssm'],'regular-ssm-am-a':['Senior Sales Manager','am-a'],'regular-ssm-am-b':['Senior Sales Manager','am-b'],'fast-sr-sm':['Sales Representative','fast-sr-sm'],'fast-sm-ssm':['Sales Manager','fast-sm-ssm']};
 if(!Array.isArray(p.criteria)||p.criteria.length!==6||new Set(p.criteria.map(x=>x?.id)).size!==6)throw Error('Invalid criteria package');
 for(const r of p.criteria){const f=r.fieldPromotion;if(!Object.hasOwn(routes,r.id)||r.designation!==routes[r.id][0]||f?.route!==routes[r.id][1]||typeof r.title!=='string'||r.title.length>200||!Array.isArray(f.rules)||!f.rules.length||f.rules.length>30||f.rules.some(v=>typeof v!=='string'||v.length>2000)||typeof f.note!=='string'||f.note.length>3000)throw Error('Invalid criterion');
 if(db.criteria.some(x=>x.id===r.id))continue;
 const color=badgeColors.find(([v])=>!db.criteria.some(x=>x.color===v)&&!criteria.some(x=>x.color===v))?.[0];if(!color)throw Error('Not enough unused criteria colors');
 criteria.push({id:r.id,title:r.title,designation:r.designation,color,fresh:'',renewal:'',persistency:'',nop:'',yearRules:[],fieldPromotion:{route:f.route,rules:f.rules,note:f.note}});
 }}
 if(!incoming.length&&!criteria.length){alert('No new records to import.');return;}
 if(!confirm('Import '+incoming.length+' files and '+criteria.length+' criteria? Existing records will remain unchanged.'))return;
 const oldFiles=db.files,oldCriteria=db.criteria;db.files=[...oldFiles,...incoming];db.criteria=[...oldCriteria,...criteria];if(!save()){db.files=oldFiles;db.criteria=oldCriteria;return;}render();alert('Imported '+incoming.length+' files and '+criteria.length+' criteria locally. Use Sync Now to confirm cloud upload.');
}
document.getElementById('app').addEventListener('click',e=>{
 if(!e.target.closest('#nx-import-policy-files'))return;
 const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=()=>importPolicyHolderFiles(input.files[0]).catch(err=>alert(err.message));input.click();
});

function files(){return main('File Management',tab==='File Records'?'<button class="primary" data-open-file="">+ Add File</button>':'',tabs(['File Records','Archived Files','Head Office Dispatch','Custom Lists','Reference Library'])+(['File Records','Archived Files'].includes(tab)?'<div class="panel"><div class="row"><input id="fileSearch" type="search" placeholder="Live Search"></div><div id="fileTable"></div></div>':'<div id="nx-office-tools"></div>'))}
function linkedFileSeed(collection,record){
 const task=collection==='tasks'?record:null;
 const policy=collection==='policies'?record:get('policies',record.policy);
 const customer=collection==='customers'?record:get('customers',record.customer||policy?.customer);
 const title=record.title||record.name||policy?.number||'';
 return {
  title,name:customer?.name||title,phone:customer?.phone||'',address:customer?.address||'',
  code:String(policy?.number||customer?.nationalId||record.code||''),
  due:record.due||'',reminder:record.reminder||'',note:record.note||'',
  details:task?(task.subtasks||[]).map(step=>(step.done?'✓ ':'☐ ')+step.text).join('\n'):'',
  staff:collection==='staff'?record.id:record.staff||customer?.staff||'',
  customer:customer?.id||'',taskId:task?.id||record.taskId||'',
  workflowSource:{collection,recordId:record.id},sourceTitle:title
 };
}
function fileSourceLabel(file){
 const source=file.workflowSource;
 const task=get('tasks',file.taskId);
 if(task)return 'Task: '+task.title;
 const original=source&&Object.hasOwn(initial(),source.collection)?get(source.collection,source.recordId):null;
 return original||source?'Linked record: '+(original?.title||original?.name||original?.number||file.sourceTitle||source.recordId):file.taskId?'Linked task: '+file.taskId:'';
}
function fileReport(file){
 pdf((file.title||file.number||'File')+' — File Records Report',['File','Name','Date','Due Date','Reminder','Status','Linked Record','Note'],[[
  [file.number,file.title].filter(Boolean).join(' — '),file.name,file.date,file.due,file.reminder,file.status,fileSourceLabel(file),file.note
 ]]);
}
function fileForm(recordId='',seed={}){const r=get('files',recordId)||seed,number=r.number||'Pending cloud sync';nxCustomModal('files',r,r.id?'Edit File':'Add File',`<div class="grid">${field('name','Name/Father/Spouse Name')}${field('phone','Phone number','tel')}${note('address','Address')}${field('code','Code Number / Policy Number')}<div><label>File ID (automatic)</label><input name="number" readonly value="${esc(number)}"></div>${field('title','File Title','text','required')}${field('date','Date','date')}${field('due','Due Date','date')}${field('reminder','Reminder','datetime-local')}${select('status','File Status',Array.from(new Set(['Available','Issued Out','Returned','Archived',...(r.status?[r.status]:[])])).map(x=>option(x,x)).join(''))}${attachmentControls(r,'files')}${note('note','NOTE')}<details class="wide"><summary>Details</summary>${select('staff','Linked Staff / Team',staffOptions())}${select('customer','Linked Customers / Clients',clientOptions())}${note('details','Additional file-handling information')}</details></div>`,async d=>{const file=$('#recordFile')?.files?.[0];delete d.recordFile;d.type=r.type||'File Record';if(r.workflowSource){d.workflowSource=r.workflowSource;d.sourceTitle=r.sourceTitle||'';}if(r.taskId)d.taskId=r.taskId;if(!await attachmentAllowed(file,'files'))return false;d.number=get('files',r.id)?.number||r.number||'';d.numberPending=!d.number;const saved=r.id?update('files',r.id,d):add('files',d);if(file&&!await saveRecordAttachment('files',saved.id,file))return false;if(!r.id){render();nxFileNumberScreen(saved.id);return false;}});$('#editForm').elements.date.value=now();for(const [k,v] of Object.entries(r)){const e=$('#editForm').elements.namedItem(k);if(e&&typeof v==='string')e.value=v}if(r.id){
 attachFileButtons('files',r.id);
 const sourceLabel=fileSourceLabel(r);
 const summary=document.createElement('p');
 summary.textContent=sourceLabel;
 const report=document.createElement('button');
 report.type='button';
 report.className='secondary';
 report.textContent='File Report';
 report.onclick=()=>fileReport(r);
 $('#editForm').prepend(summary,report);

 const task=get('tasks',r.taskId);
 if(task){
  const openTask=document.createElement('button');
  openTask.type='button';
  openTask.className='secondary';
  openTask.textContent='Open Task: '+task.title;
  openTask.onclick=()=>taskView(task.id);
  $('#editForm').prepend(openTask);
 }else if(r.workflowSource){
  const openSource=document.createElement('button');
  openSource.type='button';
  openSource.className='secondary';
  openSource.textContent='Open Linked Record';
  openSource.onclick=()=>window.NexuraGlobalSearch?.go(r.workflowSource.collection,r.workflowSource.recordId);
  $('#editForm').prepend(openSource);
 }
}}
function movementForm(i){const f=get('files',i);if(!f)return;nxCustomModal('movements',{file:f.id},'File Movement — '+f.number,`<div class="grid">${select('action','Action',['Issued Out','Returned','Transfer','Archived','Available'].map(x=>option(x,x)).join(''))}${select('staff','Issued To / Transferred To',staffOptions())}${field('issueDate','Issue Date','date')}${field('expected','Expected Return Date','date')}${field('returned','Actual Return Date','date')}${note('note','Movement Notes')}</div>`,d=>{if(d.action==='Issued Out'&&!d.staff){alert('Select Issued To');return false}add('movements',{...d,file:i});update('files',i,{status:d.action==='Transfer'?'Issued Out':d.action})});$('#editForm').elements.issueDate.value=now()}
// dynamic list renderers
// Search and exports are scoped to the visible To-Do's or Diary / Tasks tab.
const taskBaseExportHead=['Title','Subtasks','Reminder Date & Time','Due Date','Assigned Staff','Phone','Status','NOTE'];
const taskExtraExportColumns=()=>nxPickColumns('tasks',[],['note']);
const taskExportHead=()=>[...taskBaseExportHead,...taskExtraExportColumns().map(c=>c.label)];
function taskExportRows(arr){return arr.map(t=>[t.title||'',(t.subtasks||[]).map(x=>(x.done?'[x] ':'[ ] ')+x.text).join('\n'),t.reminder||'',nxTaskDue(t),get('staff',t.staff)?.name||'',get('staff',t.staff)?.phone||'',nxTaskStatus(t),t.note||'',...nxColumnValues(taskExtraExportColumns(),t)])}
function shareTaskReport(arr){const lines=[window.NexuraReportIdentity?.get()?.office||'NEXURA+',taskExportHead().join(' | '),...taskExportRows(arr).map(row=>row.join(' | '))];const content=lines.join('\n');if(navigator.share){navigator.share({title:(window.NexuraReportIdentity?.get()?.office||'NEXURA+')+' '+tab,text:content}).catch(err=>{if(err.name!=='AbortError')alert('Sharing unavailable: '+err.message)})}else if(navigator.clipboard?.writeText){navigator.clipboard.writeText(content).then(()=>alert('Report copied. Paste it into WhatsApp or email.')).catch(()=>alert('Use CSV download to share this report.'))}else alert('Use CSV download to share this report.')}
const nxTaskFilterState={filter:'All',from:'',to:'',search:''};
function renderTaskFilter(){
 if(tile!==0&&!(tile===6&&tab==="To-Do's"))return;
 const search=$('#taskSearch');if(!search)return;
 search.value=nxTaskFilterState.search;
 const windowButton=$('#nx-task-window');
 let showAll=false;
 const apply=()=>{
  const q=search.value.trim().toLocaleLowerCase();
  const current=new Date();
  const today=nxOfficeDay(current);
  const localTime=today+'T'+new Intl.DateTimeFormat('en-GB',{timeZone:nxOfficeTimezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(current);
  let arr=db.tasks.filter(t=>{
   if(t.policy)return false;
   if(t.deletedAt)return false;
   if(t.expirySuperseded&&tab!=='Archived Tasks')return false;
   if(tab==='Archived Tasks')return t.status==='Completed';
   if(t.status==='Completed')return false;
   if(tab==="Diary / Tasks"&&!showAll){
    const end=nxRepeatNext(today,'months',1);
    const dates=[t.due,t.reminder?.slice(0,10)].filter(Boolean);
    return !dates.length||dates.some(date=>date<=end);
   }
   if(tab!=="To-Do's")return nxTaskUpcoming(t);
   return Boolean((t.due&&t.due<=today)||(t.reminder&&t.reminder<=localTime));
  });
  if(tile===6&&tab==="To-Do's")arr.push(...(window.NexuraPremiumReminders?.tasks()||[]));
  arr=arr.filter(t=>{
   if(!q)return true;
   const st=get('staff',t.staff)||{};
   return [JSON.stringify(t),JSON.stringify(st),staffName(t.staff),...(t.subtasks||[]).map(x=>JSON.stringify(x))].join(' ').toLocaleLowerCase().includes(q);
  }).sort((a,b)=>{
   const rank=t=>{
    const due=t.due||'', reminder=t.reminder?.slice(0,10)||'';
    if(due&&due<today)return ['0',due,'0'];
    const dates=[due,reminder].filter(Boolean).sort(), date=dates[0]||'9999';
    return ['1',date<today?today:date,due===date?'0':'1',t.reminder||''];
   };
   return rank(a).join('|').localeCompare(rank(b).join('|'));
  });
  $('#taskTable').innerHTML=taskTable(arr);
  $('#taskCount').textContent=arr.length+' matching record(s)';
  const openCount=document.getElementById('taskOpenCount');if(openCount)openCount.textContent=arr.filter(t=>t.status!=='Completed').length+' open';
  $$('[data-open-task]').forEach(b=>b.onclick=()=>b.dataset.openTask?taskView(b.dataset.openTask):taskForm());
  $$('[data-edit-task]').forEach(b=>b.onclick=()=>taskForm(b.dataset.editTask));
  document.querySelectorAll('#taskTable [data-premium-view]').forEach(button=>button.onclick=()=>window.NexuraPremiumReminders.view(button.dataset.premiumView));
  document.querySelectorAll('#taskTable [data-grid-task]').forEach(box=>box.onchange=()=>{
   try{taskCheck(get('tasks',box.dataset.gridTask),box.checked,box.dataset.gridSubtask===undefined?undefined:Number(box.dataset.gridSubtask));}
   catch(error){alert(error.message);}
   apply();
  });
  const prefix=nxReportFilename(tab);
  $('#taskCsv').onclick=()=>nxUseSelectedReport('#taskTable','csv',()=>csv(prefix,taskExportHead(),taskExportRows(arr)));
  $('#taskPdf').onclick=()=>nxUseSelectedReport('#taskTable','print',()=>pdf(arr.length===1?(arr[0].title||tab)+' — Task Report':tab+' Report',taskExportHead(),taskExportRows(arr),{completedLines:arr.map(task=>[
    String(task.title||'').split('\n').map(()=>task.status==='Completed'),
    (task.subtasks||[]).flatMap(item=>String(item.text).split('\n').map(()=>item.done))
  ])}));

 };
 search.oninput=window.NexuraWorkPerf.debounce(()=>{nxTaskFilterState.search=search.value;apply()});
 if(windowButton)windowButton.onclick=()=>{showAll=!showAll;windowButton.textContent=showAll?'Next Month Only':'Show All';apply();};
 apply();
}

function staffAchievements(staffId,period={}){
 return window.NexuraTeamPerformance.create(db).calculate(staffId,period);
}
function staffRequirementAssessment(staffId,rule){
 return window.NexuraTeamPerformance.create(db).assess(staffId,rule,{asOf:now()});
}
function requirementMet(rule,staffId,engine=null){
 if(rule.regularPromotion||rule.fieldPromotion)return false; // official verification remains independent
 return (engine?engine.assess(staffId,rule,{asOf:now()}):staffRequirementAssessment(staffId,rule)).complete;
}
function nxAreaForStaff(staff){
 const seen=new Set();let current=staff;
 while(current&&!seen.has(current.id)){seen.add(current.id);if(current.designation==='Area Manager')return current.id;current=get('staff',current.manager);}
 return window.NexuraTeamAccess?.areaId||'';
}
function nxCriterionApplies(record,staff){return !record.deletedAt&&(!record.areaId||record.areaId===nxAreaForStaff(staff));}
function staffQualification(staff){const engine=window.NexuraTeamPerformance.create(db),ach=engine.calculate(staff.id);return {
 promotion:(db.criteria||[]).filter(c=>nxCriterionApplies(c,staff)&&c.designation===staff.designation&&((c.regularPromotion||c.fieldPromotion?.route)?window.NexuraPromotionEngine?.evaluate(staff,c,db.performanceEntries||[])?.complete:requirementMet(c,staff.id,engine))),
 targets:(db.targets||[]).filter(t=>nxCriterionApplies(t,staff)&&(t.staff===staff.id||(!t.staff&&t.designation===staff.designation))&&requirementMet(t,staff.id,engine)),ach};}
function renderStaff(){if(tile!==1)return;

const head=['Name/Father/Spouse Name','Code','Designation','Phone','Address','National ID','Appointment','Expiry Date','Manager'];
const controls=['staffSearch','staffDesignation','staffManager','staffFrom','staffTo','nx-show-archived-staff'];
if(nxCanManageTeam()&&$('#staffListing'))$('#staffListing').insertAdjacentHTML('beforebegin','<label><input id="nx-show-archived-staff" type="checkbox"> Show removed staff</label>');
const draw=()=>{const q=($('#staffSearch')?.value||'').trim().toLowerCase(),d=$('#staffDesignation')?.value||'',m=$('#staffManager')?.value||'',from=$('#staffFrom')?.value||'',to=$('#staffTo')?.value||'';
const rank={'Area Manager':0,'Senior Sales Manager':1,'Sales Manager':2,'Sales Representative':3};
const arr=hierarchyOrderedStaff().filter(x=>!x.deletedAt&&Boolean(x.archivedAt)===Boolean($('#nx-show-archived-staff')?.checked)&&(JSON.stringify(x)+' '+staffName(x.manager)).toLowerCase().includes(q)&&(!d||x.designation===d)&&(!m||x.id===m||descendants(m).has(x.id))&&(!from||(x.expiryDate||'')>=from)&&(!to||(x.expiryDate||'')<=to));
const extra=nxPickColumns('staff');
const rows=arr.map(x=>[x.name,x.code,x.designation,x.phone,x.address,x.nationalId,x.appointment,x.expiryDate,staffName(x.manager)]);
$('#staffListing').innerHTML=nxExpandedTable([...head,'Actions'],arr,x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.code)}</td><td>${esc(x.designation)}</td><td>${esc(x.phone)}</td><td>${esc(x.address||'—')}</td><td>${esc(x.nationalId)}</td><td>${esc(x.appointment)}</td><td>${esc(x.expiryDate||'—')}</td><td>${esc(staffName(x.manager))}</td><td><div class="nx-row-actions"><button type="button" class="secondary small" data-staff-profile="${esc(x.id)}">Profile</button><button type="button" class="secondary small" data-view-performance="${esc(x.id)}">View Performance</button></div></td></tr>`,extra);
$('#staffCount').textContent=arr.length+' / '+db.staff.length+' staff';
$$('[data-staff-profile]').forEach(b=>b.onclick=()=>staffProfile(b.dataset.staffProfile));$$('[data-open-staff]').forEach(b=>b.onclick=()=>staffForm(b.dataset.openStaff));$$('[data-view-performance]').forEach(b=>b.onclick=()=>window.NexuraStaffProfile.openPerformance(b.dataset.viewPerformance));
const report=nxExpandedExport(head,rows,arr,extra);$('#staffCsv').onclick=()=>nxUseSelectedReport('#staffListing','csv',()=>csv('nexura-staff-team',report.headers,report.rows));$('#staffPdf').onclick=()=>nxUseSelectedReport('#staffListing','print',()=>pdf('Staff / Team',report.headers,report.rows));};
controls.forEach(k=>{const e=$('#'+k);if(e){e.oninput=e.type==="search"?window.NexuraWorkPerf.debounce(draw):null;e.onchange=draw}});if($('#staffListing'))draw();
$$('[data-subtab]').forEach(b=>b.onclick=()=>{const next=b.dataset.subtab;nxRouteChange(()=>{subtab=subtab===next?'':next;render();nxFocusFunctionTile('subtab',next);});});
const move=$('#staffMove'),targets=$('#staffTargets');
if(move&&subtab){if(subtab==='Hierarchy Check')renderHierarchyCheck(move);else renderStaffHierarchy(move);}
const hierarchyCheck=$('#nx-hierarchy-audit');if(hierarchyCheck)hierarchyCheck.onclick=()=>{tab='Hierarchy / Transfers';subtab='Hierarchy Check';render();};

if(targets&&subtab){if(['Performance','Previous Performance'].includes(subtab)){targets.innerHTML=`<div class="row"><h3>Previous Performance</h3>${nxCanRecordPreviousPerformance()?'<button type="button" class="primary" id="newPerformance">+ Add Previous Performance</button>':''}</div><p class="muted">Choose any active staff member, including SR, SM, SSM and Area Manager. Previous performance is credited only to that member. Live policy and renewal credit remains separate.</p><div id="nx-previous-performance-table"></div>`;const add=$('#newPerformance');if(add)add.onclick=()=>performanceForm();const perf=$('#nx-previous-performance-table');const entries=(db.performanceEntries||[]).filter(e=>!e.deletedAt&&get('staff',e.staff));perf.innerHTML=nxFullRecordTable('performanceEntries',nxRecentRecords(entries),()=>undefined,e=>nxCanRecordPreviousPerformance()?'<button type="button" class="secondary small" data-performance-edit="'+esc(e.id)+'">View / Edit</button>':'');perf.querySelectorAll('[data-performance-edit]').forEach(b=>b.onclick=()=>performanceForm('',b.dataset.performanceEdit))}else{nxCriteriaTargetsPanel(targets,subtab==='Target');}}}
function nxCriteriaTargetsPanel(host,isTarget){
 const arr=db[isTarget?'targets':'criteria'].filter(x=>!x.deletedAt);
 const editable=r=>isTarget?nxCanEditTarget(r):nxCanEditCriterion(r);
 const canAdd=isTarget?nxCanEditTarget(null):nxCanEditCriteria();
 host.innerHTML='<div class="row"><h3>'+ (isTarget?'Targets':'Promotion Criteria')+'</h3>'+(canAdd?'<button type="button" class="primary" id="newCriterion">+ Add '+(isTarget?'Target':'Criteria')+'</button>':'')+'</div>'+
 nxExpandedTable(['Title / Purpose','Color',isTarget?'Staff':'Designation','Fresh/FYP','Renewal Collection','Persistency %','NOP','Action'],arr,r=>'<tr><td>'+esc(r.title||'Untitled')+'</td><td>'+tickHTML(r,isTarget)+'</td><td>'+esc(isTarget?(r.staff?staffName(r.staff):r.designation||'Unassigned'):r.designation||'Any designation')+'</td><td>'+money(r.fresh)+'</td><td>'+money(r.renewal)+'</td><td>'+esc(r.persistency||'—')+'</td><td>'+esc(r.nop||'—')+'</td><td><button type="button" class="secondary small" data-edit-criterion="'+esc(r.id)+'">'+(editable(r)?'View / Edit':'View')+'</button>'+(editable(r)?' <button type="button" class="danger small" data-delete-criterion="'+esc(r.id)+'">Delete</button>':'')+'</td></tr>',nxPickColumns(isTarget?'targets':'criteria',[],isTarget?[]:['staff','designation'])) ;
 const addButton=host.querySelector('#newCriterion');if(addButton)addButton.onclick=()=>criterionForm(isTarget);
 host.querySelectorAll('[data-edit-criterion]').forEach(b=>b.onclick=()=>criterionForm(isTarget,b.dataset.editCriterion));
 host.querySelectorAll('[data-delete-criterion]').forEach(b=>b.onclick=async()=>{const coll=isTarget?'targets':'criteria',record=get(coll,b.dataset.deleteCriterion);if(!record||!editable(record)){alert('Unauthorized');return;}if(await nxSafeDelete(coll,record,'Remove '+record.title+'? Performance history will remain.')){update(coll,record.id,{deletedAt:new Date().toISOString()});nxCriteriaTargetsPanel(host,isTarget);}});
}
function nxOpenCriteriaTargets(isTarget=null){
 if(!window.NexuraTeamAccess&&!nxCanEditCriteria())return;
 $('#modalBody').innerHTML=nxCloseMarkup+'<h2>Criteria &amp; Targets</h2><div class="nx-function-tiles nx-function-tiles-nested" role="group" aria-label="Criteria and Targets"><button type="button" class="nx-function-tile" id="nx-view-criteria">Promotion Criteria</button><button type="button" class="nx-function-tile" id="nx-view-targets">Targets</button></div><div id="nx-criteria-target-list"></div>';
 $('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;
 let selected=null;
 const show=target=>{
  selected=selected===target?null:target;
  for(const [id,active] of [['nx-view-criteria',selected===false],['nx-view-targets',selected===true]]){const button=$('#'+id);button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}
  const host=$('#nx-criteria-target-list');if(selected===null)host.replaceChildren();else nxCriteriaTargetsPanel(host,selected);
 };
 $('#nx-view-criteria').onclick=()=>show(false);$('#nx-view-targets').onclick=()=>show(true);show(isTarget);
}

function customerTableRow(client){
 const names=(client.proposals||[]).filter(proposal=>!proposal.deletedAt)
  .map(proposal=>window.NexuraClientProfile?.proposalName(proposal)||proposal.plan).filter(Boolean);
 const discussed=client.proposalChecked||names.length?'✓':'';
 // Display the pending payment amount only; submission date has its own column.
 const history=Array.isArray(client.payments)?client.payments:[];
 const amount=history.length?history.filter(p=>!p.deletedAt&&!p.policyId&&!p.postedAt).reduce((sum,p)=>sum+(Number(p.amount)>0?Number(p.amount):0),0):Number(client.submissionAmount);
 const submission=Number.isFinite(amount)&&amount>0?money(amount):'—';
 return [client.name,client.phone,client.address,client.meeting,customerHierarchy(client.staff),[...new Set(names)].join(' · '),discussed,submission];
}
function renderCustomers(){if(tile!==2)return;if(['Proposal Dashboard','Case Tracking'].includes(tab)){window.NexuraClientProfile.renderProposalWorkspace(tab);return;}const rep=$('#customerRep'),search=$('#clientSearch'),from=$('#clientFrom'),to=$('#clientTo'),status=$('#submissionStatus');const addButton=$('#customerAddButton');addButton.onclick=()=>window.NexuraClientProfile.chooseRepresentative();const draw=()=>{addButton.disabled=false;const q=search.value.trim().toLowerCase(),r=rep?.value||'',f=from?.value||'',t=to?.value||'',issued=tab===stages[2]||tab===stages[3];let head=[],data=[],arr=[],extra=[];if(issued){arr=db.policies.filter(p=>(tab===stages[2]?!p.archived:p.archived)&&(!r||p.staff===r)&&customerDateMatch(p.risk,f,t)&&(JSON.stringify(p)+' '+JSON.stringify(get('customers',p.customer)||{})+' '+customerHierarchy(p.staff)).toLowerCase().includes(q));head=['Name/Father/Spouse Name','Phone','Policy Number','Premium Rs','Premium Category','Risk Date','Due Date','Address','Complete Hierarchy'];extra=nxPickColumns('policies',[],['name','phone','number','premium','premiumCategory','risk','due','address']);data=arr.map(p=>[clientName(p.customer),get('customers',p.customer)?.phone,p.number,p.premium,p.premiumCategory||'first',p.risk,p.due,get('customers',p.customer)?.address,customerHierarchy(p.staff)]);$('#clientTable').innerHTML=`<div class="row start"><button class="primary" id="directPolicy">+ Direct Policy Entry</button></div>`+nxExpandedTable([...head,'Profile'],arr,p=>`<tr><td>${esc(get('customers',p.customer)?.name||p.name||'—')}</td><td>${esc(get('customers',p.customer)?.phone||p.phone||'—')}</td><td>${esc(p.number)}</td><td>${money(p.premium)}</td><td>${esc(p.premiumCategory||'first')}</td><td>${esc(p.risk)}</td><td>${esc(p.due)}</td><td>${esc(get('customers',p.customer)?.address||p.address||'—')}</td><td>${esc(p.importChannel||p.hierarchySnapshot||customerHierarchy(p.staff))}</td><td><button class="secondary small" data-client-profile="${esc(p.customer)}">View</button></td></tr>`,extra);$('#directPolicy').onclick=()=>policyForm()}else{arr=db.customers.filter(c=>!c.deletedAt&&(window.NexuraClientProfile.journeyStage(c)===tab||(tab===stages[1]&&(c.payments||[]).some(p=>!p.deletedAt&&!p.policyId&&!p.postedAt)))&&(!r||c.staff===r)&&customerDateMatch(tab===stages[1]?c.submissionDate||c.createdAt?.slice(0,10):c.meeting?.slice(0,10)||c.createdAt?.slice(0,10),f,t)&&(!status?.value||(status.value==='pending'?!db.policies.some(p=>p.customer===c.id):db.policies.some(p=>p.customer===c.id)))&&(JSON.stringify(c)+' '+staffName(c.staff)+' '+customerHierarchy(c.staff)).toLowerCase().includes(q));head=['Name/Father/Spouse Name','Phone','Address','Meeting / Follow-up','Complete Channel','Proposal','Proposal Discussed','Submission Status'];extra=nxPickColumns('customers');data=arr.map(customerTableRow);$('#clientTable').innerHTML=nxExpandedTable([...head,'Actions'],arr,c=>`<tr>${customerTableRow(c).map(value=>'<td>'+esc(value)+'</td>').join('')}<td>${window.NexuraClientProfile.rowActions(c)}</td></tr>`,extra);if(tab===stages[1]){const api=window.NexuraClientProfile,visibleIds=new Set(arr.map(c=>c.id));
// Retain cheque payment history in this workspace even after policy issuance.
const paymentRows=db.customers.filter(c=>!c.deletedAt&&(!r||c.staff===r)&&(!status?.value||(status.value==='pending'?!db.policies.some(p=>p.customer===c.id):db.policies.some(p=>p.customer===c.id)))&&(JSON.stringify(c)+' '+staffName(c.staff)+' '+customerHierarchy(c.staff)).toLowerCase().includes(q)).flatMap(c=>(Array.isArray(c.payments)?c.payments:[]).filter(p=>!p.deletedAt&&(visibleIds.has(c.id)||p.paymentMode==='cheque'&&customerDateMatch(p.date,f,t))).map(payment=>({customer:c,payment})));
const pendingCheques=paymentRows.filter(r=>api.needsChequeClearance(r.payment)).length;$('#clientTable').insertAdjacentHTML('beforeend','<details'+(paymentRows.some(r=>r.payment.paymentMode==='cheque')?' open':'')+'><summary>Submission / Payment Records ('+paymentRows.length+')'+(pendingCheques?' · '+pendingCheques+' awaiting cheque clearance':'')+'</summary>'+nxExpandedTable(['Client','Sales Representative','Actions'],paymentRows,r=>'<tr><td>'+esc(r.customer.name)+'</td><td>'+esc(staffName(r.customer.staff))+'</td><td>'+api.paymentRowActions(r.customer,r.payment)+'</td></tr>',nxPickColumns('payments'),r=>r.payment,r=>r.customer)+'</details>');}window.NexuraClientProfile.bindRowActions($('#clientTable'));$$('#clientTable [data-remove-client-payment]').forEach(button=>button.onclick=()=>{const c=get('customers',button.dataset.paymentClient),p=c?.payments?.find(row=>row.id===button.dataset.removeClientPayment&&!row.deletedAt);if(p)window.NexuraClientProfile.removeClientProgress(c,'payments',p,false);});}$$('[data-client-profile]').forEach(b=>b.onclick=()=>clientProfile(b.dataset.clientProfile));$('#clientCount').textContent=`${arr.length} record(s) · ${tab}`;const report=nxExpandedExport(head,data,arr,extra);$('#clientCsv').onclick=()=>nxUseSelectedReport('#clientTable','csv',()=>csv('nexura-clients-'+tab.replace(/[^a-z]+/gi,'-'),report.headers,report.rows));$('#clientPdf').onclick=()=>nxUseSelectedReport('#clientTable','print',()=>pdf('Customers / Clients — '+tab,report.headers,report.rows))};[rep,search,from,to,status].filter(Boolean).forEach(el=>{el.oninput=el===search?window.NexuraWorkPerf.debounce(draw):null;el.onchange=draw});draw()}
function progressCustomer(i){const c=get('customers',i);if(!c)return;if(window.NexuraClientProfile){if(c.stage===stages[0]){update('customers',i,{stage:stages[1]});tab=stages[1];render();}window.NexuraClientProfile.open(i,'Proposals');return;}if(c.stage===stages[0]){update('customers',i,{stage:stages[1]});logClient(c,'Moved to Proposal Discussed / Submission');clientProgressForm(i)}else if(c.stage===stages[1]){if(c.proposalChecked&&c.submissionChecked){if(confirm('Both stages complete. Proceed to Policy Issued?'))policyForm(i);else clientProgressForm(i)}else clientProgressForm(i)}}

function transactionDetails(recordId){
 const record=get('transactions',recordId);if(!record)return;
 const actions=record.attachmentId?'<div class="row start">'+['Preview','Download','Print'].map(label=>'<button type="button" class="secondary small" data-file-action="'+label.toLowerCase()+'">'+label+'</button>').join('')+'</div>':'';
 modal('Transaction Details','<p>'+esc(record.date)+' · '+esc(record.type)+' · '+money(record.amount)+'</p><p>'+esc(record.note||'No notes')+'</p><p>'+esc(record.attachmentName||record.attachment||'No attachment')+'</p>'+(window.NexuraCustomFields?.display('transactions',record)||'')+actions+
 '<button type="button" class="secondary" id="nx-print-voucher">Print Voucher</button>'+(
 document.body.dataset.nxRole==='viewer'||record.officeSettlement?'':'<button type="button" class="secondary" id="nx-edit-transaction-file">Edit Attachment</button>'+(!record.transferId&&!record.officeSettlement?'<button type="button" class="secondary" id="nx-edit-transaction">Edit Transaction</button>':'')+''),()=>true);
 $('#editForm [type=submit]').hidden=true;
 $('#nx-print-voucher').onclick=()=>window.NexuraFinance?.voucher(record);
 const edit=$('#nx-edit-transaction-file');
 if(edit)edit.onclick=()=>transactionForm(record.type,'','',record.id,true);
 const editTransaction=$('#nx-edit-transaction');
 if(editTransaction)editTransaction.onclick=()=>transactionForm(record.type,'','',record.id);
 attachFileButtons('transactions',record.id);
}
async function deleteSettledCashbook(book){
 if(!book||book.deletedAt||Math.round(bookBalance(book.id)*100)!==0||document.body.dataset.nxRole==='viewer')return;
 if(book.staffId||db.transactions.some(t=>t.book===book.id||t.cashbook===book.id||t.bookId===book.id)){alert('Cashbooks with staff or transaction history are protected.');return;}if(!await nxSafeDelete('cashbooks',book,'Remove this empty cashbook?'))return;if(db.transactions.some(t=>t.book===book.id||t.cashbook===book.id||t.bookId===book.id))return;
 update('cashbooks',book.id,{deletedAt:new Date().toISOString()});
 selectedBook='';render();
}
function renderFinance(){if(tile!==3)return;const area=$('#financeArea');if(window.NexuraOfficeOperations?.financeViews[tab]){window.NexuraOfficeOperations.renderFinance(area,tab);return;}if(tab==='Overview'){window.NexuraFinance?.render(area);return;}if(tab==='Reconciliation'){window.NexuraFinance?.reconcile(area);return;}if(tab==='Cashbooks'){
const book=db.cashbooks.find(b=>b.id===selectedBook&&!b.deletedAt);
if(!book){area.innerHTML=nxExpandedTable(['Cashbook','Account Type','Balance','Status','Action'],db.cashbooks.filter(b=>!b.deletedAt),b=>`<tr><td>${esc(b.name)}</td><td>${esc(window.NexuraFinance.accountType(b))}</td><td>${money(bookBalance(b.id))}</td><td>${bookBalance(b.id)<0?'Debit balance':'Credit / settled'}</td><td><button class="secondary" data-select-book="${esc(b.id)}">Profile</button></td></tr>`,nxPickColumns('cashbooks'));$$('[data-select-book]').forEach(b=>b.onclick=()=>{selectedBook=b.dataset.selectBook;render()});}
else{const rs=window.NexuraFinance.ledger(book,db.transactions);area.innerHTML=`<div class="panel"><div class="nx-cashbook-heading"><h3>${esc(book.name)} · ${money(bookBalance(book.id))}</h3><div class="nx-cashbook-money"><button class="primary" id="credit">Credit</button><button class="danger" id="debit">Debit</button></div></div><div class="nx-cashbook-secondary"><button class="secondary" id="backBooks">All Cashbooks</button><button class="secondary" id="editBook">Edit Cashbook / Reminder</button>${Math.round(bookBalance(book.id)*100)===0&&!book.staffId&&!db.transactions.some(t=>t.book===book.id)&&document.body.dataset.nxRole!=='viewer'?'<button type="button" class="danger" id="nx-delete-book">Delete Settled Cashbook</button>':''}</div>`+nxExpandedTable(['Date','Type','Amount','Running Balance','Person','Category','Reference','Reconciliation','Notes','Action'],rs,({record:t,balance})=>`<tr><td>${esc(t.date)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td><td>${money(balance)}</td><td>${esc(t.personName||(t.personType==='Customer'?clientName(t.personId):staffName(t.personId)))}</td><td>${esc(t.category||'')}</td><td>${esc(t.reference||'')}</td><td>${t.reconciled==='yes'?'Reconciled':'Open'}</td><td>${esc(t.note)}</td><td><button class="secondary small" data-view-tx="${esc(t.id)}">View</button></td></tr>`,nxPickColumns('transactions'),r=>r.record)+ '</div>';$('#backBooks').onclick=()=>{selectedBook='';render()};$('#editBook').onclick=()=>bookForm(book.id);$('#credit').onclick=()=>transactionForm('Credit');$('#debit').onclick=()=>transactionForm('Debit');const remove=$('#nx-delete-book');if(remove)remove.onclick=()=>deleteSettledCashbook(book);
$$('[data-view-tx]').forEach(b=>b.onclick=()=>transactionDetails(b.dataset.viewTx));}
$('#addBook').onclick=()=>bookForm();
}else if(tab==='Payment Reminder'){area.innerHTML=nxExpandedTable(['Cashbook','Debit balance','Due date','Reminder','Action'],db.cashbooks.filter(b=>!b.deletedAt&&bookBalance(b.id)<0),b=>`<tr><td>${esc(b.name)}</td><td>${money(Math.abs(bookBalance(b.id)))}</td><td>${esc(b.dueDate||'Not set')}</td><td>${esc(b.reminder||'Not set')}</td><td><button class="secondary" data-reminder-book="${esc(b.id)}">Edit Reminder</button></td></tr>`,nxPickColumns('cashbooks',['Payment Due Date','Payment Reminder'],['dueDate','reminder']));$$('[data-reminder-book]').forEach(b=>b.onclick=()=>bookForm(b.dataset.reminderBook));}
else{area.innerHTML=`<div class="panel"><p>Transfers create a linked Debit and Credit in two separate cashbooks.</p><button class="primary" id="transfer">+ Transfer Between Cashbooks</button></div>`;$('#transfer').onclick=transferForm;const pairs=new Map();for(const t of db.transactions.filter(t=>t.transferId&&!t.deletedAt)){const group=pairs.get(t.transferId)||[];group.push(t);pairs.set(t.transferId,group);}const transfers=[...pairs.values()].filter(group=>group.length===2&&group.some(t=>t.type==='Debit')&&group.some(t=>t.type==='Credit')).map(group=>({from:group.find(t=>t.type==='Debit'),to:group.find(t=>t.type==='Credit')})).filter(r=>get('cashbooks',r.from.book)&&get('cashbooks',r.to.book));area.insertAdjacentHTML('beforeend',table(['From Cashbook','To Cashbook','Date','Amount (Rs.)','Details / Notes'],transfers,r=>'<tr>'+[get('cashbooks',r.from.book).name,get('cashbooks',r.to.book).name,r.from.date,r.from.amount,String(r.from.note||'').replace(/^Transfer out: /,'')].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>'));}}
function nxFileDispatchDates(fileId){
 return [...new Set(db.dispatches.filter(dispatch=>!dispatch.deletedAt&&dispatch.date&&window.NexuraOfficeTools?.dispatchLinksFile(dispatch,fileId))
  .map(dispatch=>dispatch.date))].sort().reverse().map(nxDateDisplay);
}
function renderFiles(){if(tile!==4)return;if(tab==='Reference Library'){window.NexuraReferenceLibrary?.render();return;}if(!['File Records','Archived Files'].includes(tab)){window.NexuraOfficeTools?.render();return;}const search=$('#fileSearch'),status=$('#fileStatus');const draw=()=>{const q=search.value.toLowerCase(),st=status?.value||'All';const types={'Policy Holder Files':'Policy Holder','Staff / Team Files':'Staff / Team','Office Files':'Office'};const arr=nxRecentRecords(db.files.filter(f=>!f.deletedAt&&f.type!=='Reference Document'&&(tab==='Archived Files'?f.status==='Archived':f.status!=='Archived')&&(st==='All'||f.status===st)&&JSON.stringify(f).toLowerCase().includes(q)));$('#fileTable').innerHTML=nxExpandedTable(['File Number','File Title','Name/Father/Spouse Name','Phone / WhatsApp','Address','Code Number / Policy Number','File Status','Date','Due Date','Linked Record','Details'],arr,f=>`<tr><td>${esc(f.number||"Pending cloud sync")}</td><td>${esc(f.title)}</td><td>${esc(f.name)}</td><td>${esc(f.phone||'—')}</td><td>${esc(f.address||'—')}</td><td>${esc(f.code)}</td><td>${esc(f.status)}</td><td>${esc(f.date)}</td><td>${esc(f.due||"—")}</td><td>${esc(fileSourceLabel(f)||"—")}</td><td><button class="secondary small" data-edit-file="${esc(f.id)}">View / Edit</button> <button class="secondary small" data-move="${esc(f.id)}">Issue / Return / Transfer</button> <button class="secondary small" data-dispatch-file="${esc(f.id)}">Dispatch</button> <span class="nx-file-dispatch-dates">${esc(nxFileDispatchDates(f.id).join(", "))}</span> <button class="secondary small" data-archive-file="${esc(f.id)}">${f.status==='Archived'?'Restore':'Archive'}</button></td></tr>`,[...nxPickColumns('files'),{label:'Dispatch Dates',read:f=>nxFileDispatchDates(f.id).join(', ')}]);const visibleIds=new Set(arr.map(f=>f.id));const moves=(db.movements||[]).filter(m=>!m.deletedAt&&visibleIds.has(m.file));$('#fileTable').insertAdjacentHTML('beforeend','<details><summary>File Movement History ('+moves.length+')</summary>'+nxFullRecordTable('movements',nxRecentRecords(moves))+'</details>');$$('[data-archive-file]').forEach(b=>b.onclick=()=>{const f=get('files',b.dataset.archiveFile);if(f&&confirm(f.status==='Archived'?'Restore file?':'Archive file and retain all details?')){const archived=f.status==='Archived';update('files',f.id,{status:archived?(f.previousFileStatus||'Available'):'Archived',previousFileStatus:archived?'':f.status});render();}});$$('[data-dispatch-file]').forEach(b=>b.onclick=()=>window.NexuraOfficeTools?.dispatchFile(b.dataset.dispatchFile));$$('[data-edit-file]').forEach(b=>b.onclick=()=>fileForm(b.dataset.editFile));$$('[data-move]').forEach(b=>b.onclick=()=>movementForm(b.dataset.move))};search.oninput=window.NexuraWorkPerf.debounce(draw);if(status)status.onchange=draw;draw()}
const originalRender=render;render=function(){originalRender();if(document.body.dataset.nxRole==='unlinked'||tab===null)return;const inbox=$('#nx-report-inbox');if(inbox)window.NexuraOfficeOperations?.renderReports(inbox);renderTaskFilter();renderStaff();renderCustomers();renderFinance();renderFiles();window.NexuraGlobalSearch?.render();window.NexuraOfficeAccounts?.loadAccounts();window.NexuraOfficeAccounts?.loadAssignments();window.NexuraManual?.render()};

// NEXURA+ Security Patch 03
function validateNexuraBackup(payload) {
  const plain = v => v !== null &&
    typeof v === 'object' && !Array.isArray(v);

  if (!plain(payload) ||
      payload.format !== 'nexura-v2-clean-test' ||
      !plain(payload.data)) {
    throw Error('Invalid NEXURA+ backup format');
  }

  function inspect(value, depth = 0) {
    if (depth > 20)
      throw Error('Backup structure too complex');

    if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        if (['__proto__','constructor','prototype']
            .includes(key)) {
          throw Error('Unsafe backup property');
        }
        inspect(value[key], depth + 1);
      }
    }
  }

  inspect(payload);

  const result = initial();

  for (const key of Object.keys(payload.data)) {
    if (!Object.hasOwn(result,key))
      throw Error('Unknown collection: ' + key);
  }

  for (const key of ['staff','tasks']) {
    if (!Array.isArray(payload.data[key]))
      throw Error('Missing collection: ' + key);
  }

  for (const key of Object.keys(result)) {
    if (!Object.hasOwn(payload.data,key)) continue;

    const records = payload.data[key];

    if (!Array.isArray(records))
      throw Error('Invalid collection: ' + key);

    const ids = new Set();

    for (const record of records) {
      if (!plain(record) ||
          typeof record.id !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(record.id))
        throw Error('Invalid record ID in ' + key);

      if (ids.has(record.id))
        throw Error('Duplicate record ID in ' + key);

      ids.add(record.id);

      for (const field of [
        'subtasks','history','yearRules'
      ]) {
        if (record[field] != null &&
            (!Array.isArray(record[field]) ||
             !record[field].every(plain)))
          throw Error('Invalid field: ' + field);
      }
    }

    result[key] = records;
  }

  return result;
}

$('#backup').onclick=()=>download('NEXURA_Plus_v2_CLEAN_TEST_BACKUP_'+now()+'.json',JSON.stringify({format:'nexura-v2-clean-test',data:db},null,2),'application/json');
$('#import').onclick=()=>$('#backupFile').click();$('#backupFile').onchange=async e=>{
  const f=e.target.files[0];
  if(!f)return;

  try {
    if(f.size > 50 * 1024 * 1024)
      throw Error('Backup exceeds 50 MB');

    const payload=JSON.parse(await f.text());
    await window.NexuraVerifyImportAdmin();
    if(nxAccount.teamVersion&&payload?.format!=='nexura-v2-clean-test')throw Error('Special office and criteria imports require Super Admin.');
    if(['nexura-policy-holder-import-v1','nexura-combined-import-v1'].includes(payload?.format)){
      await importPolicyHolderFiles(f);
      return;
    }
    if(['nexura-unified-promotion-v2','nexura-field-promotion-v1','nexura-regular-promotion-v1'].includes(payload?.format)){
      await importRegularCriteria(f);
      return;
    }
    const next=validateNexuraBackup(payload);
    if(nxAccount.teamVersion){
     const own=window.NexuraTeamAccess?.staffId,ids=new Set(db.staff.filter(s=>!s.deletedAt&&!s.archivedAt).map(s=>s.id));
     if(!own||!ids.has(own))throw Error('Staff scope has not been loaded');
     // Restore only explicitly staff-attributed records into the current scope; D1 revalidates every upload.
     const role=document.body.dataset.nxRole,area=window.NexuraTeamAccess.areaId,allowed=(type,id)=>!id||db[type].some(r=>r.id===id&&!r.deletedAt)||next[type]?.some(r=>r.id===id);
     const rules={
      customFieldDefs:r=>role==='admin'&&!!area&&r.areaId===area,
      staff:r=>['admin','manager'].includes(role)&&r.id!==own&&ids.has(r.manager)&&designations.indexOf(r.designation)<designations.indexOf(get('staff',r.manager)?.designation),
      customers:r=>ids.has(r.staff),tasks:r=>ids.has(r.staff)&&allowed('customers',r.customer)&&allowed('policies',r.policy),
      criteria:r=>role==='admin'&&r.areaId===area,targets:r=>role==='admin'&&r.areaId===area&&(!r.staff||ids.has(r.staff)),
      performanceEntries:r=>role==='admin'&&ids.has(r.staff)||role==='manager'&&r.staff!==own&&ids.has(r.staff),
      cashbooks:r=>ids.has(r.staffId)||!r.staffId&&r.nxScopeStaff===own,
      policies:r=>ids.has(r.staff)&&r.customer&&allowed('customers',r.customer),
      events:r=>r.policy&&allowed('policies',r.policy)&&ids.has(r.staff),renewals:r=>r.policy&&allowed('policies',r.policy)&&ids.has(r.staff),
      transactions:r=>r.book&&allowed('cashbooks',r.book)&&(r.personType==='Staff'?ids.has(r.personId):r.personType==='Customer'?allowed('customers',r.personId):true),
      files:r=>ids.has(r.staff)||r.nxScopeStaff===own,customLists:r=>ids.has(r.staff)||r.nxScopeStaff===own,dispatches:r=>ids.has(r.staff)||r.nxScopeStaff===own,
      movements:r=>r.file&&allowed('files',r.file),customRows:r=>r.listId&&allowed('customLists',r.listId),taskOccurrences:r=>r.taskId&&allowed('tasks',r.taskId)
     };
     let restricted=0;for(const collection of ['staff','customers','criteria','targets','cashbooks','policies','files','customLists','tasks','transactions','movements','renewals','events','performanceEntries','dispatches','customRows','taskOccurrences','workflowLinks','attachments','customFieldDefs']){
      const records=next[collection]||[];next[collection]=records.filter(r=>rules[collection]?.(r)&&!r.attachmentId);restricted+=records.length-next[collection].length;
     }
     if(restricted&&!confirm(restricted+' records are outside your permitted import scope or require attachment/privilege review. Import the permitted records only?'))return;
    }

    // Restore is deliberately non-destructive: never remove or overwrite existing IDs.
    const merged={...db};let added=0,skipped=0;
    for(const key of Object.keys(next)){
      const existing=new Set(db[key].map(r=>r.id));
      const incoming=next[key].filter(r=>!existing.has(r.id));
      added+=incoming.length;skipped+=next[key].length-incoming.length;
      merged[key]=[...db[key],...incoming];
    }
    if(!confirm('Recover '+added+' missing records? '+skipped+' existing IDs will be retained. This does not replace cloud records or restore binary attachments.'))return;
    const before=db;
    try{(nxAccount.cache||localStorage).setItem(KEY,JSON.stringify(merged));db=merged;}catch(e){db=before;throw e;}
    save();
    render();
  }catch(err){
    alert('Backup rejected: '+err.message);
  }finally{
    e.target.value='';
  }
};
render();

document.getElementById('nx-admin').onclick=()=>{if(!['admin','super_admin'].includes(document.body.dataset.nxRole)){alert('Unauthorized: Area Manager or Super Admin required.');return;}nxRouteChange(()=>{tile=tile===5?6:5;tab=null;subtab='';render();});};

window.NexuraScopedReady = true;
