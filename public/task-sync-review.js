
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

  async function refresh(){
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

      const result=compare(db.tasks,rows);
      window.NexuraTasksSync.observe(db.tasks,rows);

      label.textContent=
        "Task review (read only): "+
        result.matching+" matching | "+
        result.conflicts+" conflicts | "+
        result.localOnly+" device only | "+
        result.serverOnly+" cloud only | "+
        result.invalid+" invalid cloud records";

    }catch{
      if(ticket===generation && active())
        label.textContent=
          "Task review unavailable. Local records unchanged.";
    }finally{
      busy=false;
    }
  }

  window.NexuraTaskReview=
    Object.freeze({compare,refresh,clear});

})();
