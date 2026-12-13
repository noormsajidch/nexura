(()=>{'use strict';
const can=()=>!document.body.classList.contains('nx-session-locked')&&['admin','super_admin','editor','member','manager','staff'].includes(document.body.dataset.nxRole);
const rows=(c,k)=>Array.isArray(c[k])?c[k]:[];
const proposals=c=>rows(c,'proposals').filter(x=>!x.deletedAt);
const payments=c=>rows(c,'payments').filter(x=>!x.deletedAt);
const btn=(label,fn,host)=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=label;b.onclick=fn;host.append(b);return b;};
function chain(c){const out=[],seen=new Set();let cur=c.staff;while(cur&&!seen.has(cur)){seen.add(cur);const s=get('staff',cur);if(!s)break;out.push({id:s.id,name:s.name,code:s.code,designation:s.designation});cur=s.manager;}return out.reverse();}
function persist(c,fields){if(!can())return false;const old={...c};Object.assign(c,fields);if(!save()){for(const k of Object.keys(c))delete c[k];Object.assign(c,old);return false;}return true;}
function replace(c,k,item){const arr=rows(c,k);return persist(c,{[k]:arr.some(x=>x.id===item.id)?arr.map(x=>x.id===item.id?item:x):[...arr,item]});}
function chooseRepresentative(){modal('Select Client / Customer Representative First','<label>Search by name or code</label><input id="nx-rep-search" type="search" placeholder="Name or code"><div id="nx-rep-results"></div>'+select('staff','Sales Representative',staffOptions(s=>s.designation==='Sales Representative'),'required'),d=>{if(get('staff',d.staff)?.designation!=='Sales Representative')return false;const staff=d.staff;setTimeout(()=>customerForm('',null,staff),0);return true;});const f=$('#editForm');f.querySelector('[type=submit]').textContent='Proceed Next';$('#nx-rep-search').oninput=e=>{const q=e.target.value.toLowerCase();const matches=db.staff.filter(s=>s.designation==='Sales Representative'&&(s.name+' '+s.code).toLowerCase().includes(q));f.elements.staff.innerHTML=option('','Select representative')+matches.map(s=>option(s.id,s.name+' ('+s.code+')')).join('');};}
const plans={'01':'Whole Life Assurance','02':'Whole Life Limited Payment','03':'Endowment Assurance','05':'Three Payment Plan','06':'Joint Life Endowment','07':'Child Protection','09':'Single Premium Endowment','17':'Optional Maturity','18':'Rural Life','19':'Jeevan Sathi','24':'Term Assurance','25':'Single Premium Term','36':'Shad Abad','71':'Personnel Pension','73':'Sunehri','74':'Sadabahar','75':'Child Education & Marriage with FIB','76':'Child Education & Marriage','77':'Shehnai','78':'Muhafiz Plus','79':'Committee','81':'Golden Endowment','91':'Platinum Plus','TE':'Takaful Endowment','TG':'Takaful Golden','TP':'Takaful Platinum'};
function proposalForm(c,key=''){if(!can())return;const old=proposals(c).find(x=>x.id===key)||{};const engine=window.NexuraRateBook;
 modal(key?'Edit Proposal':'Add Proposal',field('dob','Date of Birth','date','required')+field('quoteDate','Quotation Date','date','required')+select('plan','Plan',Object.entries(plans).map(([k,v])=>option(k,k+' — '+v)).join(''))+field('term','Policy Term (years)','number','required min="1" max="85"')+select('mode','Premium Mode',Object.keys(engine.modes).map(v=>option(v,v)).join(''))+field('rate','Annual basic rate per Rs. 1,000','number','required min="0.01" step="0.01"')+'<p id="nx-rate-source" class="muted"></p><p class="nx-rate-warning">Note: Please verify with the latest official State Life rate book before final calculation, Rates remain editable for correction where required.</p><button type="button" class="secondary small" id="nx-rate-library">Reference Library</button>'+field('sumAssured','Sum Assured (Rs.)','number','min="1" step="1"')+field('budget','Premium Budget (Rs.)','number','min="1" step="1"')+'<div id="nx-riders"></div><button type="button" class="secondary" id="nx-rider-add">+ Add Extra Benefit</button><div class="row start"><button type="button" class="secondary" id="nx-calc-premium">Calculate Premium</button><button type="button" class="secondary" id="nx-calc-sum">Calculate Sum Assured</button></div>'+field('premium','Final Premium (Rs.)','number','required min="1" step="any"')+note('note','Internal Notes')+'<fieldset><legend>Client Discussion Details</legend><label>List style <select name="discussionStyle"><option value="numbered">Numbered</option><option value="bullets">Bullets</option></select></label><div id="nx-proposal-points"></div><button type="button" class="secondary small" id="nx-proposal-point-add">+ Add detail</button></fieldset><details><summary>Verified plan-specific calculation rules (required for other plans)</summary><label><input type="checkbox" name="confirmRules"> I have checked the official plan rules</label>'+field('feeRate','Annual fee per thousand','number','min="0" step="any"')+field('feeCap','Maximum annual fee','number','min="0" step="any"')+field('rebate','Rebate per thousand','number','min="0" step="any"')+field('threshold','Rebate threshold (SA)','number','min="0" step="any"')+field('factor','Payment mode factor','number','min="0.0001" step="any"')+'</details><p class="muted">Quotation only. Verify plan eligibility, rider conditions, fees and any manual rate against the insurer before sharing. Automatic catalog is partial.</p>',d=>{
 if(d.dob>now()||!d.sumAssured||!(+d.premium>0))return false;
 const riders=readRiders();const v=input();if(v.manualRules&&Object.values(v.manualRules).some(x=>x==='')){alert('Enter all verified plan rules');return false;}try{engine.premium(v);}catch(e){alert(e.message);return false;}const auto=engine.lookup(d.plan,engine.age(d.dob,d.quoteDate),+d.term);
 const discussionPoints=[...$('#nx-proposal-points').querySelectorAll('textarea')].map(input=>input.value.trim()).filter(Boolean);
 const record={...old,...d,riders,discussionPoints,id:old.id||id(),rateSource:auto&&+d.rate===auto.rate?(auto.source||'Nov 2025 p'+auto.page):'Manual / unverified',rateVersion:engine.version,manualRules:v.manualRules,ageNearestBirthday:engine.age(d.dob,d.quoteDate),createdAt:old.createdAt||new Date().toISOString()};const saved=rows(c,'proposals');
 return persist(c,{proposals:key?saved.map(p=>p.id===key?record:p):[...saved,record],dob:d.dob,proposalChecked:true});
 });
 const f=$('#editForm');if(old.manualRules&&f.elements.confirmRules)f.elements.confirmRules.checked=true;for(const [k,v] of Object.entries({...old,...(old.manualRules||{}),dob:old.dob||c.dob||'',quoteDate:old.quoteDate||now(),plan:old.plan||'03',mode:old.mode||'Yearly',term:old.term||20}))if(f.elements[k]&&typeof v!=='object')f.elements[k].value=v;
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
 function rider(r={}){const el=document.createElement('div');el.className='row';el.innerHTML='<input placeholder="Benefit name" required value="'+esc(r.name||'')+'"><input type="number" min="0" step="0.01" placeholder="Rate / 1000" required value="'+esc(r.rate??'')+'"><button type="button" class="secondary">Remove</button>';const pick=document.createElement('select');pick.setAttribute('aria-label','Supplementary benefit reference');pick.innerHTML=option('','Manual benefit')+['FIB 10%','ND','EM 100%','ADB','O.E.','TIR'].map(x=>option(x,x)).join('');pick.onchange=()=>{const name=pick.value;if(!name)return;el.querySelector('input').value=name;let rate=null;try{const a=engine.age(f.elements.dob.value,f.elements.quoteDate.value),p=f.elements.plan.value,t=+f.elements.term.value;if(name==='TIR'&&p==='03'&&t===20)rate=engine.referenceRate('TIR',a,20)?.rate;if(name==='FIB 10%'&&p==='03'&&t===20)rate=engine.referenceRate('FIB',a,20)?.rate;if(name==='ND'&&t===20)rate=engine.referenceRate('ND',a,20)?.rate;if(name==='EM 100%')rate=engine.referenceRate('EM',a,100)?.rate;if(name==='O.E.')rate=({'03':2,'81':2.22,'91':2.75})[p];if(name==='ADB')rate=({'81':2.78,'91':3.42})[p];}catch{}el.querySelector('input[type=number]').value=rate??'';};el.prepend(pick);el.querySelector('button').onclick=()=>el.remove();$('#nx-riders').append(el);}
 (old.riders||[]).forEach(rider);$('#nx-rider-add').onclick=()=>rider();
 function lookup(fill){try{const age=engine.age(f.elements.dob.value,f.elements.quoteDate.value),r=engine.lookup(f.elements.plan.value,age,+f.elements.term.value);$('#nx-rate-source').textContent='Age nearest birthday: '+age+' · '+(r?(r.source||'Rate Book page '+r.page):'Rate not yet transcribed; enter verified rate manually');if(fill)f.elements.rate.value=r?r.rate:'';}catch{$('#nx-rate-source').textContent='Enter date of birth and quotation date';if(fill)f.elements.rate.value='';}}
 for(const k of ['dob','quoteDate','plan','term'])f.elements[k].onchange=()=>lookup(true);
 const input=()=>({sum:f.elements.sumAssured.value,rate:f.elements.rate.value,plan:f.elements.plan.value,mode:f.elements.mode.value,riders:readRiders(),manualRules:f.elements.confirmRules?.checked?Object.fromEntries(['feeRate','feeCap','rebate','threshold','factor'].map(k=>[k,f.elements[k].value])):null});
 function calculate(reverse){try{const v=input();if(v.manualRules&&Object.values(v.manualRules).some(x=>x===''))throw Error('Enter all confirmed plan-specific rules');if(reverse)f.elements.sumAssured.value=engine.inverse(v,f.elements.budget.value);f.elements.premium.value=engine.premium({...v,sum:f.elements.sumAssured.value}).total;}catch(e){alert(e.message);}}
 $('#nx-calc-premium').onclick=()=>calculate(false);$('#nx-calc-sum').onclick=()=>calculate(true);lookup(!key);
}
function proposalReview(c,proposalId=''){
 const saved=proposals(c);
 const individual=saved.find(p=>p.id===proposalId);
 if(!individual&&saved.length<2){alert('Save at least two proposals to compare.');return;}
 const title=individual?'Proposal':'Proposal Comparison';
 const body=$('#modalBody');
 body.innerHTML='<div class="row"><h2>'+title+'</h2><button type="button" class="secondary" id="closeModal">Back to Customer</button></div><p>'+esc(c.name)+'</p>';
 $('#closeModal').onclick=closeModal;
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
 const disclaimer='Quotation only. Confirm final terms with the insurer.';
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
   ['Discussion Details',list]
  ];
  return fields.map(([heading,value])=>[heading,...selected.map(p=>value(p)||'—')]);
 }
 const headers=individual?['Feature','Proposal']:['Feature','Proposal A','Proposal B'];
 const print=btn('PDF / Print',()=>pdf(title+' - '+c.name,headers,reportRows(),{orientation:individual?'portrait':'landscape',caption:disclaimer}),actions);
 const share=btn('Share via WhatsApp',()=>{
  const formatted=reportRows().map(([heading,...values])=>heading+'\n'+values.map((value,i)=>(individual?'':headers[i+1]+': ')+value).join('\n'));
  const message=[title+' - '+c.name,...formatted,disclaimer].join('\n\n');
  if(confirm('Open WhatsApp to share this proposal with a recipient you select?'))window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
 },actions);
 function render(){
  const rows=reportRows();
  print.disabled=share.disabled=!rows.length;
  output.innerHTML=rows.length?table(headers,rows,row=>'<tr>'+row.map((value,i)=>i?'<td dir="auto" class="nx-proposal-value">'+esc(value)+'</td>':'<th scope="row">'+esc(value)+'</th>').join('')+'</tr>')+'<p class="muted">'+disclaimer+'</p>':'<p>Select two different proposals.</p>';
 }
 if(!individual){first.onchange=render;second.onchange=render;}
 render();
}
function paymentText(c,p){const ch=p.channel||chain(c),sr=ch.find(x=>x.designation==='Sales Representative'),am=ch.find(x=>x.designation==='Area Manager');return ['Amount: '+p.amount,(p.numberType==='policy'?'Policy no : ':'Form no : ')+p.number,'Isr : '+(sr?.code||'—'),'Name: '+c.name,'A '+(am?.code||'—')].join('\n');}
function paymentForm(c,key=''){if(!can())return;const old=payments(c).find(x=>x.id===key)||{},ch=old.channel||chain(c);modal(key?'Edit Submission':'Add Submission / Payment',select('proposalId','Proposal (optional)',option('','Direct payment')+proposals(c).map(p=>option(p.id,(plans[p.plan]||p.plan)+' — '+money(p.premium))).join(''))+field('date','Payment Date','date','required')+field('amount','Amount / Payment','number','required min="0.01" step="any"')+select('numberType','Number Type',option('form','Form Number')+option('policy','Policy Number'))+field('number','Form / Policy Number','text','required')+select('category','Premium Category',option('first','First Year')+option('second','Second Year')+option('renewal','Renewal'))+'<p>Name: '+esc(c.name)+'</p><p>Channel: '+esc(ch.map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>',d=>{if(old.policyId){alert('Already posted. Use policy record for review.');return false;}if(d.proposalId)d.category='first';if(d.category!=='first'&&d.numberType!=='policy'){alert('Renewal requires policy number');return false;}const p={...old,...d,id:old.id||id(),channel:ch,createdAt:old.createdAt||new Date().toISOString()};if(!replace(c,'payments',p))return false;return persist(c,{submissionChecked:true,submissionAmount:payments(c).filter(x=>!x.policyId).reduce((n,x)=>n+Number(x.amount),0),submissionDate:d.date});});
 const f=$('#editForm');f.elements.date.value=old.date||now();for(const [k,v] of Object.entries(old))if(f.elements[k]&&typeof v!=='object')f.elements[k].value=v;
 f.elements.proposalId.onchange=()=>{const p=proposals(c).find(x=>x.id===f.elements.proposalId.value);if(p){f.elements.amount.value=p.premium;f.elements.category.value='first';}};
}
function anniversary(risk,n){const [y,m,d]=risk.split('-').map(Number);return new Date(Date.UTC(y+n,m-1,Math.min(d,new Date(Date.UTC(y+n,m,0)).getUTCDate()))).toISOString().slice(0,10);}
function issue(c,paymentId='',onIssued=null){if(!can()||(onIssued&&get('staff',c.staff)?.designation!=='Sales Representative'))return false;const pending=payments(c).filter(p=>!p.policyId),pay=pending.find(x=>x.id===paymentId);modal('Policy Records — Issue / Post Payment',select('paymentId','Submission',option('','Direct issue')+pending.map(p=>option(p.id,p.number+' — '+money(p.amount))).join(''))+field('risk','Risk Date','date','required')+field('number','Policy Number','text','required')+field('sumAssured','Sum Insured / SA','number','min="1" step="any"')+field('premium','Premium (Rs.)','number','required min="0.01" step="any"')+field('term','Policy Term (years)','number','min="1" max="85"')+select('mode','Premium Mode',Object.keys(window.NexuraRateBook.modes).map(v=>option(v,v)).join(''))+select('premiumCategory','Premium Category',option('first','First Year')+option('second','Second Year')+option('renewal','Renewal'))+field('receiptDate','Payment / Credit Date','date','required')+'<p>'+esc(c.name)+' · '+esc(c.phone)+' · '+esc(c.guardianName)+' · '+esc(c.address)+'</p><p>'+esc(chain(c).map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>',d=>{
 if(!can()||get('staff',c.staff)?.designation!=='Sales Representative')return false;
 if(!d.number.trim()||!Number.isFinite(+d.premium)||+d.premium<=0||!['first','second','renewal'].includes(d.premiumCategory)){alert('Enter valid policy number and premium');return false;}const p=payments(c).find(x=>x.id===d.paymentId);if(d.paymentId&&(!p||p.policyId)){alert('Submission already posted or unavailable');return false;}
 if(onIssued&&d.premiumCategory!=='first'){alert('Choose First Year to issue a new policy for this subtask.');return false;}
 if(p&&p.category!==d.premiumCategory){alert('Category must match submission');return false;}
 const existing=db.policies.find(x=>String(x.number).trim().toLowerCase()===d.number.trim().toLowerCase());
 if(d.premiumCategory==='first'&&(existing||!Number.isInteger(+d.term)||+d.term<1||+d.term>85||!Number.isFinite(+d.sumAssured)||!(+d.sumAssured>0))){alert('New unique policy number, term and sum assured required');return false;}
 if(d.premiumCategory!=='first'&&(!existing||existing.customer!==c.id)){alert('Select existing policy number belonging to this customer');return false;}
 const before={...c},oldPolicies=db.policies,oldEvents=db.events,oldRenewals=db.renewals;
 let policy=existing;const stamp=new Date().toISOString(),channel=p?.channel||chain(c);
 if(!policy){const proposal=proposals(c).find(x=>x.id===p?.proposalId);policy={...d,id:id(),number:d.number.trim(),customer:c.id,staff:c.staff,source:'issued',plan:proposal?.plan||c.plan||'',name:c.name,guardianName:c.guardianName,phone:c.phone,address:c.address,hierarchySnapshot:channel.map(x=>x.name+' ('+x.code+')').join(' / '),channel,due:anniversary(d.risk,1),dueSchedule:Array.from({length:+d.term},(_,i)=>anniversary(d.risk,i+1)),createdAt:stamp};db.policies=[...oldPolicies,policy];db.events=[...oldEvents,{id:id(),kind:'business',policy:policy.id,staff:c.staff,amount:d.premium,risk:d.risk,createdAt:stamp,channel}];}
 else{if(!p){alert('Create a submission first for renewal tracking');return false;}if(db.renewals.some(x=>x.paymentId===p.id)){alert('Payment already credited; reconcile the submission before retrying');return false;}db.renewals=[...oldRenewals,{id:id(),policy:policy.id,staff:policy.staff,amount:d.premium,date:d.receiptDate,category:d.premiumCategory,paymentId:p.id,createdAt:stamp}];}
 if(p)c.payments=rows(c,'payments').map(x=>x.id===p.id?{...x,policyId:policy.id,postedAt:stamp}:x);
 c.stage=stages[3];c.submissionAmount=payments(c).filter(x=>!x.policyId).reduce((n,x)=>n+Number(x.amount),0);c.submissionChecked=payments(c).some(x=>!x.policyId);c.history=[...(c.history||[]),{date:stamp,event:'Posted '+d.premiumCategory+' — '+policy.number}];
 if(!save()){db.policies=oldPolicies;db.events=oldEvents;db.renewals=oldRenewals;Object.assign(c,before);return false;}
 if(onIssued){
  try{
   if(!onIssued(policy))alert('Policy saved. Use Link Already Issued Policy to complete the subtask.');
  }catch(error){
   alert('Policy saved. The subtask could not be updated: '+error.message);
  }
 }
 return true;
 });const f=$('#editForm');f.elements.receiptDate.value=now();f.elements.paymentId.value=pay?.id||'';
 function fill(){const p=pending.find(x=>x.id===f.elements.paymentId.value),q=proposals(c).find(x=>x.id===p?.proposalId);if(!p)return;f.elements.premiumCategory.value=p.category;f.elements.premium.value=q?.premium||p.amount;f.elements.receiptDate.value=p.date;if(p.numberType==='policy')f.elements.number.value=p.number;if(q){f.elements.sumAssured.value=q.sumAssured;f.elements.term.value=q.term;f.elements.mode.value=q.mode;}}
 f.elements.paymentId.onchange=fill;fill();
 return true;
}
let returning='',active='';
function child(c,section,fn){returning=c.id;active=section;fn();}
function returnToClient(){if(!returning)return false;const i=returning,a=active;returning='';active='';if(document.body.classList.contains('nx-session-locked'))return false;open(i,a);return true;}
function open(i,section=''){const c=get('customers',i);if(!c)return;const body=$('#modalBody'),ch=chain(c);body.innerHTML='<div class="row"><h2>Customer Profile</h2><button id="closeModal" class="secondary">Close</button></div><div class="nx-staff-hero"><div class="nx-staff-avatar">'+esc(window.NexuraStaffProfile.initials(c.name))+'</div><h2>'+esc(c.name)+'</h2><p>'+esc(c.guardianName||'—')+'</p><p>'+esc(c.phone||'—')+'</p><p>'+esc(c.address||'—')+'</p></div><div class="nx-staff-identifiers"><div><small>National ID / Form / Policy No.</small><strong>'+esc(c.nationalId||'—')+'</strong></div><div><small>Date of Birth</small><strong>'+esc(c.dob||'—')+'</strong></div></div><p>'+esc(ch.map(x=>x.name+' ('+x.code+')').join(' / '))+'</p>';$('#closeModal').onclick=closeModal;const top=document.createElement('div');body.append(top);if(can())btn('Edit Customer',()=>child(c,'',()=>customerForm(i)),top);
 const pinned=db.staff.filter(s=>!s.deletedAt&&pinnedStaffIds(c).includes(s.id));
 const groups=[['Pinned Staff',pinned,s=>[s.name,s.code,s.designation].filter(Boolean).join(' · '),s=>staffProfile(s.id),[
  ['+ Pin Staff',()=>modal('Pin Customer to Staff',select('staff','Staff member',staffOptions(s=>!pinnedStaffIds(c).includes(s.id)),'required'),d=>setCustomerPin(c.id,d.staff,true))]
 ]],['Proposals',proposals(c),p=>[plans[p.plan]||p.plan,p.term+' years',money(p.premium)].join(' · '),p=>proposalForm(c,p.id),[['+ Add Proposal',()=>proposalForm(c)],['Compare Proposals',()=>proposalReview(c)]]],['Submissions / Payments',payments(c),p=>p.number+' · '+money(p.amount)+(p.policyId?' · Posted':' · Pending'),p=>paymentForm(c,p.id),[['+ Add Submission',()=>paymentForm(c)],['Policy Issued',()=>issue(c)]]],['Policy Records',db.policies.filter(p=>p.customer===i),p=>p.number+' · '+money(p.premium),p=>window.NexuraGlobalSearch.viewRecord('policies',p.id),[['+ Direct Policy Entry',()=>issue(c)]]],['Tasks / Diary',db.tasks.filter(t=>t.customer===i),t=>t.title+' · '+t.status,t=>taskView(t.id),[['+ Add Task',()=>{taskForm();const f=$('#editForm');f.elements.customer.value=i;if(f.elements.staff){f.elements.staff.value=c.staff;const l=f.querySelector('.nx-staff-combobox');if(l)l.value=f.elements.staff.selectedOptions[0]?.textContent.trim()||'';}}]]],['Finance',db.transactions.filter(t=>t.personType==='Customer'&&t.personId===i),t=>t.type+' · '+money(t.amount),t=>window.NexuraGlobalSearch.viewRecord('transactions',t.id),[['+ Credit',()=>transactionForm('Credit','',i)],['− Debit',()=>transactionForm('Debit','',i)]]],['File Records',db.files.filter(f=>f.customer===i&&!f.deletedAt),f=>f.title,f=>fileForm(f.id),[['+ Add File',()=>{fileForm();$('#editForm').elements.customer.value=i;$('#editForm').elements.staff.value=c.staff;}]]],['Custom Lists',db.customLists.filter(l=>l.customer===i&&!l.deletedAt&&!l.archivedAt),l=>l.title,l=>window.NexuraOfficeTools.openListInProfile(l.id),[]]];
 let focus='';const host=document.createElement('div');body.append(host);function draw(){host.replaceChildren();for(const [title,records,desc,edit,actions] of groups){if(focus&&focus!==title)continue;const d=document.createElement('details');d.className='nx-staff-section';d.open=title===section||title===focus;const h=document.createElement('summary');h.textContent=title+' ('+records.length+')';d.append(h);for(const [label,fn] of actions.filter(([label])=>can()||label==='Compare Proposals'))btn(label,()=>child(c,title,fn),d);for(const p of [...records].reverse().slice(0,focus===title?records.length:5)){const line=document.createElement('div');line.className='nx-staff-linked-row';const t=document.createElement('span');t.textContent=desc(p);line.append(t);if(title==='Proposals'){btn('View / Share / Print',()=>child(c,title,()=>proposalReview(c,p.id)),line);if(can())btn('Edit',()=>child(c,title,()=>edit(p)),line);}else btn('View / Edit',()=>child(c,title,()=>edit(p)),line);if(title==='Pinned Staff'&&can())btn('Unpin',()=>{if(setCustomerPin(c.id,p.id,false))open(i,title);},line);if(title==='Proposals'&&can()&&!payments(c).some(x=>x.proposalId===p.id))btn('Delete',()=>{if(confirm('Delete proposal?')&&replace(c,'proposals',{...p,deletedAt:new Date().toISOString()}))open(i,title);},line);if(title==='Submissions / Payments'){btn('WhatsApp',()=>{if(confirm('Share payment details in WhatsApp?'))window.open('https://wa.me/?text='+encodeURIComponent(paymentText(c,p)),'_blank','noopener,noreferrer');},line);btn('PDF / Print',()=>pdf('Submission',[ 'Payment details'],paymentText(c,p).split('\n').map(x=>[x])),line);if(!p.policyId&&can())btn('Policy Issued',()=>child(c,title,()=>issue(c,p.id)),line);}d.append(line);}if(records.length>5||focus)btn(focus?'Back to All Sections':'Show All',()=>{focus=focus?'':title;draw();},d);host.append(d);}}
 draw();const attachment=document.createElement('details');attachment.className='nx-staff-section';attachment.innerHTML='<summary>Attachments & Activity History</summary><p>'+esc(c.attachmentName||'No attachment')+'</p>'+(c.attachmentId?'<div class="row start">'+['preview','download','share','delete'].map(a=>'<button class="secondary small" data-file-action="'+a+'">'+a+'</button>').join('')+'</div>':'')+table(['Date','Activity'],c.history||[],x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.event)+'</td></tr>');body.append(attachment);attachFileButtons('customers',i);$('#modal').classList.remove('hidden');}
window.NexuraClientProfile=Object.freeze({open,chooseRepresentative,proposalForm,paymentForm,issue,returnToClient,clearReturn:()=>{returning='';active='';},hasReturn:()=>!!returning,paymentText,anniversary});
})();