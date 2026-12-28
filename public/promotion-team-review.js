/* Admin-only, read-only team promotion figures and outstanding requirements. */
(()=>{
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=v=>Number(v).toLocaleString('en-PK',{maximumFractionDigits:2});
const fmt=(v,k)=>v==null?'Not recorded':typeof v==='number'?(k==='fresh'||k==='renewal'?'Rs. ':'')+amount(v):String(v);
const keys=['fresh','renewal','nop'];
const labels={fresh:'Fresh / FYP',renewal:'Renewal',nop:'Number of policies',persistency:'Persistency %',juniorsPromotion:'Junior promotions',juniorsBasic:'Junior basic quota',juniorsAnnual:'Junior annual quota',affiliationMonths:'Affiliation months'};
const panel=document.createElement('section');
panel.className='panel';panel.id='nx-team-review';panel.hidden=true;
document.querySelector('.layout').insertBefore(panel,document.querySelector('#nav'));
let selected='',start='',end='';
const allowed=()=>!document.body.classList.contains('nx-session-locked')&&['admin','super_admin'].includes(document.body.dataset.nxRole);
const option=(value,label,chosen)=>'<option value="'+esc(value)+'" '+(value===chosen?'selected':'')+'>'+esc(label)+'</option>';
const cell=v=>'<td>'+esc(v)+'</td>';
function table(headers,rows){return '<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(cell).join('')+'</tr>').join('')+'</tbody></table></div>';}
function checkRows(rule,staff,engine){
 // Official promotion engines deliberately require independent verified annual evidence.
 if(rule.regularPromotion||rule.fieldPromotion?.route){
  const entries=db.performanceEntries.filter(e=>!e.deletedAt),today=now();
  const result=window.NexuraPromotionEngine?.evaluate(staff,rule,entries,today);
  if(!result)return [['Official criteria','Not recorded','—','—','Review required']];
  const actual=result.checks.map(c=>[c.label,fmt(c.actual),fmt(c.required),typeof c.actual==='number'&&typeof c.required==='number'?amount(Math.max(0,c.required-c.actual)):'—',c.status]);
  const preview=window.NexuraPromotionEngine.preview(staff,rule,entries,today,y=>engine.calculate(staff.id,{start:y+'-01-01',end:y+'-12-31'}));
  const financial=preview.checks.filter(c=>/FYP|Renewal premium/i.test(c.label)&&!c.label.includes('threshold'));
  return [...actual,...financial.map(c=>['Live + historical progress · '+c.label,fmt(c.actual),fmt(c.required),typeof c.actual==='number'&&typeof c.required==='number'?amount(Math.max(0,c.required-c.actual)):'—','Provisional · verify annual evidence'])];
 }
 if(rule.fieldPromotion)return [['Official criteria','Not recorded','—','—','Manual verification required']];
 const rows=[];
 function period(r,label){
  const actual=engine.calculate(staff.id,{start:r.start||'',end:r.end||''});
  for(const [k,name] of Object.entries(labels)){
   const target=Number(r[k]);
   if(!Number.isFinite(target)||target<=0)continue;
   const v=actual[k];
   rows.push([label+name,fmt(v,k),fmt(target,k),v==null?'—':fmt(Math.max(0,target-v),k),v==null?'Needs evidence':v>=target?'Recorded threshold met':'Outstanding']);
  }
  if(actual.warnings.length)rows.push([label+'Data review',actual.warnings.join(' · '),'—','—','Review required']);
 }
 period(rule,rule.start||rule.end?(rule.start||'Any start')+' – '+(rule.end||'Any end')+' · ':'');
 for(const r of rule.yearRules||[])period(r,(r.start||'Any start')+' – '+(r.end||'Any end')+' · ');
 return rows.length?rows:[['No numeric requirement','—','—','—','Manual review required']];
}
function detail(staff,engine){
 const rules=(db.criteria||[]).filter(r=>(!r.deletedAt&&(!r.areaId||r.areaId===(typeof nxAreaForStaff==='function'?nxAreaForStaff(staff):'')))&&r.designation===staff.designation);
 const targets=(db.targets||[]).filter(r=>(!r.deletedAt&&(!r.areaId||r.areaId===(typeof nxAreaForStaff==='function'?nxAreaForStaff(staff):'')))&&(r.staff===staff.id||(!r.staff&&r.designation===staff.designation)));
 const title=esc(staff.name)+' ('+esc(staff.code)+')';
 const year=Number(now().slice(0,4));
 const annual=Array.from({length:4},(_,i)=>year-3+i).map(y=>{const a=engine.calculate(staff.id,{start:y+'-01-01',end:y+'-12-31'});return [String(y),fmt(a.fresh,'fresh'),fmt(a.renewal,'renewal'),fmt(a.nop,'nop'),a.warnings.length?'Review historical coverage':'Recorded'];});
 return '<details class="nx-staff-section"><summary>'+title+' — Criteria & targets ('+(rules.length+targets.length)+')</summary><h4>Recorded annual performance</h4>'+table(['Year','FYP','Renewal','NOP','Evidence'],annual)+
  [...rules.map(r=>[r,'Promotion']),...targets.map(r=>[r,'Target'])].map(([r,label])=>'<h4>'+esc(label+': '+(r.title||r.metric||'Untitled'))+'</h4>'+table(['Requirement','Recorded','Required','Remaining','Review'],checkRows(r,staff,engine))).join('')+
  (!rules.length&&!targets.length?'<p class="muted">No assigned promotion criteria or targets.</p>':'')+'</details>';
}
function draw(){
 if(panel.hidden)return;
 if(!allowed()){panel.hidden=true;panel.replaceChildren();return;}
 const engine=window.NexuraTeamPerformance.create(db);
 const people=(db.staff||[]).filter(s=>!s.deletedAt&&!s.archivedAt);
 const person=people.find(s=>s.id===selected);
 const invalid=start&&end&&start>end;
 panel.innerHTML='<div class="row"><h2>Promotion Review By Team</h2><button type="button" class="secondary" id="nx-team-close">Close</button></div><div class="grid"><label>Staff member<select id="nx-team-person">'+option('','Select staff member',selected)+people.map(s=>option(s.id,s.name+' ('+s.code+') — '+s.designation,selected)).join('')+'</select></label><label>From (optional)<input type="date" id="nx-team-start" value="'+esc(start)+'"></label><label>To (optional)<input type="date" id="nx-team-end" value="'+esc(end)+'"></label></div><div id="nx-team-figures"></div>';
 panel.querySelector('#nx-team-close').onclick=()=>{panel.hidden=true;};
 for(const [id,set] of [['person',v=>selected=v],['start',v=>start=v],['end',v=>end=v]])panel.querySelector('#nx-team-'+id).onchange=e=>{set(e.target.value);draw();};
 const host=panel.querySelector('#nx-team-figures');
 if(invalid){host.textContent='From date must not be after To date.';return;}
 if(!person){host.textContent='Select a staff member to review their own and reporting team performance.';return;}
 const period={start,end},total=engine.calculate(person.id,period);
 const team=engine.members(person.id).filter(s=>s.id!==person.id&&!s.archivedAt);
 const current=[person,...team];
 const row=(title,b)=>[title,...keys.map(k=>fmt(b[k],k))];
 const credited=total.contributions.map(c=>{const s=(db.staff||[]).find(r=>r.id===c.staff);return [s?s.name+' ('+s.code+')':'Former staff '+c.staff,s?.designation||'—',...keys.map(k=>fmt(c[k],k))];});
 host.innerHTML='<h3>'+esc(person.name)+' — '+esc(person.designation)+'</h3><p>'+team.length+' active reporting team members · '+esc(start||'All records')+(end?' through '+esc(end):'')+'</p>'+
  table(['Credit source','Fresh / FYP','Renewal','NOP'],[row('Direct recorded (may include team totals)',total.direct),row('Additional live credit from juniors',total.inherited),row('Combined credited performance',total),row('Of which own previous performance',total.historical),row('Of which live',total.live)])+
  '<p>Live policy customers not covered by historical totals: <strong>'+total.liveDistinctCustomers+'</strong> · Recorded persistency: <strong>'+esc(total.persistency==null?'Not recorded':total.persistency+'%')+'</strong></p>'+
  (total.warnings.length?'<p class="muted">'+esc(total.warnings.join(' · '))+'</p>':'')+
  '<h3>Credit breakdown for selected staff</h3>'+ (credited.length?table(['Origin','Designation','Fresh / FYP','Renewal','NOP'],credited):'<p>No credited records in this period.</p>')+
  '<p class="muted">Previous performance belongs only to the selected staff member. Live policy and renewal credits follow the recorded reporting channel; former team members may appear above.</p>'+
  '<h3>Current reporting hierarchy</h3>'+table(['Staff member','Designation','Reports to','Direct FYP','Team FYP total','Renewal total','NOP total'],current.map(s=>{const a=engine.calculate(s.id,period),m=(db.staff||[]).find(x=>x.id===s.manager);return [s.name+' ('+s.code+')',s.designation,m?.name||'—',fmt(a.direct.fresh,'fresh'),fmt(a.fresh,'fresh'),fmt(a.renewal,'renewal'),fmt(a.nop,'nop')];}))+
  '<p class="muted">Manager totals include live credit from juniors, but not their previous performance. Do not add hierarchy rows together.</p><h3>Detailed promotion and target requirements</h3><p class="muted">Uses each criterion’s own assessment period. Recorded financial totals are not a substitute for verified annual evidence or official eligibility.</p>'+
  current.map(s=>detail(s,engine)).join('');
}
window.NexuraOpenTeamReview=()=>{if(!allowed())return;panel.hidden=!panel.hidden;draw();if(!panel.hidden)panel.scrollIntoView({behavior:'smooth',block:'start'});};
})();
