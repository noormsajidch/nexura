/* Read-only performance roll-up. Each credit is counted once per beneficiary, never copied into the ledger. */
(function(root){
'use strict';
const keys=['fresh','renewal','nop'];
const present=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)>=0;
const zeros=()=>({fresh:0,renewal:0,nop:0});
const active=r=>r&&!r.deletedAt;
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?v:'';
const round=v=>Math.round(v*100)/100;
function create(db){
 const staff=new Map((db.staff||[]).filter(active).map(s=>[s.id,s]));
 const policies=new Map((db.policies||[]).filter(active).map(p=>[p.id,p]));
 function ancestry(id){
  const result=[],seen=new Set();
  while(id&&!seen.has(id)&&staff.has(id)){seen.add(id);result.push(id);id=staff.get(id).manager;}
  return result;
 }
 function snapshot(id){return ancestry(id).map(id=>{const s=staff.get(id);return {id:s.id,name:s.name,code:s.code,designation:s.designation};});}
 function chain(id,channel,legacy){
  if(!id)return [];
  const ids=Array.isArray(channel)?channel.map(x=>typeof x==='string'?x:x?.id).filter(Boolean):[];
  // A saved issuance channel is authoritative, including former supervisors.
  if(ids.includes(id)){const at=ids.indexOf(id),ordered=at===0?ids:ids.slice(0,at+1).reverse();return [...new Set(ordered)];}
  // Older issuance stored only names/codes; use the snapshot only when every code resolves uniquely.
  if(typeof legacy==='string'&&legacy){
   const codes=legacy.split(' / ').map(x=>x.match(/\(([^()]*)\)\s*$/)?.[1]);
   const mapped=codes.map(code=>{const matches=[...staff.values()].filter(s=>String(s.code)===code||(s.previousCodes||[]).some(c=>String(c.code)===code));return matches.length===1?matches[0].id:null;});
   if(mapped.length&&mapped[0]===id&&mapped.every(Boolean))return [...new Set(mapped)];
  }
  return ancestry(id);
 }
 function members(id){return [...staff.values()].filter(s=>ancestry(s.id).includes(id));}
 const historic=(db.performanceEntries||[]).filter(e=>active(e)&&staff.has(e.staff)&&['baseline','period','adjustment'].includes(e.kind)).map(e=>({
  ...e,from:date(e.periodStart||e.date),to:date(e.cutoff||e.periodEnd||e.date),path:chain(e.staff,e.performanceChannel),
  scope:e.performanceScope==='personal'?'personal':e.performanceScope==='team'?'team':staff.get(e.staff)?.designation==='Sales Representative'?'personal':'team',
  legacyScope:!e.performanceScope
 }));
 const events=new Map(),receipts=new Map();
 for(const e of db.events||[]){
  const p=policies.get(e.policy);
  if(!active(e)||e.kind!=='business'||!p||p.performanceExcluded||!['issued','workflow','direct'].includes(p.source)||!present(e.amount)||!date(e.risk||p.risk))continue;
  if(!events.has(p.id))events.set(p.id,{id:p.id,staff:e.staff||p.staff,day:date(e.risk||p.risk),path:chain(e.staff||p.staff,e.channel||p.channel,p.hierarchySnapshot),values:{fresh:Number(e.amount),nop:1},kind:'live',customer:p.customer});
 }
 for(const e of db.renewals||[]){
  const p=policies.get(e.policy),key=e.paymentId||e.id;
  if(!active(e)||!p||!key||!present(e.amount)||!date(e.date))continue;
  if(!receipts.has(key))receipts.set(key,{id:key,staff:e.staff||p.staff,day:e.date,path:chain(e.staff||p.staff,e.channel||p.channel,p.hierarchySnapshot),values:{renewal:Number(e.amount)},kind:'live'});
 }
 const credits=[...events.values(),...receipts.values()];
 const overlap=(a,b)=>a.from<=b.to&&b.from<=a.to;
 function calculate(id,{start='',end=''}={}){
  const direct=zeros(),inherited=zeros(),historical=zeros(),live=zeros(),warnings=new Set(),contributions=new Map(),lives=new Set();
  const byMetric=Object.fromEntries(keys.map(k=>[k,[]]));
  const scoped=historic.filter(e=>e.path.includes(id));
  const usable=scoped.filter(e=>{
   if(!e.from||!e.to||e.from>e.to){warnings.add('Historical entry without a valid period: review '+(staff.get(e.staff)?.name||e.staff));return false;}
   if((start&&e.to<start)||(end&&e.from>end))return false;
   if((start&&e.from<start)||(end&&e.to>end)){warnings.add('Partially overlapping historical period excluded; enter a matching period.');return false;}
   if(e.legacyScope&&e.scope==='team')warnings.add('Legacy manager history treated as an inclusive team total; edit Credit scope if it is personal.');
   return true;
  });
  // Most senior inclusive totals first, then baseline and dated periods. Overlap is never prorated.
  const rows=usable.filter(e=>e.kind!=='adjustment').sort((a,b)=>a.path.indexOf(id)-b.path.indexOf(id)||(a.kind==='baseline'?0:1)-(b.kind==='baseline'?0:1)||a.from.localeCompare(b.from)||b.to.localeCompare(a.to));
  function add(source,k,amount,kind){
   const bucket=source===id?direct:inherited;
   bucket[k]+=amount;(kind==='live'?live:historical)[k]+=amount;
   if(!contributions.has(source))contributions.set(source,zeros());
   contributions.get(source)[k]+=amount;
  }
  function covers(a,b){return a.staff===b.staff||(a.scope==='team'&&b.path.includes(a.staff));}
  for(const e of rows)for(const k of keys){
   if(!present(e[k]))continue;
   const conflict=byMetric[k].find(a=>covers(a,e)&&overlap(a,e));
   if(conflict){if(!(conflict.from<=e.from&&conflict.to>=e.to))warnings.add('Overlapping historical periods excluded to prevent double credit; review the dates.');continue;}
   byMetric[k].push(e);add(e.staff,k,Number(e[k]),'historical');
  }
  for(const e of usable.filter(e=>e.kind==='adjustment'))for(const k of keys){
   if(!present(e[k]))continue;
   // Adjustments are additional to the person's own recorded amounts. An ancestor's inclusive total may already contain them.
   if(byMetric[k].some(a=>a.staff!==e.staff&&covers(a,e)&&overlap(a,e))){warnings.add('Adjustment overlaps an inclusive supervisor total; review the scope.');continue;}
   add(e.staff,k,Number(e[k]),'historical');
  }
  for(const e of credits){
   if(!e.path.includes(id)||(start&&e.day<start)||(end&&e.day>end))continue;
   for(const k of keys)if(present(e.values[k])&&!byMetric[k].some(a=>covers(a,e)&&a.from<=e.day&&e.day<=a.to)){
    add(e.staff,k,e.values[k],'live');
    if(k==='nop'&&e.customer)lives.add(e.customer);
   }
  }
  // Non-additive evidence belongs to the beneficiary only. Never add percentages or inferred qualifications across the hierarchy.
  const evidence=usable.filter(e=>e.staff===id).sort((a,b)=>b.to.localeCompare(a.to));
  const fields=['persistency','renewalPersistency','juniorsPromotion','juniorsBasic','juniorsAnnual','distinctLives','productiveSR','affiliationMonths','inforceDistinct','newSR','fastPolicies','fastAdditionalPolicies'];
  const result={};
  for(const k of fields){const found=evidence.find(e=>present(e[k]));result[k]=found?Number(found[k]):null;}
  for(const k of keys){for(const b of [direct,inherited,historical,live])b[k]=round(b[k]);result[k]=round(direct[k]+inherited[k]);}
  return {...result,direct,inherited,historical,live,liveDistinctCustomers:lives.size,contributions:[...contributions].map(([staff,values])=>({staff,...Object.fromEntries(keys.map(k=>[k,round(values[k])]))})),warnings:[...warnings]};
 }
 return {calculate,members,snapshot,ancestry};
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NexuraTeamPerformance=api;
})(typeof window!=='undefined'?window:globalThis);
