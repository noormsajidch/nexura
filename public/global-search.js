(()=>{'use strict';
// Search only the records already authorized for this session. Never query
// the wider workspace, join unscoped staff data, or expose deleted records.
const modules={
 tasks:['Diary / Tasks','Diary / Tasks'],taskOccurrences:['Diary / Tasks','Archived Tasks'],
 staff:['Staff / Team','Staff Listing'],criteria:['Staff / Team','Criteria'],targets:['Staff / Team','Targets'],performanceEntries:['Staff / Team','Previous Performance'],
 customers:['Customers / Clients','Expected Client/ Customer'],proposals:['Customers / Clients','Discussion / Submission'],payments:['Customers / Clients','Discussion / Submission'],policies:['Customers / Clients','Policy Records'],renewals:['Customers / Clients','Renewals'],events:['Customers / Clients','Business Credit'],
 cashbooks:['Finance','Cashbooks'],transactions:['Finance','Transactions'],
 files:['File Management','File Records'],movements:['File Management','File Movements'],dispatches:['File Management','Head Office Dispatch'],customLists:['File Management','Custom Lists'],customRows:['File Management','Custom List Records'],attachments:['File Management','Attachments']
};
let query='',moduleFilter='',sortOrder='';
const value=(...values)=>values.find(v=>v!==undefined&&v!==null&&String(v).trim()!=='')??'';
const live=r=>Boolean(r&&!r.deletedAt);
const visible=(collection,r)=>live(r)&&
 (collection!=='staff'||document.body.dataset.nxRole!=='staff'||r.id===window.NexuraTeamAccess?.staffId)&&
 (collection!=='customRows'||live(get('customLists',r.listId)));
const personOf=r=>r.personType==='Customer'?get('customers',r.personId):r.personType==='Staff'?get('staff',r.personId):null;
function describe(collection,record,parent=null){
 const customer=parent||get('customers',record.customer),person=personOf(record);
 const staff=get('staff',record.staff),list=collection==='customRows'?get('customLists',record.listId):null;
 const [module,base]=modules[collection]||['Record','Details'];
 let source=base;
 if(collection==='customers')source=window.NexuraClientProfile?.journeyStage(record)||record.stage||base;
 if(collection==='tasks'&&record.status==='Completed')source='Archived Tasks';
 if(collection==='files')source=record.type==='Reference Document'?'Reference Library':record.status==='Archived'?'Archived Files':base;
 if(list)source='Custom Lists · '+list.title;
 const firstCustom=list?.fields?.map(f=>record.values?.[f.id]).find(v=>String(v??'').trim());
 const linkedTask=collection==='taskOccurrences'?get('tasks',record.taskId):null;
 const name=String(value(collection==='customRows'?firstCustom:'',record.name,record.title,record.personName,record.importName,customer?.name,person?.name,linkedTask?.title,collection==='transactions'?get('cashbooks',record.book)?.name:'',staff?.name,record.number,source));
 const fields=[
  ['National ID',value(record.nationalId,record.registration,record.registrationNumber,customer?.nationalId,person?.nationalId)],
  [collection==='files'?'Code / Policy No.':'Code',value(record.code,person?.code,collection==='staff'?record.code:'')],
  [collection==='files'?'File ID':collection==='policies'?'Policy No.':'Reference',value(record.number,record.reference,record.fileId)],
  ['Phone',value(record.phone,record.importPhone,customer?.phone,person?.phone)],
  ['Note',value(record.note,record.notes,record.description)],
  ['Address',value(record.address,record.importAddress,customer?.address,person?.address)],
  ['Date',value(record.due,record.date,record.risk)],
  ['Status',record.status],['Document',record.attachmentName]
 ].filter(([,v])=>String(v??'').trim());
 const details=fields.map(([label,v])=>label+': '+v).join(' · ');
 return {module,source,name,fields,details};
}
function records(){
 const out=[];
 for(const collection of Object.keys(modules)){
  if(collection==='proposals'||collection==='payments')continue;
  for(const record of db[collection]||[])if(visible(collection,record))out.push({collection,record,parent:null,...describe(collection,record)});
 }
 for(const customer of db.customers||[])if(live(customer)){
  for(const collection of ['proposals','payments'])for(const record of customer[collection]||[])if(live(record))out.push({collection,record,parent:customer,...describe(collection,record,customer)});
 }
 return out;
}
const normalize=v=>String(v??'').toLocaleLowerCase();
function matches(entry,q){
 const terms=normalize(q).trim().split(/\s+/).filter(Boolean);
 const {record,parent,name,module,source,details}=entry;
 const parts=[name,module,source,details,JSON.stringify(record),parent?.name,parent?.phone,parent?.nationalId];
 return terms.every(term=>parts.some(v=>{
  const str=normalize(v);
  if(str.includes(term))return true;
  return /^[+\d().-]+$/.test(term)&&/\d/.test(term)&&str.split(/[^+\d(). -]/).some(piece=>piece.replace(/\D/g,'').includes(term.replace(/\D/g,'')));
 }));
}
function detail(c,r){const body=$('#modalBody');body.innerHTML='<div class="row"><h2>'+esc(modules[c]?.[1]||'Record')+'</h2><button id="closeModal" class="secondary">Close</button></div>'+Object.entries(r).filter(([k,v])=>typeof v!=='object'&&!['id','attachmentId'].includes(k)).map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(v)+'</p>').join('');$('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;}
function go(c,k,parentId=''){
 if(document.body.classList.contains('nx-session-locked')||['viewer','unlinked'].includes(document.body.dataset.nxRole)||!modules[c])return;
 const customer=parentId?get('customers',parentId):null;
 const nested=['proposals','payments'].includes(c);
 const r=nested?(live(customer)?customer[c]?.find(v=>v.id===k):null):get(c,k);
 if(!visible(c,r))return;
 nxRouteChange(()=>{
 subtab='';selectedBook='';
 switch(c){
 case'tasks':tile=0;tab=r.status==='Completed'?'Archived Tasks':'Diary / Tasks';render();taskView(k);break;
 case'taskOccurrences':tile=0;tab='Archived Tasks';render();if(get('tasks',r.taskId))taskView(r.taskId);else detail(c,r);break;
 case'staff':if(document.body.dataset.nxRole==='staff'){nxMyPerformance();break;}tile=1;tab='';render();staffProfile(k);break;
 case'criteria':case'targets':if(document.body.dataset.nxRole==='staff'){nxOpenCriteriaTargets(c==='targets');break;}tile=1;tab='Targets / Performance / Criteria';subtab=c==='criteria'?'Criteria':'Target';render();criterionForm(c==='targets',k);break;
 case'performanceEntries':if(document.body.dataset.nxRole==='staff'){nxMyPerformance();break;}tile=1;tab='Targets / Performance / Criteria';subtab='Previous Performance';render();performanceForm(r.staff,k);break;
 case'customers':tile=2;tab=window.NexuraClientProfile?.journeyStage(r)||stages[0];selectedClientStaff=r.staff||'';render();clientProfile(k);break;
 case'proposals':case'payments':tile=2;tab=stages[1];selectedClientStaff=customer.staff||'';render();window.NexuraClientProfile.openSearchRecord(customer.id,c,k);break;
 case'policies':tile=2;tab='Policy Records';selectedClientStaff=r.staff||'';render();if(canEditWorkflow())window.NexuraPolicyRecords.edit(k);else detail(c,r);break;
 case'renewals':case'events':tile=2;tab='Policy Records';render();detail(c,r);break;
 case'cashbooks':case'transactions':tile=3;tab='Cashbooks';selectedBook=c==='cashbooks'?k:r.book;render();if(c==='transactions')transactionDetails(k);break;
 case'files':tile=4;tab=r.type==='Reference Document'?'Reference Library':r.status==='Archived'?'Archived Files':'File Records';render();if(r.type==='Reference Document')window.NexuraReferenceLibrary.open(k);else fileForm(k);break;
 case'dispatches':tile=4;tab='Head Office Dispatch';render();window.NexuraOfficeTools.openDispatch(k);break;
 case'customLists':case'customRows':tile=4;tab='Custom Lists';render();if(c==='customLists')window.NexuraOfficeTools.openList(k);else window.NexuraOfficeTools.openRow(r.listId,k);break;
 case'movements':case'attachments':tile=4;tab='File Records';render();detail(c,r);break;
 }
 });
}
function renderSearch(){
 const host=$('#nx-global-search');if(!host)return;
 const filters=[...new Set(Object.values(modules).map(([module])=>module))];
 host.innerHTML='<div class="row start nx-global-search-controls">'+
  '<label for="nx-global-query"><strong>Live Search — All Records</strong><input type="search" id="nx-global-query" placeholder="Search any module, name, ID or policy number"></label>'+
  '<details class="nx-report-menu"><summary>Actions</summary><div class="nx-report-actions">'+
  '<label>Module <select id="nx-global-module">'+option('','All modules')+filters.map(label=>option(label,label)).join('')+'</select></label>'+
  '<label>Sort results <select id="nx-global-sort">'+option('','Default order')+option('asc','Name A–Z')+option('desc','Name Z–A')+'</select></label>'+
  '<div class="row start"><button type="button" id="nx-global-csv">Download CSV</button><button type="button" id="nx-global-print">PDF / Print</button><button type="button" id="nx-global-reset">Reset</button></div>'+
  '</div></details></div><div id="nx-global-results"></div>';
 const input=$('#nx-global-query'),out=$('#nx-global-results'),module=$('#nx-global-module'),sort=$('#nx-global-sort');
 const exportCsv=$('#nx-global-csv'),print=$('#nx-global-print');
 const headers=['Main Module','Sub-module','Name / Record','Identifiers / Details'];
 let reportRows=[];
 input.value=query;module.value=moduleFilter;sort.value=sortOrder;
 function draw(){
  query=input.value;moduleFilter=module.value;sortOrder=sort.value;
  out.replaceChildren();reportRows=[];exportCsv.disabled=print.disabled=true;
  if((!query.trim()&&!moduleFilter)||document.body.classList.contains('nx-session-locked'))return;
  const results=records().filter(r=>(!moduleFilter||r.module===moduleFilter)&&matches(r,query));
  for(const label of filters){
   const found=results.filter(r=>r.module===label);if(!found.length)continue;
   if(sortOrder)found.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})*(sortOrder==='asc'?1:-1));
   const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent=label+' ('+found.length+')';section.append(heading);
   for(const entry of found.slice(0,100)){
    const {collection,record,parent,name,source,fields,details}=entry;
    const line=document.createElement('div');line.className='nx-global-result';
    const desc=document.createElement('div');desc.dir='auto';
    const path=document.createElement('small');path.textContent=source;desc.append(path);
    const title=document.createElement('strong');title.textContent=name;desc.append(title);
    for(const [key,val] of fields){const field=document.createElement('small');field.textContent=key+': '+val;desc.append(field);}
    const open=document.createElement('button');open.type='button';open.className='secondary small';open.textContent='Go To Record';open.onclick=()=>go(collection,record.id,parent?.id);
    line.append(desc,open);section.append(line);
    reportRows.push([label,source,name,details]);
   }
   if(found.length>100){const hint=document.createElement('p');hint.textContent='Showing first 100 — refine search for more specific results.';section.append(hint);}
   out.append(section);
  }
  exportCsv.disabled=print.disabled=!reportRows.length;if(!reportRows.length)out.textContent='No matching records';
 }
 input.oninput=window.NexuraWorkPerf.debounce(draw);module.onchange=sort.onchange=draw;
 exportCsv.onclick=()=>csv(nxReportFilename('Dashboard Search'),headers,reportRows);
 print.onclick=()=>pdf('Dashboard Search Results',headers,reportRows);
 $('#nx-global-reset').onclick=()=>{input.value=module.value=sort.value='';draw();input.focus();};
 draw();
}
window.NexuraGlobalSearch=Object.freeze({render:renderSearch,describe,go,records,matches,viewRecord:(c,k)=>{const r=get(c,k);if(visible(c,r))detail(c,r);}});renderSearch();
})();
