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
test('previous dated personal performance and opening baseline roll up, without overlapping live credits',()=>{
 const db=data();db.performanceEntries.push(entry('sr'),entry('sr',{kind:'baseline',periodStart:'2025-01-01',cutoff:'2026-08-31',fresh:2000,nop:3,renewal:100}));
 policy(db,'old','sr',{risk:'2026-08-01'});policy(db,'new');
 for(const id of ['sr','sm','ssm','am']){const a=create(db).calculate(id);assert.equal(a.fresh,13000);assert.equal(a.nop,6);assert.equal(a.renewal,600);}
});
test('inclusive historical manager total replaces covered junior totals, but personal manager business adds',()=>{
 const db=data();db.performanceEntries.push(entry('sr'),entry('sm',{performanceScope:'team',fresh:3000,nop:5,renewal:900}),entry('ssm',{fresh:500,nop:1,renewal:100}));
 let e=create(db);assert.equal(e.calculate('sr').fresh,1000);assert.equal(e.calculate('sm').fresh,3000);assert.equal(e.calculate('am').fresh,3500);assert.equal(e.calculate('am').nop,6);
 db.performanceEntries[1].performanceScope='personal';e=create(db);assert.equal(e.calculate('am').fresh,4500);assert.equal(e.calculate('am').nop,8);
 delete db.performanceEntries[1].performanceScope;assert.equal(create(db).calculate('am').fresh,3500);assert.match(create(db).calculate('am').warnings.join(' '),/Legacy manager/);
});
test('personal historical totals and live events remain on saved channel after transfer, new events use new channel',()=>{
 const db=data();const before=policy(db,'before');db.performanceEntries.push(entry('sr',{performanceChannel:create(db).snapshot('sr')}));
 db.staff.find(x=>x.id==='sr').manager='other';policy(db,'after');
 const e=create(db);assert.equal(e.calculate('am').fresh,11000);assert.equal(e.calculate('other').fresh,10000);assert.equal(e.calculate('sr').fresh,21000);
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
 assert.equal(a.fresh,2000);assert.equal(a.persistency,75);assert.equal(a.juniorsPromotion,2);assert.equal(e.calculate('sm').persistency,null);assert.equal(e.calculate('am',{start:'2026-01-01'}).fresh,10000);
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
