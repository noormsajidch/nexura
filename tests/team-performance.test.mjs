import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url),{create}=require('../public/team-performance.js');
const staff=[
 {id:'am',name:'AM',code:'01',designation:'Area Manager'},
 {id:'ssm',name:'SSM',code:'02',designation:'Senior Sales Manager',manager:'am'},
 {id:'sm',name:'SM',code:'03',designation:'Sales Manager',manager:'ssm'},
 {id:'sr',name:'SR',code:'04',designation:'Sales Representative',manager:'sm'},
 {id:'other',name:'Other',code:'05',designation:'Sales Representative'}
];
const data=()=>({staff:structuredClone(staff),policies:[],events:[],renewals:[],performanceEntries:[]});
const policy=(db,id,who='sr',options={})=>{
 const channel=create(db).snapshot(who),p={id,staff:who,source:'issued',customer:'customer-'+id,risk:'2026-09-01',channel,...options};
 db.policies.push(p);
 db.events.push({id:'event-'+id,kind:'business',policy:id,staff:who,risk:p.risk,amount:10000,channel});
 return p;
};
const entry=(staff,fields={})=>({staff,kind:'period',periodStart:'2024-01-01',cutoff:'2024-12-31',performanceScope:'personal',fresh:1000,nop:2,renewal:500,...fields});
test('each level gets Rs 10,000 and exactly one policy; no duplicate ledger or unrelated credit',()=>{
 const db=data();policy(db,'p');db.events.push({...db.events[0],id:'duplicate'});const old=JSON.stringify(db);
 const e=create(db);
 for(const id of ['sr','sm','ssm','am']){const a=e.calculate(id);assert.equal(a.fresh,10000);assert.equal(a.nop,1);assert.equal(a.renewal,0);}
 assert.equal(e.calculate('other').fresh,0);assert.equal(e.calculate('am').inherited.fresh,10000);assert.equal(e.calculate('sr').direct.fresh,10000);assert.equal(JSON.stringify(db),old);
});
test('multiple policies and renewals roll up independently and renewal does not increase NOP',()=>{
 const db=data();const p=policy(db,'p');policy(db,'second');
 db.renewals.push({id:'r',paymentId:'pay',policy:p.id,staff:'sr',amount:5000,date:'2026-11-01'},{id:'dup',paymentId:'pay',policy:p.id,staff:'sr',amount:5000,date:'2026-11-01'});
 const e=create(db);for(const id of ['sr','sm','ssm','am']){const x=e.calculate(id);assert.equal(x.fresh,20000);assert.equal(x.nop,2);assert.equal(x.renewal,5000);}
});
test('previous dated and opening balances stay on the selected profile, while live business credits each level',()=>{
 const db=data();db.performanceEntries.push(entry('sr'),entry('sr',{kind:'baseline',periodStart:'2025-01-01',cutoff:'2026-08-31',fresh:2000,nop:3,renewal:100}));
 policy(db,'old','sr',{risk:'2026-08-01'});policy(db,'new');
 const engine=create(db),sr=engine.calculate('sr');
 assert.equal(sr.fresh,13000);assert.equal(sr.nop,6);assert.equal(sr.renewal,600);
 for(const id of ['sm','ssm','am']){const a=engine.calculate(id);assert.equal(a.fresh,20000);assert.equal(a.nop,2);assert.equal(a.renewal,0);assert.deepEqual(a.historical,{fresh:0,renewal:0,nop:0});}
});
test('historical totals at every designation are independent, even with old saved hierarchy snapshots',()=>{
 const db=data(),old=create(db);
 db.performanceEntries.push(entry('sr',{fresh:10000,nop:1,performanceChannel:old.snapshot('sr')}),entry('sm',{performanceScope:'team',fresh:30000,nop:3,performanceChannel:old.snapshot('sm')}),entry('ssm',{fresh:50000,nop:5,performanceChannel:old.snapshot('ssm')}),entry('am',{fresh:70000,nop:7}));
 const before=JSON.stringify(db),e=create(db);
 for(const [id,fresh,nop] of [['sr',10000,1],['sm',30000,3],['ssm',50000,5],['am',70000,7]]){const a=e.calculate(id);assert.equal(a.fresh,fresh);assert.equal(a.nop,nop);assert.equal(a.inherited.fresh,0);assert.deepEqual(a.contributions.map(c=>c.staff),[id]);}
 assert.equal(JSON.stringify(db),before);
 delete db.performanceEntries[1].performanceScope;assert.equal(create(db).calculate('sm').fresh,30000);assert.equal(create(db).calculate('am').fresh,70000);
 assert.match(create(db).calculate('sm').warnings.join(' '),/Legacy manager/);
});
test('own inclusive history can prevent local overlapping live double credit but must not affect others',()=>{
 const db=data();
 db.performanceEntries.push(entry('sm',{performanceScope:'team',periodStart:'2026-01-01',cutoff:'2026-08-31',fresh:30000,nop:3}),entry('sr',{kind:'adjustment',performanceChannel:create(db).snapshot('sr'),fresh:5000,nop:1}));
 policy(db,'covered','sr',{risk:'2026-08-01'});policy(db,'new');
 const e=create(db);
 assert.equal(e.calculate('sm').fresh,40000);assert.equal(e.calculate('sm').nop,4);
 assert.equal(e.calculate('ssm').fresh,20000);assert.equal(e.calculate('am').fresh,20000);
 assert.equal(e.calculate('sr').fresh,25000);
 assert.equal(e.calculate('sm').historical.fresh,30000);
 assert.equal(e.calculate('am').historical.fresh,0);
});
test('live events retain saved issuance channels after transfer, historical totals remain personal',()=>{
 const db=data();const before=policy(db,'before');db.performanceEntries.push(entry('sr',{performanceChannel:create(db).snapshot('sr')}));
 db.staff.find(x=>x.id==='sr').manager='other';policy(db,'after');
 const e=create(db);assert.equal(e.calculate('am').fresh,10000);assert.equal(e.calculate('other').fresh,10000);assert.equal(e.calculate('sr').fresh,21000);
 assert.equal(e.members('am').some(s=>s.id==='sr'),false);assert.equal(before.channel.at(-1).id,'am');
});
test('legacy string snapshots resolve old chain, imports and deleted policies do not inflate business',()=>{
 const db=data();const p=policy(db,'legacy');delete p.channel;delete db.events[0].channel;p.hierarchySnapshot='SR (04) / SM (03) / SSM (02) / AM (01)';
 db.staff.find(x=>x.id==='sr').manager='other';
 policy(db,'imported','sr',{source:'bulk-import',performanceExcluded:true});policy(db,'deleted','sr',{deletedAt:'2026-10-10'});
 const e=create(db);assert.equal(e.calculate('am').fresh,10000);assert.equal(e.calculate('other').fresh,0);assert.equal(e.calculate('am').nop,1);
});
test('period filter and evidence: no summing persistency or junior qualification counts',()=>{
 const db=data();db.performanceEntries.push(entry('sr',{persistency:80,juniorsPromotion:1}),entry('am',{performanceScope:'personal',persistency:75,juniorsPromotion:2}));policy(db,'p');
 const e=create(db);const a=e.calculate('am',{start:'2024-01-01',end:'2024-12-31'});
 assert.equal(a.fresh,1000);assert.equal(a.persistency,75);assert.equal(a.juniorsPromotion,2);assert.equal(e.calculate('sm').persistency,null);assert.equal(e.calculate('am',{start:'2026-01-01'}).fresh,10000);
 assert.equal(e.calculate('am',{start:'2024-06-01',end:'2024-12-31'}).fresh,0);assert.ok(e.calculate('am',{start:'2024-06-01',end:'2024-12-31'}).warnings.length);
});
test('all review consumers share engine and new admin action is registered',async()=>{
 const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
 const [app,html,ui,review,verify,profile,team]=await Promise.all(['app.js','index.html','workspace-ui.js','promotion-review.js','promotion-integration.js','staff-profile.js','promotion-team-review.js'].map(read));
 assert.ok(html.indexOf('team-performance.js')<html.indexOf('app.js?v='));
 assert.match(app,/data-nx-tool="team-review"/);assert.match(ui,/NexuraOpenTeamReview/);assert.match(app,/NexuraTeamPerformance.create\(db\).calculate/);
 assert.match(review,/staffAchievements\(/);assert.match(verify,/staffAchievements\(/);assert.match(profile,/staffQualification\(s\)/);assert.match(team,/Recorded threshold met/);assert.match(team,/Promotion Review By Team/);
});
test('team review renders selected member, totals, detailed promotion gaps and blocks non-admins',async()=>{
 const db=data();policy(db,'p');db.criteria=[{id:'quota',designation:'Area Manager',title:'Annual quota',fresh:20000,nop:2}];db.targets=[];
 const elements=new Map();
 const el={hidden:true,innerHTML:'',className:'',id:'',querySelector(sel){if(!elements.has(sel))elements.set(sel,{innerHTML:'',textContent:''});return elements.get(sel);},replaceChildren(){this.innerHTML='';},scrollIntoView(){}};
 const document={body:{dataset:{nxRole:'admin'},classList:{contains:()=>false}},createElement:()=>el,querySelector:()=>({insertBefore(){}})};
 const window={NexuraTeamPerformance:{create}};
 const src=await readFile(new URL('../public/promotion-team-review.js',import.meta.url),'utf8');
 new Function('window','document','db','now',src)(window,document,db,()=> '2026-12-25');
 window.NexuraOpenTeamReview();assert.equal(el.hidden,false);
 elements.get('#nx-team-person').onchange({target:{value:'am'}});
 const html=elements.get('#nx-team-figures').innerHTML;
 assert.match(html,/Combined credited performance/);assert.match(html,/Rs\. 10,000/);assert.match(html,/Rs\. 20,000/);assert.match(html,/Outstanding/);assert.match(html,/3 active reporting team members/);
 elements.get('#nx-team-close').onclick();document.body.dataset.nxRole='staff';window.NexuraOpenTeamReview();assert.equal(el.hidden,true);
});

test('cutoff is inclusive, subsequent risk dates credit each recorded hierarchy level once',()=>{
 const db=data();for(const person of ['sr','sm','ssm','am'])db.performanceEntries.push(entry(person,{performanceScope:person==='sr'?'personal':'team',periodStart:'2026-01-01',cutoff:'2026-12-15',fresh:100000,nop:10,renewal:5000}));
 const early=policy(db,'early','sr',{risk:'2026-12-14'});policy(db,'cutoff','sr',{risk:'2026-12-15'});const next=policy(db,'next','sr',{risk:'2026-12-16',premium:12000});
 db.events.push({...db.events.at(-1),id:'duplicate-next'});
 db.renewals.push({id:'old-payment',paymentId:'old-payment',policy:early.id,staff:'sr',amount:900,date:'2026-12-15'},{id:'new-payment',paymentId:'new-payment',policy:next.id,staff:'sr',amount:2000,date:'2026-12-16'},{id:'dup-new-payment',paymentId:'new-payment',policy:next.id,staff:'sr',amount:2000,date:'2026-12-16'});
 const engine=create(db);
 for(const person of ['sr','sm','ssm','am']){
  const total=engine.calculate(person,{start:'2026-01-01',end:'2026-12-31'});
  assert.deepEqual([total.fresh,total.nop,total.renewal],[112000,11,7000]);
  const cutoffOnly=engine.calculate(person,{start:'2026-12-16',end:'2026-12-31'});
  assert.deepEqual([cutoffOnly.fresh,cutoffOnly.nop,cutoffOnly.renewal],[12000,1,2000]);
 }
 assert.deepEqual([engine.calculate('other').fresh,engine.calculate('other').nop],[0,0]);
});
test('a narrower target never resurrects policy credits covered by a wider historical period',()=>{
 const db=data();
 db.performanceEntries.push(entry('sr',{periodStart:'2026-01-01',cutoff:'2026-12-15',fresh:100000,nop:10}));
 policy(db,'previous','sr',{risk:'2026-12-10'});policy(db,'newer','sr',{risk:'2026-12-16'});
 const engine=create(db),narrow=engine.calculate('sr',{start:'2026-12-01',end:'2026-12-31'});
 assert.equal(narrow.fresh,10000);assert.equal(narrow.nop,1);assert.match(narrow.warnings.join(' '),/Covered live business is not counted again/);
 assert.equal(engine.assess('sr',{start:'2026-12-01',end:'2026-12-31',fresh:10000,nop:1},{asOf:'2026-12-31'}).complete,false);
 assert.equal(engine.assess('sr',{start:'2026-12-16',end:'2026-12-31',fresh:10000,nop:1},{asOf:'2026-12-31'}).complete,true);
});
test('risk-date and premium corrections on issued policy recalculate without duplicate FYP or NOP',()=>{
 const db=data();db.performanceEntries.push(entry('sr',{periodStart:'2026-01-01',cutoff:'2026-12-15',fresh:100000,nop:10}));
 const p=policy(db,'corrected','sr',{risk:'2026-12-15',premium:10000});
 assert.equal(create(db).calculate('sr').fresh,100000);
 p.risk='2026-12-16';p.premium=15000; // original event remains a dated issuance audit entry
 const after=create(db).calculate('sr');assert.equal(after.fresh,115000);assert.equal(after.nop,11);
 p.risk='2026-12-15';assert.equal(create(db).calculate('sr').fresh,100000);assert.equal(create(db).calculate('sr').nop,10);
});
test('all dated rules and standard targets dynamically progress, but unknown evidence cannot qualify',()=>{
 const db=data();
 db.performanceEntries.push(entry('sr',{periodStart:'2025-01-01',cutoff:'2025-12-31',fresh:80000,nop:8,renewal:1000,persistency:80}),entry('sr',{periodStart:'2026-01-01',cutoff:'2026-12-15',fresh:100000,nop:10,renewal:1000}));
 const rule={start:'2026-01-01',end:'2026-12-31',fresh:110000,nop:11,renewal:3000,yearRules:[{start:'2025-01-01',end:'2025-12-31',fresh:80000,nop:8,persistency:75}]};
 let engine=create(db);
 assert.equal(engine.assess('sr',rule,{asOf:'2026-12-31'}).complete,false);
 const p=policy(db,'new','sr',{risk:'2026-12-16'});db.renewals.push({id:'renewed',policy:p.id,amount:2000,date:'2026-12-20'});
 engine=create(db);const review=engine.assess('sr',rule,{asOf:'2026-12-31'});
 assert.equal(review.complete,true);assert.equal(review.checks.length,6);assert.ok(review.checks.every(c=>c.status==='Met'));
 assert.equal(engine.assess('sr',{...rule,persistency:75},{asOf:'2026-12-31'}).complete,false);
 // Expiring the target does not erase a qualification earned inside its period.
 assert.equal(engine.assess('sr',rule,{asOf:'2027-01-01'}).complete,true);
});
test('a recorded cutoff-only legacy opening balance blocks earlier risk dates and leaves later credit',()=>{
 const db=data();db.performanceEntries.push({staff:'sr',kind:'baseline',cutoff:'2026-12-15',performanceScope:'personal',fresh:50000,nop:5});
 policy(db,'before','sr',{risk:'2025-02-01'});policy(db,'day','sr',{risk:'2026-12-15'});policy(db,'after','sr',{risk:'2026-12-16'});
 const total=create(db).calculate('sr');assert.equal(total.fresh,60000);assert.equal(total.nop,6);
});

test('current-year credit, unposted submission pipeline and combined NOP stay distinct at every level',()=>{
 const db=data();
 db.performanceEntries.push(entry('sr',{periodStart:'2026-01-01',cutoff:'2026-06-30',fresh:20000,renewal:1000,nop:2}));
 policy(db,'covered','sr',{risk:'2026-06-30',number:'COVERED'});
 const p=policy(db,'current','sr',{number:'P-2026',paymentId:'posted-policy',premium:12000});
 policy(db,'old','sr',{risk:'2025-12-31'});
 policy(db,'future','sr',{risk:'2026-12-31'});
 policy(db,'unrelated','other');
 db.renewals.push({id:'r',paymentId:'posted-renewal',policy:p.id,staff:'sr',amount:500,date:'2026-09-20'});
 const pay=(id,extra={})=>({id,number:'FORM-'+id,numberType:'form',category:'first',date:'2026-10-01',amount:1000,...extra});
 db.customers=[
  {id:'c1',staff:'sr',payments:[
   pay('part1',{number:'123',proposalId:'proposal-a',amount:3000}),
   pay('part2',{number:' 1-23 ',amount:2000}),
   pay('new-case',{number:'456',amount:4000}),
   pay('renew',{category:'renewal',numberType:'policy',amount:600}),
   pay('second',{category:'second',numberType:'policy',amount:400}),
   pay('posted-policy'),pay('posted-renewal',{category:'renewal'}),
   pay('saved-post',{policyId:p.id,proposalId:'settled-proposal'}),
   pay('same-posted-proposal',{proposalId:'settled-proposal'}),
   pay('posted-time',{postedAt:'2026-10-01T10:00:00Z'}),
   pay('past',{date:'2025-12-31'}),pay('future',{date:'2026-12-31'}),
   pay('deleted',{deletedAt:'2026-10-02'}),pay('zero',{amount:0}),
   pay('new-case',{number:'456',amount:4000})
  ]},
  {id:p.customer,staff:'sr',payments:[pay('linked-by-number',{number:'p2026',numberType:'policy'})]},
  {id:'legacy',staff:'sr',submissionChecked:true,submissionAmount:500,submissionDate:'2026-08-01'},
  {id:'deleted',staff:'sr',deletedAt:'2026-10-02',payments:[pay('gone')]},
  {id:'other',staff:'other',payments:[pay('other')]},
 ];
 const original=JSON.stringify(db),engine=create(db);
 const sr=engine.currentYear('sr','2026-10-15');
 assert.deepEqual([sr.credited.fresh,sr.credited.renewal,sr.credited.nop],[32000,1500,3]);
 assert.deepEqual([sr.submission.fresh,sr.submission.renewal,sr.submission.nop],[9500,1000,3]);
 assert.deepEqual(sr.combined,{fresh:41500,renewal:2500,nop:6});
 assert.deepEqual(sr.policyNumbers,['P-2026']);
 for(const id of ['sm','ssm','am']){
  const a=engine.currentYear(id,'2026-10-15');
  assert.deepEqual([a.credited.fresh,a.credited.renewal,a.credited.nop],[22000,500,2]);
  assert.deepEqual(a.submission.inherited,{fresh:9500,renewal:1000,nop:3});
  assert.deepEqual(a.combined,{fresh:31500,renewal:1500,nop:5});
 }
 assert.equal(engine.currentYear('other','2026-10-15').submission.nop,1);
 assert.equal(engine.assess('sr',{start:'2026-01-01',end:'2026-10-15',fresh:40000,nop:6},{asOf:'2026-10-15'}).complete,false);
 assert.equal(JSON.stringify(db),original);
});
test('a new submission follows the current reporting channel while existing issued credit retains recorded channel',()=>{
 const db=data();policy(db,'old');
 db.staff.push({id:'sm2',designation:'Sales Manager',manager:'am'});
 db.staff.find(s=>s.id==='sr').manager='sm2';
 db.customers=[{id:'c',staff:'sr',payments:[{id:'p',category:'first',date:'2026-10-05',amount:5000,number:'1',numberType:'form'}]}];
 let engine=create(db);
 assert.equal(engine.currentYear('sm','2026-11-01').credited.nop,1);
 assert.equal(engine.currentYear('sm','2026-11-01').submission.nop,0);
 assert.equal(engine.currentYear('sm2','2026-11-01').submission.nop,1);
 assert.equal(engine.currentYear('sm2','2026-11-01').credited.nop,0);
 assert.equal(engine.currentYear('am','2026-11-01').combined.nop,2);
 policy(db,'posted','sr',{customer:'c',paymentId:'p',risk:'2026-10-05',number:'001',premium:5000});
 engine=create(db);
 assert.deepEqual(engine.currentYear('sm2','2026-11-01').combined,{fresh:5000,renewal:0,nop:1});
 assert.equal(engine.currentYear('sm2','2026-11-01').submission.nop,0);
 assert.throws(()=>engine.currentYear('sr','2026-02-30'),/valid report date/);
});
