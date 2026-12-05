(()=>{'use strict';
const button=document.getElementById('nx-auth-email'),panel=document.getElementById('nx-account-profile');
let user=null,profile={};
function setUser(value){
 if(user?.id===value.id)return;
 user={id:value.id,name:value.name||value.email,email:value.email};
 profile=nxAccount.read('reportIdentity',{})||{};
 panel.replaceChildren();
 const form=document.createElement('form');
 function field(label,value,type,readOnly){const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type=type;input.value=value||'';input.readOnly=readOnly;input.maxLength=200;wrap.append(input);form.append(wrap);return input;}
 field('Email',user.email,'email',true);
 const phone=field('Phone number',profile.phone,'tel',false),office=field('Office name',profile.office,'text',false);
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Save profile';form.append(save);
 const status=document.createElement('p');status.setAttribute('role','status');form.append(status);
 form.onsubmit=e=>{e.preventDefault();if(!user||document.body.classList.contains('nx-session-locked'))return;try{const next={phone:phone.value.trim(),office:office.value.trim()};nxAccount.write('reportIdentity',next);profile=next;status.textContent='Saved on this device.';collapse();}catch{status.textContent='Could not save profile.';}};
 panel.append(form);
}
button.addEventListener('click',()=>{if(!user||document.body.classList.contains('nx-session-locked'))return;if(panel.hidden){panel.hidden=false;panel.style.removeProperty('display');button.setAttribute('aria-expanded','true');}else collapse();});
function collapse(){panel.hidden=true;panel.style.setProperty('display','none','important');button.setAttribute('aria-expanded','false');}
function clear(){user=null;profile={};collapse();panel.replaceChildren();}
for(const event of ['pointerdown','click'])document.addEventListener(event,e=>{if(!panel.hidden&&!panel.contains(e.target)&&!button.contains(e.target))collapse();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')collapse();});
collapse();
function get(){return user?{name:user.name,phone:profile.phone||'',office:profile.office||''}:{name:'',phone:'',office:''};}
window.NexuraReportIdentity=Object.freeze({setUser,clear,get,collapse});
})();