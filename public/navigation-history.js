(()=>{'use strict';
const modalEl=document.getElementById('modal');
const tag='nxNavigationV1';
let restoring=false;
const route=()=>({tile,tab,subtab,selectedStaff,selectedBook,selectedClientStaff});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const current=()=>history.state?.[tag];
const put=(kind,r,replace=false)=>history[replace?'replaceState':'pushState']({[tag]:{kind,route:r}},'');
const isOpen=()=>!modalEl.classList.contains('hidden');
const initial=route();
put('boundary',initial,true);put('page',initial);
let last=initial;
const previousRender=render;
render=function(){previousRender();const next=route();if(!restoring&&!equal(last,next)){put('page',next);last=next;}};
function restore(r){
 if(!r)return;
 if(r.tile===5&&!['admin','super_admin'].includes(document.body.dataset.nxRole))r={...initial,tile:6,tab:'Dashboard',subtab:''};
 restoring=true;try{({tile,tab,subtab,selectedStaff,selectedBook,selectedClientStaff}=r);window.NexuraClientProfile?.clearReturn();window.NexuraStaffProfile?.clearReturn();modalEl.classList.add('hidden');wasOpen=false;render();last=route();}finally{restoring=false;}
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
 if(isOpen()&&window.NexuraClientProfile?.hasReturn()&&equal(state.route,route())){window.NexuraClientProfile.returnToClient();put('modal',route());return;}
 if(isOpen()&&window.NexuraStaffProfile?.hasReturn()&&equal(state.route,route())){
  window.NexuraStaffProfile.returnToStaff();put('modal',route());return;
 }
 if(state.kind==='boundary'){restore({...initial,tile:6,tab:'Dashboard',subtab:''});put('page',route());return;}
 if(state.kind==='modal'){restore(state.route);put('page',route(),true);return;}
 restore(state.route);
});
})();