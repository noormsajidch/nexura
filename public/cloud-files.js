"use strict";
(function(){
 const chunk=256*1024;
 const active=()=>navigator.onLine&&!document.hidden&&!document.body.classList.contains('nx-session-locked');
 const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 async function call(id,method='GET',body,part){
  if(!active())throw Error('Session paused');
  const response=await fetch('/api/cloud/file?id='+encodeURIComponent(id)+(part===undefined?'':'&part='+part),{method,credentials:'same-origin',cache:'no-store',headers:{'X-Nexura-User':nxAccount.userId,'Content-Type':method==='PUT'?'application/octet-stream':'application/json'},body:method==='POST'?JSON.stringify(body):body,signal:AbortSignal.timeout(30000)});
  if(!response.ok){const e=Error((method==='GET'&&part!==undefined?null:await response.json().catch(()=>null))?.error||'Cloud file request failed');e.status=response.status;throw e;}
  return method==='GET'&&part!==undefined?response.arrayBuffer():response.json();
 }
 const pending=new Map();
 async function ensure(id){
  if(!id)return true;
  if(pending.has(id))return pending.get(id);
  const operation=(async()=>{
   try{
    try{const meta=await call(id);if(meta.ok)return true;}catch(e){if(e.status!==404)throw e;}
    const record=await fileOperation('readonly',id);
    if(!record?.blob)return false;
    const mime=await attachmentType(record.blob);if(!mime)return false;
    const hash=await digest(record.blob);
    const start=await call(id,'POST',{name:record.name,mime,size:record.blob.size,digest:hash});
    if(!start.ok)return false;
    if(start.complete)return true;
    for(let i=0;i<Math.ceil(record.blob.size/chunk);i++)await call(id,'PUT',record.blob.slice(i*chunk,(i+1)*chunk),i);
    return (await call(id,'POST',{finish:true})).ok===true;
   }catch{return false;}
  })();
  pending.set(id,operation);try{return await operation;}finally{pending.delete(id);}
 }
 async function uploadToRecord(file,collection,recordId){
  if(!nxAccount.teamVersion||!active())throw Error('Online staff session required');
  const mime=await attachmentType(file);if(!mime)throw Error('Unsupported file type');
  const fid=crypto.randomUUID(),hash=await digest(file);
  const start=await call(fid,'POST',{name:file.name,mime,size:file.size,digest:hash,collection,recordId});
  if(!start.ok)throw Error('Upload could not start');
  if(!start.complete)for(let i=0;i<Math.ceil(file.size/chunk);i++)await call(fid,'PUT',file.slice(i*chunk,(i+1)*chunk),i);
  if(!(await call(fid,'POST',{finish:true})).ok)throw Error('Attachment could not be saved');
  return fid;
 }
 async function download(id){
  try{
   const meta=await call(id);if(!meta.ok||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>50*1024*1024)return null;
   const parts=[];for(let i=0;i<Math.ceil(meta.size/chunk);i++)parts.push(await call(id,'GET',undefined,i));
   const blob=new Blob(parts,{type:meta.mime});
   if(blob.size!==meta.size||await digest(blob)!==meta.digest||await attachmentType(blob)!==meta.mime)return null;
   if(!active())return null;
   const record={id,name:meta.name,type:meta.mime,blob,createdAt:new Date().toISOString()};
   if(!nxAccount.teamVersion)await fileOperation('readwrite',id,record);return record;
  }catch{return null;}
 }
 window.NexuraCloudFiles=Object.freeze({ensure,download,uploadToRecord});
})();
