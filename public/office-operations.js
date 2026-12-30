(() => {
 'use strict';
 const frequencies=[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']];
 const financeViews={Receivables:'receivable',Payables:'payable',Budgets:'budget','Recurring Transactions':'recurring','Finance Audit':'audit'};
 const kindNames={receivable:'Receivable',payable:'Payable',budget:'Budget',recurring:'Recurring Transaction'};
 const states={pending:'Pending approval',approved:'Approved',active:'Active',rejected:'Rejected',settled:'Settled',available:'Available'};
 const choices=values=>values.map(([value,label])=>option(value,nxAppText(label))).join('');
 const admin=()=>['admin','super_admin','manager'].includes(document.body.dataset.nxRole);
 function action(label,kind,key=''){
  return '<button class="'+(kind==='create'?'primary':'secondary small')+'" type="button" data-office-command="'+esc(kind)+'" data-office-item="'+esc(key)+'">'+esc(nxAppText(label))+'</button>';
 }
 function setStatus(host,message,error=false){
  const status=host.querySelector('[role=status]');
  if(status){status.textContent=nxAppText(message);status.classList.toggle('warning',error);}
 }
 const htmlRows=rows=>row=>'<tr>'+rows(row).map(text=>'<td dir="auto">'+esc(text??'')+'</td>').join('')+'</tr>';
 async function call(space,data,query=''){
  if(document.body.classList.contains('nx-session-locked'))throw Error('Sign in to continue.');
  const response=await fetch('/api/office-operations?space='+encodeURIComponent(space)+query,{
   method:data?'POST':'GET',cache:'no-store',headers:{
    'X-Nexura-User':nxAccount.userId,'X-Nexura-Generation':String(nxAccount.generation),
    ...(data?{'Content-Type':'application/json'}:{})
   },...(data?{body:JSON.stringify(data)}:{})
  });
  const result=await response.json();
  if(!response.ok||!result.ok)throw Error(result.error||'Office operations unavailable');
  if(document.body.classList.contains('nx-session-locked'))throw Error('Sign in to continue.');
  return result;
 }
 function titleFor(item){return item.data.title||kindNames[item.kind]||'';}
 function setSubmit(label){const button=$('#editForm [type=submit]');if(button)button.textContent=nxAppText(label);}
 function statusText(item){return nxAppText(states[item.state]||item.state);}
 async function handleControl(host,control,task){
  control.disabled=true;
  try{await task();}
  catch(error){if(host.isConnected)setStatus(host,error.message,true);}
  finally{if(control.isConnected)control.disabled=false;}
 }
 function financeForm(kind){
  const books=db.cashbooks.filter(book=>!book.deletedAt);
  const isBudget=kind==='budget',isRecurring=kind==='recurring';
  const dates=field('day',isBudget?'From date':'Due Date','date','required')+
   (isBudget?field('end','Through date','date','required'):'');
  modal('Add '+kindNames[kind],'<div class="grid">'+field('title','Title','text','maxlength="180" required')+
   field('amount',isBudget?'Budget Limit (PKR)':'Amount (PKR)','number','required min="0.01" max="999999999.99" step="0.01"')+dates+
   field('category','Category','text','maxlength="80"'+(isBudget?' required':''))+
   (isBudget?'':field('person','Person','text','maxlength="180"')+
    select('book','Cashbook',option('','Select cashbook')+books.map(book=>option(book.id,book.name)).join(''),'required'))+
   (isRecurring?select('frequency','Frequency',choices(frequencies))+
    select('direction','Direction',choices([['payable','Payable'],['receivable','Receivable']])):'')+'</div>',async data=>{
   await call('finance',{...data,kind,action:'create'});
  });
  $('#editForm').elements.day.value=now();
  if(isBudget)$('#editForm').elements.end.value=now();
 }
 function budgetUsed(data){
  return db.transactions.filter(row=>!row.deletedAt&&!row.transferId&&row.type==='Debit'&&
   row.date>=data.day&&row.date<=data.end&&String(row.category||'').trim().toLowerCase()===data.category.toLowerCase())
   .reduce((sum,row)=>sum+Math.round((Number(row.amount)||0)*100),0);
 }
 function permittedFinanceActions(item){
  if(!admin())return '';
  if(item.state==='pending')return action('Approve','approve',item.id)+action('Reject','reject',item.id);
  if(item.state==='approved')return action('Record Settlement','settle',item.id);
  if(['active','rejected','settled'].includes(item.state))return action('Archive','archive',item.id);
  return '';
 }
 async function renderFinance(host,view,before){
  const kind=financeViews[view];
  if(!kind)return;
  const audit=kind==='audit';
  host.innerHTML='<section class="panel"><div class="row start"><h3>'+esc(nxAppText(view))+'</h3>'+
   (!audit&&admin()?action('Add '+kindNames[kind],'create'):'')+'</div><p role="status">'+esc(nxAppText('Loading…'))+'</p><div data-office-results></div></section>';
  const create=host.querySelector('[data-office-command=create]');
  if(create)create.onclick=()=>financeForm(kind);
  const output=host.querySelector('[data-office-results]');
  try{
   const result=await call(audit?'audit':'finance',undefined,before?'&before='+encodeURIComponent(before):'');
   if(!output.isConnected)return;
   if(audit){
    output.innerHTML=table(['Date','Type','Record','Event','Amount (PKR)'],result.audit,htmlRows(row=>{
     const data=JSON.parse(row.data_json);
     return [nxFormatDateTime(new Date(row.at*1000)),row.kind,data.title||data.name||row.item_id,row.event,
      data.amount!==undefined?money(nxOfficeKindsForAudit(row.kind)?data.amount/100:data.amount):''];
    }));
    if(result.next)output.insertAdjacentHTML('beforeend',action('Older Entries','older',result.next));
    if(before)output.insertAdjacentHTML('beforeend',action('Latest Entries','latest'));
    output.querySelector('[data-office-command=older]')?.addEventListener('click',event=>renderFinance(host,view,event.currentTarget.dataset.officeItem));
    output.querySelector('[data-office-command=latest]')?.addEventListener('click',()=>renderFinance(host,view));
   }else{
    const items=result.items.filter(item=>item.kind===kind);
    const budget=kind==='budget',recurring=kind==='recurring';
    const headers=budget?['Title','Category','From date','Through date','Budget Limit (PKR)','Spent (PKR)','Remaining (PKR)','Actions']:
     ['Title','Person','Cashbook','Due Date','Amount (PKR)',...(recurring?['Frequency','Direction']:[]),'Status','Actions','Category',...(recurring?['First Due Date']:[])];
    output.innerHTML=table(headers,items,item=>{
     const d=item.data,used=budget?budgetUsed(d):0;
     const values=budget?[d.title,d.category,d.day,d.end,money(d.amount/100),money(used/100),money((d.amount-used)/100)]:
      [d.title,d.person,get('cashbooks',d.book)?.name||d.book,item.nextDay||d.day,money(d.amount/100),
       ...(recurring?[nxAppText(d.frequency),nxAppText(kindNames[d.direction])]:[]),statusText(item)];
     return '<tr>'+values.map(text=>'<td dir="auto">'+esc(text??'')+'</td>').join('')+'<td>'+permittedFinanceActions(item)+'</td>'+(budget?'':'<td>'+esc(d.category||'')+'</td>'+(recurring?'<td>'+esc(d.day||'')+'</td>':''))+'</tr>';
    });
    output.querySelector('table').dataset.reportTitle=view;
    for(const button of output.querySelectorAll('[data-office-command]')){
     const item=items.find(x=>x.id===button.dataset.officeItem),cmd=button.dataset.officeCommand;
     button.onclick=()=>handleControl(host,button,async()=>{
      const data={id:item.id,revision:item.revision,action:cmd};
      if(cmd==='settle'){
       modal('Record Settlement','<p>'+esc(titleFor(item))+' · '+esc(money(item.data.amount/100))+'</p>'+
        field('day','Settlement Date','date','required'),async values=>{
        await call('finance',{...data,day:values.day});
        window.NexuraRecordSync?.refresh();
       });
       $('#editForm').elements.day.value=now();
       setSubmit('Post to Cashbook');return;
      }
      if(cmd==='archive'&&!confirm('Archive this finance record?'))return;
      await call('finance',data);
      await renderFinance(host,view);
     });
    }
    if(result.limited)setStatus(host,'Showing the newest office records.');
   }
   if(!result.limited)setStatus(host,'');
  }catch(error){if(host.isConnected)setStatus(host,error.message,true);}
 }
 function nxOfficeKindsForAudit(kind){return Object.hasOwn(kindNames,kind);}
 function subscribe(){
  modal('Schedule Report',select('report','Report',choices([['office','Pending Office Report'],['finance','Finance Activity Report']]))+
   select('frequency','Frequency',choices(frequencies))+field('day','First Delivery Date','date','required')+
   '<p class="muted">'+esc(nxAppText('Reports arrive in this private inbox from 08:00 Pakistan time. Office reports use synced data.'))+'</p>',async data=>{
    await call('reports',{...data,action:'create',kind:'subscription'});
   });
  $('#editForm').elements.day.value=now();
  setSubmit('Schedule Report');
 }
 async function renderReports(host){
  host.innerHTML='<section class="panel"><div class="row start"><h3>'+esc(nxAppText('Report Inbox & Flashback'))+'</h3>'+
   action('Schedule Report','schedule')+action('Refresh','refresh')+'</div><p role="status">'+esc(nxAppText('Loading…'))+'</p><div data-office-results></div></section>';
  host.querySelector('[data-office-command=schedule]').onclick=subscribe;
  host.querySelector('[data-office-command=refresh]').onclick=()=>renderReports(host);
  const output=host.querySelector('[data-office-results]');
  try{
   const {items,limited}=await call('reports');
   if(!output.isConnected)return;
   const sections=[['Scheduled Reports','subscription'],['Delivered Reports','delivery'],['Saved Flashback Snapshots','snapshot']];
   output.innerHTML=sections.map(([heading,kind])=>'<section><h4>'+esc(nxAppText(heading))+'</h4>'+
    table(['Title',kind==='subscription'?'Next Delivery':'Date','Status','Actions',...(kind==='subscription'?['Report','Frequency','First Delivery Date']:[])],items.filter(item=>item.kind===kind),item=>
     '<tr><td>'+esc(titleFor(item))+'</td><td>'+esc(item.nextDay||item.data.day||'')+'</td><td>'+esc(statusText(item))+'</td><td>'+
     (kind==='subscription'?'':action('View','show',item.id))+action('Archive','archive',item.id)+'</td>'+(kind==='subscription'?'<td>'+esc(item.data.report||'')+'</td><td>'+esc(item.data.frequency||'')+'</td><td>'+esc(item.data.day||'')+'</td>':'')+'</tr>')+'</section>').join('');
   for(const button of output.querySelectorAll('[data-office-command]')){
    const item=items.find(record=>record.id===button.dataset.officeItem);
    button.onclick=()=>handleControl(host,button,async()=>{
     if(button.dataset.officeCommand==='archive'){
      if(!confirm('Archive this report or stop its schedule?'))return;
      await call('reports',{id:item.id,revision:item.revision,action:'archive'});
      await renderReports(host);
     }else{
      const response=await call('reports',undefined,'&id='+encodeURIComponent(item.id));
      if(output.isConnected)showReport(response.item.data);
     }
    });
   }
   setStatus(host,limited?'Showing the newest office records.':'');
  }catch(error){if(host.isConnected)setStatus(host,error.message,true);}
 }
 function showReport(data){
  const title=data.title+' · '+nxDateDisplay(data.day);
  modal(title,(data.truncated?'<p class="warning">This report contains the first 200 records per module.</p>':'')+
   table(data.headers,data.rows,htmlRows(values=>values))+
   action('Print / Save PDF','print')+action('Download CSV','csv'),()=>false);
  $('#editForm [type=submit]').hidden=true;
  $('#editForm [data-office-command=print]').onclick=()=>pdf(title,data.headers,data.rows,{preserveBlanks:true});
  $('#editForm [data-office-command=csv]').onclick=()=>csv(title,data.headers,data.rows);
 }
 async function saveSnapshot(title,headers,rows){
  return call('reports',{action:'create',kind:'snapshot',title,headers,rows:rows.map(row=>row.map(cell=>String(cell??'')))});
 }
 function openReports(){tile=6;tab='Dashboard';subtab='Reports';render();}
 window.NexuraOfficeOperations=Object.freeze({saveSnapshot,openReports,renderReports,renderFinance,financeViews,financeForm});
})();
