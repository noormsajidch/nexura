"use strict";
(function(){
 const button=document.getElementById('nx-sync-all'),feedback=document.getElementById('nx-sync-feedback');
 function metrics(sourceId,targetId,pattern,labels){
  const source=document.getElementById(sourceId),target=document.getElementById(targetId);
  let previous=null;
  const update=()=>{
   const status=source.textContent.trim();if(previous===status)return;previous=status;const match=status.match(pattern);
   if(!match){target.textContent=status;return;}
   const cells=labels.map((label,i)=>{
    const cell=document.createElement('div'),name=document.createElement('span'),value=document.createElement('strong');
    cell.className='nx-metric';name.textContent=label;value.textContent=match[i+1];
    if(/conflict|held|error|invalid/i.test(label)&&Number(match[i+1])>0)cell.classList.add('nx-metric-warning');
    cell.append(name,value);return cell;
   });target.replaceChildren(...cells);
  };
  new MutationObserver(update).observe(source,{childList:true,characterData:true,subtree:true});
  update();
 }
 metrics('nx-sync-review','nx-task-metrics',/(\d+) synced \| (\d+) device only \| (\d+) cloud only \| (\d+) conflicts \| (\d+) invalid/,['Synced','Device only','Cloud only','Conflicts','Invalid']);
 metrics('nx-record-sync','nx-record-metrics',/(\d+) synced \| (\d+) held \| (\d+) errors/,['Synced','Held','Errors']);
 let running=false;
 const active=()=>!document.hidden&&navigator.onLine&&!document.body.classList.contains('nx-session-locked');
 button.addEventListener('click',async()=>{
  if(running||!active())return;
  if(!confirm('Synchronize tasks and business records, including device-only records? Conflicting records will remain unchanged.'))return;
  running=true;button.disabled=true;button.textContent='Syncing…';feedback.textContent='Checking cloud records…';
  try{
   await Promise.all([window.NexuraTaskReview.refresh(true),window.NexuraRecordSync.refresh(true)]);
   const deadline=Date.now()+60000;while(active()&&Date.now()<deadline&&(window.NexuraTaskReview.isBusy()||window.NexuraRecordSync.isBusy()))await new Promise(resolve=>setTimeout(resolve,300));if(window.NexuraTaskReview.isBusy()||window.NexuraRecordSync.isBusy()){feedback.textContent='Sync is still running in the background. Review the status shortly.';return;}
   feedback.textContent=active()?'Sync check finished. Review conflicts, held records or errors above.':'Sync paused. Reconnect and try again.';
  }catch{feedback.textContent='Sync could not finish. Local records retained.';}
  finally{running=false;button.textContent='Sync Now';button.disabled=!active();}
 });
})();