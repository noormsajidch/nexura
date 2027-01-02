(() => {
 'use strict';
 const modules = {
  tasks:[0,'Tasks'],staff:[1,'Staff'],criteria:[1,'Criteria'],targets:[1,'Targets'],performanceEntries:[1,'Performance'],
  customers:[2,'Customers'],policies:[2,'Policies'],renewals:[2,'Renewals'],events:[2,'Business credit'],
  cashbooks:[3,'Cashbooks'],transactions:[3,'Transactions'],files:[4,'Files'],movements:[4,'File movements'],
  dispatches:[4,'Dispatches'],customLists:[4,'Custom lists'],customRows:[4,'Custom list records'],attachments:[4,'Attachments']
 };
 const destinations = [[6,'Dashboard'],...tiles.map((title,index)=>[index,title])];
 const name = (record,label) => [record.title||record.name||record.number||record.date||label,record.code].filter(Boolean).join(' · ');
 const find = (collection,key) => Object.hasOwn(modules,collection)?get(collection,key):null;
 const valid = (collection,key) => {const record=find(collection,key);return Boolean(record&&!record.deletedAt&&(collection!=='customRows'||get('customLists',record.listId)&&!get('customLists',record.listId).deletedAt));};
 const same = (entry,collection,key) => entry.collection===collection&&entry.recordId===key;
 const button = (label,action,key='') => '<button type="button" class="secondary small" data-workflow="'+action+'" data-key="'+esc(key)+'">'+esc(label)+'</button>';
 const sortLinks = items=>[...items].sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
 const allowedTiles = ()=>destinations.filter(([index])=>index!==5||['admin','super_admin'].includes(document.body.dataset.nxRole));

 function recordOptions(collection,exclude){
  return option('','Select record')+(db[collection]||[]).filter(record=>valid(collection,record.id)&&record.id!==exclude).map(record=>{
   const described=window.NexuraGlobalSearch?.describe(collection,record,modules[collection][1]);
   if(described)return option(record.id,[described.name,described.details,collection==='customRows'?described.source:''].filter(Boolean).join(' · '));
   const label=name(record,modules[collection][1]);
   const number=record.number&&record.number!==label?record.number:'';
   return option(record.id,[label,number].filter(Boolean).join(' · '));
  }).join('');
 }
 function showRecords(){
  const currentModule=Object.keys(modules).find(key=>modules[key][0]===tile)||'tasks';
  modal('Find Record',select('collection','Record type',Object.entries(modules).map(([key,[,label]])=>option(key,label)).join(''))+
   select('recordId','Record','','required'), data=>{
    if(!valid(data.collection,data.recordId))return false;
    openRecord(data.collection,data.recordId);
    return false;
   });
  const form=$('#editForm');
  const change=()=>{form.elements.recordId.innerHTML=recordOptions(form.elements.collection.value);};
  form.elements.collection.value=currentModule;
  form.elements.collection.onchange=change;
  form.querySelector('[type=submit]').textContent='Open Record';
  change();
 }
 function openRecord(collection,key){
  if(!valid(collection,key))return;
  if(['renewals','events','movements','attachments'].includes(collection))window.NexuraGlobalSearch.viewRecord(collection,key);
  else window.NexuraGlobalSearch.go(collection,key);
 }
 function showActions(collection,key){
  if(!valid(collection,key))return;
  const record=find(collection,key);
  const move=db.workflowLinks.find(entry=>same(entry,collection,key)&&entry.type==='move'&&!entry.archivedAt);
  const home=move?.destination??modules[collection][0];
  const relations=db.workflowLinks.filter(entry=>!entry.archivedAt&&entry.type==='link'&&
   (same(entry,collection,key)||(entry.targetCollection===collection&&entry.targetId===key)));
  const related=relations.map(entry=>{
   const other=same(entry,collection,key)?[entry.targetCollection,entry.targetId]:[entry.collection,entry.recordId];
   const match=find(...other);
   return match&&!match.deletedAt?'<li>'+button(name(match,modules[other[0]][1]),'open',other.join(':'))+'</li>':'';
  }).join('');
  const derived=['tasks','files','dispatches'].flatMap(target=>db[target].filter(item=>!item.deletedAt&&item.workflowSource&&same(item.workflowSource,collection,key))
   .map(item=>'<li>'+button(name(item,modules[target][1]),'open',[target,item.id].join(':'))+'</li>')).join('');
  const source=record.workflowSource;
  const origin=source&&find(source.collection,source.recordId);
  const original=origin&&!origin.deletedAt?'<li>'+button(name(origin,modules[source.collection][1]),'open',[source.collection,source.recordId].join(':'))+'</li>':'';
  const relationList=related||derived||original?'<details open><summary>Linked records</summary><ul>'+related+derived+original+'</ul></details>':'';
  modal(name(record,modules[collection][1]),button('Open Original Record','open',[collection,key].join(':'))+relationList+
   select('action','Action',option('copy','Copy linked record to module')+option('move','Transfer workflow record to module')+option('link','Link existing record')+option('task','Create linked task')+option('file','Create linked file'))+
   select('destination','Destination module',option('','Select destination')+allowedTiles().map(([index,label])=>option(index,label)).join(''))+
   select('targetCollection','Linked record type',Object.entries(modules).map(([target,[,label]])=>option(target,label)).join(''))+
   select('targetId','Linked record','')+'<p>Copies and moves appear under Workflow Records in the destination module. Each opens the original business record.</p>',data=>{
    if(!canEditWorkflow()||!valid(collection,key))return false;
    const destination=Number(data.destination);
    if(data.action==='task'||data.action==='file'){
    const customer=get('customers',collection==='customers'?key:record.customer);
    const staff=collection==='staff'?key:record.staff||customer?.staff||'';
    const seed={title:name(record,modules[collection][1]),customer:customer?.id||'',staff,workflowSource:{collection,recordId:key}};
    if(data.action==='task')taskForm('',seed);
    else fileForm('',linkedFileSeed(collection,record));
    return false;
   }
   if(data.action==='link'){
     if(!valid(data.targetCollection,data.targetId)||(data.targetCollection===collection&&data.targetId===key)){alert('Choose a different active record to link.');return false;}
     const matches=db.workflowLinks.filter(entry=>entry.type==='link'&&(
      (same(entry,collection,key)&&entry.targetCollection===data.targetCollection&&entry.targetId===data.targetId)||
      (same(entry,data.targetCollection,data.targetId)&&entry.targetCollection===collection&&entry.targetId===key)));
     if(!matches.some(entry=>!entry.archivedAt)){
      if(matches.length)update('workflowLinks',matches[0].id,{archivedAt:'',updatedAt:new Date().toISOString()});
      else add('workflowLinks',{type:'link',collection,recordId:key,targetCollection:data.targetCollection,targetId:data.targetId,updatedAt:new Date().toISOString()});
     }
    }else{
     if(!data.destination||!['copy','move'].includes(data.action)||!allowedTiles().some(([index])=>index===destination)){alert('Select a destination module.');return false;}
     const existing=db.workflowLinks.find(entry=>same(entry,collection,key)&&entry.type===data.action&&
      (data.action==='move'||entry.destination===destination)&&!entry.archivedAt);
     const fields={destination,updatedAt:new Date().toISOString()};
     if(existing&&existing.destination!==destination){
      const previousTiles=[...(existing.previousTiles||[]),{destination:existing.destination,until:fields.updatedAt}];
      update('workflowLinks',existing.id,{...fields,previousTiles});
     }
     else if(!existing)add('workflowLinks',{...fields,type:data.action,collection,recordId:key,origin:home});
    }
    const message={link:'Records linked successfully.',move:'Record transferred successfully.',copy:'Linked copy saved successfully.'}[data.action];
    render();
    showActions(collection,key);
    nxShowSuccess(message);
    return false;
   });
  const form=$('#editForm');
  form.querySelector('[type=submit]').textContent='Save & Continue';
  const change=()=>{
   const linking=form.elements.action.value==='link';
   const needsDestination=['copy','move'].includes(form.elements.action.value);
   form.elements.destination.parentElement.hidden=!needsDestination;
   form.elements.destination.disabled=!needsDestination;
   form.elements.destination.required=needsDestination;
   for(const field of [form.elements.targetCollection,form.elements.targetId])field.parentElement.hidden=!linking;
   const target=form.elements.targetId;
   target.disabled=!linking;
   target.required=linking;
   target.innerHTML=recordOptions(form.elements.targetCollection.value,form.elements.targetCollection.value===collection?key:undefined);
  };
  form.elements.action.onchange=change;
  form.elements.targetCollection.onchange=change;
  change();
 }

 function render(){
  const host=$('#nx-workflow-records');
  if(!host)return;
  const items=sortLinks(db.workflowLinks.filter(entry=>valid(entry.collection,entry.recordId)&&(
   entry.destination===tile||(entry.type==='link'&&(modules[entry.collection][0]===tile||modules[entry.targetCollection]?.[0]===tile))
  )));
  const lines=entries=>entries.map(entry=>{
   const record=find(entry.collection,entry.recordId);
   return '<li>'+esc(name(record,modules[entry.collection][1]))+
    ' · '+esc({move:'Transferred',copy:'Linked copy',link:'Related record'}[entry.type]||'')+' '+
    button('Open','open',[entry.collection,entry.recordId].join(':'))+
    (canEditWorkflow()?button('Actions','actions',[entry.collection,entry.recordId].join(':'))+
     button(entry.archivedAt?'Restore':'Archive','archive',entry.id):'')+'</li>';
  }).join('');
  const active=items.filter(entry=>!entry.archivedAt);
  host.innerHTML='<button type="button" class="secondary" data-workflow="choose">Find / open a record</button>'+
   (active.length?'<ul>'+lines(active)+'</ul>':'<p class="muted">No manually connected records.</p>')+
   (items.some(entry=>entry.archivedAt)?button('Archived connections','archived'):'');
  const archived=host.querySelector('[data-workflow="archived"]');if(archived)archived.onclick=()=>openList('Archived connections',items.filter(entry=>entry.archivedAt),lines);

 }
 function openList(title,entries,lines){
  const body=$('#modalBody');
  body.innerHTML='<div class="row"><h2>'+esc(title)+'</h2><button type="button" class="secondary" id="closeModal">Close</button></div>'+
   (entries.length?'<ul>'+lines(entries)+'</ul>':'<p>No records in this module.</p>');
  $('#closeModal').onclick=closeModal;
  $('#modal').classList.remove('hidden');
 }
 document.addEventListener('click',event=>{
  const target=event.target.closest('[data-workflow]');
  if(!target)return;
  const [collection,key]=(target.dataset.key||'').split(':');
  if(target.dataset.workflow==='open')openRecord(collection,key);
  if(!canEditWorkflow())return;
  if(target.dataset.workflow==='actions')showActions(collection,key);
  if(target.dataset.workflow==='choose')showRecords();
  if(target.dataset.workflow==='archive'){
   const entry=get('workflowLinks',collection);
   if(entry){
    update('workflowLinks',entry.id,{archivedAt:entry.archivedAt?'':new Date().toISOString()});
    closeModal();
    render();
   }
  }
 });
 window.NexuraWorkflow=Object.freeze({render,showActions,openRecord});
 render();
})();
