/* A policy owns one current premium reminder. The schedule is reference data,
 * not a list of tasks. Completion changes the current due date only; financial
 * postings retain their own accounting workflow. */
(function(root){'use strict';
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const day=value=>new Date(value+'T00:00:00Z');
function months(date,n,anchor){
 const d=day(date),wanted=anchor||d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);
 d.setUTCDate(Math.min(wanted,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 return d.toISOString().slice(0,10);
}
function days(date,n){const d=day(date);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
const leads=['7','15','30','month','60','90'];
const normalizeLead=value=>leads.includes(String(value))?String(value):'month';
const schedule=policy=>[...new Set((Array.isArray(policy.dueSchedule)?policy.dueSchedule:[]).filter(validDate))].sort();
function currentDue(policy){
 if(!policy||policy.deletedAt||policy.archivedAt||policy.archived===true||policy.premiumReminderClosed)return '';
 // The entered next due date is authoritative; never jump to a future year
 // simply because today's date is after an unpaid installment.
 if(validDate(policy.due)&&(!validDate(policy.premiumReminderLastPaidDue)||policy.due>policy.premiumReminderLastPaidDue))return policy.due;
 return schedule(policy).find(d=>!validDate(policy.premiumReminderLastPaidDue)||d>policy.premiumReminderLastPaidDue)||'';
}
function reminder(policy,today,defaultLead='month'){
 const due=currentDue(policy);
 if(!due||!validDate(today))return null;
 const lead=normalizeLead(policy.premiumReminderLead||defaultLead);
 const notice=lead==='month'?months(due,-1):days(due,-Number(lead));
 return {policyId:policy.id,due,notice,lead,status:due<today?'Overdue':due===today?'Due Today':'Upcoming',visible:notice<=today};
}
function active(policies,today,lead='month'){
 return policies.map(policy=>({policy,reminder:reminder(policy,today,lead)}))
  .filter(entry=>entry.reminder?.visible)
  .sort((a,b)=>a.reminder.due.localeCompare(b.reminder.due));
}
const modeMonths=mode=>({'yearly':12,'annual':12,'annually':12,'half yearly':6,'half-yearly':6,'semiannual':6,'quarterly':3,'monthly':1,'monthly by banker’s order':1,"monthly by banker's order":1})[String(mode||'').trim().toLowerCase()]||0;
function nextInstallment(policy,due=currentDue(policy)){
 if(!validDate(due))return {next:'',finished:false,needsDate:true};
 const dates=schedule(policy);
 // Explicit stored due schedules are authoritative, including calendar and
 // term boundaries. Never recreate their dates as new reminders.
 if(dates.includes(due)){
  const next=dates.find(d=>d>due);
  if(next)return {next,finished:false,needsDate:false};
  if(due<=dates.at(-1))return {next:'',finished:true,needsDate:false};
 }
 // Older/imported policies commonly contain only the next due date.
 const interval=modeMonths(policy.mode),term=Number(policy.term),risk=policy.risk;
 const maturity=validDate(risk)&&Number.isInteger(term)&&term>=1&&term<=85?months(risk,term*12):'';
 if(maturity&&due>=maturity)return {next:'',finished:true,needsDate:false};
 if(!interval)return {next:'',finished:false,needsDate:true};
 let anchor=day(due).getUTCDate();
 if(validDate(risk)){
  const initialDay=day(risk).getUTCDate(),d=day(due),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  if(anchor===Math.min(initialDay,last))anchor=initialDay;
 }
 const next=months(due,interval,anchor);
 if(maturity&&next>maturity)return {next:'',finished:true,needsDate:false};
 return {next,finished:false,needsDate:false};
}
function completion(policy,expectedDue,next,stamp=new Date().toISOString()){
 if(!validDate(expectedDue)||currentDue(policy)!==expectedDue)throw Error('Reminder has changed. Refresh before completing it.');
 if(next!==''&&(!validDate(next)||next<=expectedDue))throw Error('Next due date must be after the completed due date.');
 const expected=nextInstallment(policy,expectedDue);
 if(!expected.needsDate&&next!==expected.next)throw Error('Next due date no longer matches the policy schedule.');
 const paidDates=[...new Set([...(Array.isArray(policy.premiumReminderPaidDates)?policy.premiumReminderPaidDates.filter(validDate):[]),...(validDate(policy.premiumReminderLastPaidDue)?[policy.premiumReminderLastPaidDue]:[]),expectedDue])].sort();
 return {due:next,premiumReminderLastPaidDue:expectedDue,premiumReminderPaidDates:paidDates,premiumReminderCompletedAt:stamp,premiumReminderClosed:!next};
}
const api={validDate,months,days,normalizeLead,currentDue,reminder,active,nextInstallment,completion};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
// Account-scoped browser preference, matching the existing on/off preference.
// An explicit per-policy rule, if present, takes priority over the default.
function settingsKey(){return nxAccount.key('premiumSettings');}
function enabled(){try{return localStorage.getItem(settingsKey())!=='false';}catch{return true;}}
function lead(){try{return normalizeLead(localStorage.getItem(settingsKey()+':lead'));}catch{return 'month';}}
function setLead(value){localStorage.setItem(settingsKey()+':lead',normalizeLead(value));}
function setEnabled(value){localStorage.setItem(settingsKey(),String(Boolean(value)));}
function visible(){return enabled()?active(db.policies||[],nxOfficeDay(),lead()):[];}
function tasks(){
 return visible().map(({policy,reminder:r})=>({
  id:'premium:'+policy.id,premiumPolicyId:policy.id,title:'Premium due · '+(policy.number||'Policy')+' · '+(get('customers',policy.customer)?.name||policy.importName||policy.name||''),
  staff:policy.staff,customer:policy.customer,due:r.due,reminder:r.notice+'T09:00',status:'Planned',
  note:'Policy premium '+money(policy.premium)+' · Confirm full payment to advance this reminder.',subtasks:[]
 }));
}
function confirmCompletion(policy,expectedDue,posting=false){
 if(!canEditWorkflow()||currentDue(policy)!==expectedDue)return null;
 const expected=nextInstallment(policy,expectedDue);
 let next=expected.next;
 if(expected.needsDate){
  if(!confirm((posting?'Does this posted payment fully settle ':'Confirm full payment for ')+'policy '+policy.number+' due '+expectedDue+'?'))return null;
  const value=prompt('Enter the verified NEXT due date as YYYY-MM-DD, or type COMPLETE only if no further premium is due.','');
  if(value===null)return null;
  if(value.trim().toUpperCase()==='COMPLETE')next='';else next=value.trim();
  try{return completion(policy,expectedDue,next);}catch(error){alert(error.message);return null;}
 }
 if(!confirm((posting?'Does this posted payment fully settle ':'Confirm full payment for ')+'policy '+policy.number+' due '+expectedDue+'?\n'+(expected.finished?'This is the final scheduled reminder.':'Next due: '+next)+'\n'+(posting?'Cancel keeps the reminder open while the payment is posted.':'This updates the reminder only, not renewal accounting.')))return null;
 return completion(policy,expectedDue,next);
}
function settle(policyId,expectedDue){
 const policy=get('policies',policyId);
 if(!policy||!canEditWorkflow())return false;
 if(currentDue(policy)!==expectedDue){alert('Reminder has changed. Refresh and try again.');return false;}
 const patch=confirmCompletion(policy,expectedDue);
 if(!patch)return false;
 try{update('policies',policy.id,patch);render();return true;}catch(error){alert(error.message);return false;}
}
function view(policyId){
 const policy=get('policies',policyId),r=policy&&reminder(policy,nxOfficeDay(),lead());
 if(!r||document.body.classList.contains('nx-session-locked'))return;
 const client=get('customers',policy.customer);
 const fields=[['Policy Number',policy.number],['Customer',client?.name||policy.importName||policy.name],['Premium',money(policy.premium)],['Due Date',r.due],['Reminder Date',r.notice],['Status',r.status],['Assigned Staff',staffName(policy.staff)]];
 modal('Premium Reminder — Details',table(['Field','Value'],fields,row=>'<tr><td>'+esc(row[0])+'</td><td>'+esc(row[1]||'—')+'</td></tr>')+
  '<div class="row start">'+(canEditWorkflow()?'<button type="button" class="primary" id="nx-pay-reminder">Mark Paid</button><button type="button" class="secondary" id="nx-edit-policy-reminder">View / Edit Policy</button>':'')+
  (client?'<button type="button" class="secondary" id="nx-reminder-client">Customer Profile</button>':'')+'</div>',()=>false);
 $('#editForm [type=submit]').hidden=true;
 const pay=$('#nx-pay-reminder');if(pay)pay.onclick=()=>{if(settle(policyId,r.due))closeModal();};
 const edit=$('#nx-edit-policy-reminder');if(edit)edit.onclick=()=>window.NexuraPolicyRecords?.edit(policyId);
 const profile=$('#nx-reminder-client');if(profile)profile.onclick=()=>clientProfile(client.id);
}
root.NexuraPremiumReminders=Object.freeze({...api,enabled,lead,setLead,setEnabled,visible,tasks,confirmCompletion,settle,view});
})(typeof window!=='undefined'?window:globalThis);
