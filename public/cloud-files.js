"use strict";
(function(){
 const chunk=256*1024;
 const active=()=>navigator.onLine&&!document.hidden&&!document.body.classList.contains('nx-session-locked');
 const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 async function call(id,method='GET',body,part){
  if(!active())throw Error('Session paused');
  const response=await fetch('/api/cloud/file?id='+encodeURIComponent(id)+(part===undefined?'':'&part='+part),{method,credentials:'same-origin',cache:'no-store',headers:{'X-Nexura-User':nxAccount.userId,'X-Nexura-Generation':String(nxAccount.generation||0),'Content-Type':method==='PUT'?'application/octet-stream':'application/json'},body:method==='POST'?JSON.stringify(body):body,signal:AbortSignal.timeout(30000)});
  if(!response.ok){const e=Error((method==='GET'&&part!==undefined?null:await response.json().catch(()=>null))?.error||'Cloud file request failed');e.status=response.status;throw e;}
  return method==='GET'&&part!==undefined?response.arrayBuffer():response.json();
 }
 const pending=new Map(),verified=new Set();
 async function retryCall(...args){
  for(let attempt=0;;attempt++){
   try{return await call(...args);}
   catch(error){if(!active()||attempt>=2||error.status&&error.status!==429&&error.status<500)throw error;await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));}
  }
 }
 async function ensure(id){
  if(!id||verified.has(id))return true;
  if(pending.has(id))return pending.get(id);
  const operation=(async()=>{
   try{
    try{const meta=await call(id);if(meta.ok){verified.add(id);return true;}}catch(e){if(e.status!==404)throw e;}
    const record=await fileOperation('readonly',id);
    if(!record?.blob)return false;
    const mime=await attachmentType(record.blob);if(!mime)return false;
    const hash=await digest(record.blob);
    const start=await call(id,'POST',{name:record.name,mime,size:record.blob.size,digest:hash});
    if(!start.ok)return false;
    if(start.complete){verified.add(id);return true;}
    for(let i=0;i<Math.ceil(record.blob.size/chunk);i++)await call(id,'PUT',record.blob.slice(i*chunk,(i+1)*chunk),i);
    const done=(await call(id,'POST',{finish:true})).ok===true;if(done)verified.add(id);return done;
   }catch{return false;}
  })();
  pending.set(id,operation);try{return await operation;}finally{pending.delete(id);}
 }
 async function uploadToRecord(file,collection,recordId,onProgress=()=>{},fid=crypto.randomUUID()){
  if(!active())throw Error('Online session required');
  const mime=await attachmentType(file);if(!mime)throw Error('Unsupported file type');
  const hash=await digest(file);
  const start=await retryCall(fid,'POST',{name:file.name,mime,size:file.size,digest:hash,collection,recordId});
  if(!start.ok)throw Error('Upload could not start');
  if(!start.complete){
   for(let offset=0;offset<file.size;offset+=chunk){
    const bytes=file.slice(offset,offset+chunk);
    await retryCall(fid,'PUT',bytes,Math.floor(offset/chunk));
    onProgress(Math.min(file.size,offset+chunk),file.size);
   }
  }
  if(!(await retryCall(fid,'POST',{finish:true})).ok)throw Error('Attachment could not be saved');
  verified.add(fid);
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
   return record;
  }catch{return null;}
 }
 window.NexuraCloudFiles=Object.freeze({ensure,download,uploadToRecord});
})();
