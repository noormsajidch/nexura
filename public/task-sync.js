
"use strict";

// NEXURA Stage 16B: revision queue
(function(){

  const own=(o,k)=>Object.hasOwn(o,k);

  const valid=id=>typeof id==='string' &&
    /^[A-Za-z0-9_-]{8,100}$/.test(id) &&
    !['constructor','prototype','__proto__']
      .includes(id);

  function canonical(v){
    if(Array.isArray(v))
      return v.map(canonical);

    if(v && typeof v==='object')
      return Object.fromEntries(
        Object.keys(v).sort()
          .map(k=>[k,canonical(v[k])])
      );

    return v;
  }

  const equal=(a,b)=>
    JSON.stringify(canonical(a))===
    JSON.stringify(canonical(b));

  function map(slot){
    const v=nxAccount.read(slot,{});

    if(!v || typeof v!=='object' ||
        Array.isArray(v))
      throw Error('Invalid '+slot);

    return v;
  }

  function observe(local,rows){
    const byId=new Map(
      local.map(t=>[t.id,t])
    );

    const bases=Object.assign(Object.create(null),map('taskRevisions'));

    for(const row of rows){
      if(!valid(row.id) ||
          !Number.isSafeInteger(row.revision) ||
          row.revision<1 ||
          !byId.has(row.id))
        continue;

      let task;

      try {
        task=JSON.parse(row.task_data);
      } catch {
        continue;
      }

      if(task?.id===row.id &&
          equal(task,byId.get(row.id)))
        bases[row.id]={
          revision:row.revision,
          task
        };
    }

    nxAccount.write('taskRevisions',bases);
  }

  function queueTask(task,{
    previous=null,
    creating=false
  }={}){
    if(!task || !valid(task.id))
      return false;

    try {
      const queue=map('taskQueue');
      const bases=map('taskRevisions');

      const id=task.id;
      const old=own(queue,id)?queue[id]:null;

      let baseRevision=null;

      if(old){
        if(old.conflict) return false;

        if(equal(old.task_data,task))
          return true;

        if(!previous ||
            !equal(old.task_data,previous)){
          queue[id]={
            ...old,
            baseRevision:null,
            conflict:true
          };

          nxAccount.write('taskQueue',queue);

          return false;
        }

        if(Number.isSafeInteger(old.baseRevision)
            && old.baseRevision>=0)
          baseRevision=old.baseRevision;

      }else if(
        creating && !previous && !own(bases,id)
      ){
        baseRevision=0;

      }else if(
        previous && own(bases,id) &&
        equal(bases[id].task,previous) &&
        Number.isSafeInteger(bases[id].revision) &&
        bases[id].revision>0
      ){
        baseRevision=bases[id].revision;
      }

      queue[id]={
        id,
        title:task.title || 'Untitled Task',
        description:task.note || '',
        status:task.status || 'Planned',
        due_date:task.due || null,
        task_data:task,
        baseRevision
      };

      nxAccount.write('taskQueue',queue);

      return true;

    }catch(e){
      console.error('NEXURA: Queue save failed');
      return false;
    }
  }

  async function syncTasks(){
    return false;
  }

  window.NexuraTasksSync={
    queueTask,syncTasks,observe
  };

})();
