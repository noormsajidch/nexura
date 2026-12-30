(()=>{'use strict';
let selected='';
let showArchivedDispatches=false;
let showArchivedLists=false;
let showArchivedRows=false;
const writable=()=>!document.body.classList.contains('nx-session-locked')&&document.body.dataset.nxRole!=='viewer';
const button=(label,action,key='')=>'<button type="button" class="'+(['new-dispatch','new-list','new-row'].includes(action)?'primary':'secondary small')+'" data-office-action="'+action+'" data-office-key="'+esc(key)+'">'+esc(label)+'</button>';
const row=(values,actions)=>'<tr>'+values.map(v=>'<td>'+esc(v)+'</td>').join('')+'<td>'+actions+'</td></tr>';
function persist(collection,record,old){if(!writable()||old?.deletedAt)return false;const prev=db[collection];if(old&&JSON.stringify(get(collection,old.id))!==JSON.stringify(old)){const current=get(collection,old.id),merged=collection==='customRows'&&window.NexuraRecordSync?.mergeCustomRow(old,record,current);if(!merged){alert('This record changed on another device. Your form is retained; reopen the latest record before saving.');return false;}old=current;record=merged;}if(!old){
 const fields=({dispatches:['title','date','items'],customLists:['title','staff','customer'],customRows:['listId','values']})[collection];
 if(fields&&prev.some(item=>!item.deletedAt&&fields.every(field=>JSON.stringify(item[field])===JSON.stringify(record[field])))&&!confirm('A similar record already exists. Save this entry anyway?'))return false;
 if(collection==='dispatches')record={...record,createdAt:new Date().toISOString()};
}db[collection]=old?prev.map(x=>x.id===old.id?record:x):[...prev,record];if(!save()){db[collection]=prev;return false;}nxShowSuccess('Record saved on this device.');return true;}
const dispatchTypes=['Fresh Proposal','PS','Full Late Fee','Policy Band','Maturity','Loan','Surrender','Claim','New Registration','Agency Renewal','Attachment','Others'];
function dispatchEntries(record){
 if(Array.isArray(record.entries))return record.entries;
 return String(record.items||'').split(/\r?\n/).filter(Boolean).map(details=>({details}));
}
function dispatchEntryText(row){
 return [row.name,(row.types||[]).join(', '),row.reference?'Form/Policy/Code No. '+row.reference:'',
  row.amount!==undefined&&row.amount!==''?money(row.amount):'',(row.details||'').replace(/\r?\n/g,' ')].filter(Boolean).join(' — ');
}
function dispatchLinksFile(record,fileId){
 return record.fileId===fileId||dispatchEntries(record).some(entry=>entry.fileId===fileId);
}
function dispatchLinksTask(record,taskId){
 if(record.taskId===taskId||record.fileId&&get('files',record.fileId)?.taskId===taskId)return true;
 return dispatchEntries(record).some(entry=>entry.taskId===taskId||
  entry.fileId&&get('files',entry.fileId)?.taskId===taskId);
}
function canAppendDispatch(record){
 return Boolean(record&&!record.deletedAt&&!record.archivedAt&&!record.completedAt);
}
function appendDispatchFile(record,file){
 if(!canAppendDispatch(record))throw Error('Select an active dispatch.');
 if(!file||file.deletedAt||!file.number)throw Error('The file needs an issued file number.');
 if(dispatchLinksFile(record,file.id))throw Error('This file is already in the selected dispatch.');
 const entry={
  fileId:file.id,taskId:file.taskId||'',staff:file.staff||'',customer:file.customer||'',
  name:file.name||file.title||'',reference:file.code||'',done:false,
  details:['File No. '+file.number,file.title!==file.name?file.title:''].filter(Boolean).join(' — ')
 };
 const entries=[...dispatchEntries(record),entry];
 const items=entries.map(dispatchEntryText).join('\n');
 if(items.length>20000)throw Error('This dispatch cannot exceed 20,000 characters.');
 return {...record,entries,items};
}
function dispatchFile(fileId){
 if(!writable())return;
 const file=get('files',fileId);
 if(!file||file.deletedAt)return;
 if(!file.number){alert(nxAppText('Sync the file to receive its official file number before dispatch.'));return;}
 modal('Add File to Existing Dispatch',
  '<p><strong>'+esc(nxAppText('File No.'))+' '+esc(file.number)+'</strong> · '+esc(file.title||file.name||'')+'</p>'+
  field('day','Dispatch date','date')+
  select('dispatchId','Existing dispatch',option('','Select a dispatch'),'required')+
  '<p id="nx-dispatch-choice-note" class="muted" dir="auto" aria-live="polite"></p>',data=>{
  const record=get('dispatches',data.dispatchId);
  if(!canAppendDispatch(record)||data.day&&record.date!==data.day)throw Error('Select an active dispatch.');
  const currentFile=get('files',fileId);
  return persist('dispatches',appendDispatchFile(record,currentFile),record);
 });
 const form=$('#editForm');
 const day=form.elements.day,selectedDispatch=form.elements.dispatchId;
 const preview=$('#nx-dispatch-choice-note'),submit=form.querySelector('[type=submit]');
 submit.textContent=nxAppText('Add File to Dispatch');
 const showNote=()=>{
  const dispatch=get('dispatches',selectedDispatch.value);
  preview.textContent=dispatch?.note||'';
  submit.disabled=!dispatch;
 };
 const showChoices=()=>{
  const choices=nxRecentRecords(db.dispatches.filter(record=>canAppendDispatch(record)&&(!day.value||record.date===day.value)));
  selectedDispatch.innerHTML=option('',nxAppText('Select a dispatch'))+choices.map(record=>
   option(record.id,[nxDateDisplay(record.date),record.title,record.note?String(record.note).replace(/\s+/g,' ').slice(0,100):''].filter(Boolean).join(' — '))
  ).join('');
  selectedDispatch.disabled=!choices.length;
  showNote();
  if(!choices.length)preview.textContent=nxAppText('No active dispatch on this date. Choose another date or clear the date to see all active dispatches.');
 };
 day.value=now();
 day.addEventListener('input',showChoices);
 selectedDispatch.addEventListener('change',showNote);
 showChoices();
}
function dispatchOrder(entries){
 return entries.map((entry,index)=>({entry,index})).sort((a,b)=>Number(Boolean(a.entry.done))-Number(Boolean(b.entry.done)));
}
function setDispatchItem(key,index,done){
 if(!writable())return false;
 const record=get('dispatches',key);if(!record||record.deletedAt)return false;
 const next=dispatchEntries(record).map((entry,i)=>i===index?{...entry,done}:entry);
 const complete=next.length>0&&next.every(entry=>entry.done);
 const completedAt=complete?(record.completedAt||new Date().toISOString()):'';
 const archivedAt=complete?(record.archivedAt||completedAt):record.completedAt?'':record.archivedAt;
 return persist('dispatches',{...record,entries:next,items:next.map(dispatchEntryText).join('\n'),completedAt,archivedAt},record);
}
function dispatchProfile(key){
 const record=get('dispatches',key);if(!record||record.deletedAt)return;
 const entries=dispatchEntries(record),body=$('#modalBody'),edit=writable();
 body.innerHTML=nxCloseMarkup+'<h2>'+esc(record.title)+'</h2><p>'+esc(record.date)+' · '+(record.archivedAt?'Archived':'Active')+'</p>'+
  '<div class="row start">'+button('WhatsApp','share',key)+button('Download PDF','download-dispatch',key)+button('Print','print',key)+
  (edit?button('Edit','edit-dispatch',key)+button(record.archivedAt?'Restore':'Archive','archive-dispatch',key)+
   (record.archivedAt?button(nxAppText('Delete Dispatch'),'delete-dispatch',key):''):'')+'</div>'+
  '<p>'+esc(record.note||'')+'</p>'+dispatchOrder(entries).map(({entry,index})=>
   '<div class="nx-dispatch-profile-row"><div class="task-check-row"><input type="checkbox" aria-label="Toggle dispatch item '+(index+1)+' completion" data-dispatch-check="'+index+'" '+(entry.done?'checked ':'')+(edit?'':'disabled')+'><span>'+esc((index+1)+'. '+dispatchEntryText(entry))+'</span></div>'+
   (entry.fileId&&get('files',entry.fileId)&&!get('files',entry.fileId).deletedAt?
    '<button type="button" class="secondary small" data-dispatch-file-link="'+esc(entry.fileId)+'">'+esc(nxAppText('Open File'))+'</button>':'')+
   (edit&&!entry.done?'<button type="button" class="secondary small" data-dispatch-task="'+index+'">Add to Diary / Tasks</button>':'')+'</div>').join('');
 $('#closeModal').onclick=closeModal;
 $('#modal').classList.remove('hidden');
 body.querySelectorAll('[data-dispatch-check]').forEach(box=>box.onchange=()=>{
  setDispatchItem(key,Number(box.dataset.dispatchCheck),box.checked);
  render();dispatchProfile(key);
 });
 body.querySelectorAll('[data-dispatch-file-link]').forEach(control=>control.onclick=()=>fileForm(control.dataset.dispatchFileLink));
 body.querySelectorAll('[data-dispatch-task]').forEach(control=>control.onclick=()=>{
  if(!writable())return;
  const index=Number(control.dataset.dispatchTask);
  const detail=dispatchEntryText(entries[index]);
  taskForm('',{title:detail,staff:entries[index].staff||record.staff||'',customer:entries[index].customer||record.customer||'',note:record.title,
   workflowSource:{collection:'dispatches',recordId:key}});
 });
}
function dispatchForm(key){
 const old=get('dispatches',key),r=old||{};
 if(old?.deletedAt)return;
 const rowLinks=new WeakMap();
 nxCustomModal('dispatches',old||{},old?'Edit Dispatch':'New Head Office Dispatch',field('title','Dispatch Title','text','required maxlength="200"')+field('date','Dispatch date','date','required')+'<p id="nx-dispatch-date-preview"></p>'+note('note','Note')+'<div id="nx-dispatch-items"></div><button type="button" class="secondary" id="nx-add-dispatch-item">+ Add Record</button>',d=>{
  if(old&&get('dispatches',key)!==old)throw Error('This dispatch changed. Open it again to edit the latest version.');
  d.entries=[...document.querySelectorAll('.nx-dispatch-item')].map(row=>({
   ...rowLinks.get(row),
   done:row.dataset.done==='true',
   name:row.querySelector('[data-dispatch-name]').value.trim(),
   types:[...row.querySelector('select').selectedOptions].map(option=>option.value),
   reference:row.querySelector('[data-dispatch-reference]').value.trim(),
   amount:row.querySelector('[data-dispatch-amount]').value,
   details:row.querySelector('textarea').value.trim()
  })).filter(row=>row.fileId||row.name||row.types.length||row.reference||row.amount||row.details);
  d.items=d.entries.map(dispatchEntryText).join('\n');
  if(!d.entries.length||d.items.length>20000){alert('Add at least one record, up to 20,000 characters in total.');return false;}
  const complete=d.entries.every(row=>row.done);
  const completedAt=complete?(r.completedAt||new Date().toISOString()):'';
  const archivedAt=complete?(r.archivedAt||completedAt):r.completedAt?'':r.archivedAt;
  return persist('dispatches',{...r,...d,completedAt,archivedAt,id:r.id||id()},old);
 });
 const f=$('#editForm');
 const linkedFile=get('files',r.fileId);
 if(linkedFile&&!linkedFile.deletedAt){
  const openFile=document.createElement('button');
  openFile.type='button';
  openFile.className='secondary';
  openFile.textContent='Open File: '+linkedFile.number+' - '+linkedFile.title;
  openFile.onclick=()=>fileForm(linkedFile.id);
  f.prepend(openFile);
 }
 f.elements.date.value=r.date||now();f.elements.title.value=r.title||'Head Office Dispatch';f.elements.note.value=r.note||'';
 const preview=$('#nx-dispatch-date-preview');
 const showDate=()=>{preview.textContent=f.elements.date.value?'Dispatch date: '+nxDateDisplay(f.elements.date.value):'Choose a dispatch date';};
 f.elements.date.addEventListener('input',showDate);
 showDate();
 const host=$('#nx-dispatch-items');
 const renumber=()=>[...host.children].forEach((row,index)=>row.querySelector('legend').textContent='Record '+(index+1));
 function append(record={}){
  const row=document.createElement('fieldset');row.className='nx-dispatch-item';row.dataset.done=String(Boolean(record.done));
  if(record.fileId)rowLinks.set(row,{fileId:record.fileId,taskId:record.taskId||'',staff:record.staff||'',customer:record.customer||''});
  row.innerHTML='<legend></legend><label>Name <input data-dispatch-name maxlength="200"></label>'+
   '<label>Type <select multiple>'+dispatchTypes.map(type=>option(type,type)).join('')+'</select></label>'+
   '<label>Form/Policy/Code No. <input data-dispatch-reference maxlength="100"></label>'+
   '<label>Amount <input type="number" min="0" step="0.01" data-dispatch-amount></label>'+
   '<label>Details <textarea rows="2" maxlength="4000"></textarea></label>'+
   '<button type="button" class="secondary small">Remove</button>';
  row.querySelector('[data-dispatch-name]').value=record.name||'';
  row.querySelector('[data-dispatch-reference]').value=record.reference||'';
  row.querySelector('[data-dispatch-amount]').value=record.amount??'';
  row.querySelector('textarea').value=record.details||'';
  for(const option of row.querySelector('select').options)option.selected=record.types?.includes(option.value)||false;
  row.querySelector('button').onclick=()=>{row.remove();renumber();};
  host.append(row);renumber();return row.querySelector('[data-dispatch-name]');
 }
 const entries=dispatchEntries(r);
 (entries.length?entries:[{}]).forEach(append);
 $('#nx-add-dispatch-item').onclick=()=>append().focus();

}
function pendingDispatchRows(records,from='',to=''){
 return records.filter(record=>!record.deletedAt&&!record.archivedAt&&
  (!from||(record.date&&record.date>=from))&&(!to||(record.date&&record.date<=to)))
  .sort((a,b)=>String(a.date||'9999').localeCompare(String(b.date||'9999')))
  .flatMap(record=>dispatchEntries(record).flatMap((entry,index)=>entry.done?[]:
   [[record.date||'Undated',record.title||'Head Office Dispatch',String(index+1),dispatchEntryText(entry)]]));
}
function pendingDispatchPrint(){
 modal('Print Pending Dispatch Items',field('fromDate','From Date','date')+field('toDate','To Date','date')+
  '<p class="muted">Leave both dates blank to print all pending items from active dispatches.</p>',data=>{
   if(data.fromDate&&data.toDate&&data.fromDate>data.toDate){alert('From Date must be on or before To Date.');return false;}
   const rows=pendingDispatchRows(db.dispatches,data.fromDate,data.toDate);
   if(!rows.length){alert('No pending dispatch items in this date range.');return false;}
   pdf('Pending Dispatch Items by Date',['Dispatch Date','Dispatch','Item No.','Pending Item'],rows,{orientation:'portrait'});
  });
 const form=$('#editForm');
 form.setAttribute('data-no-save-shortcut','');
 form.querySelector('[type=submit]').textContent='Print / Save PDF';
}
function dispatchText(r,includeHeading=true){
 const heading=[String(r.title||'Head Office Dispatch').trim()||'Head Office Dispatch',nxDateDisplay(r.date).trim()].filter(Boolean).join(' - ');
 const noteText=String(r.note||'').trim();
 const items=dispatchOrder(dispatchEntries(r)).map(({entry,index})=>(index+1)+'. '+dispatchEntryText(entry).trim().replace(/^\d+[.)]\s*/,'')+(entry.done?' [Completed]':'')).join('\n');
 return [includeHeading?heading:nxDateDisplay(r.date),noteText?'Note: '+noteText:'',items].filter(Boolean).join('\n\n');
}
function share(r){const message=[window.NexuraReportIdentity?.get()?.office||'NEXURA+',dispatchText(r)].join('\n\n');if(!confirm('Share this dispatch text with a recipient you select in WhatsApp? Check confidential details first.'))return;window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');}
function printDispatch(r){const who=window.NexuraReportIdentity?.get()||{};const popup=window.open('','_blank');if(!popup){alert('Allow popups to print or save PDF.');return;}popup.opener=null;popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(r.title)+'</title><style>body{font:11px Arial;margin:14px}header{display:flex;justify-content:space-between;gap:12px;font-size:11px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.35}footer{text-align:center;font-size:11px;margin-top:20px}@page{margin:8mm}</style></head><body><h1 dir="auto">'+esc(who.office||'NEXURA+')+'</h1><h2>'+esc(r.title||'Head Office Dispatch')+' — Dispatch Report</h2><header>'+esc(nxReportMetadata(who,nxFormatDateTime()))+'</header><pre>'+esc(dispatchText(r,false))+'</pre><footer><strong>NEXURA+</strong><br><small>Tech That Works Your Way</small></footer></body></html>');popup.document.close();popup.focus();popup.print();}
function downloadDispatch(r){
 const title=(r.title||'Head Office Dispatch')+' — Dispatch Report';
 const lines=dispatchText(r,false).split('\n').filter(Boolean);
 const blob=window.NexuraReportPDF.generate({title,headers:['Work Details'],rows:lines.map(line=>[line]),
  identity:window.NexuraReportIdentity?.get()||{},stamp:nxFormatDateTime(),orientation:'portrait'});
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');link.href=url;link.download=nxReportFilename(title)+'.pdf';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const types=['text','number','date','datetime-local','tel','whatsapp','email','checkbox','textarea','currency'];
const currencies=['PKR','USD','GBP','EUR','AED','SAR','CAD','AUD','CHF','CNY','INR','JPY','QAR','TRY'];
const currencyFor=column=>currencies.includes(column.currency)?column.currency:'PKR';
function customValue(column,row){
 const value=row.values?.[column.id]??'';
 return column.type==='currency'&&value!==''&&Number.isFinite(Number(value))?
  currencyFor(column)+' '+Number(value).toLocaleString('en-PK',{minimumFractionDigits:2,maximumFractionDigits:2}):value;
}
function listForm(key){const old=get('customLists',key),r=old||{};if(old?.deletedAt)return;nxCustomModal('customLists',r,old?'Edit List':'Create Custom List',field('title','List name','text','required maxlength="200"')+select('staff','Linked staff',staffOptions())+select('customer','Linked client',clientOptions())+'<div id="nx-custom-fields"></div><button type="button" class="secondary" id="nx-add-field">+ Add Field</button>',d=>{const fields=[...document.querySelectorAll('.nx-custom-field')].map(el=>({id:el.dataset.fieldId,label:el.querySelector('input').value.trim(),type:el.querySelector('select').value,...(el.querySelector('select').value==='currency'?{currency:el.querySelector('[data-list-currency]').value}:{})}));if(!fields.length||fields.length>30||fields.some(f=>!f.label||f.label.length>100)||new Set(fields.map(f=>f.label.toLowerCase())).size!==fields.length){alert('Enter 1–30 uniquely named fields.');return false;}return persist('customLists',{...r,...d,id:r.id||id(),fields},old);});const f=$('#editForm');f.elements.title.value=r.title||'';f.elements.staff.value=r.staff||'';f.elements.customer.value=r.customer||'';
const append=(x={})=>{const el=document.createElement('div');el.className='nx-custom-field row';el.dataset.fieldId=x.id||id();el.innerHTML='<input aria-label="Field name" required maxlength="100" placeholder="Field name" value="'+esc(x.label||'')+'"><select aria-label="Data type">'+types.map(t=>option(t,t==='whatsapp'?'Phone / WhatsApp (international)':t==='tel'?'Phone (legacy)':t)).join('')+'</select><button type="button" class="secondary">Remove</button>';el.querySelector('select').value=x.type||'text';
 const type=el.querySelector('select');
 const currency=document.createElement('select');
 currency.dataset.listCurrency='';
 currency.setAttribute('aria-label','Currency');
 currency.innerHTML=currencies.map(code=>option(code,code)).join('');
 currency.value=currencyFor(x);
 const updateCurrency=()=>{currency.hidden=type.value!=='currency';};
 type.onchange=updateCurrency;
 type.after(currency);
 updateCurrency();
el.querySelector('button').onclick=()=>{if(old&&db.customRows.some(v=>v.listId===old.id&&Object.hasOwn(v.values||{},el.dataset.fieldId))){alert('Field contains saved data and cannot be removed.');return;}el.remove();};if(old&&db.customRows.some(v=>v.listId===old.id&&Object.hasOwn(v.values||{},el.dataset.fieldId))){type.disabled=true;currency.disabled=true;}$('#nx-custom-fields').append(el);};(r.fields||[]).forEach(append);if(!old)append();$('#nx-add-field').onclick=()=>{if($('#nx-custom-fields').children.length<30)append();};}
function entryForm(list,key){if(!list||list.deletedAt||list.archivedAt)return;const old=get('customRows',key),r=old||{};if(old?.deletedAt)return;modal(old?'Edit List Record':'Add List Record',select('nxCompleted','Complete',option('No','No')+option('Yes','Yes'))+list.fields.map(f=>f.type==='textarea'?note(f.id,f.label):f.type==='checkbox'?select(f.id,f.label,option('','')+option('yes','Yes')+option('no','No')):field(f.id,f.type==='currency'?f.label+' ('+currencyFor(f)+')':f.label,f.type==='currency'?'number':f.type==='whatsapp'?'tel':f.type==='tel'?'text':f.type,f.type==='currency'?'step="0.01"':f.type==='number'?'step="any"':f.type==='whatsapp'?'maxlength="16"':'')).join(''),d=>{if(JSON.stringify(get('customLists',list.id))!==JSON.stringify(list)){alert('The list fields changed. Reopen this record before saving.');return false;}for(const f of list.fields.filter(f=>f.type==='whatsapp')){
 const phone=String(d[f.id]||'').trim();
 if(!validWhatsapp(phone)){alert(f.label+': enter an international number such as +923001234567.');return false;}
 d[f.id]=phone;
}if(JSON.stringify(d).length>20000){alert('Record too large');return false;}const completed=d.nxCompleted==='Yes'?'Yes':'No';delete d.nxCompleted;for(const f of list.fields)if(!Object.hasOwn(r.values||{},f.id)&&d[f.id]==='')delete d[f.id];return persist('customRows',{...r,id:r.id||id(),listId:list.id,completed,values:d},old);});$('#editForm').elements.nxCompleted.value=r.completed==='Yes'?'Yes':'No';for(const f of list.fields)$('#editForm').elements.namedItem(f.id).value=r.values?.[f.id]??'';}
function blankRegister(list){
 if(!list||list.deletedAt)return;
 modal('Print Blank Register',field('rows','Blank rows','number','required min="1" max="100" value="15"'),data=>{
  const count=Number(data.rows);
  if(!Number.isInteger(count)||count<1||count>100)return false;
  const headers=['No.',...list.fields.map(f=>f.type==='currency'?f.label+' ('+currencyFor(f)+')':f.label)];
  pdf(list.title+' — Blank Register',headers,Array.from({length:count},(_,i)=>[i+1,...list.fields.map(()=> '')]),
   {orientation:headers.length>5?'landscape':'portrait',preserveBlanks:true});
 });
 const form=$('#editForm');
 form.setAttribute('data-no-save-shortcut','');
 form.querySelector('[type=submit]').textContent='Print / Save PDF';
}
function reminder(list){modal('Create Linked Task',field('title','Task title','text','required')+field('due','Due date','date','required')+field('reminder','Reminder date and time','datetime-local')+note('note','Notes'),d=>{if(!writable())return false;const task={id:id(),...d,staff:list.staff||'',customer:list.customer||'',customListId:list.id,status:'Planned',createdAt:new Date().toISOString()};const prev=db.tasks;db.tasks=[...prev,task];if(!save(task.id)){db.tasks=prev;return false;}return true;});$('#editForm').elements.title.value=list.title;}
function route(){return {selected,showArchivedDispatches,showArchivedLists,showArchivedRows};}
function restoreRoute(state){
 ({selected='',showArchivedDispatches=false,showArchivedLists=false,showArchivedRows=false}=state||{});
}
function render(){const host=$('#nx-office-tools');if(!host)return;
window.NexuraNavigation?.checkpoint();
if(tab==='Head Office Dispatch'){
 const visible=nxRecentRecords(db.dispatches.filter(r=>!r.deletedAt&&Boolean(r.archivedAt)===showArchivedDispatches));
 host.innerHTML='<div class="panel"><div class="row"><h3>'+(showArchivedDispatches?'Archived Dispatches':'Head Office Dispatch')+'</h3>'+
  (showArchivedDispatches?'':button('+ New Dispatch','new-dispatch'))+
  button(showArchivedDispatches?'Active Dispatches':'Archived Dispatches','toggle-dispatch-archive')+
  (showArchivedDispatches?'':button('Print Pending by Date','print-pending-dispatch'))+'</div>'+
  nxExpandedTable(['Date','Title','Work details','Action'],visible,record=>'<tr><td>'+esc(record.date)+'</td><td>'+esc(record.title)+'</td><td>'+
   dispatchOrder(dispatchEntries(record)).map(({entry,index})=>'<div class="task-check-row"><input type="checkbox" aria-label="Toggle dispatch item '+(index+1)+' completion" data-dispatch-grid-key="'+esc(record.id)+'" data-dispatch-grid-index="'+index+'" '+(entry.done?'checked ':'')+(writable()?'':'disabled')+'><span>'+esc((index+1)+'. '+dispatchEntryText(entry))+'</span></div>').join('')+
   '</td><td>'+button('Profile','profile-dispatch',record.id)+
   (record.archivedAt&&writable()?button(nxAppText('Delete Dispatch'),'delete-dispatch',record.id):'')+'</td></tr>',nxPickColumns('dispatches'))+'</div>';

 return;
}
const list=get('customLists',selected);
if(!list||list.deletedAt){
 const visible=db.customLists.filter(r=>!r.deletedAt&&Boolean(r.archivedAt)===showArchivedLists);
 host.innerHTML='<div class="panel"><div class="row"><h3>'+(showArchivedLists?'Archived Lists':'Custom Lists')+'</h3>'+
  (showArchivedLists?'':button('+ Create List','new-list'))+
  button(showArchivedLists?'Active Lists':'Archived Lists','toggle-list-archive')+'</div>'+
  nxExpandedTable(['List','Staff','Client','Action'],visible,r=>row([r.title,staffName(r.staff),clientName(r.customer)],
   button('Open','open-list',r.id)),nxPickColumns('customLists'))+'</div>';
 return;
}
const visible=db.customRows.filter(r=>r.listId===list.id&&!r.deletedAt&&(list.archivedAt||Boolean(r.archivedAt)===showArchivedRows));
host.innerHTML='<div class="panel"><div class="row"><h3>'+esc(list.title)+(list.archivedAt?' (Archived)':'')+'</h3>'+
 (list.archivedAt?'':button('+ Add Record','new-row',list.id))+
 button('All Lists','back')+button('Print Blank Register','blank-register',list.id)+button(list.archivedAt?'Restore List':'Archive List','archive-list',list.id)+(writable()?button('Delete List','delete-list',list.id):'')+
 (list.archivedAt?'':button('Edit Fields','edit-list',list.id)+button('Create Task / Reminder','reminder',list.id)+
  button(showArchivedRows?'Active Records':'Archived Records','toggle-row-archive'))+
 '</div><p class="muted">Staff: '+esc(staffName(list.staff))+' | Client: '+esc(clientName(list.customer))+'</p>'+
 table([...list.fields.map(f=>f.label),'Complete','Action'],visible,r=>row([...list.fields.map(f=>customValue(f,r)),r.completed==='Yes'?'Yes':'No'],
  list.archivedAt?'':button('Edit','edit-row',r.id)+button(r.archivedAt?'Restore':'Archive','archive-row',r.id)+(writable()?button('Delete','delete-row',r.id):'')))+'</div>';
host.querySelector('table').dataset.reportTitle=list.title+' — Custom Report'+(list.archivedAt||showArchivedRows?' (Archived)':'');
}
async function officeClick(e){const b=e.target.closest('[data-office-action]');if(!b)return;const k=b.dataset.officeKey,a=b.dataset.officeAction;if(a==='profile-dispatch'){dispatchProfile(k);return;}if(a==='print-pending-dispatch'){pendingDispatchPrint();return;}if(a==='open-list'){selected=k;showArchivedRows=false;render();return;}if(a==='back'){if(window.NexuraNavigation?.backToLists())return;selected='';showArchivedRows=false;render();return;}if(['share','print','download-dispatch'].includes(a)){const r=get('dispatches',k);if(r&&!r.deletedAt&&!document.body.classList.contains('nx-session-locked'))(a==='share'?share:a==='print'?printDispatch:downloadDispatch)(r);return;}if(a==='toggle-dispatch-archive'){showArchivedDispatches=!showArchivedDispatches;render();return;}if(a==='toggle-list-archive'){showArchivedLists=!showArchivedLists;render();return;}
if(a==='blank-register'){blankRegister(get('customLists',k));return;}
if(a==='toggle-row-archive'){showArchivedRows=!showArchivedRows;render();return;}
if(!writable())return;
if(a==='delete-dispatch'){
 const dispatch=get('dispatches',k);
 if(!dispatch?.archivedAt||dispatch.deletedAt||!await nxSafeDelete('dispatches',dispatch,'Remove archived dispatch: '+dispatch.title+'?'))return;
 if(persist('dispatches',{...dispatch,deletedAt:new Date().toISOString()},dispatch)){
  if(b.closest('#modalBody'))closeModal();
  render();
 }
 return;
}
if(a==='delete-list'){
 const list=get('customLists',k);
 if(!list||list.deletedAt||!await nxSafeDelete('customLists',list,'Remove the custom list “'+list.title+'” from active view? Its records will be retained.'))return;
 if(persist('customLists',{...list,deletedAt:new Date().toISOString()},list)){selected='';showArchivedRows=false;render();}
 return;
}
if(a==='delete-row'){const record=get('customRows',k);if(record&&!record.deletedAt&&await nxSafeDelete('customRows',record,'Remove this custom list entry?')){if(persist('customRows',{...record,deletedAt:new Date().toISOString()},record))render();}return;}
const archives={'archive-dispatch':'dispatches','archive-list':'customLists','archive-row':'customRows'};
if(Object.hasOwn(archives,a)){
 const collection=archives[a],record=get(collection,k);
 if(!record||record.deletedAt)return;
 if(collection==='dispatches'&&record.archivedAt&&record.completedAt){alert('Uncheck an item in the dispatch profile to reopen it.');return;}
 const archivedAt=record.archivedAt?'':new Date().toISOString();
 if(persist(collection,{...record,archivedAt},record)){
  if(collection==='customLists'){selected='';showArchivedLists=Boolean(!archivedAt);}
  render();
  if(collection==='dispatches'&&b.closest('#modalBody'))dispatchProfile(k);
 }
 return;
}
switch(a){case'new-dispatch':case'edit-dispatch':dispatchForm(k);break;case'new-list':case'edit-list':listForm(k);break;case'new-row':entryForm(get('customLists',k));break;case'edit-row':entryForm(get('customLists',selected),k);break;case'reminder':reminder(get('customLists',k));break;}}
$('#app').addEventListener('change',event=>{
 const box=event.target.closest('[data-dispatch-grid-key]');
 if(!box)return;
 setDispatchItem(box.dataset.dispatchGridKey,Number(box.dataset.dispatchGridIndex),box.checked);
 render();
});
$('#app').addEventListener('click',officeClick);
$('#modalBody').addEventListener('click',officeClick);
window.NexuraOfficeTools=Object.freeze({render,route,restoreRoute,pendingDispatchRows,newListForStaff:key=>{listForm('');if($('#editForm')?.elements.staff)$('#editForm').elements.staff.value=key;},openListInProfile:key=>{const list=get('customLists',key);if(!list||list.deletedAt||list.archivedAt)return;const body=$('#modalBody');body.innerHTML='<div class="row"><h2>'+esc(list.title)+'</h2><button id="closeModal" class="secondary">Close</button></div><button class="primary" id="nx-profile-list-add">+ Add Record</button><button class="secondary" id="nx-profile-list-edit">Edit Fields</button><button class="secondary" id="nx-profile-list-reminder">Create Task / Reminder</button>'+table([...list.fields.map(f=>f.label),'Complete','Action'],db.customRows.filter(r=>r.listId===key&&!r.deletedAt&&!r.archivedAt),r=>row([...list.fields.map(f=>customValue(f,r)),r.completed==='Yes'?'Yes':'No'],'<button class="secondary" data-profile-row="'+esc(r.id)+'">Edit</button>'));$('#closeModal').onclick=closeModal;$('#nx-profile-list-add').onclick=()=>entryForm(list);$('#nx-profile-list-edit').onclick=()=>listForm(key);$('#nx-profile-list-reminder').onclick=()=>reminder(list);body.querySelectorAll('[data-profile-row]').forEach(b=>b.onclick=()=>entryForm(list,b.dataset.profileRow));$('#modal').classList.remove('hidden');},openDispatch:dispatchProfile,dispatchFile,dispatchLinksFile,dispatchLinksTask,openList:key=>{selected=key;render();},openRow:(listId,key)=>{selected=listId;render();const list=get('customLists',listId);if(list)entryForm(list,key);}});
})();
