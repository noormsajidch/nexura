(function(root){
'use strict';
const valid=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
const num=v=>valid(v)?Number(v):null;
function evaluate(staff,criterion,entries,asOf=new Date().toISOString().slice(0,10)){
 const category=criterion?.regularPromotion?.category;
 if(!['A','B'].includes(category))return null;
 const checks=[];
 const check=(label,actual,required,ok)=>checks.push({label,actual:actual??'Missing',required,status:actual==null?'Missing evidence':ok?'Met':'Not met'});
 const minimum=(label,v,min)=>{const x=num(v);check(label,x,min,x!==null&&x>=min);};
 const yes=(label,v)=>check(label,v==='yes'?'Yes':v==='no'?'No':null,'Yes',v==='yes');
 const records=entries.filter(e=>e.staff===staff.id&&e.kind==='period'&&e.verified==='yes'&&String(e.note||'').trim());
 const annual=y=>{const a=records.filter(e=>e.periodStart===y+'-01-01'&&e.cutoff===y+'-12-31'&&e.cutoff<=asOf);return a.length===1?a[0]:{};};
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
 return {checks,complete:checks.every(x=>x.status==='Met'),missing:checks.filter(x=>x.status!=='Met').map(x=>x.label+' — '+x.status)};
}
const api={evaluate};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NexuraPromotionEngine=api;
})(typeof window!=='undefined'?window:globalThis);
