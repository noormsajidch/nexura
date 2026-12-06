(()=>{'use strict';
const button=document.getElementById('nx-auth-email'),panel=document.getElementById('nx-account-profile');
let user=null,profile={},revision=0,pending=null,conflict=null,busy=false;
async function sync(){if(!user||busy)return;const uid=user.id;busy=true;try{const res=await fetch('/api/account/profile',{cache:'no-store'});if(!res.ok)throw Error('Profile cloud unavailable');const cloud=(await res.json()).profile;if(user?.id!==uid)return;const cached=nxAccount.read('reportIdentity',{})||{};pending=cached.pending||null;revision=cloud.revision;if(!pending&&!revision&&(cached.phone||cached.office))pending={phone:cached.phone||'',office:cached.office||'',base:0};if(pending&&pending.base!==revision&&(pending.phone!==cloud.phone||pending.office!==cloud.office)){conflict=cloud;profile={phone:pending.phone,office:pending.office};showConflict();return;}if(pending){const res=await fetch('/api/account/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...pending,revision})});if(!res.ok)throw Error('Profile save pending');const saved=(await res.json()).profile;if(user?.id!==uid)return;revision=saved.revision;profile=saved;pending=null;}else profile=cloud;conflict=null;nxAccount.write('reportIdentity',{...profile,revision,pending:null});showConflict();if(panel.hidden){panel.querySelector('[type=tel]').value=profile.phone||'';panel.querySelector('[type=text]').value=profile.office||'';}}catch(e){if(user?.id===uid)showConflict(e.message);}finally{busy=false;}}
function showConflict(message=''){let box=document.getElementById('nx-profile-review');if(!box){box=document.createElement('details');box.id='nx-profile-review';document.getElementById('nx-sync-panel')?.append(box);}box.replaceChildren();box.hidden=!conflict&&!message&&!pending;if(box.hidden)return;const h=document.createElement('summary');h.textContent=conflict?'Review profile conflict':'Profile synchronization pending';box.append(h);const p=document.createElement('p');p.textContent=message|| (conflict?'Device and cloud profile differ.':'Retry profile synchronization.');box.append(p);const add=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;box.append(b);};if(conflict){for(const k of ['phone','office']){const l=document.createElement('p');l.textContent=k+': Device '+(pending?.[k]||'—')+' | Cloud '+(conflict[k]||'—');box.append(l);}add('Keep Cloud',()=>resolve('cloud'));add('Keep Device',()=>resolve('device'));add('Merge Fields',()=>resolve('merge'));}else add('Retry',sync);}
function resolve(choice){if(!conflict||!pending)return;const c=conflict;const next=choice==='cloud'?c:choice==='device'?pending:{phone:confirm('Keep device phone? Cancel keeps cloud phone.')?pending.phone:c.phone,office:confirm('Keep device office? Cancel keeps cloud office.')?pending.office:c.office};pending=choice==='cloud'?null:{phone:next.phone,office:next.office,base:c.revision};profile=next;conflict=null;nxAccount.write('reportIdentity',{...profile,revision:c.revision,pending});sync();}
function setUser(value){
 if(user?.id===value.id){sync();return;}
 user={id:value.id,name:value.name||value.email,email:value.email};
 profile=nxAccount.read('reportIdentity',{})||{};
 panel.replaceChildren();
 const form=document.createElement('form');
 function field(label,value,type,readOnly){const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type=type;input.value=value||'';input.readOnly=readOnly;input.maxLength=200;wrap.append(input);form.append(wrap);return input;}
 field('Email',user.email,'email',true);
 const phone=field('Phone number',profile.phone,'tel',false),office=field('Office name',profile.office,'text',false);
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Save profile';form.append(save);
 const status=document.createElement('p');status.setAttribute('role','status');form.append(status);
 form.onsubmit=e=>{e.preventDefault();if(!user||document.body.classList.contains('nx-session-locked'))return;try{const next={phone:phone.value.trim(),office:office.value.trim()};pending={...next,base:revision};nxAccount.write('reportIdentity',{...next,revision,pending});profile=next;status.textContent='Saved locally; synchronizing.';collapse();sync();}catch{status.textContent='Could not save profile.';}};
 panel.append(form);sync();
}
button.addEventListener('click',()=>{if(!user||document.body.classList.contains('nx-session-locked'))return;if(panel.hidden){panel.hidden=false;panel.style.removeProperty('display');button.setAttribute('aria-expanded','true');}else collapse();});
function collapse(){panel.hidden=true;panel.style.setProperty('display','none','important');button.setAttribute('aria-expanded','false');}
function clear(){user=null;profile={};pending=null;conflict=null;revision=0;document.getElementById('nx-profile-review')?.remove();collapse();panel.replaceChildren();}
for(const event of ['pointerdown','click'])document.addEventListener(event,e=>{if(!panel.hidden&&!panel.contains(e.target)&&!button.contains(e.target))collapse();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')collapse();});
collapse();
function get(){return user?{name:user.name,phone:profile.phone||'',office:profile.office||''}:{name:'',phone:'',office:''};}
window.NexuraReportIdentity=Object.freeze({setUser,clear,get,collapse,sync});
})();