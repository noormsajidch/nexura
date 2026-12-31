"use strict";
(function(){
 const body=document.body,layout=document.querySelector('.layout'),nav=document.getElementById('nav'),app=document.getElementById('app'),toggle=document.getElementById('nx-menu-toggle');
 const mobile=matchMedia('(max-width: 800px)');
 let entered=false,open=false;
 function ensureClose(){
  nav.querySelector('.nx-sidebar-heading')?.remove();
  if(toggle.parentNode===nav)return;
  if(open)nav.prepend(toggle);
 }
 function setOpen(value){
  open=!!value;body.classList.toggle('nx-sidebar-open',open);
  if(!open&&toggle.parentNode===nav)document.querySelector('.nx-brand').prepend(toggle);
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
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog[open],#modal:not(.hidden)')&&open&&mobile.matches){setOpen(false);toggle.focus();}});
 nav.addEventListener('click',e=>{if(e.target.closest('[data-tile]'))enter();});
 document.getElementById('nx-admin').addEventListener('click',()=>{if(!document.getElementById('nx-admin').hidden)enter();});
 function normalize(root){
  const inputs=root.matches('input[type="search"]')?[root]:root.querySelectorAll('input[type="search"]');
  for(const input of inputs){
   if(input.placeholder!=='Live Search')input.placeholder='Live Search';
   input.setAttribute('aria-label','Live Search');
   if(!input.id)continue;
   if(input.closest('label')||app.querySelector('label[for="'+CSS.escape(input.id)+'"]'))continue;
   const label=document.createElement('label');label.htmlFor=input.id;label.textContent='Live Search';
   const wrapper=document.createElement('div');wrapper.className='nx-search-field';
   input.before(wrapper);wrapper.append(label,input);
  }
 }
 function panels(){
  for(const [id,name] of [['nx-review','Promotion Review'],['nx-team-review','Promotion Review'],['nx-verification','Criteria Verification + Diary']]){
   const panel=document.getElementById(id);if(!panel)continue;
   if(panel.parentNode===layout && !panel.dataset.nxUiPlaced){panel.dataset.nxUiPlaced='true';app.after(panel);}
   if((tile!==5||tab!==name||!['admin','super_admin'].includes(body.dataset.nxRole))&&!panel.hidden)panel.hidden=true;
  }
 }
 let lastTile=tile,lastTab=tab,lastSubtab=subtab;
 const previousRender=render;
 render=function(){
  if(toggle.parentNode===nav)document.querySelector('.nx-brand').prepend(toggle);
  previousRender();
  if(entered)ensureClose();
  normalize(app);panels();
  // Refresh visible read-only reviews on every completed render, including cloud updates.
  if(tile===5&&['admin','super_admin'].includes(body.dataset.nxRole)){window.NexuraRefreshPromotionReview?.();window.NexuraRefreshTeamReview?.();window.NexuraRefreshVerification?.();}
  if(tile===5&&(tile!==lastTile||tab!==lastTab)&&['admin','super_admin'].includes(body.dataset.nxRole)){if(tab==='Promotion Review'&&document.getElementById('nx-review')?.hidden)window.NexuraOpenPromotionReview?.();else if(tab==='Criteria Verification + Diary'&&document.getElementById('nx-verification')?.hidden)window.NexuraOpenVerification?.();}
  if(tile!==lastTile||tab!==lastTab||subtab!==lastSubtab){window.NexuraReportIdentity?.collapse();lastTile=tile;lastTab=tab;lastSubtab=subtab;window.scrollTo({top:0,behavior:'instant'});}
 };
 app.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-nx-tool]');if(!trigger)return;
  if(tile!==5||body.classList.contains('nx-session-locked')||!['admin','super_admin'].includes(body.dataset.nxRole))return;
  if(trigger.dataset.nxTool==='review'){document.getElementById('nx-team-review').hidden=true;if(document.getElementById('nx-review').hidden)window.NexuraOpenPromotionReview?.();}
  else if(trigger.dataset.nxTool==='team-review'){document.getElementById('nx-review').hidden=true;if(document.getElementById('nx-team-review').hidden)window.NexuraOpenTeamReview?.();}
  else if(trigger.dataset.nxTool==='verification')window.NexuraOpenVerification?.();
 });
 window.NexuraWorkPerf.observeAdded(app,normalize);
 new MutationObserver(panels).observe(layout,{childList:true});
 normalize(app);
})();
