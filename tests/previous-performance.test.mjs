import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const profile=await readFile(new URL('../public/staff-profile.js',import.meta.url),'utf8');
const functionLine=name=>app.split('\n').find(l=>l.startsWith('function '+name+'('));
const people=[
 {id:'sr',code:'01',name:'SR',designation:'Sales Representative',manager:'sm'},
 {id:'sm',code:'02',name:'SM',designation:'Sales Manager',manager:'ssm'},
 {id:'ssm',code:'03',name:'SSM',designation:'Senior Sales Manager',manager:'am'},
 {id:'am',code:'04',name:'AM',designation:'Area Manager'}
];
test('previous performance entry is centralized in the subtab, and profiles retain read-only history',()=>{
 const build=new Function('tab','nxCanManageTeam','nxCanRecordPreviousPerformance','main','tabs','tabs2',functionLine('staff')+';return staff();');
 const main=(title,actions,content)=>title+actions+content,tabList=names=>names.join('|');
 let html=build('',()=>true,()=>true,main,tabList,tabList);
 assert.doesNotMatch(html,/id="nx-add-previous-performance"/);
 // An authorized staff login can record previous performance even without staff-edit permission.
 html=build('',()=>false,()=>true,main,tabList,tabList);
 assert.doesNotMatch(html,/Add Previous Performance/);assert.doesNotMatch(html,/data-open-staff/);
 html=build('Targets / Performance / Criteria',()=>true,()=>true,main,tabList,tabList);
 assert.match(html,/Criteria\|Target\|Previous Performance/);
 assert.doesNotMatch(build('',()=>false,()=>false,main,tabList,tabList),/id="nx-add-previous-performance"/);
 assert.match(app,/data-view-performance="\$\{esc\(x.id\)\}"/);
 assert.match(app,/data-view-performance.*openPerformance\(b.dataset.viewPerformance\)/s);
 assert.doesNotMatch(profile,/btn\('Add Previous Performance','performance'\)/);
 assert.doesNotMatch(profile,/case'performance'.*performanceForm\(i\)/);
 assert.match(profile,/Previous Performance \/ Opening Balance/);
});
function fixture(entries=[],permission=true){
 const db={staff:structuredClone(people),performanceEntries:structuredClone(entries)};
 let opened=null;const errors=[],controls=new Map();
 const fieldFor=name=>{if(!controls.has(name))controls.set(name,{value:''});return controls.get(name);};
 const elements=new Proxy({namedItem:fieldFor},{get:(obj,k)=>k in obj?obj[k]:fieldFor(k)});
 const form={elements};
 const fn=new Function('db','nxCanRecordPreviousPerformance','get','staffOptions','option','select','field','note','periodMetrics','nxCustomModal','$','now','alert','add','update',functionLine('performanceForm')+';return performanceForm;')(
 db,()=>permission,(collection,id)=>db[collection].find(r=>r.id===id),
 ()=>people.map(p=>p.id).join('|'),(value,label)=>value+' '+label,
 (name,label,options)=>name+' '+label+' '+options,(name,label)=>name+' '+label,(name,label)=>name+' '+label,
 [],(kind,record,title,markup,submit)=>{opened={title,markup,submit};},()=>form,()=> '2026-12-26',msg=>errors.push(msg),
 (collection,fields)=>db[collection].push({id:'new',...fields}),
 (collection,id,fields)=>Object.assign(db[collection].find(r=>r.id===id),fields)
 );
 return {db,errors,form,open:fn,modal:()=>opened};
}
test('all active designations are selectable and each new historical save captures only the chosen member',()=>{
 for(const person of people){
  const f=fixture();f.open(person.id);
  assert.equal(f.form.elements.staff.value,person.id);
  assert.match(f.modal().markup,/sr\|sm\|ssm\|am/);
  assert.match(f.modal().markup,/does not credit any senior or junior/);
  f.modal().submit({staff:person.id,kind:'period',periodStart:'2024-01-01',cutoff:'2024-12-31',fresh:'10000',nop:'1',performanceScope:'personal'});
  assert.equal(f.db.performanceEntries.length,1);
  assert.deepEqual(f.db.performanceEntries[0].performanceChannel.map(r=>r.id),[person.id]);
  assert.equal(f.db.performanceEntries[0].staff,person.id);
 }
});
test('editing older numeric history preserves entered numbers and removes obsolete attribution on save',()=>{
 const old={id:'old',staff:'sr',kind:'period',periodStart:'2024-01-01',cutoff:'2024-12-31',fresh:5000,performanceScope:'personal',performanceChannel:people};
 const f=fixture([old]);f.open('',old.id);
 assert.equal(f.form.elements.fresh.value,5000);
 f.modal().submit({...old,fresh:7000});
 assert.equal(f.db.performanceEntries.length,1);
 assert.equal(f.db.performanceEntries[0].fresh,7000);
 assert.deepEqual(f.db.performanceEntries[0].performanceChannel.map(r=>r.id),['sr']);
});
test('unverified sessions and unknown staff cannot add previous performance',()=>{
 const denied=fixture([],false);denied.open('sr');assert.equal(denied.modal(),null);
 const f=fixture();f.open();
 assert.equal(f.modal().submit({staff:'missing',kind:'period',performanceScope:'personal'}),false);
 assert.equal(f.db.performanceEntries.length,0);
});
