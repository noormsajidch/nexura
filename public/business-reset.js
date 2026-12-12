"use strict";
(()=>{
 let running=false;
 const buttonId='nx-reset-start';
 const updateVisibility=()=>{const panel=document.getElementById('nx-reset-panel');if(panel)panel.hidden=document.body.dataset.nxRole!=='super_admin';};
 async function api(body){
  const response=await fetch('/api/admin/reset-business',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'Reset request failed');return data;
 }
 document.getElementById('app').addEventListener('click',async event=>{
  if(!event.target.closest('#'+buttonId)||running||document.body.dataset.nxRole!=='super_admin'||document.body.classList.contains('nx-session-locked'))return;
  running=true;let timer,dialog;
  try{
   if(!confirm('Permanently delete all business data, including tasks, staff, customers, finance records, files and attachments? Login and the application will remain. Export any required backup first.'))return;
   const start=await api({action:'prepare'});
   dialog=document.createElement('dialog');dialog.style.cssText='max-width:420px;width:calc(100% - 32px);border:1px solid #E2E8F0;border-radius:10px;padding:24px;color:#0B162B';
   dialog.innerHTML='<h2>Reset All Business Data</h2><p>This action cannot be undone from Work N Adapt. No data is deleted until you confirm.</p><p id="nx-reset-count" role="status"></p><label for="nx-reset-phrase">Type RESET ALL BUSINESS DATA</label><input id="nx-reset-phrase" autocomplete="off"><div class="row start" style="margin-top:16px"><button type="button" class="secondary" id="nx-reset-cancel">Cancel</button><button type="button" class="danger" id="nx-reset-confirm" disabled>OK — Reset</button></div><p id="nx-reset-error" role="alert"></p>';
   document.body.append(dialog);
   const phrase=dialog.querySelector('#nx-reset-phrase'),ok=dialog.querySelector('#nx-reset-confirm'),count=dialog.querySelector('#nx-reset-count'),cancel=dialog.querySelector('#nx-reset-cancel');
   const until=performance.now()+start.waitSeconds*1000;
   const tick=()=>{const seconds=Math.max(0,Math.ceil((until-performance.now())/1000));count.textContent=seconds?'Confirmation available in '+seconds+' seconds':'Countdown complete. Confirm only if you want to delete all business data.';ok.disabled=seconds>0||phrase.value!=='RESET ALL BUSINESS DATA';};
   phrase.addEventListener('input',tick);timer=setInterval(tick,100);tick();
   const approved=await new Promise(resolve=>{
    cancel.onclick=()=>{dialog.close();resolve(false);};
    dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close();resolve(false);},{once:true});
    ok.onclick=()=>{if(!ok.disabled){clearInterval(timer);ok.disabled=true;cancel.disabled=true;phrase.disabled=true;count.textContent='Resetting business data…';resolve(true);}};
    dialog.showModal();
   });
   clearInterval(timer);
   if(!approved)return;
   if(document.body.dataset.nxRole!=='super_admin'||document.body.classList.contains('nx-session-locked'))throw Error('Session no longer verified. Start again.');
   const result=await api({action:'confirm',challenge:start.challenge,confirmation:phrase.value});
   document.body.classList.add('nx-session-locked');
   window.NexuraTaskReview?.clear();window.NexuraRecordSync?.clear();
   alert('Business data reset completed. The workspace will now reload.');
   location.reload();
  }catch(error){alert('Reset not confirmed: '+error.message+'. Refresh to check the current workspace before retrying.');}
  finally{clearInterval(timer);dialog?.remove();running=false;}
 });
 window.NexuraBusinessReset=Object.freeze({updateVisibility});
 updateVisibility();
})();