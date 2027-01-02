/* Shared overlay and visual-viewport behavior. Action controls retain their
   original DOM nodes/listeners; only their presentation moves into a dialog. */
(function(root){
'use strict';
function visibleDelta(rect,top,bottom,padding=16){
 const start=top+padding,end=bottom-padding;
 if(end<=start)return 0;
 if(rect.height>end-start)return rect.top-start;
 if(rect.bottom>end)return rect.bottom-end;
 if(rect.top<start)return rect.top-start;
 return 0;
}
function canScroll(position,client,extent,delta){
 return delta<0?position>1:delta>0?position+client<extent-1:false;
}
if(typeof module!=='undefined'&&module.exports){module.exports={visibleDelta,canScroll};return;}
const doc=root.document,style=doc.documentElement.style,viewport=root.visualViewport;
const modal=doc.getElementById('modal'),body=doc.getElementById('modalBody');
const menus='.nx-report-menu,.nx-module-actions';
let frame=0,reveal=false,settleTimer=0,activeScreen=null,previousFocus=null,touch=null;
let dialogs=[];
const editable='input:not([type=button]):not([type=submit]):not([type=reset]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select,[contenteditable="true"]';
const locked=()=>doc.body.classList.contains('nx-session-locked');
const mainOpen=()=>!locked()&&!modal.classList.contains('hidden');
function current(){
 dialogs=dialogs.filter(d=>d.isConnected&&d.open);
 const open=[...doc.querySelectorAll('dialog[open]')];
 for(const dialog of open)if(!dialogs.includes(dialog))dialogs.push(dialog);
 return dialogs.at(-1)||(mainOpen()?body:null);
}
function measure(){
 return {top:viewport?.offsetTop||0,left:viewport?.offsetLeft||0,width:viewport?.width||root.innerWidth,height:viewport?.height||root.innerHeight};
}
function cssValue(name,value){const px=Math.round(value*100)/100+'px';if(style.getPropertyValue(name)!==px)style.setProperty(name,px);}
function scrollFocused(){
 const field=doc.activeElement;
 if(!field?.matches?.(editable)||!field.isConnected||field.disabled||locked())return;
 const bounds=measure(),limitTop=bounds.top,limitBottom=bounds.top+bounds.height;
 const panel=field.closest('dialog[open],#modalBody');
 if(panel){
  if(current()!==panel)return;
  // Move only ancestors in the active screen, never an underlying screen.
  for(let node=field.parentElement;node;node=node.parentElement){
   if(node.scrollHeight>node.clientHeight+1&&/auto|scroll|overlay/.test(root.getComputedStyle(node).overflowY)){
    const box=node.getBoundingClientRect();
    const sticky=node.querySelector(':scope > .nx-dialog-heading,:scope > .nx-profile-add-heading');
    const delta=visibleDelta(field.getBoundingClientRect(),Math.max(box.top,limitTop,sticky?.getBoundingClientRect().bottom||0),Math.min(box.bottom,limitBottom));
    if(delta)node.scrollTop+=delta;
   }
   if(node===panel)break;
  }
 }else if(!current()){
  const delta=visibleDelta(field.getBoundingClientRect(),limitTop,limitBottom);
  if(delta)root.scrollBy({top:delta,behavior:'auto'});
 }
}
function schedule(focus=false){
 reveal||=focus;
 if(frame)return;
 frame=root.requestAnimationFrame(()=>{
  frame=0;const size=measure();
  cssValue('--nx-visible-top',size.top);cssValue('--nx-visible-left',size.left);
  cssValue('--nx-visible-width',size.width);cssValue('--nx-visible-height',size.height);
  if(reveal){reveal=false;root.requestAnimationFrame(scrollFocused);}
 });
}
function afterFocus(event){
 if(!event.target.matches?.(editable))return;
 schedule(true);clearTimeout(settleTimer);
 settleTimer=root.setTimeout(()=>schedule(true),260);
}
// Give every record screen a stable title/close bar and accessible modal role.
// Only move the existing heading/close nodes; never reconstruct a form.
function prepareScreen(){
 const close=body.querySelector('#closeModal'),title=body.querySelector('h2');
 if(!close||!title)return;
 if(activeScreen===close)return;
 activeScreen=close;
 let head;
 if(title.parentElement===close.parentElement&&title.parentElement!==body){
  head=title.parentElement;
 }else if(title.parentElement===body&&close.parentElement===body){
  head=doc.createElement('div');
  body.insertBefore(head,body.firstChild);head.append(title,close);
 }
 if(head)head.classList.add('nx-dialog-heading');
 if(!title.id)title.id='nx-active-screen-title';
 body.setAttribute('aria-labelledby',title.id);
 body.scrollTop=0;body.scrollLeft=0;
 if(!doc.activeElement?.closest?.('dialog[open]')&&!body.contains(doc.activeElement))close.focus({preventScroll:true});
}
body.setAttribute('role','dialog');body.setAttribute('aria-modal','true');
let mainWasOpen=false;
function sync(){
 if(locked()){
  for(const d of doc.querySelectorAll('dialog.nx-action-dialog[open]')){d.close();d.parentElement.open=false;}
 }
 const open=mainOpen();
 if(open&&!mainWasOpen){
  previousFocus=doc.activeElement;mainWasOpen=true;
  // Make the page inaccessible to Tab, keyboard activation and assistive
  // technology while the legacy record dialog is displayed.
  doc.querySelector('body > header').inert=true;
  doc.querySelector('.layout').inert=true;
 }else if(!open&&mainWasOpen){
  mainWasOpen=false;
  doc.querySelector('body > header').inert=false;
  doc.querySelector('.layout').inert=false;
  const old=previousFocus;previousFocus=null;activeScreen=null;
  if(!locked()&&old?.isConnected&&old.getClientRects().length)old.focus({preventScroll:true});
 }
 if(open)prepareScreen();
 doc.documentElement.classList.toggle('nx-overlay-open',Boolean(current()));
}
// Stop wheel/touch scrolling at the boundary of the active overlay, including
// when the pointer is on a backdrop or the top dialog has no scrollable area.
// Preserve native scrolling (including horizontal tables) inside the overlay.
function mayScroll(target,panel,dx,dy){
 if(!panel||!panel.contains(target))return false;
 const vertical=Math.abs(dy)>=Math.abs(dx),delta=vertical?dy:dx;
 for(let node=target.nodeType===1?target:target.parentElement;node;node=node.parentElement){
  const css=root.getComputedStyle(node);
  if(vertical?/auto|scroll|overlay/.test(css.overflowY)&&canScroll(node.scrollTop,node.clientHeight,node.scrollHeight,delta):
    /auto|scroll|overlay/.test(css.overflowX)&&node.scrollWidth>node.clientWidth+1){
   // Browsers use negative scrollLeft in RTL; horizontal overscroll is contained by CSS.
   return true;
  }
  if(node===panel)break;
 }
 return false;
}
doc.addEventListener('wheel',e=>{
 if(!mainOpen()&&!doc.documentElement.classList.contains('nx-overlay-open'))return;
 const panel=current();
 if(panel&&!e.ctrlKey&&!mayScroll(e.target,panel,e.deltaX,e.deltaY)&&e.cancelable)e.preventDefault();
},{capture:true,passive:false});
doc.addEventListener('touchstart',e=>{
 touch=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,target:e.target}:null;
},{capture:true,passive:true});
doc.addEventListener('touchmove',e=>{
 if(!touch||e.touches.length!==1)return;
 const next=e.touches[0],dx=touch.x-next.clientX,dy=touch.y-next.clientY;
 touch.x=next.clientX;touch.y=next.clientY;
 const panel=current();
 if(panel&&!mayScroll(touch.target,panel,dx,dy)&&e.cancelable)e.preventDefault();
},{capture:true,passive:false});
for(const event of ['touchend','touchcancel'])doc.addEventListener(event,()=>{touch=null;},{capture:true,passive:true});
// A genuine top-layer action dialog is used for report actions and module
// record actions. Keeping it under its original trigger preserves IDs,
// event delegation, filters, report state and all authorization checks.
function actionDialog(menu){
 if(menu.dataset.nxOverlayMenu)return menu.querySelector(':scope > dialog');
 const summary=menu.querySelector(':scope > summary'),content=menu.querySelector(':scope > .nx-report-actions,:scope > .nx-module-action-list');
 if(!summary||!content)return null;
 const dialog=doc.createElement('dialog');dialog.className='nx-action-dialog';
 const heading=doc.createElement('div');heading.className='nx-dialog-heading';
 const title=doc.createElement('h2');title.textContent=summary.textContent.trim();
 const close=doc.createElement('button');close.type='button';close.className='secondary nx-overlay-close';close.setAttribute('aria-label','Close '+title.textContent);close.textContent='×';
 dialog.setAttribute('aria-label',title.textContent);heading.append(title,close);
 dialog.append(heading,content);menu.append(dialog);menu.dataset.nxOverlayMenu='true';
 summary.setAttribute('aria-haspopup','dialog');summary.setAttribute('aria-expanded','false');
 const finish=()=>{
  if(dialog.open)dialog.close();
  menu.open=false;summary.setAttribute('aria-expanded','false');
  if(!locked()&&summary.isConnected&&summary.getClientRects().length)summary.focus({preventScroll:true});
 };
 close.onclick=finish;
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
 dialog.addEventListener('close',()=>{if(!dialog.open){menu.open=false;summary.setAttribute('aria-expanded','false');}});
 // Related-record links open another screen, not another accordion beneath
 // the current screen. Close the action panel BEFORE its normal handler runs.
 if(menu.matches('.nx-module-actions'))content.addEventListener('click',e=>{if(e.target.closest('button,a,[role=button]'))finish();},true);
 return dialog;
}
function openMenu(menu){
 if(locked())return;
 const dialog=actionDialog(menu);if(!dialog||dialog.open)return;
 menu.open=true;dialog.showModal();menu.querySelector(':scope > summary').setAttribute('aria-expanded','true');
 dialog.scrollTop=0;dialog.querySelector('.nx-overlay-close').focus({preventScroll:true});
 sync();
}
doc.addEventListener('click',e=>{
 const summary=e.target.closest?.('.nx-report-menu > summary,.nx-module-actions > summary');
 if(!summary)return;
 e.preventDefault();openMenu(summary.parentElement);
});
doc.addEventListener('toggle',e=>{
 if(!e.target.matches?.(menus))return;
 const menu=e.target,dialog=menu.querySelector(':scope > dialog');
 if(!menu.open&&dialog?.open)dialog.close();
 else if(menu.open&&!dialog?.open&&!locked())openMenu(menu);
},true);
new MutationObserver(changes=>{
 let needsSync=false;
 for(const change of changes){
  if(change.type==='attributes'){
   if(change.target.matches('dialog')){
    dialogs=dialogs.filter(d=>d!==change.target);
    if(change.target.open)dialogs.push(change.target);
    needsSync=true;
   }
  }else if(change.target===body||change.target.closest?.('dialog')||[...change.removedNodes,...change.addedNodes].some(n=>n.nodeType===1&&(n.matches('dialog')||n.querySelector('dialog'))))needsSync=true;
 }
 if(needsSync)sync();
}).observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
const stateObserver=new MutationObserver(sync);
stateObserver.observe(modal,{attributes:true,attributeFilter:['class']});
stateObserver.observe(doc.body,{attributes:true,attributeFilter:['class']});
doc.addEventListener('focusin',afterFocus);
viewport?.addEventListener('resize',()=>schedule(true),{passive:true});
viewport?.addEventListener('scroll',()=>schedule(false),{passive:true});
root.addEventListener('resize',()=>schedule(true),{passive:true});
sync();schedule();
})(typeof window!=='undefined'?window:globalThis);
