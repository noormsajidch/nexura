
"use strict";

// NEXURA Stage 16C: guarded upload engine
(function(){

  function normalize(v){
    if(Array.isArray(v))
      return v.map(normalize);

    if(v && typeof v==='object')
      return Object.fromEntries(
        Object.keys(v).sort()
          .map(k=>[k,normalize(v[k])])
      );

    return v;
  }

  const equal=(a,b)=>
    JSON.stringify(normalize(a))===
    JSON.stringify(normalize(b));

  function plan(entry,local,rows){

    const hold=reason=>({
      state:'held',reason
    });

    const id=entry?.id;
    const rev=entry?.baseRevision;

    if(typeof id!=='string' ||
       !/^[A-Za-z0-9_-]{8,100}$/.test(id) ||
       ['constructor','prototype','__proto__']
         .includes(id) ||
       entry.task_data?.id!==id)
      return hold('invalid-entry');

    if(!local || local.id!==id)
      return hold('missing-local');

    if(entry.conflict ||
       !equal(local,entry.task_data))
      return hold('local-conflict');

    if(!Number.isSafeInteger(rev) ||
       rev<0 || rev>=Number.MAX_SAFE_INTEGER)
      return hold('unknown-revision');



    if(!Array.isArray(rows))
      return hold('cloud-unavailable');

    const matches=rows.filter(r=>r?.id===id);

    if(matches.length>1)
      return hold('invalid-cloud');

    const row=matches[0];

    if(!row)
      return rev===0
        ? {state:'ready',revision:0}
        : hold('missing-cloud');

    if(row.deleted_at || row.deleted)
      return hold('deleted-cloud');

    let remote;

    try {
      remote=JSON.parse(row.task_data);
    }catch{
      return hold('invalid-cloud');
    }

    if(remote?.id!==id ||
       !Number.isSafeInteger(row.revision) ||
       row.revision<1 ||
       row.revision<rev)
      return hold('invalid-cloud');

    if(equal(remote,local))
      return {
        state:'already-saved',
        revision:row.revision
      };

    if(rev===0 || row.revision!==rev)
      return hold('cloud-conflict');

    return {
      state:'ready',
      revision:rev
    };
  }

  async function uploadOne({
    entry,local,rows,transport,active
  }){

    if(typeof active!=='function' || !active())
      return {state:'held',reason:'inactive'};

    const decision=plan(entry,local,rows);

    if(decision.state!=='ready')
      return decision;

    const task=JSON.parse(
      JSON.stringify(local)
    );

    if(!active())
      return {state:'held',reason:'inactive'};

    try {
      if(task.attachmentId&&!await window.NexuraCloudFiles?.ensure(task.attachmentId))return {state:'held',reason:'attachment-pending'};
      if(!active())return {state:'held',reason:'inactive'};
      const ack=await transport.write(
        task,decision.revision
      );

      if(ack?.id!==task.id ||
         ack.revision!==decision.revision+1)
        return {
          state:'uncertain',
          reason:'invalid-ack'
        };

      return {
        state:'sent',
        id:ack.id,
        revision:ack.revision
      };

    }catch(error){

      if(error?.status===409)
        return {
          state:'held',
          reason:'cloud-conflict'
        };

      return {
        state:'uncertain',
        reason:'request-failed'
      };
    }
  }

  window.NexuraTaskUpload=
    Object.freeze({plan,uploadOne});

})();
