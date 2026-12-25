(()=>{'use strict';
const button=document.getElementById('nx-auth-email'),panel=document.getElementById('nx-account-profile');
let user=null,profile={},revision=0,pending=null,conflict=null,busy=false,again=false,setupShown=false,cloudRead=false;
const cached=()=>nxAccount.read('reportIdentity',{})||{};
const guard=()=>window.NexuraWorkspaceGuard;
const officeName=()=>String(profile.office||'').trim();
function brand(){
 const name=officeName(),heading=document.getElementById('nx-office-title');
 if(heading){const title=name||"Office workspace";if(heading.textContent!==title)heading.textContent=title;heading.hidden=false;}
 document.title=name?name+' — NEXURA+':'NEXURA+';
}
function show(){
 if(!user||document.body.classList.contains('nx-session-locked')||panel.open)return;
 panel.hidden=false;panel.style.removeProperty('display');panel.showModal();button.setAttribute('aria-expanded','true');
 const office=panel.querySelector('[name=office]');if(!officeName())office?.focus();
 guard()?.track(panel.querySelector('form'));
}
function collapse(force=false){
 if(!panel.open){panel.hidden=true;return;}
 const close=()=>{panel.close();panel.hidden=true;button.setAttribute('aria-expanded','false');};
 const form=panel.querySelector('form');
 if(force===true){close();return;}
 if(guard())guard().request(form,()=>{populate(true);close();},guard().saveForm(form));else close();
}
function maybeSetup(){
 if(!user||!cloudRead||officeName()||setupShown||document.body.classList.contains('nx-session-locked'))return;
 const other=document.querySelector('dialog[open]:not(#nx-account-profile)');
 if(other){other.addEventListener('close',maybeSetup,{once:true});return;}
 if(document.querySelector('#modal:not(.hidden)'))return;
 setupShown=true;show();
}
function populate(force=false){
 const form=panel.querySelector('form');if(!form)return;
 if(!force&&panel.open&&guard()?.dirty(form))return;
 form.elements.phone.value=profile.phone||'';form.elements.office.value=profile.office||'';
 guard()?.clean(form);
}
async function sync(){
 if(!user)return;if(busy){again=true;return;}
 const uid=user.id;busy=true;
 try{
  const res=await fetch('/api/profile',{cache:'no-store'});if(!res.ok)throw Error('Profile cloud unavailable');
  const cloud=(await res.json()).profile;if(user?.id!==uid)return;
  cloudRead=true;const data=cached();pending=data.pending||null;revision=cloud.revision;
  if(!pending&&!revision&&(data.phone||data.office))pending={phone:data.phone||'',office:data.office||'',base:0};
  if(pending&&pending.base!==revision&&(pending.phone!==cloud.phone||pending.office!==cloud.office)){
   conflict=cloud;profile={phone:pending.phone,office:pending.office};brand();populate();showConflict();maybeSetup();return;
  }
  if(pending){
   const submitted={...pending};
   const response=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...submitted,revision})});
   if(!response.ok)throw Error('Profile save pending');
   const saved=(await response.json()).profile;if(user?.id!==uid)return;
   revision=saved.revision;const latest=cached().pending;
   if(latest&&(latest.phone!==submitted.phone||latest.office!==submitted.office)){
    pending={...latest,base:revision};nxAccount.write('reportIdentity',{...latest,revision,pending});again=true;return;
   }
   profile=saved;pending=null;
  }else profile=cloud;
  conflict=null;nxAccount.write('reportIdentity',{...profile,revision,pending:null});brand();populate();showConflict();maybeSetup();
 }catch(e){if(user?.id===uid){showConflict(e.message);brand();}}
 finally{busy=false;if(again){again=false;queueMicrotask(sync);}}
}
function showConflict(message=''){
 let box=document.getElementById('nx-profile-review');
 if(!box){box=document.createElement('details');box.id='nx-profile-review';document.getElementById('nx-sync-panel')?.append(box);}
 box.replaceChildren();box.hidden=!conflict&&!message&&!pending;if(box.hidden)return;
 const h=document.createElement('summary');h.textContent=conflict?'Review profile conflict':'Profile synchronization pending';box.append(h);
 const p=document.createElement('p');p.textContent=message||(conflict?'Device and cloud profile differ.':'Retry profile synchronization.');box.append(p);
 const add=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;box.append(b);};
 if(conflict){
  for(const k of ['phone','office']){const l=document.createElement('p');l.textContent=k+': Device '+(pending?.[k]||'—')+' | Cloud '+(conflict[k]||'—');box.append(l);}
  add('Keep Cloud',()=>resolve('cloud'));add('Keep Device',()=>resolve('device'));add('Merge Fields',()=>resolve('merge'));
 }else add('Retry',sync);
}
function resolve(choice){
 if(!conflict||!pending)return;const c=conflict;
 const next=choice==='cloud'?c:choice==='device'?pending:{phone:confirm('Keep device phone? Cancel keeps cloud phone.')?pending.phone:c.phone,office:confirm('Keep device office? Cancel keeps cloud office.')?pending.office:c.office};
 pending=choice==='cloud'?null:{phone:next.phone,office:next.office,base:c.revision};profile=next;conflict=null;nxAccount.write('reportIdentity',{...profile,revision:c.revision,pending});brand();populate();sync();
}
function setUser(value){
 if(user?.id===value.id){sync();maybeSetup();return;}
 user={id:value.id,name:value.name||value.email,email:value.email};setupShown=false;cloudRead=false;
 profile=cached();revision=Number(profile.revision)||0;brand();
 panel.replaceChildren();
 const heading=document.createElement('h2');heading.id='nx-profile-title';heading.textContent='Office profile';panel.append(heading);
 const info=document.createElement('p');info.className='muted';info.textContent='Your office name appears in the workspace and reports. You can change it any time from your account profile.';panel.append(info);
 const form=document.createElement('form');form.id='nx-office-profile-form';
 function field(label,name,value,type,readOnly=false){
  const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.name=name;input.type=type;input.value=value||'';input.readOnly=readOnly;input.maxLength=200;wrap.append(input);form.append(wrap);return input;
 }
 field('Google account','email',user.email,'email',true);field('Account name','name',user.name,'text',true);
 const office=field('Office name *','office',profile.office,'text');office.required=true;
 const phone=field('Phone / WhatsApp (optional)','phone',profile.phone,'tel');phone.maxLength=20;
 const actions=document.createElement('div');actions.className='row start';
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Save profile';actions.append(save);
 const close=document.createElement('button');close.type='button';close.className='secondary';close.textContent='Close';close.onclick=()=>collapse();actions.append(close);form.append(actions);
 if(value.role!=='viewer'){
  const link=document.createElement('button');link.type='button';link.className='secondary';link.textContent='My Public Feedback Link';const out=document.createElement('div');
  link.onclick=async()=>{link.disabled=true;try{const r=await fetch('/api/feedback-link',{method:'POST'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Link unavailable');const url=new URL(d.path,location.origin).href;out.replaceChildren();const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=url;out.append(a);const copy=document.createElement('button');copy.type='button';copy.textContent='Copy link';copy.onclick=async()=>{try{await navigator.clipboard.writeText(url);copy.textContent='Copied';}catch{copy.textContent='Select and copy the link above';}};out.append(copy);}catch(e){out.textContent=e.message;}finally{link.disabled=false;}};form.append(link,out);
 }
 const status=document.createElement('p');status.setAttribute('role','status');form.append(status);
 form.onsubmit=e=>{
  e.preventDefault();if(!user||document.body.classList.contains('nx-session-locked'))return;
  try{
   const next={phone:phone.value.trim().replace(/[\s()-]/g,''),office:office.value.trim()};
   if(!next.office){status.textContent='Enter your office name.';office.focus();return;}
   if(next.phone&&!/^\+[1-9]\d{6,14}$/.test(next.phone)){status.textContent='Enter international phone number.';phone.focus();return;}
   const change={...next,base:revision};nxAccount.write('reportIdentity',{...next,revision,pending:change});pending=change;profile=next;setupShown=true;brand();
   guard()?.clean(form);collapse(true);nxShowSuccess('Office profile saved on this device. Synchronizing…');sync();
  }catch{status.textContent='Could not save profile. Please retry.';}
 };
 panel.append(form);guard()?.track(form);sync();
}
button.addEventListener('click',()=>{if(panel.open)collapse();else show();});
panel.addEventListener('cancel',e=>{e.preventDefault();collapse();});
function clear(){user=null;profile={};pending=null;conflict=null;revision=0;setupShown=false;cloudRead=false;brand();document.getElementById('nx-profile-review')?.remove();collapse(true);panel.replaceChildren();}
panel.hidden=true;
function get(){return user?{name:user.name,phone:profile.phone||'',office:officeName()}:{name:'',phone:'',office:''};}
window.NexuraReportIdentity=Object.freeze({setUser,clear,get,collapse,sync,maybeSetup});
})();
