(()=>{'use strict';
const button=document.getElementById('nx-auth-email'),panel=document.getElementById('nx-account-profile');
let user=null,profile={},revision=0,ready=false,epoch=0; async function api(method='GET',body){const r=await fetch('/api/profile',{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!r.ok)throw Object.assign(Error('Profile request failed'),{status:r.status});return (await r.json()).profile;}
function setUser(value){
 if(user?.id===value.id)return;
 const ticket=++epoch;ready=false;revision=0;user={id:value.id,name:value.name||value.email,email:value.email};
 profile=nxAccount.read('reportIdentity',{})||{};
 panel.replaceChildren();
 const form=document.createElement('form');
 function field(label,value,type,readOnly){const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type=type;input.value=value||'';input.readOnly=readOnly;input.maxLength=200;wrap.append(input);form.append(wrap);return input;}
 field('Email',user.email,'email',true);
 const phone=field('Phone number',profile.phone,'tel',false),office=field('Office name',profile.office,'text',false);
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Save profile';form.append(save);
 const status=document.createElement('p');status.setAttribute('role','status');form.append(status);
 form.onsubmit=async e=>{e.preventDefault();if(!user||document.body.classList.contains('nx-session-locked'))return;const next={phone:phone.value.trim().replace(/[\s()-]/g,''),office:office.value.trim()};if(next.phone&&!/^\+[1-9]\d{6,14}$/.test(next.phone)){status.textContent='Enter international phone number.';return;}if(!ready){status.textContent='Cloud profile not loaded; retry connection.';return;}save.disabled=true;try{const p=await api('POST',{...next,revision});if(ticket!==epoch)return;profile=p;revision=p.revision;nxAccount.write('reportIdentity',p);status.textContent='Saved to cloud.';collapse();}catch(err){if(ticket!==epoch)return;status.textContent='Save failed; your entries are retained.';if(err.status===409){try{const cloud=await api();if(ticket!==epoch)return;status.textContent='Conflict: cloud phone '+cloud.phone+'; office '+cloud.office;const keep=document.createElement('button');keep.type='button';keep.textContent='Keep Cloud Version';keep.onclick=()=>{profile=cloud;revision=cloud.revision;phone.value=cloud.phone;office.value=cloud.office;nxAccount.write('reportIdentity',cloud);keep.remove();status.textContent='Cloud version loaded.';};const local=document.createElement('button');local.type='button';local.textContent='Review / Save Device Version';local.onclick=()=>{revision=cloud.revision;local.remove();status.textContent='Review fields and press Save to confirm.';};status.append(keep,local);}catch{}}}finally{save.disabled=false;}};
 panel.append(form);save.disabled=true;api().then(p=>{if(ticket!==epoch)return;revision=p.revision;ready=true;if(p.revision){profile=p;phone.value=p.phone;office.value=p.office;nxAccount.write('reportIdentity',p);}else if(profile.phone||profile.office){status.textContent='Local profile found. Save to migrate to cloud.';}save.disabled=false;}).catch(()=>{if(ticket===epoch)status.textContent='Cloud profile unavailable; reopen after reconnecting.';});
}
button.addEventListener('click',()=>{if(!user||document.body.classList.contains('nx-session-locked'))return;if(panel.hidden){panel.hidden=false;panel.style.removeProperty('display');button.setAttribute('aria-expanded','true');}else collapse();});
function collapse(){panel.hidden=true;panel.style.setProperty('display','none','important');button.setAttribute('aria-expanded','false');}
function clear(){epoch++;ready=false;user=null;profile={};collapse();panel.replaceChildren();}
for(const event of ['pointerdown','click'])document.addEventListener(event,e=>{if(!panel.hidden&&!panel.contains(e.target)&&!button.contains(e.target))collapse();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')collapse();});
collapse();
function get(){return user?{name:user.name,phone:profile.phone||'',office:profile.office||''}:{name:'',phone:'',office:''};}
window.NexuraReportIdentity=Object.freeze({setUser,clear,get,collapse});
})();