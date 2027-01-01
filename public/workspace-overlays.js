/* Fit record screens and native dialogs to the unobscured visual viewport.
   Focus correction only runs after focus/resize, not ordinary user scrolling. */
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
if(typeof module!=='undefined'&&module.exports){module.exports={visibleDelta};return;}
const doc=root.document,style=doc.documentElement.style,viewport=root.visualViewport;
let frame=0,reveal=false,settleTimer=0;
const editable='input:not([type=button]):not([type=submit]):not([type=reset]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select,[contenteditable="true"]';
function measure(){
 return {top:viewport?.offsetTop||0,left:viewport?.offsetLeft||0,width:viewport?.width||root.innerWidth,height:viewport?.height||root.innerHeight};
}
function cssValue(name,value){const px=Math.round(value*100)/100+'px';if(style.getPropertyValue(name)!==px)style.setProperty(name,px);}
function scrollFocused(){
 const field=doc.activeElement;
 if(!field?.matches?.(editable)||!field.isConnected||field.disabled||doc.body.classList.contains('nx-session-locked'))return;
 const bounds=measure(),limitTop=bounds.top,limitBottom=bounds.top+bounds.height;
 const panel=field.closest('dialog[open],#modalBody');
 if(panel){
  // Move the deepest scrollable ancestor first; then its containing screen.
  // Never scroll the background document for a field in an overlay.
  for(let node=field.parentElement;node;node=node.parentElement){
   if(node.scrollHeight>node.clientHeight+1&&/auto|scroll|overlay/.test(root.getComputedStyle(node).overflowY)){
    const box=node.getBoundingClientRect();
    const delta=visibleDelta(field.getBoundingClientRect(),Math.max(box.top,limitTop),Math.min(box.bottom,limitBottom));
    if(delta)node.scrollTop+=delta;
   }
   if(node===panel)break;
  }
 }else{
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
 // Keyboard animations, including dispatch textareas, can settle after focus.
 settleTimer=root.setTimeout(()=>schedule(true),260);
}
doc.addEventListener('focusin',afterFocus);
viewport?.addEventListener('resize',()=>schedule(true),{passive:true});
viewport?.addEventListener('scroll',()=>schedule(false),{passive:true});
root.addEventListener('resize',()=>schedule(true),{passive:true});
schedule();
})(typeof window!=='undefined'?window:globalThis);
