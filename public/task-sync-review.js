
"use strict";

// NEXURA Stage 16A: read-only sync review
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

  let generation=0;
  let busy=false;

  function clear(){
    generation++;

    const label=document.getElementById(
      "nx-sync-review"
    );

    if(label)
      label.textContent="Task sync: paused";
  }

  function active(){
    return navigator.onLine &&
      !document.hidden &&
      !document.body.classList.contains(
        "nx-session-locked"
      ) &&
      window.NexuraScopedReady===true;
  }

  async function refresh(importDeviceOnly=false){
    if(busy || !active()) return;

    const label=document.getElementById(
      "nx-sync-review"
    );

    if(!label) return;

    busy=true;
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
          if(remoteIds.has(task.id)||known[task.id]||task.attachmentId) continue;
          if(!/^[A-Za-z0-9_-]{8,100}$/.test(task.id)) continue;
          if(queue[task.id]?.conflict) continue;
          if(!queue[task.id] || queue[task.id].baseRevision===null)
            queue[task.id]={id:task.id,task_data:task,baseRevision:0};
        }
        nxAccount.write('taskQueue',queue);
      }
      const bases=nxAccount.read('taskRevisions',{});
      let changed=false;
      for(const row of rows){
        let task;
        try{task=JSON.parse(row.task_data);}catch{continue;}
        if(!task || task.id!==row.id || !Number.isSafeInteger(row.revision) || row.revision<1) continue;
        const local=db.tasks.find(t=>t.id===row.id);
        if(queue[row.id]) continue;
        if(!local){
          if(task.status==='Completed' && task.completedAt && Date.parse(task.completedAt)<=Date.now()-30*86400000) continue;
          db.tasks.push(task); changed=true;
        }else if(bases[row.id] && JSON.stringify(canonical(local))===JSON.stringify(canonical(bases[row.id].task)) && JSON.stringify(canonical(local))!==JSON.stringify(canonical(task))){
          db.tasks[db.tasks.indexOf(local)]=task; changed=true;
        }
      }
      if(changed){
        nxAccount.write('records',db);
        for(const t of db.tasks) nxTaskBefore.set(t.id,JSON.stringify(t));
        if(tile===0 && document.getElementById('modal')?.classList.contains('hidden') && !document.activeElement?.matches('input,select,textarea')) render();
      }
      for(const entry of Object.values(queue)){
        if(ticket!==generation || !active()) return;
        const local=db.tasks.find(t=>t.id===entry.id);
        const outcome=await window.NexuraTaskUpload.uploadOne({entry,local,rows,transport,active:()=>ticket===generation&&active()});
        if(ticket!==generation || !active()) return;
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
      const result=compare(db.tasks,fresh);
      window.NexuraTasksSync.observe(db.tasks,fresh);
      label.textContent="Task sync: "+result.matching+" synced | "+result.localOnly+" device only | "+result.serverOnly+" cloud only | "+result.conflicts+" conflicts | "+result.invalid+" invalid";

    }catch{
      if(ticket===generation && active())
        label.textContent=
          "Task sync unavailable. Records retained.";
    }finally{
      busy=false;
    }
  }

  window.NexuraTaskReview=
    Object.freeze({compare,refresh,clear});
  document.getElementById('nx-sync-device')?.addEventListener('click',()=>{
    if(confirm('Upload device-only tasks to your cloud account? Existing cloud records will not be overwritten.')) refresh(true);
  });

})();
