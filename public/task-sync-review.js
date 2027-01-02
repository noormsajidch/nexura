
"use strict";

// NEXURA+ Stage 16A: read-only sync review
(function(){

  function index(list){
    if (!Array.isArray(list))
      throw Error("Invalid task list");

    const map = new Map();

    for (const task of list){
      if (!task ||
          typeof task.id !== "string" ||
          !task.id || map.has(task.id))
        throw Error("Invalid or duplicate task ID");

      map.set(task.id,task);
    }

    return map;
  }

  function canonical(v){
    if (Array.isArray(v))
      return v.map(canonical);

    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.keys(v).sort()
          .map(k=>[k,canonical(v[k])])
      );

    return v;
  }

  function compare(local,rows){
    const a=index(local);
    const b=index(rows);

    const out={
      matching:0,
      conflicts:0,
      localOnly:0,
      serverOnly:0,
      invalid:0
    };

    for (const [id,row] of b){
      let task;

      try {
        task=JSON.parse(row.task_data);
      } catch {}

      if (!task || task.id!==id ||
          Array.isArray(task) ||
          !Number.isSafeInteger(row.revision) ||
          row.revision<1){
        out.invalid++;
        continue;
      }

      if (!a.has(id))
        out.serverOnly++;

      else if (
        JSON.stringify(canonical(a.get(id)))===
        JSON.stringify(canonical(task))
      )
        out.matching++;

      else
        out.conflicts++;
    }

    for (const id of a.keys())
      if (!b.has(id)) out.localOnly++;

    return out;
  }

  const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
  let conflicts=[];
  let generation=0;
  let busy=false;
  let recoveryRequested=false,refreshRequested=false;

  function clear(){
    generation++;
    conflicts=[];
    document.getElementById('nx-conflicts')?.replaceChildren();

    const label=document.getElementById(
      "nx-sync-review"
    );

    if(label)
      if(label)label.textContent="Task sync: paused";
  }

  function active(){
    return navigator.onLine &&
      !document.hidden &&
      !document.body.classList.contains(
        "nx-session-locked"
      ) &&
      window.NexuraScopedReady===true;
  }

  let retryAt=0,retryDelay=10000,lastResult=null;
  async function refresh(importDeviceOnly=false){
    if(!active()) return;
    if(busy){refreshRequested=true;if(importDeviceOnly)recoveryRequested=true;return;}

    const label=document.getElementById(
      "nx-sync-review"
    );



    busy=true;let retryable=false;window.NexuraLiveStatus?.refresh();
    const ticket=generation;

    try{
      const transport=
        window.NexuraTaskTransport.connect(
          nxAccount.userId,
          (url,options)=>fetch(url,{
            ...options,
            signal:AbortSignal.timeout(10000)
          })
        );

      const rows=await transport.readAll();

      if(ticket!==generation || !active())
        return;

      const queue=nxAccount.read('taskQueue',{});
      if(importDeviceOnly){
        const remoteIds=new Set(rows.map(r=>r.id));
        const known=nxAccount.read('taskRevisions',{});
        for(const task of db.tasks){
          if(remoteIds.has(task.id)||known[task.id]) continue;
          if(!/^[A-Za-z0-9_-]{8,100}$/.test(task.id)) continue;
          if(queue[task.id]?.conflict) continue;
          if(!queue[task.id] || queue[task.id].baseRevision===null)
            queue[task.id]={id:task.id,task_data:task,baseRevision:0};
        }
        nxAccount.write('taskQueue',queue);
      }
      const bases=nxAccount.read('taskRevisions',{});
      if(nxAccount.teamVersion){
       const remoteIds=new Set(rows.map(row=>row.id));
       const stale=new Set(Object.keys(bases).filter(id=>!remoteIds.has(id)));
       if(stale.size){db.tasks=db.tasks.filter(task=>!stale.has(task.id));for(const id of stale){delete bases[id];delete queue[id];nxTaskBefore.delete(id);}nxAccount.write('records',db);window.NexuraWorkPerf?.requestRefresh();}
      }
      const localIndexes=new Map(db.tasks.map((task,i)=>[task.id,i]));
      let changed=false;
      for(const row of rows){
        let task;
        try{task=JSON.parse(row.task_data);}catch{continue;}
        if(!task || task.id!==row.id || !Number.isSafeInteger(row.revision) || row.revision<1) continue;
        const index=localIndexes.get(row.id),local=index===undefined?undefined:db.tasks[index];
        const pending=queue[row.id];
        const base=bases[row.id];
        if(local && equal(local,task)){
          if(pending && equal(pending.task_data,local))delete queue[row.id];
          bases[row.id]={revision:row.revision,task};
          continue;
        }
        if(pending && local && base && equal(base.task,task) && equal(pending.task_data,local)){
          queue[row.id]={...pending,conflict:false,baseRevision:row.revision};
          continue;
        }
        if(pending) continue;
        if(!local){
          // Completed tasks remain recoverable in the permanent archive.
          localIndexes.set(task.id,db.tasks.length);db.tasks.push(task); changed=true;
        }else if(bases[row.id] && JSON.stringify(canonical(local))===JSON.stringify(canonical(bases[row.id].task)) && JSON.stringify(canonical(local))!==JSON.stringify(canonical(task))){
          db.tasks[index]=task; changed=true;
        }
      }
      nxAccount.write('taskQueue',queue);
      nxAccount.write('taskRevisions',bases);
      if(changed){
        nxAccount.write('records',db);
        for(const t of db.tasks) nxTaskBefore.set(t.id,JSON.stringify(t));
        if(tile===0||tile===6)window.NexuraWorkPerf?.requestRefresh();
      }
      for(const entry of Object.values(queue)){
        if(ticket!==generation || !active()) return;
        const local=db.tasks.find(t=>t.id===entry.id);
        const outcome=await window.NexuraTaskUpload.uploadOne({entry,local,rows,transport,active:()=>ticket===generation&&active()});
        if(ticket!==generation || !active()) return;
        if(outcome.state==='uncertain'||outcome.reason==='attachment-pending')retryable=true;
        if(['sent','already-saved'].includes(outcome.state)){
          const latest=nxAccount.read('taskQueue',{});
          const revision=nxAccount.read('taskRevisions',{});
          revision[entry.id]={revision:outcome.revision,task:entry.task_data};
          nxAccount.write('taskRevisions',revision);
          if(JSON.stringify(latest[entry.id])===JSON.stringify(entry)) delete latest[entry.id];
          else if(latest[entry.id]?.baseRevision===entry.baseRevision && !latest[entry.id].conflict) latest[entry.id].baseRevision=outcome.revision;
          nxAccount.write('taskQueue',latest);
        }
      }
      const fresh=await transport.readAll();
      if(ticket!==generation || !active()) return;
      const result=compare(db.tasks,fresh);lastResult=result;
      window.NexuraTasksSync.observe(db.tasks,fresh);
      const currentTasks=new Map(db.tasks.map(t=>[t.id,t]));
      conflicts=fresh.flatMap(row=>{try{const remote=JSON.parse(row.task_data),local=currentTasks.get(row.id);return local&&remote?.id===row.id&&!equal(local,remote)?[{id:row.id,local:JSON.parse(JSON.stringify(local)),remote,revision:row.revision}]:[];}catch{return [];}});
      showConflicts();
      if(label)label.textContent="Task sync: "+result.matching+" synced | "+result.localOnly+" device only | "+result.serverOnly+" cloud only | "+result.conflicts+" conflicts | "+result.invalid+" invalid";

    }catch{
      retryable=true;lastResult={invalid:1};
      if(ticket===generation && active() && label)
        label.textContent=
          "Task sync unavailable. Records retained.";
    }finally{
      busy=false;if(retryable){retryAt=Date.now()+retryDelay;retryDelay=Math.min(120000,retryDelay*2);}else{retryAt=0;retryDelay=10000;}window.NexuraLiveStatus?.refresh();
      if(recoveryRequested||refreshRequested){const recover=recoveryRequested;recoveryRequested=false;refreshRequested=false;queueMicrotask(()=>refresh(recover));}
    }
  }


  function showConflicts(){
    const root=document.getElementById('nx-conflicts');if(!root)return;
    const wasOpen=root.querySelector('details')?.open===true;
    root.replaceChildren();
    if(!conflicts.length)return;
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Review '+conflicts.length+' task conflict(s)';details.open=wasOpen;details.append(summary);
    for(const item of conflicts){
      const section=document.createElement('section'),title=document.createElement('strong');
      title.textContent=item.local.title||item.remote.title||'Task';section.append(title);
      const fields=new Set([...Object.keys(item.local),...Object.keys(item.remote)]);
      for(const key of fields){if(equal(item.local[key],item.remote[key]))continue;
        const p=document.createElement('p');p.textContent=key+': Device = '+(JSON.stringify(item.local[key])??'Not set')+' | Cloud = '+(JSON.stringify(item.remote[key])??'Not set');section.append(p);}
      for(const [choice,label] of [['cloud','Keep cloud'],['device','Keep device']]){
        const button=document.createElement('button');button.type='button';button.className='secondary small';button.textContent=label;button.onclick=()=>resolveConflict(item,choice);section.append(button);}
      details.append(section);
    }root.append(details);
  }
  async function resolveConflict(item,choice){
    if(busy||!active()){alert('Sync is busy or paused. Try again after the check.');return;}
    if(!confirm('Keep the '+choice+' version? Both versions will first be saved in a local recovery file.'))return;
    busy=true;const ticket=generation;
    try{
      const transport=window.NexuraTaskTransport.connect(nxAccount.userId,(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(10000)}));
      const rows=await transport.readAll(),row=rows.find(r=>r.id===item.id),local=db.tasks.find(t=>t.id===item.id);
      if(ticket!==generation||!active()||!row||row.revision!==item.revision||!equal(JSON.parse(row.task_data),item.remote)||!equal(local,item.local))throw Error('Task changed; refresh and review again.');
      const backupKey=nxAccount.key('records')+':conflict-recovery';
      const recovery=JSON.parse(localStorage.getItem(backupKey)||'[]');
      recovery.push({...item,resolvedAt:new Date().toISOString(),choice});
      localStorage.setItem(backupKey,JSON.stringify(recovery));
      const blob=new Blob([JSON.stringify(item,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download='nexura-plus-task-conflict-'+item.id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
      let task=item.remote,revision=row.revision;
      if(choice==='device'){
        if(local.attachmentId&&!await window.NexuraCloudFiles?.ensure(local.attachmentId))throw Error('Attachment not synchronized.');
        if(ticket!==generation||!active()||!equal(db.tasks.find(t=>t.id===item.id),item.local))throw Error('Task changed.');
        const ack=await transport.write(item.local,revision);revision=ack.revision;task=item.local;
      }
      if(ticket!==generation||!active()||!equal(db.tasks.find(t=>t.id===item.id),item.local))throw Error('Task changed; sync again.');
      const queue=nxAccount.read('taskQueue',{}),bases=nxAccount.read('taskRevisions',{});
      db.tasks[db.tasks.findIndex(t=>t.id===item.id)]=task;
      nxAccount.write('records',db);nxTaskBefore.set(item.id,JSON.stringify(task));
      delete queue[item.id];bases[item.id]={revision,task};
      nxAccount.write('taskQueue',queue);nxAccount.write('taskRevisions',bases);
      if(tile===0&&document.getElementById('modal')?.classList.contains('hidden'))render();
    }catch(e){alert('Conflict not resolved: '+e.message);}
    finally{busy=false;const recover=recoveryRequested;recoveryRequested=false;refresh(recover);}
  }

  function isConfirmed(collection,id){const task=db.tasks.find(t=>t.id===id),base=nxAccount.read('taskRevisions',{})[id];return Boolean(collection==='tasks'&&task&&base&&equal(task,base.task)&&!nxAccount.read('taskQueue',{})[id]);}
  async function waitForRecord(collection,id){
    if(collection!=='tasks'||!active())return false;
    const confirmed=()=>isConfirmed(collection,id);
    if(confirmed())return true;
    void refresh();
    const deadline=Date.now()+30000;
    while(active()&&Date.now()<deadline){
      if(confirmed())return true;
      if(!busy&&!refreshRequested)return false;
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    return false;
  }
  window.NexuraTaskReview=
    Object.freeze({compare,refresh,clear,isConfirmed,waitForRecord,syncResult:()=>lastResult,retryDue:()=>!busy&&retryAt>0&&Date.now()>=retryAt,isBusy:()=>busy||recoveryRequested});


})();
