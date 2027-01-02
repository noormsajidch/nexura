(()=>{'use strict';
const can=()=>!document.body.classList.contains('nx-session-locked')&&['admin','super_admin','editor','member','manager','staff'].includes(document.body.dataset.nxRole);
const rows=(c,k)=>Array.isArray(c[k])?c[k]:[];
const proposals=c=>rows(c,'proposals').filter(x=>!x.deletedAt);
const payments=c=>rows(c,'payments').filter(x=>!x.deletedAt);
const btn=(label,fn,host)=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=label;b.onclick=fn;host.append(b);return b;};
function chain(c){const out=[],seen=new Set();let cur=c.staff;while(cur&&!seen.has(cur)){seen.add(cur);const s=get('staff',cur);if(!s)break;out.push({id:s.id,name:s.name,code:s.code,designation:s.designation});cur=s.manager;}return out.reverse();}
function persist(c,fields){if(!can())return false;if(c.id&&get('customers',c.id)!==c){alert('This customer was updated by another user. Reopen the latest record before saving.');return false;}const old={...c};Object.assign(c,fields);if(!save()){for(const k of Object.keys(c))delete c[k];Object.assign(c,old);return false;}nxShowSuccess('Saved');return true;}
function replace(c,k,item){const arr=rows(c,k);return persist(c,{[k]:arr.some(x=>x.id===item.id)?arr.map(x=>x.id===item.id?item:x):[...arr,item]});}
// The current journey is derived from surviving records, not a stale tab.
const posted=payment=>Boolean(payment?.policyId||payment?.postedAt);
const linkedPolicyPayment=(c,p)=>posted(p)||db.policies.some(policy=>policy.customer===c.id&&policy.paymentId===p.id);
const legacyProposal=c=>!rows(c,'proposals').length&&Boolean(c.proposalChecked);
const legacySubmission=c=>!rows(c,'payments').length&&Boolean(c.submissionChecked||Number(c.submissionAmount)>0||c.submissionDate);
function hasIssuedPolicy(c){
 return c.stage===stages[2]||c.stage===stages[3]||c.stage==='Policy Issued'||
  db.policies.some(policy=>policy.customer===c.id)||rows(c,'payments').some(posted);
}
function journeyStage(c){
 return hasIssuedPolicy(c)?stages[2]:proposals(c).length||payments(c).length||legacyProposal(c)||legacySubmission(c)?stages[1]:stages[0];
}
function canDeleteClient(c){return can()&&c&&!c.deletedAt&&journeyStage(c)===stages[0];}
function saveClientProgress(c,changes){
 const next={...c,...changes};
 const activeProposals=proposals(next),activePayments=payments(next),pending=activePayments.filter(payment=>!posted(payment));
 const oldProposal=legacyProposal(next),oldSubmission=legacySubmission(next);
 return persist(c,{...changes,
  proposalChecked:activeProposals.length>0||oldProposal,submissionChecked:pending.length>0||oldSubmission,
  submissionAmount:oldSubmission?next.submissionAmount||0:pending.reduce((total,payment)=>total+Number(payment.amount||0),0),
  submissionDate:oldSubmission?next.submissionDate||'':pending.map(payment=>payment.date||'').sort().pop()||'',
  stage:journeyStage(next)
 });
}
function canDeleteProgress(c,collection,item){
 if(!can()||!c||c.deletedAt||!['proposals','payments'].includes(collection))return false;
 if(!item)return !hasIssuedPolicy(c)&&(collection==='proposals'?legacyProposal(c):legacySubmission(c));
 if(!rows(c,collection).some(record=>record.id===item.id&&!record.deletedAt)||linkedPolicyPayment(c,item))return false;
 // A proposal must not be orphaned from a surviving or historically posted submission.
 return collection==='payments'||!rows(c,'payments').some(payment=>payment.proposalId===item.id&&(!payment.deletedAt||linkedPolicyPayment(c,payment)));
}
async function removeClientProgress(c,collection,item,reopen=true){
 if(!canDeleteProgress(c,collection,item))return false;
 const label=collection==='proposals'?'proposal':'unposted submission';
 if(!await nxSafeDelete('customers',c,'Remove this '+label+'? The customer returns to Expected Client if no discussion, submission or issued policy remains.'))return false;
 // Re-read after countdown; cloud refresh may replace the record.
 const latest=get('customers',c.id);
 const target=item&&rows(latest||{},collection).find(record=>record.id===item.id);
 if(!latest||item&&!target||!canDeleteProgress(latest,collection,target))return false;
 const stamp=new Date().toISOString();
 const changes=item?{[collection]:rows(latest,collection).map(record=>record.id===target.id?{...record,deletedAt:stamp}:record)}:
  collection==='proposals'?{proposalChecked:false,plan:'',premiums:'',amount:'',mode:'',paymentDate:'',notes:''}:{submissionChecked:false,submissionAmount:0,submissionDate:''};
 const legacyDetails=!item?Object.fromEntries(Object.keys(changes).map(key=>[key,latest[key]])):undefined;
 changes.history=[...(latest.history||[]),{date:stamp,event:'Removed '+label,...(legacyDetails?{legacyDetails}:{})}];
 if(!saveClientProgress(latest,changes))return false;
 if(reopen)open(latest.id);render();return true;
}
async function removeClient(c){
 if(!canDeleteClient(c))return false;
 if(!await nxSafeDelete('customers',c,'Remove '+c.name+' from Expected Clients? Linked records and activity history will be retained.'))return false;
 const latest=get('customers',c.id);
 if(!canDeleteClient(latest)){alert('This customer now has discussion, submission or issued policy history. Removal is no longer available.');return false;}
 const stamp=new Date().toISOString();
 if(!persist(latest,{stage:stages[0],deletedAt:stamp,history:[...(latest.history||[]),{date:stamp,event:'Expected client removed'}]}))return false;
 returning='';active='';closeModal();render();return true;
}
function chooseRepresentative(){
 modal('Select Client / Customer Representative First',
  select('staff','Sales Representative',staffOptions(s=>s.designation==='Sales Representative'&&!s.deletedAt&&!s.archivedAt),'required'),
  ({staff})=>{
   if(get('staff',staff)?.designation!=='Sales Representative')return false;
   setTimeout(()=>customerForm('',null,staff),0);
   return true;
  });
 $('#editForm').querySelector('[type=submit]').textContent='Proceed Next';
}
const plans={'01':'Whole Life Assurance','02':'Whole Life Limited Payment','03':'Endowment Assurance','05':'Three Payment Plan','06':'Joint Life Endowment','07':'Child Protection','09':'Single Premium Endowment','17':'Optional Maturity','18':'Rural Life','19':'Jeevan Sathi','24':'Term Assurance','25':'Single Premium Term','36':'Shad Abad','71':'Personnel Pension','73':'Sunehri','74':'Sadabahar','75':'Child Education & Marriage with FIB','76':'Child Education & Marriage','77':'Shehnai','78':'Muhafiz Plus','79':'Committee','81':'Golden Endowment','91':'Platinum Plus','TE':'Takaful Endowment','TG':'Takaful Golden','TP':'Takaful Platinum'};
const proposalStates=['Draft / Discussed','Submitted','Requirements Awaited','Approved','Policy Issued'];
const manualStates=['Submitted','Requirements Awaited','Approved'];
const proposalReference=proposal=>proposal.reference||proposal.id;
function proposalCase(customer,proposal){
 const linked=payments(customer).filter(payment=>payment.proposalId===proposal.id);
 const policy=linked.map(payment=>get('policies',payment.policyId)).find(record=>record&&!record.deletedAt);
 const status=policy?'Policy Issued':manualStates.includes(proposal.reviewStage)?proposal.reviewStage:linked.length?'Submitted':'Draft / Discussed';
 return {customer,proposal,linked,policy,status};
}
function editProposalStatus(customer,proposal){
 if(!can()||proposalCase(customer,proposal).policy)return;
 modal('Update Proposal Status',
  select('stage','Status',option('','Use saved submission status')+manualStates.map(stage=>option(stage,stage)).join(''))+
  note('statusNote','Status update note'),data=>{
   if(!can()||!['',...manualStates].includes(data.stage))return false;
   const latest=proposals(customer).find(item=>item.id===proposal.id);
   if(!latest||proposalCase(customer,latest).policy)return false;
   const message=data.statusNote.trim().slice(0,500);
   const history=[...(latest.reviewHistory||[]),{stage:data.stage||'Use saved submission status',note:message,date:new Date().toISOString()}].slice(-30);
   return replace(customer,'proposals',{...latest,reviewStage:data.stage,reviewHistory:history});
  });
 $('#editForm').elements.stage.value=proposal.reviewStage||'';
}
function proposalStatusHistory(customer,proposal){
 const state=proposalCase(customer,proposal);
 const body=$('#modalBody');
 body.innerHTML=nxCloseMarkup+'<h2>Proposal Status</h2><p>'+esc(proposalReference(proposal))+' · '+esc(state.status)+'</p>';
 $('#closeModal').onclick=closeModal;
 if(can()&&!state.policy)btn('Update Status',()=>editProposalStatus(customer,proposal),body);
 const events=[...(proposal.reviewHistory||[])].reverse();
 if(events.length)body.insertAdjacentHTML('beforeend',table(['Date','Status','Note'],events,event=>
  '<tr><td>'+esc(nxFormatDateTime(new Date(event.date)))+'</td><td>'+esc(event.stage)+'</td><td>'+esc(event.note)+'</td></tr>'));
 $('#modal').classList.remove('hidden');
}
function renderProposalWorkspace(view){
 const root=$('#nx-proposal-workspace');if(!root)return;
 const tracking=view==='Case Tracking';
 const cases=db.customers.filter(customer=>!customer.deletedAt).flatMap(customer=>proposals(customer).map(proposal=>proposalCase(customer,proposal)));
 root.innerHTML='<h2>'+esc(view)+'</h2><div class="grid">'+
  field('caseSearch',tracking?'CNIC, proposal, form or policy number':'Search proposals','search','id="nx-case-query" autocomplete="off"')+
  select('staff','Sales Representative',option('','All representatives')+db.staff.filter(person=>!person.deletedAt).map(person=>option(person.id,person.name+' · '+(person.code||''))).join(''))+
  select('caseStatus','Status',option('','All statuses')+proposalStates.map(stage=>option(stage,stage)).join(''))+
  '</div><div class="stats" id="nx-case-stats"></div><div id="nx-case-table"></div>';
 const input=root.querySelector('#nx-case-query'),staff=root.querySelector('[name=staff]'),stage=root.querySelector('[name=caseStatus]');
 const summary=root.querySelector('#nx-case-stats'),out=root.querySelector('#nx-case-table');
 const normalized=value=>String(value??'').toLowerCase().trim().replace(/[-\s]/g,'');
 function draw(){
  const query=normalized(input.value);
  const matches=cases.filter(({customer,proposal,linked,policy})=>{
   if(staff.value&&staff.value!==customer.staff)return false;
   const values=[customer.name,customer.nationalId,proposalReference(proposal),policy?.number,...linked.map(payment=>payment.number)];
   return !query||values.some(value=>normalized(value).includes(query));
  });
  summary.replaceChildren();
  if(!tracking)for(const status of proposalStates){
   const count=matches.filter(entry=>entry.status===status).length;
   const card=btn(status+' · '+count,()=>{stage.value=stage.value===status?'':status;draw();},summary);
   card.classList.add('stat');card.setAttribute('aria-pressed',String(stage.value===status));
  }
  if(tracking&&!query){out.textContent='Enter a reference, client name or CNIC to track a proposal.';return;}
  const filtered=matches.filter(entry=>!stage.value||entry.status===stage.value);
  out.innerHTML=nxExpandedTable(['Proposal Reference','Client','Representative','Plan','Quoted Premium','Status','Profile'],filtered,({customer,proposal,status})=>
   '<tr>'+[proposalReference(proposal),customer.name,staffName(customer.staff),plans[proposal.plan]||proposal.plan,money(proposal.premium),status].map(value=>'<td>'+esc(value)+'</td>').join('')+
   '<td><button type="button" class="secondary small" data-case-client="'+esc(customer.id)+'" data-case-proposal="'+esc(proposal.id)+'">Profile</button></td></tr>',nxPickColumns('proposals',[],['plan','premium']),r=>r.proposal);
  out.querySelector('table').dataset.reportTitle=view+' Report';
  out.querySelectorAll('button[data-case-client]').forEach(control=>control.onclick=()=>{
   const customer=get('customers',control.dataset.caseClient);
   const proposal=customer&&!customer.deletedAt&&proposals(customer).find(item=>item.id===control.dataset.caseProposal);
   if(proposal){returning=customer.id;active='Proposals';proposalStatusHistory(customer,proposal);}
  });
 }
 input.oninput=draw;staff.onchange=draw;stage.onchange=draw;draw();
}
function proposalForm(c,key='',calculator=false){if(!can())return;const old=proposals(c).find(x=>x.id===key)||{};const engine=window.NexuraRateBook;
 nxCustomModal(calculator?null:'proposals',{...old,staff:c.staff},calculator?'Premium Calculator':key?'Edit Proposal':'Add Proposal','<div class="nx-proposal-form">'+
 '<div class="nx-quote-step"><h3>Policy Details</h3>'+select('ageInputMode','Calculate age using',option('dob','Date of Birth')+option('age','Enter Age Directly'),'required')+
 field('dob','Date of Birth','date','required')+field('enteredAge','Age nearest birthday (years)','number','min="0" max="120" step="1" inputmode="numeric"')+'<fieldset><legend>Gender</legend><label><input type="radio" name="gender" value="male" required> Male</label><label><input type="radio" name="gender" value="female" required> Female</label></fieldset>'+field('quoteDate','Quotation Date','date','required')+select('plan','Plan',Object.entries(plans).map(([k,v])=>option(k,k+' — '+v)).join(''))+field('term','Policy Term (years)','number','required min="1" max="85"')+field('installments','Number of Installments','number','min="1" step="1"')+select('mode','Premium Mode',Object.keys(engine.modes).map(v=>option(v,v)).join(''))+'</div>'+
 '<div class="nx-quote-step"><h3>Rate Book Verification</h3>'+field('rate','Annual basic rate per Rs. 1,000','number','required min="0.01" step="0.01"')+'<label class="nx-rate-confirm"><input type="checkbox" name="confirmRate" required> Confirm this rate from the official rate book</label><p id="nx-rate-source" class="muted"></p><button type="button" class="secondary small" id="nx-rate-library">Reference Library</button><p class="nx-rate-warning">Verify with the latest official State Life rate book. Rates remain editable.</p></div>'+
 '<div class="nx-quote-step"><h3>Premium / Sum Assured Calculation</h3>'+field('sumAssured','Sum Assured (Rs.)','number','min="1" step="1"')+field('budget','Target Premium (Rs.)','number','min="1" step="1"')+field('rebate','Rebate per Rs. 1,000','number','min="0" step="any"')+field('flatFee','Policy Fee (Rs.)','number','min="0" step="any"')+'<div id="nx-riders"></div><button type="button" class="secondary" id="nx-rider-add">+ Add Extra Benefit</button><div class="row start"><button type="button" class="primary" id="nx-calc-premium">Calculate Premium</button><button type="button" class="secondary" id="nx-calc-sum">Calculate Sum Assured</button></div>'+field('premium','Final Premium (Rs.)','number','required min="1" step="any"')+'</div>'+
 '<div class="nx-quote-step"><h3>Quotation Details</h3>'+field('maturityMultiplier','Approximate Maturity Multiplier','number','min="0" step="any"')+field('casualtyAmount','Casualty Benefit (Rs.)','number','min="0" step="any"')+field('bonusAmount','Estimated Bonus (Rs.)','number','min="0" step="any"')+'<div id="nx-quote-summary" aria-live="polite"></div>'+note('note','Internal Notes')+'<fieldset><legend>Client Discussion Details</legend><label>List style <select name="discussionStyle"><option value="numbered">Numbered</option><option value="bullets">Bullets</option></select></label><div id="nx-proposal-points"></div><button type="button" class="secondary small" id="nx-proposal-point-add">+ Add detail</button></fieldset>'+(calculator?field('calculatorClientName','Client Full Name','text','required maxlength="150"'):'')+'<p class="muted">Quotation only. Verify terms, fees, rates and benefits with the insurer.</p></div></div>' ,d=>{
 if(d.ageInputMode==='dob'&&d.dob>now()||!d.sumAssured||!(+d.premium>0)||!f.elements.confirmRate.checked){alert('Verify the basic rate and calculate the premium or sum assured first.');return false;}
 const riders=readRiders();const v=input();if(v.manualRules&&Object.values(v.manualRules).some(x=>x==='')){alert('Enter all verified plan rules');return false;}
 let ratingAge,ageNearestBirthday;
 try{ageNearestBirthday=engine.quoteAge(d);ratingAge=engine.quoteRateAge(d);engine.premium(v);}catch(e){alert(e.message);return false;}
 // Only a real DOB entered in DOB mode may update the customer record.
 d.dob=d.ageInputMode==='age'?'':d.dob;
 d.enteredAge=d.ageInputMode==='age'?ageNearestBirthday:'';
 const auto=engine.lookup(d.plan,ratingAge,rateTerm());
 const discussionPoints=[...$('#nx-proposal-points').querySelectorAll('textarea')].map(input=>input.value.trim()).filter(Boolean);
 delete d.confirmRate;
 const record={...old,...d,ratingAge,riders,discussionPoints,id:old.id||id(),rateSource:auto&&+d.rate===auto.rate?(auto.source||'Nov 2025 p'+auto.page):'Manually confirmed by user',rateVersion:engine.version,manualRules:v.manualRules,ageNearestBirthday,createdAt:old.createdAt||new Date().toISOString()};const saved=rows(c,'proposals');
 if(calculator){
  const name=String(d.calculatorClientName||'').trim();if(!name){alert('Enter the client name');return false;}
  delete record.calculatorClientName;
  try{nxAccount.write('confirmedPremiumRates',{...nxAccount.read('confirmedPremiumRates',{}),[rateKey()]:+d.rate});}catch{}
  window.NexuraWorkspaceGuard?.clean($('#editForm'));
  proposalReview({name,dob:d.dob,proposals:[record]},record.id,true);return false;
 }
 if(!saveClientProgress(c,{proposals:key?saved.map(p=>p.id===key?record:p):[...saved,record],...(d.ageInputMode==='dob'?{dob:d.dob}:{})}))return false;
 try{nxAccount.write('confirmedPremiumRates',{...nxAccount.read('confirmedPremiumRates',{}),[rateKey()]:+d.rate});}catch{}
 return true;
 });
 const f=$('#editForm');if(calculator)f.querySelector('[type=submit]').textContent='View Quotation';for(const [k,v] of Object.entries({...old,...(old.manualRules||{}),ageInputMode:old.ageInputMode==='age'?'age':'dob',enteredAge:old.ageInputMode==='age'?(old.enteredAge??old.ageNearestBirthday??''):'',dob:old.dob||c.dob||'',quoteDate:old.quoteDate||now(),plan:old.plan||'03',mode:old.mode||'Yearly',term:old.term||20,gender:old.gender||'male',rebate:old.rebate??old.manualRules?.rebate??'',flatFee:old.flatFee??old.manualRules?.flatFee??''}))if(f.elements[k]&&typeof v!=='object')f.elements[k].value=v;
 const pointHost=$('#nx-proposal-points');
 function addPoint(value=''){
  const line=document.createElement('div');line.className='nx-proposal-point';
  const label=document.createElement('label');
  const input=document.createElement('textarea');input.rows=2;input.dir='auto';input.maxLength=500;input.value=value;
  const renumber=()=>[...pointHost.children].forEach((row,index)=>{row.querySelector('label').firstChild.textContent='Detail '+(index+1);});
  label.append(document.createTextNode('Detail'),input);
  line.append(label);btn('Remove',()=>{line.remove();renumber();},line);
  pointHost.append(line);renumber();return input;
 }
 (old.discussionPoints||[]).forEach(addPoint);
 $('#nx-proposal-point-add').onclick=()=>{if(pointHost.children.length<12)addPoint().focus();else alert('Use up to 12 discussion details per proposal.');};
 $('#nx-rate-library').onclick=()=>{alert('Open File Management → Reference Library in the workspace to view or download source documents. Save your proposal first to retain your entries.');};
 function readRiders(){return [...$('#nx-riders').children].map(el=>({name:el.querySelector('input').value.trim(),rate:el.querySelector('input[type=number]').value})).filter(x=>x.name);}
 function rider(r={}){const el=document.createElement('div');el.className='row';el.innerHTML='<input placeholder="Benefit name" required value="'+esc(r.name||'')+'"><input type="number" min="0" step="0.01" placeholder="Rate / 1000" required value="'+esc(r.rate??'')+'"><button type="button" class="secondary">Remove</button>';const pick=document.createElement('select');pick.setAttribute('aria-label','Supplementary benefit reference');pick.innerHTML=option('','Manual benefit')+['FIB 10%','ND','EM 100%','ADB','O.E.','TIR'].map(x=>option(x,x)).join('');pick.onchange=()=>{const name=pick.value;if(!name)return;el.querySelector('input').value=name;let rate=null;try{const a=ratingAge(),p=f.elements.plan.value,t=+f.elements.term.value;if(name==='TIR'&&p==='03'&&t===20)rate=engine.referenceRate('TIR',a,20)?.rate;if(name==='FIB 10%'&&p==='03'&&t===20)rate=engine.referenceRate('FIB',a,20)?.rate;if(name==='ND'&&t===20)rate=engine.referenceRate('ND',a,20)?.rate;if(name==='EM 100%')rate=engine.referenceRate('EM',a,100)?.rate;if(name==='O.E.')rate=({'03':2,'81':2.22,'91':2.75})[p];if(name==='ADB')rate=({'81':2.78,'91':3.42})[p];}catch{}el.querySelector('input[type=number]').value=rate??'';};el.prepend(pick);el.querySelector('button').onclick=()=>{el.remove();if(f.elements.premium.value){f.elements.premium.value='';showSummary();}};$('#nx-riders').append(el);}
 (old.riders||[]).forEach(rider);$('#nx-rider-add').onclick=()=>rider();
 const ageDetails=()=>({ageInputMode:f.elements.ageInputMode.value,enteredAge:f.elements.enteredAge.value,dob:f.elements.dob.value,quoteDate:f.elements.quoteDate.value,gender:f.elements.gender.value});
 const actualAge=()=>engine.quoteAge(ageDetails());
 const ratingAge=()=>engine.quoteRateAge(ageDetails());
 function ageFields(){
  const direct=f.elements.ageInputMode.value==='age';
  for(const [name,visible] of [['dob',!direct],['enteredAge',direct]]){
   const control=f.elements[name];control.disabled=!visible;control.required=visible;control.parentElement.hidden=!visible;
  }
 }
 ageFields();
 const rateTerm=()=>f.elements.plan.value==='81'&&Number(f.elements.term.value)===20&&Number(f.elements.installments.value)===7?7:Number(f.elements.term.value);
 const rateKey=()=>[f.elements.plan.value,f.elements.term.value,rateTerm(),ratingAge()].join('/');
 function lookup(fill){
  try{
   const actual=actualAge(), age=ratingAge();
   const saved=(nxAccount.read('confirmedPremiumRates',{})||{})[rateKey()];
   const result=engine.lookup(f.elements.plan.value,age,rateTerm());
   $('#nx-rate-source').textContent='Age: '+actual+' · Rate-book age: '+age+
    (f.elements.gender.value==='female'?' (two-year adjustment)':'')+
    ' · '+(saved?'Previously confirmed on this device':result?(result.source||'Rate Book page '+result.page):'Enter the rate from the rate book');
   if(fill)f.elements.rate.value=saved||result?.rate||'';
  }catch(error){$('#nx-rate-source').textContent=error.message;if(fill)f.elements.rate.value='';}
  if(fill)f.elements.confirmRate.checked=false;
 }
 const invalidatePremium=()=>{f.elements.premium.value='';showSummary();};
 f.elements.rate.oninput=()=>{f.elements.confirmRate.checked=false;invalidatePremium();};
 // Rate lookup runs when actuarial inputs change; stale calculated totals
 // cannot be accidentally saved after changing an input.
 for(const k of ['dob','quoteDate','plan','term','installments'])f.elements[k].onchange=()=>{lookup(true);invalidatePremium();};
 f.elements.ageInputMode.onchange=()=>{ageFields();lookup(true);invalidatePremium();};
 f.elements.enteredAge.oninput=()=>{lookup(true);invalidatePremium();};
 for(const control of f.querySelectorAll('[name=gender]'))control.onchange=()=>{lookup(true);invalidatePremium();};
 for(const k of ['mode','sumAssured','budget','rebate','flatFee'])f.elements[k].addEventListener('change',invalidatePremium);
 $('#nx-riders').addEventListener('input',invalidatePremium);
 $('#nx-riders').addEventListener('change',invalidatePremium);
 const input=()=>({
  sum:f.elements.sumAssured.value,rate:f.elements.rate.value,plan:f.elements.plan.value,
  mode:f.elements.mode.value,riders:readRiders(),
  manualRules:{feeRate:0,feeCap:0,flatFee:Number(f.elements.flatFee.value||0),rebate:Number(f.elements.rebate.value||0),threshold:0,factor:engine.modes[f.elements.mode.value]}
 });
 function showSummary(){
  const data=formData(f);
  $('#nx-quote-summary').textContent=quoteTotals(data).map(([label,value])=>label+': '+value).join(' · ');
 }
 function calculate(reverse){
  try{
   ratingAge();
   if(!f.elements.confirmRate.checked)throw Error('Confirm this rate from the rate book');
   const v=input();
   if(reverse)f.elements.sumAssured.value=engine.inverse(v,f.elements.budget.value);
   f.elements.premium.value=engine.premium({...v,sum:f.elements.sumAssured.value}).total;
   showSummary();
  }catch(e){alert(e.message);}
 }
 for(const name of ['installments','maturityMultiplier','casualtyAmount','bonusAmount','premium','sumAssured'])f.elements[name].oninput=showSummary;
 $('#nx-calc-premium').onclick=()=>calculate(false);$('#nx-calc-sum').onclick=()=>calculate(true);lookup(!key);showSummary();

}
function quoteTotals(quote){
 const sum=Number(quote.sumAssured),premium=Number(quote.premium),count=Number(quote.installments);
 const rows=[];
 if(count>0&&premium>0){
  rows.push(['Installments',String(count)],['Total Payable',money(premium*count)]);
  if(sum>=premium*count)rows.push(['Concession Amount',money(sum-premium*count)]);
 }
 if(sum>0&&Number(quote.maturityMultiplier)>0)rows.push(['Maturity',money(sum*Number(quote.maturityMultiplier))+' Approx.']);
 if(Number(quote.casualtyAmount)>0)rows.push(['Casualty Benefit',money(quote.casualtyAmount)+(Number(quote.bonusAmount)>0?' + '+money(quote.bonusAmount)+' estimated bonus':'')]);
 return rows;
}
function proposalReview(c,proposalId='',calculator=false){
 const saved=proposals(c);
 const individual=saved.find(p=>p.id===proposalId);
 if(!individual&&saved.length<2){alert('Save at least two proposals to compare.');return;}
 const title=calculator?'Premium Quotation':individual?'Proposal':'Proposal Comparison';
 const body=$('#modalBody');
 body.innerHTML='<div class="row"><h2>'+title+'</h2><button type="button" class="secondary" id="closeModal">Back to Customer</button></div><p>'+esc(c.name)+'</p>';
 $('#closeModal').textContent=calculator?'Close':'Back to Customer';$('#closeModal').onclick=closeModal;
 let first,second;
 const label=p=>[plans[p.plan]||p.plan,p.term+' years',p.mode,money(p.premium),p.quoteDate].filter(Boolean).join(' · ');
 if(!individual){
  const options=saved.map(p=>option(p.id,label(p))).join('');
  body.insertAdjacentHTML('beforeend','<div class="grid">'+select('proposalA','Proposal A',options)+select('proposalB','Proposal B',options)+'</div>');
  first=body.querySelector('[name=proposalA]');second=body.querySelector('[name=proposalB]');
  second.selectedIndex=1;
 }
 const output=document.createElement('div');
 const actions=document.createElement('div');actions.className='row start';
 body.append(output,actions);
 const contacts=document.createElement('fieldset');contacts.className='nx-proposal-contact';
 contacts.innerHTML='<legend>Report contact</legend><div class="grid">'+
  select('staff','Search Staff / Team',staffOptions(person=>!person.deletedAt))+
  field('reportContactName','Contact / Generated by Name')+field('reportContactPhone','Contact Phone')+'</div>';
 body.insertBefore(contacts,output);
 const nameField=contacts.querySelector('[name=reportContactName]'),phoneField=contacts.querySelector('[name=reportContactPhone]');
 const staffField=contacts.querySelector('[name=staff]');
 function loadContact(){
  const record=individual||saved.find(p=>p.id===first.value);
  nameField.value=record?.reportContactName||'';
  phoneField.value=record?.reportContactPhone||'';
 }
 loadContact();
 staffField.onchange=()=>{
  const person=get('staff',staffField.value);
  if(person){nameField.value=person.name||'';phoneField.value=person.phone||'';}
 };
 const officeHeading=()=>window.NexuraReportIdentity?.get()?.office||'NEXURA+';
 const contactLine=()=>['For details contact',nameField.value.trim(),phoneField.value.trim()].filter(Boolean).join(' · ');
 const generatedLine=()=>['Generated by',nameField.value.trim(),phoneField.value.trim()].filter(Boolean).join(' · ');
 if(!calculator&&can())btn('Save Report Contact',()=>{
  const record=individual||saved.find(p=>p.id===first.value);
  if(!record)return;
  const fields={reportContactName:nameField.value.trim(),reportContactPhone:phoneField.value.trim()};
  if(replace(c,'proposals',{...record,...fields})){Object.assign(record,fields);alert('Report contact saved.');}
 },contacts);
 if(calculator&&can())btn('Add to selected staff’s clients',()=>{
  const person=get('staff',staffField.value);
  if(!person||person.deletedAt||person.archivedAt){alert('Select an active Staff / Team member as Generated by first.');return;}
  const name=c.name.trim(),matches=db.customers.filter(x=>!x.deletedAt&&x.staff===person.id&&String(x.name).trim().toLowerCase()===name.toLowerCase());
  if(matches.length>1){alert('Multiple matching clients. Open the correct client profile and add the proposal there.');return;}
  try{
   const record={...individual,reportContactName:nameField.value.trim(),reportContactPhone:phoneField.value.trim()};
   let customer=matches[0];
   if(customer){
    if(!confirm('A client with this name already exists for '+person.name+'. Add the quotation to that client?'))return;
    if(proposals(customer).some(p=>p.id===record.id)){alert('This quotation has already been added.');return;}
    if(!saveClientProgress(customer,{proposals:[...rows(customer,'proposals'),record],dob:customer.dob||c.dob}))return;
   }else{
    if(!confirm('Add '+name+' and this quotation to '+person.name+'’s client list?'))return;
    customer=add('customers',{name,staff:person.id,dob:c.dob,stage:stages[1],proposalChecked:true,proposals:[record],history:[{event:'Premium Calculator quotation saved',date:now()}]});
   }
   nxShowSuccess('Quotation saved');
  }catch(error){alert(error.message);}
 },contacts);
 function reportRows(){
  const selected=individual?[individual]:[saved.find(p=>p.id===first.value),saved.find(p=>p.id===second.value)];
  if(!individual&&first.value===second.value)return [];
  const formatMoney=v=>v==null||v===''?'—':money(v);
  const list=p=>(p.discussionPoints||[]).map((point,i)=>(p.discussionStyle==='bullets'?'• ':(i+1)+'. ')+point).join('\n');
  const fields=[
   ['Plan',p=>plans[p.plan]||p.plan],['Quotation Date',p=>p.quoteDate],
   ['Policy Term',p=>p.term+' years'],['Payment Frequency',p=>p.mode],
   ['Sum Assured',p=>formatMoney(p.sumAssured)],['Premium per Payment',p=>formatMoney(p.premium)],
   ['Extra Benefits',p=>(p.riders||[]).map(r=>r.name).join(', ')],
   ['Age',p=>p.ageNearestBirthday],['Rate-book Age',p=>p.ratingAge],
   ...[...new Set(selected.flatMap(p=>quoteTotals(p).map(([label])=>label)))].map(label=>[label,p=>quoteTotals(p).find(row=>row[0]===label)?.[1]]),
   ['Discussion Details',list]
  ];
  return fields.map(([heading,value])=>[heading,...selected.map(p=>value(p)||'—')]);
 }
 const headers=individual?['Feature','Proposal']:['Feature','Proposal A','Proposal B'];
 const hiddenFields=new Set();
 const reportRowsSelected=()=>reportRows().filter(([field])=>!hiddenFields.has(field));
 let paper,orientation,downloadPDF;
 if(calculator){
  const options=document.createElement('div');options.className='grid';
  options.innerHTML=select('quotePaper','Paper size',[['A4','A4'],['A3','A3'],['letter','Letter'],['legal','Legal'],['tabloid','Tabloid']].map(([v,label])=>option(v,label)).join(''))+
   select('quoteOrientation','Orientation',option('portrait','Portrait')+option('landscape','Landscape'));
  body.insertBefore(options,actions);paper=options.querySelector('[name=quotePaper]');orientation=options.querySelector('[name=quoteOrientation]');
 }
 const print=btn(calculator?'Print':'PDF / Print',()=>{
  const selected=individual?[individual]:[saved.find(p=>p.id===first.value),saved.find(p=>p.id===second.value)];
  const win=window.open('','_blank');
  if(!win){alert('Allow pop-ups to print or save this proposal as PDF.');return;}
  win.opener=null;
  const rows=reportRowsSelected().filter(row=>row[0]!=='Discussion Details');
  const showDiscussion=!hiddenFields.has('Discussion Details')&&selected.some(p=>p.discussionPoints?.length);
  const detail=selected.map((p,index)=>{
   const tag=p.discussionStyle==='bullets'?'ul':'ol';
   return (selected.length>1?'<h3>'+esc(headers[index+1])+'</h3>':'')+
    '<'+tag+'>'+ (p.discussionPoints||[]).map(point=>'<li dir="auto">'+esc(point)+'</li>').join('')+'</'+tag+'>';
  }).join('');
  const tableHtml=rows.length?'<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(row=>'<tr>'+row.map(value=>'<td dir="auto">'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'';
  win.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'+esc(nxReportFilename(title,c.name))+'</title><style>'+
   '@page{size:'+(calculator?paper.value+' '+orientation.value:'A4 landscape')+';margin:10mm}body{font:12pt Arial,sans-serif;color:#142336}h1{font-size:19pt;margin:0 0 6pt}h2{font-size:14pt;margin:0 0 6pt}h3{font-size:12pt}'+
   (calculator&&orientation.value==='portrait'||!showDiscussion?'.layout{display:block}.facts{width:100%}.discussion{margin-top:12pt;font-size:12pt}':'.layout{display:table;width:100%;table-layout:fixed}.facts,.discussion{display:table-cell;vertical-align:top}.facts{width:38%;padding-inline-end:14px}.discussion{font-size:22pt}')+'.discussion ol,.discussion ul{padding:0;list-style-position:inside}.discussion li{text-align:start;margin-block:0 9pt;white-space:pre-wrap;overflow-wrap:anywhere;break-inside:avoid}'+
   'table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:10pt}td,th{border:1px solid #cbd5e1;padding:4px;overflow-wrap:anywhere;text-align:start}th{background:#eef3f9}footer{margin-top:14pt;border-top:1px solid #cbd5e1;padding-top:8pt;break-inside:avoid}</style></head><body>'+
   '<h1 dir="auto">'+esc(officeHeading())+'</h1><h2>'+esc(title)+' — '+esc(c.name)+'</h2><div class="layout">'+(tableHtml?'<div class="facts">'+tableHtml+'</div>':'')+
   (showDiscussion?'<div class="discussion"><h2>Discussion Details</h2>'+detail+'</div>':'')+'</div>'+
   '<footer>'+esc(generatedLine())+'<br>'+esc(contactLine())+'<br><small>NEXURA+ · Tech That Works Your Way</small></footer></body></html>');
  win.document.close();win.focus();win.print();
 },actions);
 if(calculator)downloadPDF=btn('Download PDF',()=>{
  try{
   const rows=reportRowsSelected();
   if(!rows.length)return;
   const blob=window.NexuraReportPDF.generate({headers,rows:[...rows,['For details contact',contactLine()],['Generated by',generatedLine()]],paper:paper.value,orientation:orientation.value,identity:{office:officeHeading(),name:nameField.value.trim()||'N/A'},stamp:nxFormatDateTime(),title:title+' — '+c.name});
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=nxReportFilename(title,c.name)+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(error){alert('PDF download failed: '+error.message);}
 },actions);
 const share=btn('Share via WhatsApp',()=>{
  const formatted=reportRowsSelected().map(([heading,...values])=>heading+'\n'+values.map((value,i)=>(individual?'':headers[i+1]+': ')+value).join('\n'));
  const message=[officeHeading(),title+' - '+c.name,...formatted,generatedLine(),contactLine()].join('\n\n');
  if(confirm('Open WhatsApp to share this proposal with a recipient you select?'))window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
 },actions);
 function render(){
  const rows=reportRows();
  print.disabled=share.disabled=!reportRowsSelected().length;if(downloadPDF)downloadPDF.disabled=print.disabled;
  output.innerHTML=rows.length?table(headers,rows,row=>'<tr>'+row.map((value,i)=>i?'<td dir="auto" class="nx-proposal-value">'+esc(value)+'</td>':'<th scope="row"><label class="nx-report-toggle"><input type="checkbox" role="switch" '+(!hiddenFields.has(value)?'checked ':'')+'data-proposal-report-field="'+esc(value)+'"> '+esc(value)+'</label></th>').join('')+'</tr>'):'<p>Select two different proposals.</p>';
  for(const toggle of output.querySelectorAll('[data-proposal-report-field]'))toggle.onchange=()=>{
   const name=toggle.dataset.proposalReportField;
   if(toggle.checked)hiddenFields.delete(name);else hiddenFields.add(name);
   print.disabled=share.disabled=!reportRowsSelected().length;if(downloadPDF)downloadPDF.disabled=print.disabled;
  };

 }
 if(!individual){first.onchange=()=>{loadContact();render();};second.onchange=render;}
 render();
}
function pendingPayments(c){return payments(c).filter(p=>!posted(p));}
function canIssue(c){const person=c&&get('staff',c.staff);return can()&&c&&!c.deletedAt&&person&&!person.deletedAt&&!person.archivedAt&&person.designation==='Sales Representative';}
function rowActions(c){
 const key=esc(c.id),pending=pendingPayments(c).length;
 return '<div class="nx-row-actions"><button type="button" class="secondary small" data-client-profile="'+key+'">Profile</button>'+
  (can()?'<button type="button" class="secondary small" data-client-proposal="'+key+'">Add Proposal</button><button type="button" class="'+(pending?'primary':'secondary')+' small" data-client-submission="'+key+'">'+(pending?'Proceed Next':'Add Submission')+'</button>':'')+'</div>';
}
function bindRowActions(host){
 host.querySelectorAll('[data-client-proposal]').forEach(b=>b.onclick=()=>{const c=get('customers',b.dataset.clientProposal);if(c&&!c.deletedAt&&can())proposalForm(c);});
 host.querySelectorAll('[data-client-submission]').forEach(b=>b.onclick=()=>{const c=get('customers',b.dataset.clientSubmission);if(!c||c.deletedAt||!can())return;const pending=pendingPayments(c);if(pending.length)issue(c,pending[0].id);else paymentForm(c,'',true);});
 host.querySelectorAll('[data-client-payment-clearance]').forEach(b=>b.onclick=()=>{const c=get('customers',b.dataset.paymentClient);if(c)chequeClearanceForm(c,b.dataset.clientPaymentClearance);});
 host.querySelectorAll('[data-client-payment-proceed]').forEach(b=>b.onclick=()=>{const c=get('customers',b.dataset.paymentClient);if(c)issue(c,b.dataset.clientPaymentProceed);});
}
function choosePolicyCustomer(customerId=''){
 if(!can())return false;
 if(customerId){const c=get('customers',customerId);return issue(c,'',null,true);}
 const available=db.customers.filter(c=>canIssue(c));
 modal('Issue Policy — Select Customer',select('customer','Customer / Client',option('','Select customer')+available.map(c=>option(c.id,c.name+' · '+(c.phone||'')+' · '+staffName(c.staff))).join(''),'required')+
  '<p class="muted">Issue directly without requiring a proposal or submission.</p><button type="button" class="secondary" id="nx-issue-new-customer">+ Add Customer</button>',d=>{
   if(!canIssue(get('customers',d.customer))){alert('Select a customer with an active Sales Representative.');return false;}
   setTimeout(()=>issue(get('customers',d.customer),'',null,true),0);return true;
  });
 const f=$('#editForm');f.setAttribute('data-no-save-shortcut','');f.querySelector('[type=submit]').textContent='Proceed Next';
 $('#nx-issue-new-customer').onclick=()=>{
  modal('Select Sales Representative',select('staff','Sales Representative',staffOptions(s=>s.designation==='Sales Representative'&&!s.archivedAt),'required'),d=>{
   if(get('staff',d.staff)?.designation!=='Sales Representative')return false;
   setTimeout(()=>customerForm('',newId=>choosePolicyCustomer(newId),d.staff),0);return true;
  });
  $('#editForm').setAttribute('data-no-save-shortcut','');$('#editForm').querySelector('[type=submit]').textContent='Proceed Next';
 };
 return true;
}
function paymentModeLabel(p){return p?.paymentMode==='cash'?'Cash':p?.paymentMode==='cheque'?'Cheque':'Not recorded';}
// Clearance is evidence about the cheque, not a second payment or business event.
const needsChequeClearance=p=>Boolean(p&&!p.deletedAt&&p.paymentMode==='cheque'&&!p.chequeClearanceDate);
function paymentStatusLabel(p){
 if(p?.paymentMode==='cash')return 'Cash received';
 if(p?.paymentMode!=='cheque')return 'Not recorded';
 if(p.chequeClearanceDate)return 'Cleared';
 return p.chequeClearanceBypassAt?'Pending clearance — issued without clearance':'Pending clearance';
}
function validClearanceDate(p,value){
 const valid=window.NexuraPremiumReminders.validDate;
 return valid(value)&&(!valid(p.date)||value>=p.date)&&value<=now();
}
const chequeIdentity=['paymentMode','accountNumber','chequeNumber','amount','date'];
const sameCheque=(a,b)=>chequeIdentity.every(k=>String(a?.[k]??'')===String(b?.[k]??''));
function recordChequeClearance(c,paymentId,day,expected=null){
 if(!can()||!c||c.deletedAt||get('customers',c.id)!==c)return false;
 const p=payments(c).find(x=>x.id===paymentId);
 if(!needsChequeClearance(p)){alert('This cheque is already cleared or unavailable.');return false;}
 if(expected&&!sameCheque(expected,p)){alert('Cheque details changed. Reopen the latest payment before marking clearance.');return false;}
 if(!validClearanceDate(p,day)){alert('Enter a valid cheque clearance date from payment date through today.');return false;}
 const stamp=new Date().toISOString();
 return persist(c,{payments:rows(c,'payments').map(x=>x.id===p.id?{...x,chequeClearanceDate:day,chequeClearedAt:stamp}:x),
  history:[...(c.history||[]),{date:stamp,event:'Cheque cleared — '+p.number+' · '+day}]});
}
function chequeClearanceForm(c,paymentId){
 const p=c&&payments(c).find(x=>x.id===paymentId);
 if(!can()||!c||c.deletedAt||!needsChequeClearance(p))return false;
 const expected={...p};
 modal('Cheque Clearance', '<p>'+esc(c.name)+' · '+esc(p.number)+' · '+esc(money(p.amount))+'</p>'+
  field('chequeClearanceDate','Cheque Clearance Date','date','required max="'+esc(now())+'"'+(p.date?' min="'+esc(p.date)+'"':'') )+
  '<p class="muted">Confirm the date the bank actually cleared this cheque. This updates payment status only; it does not issue or credit a policy again.</p>',d=>{
   const latest=get('customers',c.id);
   return recordChequeClearance(latest,paymentId,d.chequeClearanceDate,expected);
  });
 const form=$('#editForm');form.elements.chequeClearanceDate.value=now();form.querySelector('[type=submit]').textContent='Mark Cleared';
 return true;
}
function paymentRowActions(c,p){
 if(!can())return '';
 const attrs=' data-payment-client="'+esc(c.id)+'"';
 return '<div class="nx-row-actions">'+
  (needsChequeClearance(p)?'<button type="button" class="primary small" data-client-payment-clearance="'+esc(p.id)+'"'+attrs+'>Clearance</button>':'')+
  (!posted(p)&&canIssue(c)?'<button type="button" class="secondary small" data-client-payment-proceed="'+esc(p.id)+'"'+attrs+'>Proceed Next</button>':'')+
  (canDeleteProgress(c,'payments',p)?'<button type="button" class="secondary small" data-remove-client-payment="'+esc(p.id)+'"'+attrs+'>Delete</button>':'')+'</div>';
}
function paymentModeDetails(data){
 const mode=data.paymentMode;
 if(!['cash','cheque'].includes(mode))throw Error('Select Cash or Cheque payment mode');
 const result={paymentMode:mode,accountNumber:'',chequeNumber:''};
 if(mode==='cheque'){
  for(const key of ['accountNumber','chequeNumber']){
   const value=typeof data[key]==='string'?data[key].trim():'';
   if(!value||value.length>64||/[\x00-\x1f\x7f]/.test(value))throw Error('Enter a valid account number and cheque number (up to 64 characters each)');
   result[key]=value;
  }
 }
 return result;
}
function paymentText(c,p){const ch=p.channel||chain(c),sr=ch.find(x=>x.designation==='Sales Representative'),am=ch.find(x=>x.designation==='Area Manager');return ['Amount: '+p.amount,'Payment mode: '+paymentModeLabel(p),'Payment status: '+paymentStatusLabel(p),...(p.chequeClearanceDate?['Cheque clearance date: '+p.chequeClearanceDate]:[]),(p.numberType==='policy'?'Policy no : ':'Form no : ')+p.number,'Isr : '+(sr?.code||'—'),'Name: '+c.name,'A '+(am?.code||'—')].join('\n');}
function paymentForm(c,key='',proceed=false){
 if(!can()||!c||c.deletedAt)return;
 const old=payments(c).find(x=>x.id===key)||{},ch=old.channel||chain(c);
 if(key&&!old.id){alert('Submission is no longer available.');return;}
 nxCustomModal('payments',{...old,staff:c.staff},key?'Edit Submission':'Add Submission / Payment',
  select('proposalId','Proposal (optional)',option('','Direct payment')+proposals(c).map(p=>option(p.id,(plans[p.plan]||p.plan)+' — '+money(p.premium))).join(''))+
  field('date','Payment Date','date','required')+field('amount','Amount / Payment','number','required min="0.01" step="any"')+
  select('paymentMode','Payment Mode',(key&&!['cash','cheque'].includes(old.paymentMode)?option('','Not recorded — select mode'):'')+option('cash','Cash')+option('cheque','Cheque'),'required')+
  '<fieldset id="nx-cheque-details" hidden><legend>Cheque Details</legend>'+field('accountNumber','Account Number','text','maxlength="64" autocomplete="off"')+
  field('chequeNumber','Cheque Number','text','maxlength="64" autocomplete="off"')+'</fieldset>'+
  select('numberType','Number Type',option('form','Form Number')+option('policy','Policy Number'))+field('number','Form / Policy Number','text','required')+
  select('category','Premium Category',option('first','First Year')+option('second','Second Year')+option('renewal','Renewal'))+'<p>Name: '+esc(c.name)+'</p><p>Channel: '+esc(ch.map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>',d=>{
   if(posted(old)){alert('Already posted. Use policy record for review.');return false;}
   let details;try{details=paymentModeDetails(d);}catch(e){alert(e.message);return false;}
   if(d.proposalId)d.category='first';
   if(d.category!=='first'&&d.numberType!=='policy'){alert('Renewal requires policy number');return false;}
   const p={...old,...d,...details,id:old.id||id(),channel:ch,createdAt:old.createdAt||new Date().toISOString()};
   // Editing the cheque identity/amount/date invalidates clearance evidence.
   const resetClearance=old.chequeClearanceDate&&!sameCheque(old,p);
   p.chequeClearanceDate=p.paymentMode==='cheque'&&!resetClearance?old.chequeClearanceDate||'':'';
   p.chequeClearedAt=p.chequeClearanceDate?old.chequeClearedAt||'':'';
   const saved=saveClientProgress(c,{payments:old.id?rows(c,'payments').map(item=>item.id===p.id?p:item):[...rows(c,'payments'),p],
    ...(resetClearance?{history:[...(c.history||[]),{date:new Date().toISOString(),event:'Cheque clearance reset after payment details changed — '+p.number}]}:{})});
   if(saved&&proceed)setTimeout(()=>issue(get('customers',c.id),p.id),0);return saved;
  });
 const f=$('#editForm');
 if(proceed&&!key){const submit=f.querySelector('[type=submit]');submit.textContent='Save & Proceed Next';submit.onclick=()=>{proceed=true;};btn('Save Only',()=>{if(!f.reportValidity())return;proceed=false;f.requestSubmit();},submit.parentElement);}
 f.elements.date.value=old.date||now();
 for(const [k,v] of Object.entries(old))if(f.elements[k]&&typeof v!=='object')f.elements[k].value=v;
 f.elements.paymentMode.value=key?(['cash','cheque'].includes(old.paymentMode)?old.paymentMode:''):'cash';
 function chequeFields(){
  const cheque=f.elements.paymentMode.value==='cheque';
  $('#nx-cheque-details').hidden=!cheque;
  for(const name of ['accountNumber','chequeNumber']){
   const control=f.elements[name];control.disabled=!cheque;control.required=cheque;
  }
 }
 f.elements.paymentMode.onchange=chequeFields;chequeFields();
 f.elements.proposalId.onchange=()=>{const p=proposals(c).find(x=>x.id===f.elements.proposalId.value);if(p){f.elements.amount.value=p.premium;f.elements.category.value='first';}};
}
function anniversary(risk,n){const [y,m,d]=risk.split('-').map(Number);return new Date(Date.UTC(y+n,m-1,Math.min(d,new Date(Date.UTC(y+n,m,0)).getUTCDate()))).toISOString().slice(0,10);}
function issue(c,paymentId='',onIssued=null,direct=false){
 if(!canIssue(c)){alert('Policy issuance requires an active Sales Representative assigned to the customer.');return false;}
 const pending=pendingPayments(c).filter(p=>!direct||p.category==='first'),pay=pending.find(x=>x.id===paymentId);
 if(paymentId&&!pay){alert('Submission has already been posted or is unavailable.');return false;}
 nxCustomModal('policies',{staff:c.staff},'Policy Records — '+(direct?'Direct Policy Issue':'Issue / Post Payment'),
  '<div class="grid">'+select('paymentId','Submission',option('','Direct issue')+pending.map(p=>option(p.id,p.number+' — '+money(p.amount)+' · '+paymentStatusLabel(p))).join(''))+
  '<fieldset class="wide" id="nx-issue-cheque-clearance" hidden><legend>Cheque Clearance</legend><p id="nx-issue-cheque-status" role="status"></p>'+
  field('chequeClearanceDate','Cheque Clearance Date','date','max="'+esc(now())+'"')+
  '<label><input type="checkbox" name="proceedWithoutClearance" value="yes"> Proceed without clearance</label>'+
  '<p id="nx-issue-cheque-warning" class="muted">Only choose this option if you intend to issue/post the policy without confirmed cheque clearance. The cheque will remain pending.</p></fieldset>'+
  field('risk','Risk Date','date','required')+field('number','Policy Number','text','required')+
  field('plan','Plan / Table','text','required')+field('sumAssured','Sum Insured / SA','number','required min="1" step="any"')+
  field('premium','Premium (Rs.)','number','required min="0.01" step="any"')+field('term','Policy Term (years)','number','required min="1" max="85"')+
  select('mode','Premium Mode',Object.keys(window.NexuraRateBook.modes).map(v=>option(v,v)).join(''))+
  field('due','Next Premium Due Date','date','required')+
  select('premiumCategory','Premium Category',option('first','First Year')+(!direct&&!onIssued?option('second','Second Year')+option('renewal','Renewal'):''))+
  field('receiptDate','Payment / Credit Date','date','required')+'</div>'+
  '<p>'+esc(c.name)+' · '+esc(c.phone)+' · '+esc(c.guardianName)+' · '+esc(c.address)+'</p><p>'+esc(chain(c).map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>',d=>{
 if(!canIssue(c)||get('customers',c.id)!==c)return false;
 const date=window.NexuraPremiumReminders.validDate,isFirst=d.premiumCategory==='first';
 d.number=String(d.number||'').trim();
 if(!d.number||!Number.isFinite(+d.premium)||+d.premium<=0||!['first','second','renewal'].includes(d.premiumCategory)||!date(d.receiptDate)){alert('Enter valid policy number, premium and payment date.');return false;}
 const p=payments(c).find(x=>x.id===d.paymentId);
 if(d.paymentId&&(!p||posted(p))){alert('Submission already posted or unavailable');return false;}
 // Validate the deliberate decision before touching the policy, renewal or ledger.
 let clearancePatch={},clearanceActivity='';
 const override=d.proceedWithoutClearance==='yes', clearanceDay=d.chequeClearanceDate;
 if(needsChequeClearance(p)){
  if(override){
   if(clearanceDay){alert('Choose either a clearance date or proceed without clearance.');return false;}
   clearanceActivity='Issued / posted without cheque clearance — '+p.number;
  }else{
   if(!validClearanceDate(p,clearanceDay)){alert('Enter the cheque clearance date or select Proceed without clearance.');return false;}
   clearancePatch={chequeClearanceDate:clearanceDay};
   clearanceActivity='Cheque cleared — '+p.number+' · '+clearanceDay;
  }
 }
 // These are submission-specific fields, not policy form fields.
 delete d.proceedWithoutClearance;delete d.chequeClearanceDate;
 if((onIssued||direct)&&!isFirst){alert('Choose First Year to issue a new policy.');return false;}
 if(p&&p.category!==d.premiumCategory){alert('Category must match submission');return false;}
 const existing=db.policies.find(x=>nxDuplicateKey('policies',x)===nxDuplicateKey('policies',{number:d.number}));
 if(isFirst){
  const maxDue=date(d.risk)&&Number.isInteger(+d.term)&&+d.term>=1&&+d.term<=85?anniversary(d.risk,+d.term):'';
  if(existing||!maxDue||!String(d.plan||'').trim()||!Number.isFinite(+d.sumAssured)||+d.sumAssured<=0||!Object.hasOwn(window.NexuraRateBook.modes,d.mode)||!date(d.due)||d.due<=d.risk||d.due>maxDue){alert('Enter a unique policy number, plan, risk date, term, sum assured, valid premium mode and next due date within the term.');return false;}
  if(!p&&pendingPayments(c).some(item=>item.category==='first')&&!confirm('This customer has an unposted submission. Issue a separate policy independently, without using or clearing any existing payment? To use a cheque submission, select it above.'))return false;
 }else if(!existing||existing.deletedAt||existing.customer!==c.id){alert('Select existing policy number belonging to this customer');return false;}
 const before={...c},oldPolicies=db.policies,oldEvents=db.events,oldRenewals=db.renewals;
 let policy=existing;const stamp=new Date().toISOString(),channel=window.NexuraTeamPerformance.create(db).snapshot(c.staff);
 // One canonical new-policy write, including its business event; the same
 // in-memory snapshot is saved once before D1 synchronization.
 if(!policy){policy={...d,id:id(),number:d.number.trim(),customer:c.id,staff:c.staff,source:'issued',...(p?.paymentMode?{sourcePaymentMode:p.paymentMode}:{}),plan:String(d.plan).trim(),name:c.name,guardianName:c.guardianName,phone:c.phone,address:c.address,hierarchySnapshot:channel.map(x=>x.name+' ('+x.code+')').join(' / '),channel,createdAt:stamp};db.policies=[...oldPolicies,policy];db.events=[...oldEvents,{id:'business-'+policy.id,kind:'business',policy:policy.id,staff:c.staff,amount:d.premium,risk:d.risk,createdAt:stamp,channel}];}
 else{if(!p){alert('Create a submission first for renewal tracking');return false;}if(db.renewals.some(x=>x.paymentId===p.id)){alert('Payment already credited; reconcile the submission before retrying');return false;}
 const reminder=window.NexuraPremiumReminders,expected=reminder?.currentDue(policy);
 // Posting and advancing the reminder are distinct: partial/unallocated payments
 // must not accidentally mark the next installment as paid.
 if(expected){const patch=reminder.confirmCompletion(policy,expected,true);if(patch){policy={...policy,...patch};db.policies=oldPolicies.map(item=>item.id===policy.id?policy:item);}}
 db.renewals=[...oldRenewals,{id:id(),policy:policy.id,staff:policy.staff,amount:d.premium,date:d.receiptDate,category:d.premiumCategory,paymentId:p.id,...(p.paymentMode?{sourcePaymentMode:p.paymentMode}:{}),createdAt:stamp,channel:policy.channel}];}
 if(p){
  if(needsChequeClearance(p)&&override)clearancePatch={chequeClearanceBypassAt:stamp};
  else if(clearancePatch.chequeClearanceDate)clearancePatch.chequeClearedAt=stamp;
  c.payments=rows(c,'payments').map(x=>x.id===p.id?{...x,...clearancePatch,policyId:policy.id,postedAt:stamp}:x);
 }
 c.stage=stages[3];c.submissionAmount=payments(c).filter(x=>!x.policyId).reduce((n,x)=>n+Number(x.amount),0);c.submissionChecked=payments(c).some(x=>!x.policyId);c.history=[...(c.history||[]),...(clearanceActivity?[{date:stamp,event:clearanceActivity}]:[]),{date:stamp,event:'Posted '+d.premiumCategory+' — '+policy.number}];
 if(!save()){db.policies=oldPolicies;db.events=oldEvents;db.renewals=oldRenewals;for(const key of Object.keys(c))delete c[key];Object.assign(c,before);return false;}
 if(onIssued){
  try{
   if(!onIssued(policy))alert('Policy saved. Use Link Already Issued Policy to complete the subtask.');
  }catch(error){
   alert('Policy saved. The subtask could not be updated: '+error.message);
  }
 }
 return true;
 });const f=$('#editForm');
 f.elements.receiptDate.value=now();f.elements.paymentId.value=pay?.id||'';
 f.querySelector('[type=submit]').textContent=direct?'Issue Policy':'Save / Issue Policy';
 let manualDue=false;
 const intervals={Yearly:12,'Half yearly':6,Quarterly:3,Monthly:1,'Monthly by Banker’s Order':1};
 function nextDue(){if(!manualDue&&window.NexuraPremiumReminders.validDate(f.elements.risk.value))f.elements.due.value=window.NexuraPremiumReminders.months(f.elements.risk.value,intervals[f.elements.mode.value]||12);}
 function categoryFields(){
  const first=f.elements.premiumCategory.value==='first';
  for(const name of ['risk','plan','sumAssured','term','mode','due']){
   const input=f.elements[name];input.disabled=!first;input.parentElement.hidden=!first;
  }
  f.querySelector('[type=submit]').textContent=first?'Issue Policy':'Post Payment';
 }
 function clearanceFields(p,reset=true){
  const panel=$('#nx-issue-cheque-clearance'),status=$('#nx-issue-cheque-status'),day=f.elements.chequeClearanceDate,override=f.elements.proceedWithoutClearance;
  const ask=needsChequeClearance(p),cheque=p?.paymentMode==='cheque';
  panel.hidden=!cheque;$('#nx-issue-cheque-warning').hidden=!ask;
  if(reset){day.value='';override.checked=false;}
  day.min=p?.date||'';day.max=now();
  day.parentElement.hidden=!ask;override.parentElement.hidden=!ask;
  override.disabled=!ask;
  day.disabled=!ask||override.checked;day.required=ask&&!override.checked;
  status.textContent=!cheque?'':p.chequeClearanceDate?'Cleared on '+nxDateDisplay(p.chequeClearanceDate):override.checked?'Proceeding without clearance: cheque remains pending.':'Cheque is not cleared. Record clearance date or select Proceed without clearance.';
 }
 f.elements.proceedWithoutClearance.onchange=()=>clearanceFields(payments(c).find(x=>x.id===f.elements.paymentId.value),false);
 function fill(){
  const p=pending.find(x=>x.id===f.elements.paymentId.value),q=proposals(c).find(x=>x.id===p?.proposalId);
  if(p){f.elements.premiumCategory.value=p.category;f.elements.premium.value=q?.premium||p.amount;f.elements.receiptDate.value=p.date;f.elements.number.value=p.numberType==='policy'?p.number:'';}
  else f.elements.premiumCategory.value='first';
  if(q){f.elements.plan.value=q.plan;f.elements.sumAssured.value=q.sumAssured||'';f.elements.term.value=q.term||'';f.elements.mode.value=q.mode||'Yearly';}
  else if(!p){f.elements.plan.value=c.plan||'';f.elements.mode.value=Object.hasOwn(intervals,c.mode)?c.mode:'Yearly';}
  clearanceFields(p);categoryFields();nextDue();
 }
 f.elements.paymentId.onchange=fill;f.elements.premiumCategory.onchange=categoryFields;
 f.elements.mode.onchange=nextDue;f.elements.risk.onchange=nextDue;
 f.elements.due.oninput=()=>{manualDue=Boolean(f.elements.due.value);};
 fill();

 return true;
}
let returning='',active='';
function child(c,section,fn){returning=c.id;active=section;fn();}
function returnToClient(){if(!returning)return false;const i=returning,a=active;returning='';active='';if(document.body.classList.contains('nx-session-locked'))return false;open(i,a);return true;}
function issueClientFile(c){
 if(!can())return;
 const key='client-file-'+c.id;
 let file=get('files',key);
 if(!file){
  try{file=add('files',{id:key,title:c.name+' — Client File',name:c.name,phone:c.phone||'',address:c.address||'',
   customer:c.id,staff:c.staff||'',type:'File Record',status:'Available',date:now(),numberPending:true,
   workflowSource:{collection:'customers',recordId:c.id},sourceTitle:c.name});}
  catch(error){alert(error.message);return;}
 }
 if(file.deletedAt){alert('The linked client file was deleted. Open File Management to review it.');return;}
 nxFileNumberScreen(key);
}
function open(i,section=''){const c=get('customers',i);if(!c||c.deletedAt)return;const body=$('#modalBody'),ch=chain(c);body.innerHTML=nxCloseMarkup+'<h2>Customer Profile</h2><div class="nx-staff-hero"><div class="nx-staff-avatar">'+esc(window.NexuraStaffProfile.initials(c.name))+'</div><h2>'+esc(c.name)+'</h2><p>'+esc(c.guardianName||'—')+'</p><p>'+esc(c.phone||'—')+'</p><p>'+esc(c.address||'—')+'</p></div><div class="nx-staff-identifiers"><div><small>National ID / Form / Policy No.</small><strong>'+esc(c.nationalId||'—')+'</strong></div><div><small>Date of Birth</small><strong>'+esc(c.dob||'—')+'</strong></div></div><p>'+esc(ch.map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>';$('#closeModal').onclick=closeModal;const top=document.createElement('div');top.className='nx-profile-primary-actions';body.append(top);if(canIssue(c)){const issueButton=btn('Issue Policy',()=>child(c,'Policy Records',()=>issue(c,'',null,true)),top);issueButton.className='primary';}if(can())btn('Edit Customer',()=>child(c,'',()=>customerForm(i)),top);if(canDeleteClient(c)){const remove=btn('Delete Customer',()=>removeClient(c),top);remove.className='danger small';}
 if(canDeleteProgress(c,'proposals',null))btn('Delete Discussed Proposal (Legacy)',()=>removeClientProgress(c,'proposals',null),top);
 if(canDeleteProgress(c,'payments',null))btn('Delete Submission (Legacy)',()=>removeClientProgress(c,'payments',null),top);
 const pinned=db.staff.filter(s=>!s.deletedAt&&pinnedStaffIds(c).includes(s.id));
 const groups=[['Pinned Staff',pinned,s=>[s.name,s.code,s.designation].filter(Boolean).join(' · '),s=>staffProfile(s.id),[
  ['+ Pin Staff',()=>modal('Pin Customer to Staff',select('staff','Staff member',staffOptions(s=>!pinnedStaffIds(c).includes(s.id)),'required'),d=>setCustomerPin(c.id,d.staff,true))]
 ]],['Proposals',proposals(c),p=>[plans[p.plan]||p.plan,p.term+' years',money(p.premium)].join(' · '),p=>proposalForm(c,p.id),[['+ Add Proposal',()=>proposalForm(c)],['Compare Proposals',()=>proposalReview(c)]]],['Submissions / Payments',payments(c),p=>p.number+' · '+money(p.amount)+' · '+paymentModeLabel(p)+' · '+paymentStatusLabel(p)+(p.chequeClearanceDate?' · '+p.chequeClearanceDate:'')+(posted(p)?' · Posted':' · Pending'),p=>paymentForm(c,p.id),[['+ Add Submission',()=>paymentForm(c,'',true)],['Policy Issued',()=>issue(c)]]],['Policy Records',db.policies.filter(p=>p.customer===i),p=>p.number+' · '+money(p.premium),p=>window.NexuraGlobalSearch.viewRecord('policies',p.id),[['+ Direct Policy Entry',()=>issue(c,'',null,true)]]],['Tasks / Diary',db.tasks.filter(t=>t.customer===i),t=>t.title+' · '+t.status,t=>taskView(t.id),[['+ Add Task',()=>{taskForm();const f=$('#editForm');f.elements.customer.value=i;if(f.elements.staff)f.elements.staff.value=c.staff;}]]],['Finance',db.transactions.filter(t=>t.personType==='Customer'&&t.personId===i),t=>t.type+' · '+money(t.amount),t=>window.NexuraGlobalSearch.viewRecord('transactions',t.id),[['+ Credit',()=>transactionForm('Credit','',i)],['− Debit',()=>transactionForm('Debit','',i)]]],['File Records',db.files.filter(f=>f.customer===i&&!f.deletedAt),f=>f.title,f=>fileForm(f.id),[['Issue File Number',()=>issueClientFile(c)],['Add File with Details',()=>fileForm('',{customer:i,staff:c.staff,name:c.name,phone:c.phone,title:c.name+' — Client File'})]]],['Custom Lists',db.customLists.filter(l=>l.customer===i&&!l.deletedAt&&!l.archivedAt),l=>l.title,l=>window.NexuraOfficeTools.openListInProfile(l.id),[]]];
 if(can())nxProfileAdd(top,groups.map(([title,,, ,actions])=>[title,actions.map(([label,fn])=>[label,()=>child(c,title,fn)])]));
 body.insertAdjacentHTML('beforeend',window.NexuraCustomFields?.display('customers',c)||'');const host=document.createElement('div');body.append(host);
 for(const [title,records,desc,edit] of groups){
  if(!records.length)continue;
  const d=document.createElement('details');d.className='nx-staff-section';d.open=title===section;
  const heading=document.createElement('summary');heading.textContent=title+' ('+records.length+')';d.append(heading);
  if(title==='Proposals'||title==='Submissions / Payments'){const detailed=document.createElement('div');detailed.innerHTML=nxFullRecordTable(title==='Proposals'?'proposals':'payments',nxRecentRecords(records),()=>c);d.append(detailed);}
  const list=nxProfileRecords(d,records.length);
  if(title==='Proposals'&&records.length>=2)btn('Compare Proposals',()=>child(c,title,()=>proposalReview(c)),d);
  for(const p of nxRecentRecords(records)){const line=document.createElement('div');line.className='nx-staff-linked-row';const t=document.createElement('span');t.textContent=desc(p);line.append(t);if(title==='Proposals'){btn('Status',()=>child(c,title,()=>proposalStatusHistory(c,p)),line);btn('View / Share / Print',()=>child(c,title,()=>proposalReview(c,p.id)),line);if(can())btn('Edit',()=>child(c,title,()=>edit(p)),line);}else btn('View / Edit',()=>child(c,title,()=>edit(p)),line);if(title==='Pinned Staff'&&can())btn('Unpin',()=>{if(setCustomerPin(c.id,p.id,false))open(i,title);},line);if(title==='Proposals'&&canDeleteProgress(c,'proposals',p))btn('Delete',()=>removeClientProgress(c,'proposals',p),line);if(title==='Submissions / Payments'){if(can()&&needsChequeClearance(p))btn('Clearance',()=>child(c,title,()=>chequeClearanceForm(c,p.id)),line);btn('WhatsApp',()=>{if(confirm('Share payment details in WhatsApp?'))window.open('https://wa.me/?text='+encodeURIComponent(paymentText(c,p)),'_blank','noopener,noreferrer');},line);btn('PDF / Print',()=>pdf('Submission',[ 'Payment details'],paymentText(c,p).split('\n').map(x=>[x])),line);if(!posted(p)&&can()){btn('Policy Issued',()=>child(c,title,()=>issue(c,p.id)),line);if(canDeleteProgress(c,'payments',p))btn('Delete',()=>removeClientProgress(c,'payments',p),line);}}list.append(line);}host.append(d);
 }
 const attachment=document.createElement('details');attachment.className='nx-staff-section';attachment.innerHTML='<summary>Attachments & Activity History</summary><p>'+esc(c.attachmentName||'No attachment')+'</p>'+(c.attachmentId?'<div class="row start">'+['preview','download','share','delete'].map(a=>'<button class="secondary small" data-file-action="'+a+'">'+a+'</button>').join('')+'</div>':'')+table(['Date','Activity'],c.history||[],x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.event)+'</td></tr>');if(c.attachmentId||c.attachmentName||c.history?.length)body.append(attachment);attachFileButtons('customers',i);$('#modal').classList.remove('hidden');}
function openSearchRecord(customerId,collection,key){
 const customer=get('customers',customerId);if(!customer||customer.deletedAt)return;
 const record=(collection==='proposals'?proposals(customer):payments(customer)).find(item=>item.id===key);if(!record)return;
 if(collection==='proposals'){returning=customerId;active='Proposals';proposalStatusHistory(customer,record);}
 else if(can()&&!posted(record)){returning=customerId;active='Submissions / Payments';paymentForm(customer,key);}
 else{modal('Submission / Payment','<p>'+esc(paymentText(customer,record)).replace(/\n/g,'<br>')+'</p>',()=>false);$('#editForm [type=submit]').hidden=true;}
}
window.NexuraClientProfile=Object.freeze({openSearchRecord,premiumCalculator:()=>proposalForm({proposals:[]},'',true),proposalName:proposal=>plans[proposal.plan]||proposal.plan,open,renderProposalWorkspace,chooseRepresentative,choosePolicyCustomer,rowActions,bindRowActions,journeyStage,canDeleteClient,canDeleteProgress,removeClient,removeClientProgress,proposalForm,paymentForm,issue,returnToClient,clearReturn:()=>{returning='';active='';},hasReturn:()=>!!returning,paymentText,paymentModeLabel,paymentStatusLabel,needsChequeClearance,chequeClearanceForm,recordChequeClearance,paymentRowActions,anniversary});
})();