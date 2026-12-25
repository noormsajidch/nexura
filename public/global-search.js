(()=>{'use strict';
const groups={tasks:'Tasks / Diary',staff:'Staff / Team',criteria:'Criteria',targets:'Targets',performanceEntries:'Previous Performance',customers:'Customers / Clients',policies:'Policies',cashbooks:'Cashbooks',transactions:'Transactions',files:'File Records',dispatches:'Head Office Dispatch',customLists:'Custom Lists',customRows:'Custom List Records'};
let query='',moduleFilter='',sortOrder='';
function describe(collection,record,fallback=groups[collection]||'Record'){
 const customer=get('customers',record.customer);
 const person=record.personType==='Customer'?get('customers',record.personId):get('staff',record.personId);
 const list=collection==='customRows'?get('customLists',record.listId):null;
 const value=list?.fields?.map(field=>record.values?.[field.id]).find(value=>String(value??'').trim());
 const name=collection==='files'?record.name||record.title||customer?.name:
  collection==='policies'?record.name||customer?.name||record.title:
  collection==='transactions'?record.personName||person?.name||get('cashbooks',record.book)?.name:
  collection==='customRows'?value:record.title||record.name||customer?.name;
 const source=list?.title||(collection==='customLists'?record.title:fallback);
 const details=collection==='files'?[
  record.title!==name&&record.title,record.number&&'File No. '+record.number,record.code&&'Policy / Code '+record.code,record.date&&nxDateDisplay(record.date)
 ]:collection==='policies'?[record.number&&'Policy No. '+record.number,record.due&&nxDateDisplay(record.due)]:
  [record.code,record.designation,record.due&&nxDateDisplay(record.due),record.date&&nxDateDisplay(record.date)];
 return {name:String(name||record.number||source||fallback),source,details:details.filter(Boolean).join(' · ')};
}
const visible=(collection,record)=>Boolean(record&&!record.deletedAt&&(collection!=='customRows'||get('customLists',record.listId)&&!get('customLists',record.listId).deletedAt));
function go(c,k){if(document.body.classList.contains('nx-session-locked'))return;const r=get(c,k);if(!visible(c,r))return;subtab='';selectedBook='';switch(c){
case'tasks':tile=0;tab='Diary / Tasks';render();taskView(k);break;
case'staff':tile=1;tab='';render();staffProfile(k);break;
case'criteria':case'targets':tile=1;tab='Targets / Performance / Criteria';subtab=c==='criteria'?'Criteria':'Target';render();criterionForm(c==='targets',k);break;
case'performanceEntries':tile=1;tab='';render();performanceForm(r.staff,k);break;
case'customers':tile=2;tab=stages.includes(r.stage)?r.stage:stages[0];selectedClientStaff=r.staff||'';render();clientProfile(k);break;
case'policies':tile=2;tab='Policy Records';selectedClientStaff=r.staff||'';render();if(get('customers',r.customer))clientProfile(r.customer);else detail(c,r);break;
case'cashbooks':case'transactions':tile=3;tab='Cashbooks';selectedBook=c==='cashbooks'?k:r.book;render();if(c==='transactions')detail(c,r);break;
case'files':tile=4;tab=r.type==='Reference Document'?'Reference Library':'File Records';render();if(r.type==='Reference Document')window.NexuraReferenceLibrary.open(k);else fileForm(k);break;
case'dispatches':tile=4;tab='Head Office Dispatch';render();window.NexuraOfficeTools.openDispatch(k);break;
case'customLists':case'customRows':tile=4;tab='Custom Lists';render();if(c==='customLists')window.NexuraOfficeTools.openList(k);else window.NexuraOfficeTools.openRow(r.listId,k);break;
}}
function detail(c,r){$('#modalBody').innerHTML='<div class="row"><h2>'+esc(groups[c])+'</h2><button id="closeModal" class="secondary">Close</button></div>'+Object.entries(r).filter(([k,v])=>typeof v!=='object'&&!['id','attachmentId'].includes(k)).map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(v)+'</p>').join('');$('#modal').classList.remove('hidden');$('#closeModal').onclick=closeModal;}
function renderSearch(){
 const host=$('#nx-global-search');if(!host)return;
 host.innerHTML='<div class="row start nx-global-search-controls">'+
  '<label for="nx-global-query"><strong>Live Search — All Records</strong><input type="search" id="nx-global-query" placeholder="Search any module, name, ID or policy number"></label>'+
  '<details class="nx-report-menu"><summary>Advanced Actions</summary><div class="nx-report-actions">'+
  '<label>Module <select id="nx-global-module">'+option('','All modules')+Object.entries(groups).map(([key,label])=>option(key,label)).join('')+'</select></label>'+
  '<label>Sort results <select id="nx-global-sort">'+option('','Default order')+option('asc','Name A–Z')+option('desc','Name Z–A')+'</select></label>'+
  '<div class="row start"><button type="button" id="nx-global-csv">Download CSV</button><button type="button" id="nx-global-print">PDF / Print</button><button type="button" id="nx-global-reset">Reset</button></div>'+
  '</div></details></div><div id="nx-global-results"></div>';
 const input=$('#nx-global-query'),out=$('#nx-global-results'),module=$('#nx-global-module'),sort=$('#nx-global-sort');
 const exportCsv=$('#nx-global-csv'),print=$('#nx-global-print');
 const headers=['Module','Record','Details'];
 let reportRows=[];
 input.value=query;
 module.value=moduleFilter;
 sort.value=sortOrder;
 function draw(){
  query=input.value; moduleFilter=module.value; sortOrder=sort.value;
  const q=query.trim().toLowerCase();
  out.replaceChildren();reportRows=[];
  exportCsv.disabled=print.disabled=true;
  if(!q&&!module.value)return;
  for(const [collection,label] of Object.entries(groups)){
   if(module.value&&module.value!==collection)continue;
   const matches=(db[collection]||[]).filter(r=>visible(collection,r))
    .map(record=>({record,...describe(collection,record,label)}))
    .filter(result=>!q||q.split(/\s+/).every(term=>
      [JSON.stringify(result.record),result.name,result.details,result.source].join(' ').toLocaleLowerCase().includes(term)));
   if(!matches.length)continue;
   if(sort.value)matches.sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true})*(sort.value==='asc'?1:-1));
   const section=document.createElement('section');
   const heading=document.createElement('h3');heading.textContent=label+' ('+matches.length+')';section.append(heading);
   for(const {record,name,source,details} of matches.slice(0,50)){
    const line=document.createElement('div');line.className='nx-global-result';
    const desc=document.createElement('div');desc.dir='auto';
    const title=document.createElement('strong');title.textContent=name;desc.append(title);
    if(details||source!==label){
     const meta=document.createElement('small');meta.textContent=[source!==label?source:'',details].filter(Boolean).join(' · ');desc.append(meta);
    }
    const open=document.createElement('button');open.type='button';open.className='secondary small';open.textContent='Go To Record';open.onclick=()=>go(collection,record.id);
    line.append(desc,open);section.append(line);
    reportRows.push([source,name,details]);
   }
   if(matches.length>50){const hint=document.createElement('p');hint.textContent='Showing first 50 — refine search for more specific results.';section.append(hint);}
   out.append(section);
  }
  exportCsv.disabled=print.disabled=!reportRows.length;
  if(!reportRows.length)out.textContent='No matching records';
 }
 input.oninput=window.NexuraWorkPerf.debounce(draw);module.onchange=sort.onchange=draw;
 exportCsv.onclick=()=>csv(nxReportFilename('Dashboard Search'),headers,reportRows);
 print.onclick=()=>pdf('Dashboard Search Results',headers,reportRows);
 $('#nx-global-reset').onclick=()=>{input.value=module.value=sort.value='';draw();input.focus();};
 draw();
}
window.NexuraGlobalSearch=Object.freeze({render:renderSearch,describe,go,viewRecord:(c,k)=>{const r=get(c,k);if(visible(c,r))detail(c,r);}});renderSearch();
})();