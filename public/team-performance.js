/* Historical entries belong only to their selected staff member. Live policy/renewal credits follow the recorded channel. */
(function(root){
'use strict';
const keys=['fresh','renewal','nop'];
const present=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)>=0;
const zeros=()=>({fresh:0,renewal:0,nop:0});
const active=r=>r&&!r.deletedAt;
const date=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v||'')))return '';const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?v:'';};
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
  ...e,from:date(e.periodStart||e.date)||(e.kind==='baseline'&&!e.periodStart&&!e.date?'0001-01-01':''),to:date(e.cutoff||e.periodEnd||e.date),path:[e.staff],
  scope:e.performanceScope==='personal'?'personal':e.performanceScope==='team'?'team':staff.get(e.staff)?.designation==='Sales Representative'?'personal':'team',
  legacyScope:!e.performanceScope
 }));
 const events=new Map(),receipts=new Map();
 // New-business eligibility still requires an issued-policy business event.
 // The policy's current valid risk date and premium are authoritative for
 // corrections; the event supplies the original reporting channel and a
 // fallback amount for legacy records. One event per issued policy.
 const businessEvents=(db.events||[]).filter(e=>active(e)&&e.kind==='business').sort((a,b)=>Number(b.id==='business-'+b.policy)-Number(a.id==='business-'+a.policy)||String(a.id).localeCompare(String(b.id)));
 for(const e of businessEvents){
  const p=policies.get(e.policy),day=date(p?.risk)||date(e.risk);
  if(!p||p.performanceExcluded||!['issued','workflow','direct'].includes(p.source)||!present(e.amount)||!day)continue;
  const amount=present(p.premium)&&Number(p.premium)>0?Number(p.premium):Number(e.amount);
  if(!events.has(p.id))events.set(p.id,{id:p.id,staff:e.staff||p.staff,day,path:chain(e.staff||p.staff,e.channel||p.channel,p.hierarchySnapshot),values:{fresh:amount,nop:1},kind:'live',customer:p.customer});
 }
 for(const e of db.renewals||[]){
  const p=policies.get(e.policy),key=e.paymentId||e.id;
  if(!active(e)||!p||!key||!present(e.amount)||!date(e.date))continue;
  if(!receipts.has(key))receipts.set(key,{id:key,staff:e.staff||p.staff,day:e.date,path:chain(e.staff||p.staff,e.channel||p.channel,p.hierarchySnapshot),values:{renewal:Number(e.amount)},kind:'live'});
 }
 const credits=[...events.values(),...receipts.values()];
 const overlap=(a,b)=>a.from<=b.to&&b.from<=a.to;
 function calculate(id,{start='',end=''}={}){
  const direct=zeros(),inherited=zeros(),historical=zeros(),live=zeros(),warnings=new Set(),contributions=new Map(),lives=new Set(),creditedPolicyIds=new Set();
  const byMetric=Object.fromEntries(keys.map(k=>[k,[]]));
  const scoped=historic.filter(e=>e.staff===id);
  const intersects=e=>(!start||e.to>=start)&&(!end||e.from<=end);
  const whollyInside=e=>(!start||e.from>=start)&&(!end||e.to<=end);
  // Select authoritative coverage independently of the report window.
  // A partly overlapping historical total cannot be safely prorated, but
  // its covered live entries must stay excluded even in a narrow target.
  const validHistory=scoped.filter(e=>{
   if(!e.from||!e.to||e.from>e.to){warnings.add('Historical entry without a valid period: review '+(staff.get(e.staff)?.name||e.staff));return false;}
   if(intersects(e)&&e.legacyScope&&e.scope==='team')warnings.add('Legacy manager history treated as an inclusive team total on this profile only; edit Recorded figures if it is personal.');
   return true;
  });
  const usable=validHistory.filter(e=>{
   if(!intersects(e))return false;
   if(!whollyInside(e)){warnings.add('Partially overlapping historical period excluded; enter a matching period. Covered live business is not counted again.');return false;}
   return true;
  });
  const rows=validHistory.filter(e=>e.kind!=='adjustment').sort((a,b)=>(a.kind==='baseline'?0:1)-(b.kind==='baseline'?0:1)||a.from.localeCompare(b.from)||b.to.localeCompare(a.to));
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
   if(conflict){if(intersects(e)&&!(conflict.from<=e.from&&conflict.to>=e.to))warnings.add('Overlapping historical periods excluded to prevent double credit; review the dates.');continue;}
   byMetric[k].push(e);if(intersects(e)&&whollyInside(e))add(e.staff,k,Number(e[k]),'historical');
  }
  for(const e of usable.filter(e=>e.kind==='adjustment'))for(const k of keys){
   if(!present(e[k]))continue;
   // Adjustments are additional to the selected person's own recorded amounts only.
   add(e.staff,k,Number(e[k]),'historical');
  }
  for(const e of credits){
   if(!e.path.includes(id)||(start&&e.day<start)||(end&&e.day>end))continue;
   for(const k of keys)if(present(e.values[k])&&!byMetric[k].some(a=>covers(a,e)&&a.from<=e.day&&e.day<=a.to)){
    add(e.staff,k,e.values[k],'live');
    if(k==='nop'){creditedPolicyIds.add(e.id);if(e.customer)lives.add(e.customer);}
   }
  }
  // Non-additive evidence belongs to the beneficiary only. Never add percentages or inferred qualifications across the hierarchy.
  const evidence=usable.filter(e=>e.staff===id).sort((a,b)=>b.to.localeCompare(a.to));
  const fields=['persistency','renewalPersistency','juniorsPromotion','juniorsBasic','juniorsAnnual','distinctLives','productiveSR','affiliationMonths','inforceDistinct','newSR','fastPolicies','fastAdditionalPolicies'];
  const result={};
  for(const k of fields){const found=evidence.find(e=>present(e[k]));result[k]=found?Number(found[k]):null;}
  for(const k of keys){for(const b of [direct,inherited,historical,live])b[k]=round(b[k]);result[k]=round(direct[k]+inherited[k]);}
  return {...result,direct,inherited,historical,live,liveDistinctCustomers:lives.size,creditedPolicyIds:[...creditedPolicyIds],contributions:[...contributions].map(([staff,values])=>({staff,...Object.fromEntries(keys.map(k=>[k,round(values[k])]))})),warnings:[...warnings]};
 }
 // Pending submissions are a pipeline, never credited business. Calculate
 // by the current customer's reporting path (the path a new issue will use).
 // Exclude linked/posted payments even when separate D1 record collections
 // have refreshed at different times. NOP is distinct first-year cases,
 // not number of receipts or monthly/renewal installments.
 function buildPending(){
 const allPolicies=db.policies||[],allRenewals=db.renewals||[];
 const linkedPayments=new Set([...allPolicies,...allRenewals].map(r=>r?.paymentId).filter(Boolean));
 const normalized=v=>String(v??'').trim().toLowerCase().replace(/[\s-]/g,'');
 const policiesByCustomer=new Map();
 for(const p of allPolicies){if(!p?.customer)continue;const list=policiesByCustomer.get(p.customer)||[];list.push(p);policiesByCustomer.set(p.customer,list);}
 const pending=[];
 const seenPayments=new Set();
 for(const customer of db.customers||[]){
  const person=staff.get(customer?.staff);
  if(!active(customer)||!customer.id||person?.designation!=='Sales Representative'||person.archivedAt)continue;
  const path=ancestry(customer.staff);
  if(!path.length)continue;
  const rows=Array.isArray(customer.payments)?customer.payments:[];
  const existing=policiesByCustomer.get(customer.id)||[];
  const posted=p=>Boolean(p?.policyId||p?.postedAt||linkedPayments.has(p?.id));
  const aliases=p=>[p?.proposalId?'proposal:'+p.proposalId:'',normalized(p?.number)?'number:'+(p.numberType||'form')+':'+normalized(p.number):''].filter(Boolean);
  const settledAliases=new Set(rows.filter(p=>posted(p)&&(p.category==='first'||!p.category)).flatMap(aliases));
  for(const p of existing)if(normalized(p.number))settledAliases.add('number:policy:'+normalized(p.number));
  const candidates=rows.length?rows:(!existing.length&&!['Policy Records','Policy Issued'].includes(customer.stage)&&customer.submissionChecked&&present(customer.submissionAmount)&&date(customer.submissionDate)?[{id:'legacy-'+customer.id,amount:customer.submissionAmount,date:customer.submissionDate,category:'first'}]:[]);
  for(const p of candidates){
   if(!active(p)||!p.id||posted(p)||!present(p.amount)||Number(p.amount)<=0||!date(p.date)||seenPayments.has(p.id))continue;
   const category=p.category||'first';
   if(!['first','second','renewal'].includes(category))continue;
   const keys=aliases(p);
   if(category==='first'&&keys.some(k=>settledAliases.has(k)))continue;
   seenPayments.add(p.id);
   pending.push({staff:customer.staff,path,customer:customer.id,id:p.id,day:p.date,amount:Number(p.amount),category,keys});
  }
 }
 return pending;
 }
 let pendingCache;
 function pendingTotals(id,start,end){
  const direct=zeros(),inherited=zeros(),caseGroups=new Map();
  for(const p of (pendingCache??=buildPending())){
   if(!p.path.includes(id)||(start&&p.day<start)||(end&&p.day>end))continue;
   const bucket=p.staff===id?direct:inherited;
   if(p.category==='first'){
    bucket.fresh+=p.amount;
    // Merge matching proposal OR form/policy number within a client. Multiple
    // legitimate receipts count their amounts but only one prospective NOP.
    const key=p.customer+'|'+p.staff;
    const groups=caseGroups.get(key)||[];
    const aliases=new Set(p.keys.length?p.keys:['payment:'+p.id]);
    const matches=groups.filter(group=>[...aliases].some(k=>group.has(k)));
    for(const group of matches)for(const alias of group)aliases.add(alias);
    caseGroups.set(key,[...groups.filter(group=>!matches.includes(group)),aliases]);
   }else bucket.renewal+=p.amount;
  }
  for(const [key,groups] of caseGroups){const person=key.slice(key.lastIndexOf('|')+1);(person===id?direct:inherited).nop+=groups.length;}
  for(const bucket of [direct,inherited])for(const k of keys)bucket[k]=round(bucket[k]);
  return {direct,inherited,...Object.fromEntries(keys.map(k=>[k,round(direct[k]+inherited[k])]))};
 }
 function currentYear(id,asOf){
  if(!date(asOf))throw Error('A valid report date is required');
  const year=asOf.slice(0,4),start=year+'-01-01',end=asOf;
  const credited=calculate(id,{start,end}),submission=pendingTotals(id,start,end);
  const combined=Object.fromEntries(keys.map(k=>[k,round(credited[k]+submission[k])]));
  const policyNumbers=credited.creditedPolicyIds.map(key=>policies.get(key)?.number).filter(v=>v!==undefined&&v!==null&&String(v).trim()).map(String);
  return {year,start,end,credited,submission,combined,policyNumbers};
 }
 // All standard criteria and targets use the same date-scoped totals.
 function assess(id,rule,{asOf=''}={}){
  const checks=[],warnings=new Set();
  const metrics=['fresh','renewal','nop','persistency','juniorsPromotion','juniorsBasic','juniorsAnnual','affiliationMonths'];
  for(const [index,part] of [rule,...(rule.yearRules||[])].entries()){
   const start=part.start||'',end=part.end||'',period=start||end?(start||'Any start')+' – '+(end||'Any end'):'All recorded periods';
   const required=metrics.filter(k=>present(part[k])&&Number(part[k])>0);
   if(!required.length){if(index>0)warnings.add('Period without numeric requirements: '+period);continue;}
   const invalid=(start&&!date(start))||(end&&!date(end))||(start&&end&&start>end)||(asOf&&start&&start>asOf);
   if(invalid){warnings.add('Assessment period unavailable: '+period);for(const k of required)checks.push({metric:k,period,actual:null,required:Number(part[k]),status:'Needs evidence'});continue;}
   const a=calculate(id,{start,end:asOf&&(!end||end>asOf)?asOf:end});
   for(const warning of a.warnings)warnings.add(warning);
   for(const k of required){
    const actual=a[k],target=Number(part[k]),status=actual==null?'Needs evidence':actual>=target?(a.warnings.length?'Needs review':'Met'):'Outstanding';
    checks.push({metric:k,period,actual,required:target,status});
   }
  }
  return {checks,warnings:[...warnings],complete:checks.length>0&&!warnings.size&&checks.every(c=>c.status==='Met')};
 }
 return {calculate,assess,currentYear,members,snapshot,ancestry};
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NexuraTeamPerformance=api;
})(typeof window!=='undefined'?window:globalThis);
