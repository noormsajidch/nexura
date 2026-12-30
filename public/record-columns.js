/* Explicit, read-only business column schemas. Never enumerate arbitrary record
 * keys: private notes, attachment IDs, account/session metadata remain excluded. */
const nxBusinessColumns=(()=>{
 const col=(key,label,read)=>({key,label,read:read||((r)=>r[key])});
 const cols=list=>list.map(([key,label,read])=>col(key,label,read));
 const attachment=col('attachment','Attachment',r=>r.attachmentName||r.attachment||'');
 const staff=key=>r=>r[key]?staffName(r[key]):'';
 const customer=key=>r=>r[key]?clientName(r[key]):'';
 const book=key=>r=>get('cashbooks',r[key])?.name||'';
 const list=v=>Array.isArray(v)?v:[];
 const yes=v=>v===true||v==='yes'?'Yes':v===false||v==='no'?'No':'';
 const years=r=>(Array.isArray(r.yearRules)?r.yearRules:[]).map(x=>[x.start,x.end,...periodMetrics.map(([k,l])=>x[k]!==undefined&&x[k]!==''?l+': '+x[k]:'')].filter(Boolean).join(' · ')).join('\n');
 const task=cols([['note','Note'],['customer','Linked Customer / Client',customer('customer')],['dueTime','Due Time'],['repeatUnit','Repeat',r=>({none:'Does not repeat',days:'Days',weeks:'Weeks',months:'Months',years:'Years'})[r.repeatUnit]||r.repeatUnit||'Does not repeat'],['repeatInterval','Repeat Interval',r=>r.repeatUnit&&r.repeatUnit!=='none'?r.repeatInterval:''],['repeatWeekdays','Repeat Weekdays',r=>String(r.repeatWeekdays||'').split(',').map(d=>['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][Number(d)]).filter(Boolean).join(', ')]]);
 const staffExtra=cols([['note','Note'],['education','Education'],['mmsc','MMSC Completed',r=>yes(r.mmsc)],['cadreContinuous','Continuous Designation Verified',r=>yes(r.cadreContinuous)],['fcMosc','FC / MOSC Completed',r=>yes(r.fcMosc)],['ssmContinuous','Continuous SSM Association Verified',r=>yes(r.ssmContinuous)]]);
 const client=cols([['guardianName','Father / Spouse Name'],['nationalId','National ID / Form / Policy Number'],['dob','Date of Birth'],['occupation','Occupation'],['staff','Sales Representative',staff('staff')],['note','Note'],['plan','Plan'],['premiums','Number of Premiums'],['amount','Proposed Premium (Rs.)'],['mode','Premium Mode'],['paymentDate','Payment Date'],['notes','Proposal Notes'],['submissionAmount','Submission Amount (Rs.)'],['submissionDate','Submission Date']]);
 const channelCode=(r,short,designation)=>r.importCodes?.[short]||list(r.channel).find(x=>x.designation===designation)?.code||r[short+'Code']||'';
 const policyClient=r=>get('customers',r.customer)||{};
 const policy=cols([['number','Policy Number'],['name','Client Name',r=>policyClient(r).name||r.name||r.importName],['guardianName','Father / Spouse Name',r=>policyClient(r).guardianName||r.guardianName||r.importGuardian],['phone','Phone / WhatsApp',r=>policyClient(r).phone||r.phone||r.importPhone],['address','Address',r=>policyClient(r).address||r.address||r.importAddress],['nationalId','National ID / Form / Policy Number',r=>policyClient(r).nationalId],['dob','Date of Birth',r=>policyClient(r).dob],['staff','Sales Representative',staff('staff')],['risk','Risk Date'],['due','Due Date'],['premiumReminderLead','Advance notice',r=>r.premiumReminderLead==='month'?'1 calendar month':r.premiumReminderLead?r.premiumReminderLead+' days':'Default'],['premiumReminderLastPaidDue','Last completed reminder due date'],['premium','Premium (Rs.)'],['premiumCategory','Premium Category',r=>r.premiumCategory||'first'],['plan','Plan'],['term','Policy Term (Years)'],['sumAssured','Sum Assured',r=>r.sumAssured??(r.source==='bulk-import'?r.amount:'')],['premiums','Number of Premiums'],['amount','Proposed Premium (Rs.)',r=>r.source==='bulk-import'?'':r.amount],['mode','Premium Mode'],['paymentDate','Payment Date'],['receiptDate','Payment / Credit Date'],['paymentId','Submission Number',r=>list(policyClient(r).payments).find(p=>p.id===r.paymentId&&!p.deletedAt)?.number],['notes','Proposal Notes'],...['SR','SM','SSM','AM'].map((short,i)=>[short.toLowerCase()+'Code',short+' Code',r=>channelCode(r,short.toLowerCase(),['Sales Representative','Sales Manager','Senior Sales Manager','Area Manager'][i])])]);
 const proposal=cols([['plan','Plan',r=>window.NexuraClientProfile?.proposalName(r)||r.plan],['premium','Final Premium (Rs.)'],['dob','Date of Birth'],['gender','Gender'],['quoteDate','Quotation Date'],['term','Policy Term (Years)'],['installments','Number of Installments'],['mode','Premium Mode'],['rate','Annual Basic Rate per Rs. 1,000'],['rateSource','Rate Book Source'],['sumAssured','Sum Assured (Rs.)'],['budget','Target Premium (Rs.)'],['rebate','Rebate per Rs. 1,000'],['flatFee','Policy Fee (Rs.)'],['riders','Extra Benefits',r=>list(r.riders).map(x=>[x.name,x.rate].filter(v=>v!==undefined&&v!=='').join(' — ')).join('\n')],['maturityMultiplier','Maturity Multiplier'],['casualtyAmount','Casualty Benefit (Rs.)'],['bonusAmount','Estimated Bonus (Rs.)'],['note','Internal Notes'],['discussionStyle','Discussion List Style'],['discussionPoints','Client Discussion Details',r=>list(r.discussionPoints).join('\n')],['ratingAge','Rating Age'],['reviewHistory','Status Update Notes',r=>list(r.reviewHistory).map(x=>[x.date,x.stage,x.note].filter(Boolean).join(' — ')).join('\n')]]);
 const payment=cols([['proposalId','Proposal Reference',(r,c)=>list(c?.proposals).find(p=>p.id===r.proposalId&&!p.deletedAt)?.reference||list(c?.proposals).find(p=>p.id===r.proposalId&&!p.deletedAt)?.plan||'Direct payment'],['date','Payment Date'],['amount','Payment Amount (Rs.)'],['numberType','Number Type'],['number','Form / Policy Number'],['category','Premium Category'],['policyId','Posted Policy Number',r=>get('policies',r.policyId)?.number||''],['postedAt','Posted Date']]);
 const criterion=cols([['designation','Designation'],['staff','Specific Staff',staff('staff')],['color','Completion Tick Color',r=>badgeColors.find(([v])=>v===r.color)?.[1]||''],['start','Period Start Date'],['end','Period End Date'],['yearRules','Previous Years Business Requirements',years],['juniorsPromotion','Junior Promotions'],['juniorsBasic','Junior Basic Quota'],['juniorsAnnual','Junior Annual Promotion Quota'],['fieldPromotion','Field Promotion Requirements',r=>list(r.fieldPromotion?.rules).join('\n')],['regularPromotion','Regular Promotion Requirements',r=>Object.entries(regularRuleLabels).map(([k,l])=>r.regularPromotion?.requirements?.[k]?l+': '+r.regularPromotion.requirements[k]:'').filter(Boolean).join('\n')],['sourceNotes','Source Notes',r=>r.fieldPromotion?.note||r.regularPromotion?.sourceNotes]]);
 const performance=cols([['staff','Staff Member',staff('staff')],['kind','Record Type'],['performanceScope','Recorded Figures Scope'],['periodStart','Performance Period Start'],['cutoff','Performance Period End'],['fresh','Fresh / FYP (Rs.)'],['renewal','Renewal (Rs.)'],['nop','NOP'],['persistency','Persistency %'],['juniorsPromotion','Junior Promotions'],['juniorsBasic','Junior Basic Quota'],['juniorsAnnual','Junior Annual Promotion Quota'],['affiliationMonths','Affiliation Months'],['renewalPersistency','Renewal Persistency %'],['distinctLives','New Policies on Distinct Lives'],['productiveSR','Productive SR Count'],['aggregate','Pre-interview Aggregate %'],['interview','Interview Marks'],['verified','Annual Evidence Verified',r=>yes(r.verified)],['srQuotaVerified','SR Quota Verified',r=>yes(r.srQuotaVerified)],['salarySavingVerified','Salary Saving Verified',r=>yes(r.salarySavingVerified)],['sourceConfirmed','Source Discrepancies Confirmed',r=>yes(r.sourceConfirmed)],['livesYear','Confirmed Distinct Lives Year'],['smYear','Confirmed Qualified SM Year'],['fypThreshold','Confirmed Combined FYP Threshold'],['amQuota','Applicable AM FYP Quota'],['inforceDistinct','In-force Policies on Distinct Lives'],['newSR','New SR Recruits'],['fastPolicies','Fast-track Eligible Policies'],['fastAdditionalPolicies','Separate Fast-track Policy Count'],['sypApplicable','SYP Applicable',r=>yes(r.sypApplicable)],['recruitmentVerified','Recruitment Verified',r=>yes(r.recruitmentVerified)],['trainingVerified','Training Verified',r=>yes(r.trainingVerified)],['alternativeQuota','Alternative Quota'],['note','Source / Verification Note']]);
 const cashbook=cols([['opening','Opening Balance (Rs.)'],['dueDate','Payment Due Date'],['reminder','Payment Reminder'],['staffId','Linked Staff',staff('staffId')]]);
 const tx=cols([['book','Cashbook',book('book')],['personType','Account / Person Type'],['personId','Linked Staff / Customer',r=>r.personId?(r.personType==='Customer'?clientName(r.personId):r.personType==='Staff'?staffName(r.personId):''):''],['personName','Other Person Name']]);
 const file=cols([['reminder','Reminder'],['note','Note'],['staff','Linked Staff / Team',staff('staff')],['customer','Linked Customer / Client',customer('customer')],['details','Additional File-handling Information']]);
 const movement=cols([['file','File Number',r=>get('files',r.file)?.number||''],['action','Movement Action'],['staff','Issued / Transferred To',staff('staff')],['issueDate','Issue Date'],['expected','Expected Return Date'],['returned','Actual Return Date'],['note','Movement Notes']]);
 const guest=cols([['name','Name'],['guardian','Father / Spouse Name'],['phone','Phone'],['address','Address'],['expect','Requirement'],['note','Note / Suggestions / Complaint'],['staff','Assigned Staff',staff('staff')],['status','Status'],['received','Received Date'],['customer','Linked Customer',customer('customer')]]);
 return Object.freeze({previousCodes:cols([['designation','Designation'],['code','Code Number'],['appointment','Appointment Date'],['expiryDate','Expiry Date']]),tasks:[...task,attachment],staff:[...staffExtra,attachment],customers:[...client,attachment],policies:policy,proposals:proposal,payments:payment,criteria:criterion,performanceEntries:performance,cashbooks:cashbook,transactions:[...tx,attachment],files:[...file,attachment],movements:movement,guests:guest,references:cols([['tags','Search Tags'],['note','Description / Notes']]),dispatches:cols([['note','Note'],...['name','types','reference','amount','details','done'].map((key,i)=>[key,['Dispatch Item Name','Dispatch Item Type','Dispatch Item Reference','Dispatch Item Amount (Rs.)','Dispatch Item Details','Dispatch Item Completed'][i],r=>list(r.entries).map((x,j)=>(j+1)+'. '+(key==='done'?(x.done?'Yes':'No'):key==='types'?list(x.types).join(', '):x[key]??'')).join('\n')])]),customLists:cols([['fields','Configured Fields',r=>list(r.fields).map(f=>[f.label,f.type,f.currency].filter(Boolean).join(' — ')).join('\n')]])});
})();
function nxPickColumns(kind,headers=[],omit=[]){
 return [...(nxBusinessColumns[kind==='targets'?'criteria':kind]||[]),...(window.NexuraCustomFields?.columns(kind)||[])].filter(c=>!headers.includes(c.label)&&!omit.includes(c.key));
}
function nxColumnValues(columns,record,context){
 return columns.map(c=>{const v=c.read(record,context);return typeof v==='number'||typeof v==='string'?v:typeof v==='boolean'?(v?'Yes':'No'):'';});
}
function nxExpandedTable(headers,records,renderRow,columns,project=r=>r,context=()=>undefined){
 const labels=columns.map(c=>c.label);
 // Keep operational controls at the physical end, after all data columns.
 // The reporting adapter reads the actual header/cell indexes, so selections,
 // filters and exports still use the corresponding data.
 const actionLast=/^(?:actions?|profile|operations?)$/i.test(headers.at(-1)||'');
 const displayHeaders=actionLast?[...headers.slice(0,-1),...labels,headers.at(-1)]:[...headers,...labels];
 const html=table(displayHeaders,records,(r,i)=>{
  const row=renderRow(r,i),fields=nxColumnValues(columns,project(r),context(r)).map(v=>'<td dir="auto" class="nx-record-field">'+esc(v)+'</td>').join('');
  if(actionLast){
   const index=row.lastIndexOf('<td');
   if(index>=0)return row.slice(0,index)+fields+row.slice(index).replace(/^<td(?=[ >])/,'<td data-nx-action-cell="true"');
  }
  return row.replace(/<\/tr>\s*$/,()=>fields+'</tr>');
 });
 return html.replace('<table>','<table data-nx-expanded="true" data-nx-original-columns="'+esc(JSON.stringify(headers))+'">');
}
function nxExpandedExport(headers,rows,records,columns,project=r=>r,context=()=>undefined){
 return {headers:[...headers,...columns.map(c=>c.label)],rows:rows.map((r,i)=>[...r,...nxColumnValues(columns,project(records[i]),context(records[i]))])};
}
function nxFullRecordTable(kind,records,context=()=>undefined,action=null){
 const cols=nxPickColumns(kind),labels=cols.map(c=>c.label);
 const html=table([...labels,...(action?['Actions']:[])],records,r=>'<tr>'+nxColumnValues(cols,r,context(r)).map(v=>'<td dir="auto" class="nx-record-field">'+esc(v)+'</td>').join('')+(action?'<td>'+action(r)+'</td>':'')+'</tr>');
 return html.replace('<table>','<table data-nx-expanded="true">');
}

// Use the same active column selection/order and report filters for the
// original quick-export buttons. Fall back to the complete report if not yet enhanced.
function nxUseSelectedReport(container,format,fallback){
 const control=document.querySelector(container)?.querySelector('.nx-report-'+format);
 return control?control.click():fallback();
}
