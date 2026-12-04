"use strict";
(function(){
 const body=document.body,layout=document.querySelector('.layout'),nav=document.getElementById('nav'),app=document.getElementById('app'),toggle=document.getElementById('nx-menu-toggle');
 const mobile=matchMedia('(max-width: 800px)');
 let entered=false,open=false;
 function ensureClose(){
  if(nav.querySelector('.nx-sidebar-heading'))return;
  const close=document.createElement('button');close.type='button';close.className='nx-sidebar-close';close.textContent='×';close.setAttribute('aria-label','Close navigation');close.title='Close navigation';close.addEventListener('click',()=>{setOpen(false);toggle.focus();});const heading=document.createElement('div');heading.className='nx-sidebar-heading';const title=document.createElement('strong');title.textContent='Workspace';heading.append(title,close);nav.prepend(heading);
 }
 function setOpen(value){
  open=!!value;body.classList.toggle('nx-sidebar-open',open);
  ensureClose();
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation');
 }
 function enter(){
  if(!entered){entered=true;body.classList.add('nx-workspace-mode');toggle.hidden=false;setOpen(!mobile.matches);}
  else if(mobile.matches)setOpen(false);
 }
 toggle.addEventListener('click',()=>setOpen(!open));
 const shade=document.createElement('button');shade.type='button';shade.className='nx-sidebar-shade';shade.setAttribute('aria-label','Close navigation');shade.addEventListener('click',()=>setOpen(false));layout.append(shade);
 mobile.addEventListener('change',()=>{if(entered)setOpen(!mobile.matches);});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&open&&mobile.matches){setOpen(false);toggle.focus();}});
 nav.addEventListener('click',e=>{if(e.target.closest('[data-tile]'))enter();});
 document.getElementById('nx-admin').addEventListener('click',()=>{if(!document.getElementById('nx-admin').hidden)enter();});
 function normalize(root){
  for(const input of root.querySelectorAll('input[type="search"]')){
   if(input.placeholder!=='Live Search')input.placeholder='Live Search';
   input.setAttribute('aria-label','Live Search');
   if(!input.id)continue;
   if(input.closest('label')||root.querySelector('label[for="'+CSS.escape(input.id)+'"]'))continue;
   const label=document.createElement('label');label.htmlFor=input.id;label.textContent='Live Search';
   const wrapper=document.createElement('div');wrapper.className='nx-search-field';
   input.before(wrapper);wrapper.append(label,input);
  }
 }
 function panels(){
  for(const [id,name] of [['nx-review','Promotion Review'],['nx-verification','Criteria Verification + Diary']]){
   const panel=document.getElementById(id);if(!panel)continue;
   if(panel.parentNode===layout && !panel.dataset.nxUiPlaced){panel.dataset.nxUiPlaced='true';app.after(panel);}
   if((tile!==5||tab!==name)&&!panel.hidden)panel.hidden=true;
  }
 }
 let lastTile=tile,lastTab=tab;
 const previousRender=render;
 render=function(){
  previousRender();
  if(entered)ensureClose();
  normalize(app);panels();
  if(tile!==lastTile||tab!==lastTab){lastTile=tile;lastTab=tab;window.scrollTo({top:0,behavior:'instant'});}
 };
 app.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-nx-tool]');if(!trigger)return;
  if(tile!==5||document.getElementById('nx-admin').hidden)return;
  if(trigger.dataset.nxTool==='review')window.NexuraOpenPromotionReview?.();
  else if(trigger.dataset.nxTool==='verification')window.NexuraOpenVerification?.();
 });
 let queued=false;
 const observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;normalize(app);panels();});});
 observer.observe(layout,{childList:true,subtree:true});
 normalize(app);
})();
