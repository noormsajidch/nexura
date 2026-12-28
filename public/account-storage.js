
"use strict";

// NEXURA Central Database Stage 11
(function () {
  const slots = Object.freeze({
    records: "records",
    taskQueue: "task-queue",
    taskSnapshot: "task-snapshot",
    taskRevisions: "task-revisions",
    reportSettings: "report-settings",
    reportIdentity: "report-identity",
    premiumSettings: "premium-settings",
    confirmedPremiumRates: "confirmed-premium-rates"
  });

  async function open({
    request = fetch,
    storage = localStorage
  } = {}) {

    const response = await request("/api/auth/me", {
      method:"GET",
      credentials:"same-origin",
      cache:"no-store"
    });

    if (!response.ok)
      throw Error("Account verification failed");

    const data = await response.json();

    if (!data.authenticated ||
        typeof data.user?.id !== "string" ||
        !data.user.id ||
        data.user.id.length > 256)
      throw Error("Verified account required");

    return scope(data.user.id,
      data.user.role,storage,data.generation||0);
  }

  function scope(userId,role,storage,generation=0,teamVersion="") {
    if (typeof userId !== "string" ||
        !userId || userId.length > 256)
      throw Error("Invalid account context");

    const base = 'nexura_account_v1:'+encodeURIComponent(userId)+':';
    if(!Number.isSafeInteger(generation)||generation<0)throw Error('Invalid reset generation');
    const prefix=generation?base+'generation:'+generation+':':base;
    if(generation&&storage===localStorage){
      const oldKeys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k&&k.startsWith(base)&&!k.startsWith(prefix));
      for(const k of oldKeys)storage.removeItem(k);
      if(window.indexedDB){
        const legacy=base+'attachments';
        indexedDB.deleteDatabase(legacy);
        if(indexedDB.databases)indexedDB.databases().then(list=>{for(const d of list)if(d.name?.startsWith(base)&&d.name!==prefix+'attachments'&&d.name.endsWith(':attachments'))indexedDB.deleteDatabase(d.name);}).catch(()=>{});
      }
    }

    // Team-shared D1 records are never persisted in browser local storage.
    // Private preferences can still use the account namespace.
    const memory=new Map();
    const cache=teamVersion?{getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}:storage;
    const business=new Set(['records','taskQueue','taskSnapshot','taskRevisions']);
    function key(slot) {
      if (!Object.hasOwn(slots,slot))
        throw Error("Invalid storage slot");

      return prefix + slots[slot];
    }

    function read(slot,fallback=null) {
      const raw = (business.has(slot)?cache:storage).getItem(key(slot));

      if (raw === null) return fallback;

      return JSON.parse(raw);
    }

    function write(slot,value) {
      const raw = JSON.stringify(value);

      if (typeof raw !== "string")
        throw Error("Invalid storage value");

      (business.has(slot)?cache:storage).setItem(key(slot),raw);
    }

    return Object.freeze({
      userId,
      role,
      generation,
      teamVersion,
      cache,
      key,
      read,
      write,
      attachmentDBName:prefix+"attachments"
    });
  }


  function fromPage(
    doc=document,storage=localStorage
  ) {
    const meta=doc.querySelector(
      'meta[name="nx-account-id"]'
    );

    if (!meta?.content)
      throw Error("Account context missing");

    return scope(
      decodeURIComponent(meta.content),
      null,storage,Number(doc.querySelector('meta[name="nx-generation"]')?.content||0),decodeURIComponent(doc.querySelector('meta[name="nx-team-scope"]')?.content||'')
    );
  }

  const originalFetch=window.fetch.bind(window);
  const generation=Number(document.querySelector('meta[name="nx-generation"]')?.content||0);
  window.fetch=(input,options)=>{
    const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
    if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return originalFetch(input,options);
    const headers=new Headers(options?.headers||(input instanceof Request?input.headers:undefined));
    headers.set('X-Nexura-Generation',String(generation));
    return originalFetch(input,{...options,headers});
  };
  window.NexuraAccountStorage =
    Object.freeze({open,fromPage});
})();
