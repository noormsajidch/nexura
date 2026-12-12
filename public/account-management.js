(()=>{
'use strict';
const app=document.getElementById('app');
const roles=['admin','manager','staff','viewer'];
async function request(body,path='/api/admin/accounts'){
 const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Account request failed');return d;
}
async function load(){
 const host=document.getElementById('nx-account-management');if(!host)return;
 if(document.body.dataset.nxRole!=='super_admin'){host.textContent='Super Admin access required.';return;}
 try{
 const result=await request();if(!host.isConnected)return;
 const archived=host.dataset.archived==='true';
 host.replaceChildren();
 host.append(button(archived?'Show active accounts':'Show archived accounts',()=>{host.dataset.archived=String(!archived);load();}));
 const form=document.createElement('form'),email=document.createElement('input'),role=document.createElement('select'),submit=document.createElement('button');
 email.type='email';email.required=true;email.placeholder='Google account email';email.setAttribute('aria-label','Google account email');
 for(const v of roles)role.add(new Option(v,v));role.value='staff';role.setAttribute('aria-label','Account role');
 submit.textContent='Approve account';submit.className='primary';form.append(email,role,submit);host.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(!confirm('Approve this Google account for its own isolated Work N Adapt workspace?'))return;submit.disabled=true;try{await request({action:'invite',email:email.value,role:role.value});await load();}catch(e){alert(e.message);submit.disabled=false;}};
 for(const u of result.users.filter(user=>Boolean(user.archived)===archived)){
 const row=document.createElement('div');row.className='panel';const name=document.createElement('p');const status=u.archived?'Archived':u.blocked||(u.block_at&&u.block_at<=Date.now()/1000)?'Blocked':u.status;
 name.textContent=[u.email,status,u.role,officeRoles[u.office_role],u.block_at&&'Block at '+new Date(u.block_at*1000).toLocaleString()].filter(Boolean).join(' · ');row.append(name);
 if(u.role!=='super_admin'){
 const pick=document.createElement('select');for(const v of roles)pick.add(new Option(v,v));pick.value=u.role;
 const save=document.createElement('button');save.type='button';save.textContent='Update role';save.className='secondary';
 save.onclick=async()=>{if(!confirm('Change account role?'))return;save.disabled=true;try{await request({action:'role',id:u.id,role:pick.value});await load();}catch(e){alert(e.message);save.disabled=false;}};
 row.append(pick,save,button('Access Settings',()=>accessForm(u)));
 if(status==='active'&&u.office_role)row.append(button('Assign Office Work',()=>assign(u)));
 }host.append(row);
 }
 }catch(e){host.textContent=e.message;}
}
const officeRoles={'':'No office assignments',assistant:'Office Assistant',representative:'Office Representative'};
const kinds={dispatch:'Head Office Dispatch',task:'Task',policy:'Policy Issue'};
const assignments='/api/office-assignments';
function button(label,onclick){
 const b=document.createElement('button');
 b.type='button';b.className='secondary';b.textContent=label;b.onclick=onclick;
 return b;
}
function accessForm(user){
 modal('Access Settings',select('officeRole','Office position',Object.entries(officeRoles).map(pair=>option(...pair)).join(''))+
  field('blockAt','Block access at (local date and time)','datetime-local')+
  '<label><input type="checkbox" name="blocked"> Block access now</label>'+
  '<label><input type="checkbox" name="archived"> Archive account</label>',async data=>{
   const blockAt=data.blockAt?Math.floor(new Date(data.blockAt).getTime()/1000):null;
   await request({action:'access',id:user.id,officeRole:data.officeRole,blockAt,blocked:!!data.blocked,archived:!!data.archived});
   setTimeout(load,0);
  });
 const form=$('#editForm');
 form.elements.officeRole.value=user.office_role||'';
 form.elements.blocked.checked=!!user.blocked;
 form.elements.archived.checked=!!user.archived;
 if(user.block_at){
  const date=new Date(user.block_at*1000);
  form.elements.blockAt.value=nxLocalDate(date)+'T'+date.toTimeString().slice(0,5);
 }
}
function assign(user){
 modal('Assign Office Work',select('kind','Work type',Object.entries(kinds).map(pair=>option(...pair)).join(''))+
  field('title','Title','text','required maxlength="200"')+field('due','Due date','date')+note('instructions','Instructions for assignee'),async data=>{
   await request({...data,action:'assign',assignee:user.id},assignments);
  });
}
async function loadAssignments(){
 const host=document.getElementById('nx-office-inbox');
 if(!host)return;
 try{
  const result=await request(null,assignments);
  if(!host.isConnected)return;
  host.replaceChildren();
  if(!result.records.length){host.textContent='No office assignments.';return;}
  for(const record of result.records){
   const row=document.createElement('article');
   row.className='panel';
   const title=document.createElement('h3');
   title.textContent=record.title;
   row.append(title);
   for(const text of [[kinds[record.kind],record.assignee_name,record.status,record.due_date&&'Due '+record.due_date].filter(Boolean).join(' · '),record.instructions,record.response]){
    if(!text)continue;
    const line=document.createElement('p');line.textContent=text;row.append(line);
   }
   const canSubmit=String(record.assignee_id)===String(nxAccount.userId)&&['Assigned','In progress'].includes(record.status);
   const canClose=String(record.owner_id)===String(nxAccount.userId)&&record.status==='Submitted';
   if(canSubmit||canClose)row.append(button(canClose?'Review & close':'Update progress',()=>{
    modal(record.title,select('status','Status',canClose?option('Closed','Closed'):option('In progress','In progress')+option('Submitted','Submit to office'))+
     (canSubmit?note('response','Work notes / result'):''),async data=>{
      await request({...data,action:'progress',id:record.id,revision:record.revision},assignments);
     });
    if(canSubmit)$('#editForm').elements.response.value=record.response||'';
   }));
   host.append(row);
  }
 }catch(error){host.textContent=error.message;}
}
window.NexuraOfficeAccounts=Object.freeze({loadAssignments});
app.addEventListener('click',e=>{if(e.target.closest('#nx-load-accounts'))load();});
})();