(()=>{
'use strict';
const app=document.getElementById('app');
const roles=['admin','manager','staff','viewer'];
async function request(body){
 const r=await fetch('/api/admin/accounts',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Account request failed');return d;
}
async function load(){
 const host=document.getElementById('nx-account-management');if(!host)return;
 if(document.body.dataset.nxRole!=='super_admin'){host.textContent='Super Admin access required.';return;}
 try{
 const result=await request();if(!host.isConnected)return;
 host.replaceChildren();
 const form=document.createElement('form'),email=document.createElement('input'),role=document.createElement('select'),submit=document.createElement('button');
 email.type='email';email.required=true;email.placeholder='Google account email';email.setAttribute('aria-label','Google account email');
 for(const v of roles)role.add(new Option(v,v));role.value='staff';role.setAttribute('aria-label','Account role');
 submit.textContent='Approve account';submit.className='primary';form.append(email,role,submit);host.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(!confirm('Approve this Google account for its own isolated NEXURA workspace?'))return;submit.disabled=true;try{await request({action:'invite',email:email.value,role:role.value});await load();}catch(e){alert(e.message);submit.disabled=false;}};
 for(const u of result.users){
 const row=document.createElement('div');row.className='panel';const name=document.createElement('p');name.textContent=u.email+' — '+u.status+' — '+u.role;row.append(name);
 if(u.role!=='super_admin'){
 const pick=document.createElement('select');for(const v of roles)pick.add(new Option(v,v));pick.value=u.role;
 const save=document.createElement('button');save.type='button';save.textContent='Update role';save.className='secondary';
 save.onclick=async()=>{if(!confirm('Change account role?'))return;save.disabled=true;try{await request({action:'role',id:u.id,role:pick.value});await load();}catch(e){alert(e.message);save.disabled=false;}};
 row.append(pick,save);
 }host.append(row);
 }
 }catch(e){host.textContent=e.message;}
}
app.addEventListener('click',e=>{if(e.target.closest('#nx-load-accounts'))load();});
})();