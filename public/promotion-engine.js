(function(root){
'use strict';
const valid=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
const num=v=>valid(v)?Number(v):null;
function evaluate(staff,criterion,entries,asOf=new Date().toISOString().slice(0,10),recorded=null){
 entries=entries.filter(e=>!e.deletedAt);
 if(criterion?.fieldPromotion?.route)return evaluateUnified(staff,criterion,entries,asOf,recorded);
 const category=criterion?.regularPromotion?.category;
 if(!['A','B'].includes(category))return null;
 const checks=[];
 const check=(label,actual,required,ok)=>checks.push({label,actual:actual??'Missing',required,status:actual==null?'Missing evidence':ok?'Met':'Not met'});
 const minimum=(label,v,min)=>{const x=num(v);check(label,x,min,x!==null&&x>=min);};
 const yes=(label,v)=>check(label,v==='yes'?'Yes':v==='no'?'No':null,'Yes',v==='yes');
 const records=entries.filter(e=>e.staff===staff.id&&e.kind==='period'&&e.verified==='yes'&&String(e.note||'').trim());
 const annual=y=>{const a=records.filter(e=>e.periodStart===y+'-01-01'&&e.cutoff===y+'-12-31'&&e.cutoff<=asOf);const evidence=a.length===1?a[0]:{};return recorded?{...evidence,...recorded(y)}:evidence;};
 const a=annual(2024),b=annual(2025),c=annual(2026);
 check('Current designation',staff.designation,'Senior Sales Manager',staff.designation==='Senior Sales Manager');
 const education=staff.education;check('Education',education||null,'Matric or higher',['Matric','Intermediate','Bachelor','Master','Doctorate'].includes(education));
 yes('MMSC completed',staff.mmsc);
 const start=staff.ssmSince;check('SSM association start',start||null,'On or before 2024-01-01, continuous through 2026',!!start&&start<='2024-01-01'&&asOf>='2026-12-31');
 yes('Continuous SSM association confirmed',staff.ssmContinuous);
 minimum('2024 FYP',a.fresh,1500000);minimum('2025 FYP',b.fresh,1500000);minimum('2026 FYP',c.fresh,15977047);
 const values=[a.fresh,b.fresh,c.fresh];check('Confirmed combined FYP threshold',c.fypThreshold||null,'33190923 or 33190924',['33190923','33190924'].includes(c.fypThreshold));minimum('2024–2026 combined FYP',values.every(valid)?values.reduce((s,x)=>s+Number(x),0):null,Number(c.fypThreshold)||33190924);
 minimum('2025 second-year persistency %',b.persistency,75);minimum('2026 second-year persistency %',c.persistency,80);
 minimum('2026 renewal premium',c.renewal,4000000);minimum('2026 renewal persistency %',c.renewalPersistency,90);
 // Conservative comparison of both conflicting dated source requirements; no inferred historical hierarchy.
 const period=(v)=>v==='2025'?b:v==='2026'?c:{};
 check('Confirmed distinct-lives assessment year',c.livesYear||null,'2025 or 2026',['2025','2026'].includes(c.livesYear));
 check('Confirmed qualified-SM assessment year',c.smYear||null,'2025 or 2026',['2025','2026'].includes(c.smYear));
 minimum('Distinct lives in confirmed year',period(c.livesYear).distinctLives,category==='A'?325:250);
 minimum('Qualified SMs in confirmed year',period(c.smYear).juniorsPromotion,category==='A'?3:2);
 minimum('2026 verified productive SRs',c.productiveSR,category==='A'?25:20);
 yes('SR count excludes personal SR and uses confirmed annual quota (at least Rs. 250,000)',c.srQuotaVerified);
 yes('Salary Saving Plan condition verified or not applicable',c.salarySavingVerified);
 yes('Source discrepancies resolved and documented by authorized reviewer',c.sourceConfirmed);
 minimum('Pre-interview aggregate %',c.aggregate,50);
 minimum('Interview marks',c.interview,5);
 return {checks,complete:!recorded&&checks.every(x=>x.status==='Met'),missing:checks.filter(x=>x.status!=='Met').map(x=>x.label+' — '+x.status)};
}

function evaluateUnified(staff,criterion,entries,asOf,recorded){
 const route=criterion.fieldPromotion.route,checks=[];
 const check=(label,actual,required,ok)=>checks.push({label,actual:actual??'Missing',required,status:actual==null?'Missing evidence':ok?'Met':'Not met'});
 const min=(label,v,n)=>{const x=num(v);check(label,x,n,x!==null&&x>=n);};
 const yes=(label,v)=>check(label,v==='yes'?'Yes':v==='no'?'No':null,'Yes',v==='yes');
 const year=Number(String(asOf).slice(0,4))-(String(asOf).slice(5)==='12-31'?0:1),end=year+'-12-31';
 const annual=y=>{const rows=entries.filter(e=>e.staff===staff.id&&e.kind==='period'&&e.verified==='yes'&&String(e.note||'').trim()&&e.periodStart===y+'-01-01'&&e.cutoff===y+'-12-31'&&e.cutoff<=asOf);const evidence=rows.length===1?rows[0]:{};return recorded?{...evidence,...recorded(y)}:evidence;};
 const a=annual(year-2),b=annual(year-1),c=annual(year);
 check('Current designation',staff.designation,criterion.designation,staff.designation===criterion.designation);
 const am=route.startsWith('am-'),fast=route.startsWith('fast-'),sm=route.endsWith('sm-ssm');
 const since=staff.cadreSince||(am?staff.ssmSince:'');
 const cutoff=new Date(end+'T00:00:00Z');cutoff.setUTCDate(cutoff.getUTCDate()+1);
 if(fast)cutoff.setUTCDate(cutoff.getUTCDate()-90);else cutoff.setUTCFullYear(cutoff.getUTCFullYear()-(am?3:2));
 check('Current cadre association start',since||null,cutoff.toISOString().slice(0,10),!!since&&since<=cutoff.toISOString().slice(0,10));
 yes('Continuous current cadre verified',staff.cadreContinuous||(am?staff.ssmContinuous:''));
 if(am){
  const q=[a.amQuota,b.amQuota,c.amQuota],f=[a.fresh,b.fresh,c.fresh];
  const quotaOk=q.every(x=>valid(x)&&Number(x)>0);
  check('Three annual A-category AM quotas',quotaOk?q.join(' / '):null,'Verified positive quotas for each assessment year',quotaOk);
  if(quotaOk){min('Three-year combined FYP',f.every(valid)?f.reduce((n,x)=>n+Number(x),0):null,Math.ceil(q.reduce((n,x)=>n+Number(x),0)*65/100));min('Latest assessment year FYP',c.fresh,Math.ceil(Number(q[2])*75/100));}
  min('Previous second-year persistency',b.persistency,75);min('Latest second-year persistency',c.persistency,80);min('Renewal persistency',c.renewalPersistency,90);min('Renewal premium',c.renewal,4000000);
  const A=route==='am-a';min('Distinct lives',c.distinctLives,A?325:250);min('Qualified SMs',c.juniorsPromotion,A?3:2);min('Productive SRs',c.productiveSR,A?25:20);
  yes('Productive SR quota/exclusions verified',c.srQuotaVerified);yes('MMSC completed',staff.mmsc);
  check('Education',staff.education||null,'Matric or higher',['Matric','Intermediate','Bachelor','Master','Doctorate'].includes(staff.education));
  min('Pre-interview aggregate',c.aggregate,50);min('Interview marks',c.interview,5);yes('Salary Saving condition verified / not applicable',c.salarySavingVerified);yes('Applicable circular and assessment periods confirmed',c.sourceConfirmed);
 }else{
  const quota=sm?1500000:800000;
  if(fast){min('FYP',c.fresh,quota*(sm?3:2));if(c.sypApplicable==='no')yes('SYP exemption verified',c.sourceConfirmed);else{yes('SYP applicability confirmed',c.sypApplicable);min('Second-year persistency',c.persistency,75);}
   min('New eligible policies on distinct lives',c.fastPolicies,15);
   if(sm){min('Separate policy requirement',c.fastAdditionalPolicies,30);yes('Recruitment route verified (two eligible SRs or two external SMs)',c.recruitmentVerified);}else min('New SR recruits',c.newSR,2);
   yes('FC/MOSC completed or permitted training window verified',c.trainingVerified);yes('Applicable fast-track circular confirmed',c.sourceConfirmed);
  }else{
   const direct=[b.fresh,c.fresh].every(x=>valid(x)&&Number(x)>=quota);
   const alternativeQuota=sm?(c.alternativeQuota==='SM'?800000:c.alternativeQuota==='SSM'?1500000:null):quota;
   const vals=[a.fresh,b.fresh,c.fresh],alt=alternativeQuota!==null&&vals.every(x=>valid(x)&&Number(x)>=alternativeQuota*.75)&&vals.filter(x=>Number(x)>=alternativeQuota).length>=2;
   check('Annual FYP alternative routes',direct||alt?'Satisfied':(vals.every(valid)&&alternativeQuota!==null?'Insufficient':null),'Two full years OR two of three full and all three ≥75%',direct||alt);
   min('Previous second-year persistency',b.persistency,75);min('Latest second-year persistency',c.persistency,75);
   if(sm){min('Qualified SRs',c.juniorsPromotion,1);check('Education',staff.education||null,'Matric or higher',['Matric','Intermediate','Bachelor','Master','Doctorate'].includes(staff.education));}else{min('In-force policies on distinct lives',c.inforceDistinct,20);min('New SR recruits',c.newSR,2);}
   yes('FC and MOSC completed',staff.fcMosc);yes('Applicable regular circular confirmed',c.sourceConfirmed);
  }
 }
 return {checks,complete:!recorded&&checks.every(x=>x.status==='Met'),missing:checks.filter(x=>x.status!=='Met').map(x=>x.label+' — '+x.status)};
}

function preview(staff,criterion,entries,asOf,calculate){return evaluate(staff,criterion,entries,asOf,y=>{const a=calculate(y);return {fresh:a.fresh,renewal:a.renewal};});}
const api={evaluate,preview};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NexuraPromotionEngine=api;
})(typeof window!=='undefined'?window:globalThis);
