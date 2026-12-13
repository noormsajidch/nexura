(()=>{'use strict';
let selected='';
let showArchivedDispatches=false;
let showArchivedLists=false;
let showArchivedRows=false;
const writable=()=>!document.body.classList.contains('nx-session-locked')&&document.body.dataset.nxRole!=='viewer';
const button=(label,action,key='')=>'<button type="button" class="secondary small" data-office-action="'+action+'" data-office-key="'+esc(key)+'">'+esc(label)+'</button>';
const row=(values,actions)=>'<tr>'+values.map(v=>'<td>'+esc(v)+'</td>').join('')+'<td>'+actions+'</td></tr>';
function persist(collection,record,old){if(!writable()||old?.deletedAt)return false;const prev=db[collection];db[collection]=old?prev.map(x=>x.id===old.id?record:x):[...prev,record];if(!save()){db[collection]=prev;return false;}return true;}
function dispatchForm(key,seed={}){
 const old=get('dispatches',key),r=old||seed;
 modal(old?'Edit Dispatch':'New Head Office Dispatch',field('title','Dispatch Title','text','required maxlength="200"')+field('date','Dispatch date','date','required')+note('note','Note')+'<div id="nx-dispatch-items"></div><button type="button" class="secondary" id="nx-add-dispatch-item">+ Add Work Detail</button>',d=>{
  const items=[...document.querySelectorAll('.nx-dispatch-item input')].map(x=>x.value.trim()).filter(Boolean);
  d.items=items.join('\n');
  if(!items.length||d.items.length>20000){alert('Enter work details (maximum 20,000 characters).');return false;}
  return persist('dispatches',{...r,...d,id:r.id||id()},old);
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
 const host=$('#nx-dispatch-items');
 const renumber=()=>[...host.children].forEach((x,i)=>x.querySelector('label').textContent=(i+1)+'. Work detail');
 function append(value=''){const line=document.createElement('div');line.className='nx-dispatch-item row';const label=document.createElement('label'),input=document.createElement('input'),remove=document.createElement('button');input.type='text';input.value=value;input.setAttribute('aria-label','Work detail');input.maxLength=20000;remove.type='button';remove.className='secondary';remove.textContent='Remove';remove.onclick=()=>{line.remove();renumber();};line.append(label,input,remove);host.append(line);renumber();return input;}
 (String(r.items||'').split(/\r?\n/).filter(x=>x.trim()).length?String(r.items).split(/\r?\n/).filter(x=>x.trim()):['']).forEach(append);
 $('#nx-add-dispatch-item').onclick=()=>append().focus();
}
function dispatchText(r,includeHeading=true){
 const heading=[String(r.title||'Head Office Dispatch').trim()||'Head Office Dispatch',String(r.date||'').trim()].filter(Boolean).join(' - ');
 const noteText=String(r.note||'').trim();
 const items=String(r.items||'').split(/\r?\n/).filter(x=>x.trim()).map((x,i)=>(i+1)+'. '+x.trim().replace(/^\d+[.)]\s*/,'')).join('\n');
 return [includeHeading?heading:String(r.date||''),noteText?'Note: '+noteText:'',items].filter(Boolean).join('\n\n');
}
function share(r){const message=dispatchText(r);if(!confirm('Share this dispatch text with a recipient you select in WhatsApp? Check confidential details first.'))return;window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');}
function printDispatch(r){const who=window.NexuraReportIdentity?.get()||{};const popup=window.open('','_blank');if(!popup){alert('Allow popups to print or save PDF.');return;}popup.opener=null;popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(r.title)+'</title><style>body{font:13px Arial;margin:24px}header{display:flex;justify-content:space-between;gap:12px;font-size:11px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;line-height:1.6}footer{text-align:center;font-size:11px;margin-top:20px}@page{margin:12mm}</style></head><body><h1 dir="auto">'+esc(r.title||'Head Office Dispatch')+' — Dispatch Report</h1><header>'+esc(nxReportMetadata(who,nxFormatDateTime()))+'</header><pre>'+esc(dispatchText(r,false))+'</pre><footer>Managing With <strong>WORK N ADAPT</strong><br><small>Tech That Works Your Way</small></footer></body></html>');popup.document.close();popup.focus();popup.print();}
const types=['text','number','date','datetime-local','tel','whatsapp','email','checkbox','textarea'];
function listForm(key){const old=get('customLists',key),r=old||{};if(old?.deletedAt)return;modal(old?'Edit List':'Create Custom List',field('title','List name','text','required maxlength="200"')+select('staff','Linked staff',staffOptions())+select('customer','Linked client',clientOptions())+'<div id="nx-custom-fields"></div><button type="button" class="secondary" id="nx-add-field">+ Add Field</button>',d=>{const fields=[...document.querySelectorAll('.nx-custom-field')].map(el=>({id:el.dataset.fieldId,label:el.querySelector('input').value.trim(),type:el.querySelector('select').value}));if(!fields.length||fields.length>30||fields.some(f=>!f.label||f.label.length>100)||new Set(fields.map(f=>f.label.toLowerCase())).size!==fields.length){alert('Enter 1–30 uniquely named fields.');return false;}return persist('customLists',{...r,...d,id:r.id||id(),fields},old);});const f=$('#editForm');f.elements.title.value=r.title||'';f.elements.staff.value=r.staff||'';f.elements.customer.value=r.customer||'';
const append=(x={})=>{const el=document.createElement('div');el.className='nx-custom-field row';el.dataset.fieldId=x.id||id();el.innerHTML='<input aria-label="Field name" required maxlength="100" placeholder="Field name" value="'+esc(x.label||'')+'"><select aria-label="Data type">'+types.map(t=>option(t,t==='whatsapp'?'Phone / WhatsApp (international)':t==='tel'?'Phone (legacy)':t)).join('')+'</select><button type="button" class="secondary">Remove</button>';el.querySelector('select').value=x.type||'text';el.querySelector('button').onclick=()=>{if(old&&db.customRows.some(v=>v.listId===old.id&&Object.hasOwn(v.values||{},el.dataset.fieldId))){alert('Field contains saved data and cannot be removed.');return;}el.remove();};if(old&&db.customRows.some(v=>v.listId===old.id&&Object.hasOwn(v.values||{},el.dataset.fieldId)))el.querySelector('select').disabled=true;$('#nx-custom-fields').append(el);};(r.fields||[]).forEach(append);if(!old)append();$('#nx-add-field').onclick=()=>{if($('#nx-custom-fields').children.length<30)append();};}
function entryForm(list,key){if(!list||list.deletedAt||list.archivedAt)return;const old=get('customRows',key),r=old||{};if(old?.deletedAt)return;modal(old?'Edit List Record':'Add List Record',select('nxCompleted','Complete',option('No','No')+option('Yes','Yes'))+list.fields.map(f=>f.type==='textarea'?note(f.id,f.label):f.type==='checkbox'?select(f.id,f.label,option('','')+option('yes','Yes')+option('no','No')):field(f.id,f.label,f.type==='whatsapp'?'tel':f.type==='tel'?'text':f.type,f.type==='number'?'step="any"':f.type==='whatsapp'?'maxlength="16"':'')).join(''),d=>{for(const f of list.fields.filter(f=>f.type==='whatsapp')){
 const phone=String(d[f.id]||'').trim();
 if(!validWhatsapp(phone)){alert(f.label+': enter an international number such as +923001234567.');return false;}
 d[f.id]=phone;
}if(JSON.stringify(d).length>20000){alert('Record too large');return false;}const completed=d.nxCompleted==='Yes'?'Yes':'No';delete d.nxCompleted;return persist('customRows',{...r,id:r.id||id(),listId:list.id,completed,values:d},old);});$('#editForm').elements.nxCompleted.value=r.completed==='Yes'?'Yes':'No';for(const f of list.fields)$('#editForm').elements.namedItem(f.id).value=r.values?.[f.id]??'';}
function reminder(list){modal('Create Linked Task',field('title','Task title','text','required')+field('due','Due date','date','required')+field('reminder','Reminder date and time','datetime-local')+note('note','Notes'),d=>{if(!writable())return false;const task={id:id(),...d,staff:list.staff||'',customer:list.customer||'',customListId:list.id,status:'Planned',createdAt:new Date().toISOString()};const prev=db.tasks;db.tasks=[...prev,task];if(!save(task.id)){db.tasks=prev;return false;}return true;});$('#editForm').elements.title.value=list.title;}
function render(){const host=$('#nx-office-tools');if(!host)return;
if(tab==='Head Office Dispatch'){
 const visible=db.dispatches.filter(r=>!r.deletedAt&&Boolean(r.archivedAt)===showArchivedDispatches);
 host.innerHTML='<div class="panel"><div class="row"><h3>'+(showArchivedDispatches?'Archived Dispatches':'Head Office Dispatch')+'</h3>'+
  button(showArchivedDispatches?'Active Dispatches':'Archived Dispatches','toggle-dispatch-archive')+
  (showArchivedDispatches?'':button('+ New Dispatch','new-dispatch'))+'</div>'+
  table(['Date','Title','Work details','Action'],visible,r=>row([r.date,r.title,r.items],
   button('Edit','edit-dispatch',r.id)+button('WhatsApp Text','share',r.id)+button('PDF / Print','print',r.id)+
   button(r.archivedAt?'Restore':'Archive','archive-dispatch',r.id)))+'</div>';
 return;
}
const list=get('customLists',selected);
if(!list||list.deletedAt){
 const visible=db.customLists.filter(r=>!r.deletedAt&&Boolean(r.archivedAt)===showArchivedLists);
 host.innerHTML='<div class="panel"><div class="row"><h3>'+(showArchivedLists?'Archived Lists':'Custom Lists')+'</h3>'+
  button(showArchivedLists?'Active Lists':'Archived Lists','toggle-list-archive')+
  (showArchivedLists?'':button('+ Create List','new-list'))+'</div>'+
  table(['List','Staff','Client','Action'],visible,r=>row([r.title,staffName(r.staff),clientName(r.customer)],
   button('Open','open-list',r.id)+button(r.archivedAt?'Restore':'Archive','archive-list',r.id)))+'</div>';
 return;
}
const visible=db.customRows.filter(r=>r.listId===list.id&&!r.deletedAt&&(list.archivedAt||Boolean(r.archivedAt)===showArchivedRows));
host.innerHTML='<div class="panel"><div class="row"><h3>'+esc(list.title)+(list.archivedAt?' (Archived)':'')+'</h3>'+
 button('All Lists','back')+button(list.archivedAt?'Restore List':'Archive List','archive-list',list.id)+
 (list.archivedAt?'':button('Edit Fields','edit-list',list.id)+button('+ Add Record','new-row',list.id)+button('Create Task / Reminder','reminder',list.id)+
  button(showArchivedRows?'Active Records':'Archived Records','toggle-row-archive'))+
 '</div><p class="muted">Staff: '+esc(staffName(list.staff))+' | Client: '+esc(clientName(list.customer))+'</p>'+
 table([...list.fields.map(f=>f.label),'Complete','Action'],visible,r=>row([...list.fields.map(f=>r.values?.[f.id]??''),r.completed==='Yes'?'Yes':'No'],
  list.archivedAt?'':button('Edit','edit-row',r.id)+button(r.archivedAt?'Restore':'Archive','archive-row',r.id)))+'</div>';
host.querySelector('table').dataset.reportTitle=list.title+' — Custom Report'+(list.archivedAt||showArchivedRows?' (Archived)':'');
}
$('#app').addEventListener('click',e=>{const b=e.target.closest('[data-office-action]');if(!b||tile!==4)return;const k=b.dataset.officeKey,a=b.dataset.officeAction;if(a==='open-list'){selected=k;showArchivedRows=false;render();return;}if(a==='back'){selected='';render();return;}if(a==='share'||a==='print'){const r=get('dispatches',k);if(r&&!document.body.classList.contains('nx-session-locked'))(a==='share'?share:printDispatch)(r);return;}if(a==='toggle-dispatch-archive'){showArchivedDispatches=!showArchivedDispatches;render();return;}if(a==='toggle-list-archive'){showArchivedLists=!showArchivedLists;render();return;}
if(a==='toggle-row-archive'){showArchivedRows=!showArchivedRows;render();return;}
if(!writable())return;
const archives={'archive-dispatch':'dispatches','archive-list':'customLists','archive-row':'customRows'};
if(Object.hasOwn(archives,a)){
 const collection=archives[a],record=get(collection,k);
 if(!record||record.deletedAt)return;
 const archivedAt=record.archivedAt?'':new Date().toISOString();
 if(persist(collection,{...record,archivedAt},record)){
  if(collection==='customLists'){selected='';showArchivedLists=Boolean(!archivedAt);}
  render();
 }
 return;
}
switch(a){case'new-dispatch':case'edit-dispatch':dispatchForm(k);break;case'new-list':case'edit-list':listForm(k);break;case'new-row':entryForm(get('customLists',k));break;case'edit-row':entryForm(get('customLists',selected),k);break;case'reminder':reminder(get('customLists',k));break;}});
window.NexuraOfficeTools=Object.freeze({render,newListForStaff:key=>{listForm('');if($('#editForm')?.elements.staff)$('#editForm').elements.staff.value=key;},openListInProfile:key=>{const list=get('customLists',key);if(!list||list.deletedAt||list.archivedAt)return;const body=$('#modalBody');body.innerHTML='<div class="row"><h2>'+esc(list.title)+'</h2><button id="closeModal" class="secondary">Close</button></div><button class="primary" id="nx-profile-list-add">+ Add Record</button><button class="secondary" id="nx-profile-list-edit">Edit Fields</button><button class="secondary" id="nx-profile-list-reminder">Create Task / Reminder</button>'+table([...list.fields.map(f=>f.label),'Complete','Action'],db.customRows.filter(r=>r.listId===key&&!r.deletedAt&&!r.archivedAt),r=>row([...list.fields.map(f=>r.values?.[f.id]??''),r.completed==='Yes'?'Yes':'No'],'<button class="secondary" data-profile-row="'+esc(r.id)+'">Edit</button>'));$('#closeModal').onclick=closeModal;$('#nx-profile-list-add').onclick=()=>entryForm(list);$('#nx-profile-list-edit').onclick=()=>listForm(key);$('#nx-profile-list-reminder').onclick=()=>reminder(list);body.querySelectorAll('[data-profile-row]').forEach(b=>b.onclick=()=>entryForm(list,b.dataset.profileRow));$('#modal').classList.remove('hidden');},openDispatch:dispatchForm,dispatchFile:key=>{if(!writable())return;const f=get('files',key);if(!f||f.deletedAt)return;if(!f.number){alert('Sync the file to receive its official file number before dispatch.');return;}const prior=db.dispatches.filter(d=>d.fileId===key);if(prior.length&&!confirm('This file already has a dispatch. Create another dispatch?'))return;dispatchForm('',{fileId:f.id,taskId:f.taskId||'',staff:f.staff||'',customer:f.customer||'',title:'Head Office Dispatch',date:now(),items:'File '+f.number+' — '+f.title+' — '+(f.name||'')});},openList:key=>{selected=key;render();},openRow:(listId,key)=>{selected=listId;render();const list=get('customLists',listId);if(list)entryForm(list,key);}});
})();