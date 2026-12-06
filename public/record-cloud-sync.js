"use strict";
(function(){
 const collections=['staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows'];
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const clone=v=>JSON.parse(JSON.stringify(v));
 const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
 const key=nxAccount.key('records')+':cloud-bases-v1';
 let busy=false,generation=0,requested=false;
 const recoveryKey=key+':approved';
 const active=()=>navigator.onLine&&!document.hidden&&!document.body.classList.contains('nx-session-locked')&&window.NexuraScopedReady===true;
 async function call(collection,method='GET',body,cursor=''){
  const url='/api/cloud/records?collection='+encodeURIComponent(collection)+(cursor?'&after='+encodeURIComponent(cursor):'');
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Nexura-User':nxAccount.userId,'X-Nexura-Generation':String(nxAccount.generation||0)},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!response.ok){const error=Error('Cloud request failed');error.status=response.status;throw error;}
  const result=await response.json();if(!result.ok)throw Error('Invalid response');return result;
 }
 async function read(collection){
  const map=new Map();let cursor='',seen=new Set();
  do{const page=await call(collection,'GET',undefined,cursor);
   if(!Array.isArray(page.records))throw Error('Invalid records');
   for(const row of page.records){const record=JSON.parse(row.data_json);
    if(!valid(row.id)||record?.id!==row.id||!Number.isSafeInteger(row.revision)||row.revision<1||map.has(row.id))throw Error('Invalid cloud record');
    map.set(row.id,{record,revision:row.revision});}
   cursor=page.next_cursor;if(cursor!==null&&(!valid(cursor)||seen.has(cursor)))throw Error('Invalid cursor');seen.add(cursor);
  }while(cursor);return map;
 }
 function decide(local,remote,base,recover){
  if(!local)return remote&&!base?'download':remote&&base&&equal(remote.record,base.record)?'local-missing':'conflict';
  if(!remote)return !base&&recover?'create':'local-only';
  if(equal(local,remote.record))return 'matching';
  if(!base)return 'conflict';
  if(equal(local,base.record))return 'download';
  if(equal(remote.record,base.record)&&remote.revision===base.revision)return 'update';
  return 'conflict';
 }
 async function refresh(recover=false){
  if(!active())return;
  if(recover)localStorage.setItem(recoveryKey,'yes');
  recover=localStorage.getItem(recoveryKey)==='yes';
  if(busy){requested=requested||recover;return;}
  busy=true;const ticket=generation;
  const alive=()=>ticket===generation&&active();
  const label=document.getElementById('nx-record-sync');
  let synced=0,held=0,changed=false,failed=0;const holds=[],errors=[],conflicts=[];
  const fail=(collection,id,e)=>{failed++;errors.push({collection,id:String(id||'Collection'),reason:e?.status?'HTTP '+e.status:e?.message==='Invalid acknowledgement'?'Invalid acknowledgement':e?.message==='Invalid cloud record'?'Invalid cloud record':'Connection or record processing failed'});};
  const hold=(collection,id,reason)=>{held++;holds.push({collection,id:String(id),reason});};
  try{
   const bases=JSON.parse(localStorage.getItem(key)||'{}');
   for(const collection of collections){
    if(!alive())return;
    try{
     const remote=await read(collection);if(!alive())return;
     const base=bases[collection]||={};
     const ids=new Set([...db[collection].map(x=>x.id),...remote.keys()]);
     for(const id of ids){
      if(!alive())return;
      if(!valid(id)){hold(collection,id,'Invalid record ID');continue;}
      const local=db[collection].find(x=>x.id===id),row=remote.get(id),prior=Object.hasOwn(base,id)?base[id]:null;
      let action=decide(local,row,prior,recover);
      if(['files','customLists','customRows'].includes(collection)){
       if(row?.record.deletedAt&&!local?.deletedAt)action='download';
       else if(local?.deletedAt&&!row)action='create';
       else if(local?.deletedAt&&row&&!row.record.deletedAt)action='update';
       else if(local?.deletedAt&&row?.record.deletedAt&&!equal(local,row.record))action='download';
      }
      if(action==='matching'){if(local.attachmentId&&!await window.NexuraCloudFiles?.ensure(local.attachmentId)){hold(collection,id,'Attachment not available in cloud');continue;}base[id]=clone(row);synced++;}
      else if(action==='download'){
       if(!local)db[collection].push(clone(row.record));else db[collection][db[collection].indexOf(local)]=clone(row.record);
       nxAccount.write('records',db);base[id]=clone(row);changed=true;synced++;
      }else if(action==='create'||action==='update'){
       const record=clone(local);const revision=action==='create'?0:row.revision;
       if(record.attachmentId&&!await window.NexuraCloudFiles?.ensure(record.attachmentId)){hold(collection,id,'Attachment not available in cloud');continue;}
       if(!alive())return;
       try{const ack=await call(collection,'POST',{record,revision});
        if(ack.id!==id||ack.revision!==revision+1)throw Error('Invalid acknowledgement');
        base[id]={record,revision:ack.revision};synced++;
       }catch(e){if(e.status===409)hold(collection,id,'Cloud revision changed; review required');else fail(collection,id,e);}
      }else if(action==='conflict'){conflicts.push({collection,id,local:local?clone(local):null,remote:row?clone(row):null});}else hold(collection,id,action==='conflict'?'Local and cloud versions differ':action==='local-missing'?'Local record missing; cloud copy retained':action==='local-only'?'Local-only record; press Sync Now to approve upload':action);
      localStorage.setItem(key,JSON.stringify(bases));
     }
    }catch(e){fail(collection,'',e);}
   }
   if(alive()&&label){label.textContent='Records: '+synced+' synced | '+held+' held | '+failed+' errors';showHeld(holds);showErrors(errors);showConflicts(conflicts);}
   if(changed&&alive()&&document.getElementById('modal')?.classList.contains('hidden')&&!document.activeElement?.matches('input,select,textarea'))render();
  }catch{if(alive()&&label)label.textContent='Record sync unavailable; local data retained.';}
  finally{busy=false;if(requested){requested=false;queueMicrotask(()=>refresh(true));}}
 }
 function showHeld(holds){
  const panel=document.getElementById('nx-sync-panel');if(!panel)return;
  let box=document.getElementById('nx-held-details');if(!box){box=document.createElement('details');box.id='nx-held-details';panel.append(box);}
  box.replaceChildren();box.hidden=!holds.length;if(!holds.length)return;
  const heading=document.createElement('summary');heading.textContent='Review '+holds.length+' held record(s)';box.append(heading);
  for(const h of holds){const p=document.createElement('p');p.textContent=h.collection+' / '+h.id+' — '+h.reason;box.append(p);}
  const retry=document.createElement('button');retry.textContent='Retry Sync';retry.type='button';retry.onclick=()=>refresh(true);box.append(retry);
 }
 function showErrors(errors){const panel=document.getElementById('nx-sync-panel');if(!panel)return;let box=document.getElementById('nx-error-details');if(!box){box=document.createElement('details');box.id='nx-error-details';panel.append(box);}box.replaceChildren();box.hidden=!errors.length;if(!errors.length)return;const title=document.createElement('summary');title.textContent='Review '+errors.length+' sync error(s)';box.append(title);for(const e of errors){const p=document.createElement('p');p.textContent=e.collection+' / '+e.id+' — '+e.reason;box.append(p);}const retry=document.createElement('button');retry.textContent='Retry Sync';retry.type='button';retry.onclick=()=>refresh(true);box.append(retry);}
 function showConflicts(items){
 const panel=document.getElementById('nx-sync-panel');if(!panel)return;
 let box=document.getElementById('nx-record-conflicts');if(!box){box=document.createElement('details');box.id='nx-record-conflicts';panel.append(box);}
 box.replaceChildren();box.hidden=!items.length;box.dataset.count=String(items.length);
 const heading=document.createElement('summary');heading.textContent='Review '+items.length+' record conflict(s)';box.append(heading);
 for(const item of items){
 const d=document.createElement('details'),h=document.createElement('summary');h.textContent=item.collection+' / '+item.id;d.append(h);
 for(const [label,value] of [['Device',item.local],['Cloud',item.remote?.record]]){const title=document.createElement('strong');title.textContent=label;const p=document.createElement('pre');p.style.whiteSpace='pre-wrap';p.style.overflowWrap='anywhere';p.textContent=JSON.stringify(value,null,2);d.append(title,p);}
 for(const choice of ['Cloud','Device']){const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent='Keep '+choice+' Version';b.disabled=!item.remote||!item.local||(['events','renewals','transactions','policies'].includes(item.collection)&&choice==='Device');b.onclick=async()=>{if(busy||!active()||!['admin','super_admin'].includes(document.body.dataset.nxRole))return;if(!confirm('Replace the other version with the selected '+choice+' version?'))return;busy=true;b.disabled=true;try{const live=(await read(item.collection)).get(item.id),local=db[item.collection].find(x=>x.id===item.id);if(!live||live.revision!==item.remote.revision||!equal(local,item.local))throw Error('Versions changed. Refresh and review again.');const bases=JSON.parse(localStorage.getItem(key)||'{}');const base=bases[item.collection]||={};if(choice==='Cloud'){db[item.collection][db[item.collection].indexOf(local)]=clone(live.record);try{nxAccount.write('records',db);}catch(e){db[item.collection][db[item.collection].findIndex(x=>x.id===item.id)]=local;throw e;}base[item.id]=clone(live);}else{if(local.attachmentId&&!await window.NexuraCloudFiles?.ensure(local.attachmentId))throw Error('Attachment unavailable');const ack=await call(item.collection,'POST',{record:local,revision:live.revision});if(ack.id!==item.id||ack.revision!==live.revision+1)throw Error('Invalid acknowledgement');base[item.id]={record:clone(local),revision:ack.revision};}localStorage.setItem(key,JSON.stringify(bases));}catch(e){alert(e.message);}finally{busy=false;b.disabled=false;await refresh(true);}};d.append(b);}box.append(d);}
 box.dispatchEvent(new Event('nx-conflicts-updated',{bubbles:true}));
 }
 function clear(){generation++;showHeld([]);showErrors([]);showConflicts([]);const label=document.getElementById('nx-record-sync');if(label)label.textContent='Record sync paused';}
 window.NexuraRecordSync=Object.freeze({refresh,clear,decide,isBusy:()=>busy||requested});

})();
