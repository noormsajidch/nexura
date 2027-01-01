(()=>{'use strict';
const allowed=()=>!document.body.classList.contains('nx-session-locked')&&document.body.dataset.nxRole!=='viewer';
const initials=n=>String(n||'').trim().split(/\s+/).filter(Boolean).slice(0,3).map(w=>Array.from(w)[0]).join('').toUpperCase()||'?';
const codes=s=>Array.isArray(s.previousCodes)?s.previousCodes:[];
function syncPreviousCodes(s){
 if(!s?.id)return;
 for(const c of codes(s)){
  if(!c.expiryDate||!/^\d{4}-\d{2}-\d{2}$/.test(c.expiryDate))continue;
  const date=new Date(c.expiryDate+'T12:00:00Z');if(!Number.isFinite(date.getTime()))continue;
  date.setUTCDate(date.getUTCDate()-7);
  for(const [suffix,due,title] of [['warning',date.toISOString().slice(0,10),'Previous code expiry in 7 days'],['due',c.expiryDate,'Previous code expiry']]){
   const key='previous-code-'+s.id+'-'+c.id+'-'+suffix;
   const task=db.tasks.find(t=>t.autoKey===key||t.id===key);
   const fields={title:title+' · '+s.name+' ('+c.code+')',due,reminder:due+'T09:00',staff:s.id,autoKey:key,note:'Previous '+c.designation+' code. Verify whether renewal is required.'};
   if(task){if(task.due!==due){Object.assign(task,fields);task.status='Planned';delete task.completedAt;}else Object.assign(task,fields);}
   else if(due>=now()){db.tasks.push({id:id(),...fields,status:'Planned',createdAt:new Date().toISOString()});save(db.tasks.at(-1).id);}
  }
 }
 save();
}
function codeForm(staffId,key=''){
 const s=get('staff',staffId);if(!s||!allowed())return;const old=codes(s).find(c=>c.id===key)||{};
 modal(key?'Edit Previous Code':'Add Previous Code',select('designation','Designation',[...new Set([...designations,'Sales Officer',old.designation].filter(Boolean))].map(x=>option(x,x)).join(''))+field('code','Code No.','text','required')+field('appointment','Join / Appointment Date','date','required')+field('expiryDate','Code Expiry Date','date'),d=>{
  if(!allowed())return false;d.code=d.code.trim();if(!d.code||d.code===String(s.code)||codes(s).some(c=>c.id!==key&&c.code===d.code)){alert('Enter a unique previous code for this staff member.');return false;}
  if(d.expiryDate&&d.expiryDate<d.appointment){alert('Expiry cannot precede appointment.');return false;}
  const next={...old,...d,id:old.id||id()},before=s.previousCodes;
  s.previousCodes=key?codes(s).map(c=>c.id===key?next:c):[...codes(s),next];
  if(!save()){s.previousCodes=before;return false;}
  syncPreviousCodes(s);return true;
 });
 for(const k of ['designation','code','appointment','expiryDate'])if(old[k])$('#editForm').elements[k].value=old[k];
}

// Shared current-year panel for Profile, View Performance and the SR's own
// Dashboard. Keep pending pipeline clearly separate from official credit.
function currentYearMarkup(s,engine=window.NexuraTeamPerformance.create(db),asOf=now()){
 const summary=engine.currentYear(s.id,asOf),{credited,submission,combined}=summary;
 const business=v=>Number(v.fresh)+Number(v.renewal);
 const card=(title,v,kind)=>'<article class="nx-ytd-card '+kind+'"><h4>'+esc(title)+'</h4><dl>'+
  [['Fresh / FYP',money(v.fresh)],['Renewal',money(v.renewal)],['Total premium',money(business(v))],['Number of policies (NOP)',v.nop]].map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl></article>';
 const team=s.designation!=='Sales Representative';
 return '<section class="nx-ytd-performance"><h3>Current Year Business Performance — '+esc(summary.year)+'</h3><p class="muted">01 Jan '+esc(summary.year)+' to '+esc(nxDateDisplay(summary.end))+'</p>'+
  '<div class="nx-ytd-grid">'+card('Credited business',credited,'nx-ytd-credit')+card('Pending submissions',submission,'nx-ytd-pending')+card('Credited + submissions',combined,'nx-ytd-combined')+'</div>'+
  '<p class="muted">Pending first-year cases add prospective NOP only; renewals add premium but no NOP. Combined figures are a pipeline preview, not promotion or target credit. Posted submissions are not counted twice.</p>'+
  (team?'<h4>Additional team contribution</h4>'+table(['Metric','Credited team','Pending team','Combined team'],[
   ['Fresh / FYP',money(credited.inherited.fresh),money(submission.inherited.fresh),money(credited.inherited.fresh+submission.inherited.fresh)],
   ['Renewal',money(credited.inherited.renewal),money(submission.inherited.renewal),money(credited.inherited.renewal+submission.inherited.renewal)],
   ['NOP',credited.inherited.nop,submission.inherited.nop,credited.inherited.nop+submission.inherited.nop]
  ],row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>')+'<p class="muted">Credited figures follow recorded issuance channels; pending submissions follow the current reporting team. Inclusive historical totals recorded on this profile are included in credited business, not added to team credit twice.</p>':'')+
  (summary.policyNumbers.length?'<details class="nx-staff-section"><summary>Credited live policy numbers ('+summary.policyNumbers.length+')</summary><div class="nx-profile-history nx-ytd-policy-numbers">'+summary.policyNumbers.map(number=>'<span>'+esc(number)+'</span>').join('')+'</div><p class="muted">Only visible policy numbers contributing to current-year live NOP; historical aggregate NOP has no individual policy numbers.</p></details>':'')+
  (credited.warnings.length?'<p class="muted">'+esc(credited.warnings.join(' · '))+'</p>':'')+'</section>';
}
function currentYearTeamMarkup(s,engine=window.NexuraTeamPerformance.create(db),asOf=now()){
 if(s.designation==='Sales Representative')return '';
 const reps=engine.members(s.id).filter(person=>person.id!==s.id&&person.designation==='Sales Representative'&&!person.archivedAt);
 if(!reps.length)return '';
 const totals=Array(9).fill(0);
 const records=reps.map(person=>{
  const {credited,submission,combined}=engine.currentYear(person.id,asOf);
  const vals=[credited.fresh,submission.fresh,combined.fresh,credited.renewal,submission.renewal,combined.renewal,credited.nop,submission.nop,combined.nop];
  vals.forEach((v,index)=>totals[index]+=v);
  return {label:person.name+' ('+(person.code||'—')+')',values:vals};
 });
 const row=r=>'<tr'+(r.total?' class="nx-ytd-total"':'')+'><td>'+esc(r.label)+'</td>'+r.values.map((v,index)=>'<td>'+esc(index<6?money(v):v)+'</td>').join('')+'</tr>';
 return '<details class="nx-staff-section nx-ytd-team"><summary>Current Year Performance by Downline SR ('+reps.length+')</summary>'+
  '<p class="muted">Individual SR profile figures and their sum. Historical totals belong to their own profiles; the manager’s credited total above remains authoritative (transfers and inclusive baselines can differ).</p>'+
  table(['SR / code','Credited FYP','Pending FYP','Combined FYP','Credited renewal','Pending renewal','Combined renewal','Credited NOP','Submission NOP','Total NOP'],[...records,{label:'Downline SR profile totals',values:totals,total:true}],row)+'</details>';
}
let returnStaff='',returnSection='';
function child(i,section,fn){returnStaff=i;returnSection=section;fn();if(!document.querySelector('#editForm')&&!document.querySelector('#modalBody #closeModal')){returnStaff='';returnSection='';}}
function returnToStaff(){if(!returnStaff)return false;const i=returnStaff,section=returnSection;returnStaff='';returnSection='';if(document.body.classList.contains('nx-session-locked')||!get('staff',i))return false;open(i,section);return true;}
function open(i,activeSection=''){
 const s=get('staff',i);if(!s)return;if(document.body.dataset.nxRole==='staff'){alert('Unauthorized: use My Performance on Dashboard.');return;}const body=$('#modalBody');
 const q=staffQualification(s),performanceEngine=window.NexuraTeamPerformance.create(db),safe=x=>esc(x||'—'),line=(label,value)=>'<div><small>'+esc(label)+'</small><strong>'+safe(value)+'</strong></div>';
 const btn=(label,action,key='')=>'<button type="button" class="secondary small" data-sp-action="'+action+'" data-sp-key="'+esc(key)+'">'+label+'</button>';
 body.innerHTML='' + nxCloseMarkup + '<h2>Staff Profile</h2><div class="nx-staff-hero"><div class="nx-staff-avatar">'+esc(initials(s.name))+'</div><h2>'+safe(s.name)+'</h2><p>'+safe(s.phone)+'</p><p>'+safe(s.address)+'</p><strong>'+safe(s.designation)+'</strong></div><div class="nx-staff-identifiers">'+line('Code No.',s.code)+line('Registration / National ID',s.nationalId)+line('Appointment / association',s.appointment||s.cadreSince)+line('Code expiry',s.expiryDate)+'</div><div class="nx-profile-primary-actions">'+btn('Edit Staff','edit')+btn('View Performance','performance')+'<div id="nx-staff-add"></div></div><section class="nx-staff-section">'+currentYearMarkup(s,performanceEngine)+currentYearTeamMarkup(s,performanceEngine)+'<details class="nx-staff-section"><summary>All Recorded Performance (all years)</summary><div class="nx-staff-identifiers">'+line('Fresh / FYP',money(q.ach.fresh))+line('Renewal',money(q.ach.renewal))+line('Policies',String(q.ach.nop))+'</div><div class="nx-staff-identifiers">'+line('Direct recorded FYP',money(q.ach.direct.fresh))+line('Additional team FYP',money(q.ach.inherited.fresh))+line('Direct recorded NOP',String(q.ach.direct.nop))+line('Additional team NOP',String(q.ach.inherited.nop))+line('Direct recorded renewal',money(q.ach.direct.renewal))+line('Additional team renewal',money(q.ach.inherited.renewal))+'</div><p class="muted">Previous performance is credited to this profile only. Team credit comes from live policy and renewal records; overlapping historical totals are not duplicated.</p></details>'+(q.ach.warnings.length?'<p class="muted">'+esc(q.ach.warnings.join(' · '))+'</p>':'')+'<p>Promotion: '+(q.promotion.map(c=>tickHTML(c,false)+' '+esc(c.title)).join(', ')||'Not yet verified')+'</p><p>Targets: '+(q.targets.map(t=>tickHTML(t,true)+' '+esc(t.title)).join(', ')||'Not yet verified')+'</p></section><div id="nx-linked-staff-records"></div>';
 body.querySelector('.nx-staff-identifiers').insertAdjacentHTML('afterend',nxReportingChannelMarkup(s));
 body.insertAdjacentHTML('beforeend',window.NexuraCustomFields?.display('staff',s)||'');
 const actionsBar=body.querySelector('#nx-staff-add');
 const editStaff=body.querySelector('[data-sp-action=edit]');
 if(editStaff)editStaff.hidden=!nxCanManageTeam()||window.NexuraTeamAccess?.staffId===i;
 if(nxCanManageTeam()&&window.NexuraTeamAccess?.staffId!==i){
  const remove=document.createElement('button');remove.type='button';remove.className='danger';
  remove.textContent=s.archivedAt?'Restore staff':'Archive staff';
  remove.onclick=async()=>{
   if(!nxCanManageTeam())return;
   if(!s.archivedAt&&!await nxSafeDelete('staff',s,'Archive this staff member? Their business history and records will be retained.'))return;
   update('staff',i,{archivedAt:s.archivedAt?'':new Date().toISOString()});closeModal();render();
  };
  actionsBar.before(remove);
 }
 const registration=nxDuplicateKey('staff',s);
 if(registration&&db.staff.some(other=>other.id!==i&&!other.deletedAt&&nxDuplicateKey('staff',other)===registration)){
  const warning=document.createElement('p');warning.setAttribute('role','status');
  warning.textContent='This registration number is also used by another staff record. Review the number before issuing new records.';
  body.querySelector('.nx-staff-identifiers').after(warning);
 }
 const host=$('#nx-linked-staff-records');
 if(s.designation!=='Sales Representative'){
  const team=performanceEngine.members(i).filter(person=>person.id!==i&&!person.archivedAt);
  if(team.length){const detail=document.createElement('details');detail.className='nx-staff-section';detail.innerHTML='<summary>All Years — Performance by Team ('+team.length+')</summary>'+table(['Staff / code','Fresh / FYP','Renewal','Policies'],team,person=>{const a=performanceEngine.calculate(person.id);return '<tr><td>'+esc(person.name+' ('+person.code+')')+'</td><td>'+money(a.fresh)+'</td><td>'+money(a.renewal)+'</td><td>'+esc(a.nop)+'</td></tr>';});host.before(detail);}
 }

 const groups=[];
 function group(title,rows,describe,action){groups.push({title,rows:nxRecentRecords(rows),describe,action});}
 group('Previous Codes',codes(s),c=>[c.designation,c.code,c.appointment,c.expiryDate].filter(Boolean).join(' · '),c=>codeForm(i,c.id));
 group('Previous Performance / Opening Balance',db.performanceEntries.filter(e=>e.staff===i&&!e.deletedAt),e=>[e.kind,e.performanceScope==='personal'?'Personal — this profile':e.performanceScope==='team'?'Inclusive team — this profile':'Legacy scope — this profile',e.periodStart,e.cutoff,money(e.fresh),money(e.renewal),'NOP '+(e.nop||'0')].filter(Boolean).join(' · '),()=>{});
 const linked=(collection,title,filter,describe)=>group(title,(db[collection]||[]).filter(r=>!r.deletedAt&&filter(r)),describe,r=>window.NexuraGlobalSearch.go(collection,r.id));
 linked('tasks','To-Do’s / Diary / Tasks',r=>r.staff===i,r=>[r.title,r.due,r.status].filter(Boolean).join(' · '));
 linked('staff','Reporting Team / Hierarchy',r=>r.manager===i||r.id===s.manager,r=>[r.name,r.code,r.designation].filter(Boolean).join(' · '));
 linked('targets','Targets',r=>nxCriterionApplies(r,s)&&(r.staff===i||(!r.staff&&r.designation===s.designation)),r=>[r.title,r.metric,r.value,r.achieved].filter(Boolean).join(' · '));
 linked('customers','Customers / Clients',r=>r.staff===i||descendants(i).has(r.staff),r=>[r.name,r.stage,r.phone].filter(Boolean).join(' · '));
 linked('customers','Pinned Customers',r=>pinnedStaffIds(r).includes(i),r=>[r.name,r.stage,r.phone].filter(Boolean).join(' · '));
 linked('customers','Linked Submissions',r=>r.staff===i&&r.submissionChecked,r=>[r.name,r.submissionDate,money(r.submissionAmount),db.policies.some(p=>p.customer===r.id)?'Issued':'Pending'].join(' · '));
 linked('policies','Policies',r=>r.staff===i,r=>[clientName(r.customer),r.number,r.due].filter(Boolean).join(' · '));
 linked('transactions','Finance Transactions',r=>r.personId===i&&r.personType==='Staff',r=>[r.date,r.type,money(r.amount)].join(' · '));
 linked('files','File Records',r=>r.staff===i||db.movements.some(m=>m.file===r.id&&m.staff===i),r=>[r.number,r.title,r.status].filter(Boolean).join(' · '));
 linked('customLists','Custom Lists',r=>r.staff===i&&!r.archivedAt,r=>r.title);
 const criteria=(db.criteria||[]).filter(c=>nxCriterionApplies(c,s)&&c.designation===s.designation);
 group('Promotion Criteria / Qualification Status',criteria,c=>c.title,c=>window.NexuraGlobalSearch.go('criteria',c.id));
 const actions={'To-Do’s / Diary / Tasks':[['+ Add Task',()=>{taskForm();const f=$('#editForm');if(f?.elements.staff)f.elements.staff.value=i;}]],'Customers / Clients':[['+ Add Customer',()=>customerForm('',null,i)]],'Finance Transactions':[['+ Credit',()=>transactionForm('Credit',i)],['− Debit',()=>transactionForm('Debit',i)]],'File Records':[['+ Add File',()=>{fileForm();const f=$('#editForm');if(f?.elements.staff)f.elements.staff.value=i;}]],'Custom Lists':[['+ Add List',()=>{window.NexuraOfficeTools.newListForStaff(i);}]]};
 actions['Staff / Team']=[['Edit Performance Details',()=>staffForm(i,true)],['Add Previous Code',()=>codeForm(i)]];
 if(allowed())nxProfileAdd($('#nx-staff-add'),Object.entries(actions).map(([title,entries])=>[title,entries.map(([label,fn])=>[label,()=>child(i,title,fn)])]));
 function draw(){
 host.replaceChildren();
 groups.filter(g=>g.rows.length).forEach(g=>{
  const d=document.createElement('details');d.className='nx-staff-section';d.open=g.title===activeSection;
  const summary=document.createElement('summary');summary.textContent=g.title+' ('+g.rows.length+')';d.append(summary);
  if(['Previous Codes','Previous Performance / Opening Balance'].includes(g.title)){const detailed=document.createElement('div');detailed.innerHTML=nxFullRecordTable(g.title==='Previous Codes'?'previousCodes':'performanceEntries',g.rows);d.append(detailed);if(g.title==='Previous Performance / Opening Balance'){host.append(d);return;}}
  const records=nxProfileRecords(d,g.rows.length);
  for(const r of g.rows){
   const row=document.createElement('div');row.className='nx-staff-linked-row';const text=document.createElement('span');text.textContent=g.describe(r)||'—';const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=g.title==='Targets'&&!nxCanEditTarget(r)||g.title==='Promotion Criteria / Qualification Status'&&!nxCanEditCriterion(r)?'View':'View / Edit';b.onclick=()=>child(i,g.title,()=>{if(g.title==='To-Do’s / Diary / Tasks')taskView(r.id);else if(g.title==='Customers / Clients'||g.title==='Linked Submissions'||g.title==='Pinned Customers')clientProfile(r.id);else if(g.title==='File Records')fileForm(r.id);else if(g.title==='Finance Transactions')window.NexuraGlobalSearch.viewRecord('transactions',r.id);else if(g.title==='Custom Lists')window.NexuraOfficeTools.openListInProfile(r.id);else if(g.title==='Policies'){if(get('customers',r.customer))clientProfile(r.customer);else window.NexuraGlobalSearch.viewRecord('policies',r.id);}else if(g.title==='Targets')criterionForm(true,r.id);else if(g.title==='Promotion Criteria / Qualification Status')criterionForm(false,r.id);else if(g.title==='Reporting Team / Hierarchy')staffProfile(r.id);else g.action(r);});row.append(text,b);records.append(row);
   if(g.title==='Promotion Criteria / Qualification Status'){
    const result=(r.regularPromotion||r.fieldPromotion?.route)?window.NexuraPromotionEngine?.evaluate(s,r,db.performanceEntries||[]):null;
    if(result){const detail=document.createElement('details');const h=document.createElement('summary');h.textContent=result.complete?'Recorded criteria met':'Review required';detail.append(h);const list=document.createElement('ul');for(const c of result.checks){const li=document.createElement('li');li.textContent=c.label+': '+c.actual+' / '+c.required+' — '+c.status;list.append(li);}detail.append(list);records.append(detail);}
   }
  }
  host.append(d);
 });
 if(!s.deletedAt&&!s.archivedAt||s.attachmentId||s.personalNote){const d=document.createElement('details');d.className='nx-staff-section';d.innerHTML='<summary>Attachments & Personal Note</summary><p>'+safe(s.attachmentName||s.attachment||'No attachment')+'</p><p>'+safe(s.personalNote)+'</p>'+(s.attachmentId?'<div class="row start">'+(nxAccount.teamVersion?['preview','download','share']:['preview','download','share','delete']).map(a=>'<button class="secondary small" data-file-action="'+a+'">'+a+'</button>').join('')+'</div>':'');if(!s.deletedAt&&!s.archivedAt){const button=document.createElement('button');button.type='button';button.className='secondary small';button.textContent='Add / Replace Attachment';button.onclick=()=>child(i,'Attachments & Personal Note',()=>nxRecordAttachmentForm('staff',i));d.append(button);}host.append(d);attachFileButtons('staff',i);}
 }
 draw();body.querySelector('#closeModal').onclick=closeModal;
 body.querySelectorAll('[data-sp-action]').forEach(b=>b.onclick=()=>{if(b.dataset.spAction==='performance'){child(i,'',()=>openPerformance(i));return;}if(!allowed())return;switch(b.dataset.spAction){case'edit':child(i,'',()=>staffForm(i));break;case'details':child(i,'',()=>staffForm(i,true));break;case'code':child(i,'Previous Codes',()=>codeForm(i));break;}});
 $('#modal').classList.remove('hidden');
}
// A focused, read-only review, calculated from the same engine used by staff
// profiles, promotion review and targets. No separate or cached totals.
function openPerformance(i){
 const s=get('staff',i),role=document.body.dataset.nxRole;
 if(!s||s.deletedAt||document.body.classList.contains('nx-session-locked')||role==='staff'){alert('Unauthorized: use My Performance on Dashboard.');return;}
 const ach=staffQualification(s).ach,engine=window.NexuraTeamPerformance.create(db),body=$('#modalBody');
 const metrics=[['Fresh / FYP',money(ach.fresh),money(ach.direct.fresh),money(ach.inherited.fresh)],['Renewal',money(ach.renewal),money(ach.direct.renewal),money(ach.inherited.renewal)],['Number of policies',ach.nop,ach.direct.nop,ach.inherited.nop]];
 const row=values=>'<tr>'+values.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>';
 const team=engine.members(i).filter(person=>person.id!==i&&!person.archivedAt);
 const ownRules=(db.criteria||[]).filter(rule=>nxCriterionApplies(rule,s)&&rule.designation===s.designation);
 const ownTargets=(db.targets||[]).filter(rule=>nxCriterionApplies(rule,s)&&(rule.staff===i||!rule.staff&&rule.designation===s.designation));
 function reviewRows(rules,isTarget){
  return rules.map(rule=>{
   const detailed=!isTarget&&(rule.regularPromotion||rule.fieldPromotion?.route)?window.NexuraPromotionEngine?.evaluate(s,rule,db.performanceEntries||[]):null;
   const assessment=engine.assess(i,rule,{asOf:now()});
   const label={fresh:'FYP',renewal:'Renewal',nop:'NOP',persistency:'Persistency %',juniorsPromotion:'Junior promotions',juniorsBasic:'Junior basic quota',juniorsAnnual:'Junior annual quota',affiliationMonths:'Affiliation months'};
   const format=(k,v)=>v==null?'Not verified':['fresh','renewal'].includes(k)?money(v):String(v);
   const figures=assessment.checks.map(c=>c.period+' · '+label[c.metric]+': '+format(c.metric,c.actual)+' / '+format(c.metric,c.required)+' — '+c.status);
   figures.push(...assessment.warnings);

   if(detailed){
    figures.push('Verified promotion evidence:',...detailed.checks.map(check=>check.label+': '+check.actual+' / '+check.required+' — '+check.status));
    const preview=window.NexuraPromotionEngine.preview(s,rule,db.performanceEntries||[],now(),year=>engine.calculate(i,{start:year+'-01-01',end:year+'-12-31'}));
    if(preview)figures.push('Live financial preview (not official qualification):',...preview.checks.filter(check=>/FYP|renewal premium/i.test(check.label)).map(check=>check.label+': '+check.actual+' / '+check.required+' — '+check.status));
   }
   const met=detailed?detailed.complete:!rule.regularPromotion&&!rule.fieldPromotion&&assessment.complete;
   return [rule.title||'Untitled',[rule.start,rule.end].filter(Boolean).join(' — ')||'All recorded periods',figures.join('\n')||'Review applicable requirements',met?'Met':'Not yet verified / outstanding'];
  });
 }
 body.innerHTML=nxCloseMarkup+'<div class="nx-performance-review"><h2>Performance — '+esc(s.name)+'</h2><p>'+esc(s.code)+' · '+esc(s.designation)+'</p>'+
  '<div class="nx-profile-primary-actions"><button type="button" class="secondary" id="nx-performance-profile">Profile</button></div>'+
  currentYearMarkup(s,engine)+currentYearTeamMarkup(s,engine)+'<details class="nx-staff-section"><summary>All Recorded Performance (all years)</summary>'+table(['Metric','Total credited','Direct recorded','Additional team'],metrics,row)+'</details>'+
  (ach.warnings?.length?'<p class="muted">'+esc(ach.warnings.join(' · '))+'</p>':'')+
  '<h3>Promotion Criteria</h3>'+table(['Criterion','Period','Actual / Required','Status'],reviewRows(ownRules,false),row)+
  '<h3>Targets</h3>'+table(['Target','Period','Actual / Required','Status'],reviewRows(ownTargets,true),row)+
  (team.length?'<h3>All Years — Performance by Team ('+team.length+')</h3><p class="muted">Each member’s credited figures are shown; do not add overlapping manager totals.</p>'+table(['Staff / Code','Designation','FYP','Renewal','Policies'],team,person=>{const a=engine.calculate(person.id);return row([person.name+' ('+person.code+')',person.designation,money(a.fresh),money(a.renewal),a.nop]);}):'')+'</div>';
 $('#closeModal').onclick=closeModal;$('#nx-performance-profile').onclick=()=>{if(returnStaff===i)returnToStaff();else open(i);};$('#modal').classList.remove('hidden');
}
window.NexuraStaffProfile=Object.freeze({open,openPerformance,currentYearMarkup,currentYearTeamMarkup,syncPreviousCodes,initials,returnToStaff,hasReturn:()=>!!returnStaff,clearReturn:()=>{returnStaff='';returnSection='';}});
})();