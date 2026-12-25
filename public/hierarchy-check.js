/* Reporting levels can be skipped intentionally. Audit uses actual reporting links. */
(function(root){
'use strict';
const levels=['Sales Representative','Sales Manager','Senior Sales Manager','Area Manager'];
const active=s=>s&&!s.deletedAt&&!s.archivedAt;
function assignments(chosen){
 const selected=chosen.filter(Boolean);
 return selected.slice(0,-1).map((id,i)=>[id,selected[i+1]]);
}
function audit(staff){
 const map=new Map(staff.filter(active).map(s=>[s.id,s]));
 return [...map.values()].map(s=>{
  const chain=[],seen=new Set([s.id]);let next=s.manager,issue='';
  while(next){
   if(seen.has(next)){issue='Circular reporting chain';break;}
   seen.add(next);const parent=map.get(next);
   if(!parent){issue='Missing or inactive supervisor';break;}
   chain.push(parent);
   next=parent.manager;
  }
  const rank=levels.indexOf(s.designation);
  const missing=rank<0?[]:levels.slice(rank+1).filter(level=>!chain.some(p=>p.designation===level));
  return {staff:s,chain,missing,issue};
 });
}
function missingSelections(chosen){return levels.filter((_,i)=>!chosen[i]);}
const api=Object.freeze({levels,assignments,audit,missingSelections});
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NexuraHierarchy=api;
})(typeof window!=='undefined'?window:globalThis);
