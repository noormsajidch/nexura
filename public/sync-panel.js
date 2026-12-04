"use strict";
(function(){
 const button=document.getElementById('nx-sync-all'),feedback=document.getElementById('nx-sync-feedback');
 let running=false;
 const active=()=>!document.hidden&&navigator.onLine&&!document.body.classList.contains('nx-session-locked');
 button.addEventListener('click',async()=>{
  if(running||!active())return;
  if(!confirm('Synchronize tasks and business records, including device-only records? Conflicting records will remain unchanged.'))return;
  running=true;button.disabled=true;button.textContent='Syncing…';feedback.textContent='Checking cloud records…';
  try{
   await Promise.all([window.NexuraTaskReview.refresh(true),window.NexuraRecordSync.refresh(true)]);
   while(active()&&(window.NexuraTaskReview.isBusy()||window.NexuraRecordSync.isBusy()))await new Promise(resolve=>setTimeout(resolve,300));
   feedback.textContent=active()?'Sync check finished. Review conflicts, held records or errors above.':'Sync paused. Reconnect and try again.';
  }catch{feedback.textContent='Sync could not finish. Local records retained.';}
  finally{running=false;button.textContent='Sync Now';button.disabled=!active();}
 });
})();