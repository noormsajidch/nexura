(()=>{'use strict';
const modalEl=document.getElementById('modal');
const tag='nxNavigationV1';
let restoring=false;
const route=()=>({tile,tab,subtab,selectedStaff,selectedBook,selectedClientStaff,
 office:tile===4?window.NexuraOfficeTools?.route():undefined});
const filters='input[type=search],#fileStatus,#submissionStatus,#customerRep,#clientFrom,#clientTo';
function capture(){
 const state=current();
 if(restoring||state?.kind!=='page')return;
 const inputs=Object.fromEntries([...document.querySelectorAll('#app :is('+filters+')')].filter(el=>el.id).map(el=>[el.id,el.value]));
 if(JSON.stringify(state.inputs||{})===JSON.stringify(inputs)&&state.scrollY===window.scrollY)return;
 history.replaceState({[tag]:{...state,inputs,scrollY:window.scrollY}},'');
}
const delayedCapture=window.NexuraWorkPerf.debounce(capture,250);
const captureClick=e=>{if(e.target.closest('button,summary,a,[role=button]')){delayedCapture.cancel();capture();}};
document.getElementById('app').addEventListener('click',captureClick,true);
document.getElementById('nav').addEventListener('click',captureClick,true);
document.getElementById('app').addEventListener('input',e=>{if(e.target.matches(filters))delayedCapture(e);});
document.getElementById('app').addEventListener('change',e=>{if(e.target.matches(filters))delayedCapture(e);});
window.addEventListener('scroll',delayedCapture,{passive:true});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const current=()=>history.state?.[tag];
const put=(kind,r,replace=false)=>history[replace?'replaceState':'pushState']({[tag]:{kind,route:r}},'');
const isOpen=()=>!modalEl.classList.contains('hidden');
const initial=route();
put('boundary',initial,true);put('page',initial);
let last=initial;

const previousRender=render;
function checkpoint(){
 const next=route();
 if(!restoring&&!equal(last,next)){
  delayedCapture.cancel();
  history.pushState({[tag]:{kind:'page',route:next,previous:last}},'');
  last=next;
 }
}
window.NexuraNavigation=Object.freeze({checkpoint,backToLists(){
 const previous=current()?.previous;
 if(previous?.tile!==4||previous.tab!=='Custom Lists'||previous.office?.selected)return false;
 history.back();
 return true;
}});
render=function(){previousRender();checkpoint();};
function restore(r,state){
 if(!r)return;
 if(r.tile===5&&!['admin','super_admin'].includes(document.body.dataset.nxRole))r={...initial,tile:6,tab:'Dashboard',subtab:''};
 restoring=true;try{({tile,tab,subtab,selectedStaff,selectedBook,selectedClientStaff}=r);window.NexuraClientProfile?.clearReturn();window.NexuraStaffProfile?.clearReturn();modalEl.classList.add('hidden');wasOpen=false;window.NexuraOfficeTools?.restoreRoute(r.office);render();last=route();
 for(const [key,value] of Object.entries(state?.inputs||{})){
  const input=document.getElementById(key);
  if(input&&input.matches(filters)&&input.value!==value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
 }
 if(state?.scrollY)requestAnimationFrame(()=>window.scrollTo(0,state.scrollY));}finally{restoring=false;}
}
let wasOpen=isOpen();
new MutationObserver(()=>{
 const open=isOpen();if(open===wasOpen)return;wasOpen=open;
 if(restoring)return;
 if(open){if(current()?.kind!=='modal')put('modal',route());}
 else if(current()?.kind==='modal'){history.back();}
}).observe(modalEl,{attributes:true,attributeFilter:['class']});
window.addEventListener('popstate',()=>{
 const state=current();
 if(!state)return;
 if(document.body.classList.contains('nx-session-locked')){window.NexuraClientProfile?.clearReturn();window.NexuraStaffProfile?.clearReturn();modalEl.classList.add('hidden');return;}
 const guard=window.NexuraWorkspaceGuard,form=guard?.modalForm();
 if(isOpen()&&(guard?.dirty(form)||guard?.busy(form))){
  // Browser Back arrived before the form was dismissed. Restore its history entry and ask.
  put('modal',route());
  guard.request(form,()=>guard.closeModal(),guard.saveForm(form));
  return;
 }
 if(isOpen()&&window.NexuraClientProfile?.hasReturn()&&equal(state.route,route())){window.NexuraClientProfile.returnToClient();put('modal',route());return;}
 if(isOpen()&&window.NexuraStaffProfile?.hasReturn()&&equal(state.route,route())){
  window.NexuraStaffProfile.returnToStaff();put('modal',route());return;
 }
 if(state.kind==='boundary'){restore({...initial,tile:6,tab:'Dashboard',subtab:''});put('page',route());return;}
 if(state.kind==='modal'){restore(state.route,state);put('page',route(),true);return;}
 restore(state.route,state);
});
})();