"use strict";
(function(){
 const collections=['staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows','taskOccurrences','workflowLinks','customFieldDefs'];
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const clone=v=>JSON.parse(JSON.stringify(v));
 const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
 const storage=nxAccount.cache||(typeof localStorage!=="undefined"?localStorage:null);
 const key=nxAccount.key('records')+':cloud-bases-v1';
 let busy=false,generation=0,requested=false;let reviews=[],lastResult=null,retryAt=0,retryDelay=10000;
 const recoveryKey=key+':approved';
 const pendingKey=key+':new-records';
 function approveNew(previous,current){const pending=JSON.parse(storage.getItem(pendingKey)||'{}');let changed=false;for(const c of collections){const old=new Set((previous[c]||[]).map(r=>r.id));for(const r of current[c]||[])if(valid(r.id)&&!old.has(r.id)&&!pending[c]?.[r.id]){(pending[c]||={})[r.id]=true;changed=true;}}if(changed)storage.setItem(pendingKey,JSON.stringify(pending));}
 const active=()=>navigator.onLine&&document.body.dataset.nxRole!=='unlinked'&&!document.hidden&&!document.body.classList.contains('nx-session-locked')&&window.NexuraScopedReady===true;
 async function call(collection,method='GET',body,cursor=''){
  const url='/api/cloud/records?collection='+encodeURIComponent(collection)+(cursor?'&after='+encodeURIComponent(cursor):'');
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Nexura-User':nxAccount.userId,'X-Nexura-Generation':String(nxAccount.generation||0)},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!response.ok){let detail;try{detail=(await response.json()).error;}catch{}const error=Error(typeof detail==='string'?detail:'Cloud request failed');error.status=response.status;throw error;}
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
 // Three-way merge of independent custom-list fields only. A delete/archive or
 // conflicting field always requires review; never merge financial data automatically.
 function mergeCustomRow(base,local,remote){
  if(!base||!local||!remote||base.id!==local.id||base.id!==remote.id||base.listId!==local.listId||base.listId!==remote.listId)return null;
  if([base,local,remote].some(r=>r.deletedAt||r.archivedAt))return null;
  const merge=(a,b,c)=>{
   const pairs=[];
   for(const k of new Set([...Object.keys(a||{}),...Object.keys(b||{}),...Object.keys(c||{})])){
    if(['__proto__','constructor','prototype'].includes(k))return null;
    const before=a?.[k],ours=b?.[k],theirs=c?.[k];
    if(!equal(ours,before)&&!equal(theirs,before)&&!equal(ours,theirs))return null;
    const value=equal(ours,before)?theirs:ours;
    if(value!==undefined)pairs.push([k,value]);
   }
   return Object.fromEntries(pairs);
  };
  const strip=({values,...rest})=>rest;
  const values=merge(base.values,local.values,remote.values),rest=merge(strip(base),strip(local),strip(remote));
  return values&&rest?{...rest,values}:null;
 }
 async function refresh(recover=false){
  if(!active())return;
  if(recover)storage.setItem(recoveryKey,'yes');
  recover=storage.getItem(recoveryKey)==='yes';
  if(busy){requested=true;return;}
  busy=true;window.NexuraLiveStatus?.refresh();const ticket=generation;
  const alive=()=>ticket===generation&&active();
  const label=document.getElementById('nx-record-sync');
  let synced=0,held=0,changed=false,failed=0;const holds=[],errors=[],conflicts=[];
  let retryable=false;const fail=(collection,id,e)=>{failed++;if(!e?.status||e.status===429||e.status>=500)retryable=true;errors.push({collection,id:String(id||'Collection'),reason:e?.status?'HTTP '+e.status+' — '+e.message:e?.message==='Invalid acknowledgement'?'Invalid acknowledgement':e?.message==='Invalid cloud record'?'Invalid cloud record':'Connection or record processing failed'});};
  const hold=(collection,id,reason)=>{held++;holds.push({collection,id:String(id),reason});};
  try{
   const bases=JSON.parse(storage.getItem(key)||'{}');
   let basesDirty=false;
   function setBase(base,id,row){if(!base[id]||base[id].revision!==row.revision||!equal(base[id].record,row.record)){base[id]=clone(row);basesDirty=true;}}
   function persistBases(){if(basesDirty){storage.setItem(key,JSON.stringify(bases));basesDirty=false;}}
   const yieldUI=()=>window.NexuraWorkPerf?.yieldUI()||new Promise(resolve=>setTimeout(resolve,0));
   const pendingFirst=JSON.parse(storage.getItem(pendingKey)||'{}');
   const ordered=['customFieldDefs','staff','customers','criteria','targets','cashbooks','policies','files','customLists','transactions','movements','renewals','events','attachments','performanceEntries','dispatches','customRows','taskOccurrences','workflowLinks'];
   const dirty=new Set(ordered.filter(c=>(db[c]||[]).some(r=>!bases[c]?.[r.id]||!equal(bases[c][r.id].record,r))));
   for(const collection of [...ordered.filter(c=>dirty.has(c)),...ordered.filter(c=>!dirty.has(c))]){
    if(!alive())return;
    try{
     const remote=await read(collection);if(!alive())return;
     const base=bases[collection]||={};
     if(nxAccount.teamVersion&&collection!=='workflowLinks'){
      const retained=db[collection].filter(r=>remote.has(r.id)||!Object.hasOwn(base,r.id));
      if(retained.length!==db[collection].length){db[collection]=retained;for(const key of Object.keys(base))if(!remote.has(key)){delete base[key];basesDirty=true;}nxAccount.write('records',db);changed=true;}
     }
     const ids=new Set([...db[collection].map(x=>x.id),...remote.keys()]);
     let localIndex,pending,step=0,sliceStart=Date.now();
     const cleared=new Set(),downloads=new Map();
     const reindex=()=>{localIndex=new Map(db[collection].map(item=>[item.id,item]));pending=JSON.parse(storage.getItem(pendingKey)||'{}');};
     // Persist revision metadata once per slice, not once per already-synced record.
     // Re-read pending approvals so edits made during an awaited request are never overwritten.
     function checkpoint(){
      // Apply a bounded group of cloud downloads atomically to local storage before any yield.
      // The revision bases are only advanced after the records themselves are durable.
      if(downloads.size){
       const previous=db[collection],next=previous.slice(),indexes=new Map(next.map((item,i)=>[item.id,i]));
       for(const [id,row] of downloads){const index=indexes.get(id);if(index===undefined)next.push(clone(row.record));else next[index]=clone(row.record);}
       db[collection]=next;
       try{nxAccount.write('records',db);}catch(error){db[collection]=previous;throw error;}
       for(const [id,row] of downloads)setBase(base,id,row);
       synced+=downloads.size;changed=true;downloads.clear();
      }
      persistBases();
      if(cleared.size){
       const latest=JSON.parse(storage.getItem(pendingKey)||'{}'),byId=new Map(db[collection].map(item=>[item.id,item]));let dirty=false;
       for(const id of cleared)if(latest[collection]?.[id]&&base[id]&&equal(base[id].record,byId.get(id))){delete latest[collection][id];dirty=true;}
       if(dirty)storage.setItem(pendingKey,JSON.stringify(latest));
       cleared.clear();
      }
     }
     reindex();
     const priority=[],remaining=[];for(const id of ids)(localIndex.has(id)&&(!base[id]||!equal(base[id].record,localIndex.get(id)))?priority:remaining).push(id);
     for(const id of [...priority,...remaining]){
      if(!alive())return;
      if(step++>=48||Date.now()-sliceStart>=14){checkpoint();await yieldUI();if(!alive())return;reindex();step=1;sliceStart=Date.now();}
      if(!valid(id)){hold(collection,id,'Invalid record ID');continue;}
      const local=localIndex.get(id),row=remote.get(id),prior=Object.hasOwn(base,id)?base[id]:null;
      let action=decide(local,row,prior,recover||pending[collection]?.[id]===true);
      if(action==='local-missing'&&recover&&row)action='download';
      // Tombstones obey the same revision check as edits. A concurrent delete
      // must not overwrite the other user's newer record.
      const merged=collection==='customRows'&&action==='conflict'&&prior&&row?mergeCustomRow(prior.record,local,row.record):null;
      if(merged)action='update';
      if(collection==='taskOccurrences'&&row&&local&&row.record.taskId===local.taskId&&row.record.due===local.due&&!equal(local,row.record))action='download';
      if(collection==='files'&&row&&local&&!row.record.deletedAt){
       if(action==='matching'&&row.record.number==='F-'+id&&document.body.dataset.nxRole!=='viewer')action='update';
       if(action==='conflict'&&(local.numberPending||row.record.previousNumber===local.number)&&/^\d+$/.test(row.record.number)){
        const applyNumber=record=>{
         const {numberPending,...draft}=record;
         return {...draft,number:row.record.number,...(row.record.previousNumber?{previousNumber:row.record.previousNumber}:{})};
        };
        if(equal(applyNumber(local),row.record))action='download';
        else if(prior&&equal(applyNumber(prior.record),row.record))action='update';
       }
      }
      if(action==='matching'){
       if(local.attachmentId&&!nxAccount.teamVersion){checkpoint();const available=await window.NexuraCloudFiles?.ensure(local.attachmentId);if(!alive())return;reindex();if(!available){hold(collection,id,'Attachment not available in cloud');continue;}}
       setBase(base,id,row);synced++;
      }
      else if(action==='download'){
       downloads.set(id,row);
      }else if(action==='create'||action==='update'){
       if(collection==='taskOccurrences'&&nxAccount.teamVersion&&!nxAccount.read('taskRevisions',{})[local.taskId]){hold(collection,id,'Waiting for linked task to synchronize');continue;}
       const original=clone(local),record=clone(merged||local);const revision=action==='create'?0:row.revision;
       checkpoint();
       if(record.attachmentId&&!nxAccount.teamVersion&&!await window.NexuraCloudFiles?.ensure(record.attachmentId)){hold(collection,id,'Attachment not available in cloud');reindex();continue;}
       if(!alive())return;
       try{const ack=await call(collection,'POST',{record,revision});
        if(!alive())return;
        if(ack.id!==id||ack.revision!==revision+1)throw Error('Invalid acknowledgement');
        if(collection==='files'&&typeof ack.number==='string'&&alive()){
         const latest=db.files.find(item=>item.id===id);
         if(latest){
          const {numberPending,...draft}=latest;
          const assigned={...draft,number:ack.number,...(ack.previousNumber?{previousNumber:ack.previousNumber}:{})};
          const previous=db.files;
          db.files=previous.map(item=>item.id===id?assigned:item);
          try{nxAccount.write('records',db);}catch(error){db.files=previous;throw error;}
          changed=true;
         }
         delete record.numberPending;
         record.number=ack.number;
         if(ack.previousNumber)record.previousNumber=ack.previousNumber;
        }
        if(merged&&alive()){
         const latest=db[collection].find(item=>item.id===id),confirmed=ack.record||record;
         // An edit during the POST may still be based on the pre-merge row.
         // Rebase it, or retain the old base and require conflict review.
         const next=latest&&(equal(latest,original)?confirmed:mergeCustomRow(original,latest,confirmed));
         if(!next){conflicts.push({collection,id,local:latest?clone(latest):null,remote:{record:clone(confirmed),revision:ack.revision}});reindex();continue;}
         const index=db[collection].indexOf(latest);db[collection][index]=clone(next);
         try{nxAccount.write('records',db);}catch(error){db[collection][index]=latest;throw error;}changed=true;
        }
        if(ack.record&&ack.record.id===id){
         const latest=db[collection].find(item=>item.id===id);
         if(latest&&equal(latest,record)){const index=db[collection].indexOf(latest);db[collection][index]=clone(ack.record);nxAccount.write('records',db);changed=true;}
         setBase(base,id,{record:ack.record,revision:ack.revision});
        }else setBase(base,id,{record,revision:ack.revision});persistBases();synced++;
       }catch(e){if(e.status===409){const latest=(await read(collection)).get(id);if(latest&&equal(latest.record,record)){setBase(base,id,latest);persistBases();synced++;}else if(latest){conflicts.push({collection,id,local:clone(record),remote:clone(latest)});}else hold(collection,id,e.message||'Cloud revision changed; review required');}else {fail(collection,id,e);}}
       if(!alive())return;reindex();
      }else if(action==='conflict'){conflicts.push({collection,id,local:local?clone(local):null,remote:row?clone(row):null});}else hold(collection,id,action==='conflict'?'Local and cloud versions differ':action==='local-missing'?'Local record missing; cloud copy retained':action==='local-only'?'Local-only record; press Sync Now to approve upload':action);
      if(base[id]&&['matching','create','update','download'].includes(action)&&pending[collection]?.[id])cleared.add(id);
     }
     checkpoint();
    }catch(e){fail(collection,'',e);}
   }
   if(alive()){lastResult={held,failed,conflicts:conflicts.length};if(retryable){retryAt=Date.now()+retryDelay;retryDelay=Math.min(120000,retryDelay*2);}else{retryAt=0;retryDelay=10000;}if(label)label.textContent='Records: '+synced+' synced | '+held+' held | '+failed+' errors | '+conflicts.length+' conflicts';reviews=conflicts;showHeld(holds);showErrors(errors);showConflicts(conflicts);}
   if(changed&&alive())window.NexuraWorkPerf?.requestRefresh();
  }catch{if(alive()){lastResult={held:0,failed:1,conflicts:0};retryAt=Date.now()+retryDelay;retryDelay=Math.min(120000,retryDelay*2);if(label)label.textContent='Record sync unavailable; local data retained.';}}
  finally{if(alive()&&recover)storage.removeItem(recoveryKey);busy=false;window.NexuraLiveStatus?.refresh();if(requested){requested=false;queueMicrotask(()=>refresh(false));}}
 }
 function showHeld(holds){
  const panel=document.getElementById('nx-sync-panel');if(!panel)return;
  let box=document.getElementById('nx-held-details');if(!box){box=document.createElement('details');box.id='nx-held-details';panel.append(box);}
  box.replaceChildren();box.hidden=!holds.length;if(!holds.length)return;
  const heading=document.createElement('summary');heading.textContent='Review '+holds.length+' held record(s)';box.append(heading);
  for(const h of holds){const p=document.createElement('p');const record=db[h.collection]?.find(r=>r.id===h.id);p.textContent=h.collection+' / '+(record?.name||record?.title||record?.number||h.id)+' ('+h.id+') — '+h.reason;box.append(p);
   if(h.reason.startsWith('Local-only')&&record&&document.body.dataset.nxRole==='super_admin'&&!['transactions','events','renewals','policies'].includes(h.collection)){
    const recoverButton=document.createElement('button');recoverButton.type='button';recoverButton.textContent='Recover device copy';recoverButton.onclick=async()=>{
     if(!confirm('Cloud copy is missing. Recover only this device record after verifying it does not exist in D1?')||busy||!active())return;
     busy=true;try{const latest=(await read(h.collection)).get(h.id);if(latest)throw Error('Cloud record now exists. Refresh and review.');const local=db[h.collection].find(r=>r.id===h.id);if(!local||!equal(local,record))throw Error('Device record changed. Retry.');const bases=JSON.parse(storage.getItem(key)||'{}');const base=bases[h.collection]||={};delete base[h.id];storage.setItem(key,JSON.stringify(bases));const pending=JSON.parse(storage.getItem(pendingKey)||'{}');(pending[h.collection]||={})[h.id]=true;storage.setItem(pendingKey,JSON.stringify(pending));}catch(e){alert(e.message);}finally{busy=false;refresh();}
    };box.append(recoverButton);
   }
  }
  const retry=document.createElement('button');retry.textContent='Retry Held Records';retry.onclick=()=>refresh(true);box.append(retry);
 }
 function showErrors(errors){const panel=document.getElementById('nx-sync-panel');if(!panel)return;let box=document.getElementById('nx-error-details');if(!box){box=document.createElement('details');box.id='nx-error-details';panel.append(box);}box.replaceChildren();box.hidden=!errors.length;if(!errors.length)return;const title=document.createElement('summary');title.textContent='Review '+errors.length+' sync error(s)';box.append(title);for(const e of errors){const p=document.createElement('p');p.textContent=e.collection+' / '+e.id+' — '+e.reason;box.append(p);}const retry=document.createElement('button');retry.textContent='Retry Errors';retry.onclick=()=>refresh(true);box.append(retry);}
 async function resolveConflict(item,choice){
 if(busy||!active()||!['super_admin','admin','manager','staff'].includes(document.body.dataset.nxRole))return;
 busy=true;const ticket=generation;
 try{
 const {collection,id}=item;const remote=(await read(collection)).get(id),local=db[collection].find(x=>x.id===id);
 if(!remote||!equal(remote,item.remote)||!equal(local||null,item.local))throw Error('Record changed; refresh and review again');
 if(!active()||ticket!==generation)return;
 const bases=JSON.parse(storage.getItem(key)||'{}');const base=bases[collection]||={};
 if(choice==='cloud'){
 const before=db[collection].slice();
 if(local)db[collection][db[collection].indexOf(local)]=clone(remote.record);else db[collection].push(clone(remote.record));
 try{nxAccount.write('records',db);}catch(e){db[collection]=before;throw e;}base[id]=clone(remote);
 }else{
 if(!local||['transactions','events','renewals','policies','performanceEntries'].includes(collection)||remote.record.deletedAt)throw Error('This record requires controlled reconciliation');
 if(local.attachmentId&&!await window.NexuraCloudFiles?.ensure(local.attachmentId))throw Error('Attachment unavailable');
 const ack=await call(collection,'POST',{record:local,revision:remote.revision});if(ack.id!==id||ack.revision!==remote.revision+1)throw Error('Invalid acknowledgement');
 base[id]={record:clone(local),revision:ack.revision};
 }
 storage.setItem(key,JSON.stringify(bases));
 }catch(e){alert(e.message);}finally{busy=false;refresh();}
 }
 function showConflicts(items){const panel=document.getElementById('nx-sync-panel');if(!panel)return;let box=document.getElementById('nx-record-conflicts');if(!box){box=document.createElement('details');box.id='nx-record-conflicts';panel.append(box);}box.replaceChildren();box.hidden=!items.length;if(!items.length)return;const h=document.createElement('summary');h.textContent='Review '+items.length+' record conflict(s)';box.append(h);for(const item of items){const d=document.createElement('details'),title=document.createElement('summary');title.textContent=item.collection+' / '+item.id;d.append(title);for(const [label,value] of [['Device',item.local],['Cloud',item.remote?.record]]){const p=document.createElement('pre');p.style.whiteSpace='pre-wrap';p.style.overflowWrap='anywhere';p.textContent=label+': '+JSON.stringify(value,null,2);d.append(p);}for(const choice of ['cloud','device']){if(choice==='device'&&(!item.local||['transactions','events','renewals','policies','performanceEntries'].includes(item.collection)||item.remote?.record.deletedAt))continue;const b=document.createElement('button');b.textContent='Keep '+choice;b.onclick=()=>{if(confirm('Apply '+choice+' version?'))resolveConflict(item,choice);};d.append(b);}box.append(d);}}
 function isConfirmed(collection,id){
  const local=db[collection]?.find(r=>r.id===id),base=JSON.parse(storage.getItem(key)||'{}')[collection]?.[id];
  return Boolean(local&&base&&equal(local,base.record));
 }
 async function waitForRecord(collection,id){
  if(!active())return false;
  if(isConfirmed(collection,id))return true;
  void refresh();
  const deadline=Date.now()+30000;
  while(active()&&Date.now()<deadline){
   if(isConfirmed(collection,id))return true;
   if(!busy&&!requested)return false;
   await new Promise(resolve=>setTimeout(resolve,150));
  }
  return false;
 }
 function hasDirtyRecords(){
  const bases=JSON.parse(storage.getItem(key)||'{}');
  return collections.some(c=>(db[c]||[]).some(r=>!bases[c]?.[r.id]||!equal(bases[c][r.id].record,r)));
 }
 function hasPending(){
 if(busy||requested)return true;
 return hasDirtyRecords()||Object.keys(nxAccount.read?.('taskQueue',{})||{}).length>0;
 }
 // Designer edits are acknowledged by D1 before becoming available in forms.
 async function saveCustomDefinition(record,expected){
  if(!active()||!['super_admin','admin'].includes(document.body.dataset.nxRole))throw Error('Connect to D1 using an authorized administrator account.');
  const deadline=Date.now()+18000;while(busy&&Date.now()<deadline)await new Promise(r=>setTimeout(r,150));
  if(busy||!active())throw Error('Synchronization is busy. Please retry.');
  busy=true;const ticket=generation;
  try{
   const remote=(await read('customFieldDefs')).get(record.id);
   if(expected?(!remote||!equal(remote.record,expected)):!!remote)throw Error('Field settings changed on another device. Refresh and try again.');
   if(ticket!==generation||!active())throw Error('Account access changed.');
   const revision=remote?.revision||0,ack=await call('customFieldDefs','POST',{record,revision});
   if(ack.id!==record.id||ack.revision!==revision+1)throw Error('Invalid D1 acknowledgement');
   if(ticket!==generation||!active())throw Error('Saved to D1; sign in again to load the update.');
   const saved=ack.record||record,previous=db.customFieldDefs,rows=previous.filter(d=>d.id!==record.id);
   db.customFieldDefs=[...rows,clone(saved)];
   try{nxAccount.write('records',db);const bases=JSON.parse(storage.getItem(key)||'{}');(bases.customFieldDefs||={})[record.id]={record:clone(saved),revision:ack.revision};storage.setItem(key,JSON.stringify(bases));}catch(e){db.customFieldDefs=previous;throw Error('Field saved to D1. Local cache could not be updated; refresh to load the field.');}
   return saved;
  }finally{busy=false;if(requested){requested=false;setTimeout(()=>refresh(),0);}}
 }
 function clear(){generation++;reviews=[];lastResult=null;retryAt=0;retryDelay=10000;showConflicts([]);showHeld([]);showErrors([]);const label=document.getElementById('nx-record-sync');if(label)label.textContent='Record sync paused';}
 window.addEventListener('online',()=>refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.NexuraRecordSync=Object.freeze({refresh,clear,decide,approveNew,saveCustomDefinition,mergeCustomRow,hasPending,hasDirtyRecords,isConfirmed,waitForRecord,syncResult:()=>lastResult,retryDue:()=>!busy&&retryAt>0&&Date.now()>=retryAt,isBusy:()=>busy||requested});

})();
