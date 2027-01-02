(()=>{
'use strict';
const app=document.getElementById('app');
const roles=['admin','manager','staff','viewer'];
const roleNames={admin:'Admin · Area Manager',manager:'Manager · Sales Manager / Senior Sales Manager',staff:'Staff · Sales Representative',viewer:'Viewer · Office Assistant / Clerk'};
const roleChoices=['admin','manager-sm','manager-ssm','staff','viewer'];
const choiceNames={...roleNames,'manager-sm':'Manager · Sales Manager','manager-ssm':'Manager · Senior Sales Manager'};
const roleSelection=value=>({role:value.startsWith('manager-')?'manager':value,designation:({'manager-sm':'Sales Manager','manager-ssm':'Senior Sales Manager',admin:'Area Manager',staff:'Sales Representative'})[value]||''});
const delegation='/api/office-delegation';

async function request(body,path='/api/admin/accounts'){
 const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Account request failed');return d;
}
async function load(){
 const host=document.getElementById('nx-account-management');if(!host||host.dataset.loading==='true')return;
 if(document.body.dataset.nxRole!=='super_admin'){host.textContent='Super Admin access required.';return;}
 host.dataset.loading='true';
 try{
 const result=await request();const linked=await request(null,delegation);if(!host.isConnected)return;
 const archived=host.dataset.archived==='true';
 host.replaceChildren();
 host.append(button(archived?'Show active accounts':'Show archived accounts',()=>{host.dataset.archived=String(!archived);load();}));
 host.append(button('Transfer Super Admin Google Login',adminTransferForm));
 const form=document.createElement('form'),email=document.createElement('input'),role=document.createElement('select'),submit=document.createElement('button');
 form.setAttribute('data-nx-guard','');email.name='email';role.name='role';submit.type='submit';email.type='email';email.required=true;email.placeholder='Google account email';email.setAttribute('aria-label','Google account email');
 for(const v of roleChoices)role.add(new Option(choiceNames[v],v,v==='staff',v==='staff'));role.value='staff';role.setAttribute('aria-label','Account role');
 submit.textContent='Approve account';submit.className='primary';const identifierKind=document.createElement('select'),identifierValue=document.createElement('input');
 identifierKind.add(new Option('Registration Number / National ID','nationalId'));identifierKind.add(new Option('Code Number','code'));
 identifierValue.placeholder='Staff identification';identifierValue.maxLength=100;identifierValue.required=true;
 identifierValue.setAttribute('aria-label','Staff registration, National ID or code number');identifierKind.setAttribute('aria-label','Staff identifier type');
 role.onchange=()=>{identifierKind.hidden=identifierValue.hidden=role.value==='viewer';identifierValue.required=role.value!=='viewer';};
 form.append(email,role,identifierKind,identifierValue,submit);host.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(!confirm('Approve this Google account with the selected staff profile and its permitted team access?'))return;submit.disabled=true;window.NexuraWorkspaceGuard?.saving(form,true);try{await request({action:'invite',email:email.value,...roleSelection(role.value),identifierKind:identifierKind.value,identifierValue:identifierValue.value});window.NexuraWorkspaceGuard?.clean(form);nxShowSuccess('Account approved successfully.');await load();}catch(e){alert(e.message);submit.disabled=false;}finally{window.NexuraWorkspaceGuard?.saving(form,false);}};
 for(const u of result.users.filter(user=>Boolean(user.archived)===archived)){
 const row=document.createElement('div');row.className='panel';const name=document.createElement('p');const status=u.archived?'Archived':u.blocked||(u.block_at&&u.block_at<=Date.now()/1000)?'Blocked':u.status;
 const assistant=linked.assistants.find(item=>item.id===u.id);
 name.textContent=[u.email,status,roleNames[u.role]||u.role,assistant?.code,officeRoles[u.office_role],u.staff_id?'Linked: '+(get('staff',u.staff_id)?.name||u.staff_id):u.role==='viewer'?'':'Staff link required',u.block_at&&'Block at '+new Date(u.block_at*1000).toLocaleString()].filter(Boolean).join(' · ');row.append(name);
 if(u.role!=='super_admin'){
 if(u.role!=='viewer')row.append(button(u.staff_id?'Change Staff Profile / Role':'Link Staff Profile',()=>linkStaff(u)));
 row.append(button('Access Settings',()=>accessForm(u)));
 if(status==='active'&&u.role==='viewer')row.append(button('Link Assistant / Clerk',()=>linkAssistant(u,result.users,assistant)));
 if(status==='active'&&u.office_role&&u.role!=='viewer')row.append(button('Assign Office Work',()=>assign(u)));
 }host.append(row);
 }
 }catch(e){host.textContent=e.message;host.append(button('Retry',load));}finally{delete host.dataset.loading;}
}
const officeRoles={'':'No office assignments',assistant:'Office Assistant',representative:'Office Representative'};
const kinds={dispatch:'Head Office Dispatch',task:'Task',policy:'Policy Issue'};
const assignments='/api/office-assignments';
function button(label,onclick){
 const b=document.createElement('button');
 b.type='button';b.className='secondary';b.textContent=label;b.onclick=onclick;
 return b;
}
function adminTransferForm(){
 modal('Transfer Super Admin Google Login',
  '<p>Keep your current Super Admin logged in. Enter the new Google email and choose that exact account on the Google sign-in page. Your existing workspace ID, records, office profile, staff permissions and attachments will remain unchanged. Old Google login access will end only after successful verification.</p>'+
  field('email','New Google email','email','required maxlength="254"')+
  '<p class="muted">For security, start within 10 minutes of a fresh sign-in. This changes only NEXURA+ login, not GitHub or Cloudflare ownership.</p>',async data=>{
   if(!confirm('Transfer full Super Admin access to this new verified Google account? Continue only if you control both accounts.'))return false;
   const result=await request({email:data.email},'/api/admin/login-transfer');
   const target=new URL(result.url);
   if(target.origin!=='https://accounts.google.com'||target.pathname!=='/o/oauth2/v2/auth')throw Error('Unexpected sign-in destination');
   window.NexuraWorkspaceGuard?.clean($('#editForm'));location.assign(target.href);return false;
  });
}
function linkStaff(user){
 modal('Link Staff Profile / Role',select('role','Role',roleChoices.filter(v=>v!=='viewer').map(v=>option(v,choiceNames[v])).join(''))+
  select('identifierKind','Staff identifier',option('nationalId','Registration / National ID')+option('code','Code Number'))+
  field('identifierValue','Exact staff identifier','text','required maxlength="100"')+
  '<p class="muted">The server will resolve the exact active staff record. Existing personal account records are not merged.</p>',async data=>{
   if(!confirm('Apply this staff profile and role? The previous team access will end.'))return false;
   await request({action:'linkStaff',id:user.id,...data,...roleSelection(data.role)});setTimeout(load,0);
  });
 const form=$('#editForm');const staff=get('staff',user.staff_id);form.elements.role.value=user.role==='manager'?(staff?.designation==='Senior Sales Manager'?'manager-ssm':'manager-sm'):user.role;
 if(staff){form.elements.identifierKind.value=user.identifier_kind||'code';form.elements.identifierValue.value=staff[form.elements.identifierKind.value]||'';}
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
function linkAssistant(user,users,existing){
 const supervisors=users.filter(item=>item.status==='active'&&!item.archived&&!item.blocked&&['super_admin','admin','manager','staff'].includes(item.role));
 modal('Link Assistant / Clerk',
  select('ownerId','Supervisor account',option('','Select supervisor')+supervisors.map(item=>option(item.id,item.email)).join(''),'required')+
  field('code','Assistant Code','text','required maxlength="31" placeholder="A208285"'),async data=>{
   await request({assistantId:user.id,ownerId:data.ownerId,code:data.code},delegation);
   setTimeout(load,0);
  });
 const form=$('#editForm');
 form.elements.ownerId.value=existing?.owner_id||'';
 form.elements.code.value=existing?.code||'';
}
let showClosed=false;
function assign(user,officeOnly=false){
 modal('Assign Office Work',select('kind','Work type',Object.entries(kinds).filter(([kind])=>!officeOnly||kind!=='policy').map(pair=>option(...pair)).join(''))+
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
  if(['super_admin','admin','manager','staff'].includes(document.body.dataset.nxRole)){
   const list=await request(null,delegation);
   if(!host.isConnected)return;
   for(const user of list.assistants.filter(item=>item.owner_id===nxAccount.userId)){
    host.append(button('Assign Work · '+user.code,()=>assign(user,true)));
   }
  }
  host.append(button(showClosed?'Show active assignments':'Show approved archive',()=>{showClosed=!showClosed;loadAssignments();}));
  const visible=result.records.filter(record=>(record.status==='Closed')===showClosed);
  if(!visible.length){const empty=document.createElement('p');empty.textContent='No office assignments.';host.append(empty);return;}
  for(const record of visible){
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
   if(canSubmit||canClose)row.append(button(canClose?'Review & approve completion':'Update progress',()=>{
    modal(record.title,select('status','Status',canClose?option('Closed','Approve & Archive'):option('In progress','In progress')+option('Submitted','Submit to office'))+
     (canSubmit?note('response','Work notes / result'):''),async data=>{
      await request({...data,action:'progress',id:record.id,revision:record.revision},assignments);
     });
    if(canSubmit)$('#editForm').elements.response.value=record.response||'';
   }));
   host.append(row);
  }
 }catch(error){host.textContent=error.message;}
}
window.NexuraOfficeAccounts=Object.freeze({loadAssignments,loadAccounts:load});
app.addEventListener('click',e=>{if(e.target.closest('#nx-load-accounts'))load();});
})();