import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const team=require('../public/team-performance.js'), reminders=require('../public/premium-reminders.js');
const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const source=read('client-profile.js');
const staff=[
 {id:'sr',name:'SR',code:'01',designation:'Sales Representative',manager:'sm'},
 {id:'sm',name:'SM',code:'02',designation:'Sales Manager',manager:'ssm'},
 {id:'ssm',name:'SSM',code:'03',designation:'Senior Sales Manager',manager:'am'},
 {id:'am',name:'AM',code:'04',designation:'Area Manager'},
 {id:'other',name:'Other',code:'05',designation:'Sales Representative'}
];
function fixture(){
 const client={id:'c',name:'Test client',staff:'sr',stage:'Expected Client',payments:[],proposals:[]};
 const db={staff:structuredClone(staff),customers:[client],policies:[],events:[],renewals:[],performanceEntries:[]};
 const errors=[],form={elements:{},querySelector:()=>({textContent:''})},nodes=new Map();
 let submit,saveCount=0,saveOK=true,serial=0;
 const get=(coll,id)=>db[coll]?.find(r=>r.id===id);
 const window={NexuraRateBook:{modes:{Yearly:1,'Half yearly':.52,Quarterly:.27,Monthly:.09}},NexuraTeamPerformance:team,NexuraPremiumReminders:reminders};
 const ensure=name=>form.elements[name]??=( {value:'',parentElement:{hidden:false}} );
 const context={
  db,get,window,document:{body:{dataset:{nxRole:'super_admin'},classList:{contains:()=>false}}},
  nxCustomModal:(kind,record,title,html,fn)=>{submit=fn;if(html.includes('name="proceedWithoutClearance"'))ensure('proceedWithoutClearance');},
  modal:(title,html,fn)=>{submit=fn;},
  $:selector=>{if(selector==='#editForm')return form;if(!nodes.has(selector))nodes.set(selector,{});return nodes.get(selector);},field:name=>{ensure(name);return '';},select:name=>{ensure(name);return '';},
  option:()=>'',money:n=>'Rs. '+n,nxDateDisplay:v=>v,now:()=> '2026-12-30',stages:['Expected Client','Submission','Policy Records','Policy Records'],
  id:()=> 'record-'+(++serial),alert:m=>errors.push(m),confirm:()=>true,esc:v=>String(v??''),
  nxDuplicateKey:(collection,r)=>String(r.number??'').trim().toLowerCase().replace(/[\s-]/g,''),
  save:()=>{saveCount++;return saveOK;},nxSafeDelete:async()=>true,nxShowSuccess:()=>{},render:()=>{},closeModal:()=>{}
 };
 vm.runInNewContext(source,context);
 return {client,db,errors,form,api:window.NexuraClientProfile,context,nodes,submit:d=>submit(d),count:()=>saveCount,fail:()=>saveOK=false};
}
const draft=(fields={})=>({paymentId:'',number:'00123',risk:'2026-12-30',due:'2027-12-30',plan:'03',mode:'Yearly',term:'20',sumAssured:'100000',premium:'10000',premiumCategory:'first',receiptDate:'2026-12-30',...fields});
test('direct issuance stores one policy and one business event, credits every actual senior once, and rejects duplicate numbers',()=>{
 const f=fixture();assert.equal(f.api.issue(f.client,'',null,true),true);
 assert.equal(f.submit(draft()),true);
 assert.equal(f.count(),1);assert.equal(f.db.policies.length,1);assert.equal(f.db.events.length,1);
 assert.equal(f.db.policies[0].source,'issued');assert.equal(f.db.policies[0].due,'2027-12-30');
 for(const key of ['sr','sm','ssm','am']){const a=team.create(f.db).calculate(key);assert.equal(a.fresh,10000);assert.equal(a.nop,1);}
 assert.equal(team.create(f.db).calculate('other').nop,0);
 assert.equal(f.submit(draft({number:'001-23'})),false);assert.equal(f.db.policies.length,1);assert.equal(f.db.events.length,1);
});
test('a submitted proposal proceeds to the same policy writer and cannot be posted twice',()=>{
 const f=fixture();f.client.proposals.push({id:'q',plan:'03',premium:'10000',sumAssured:'100000',term:'20',mode:'Yearly'});
 f.client.payments.push({id:'pay',number:'FORM-1',numberType:'form',category:'first',amount:'10000',date:'2026-12-30',proposalId:'q'});
 assert.match(f.api.rowActions(f.client),/Proceed Next/);
 assert.equal(f.api.issue(f.client,'pay'),true);assert.equal(f.form.elements.paymentId.value,'pay');assert.equal(f.form.elements.plan.value,'03');
 assert.equal(f.submit(draft({paymentId:'pay'})),true);assert.equal(f.client.payments[0].policyId,f.db.policies[0].id);
 assert.equal(f.db.events.length,1);assert.equal(f.submit(draft({paymentId:'pay',number:'NEW'})),false);
 assert.match(f.api.rowActions(f.client),/Add Submission/);
});
test('invalid, unassigned and unauthorized issuance does not save, and failed local save restores all three collections',()=>{
 const f=fixture();f.api.issue(f.client,'',null,true);
 for(const input of [draft({risk:'not-a-date'}),draft({due:'2026-12-30'}),draft({premium:'0'}),draft({term:'0'}),draft({plan:''})])assert.equal(f.submit(input),false);
 const before=JSON.stringify(f.client);f.fail();assert.equal(f.submit(draft()),false);
 assert.equal(f.db.policies.length,0);assert.equal(f.db.events.length,0);assert.equal(JSON.stringify(f.client),before);
 f.context.document.body.dataset.nxRole='viewer';assert.equal(f.api.issue(f.client),false);assert.doesNotMatch(f.api.rowActions(f.client),/Add Proposal/);
 f.context.document.body.dataset.nxRole='super_admin';f.client.staff='missing';assert.equal(f.api.issue(f.client),false);
});
test('direct issue form calculates the next premium date from its payment mode and preserves explicit edits',()=>{
 const f=fixture();f.api.issue(f.client,'',null,true);
 const e=f.form.elements;e.risk.value='2026-12-31';e.risk.onchange();assert.equal(e.due.value,'2027-12-31');
 e.mode.value='Monthly';e.mode.onchange();assert.equal(e.due.value,'2027-01-31');
 e.due.value='2027-02-05';e.due.oninput();e.mode.value='Quarterly';e.mode.onchange();assert.equal(e.due.value,'2027-02-05');
});
test('customer row exposes three actions and expanded tables append operational controls after data',()=>{
 const f=fixture();const html=f.api.rowActions(f.client);assert.equal((html.match(/<button/g)||[]).length,3);
 assert.match(html,/Profile<\/button>.*Add Proposal<\/button>.*Add Submission<\/button>/);
 const code=read('record-columns.js'),app=read('app.js');
 const tableSource=app.slice(app.indexOf('function table(headers'),app.indexOf('// NEXURA+ Security Patch 04')).trim();
 const ctx=vm.createContext({window:{},esc:v=>String(v??''),nxAppText:v=>v});
 vm.runInContext(code+'\n'+tableSource,ctx);
 const expanded=vm.runInContext(`nxExpandedTable(['Name','Actions'],[{name:'Ali',note:'note'}],r=>'<tr><td>'+r.name+'</td><td><button>Profile</button></td></tr>',[{label:'Note',read:r=>r.note}])`,ctx);
 assert.match(expanded,/data-nx-column="Name".*data-nx-column="Note".*data-nx-column="Actions"/);
 assert.match(expanded,/<td>Ali<\/td>.*>note<\/td><td data-nx-action-cell="true"><button>Profile<\/button>/);
});
test('timed reminders use the same alert identity for due and notice, changing only when the recurring record advances',()=>{
 const code=read('daily-todo-reminder.js'),snippet=code.slice(code.indexOf('const officeClock='),code.indexOf('const sections='));
 const documentTime='2026-12-30';
 const db={tasks:[{id:'repeat',title:'Follow up',due:documentTime,dueTime:'10:00',reminder:documentTime+'T09:00',status:'Planned'}]};
 const ctx=vm.createContext({db,window:{},nxOfficeTimezone:'UTC',nxOfficeDay:d=>d.toISOString().slice(0,10),nxTaskDue:t=>t.due+'T'+t.dueTime});
 vm.runInContext(snippet,ctx);
 const at=time=>vm.runInContext('timedAlerts(new Date('+JSON.stringify(documentTime+'T'+time+':00Z')+'))',ctx);
 assert.equal(at('09:00').length,1);assert.equal(at('10:00').length,1);assert.equal(at('09:00')[0].key,at('10:00')[0].key);
 const original=at('09:00')[0].key;db.tasks[0].due='2026-12-31';db.tasks[0].reminder='2026-12-31T09:00';
 assert.equal(at('09:00').length,0);assert.notEqual(vm.runInContext('alertKey(db.tasks[0])',ctx),original);
});

test('expected customer safely removes only after all active proposal and submission records are removed',async()=>{
 const f=fixture(),c=f.client,api=f.api;
 assert.equal(api.canDeleteClient(c),true);
 c.proposals.push({id:'q',premium:10000});
 c.payments.push({id:'p',proposalId:'q',amount:10000,date:'2026-12-31'});
 assert.equal(api.journeyStage(c),'Submission');assert.equal(api.canDeleteClient(c),false);
 assert.equal(await api.removeClientProgress(c,'proposals',c.proposals[0],false),false);
 assert.equal(await api.removeClientProgress(c,'payments',c.payments[0],false),true);
 assert.ok(c.payments[0].deletedAt);assert.equal(c.submissionChecked,false);assert.equal(c.submissionAmount,0);
 assert.equal(c.stage,'Submission');assert.equal(api.canDeleteClient(c),false);
 assert.equal(await api.removeClientProgress(c,'proposals',c.proposals[0],false),true);
 assert.ok(c.proposals[0].deletedAt);assert.equal(c.stage,'Expected Client');assert.equal(c.proposalChecked,false);
 assert.equal(api.canDeleteClient(c),true);assert.equal(await api.removeClient(c),true);
 assert.ok(c.deletedAt);assert.equal(f.db.customers.length,1);assert.equal(api.canDeleteClient(c),false);
});
test('cancelling, stale policy issuance and failed save leave expected client intact',async()=>{
 const f=fixture();
 f.context.nxSafeDelete=async()=>false;
 assert.equal(await f.api.removeClient(f.client),false);assert.equal(f.count(),0);
 f.context.nxSafeDelete=async()=>{f.db.policies.push({id:'issued',customer:f.client.id});return true;};
 assert.equal(await f.api.removeClient(f.client),false);assert.equal(f.client.deletedAt,undefined);
 f.db.policies=[];f.context.nxSafeDelete=async()=>true;f.fail();
 assert.equal(await f.api.removeClient(f.client),false);assert.equal(f.client.deletedAt,undefined);
});
test('posted submission, its proposal and issued or legacy policy profiles cannot be removed',async()=>{
 const f=fixture(),c=f.client,api=f.api;
 c.proposals.push({id:'q'});c.payments.push({id:'p',proposalId:'q',policyId:'issued'});
 assert.equal(api.canDeleteProgress(c,'payments',c.payments[0]),false);
 assert.equal(api.canDeleteProgress(c,'proposals',c.proposals[0]),false);
 assert.equal(api.canDeleteClient(c),false);
 c.payments=[];c.proposals=[];c.stage='Policy Records';assert.equal(api.canDeleteClient(c),false);
 c.stage='Expected Client';f.db.policies.push({id:'historical',customer:c.id,deletedAt:'old'});
 assert.equal(api.canDeleteClient(c),false);
 f.db.policies=[];f.context.document.body.dataset.nxRole='viewer';assert.equal(api.canDeleteClient(c),false);
});
test('legacy checkbox-only discussion and submission can be cleared without losing archived history',async()=>{
 const f=fixture(),c=f.client,api=f.api;
 Object.assign(c,{stage:'Submission',proposalChecked:true,submissionChecked:true,submissionAmount:1000,submissionDate:'2026-12-31',plan:'03'});
 assert.equal(api.canDeleteClient(c),false);
 assert.equal(await api.removeClientProgress(c,'proposals',null,false),true);
 assert.equal(c.stage,'Submission');assert.equal(c.history[0].legacyDetails.plan,'03');
 assert.equal(await api.removeClientProgress(c,'payments',null,false),true);
 assert.equal(c.stage,'Expected Client');assert.equal(c.submissionAmount,0);assert.equal(c.history[1].legacyDetails.submissionAmount,1000);
 assert.equal(api.canDeleteClient(c),true);
});

const chequePayment=(extra={})=>({id:'cheque-1',paymentMode:'cheque',accountNumber:'000123456',chequeNumber:'000034',number:'FORM-01',numberType:'form',category:'first',date:'2026-12-28',amount:'10000',...extra});
test('clearance action validates the actual date and saves only the payment status before normal issuance',()=>{
 const f=fixture(),c=f.client,api=f.api;const payment=chequePayment();c.payments.push(payment);
 assert.match(api.paymentRowActions(c,payment),/Clearance/);
 assert.equal(api.paymentStatusLabel(payment),'Pending clearance');
 assert.equal(api.chequeClearanceForm(c,payment.id),true);
 assert.equal(f.form.elements.chequeClearanceDate.value,'2026-12-30');
 for(const day of ['2026-12-27','2026-12-31','', '2026-02-30'])assert.equal(f.submit({chequeClearanceDate:day}),false);
 assert.equal(f.submit({chequeClearanceDate:'2026-12-29'}),true);
 assert.equal(f.count(),1);assert.equal(f.db.policies.length,0);assert.equal(f.db.events.length,0);assert.equal(f.db.renewals.length,0);
 assert.equal(api.paymentStatusLabel(c.payments[0]),'Cleared');assert.equal(c.payments[0].chequeClearanceDate,'2026-12-29');
 assert.doesNotMatch(api.paymentRowActions(c,c.payments[0]),/>Clearance</);
 api.issue(c,payment.id);assert.equal(f.form.elements.chequeClearanceDate.disabled,true);
 assert.equal(f.submit(draft({paymentId:payment.id})),true);
 assert.equal(f.db.policies[0].sourcePaymentMode,'cheque');assert.equal(f.db.events.length,1);assert.equal(c.payments[0].chequeClearanceDate,'2026-12-29');
 assert.equal(c.payments[0].chequeClearanceBypassAt,undefined);
 assert.equal(team.create(f.db).calculate('am').fresh,10000);
});
test('uncleared issue requires a date or deliberate bypass; explicit date saves clearance and one business event together',()=>{
 const f=fixture(),c=f.client,api=f.api;const p=chequePayment();c.payments.push(p);
 api.issue(c,p.id);let e=f.form.elements;
 assert.equal(e.chequeClearanceDate.required,true);assert.equal(e.proceedWithoutClearance.checked,false);
 const input=draft({paymentId:p.id});
 assert.equal(f.submit({...input}),false);
 assert.equal(f.submit({...input,chequeClearanceDate:'2026-12-31'}),false);
 assert.equal(f.submit({...input,chequeClearanceDate:'2026-12-29',proceedWithoutClearance:'yes'}),false);
 assert.equal(f.count(),0);assert.equal(f.db.policies.length,0);
 e.proceedWithoutClearance.checked=true;e.proceedWithoutClearance.onchange();assert.equal(e.chequeClearanceDate.disabled,true);assert.equal(e.chequeClearanceDate.required,false);
 e.proceedWithoutClearance.checked=false;e.proceedWithoutClearance.onchange();assert.equal(e.chequeClearanceDate.required,true);
 assert.equal(f.submit({...input,chequeClearanceDate:'2026-12-29'}),true);
 assert.equal(f.count(),1);assert.equal(c.payments[0].chequeClearanceDate,'2026-12-29');assert.equal(f.db.events.length,1);
 assert.equal(f.db.policies[0].chequeClearanceDate,undefined);
});
test('bypass posting leaves cheque pending; late clearance preserves audit and never credits a policy a second time',()=>{
 const f=fixture(),c=f.client,api=f.api,p=chequePayment();c.payments.push(p);
 api.issue(c,p.id);
 assert.equal(f.submit(draft({paymentId:p.id,proceedWithoutClearance:'yes'})),true);
 assert.match(api.paymentStatusLabel(c.payments[0]),/Pending clearance.*issued without clearance/);
 const bypass=c.payments[0].chequeClearanceBypassAt;
 assert.equal(bypass,c.payments[0].postedAt);assert.match(api.paymentRowActions(c,c.payments[0]),/>Clearance</);
 assert.doesNotMatch(api.paymentRowActions(c,c.payments[0]),/>Proceed Next</);
 const before=JSON.stringify([f.db.policies,f.db.events,f.db.renewals]);
 assert.equal(api.recordChequeClearance(c,p.id,'2026-12-30'),true);
 assert.equal(api.paymentStatusLabel(c.payments[0]),'Cleared');assert.equal(c.payments[0].chequeClearanceBypassAt,bypass);
 assert.equal(api.recordChequeClearance(c,p.id,'2026-12-30'),false);
 assert.equal(api.issue(c,p.id),false);assert.equal(JSON.stringify([f.db.policies,f.db.events,f.db.renewals]),before);
 assert.equal(team.create(f.db).calculate('sr').nop,1);
});
test('changing selected payments resets the clearance override; unauthorized and failed saves leave records unchanged',()=>{
 const f=fixture(),c=f.client,api=f.api;
 c.payments.push(chequePayment(),{id:'cash',paymentMode:'cash',number:'2',numberType:'form',category:'first',amount:5000,date:'2026-12-30'});
 api.issue(c,'cheque-1');const e=f.form.elements;
 e.proceedWithoutClearance.checked=true;e.proceedWithoutClearance.onchange();
 e.paymentId.value='cash';e.paymentId.onchange();assert.equal(e.proceedWithoutClearance.checked,false);assert.equal(e.chequeClearanceDate.disabled,true);
 e.paymentId.value='cheque-1';e.paymentId.onchange();assert.equal(e.chequeClearanceDate.required,true);assert.equal(e.proceedWithoutClearance.checked,false);
 f.context.document.body.dataset.nxRole='viewer';assert.equal(api.recordChequeClearance(c,'cheque-1','2026-12-30'),false);
 f.context.document.body.dataset.nxRole='super_admin';f.fail();
 const before=JSON.stringify(c);assert.equal(api.recordChequeClearance(c,'cheque-1','2026-12-30'),false);
 assert.equal(f.submit(draft({paymentId:'cheque-1',proceedWithoutClearance:'yes'})),false);
 assert.equal(JSON.stringify(c),before);assert.equal(f.db.policies.length,0);assert.equal(f.db.events.length,0);
});
