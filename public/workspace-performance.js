/* Coalesced UI work: keep interactive controls stable while cloud data arrives. */
(function(root){
'use strict';
function debounce(fn,wait=120){
 let timer=null;
 const cancel=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
 const run=function(...args){cancel();const self=this,event=args[0],target=event?.currentTarget||event?.target;
  timer=setTimeout(()=>{timer=null;if(target?.isConnected===false)return;fn.apply(self,args);},wait);};
 run.cancel=cancel;
 return run;
}
// Process only new DOM subtrees; avoid revisiting descendants separately.
function minimalRoots(nodes){
 const list=[...new Set(nodes)].filter(n=>n?.nodeType===1&&n.isConnected!==false);
 const set=new Set(list);
 return list.filter(n=>{for(let p=n.parentElement;p;p=p.parentElement)if(set.has(p))return false;return true;});
}
function matchesWithin(node,selector,fn){
 if(node.matches(selector))fn(node);
 node.querySelectorAll(selector).forEach(fn);
}
function observeAdded(target,visit){
 const observer=new MutationObserver(changes=>{
  const added=changes.flatMap(change=>[...change.addedNodes]);
  for(const node of minimalRoots(added))visit(node);
 });
 observer.observe(target,{childList:true,subtree:true});
 return observer;
}
function createRefreshScheduler({now=Date.now,delay=setTimeout,cancel=clearTimeout,isBlocked,refresh,idleMs=1100}){
 let pending=false,timer=null,last=-Infinity;
 function schedule(ms){if(timer!==null)cancel(timer);timer=delay(run,ms);}
 function run(){timer=null;if(!pending)return;
  const wait=idleMs-(now()-last);
  if(wait>0||isBlocked()){schedule(Math.max(250,wait));return;}
  pending=false;refresh();
 }
 return {
  request(){pending=true;if(timer===null)schedule(idleMs);},
  activity(){last=now();if(pending)schedule(idleMs);},
  consumed(){pending=false;if(timer!==null)cancel(timer);timer=null;},
  pending:()=>pending
 };
}
if(typeof module!=='undefined'&&module.exports){module.exports={debounce,minimalRoots,createRefreshScheduler};return;}
const doc=root.document;
let fullRefresh=false;const views=new Set();
const scheduler=createRefreshScheduler({
 isBlocked:()=>doc.hidden||doc.body.classList.contains('nx-session-locked')||
  !!doc.querySelector('dialog[open],#modal:not(.hidden)')||
  !!doc.activeElement?.matches('input,textarea,select,[contenteditable]')||
  !!(root.matchMedia('(max-width:800px)').matches&&doc.body.classList.contains('nx-sidebar-open'))||
  !!root.NexuraWorkspaceGuard?.dirty(doc.querySelector('[data-nx-guard]')),
 refresh:()=>{const full=fullRefresh,callbacks=[...views];fullRefresh=false;views.clear();if(full){if(typeof render==='function')render();}else for(const draw of callbacks)draw();}
});
for(const event of ['pointerdown','pointerup','keydown','input','change','focusin'])doc.addEventListener(event,()=>scheduler.activity(),{capture:true,passive:true});
root.NexuraWorkPerf=Object.freeze({debounce,minimalRoots,matchesWithin,observeAdded,requestRefresh(draw){if(typeof draw==='function')views.add(draw);else fullRefresh=true;scheduler.request();},consumed(){fullRefresh=false;views.clear();scheduler.consumed();},yieldUI:()=>new Promise(resolve=>setTimeout(resolve,0))});
})(typeof window!=='undefined'?window:globalThis);
