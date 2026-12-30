import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import helpers from '../public/premium-reminders.js';
const annual=()=>({id:'policy-1',number:'001',customer:'c1',staff:'s1',risk:'2026-06-15',term:20,mode:'Yearly',due:'2027-06-15',dueSchedule:Array.from({length:20},(_,i)=>(2027+i)+'-06-15'),premium:10000});
const {active,reminder,currentDue,nextInstallment,completion}=helpers;

test('20-year schedule produces zero reminders before the notice and one during, due and overdue',()=>{
 const p=annual();
 assert.equal(active([p],'2027-05-14').length,0);
 assert.equal(active([p],'2027-05-15').length,1);
 assert.equal(reminder(p,'2027-05-15').notice,'2027-05-15');
 assert.equal(reminder(p,'2027-06-14').status,'Upcoming');
 assert.equal(reminder(p,'2027-06-15').status,'Due Today');
 for(const date of ['2027-06-16','2028-06-15','2035-06-15']){
  const entries=active([p],date);
  assert.equal(entries.length,1);assert.equal(entries[0].reminder.status,'Overdue');assert.equal(entries[0].reminder.due,'2027-06-15');
 }
 assert.equal(p.dueSchedule.length,20);assert.equal(p.due,'2027-06-15');
});
test('completion advances same policy exactly once; next year is hidden until notice',()=>{
 let p=annual();const stamp='2027-06-15T09:00:00.000Z';
 const next=nextInstallment(p);assert.deepEqual(next,{next:'2028-06-15',finished:false,needsDate:false});
 const updated={...p,...completion(p,'2027-06-15',next.next,stamp)};
 assert.equal(updated.id,p.id);assert.equal(updated.due,'2028-06-15');assert.equal(updated.premiumReminderLastPaidDue,'2027-06-15');
 assert.equal(active([updated],'2027-06-16').length,0);assert.equal(active([updated],'2028-05-14').length,0);assert.equal(active([updated],'2028-05-15').length,1);
 assert.throws(()=>completion(updated,'2027-06-15','2028-06-15'),/changed/);
 assert.throws(()=>completion(updated,'2028-06-15','2030-06-15'),/schedule/);
 p={...updated,...completion(updated,'2028-06-15','2029-06-15',stamp)};
 assert.deepEqual(p.premiumReminderPaidDates,['2027-06-15','2028-06-15']);assert.equal(p.dueSchedule.length,20);
});
test('final scheduled installment closes the reminder without deleting the policy schedule',()=>{
 const p={...annual(),due:'2046-06-15'};
 assert.deepEqual(nextInstallment(p),{next:'',finished:true,needsDate:false});
 const done={...p,...completion(p,p.due,'')};
 assert.equal(done.premiumReminderClosed,true);assert.equal(done.due,'');assert.equal(currentDue(done),'');
 assert.equal(active([done],'2047-06-15').length,0);assert.equal(done.dueSchedule.length,20);
});
test('calendar month and configured days handle short months and per-policy overrides',()=>{
 const p={...annual(),due:'2028-03-31'};
 assert.equal(reminder(p,'2028-02-29','month').notice,'2028-02-29');
 assert.equal(reminder(p,'2028-02-29','30').notice,'2028-03-01');
 assert.equal(reminder({...p,premiumReminderLead:'7'},'2028-03-24','month').notice,'2028-03-24');
 assert.equal(active([{...p,premiumReminderLead:'7'}],'2028-03-23','month').length,0);
 assert.equal(active([{...p,premiumReminderLead:'7'}],'2028-03-24','month').length,1);
});
test('imported policies respect known billing modes and request verification for unknown modes',()=>{
 const imported={id:'legacy',due:'2028-01-31',mode:'Monthly',risk:'2027-01-31'};
 assert.equal(nextInstallment(imported).next,'2028-02-29');
 assert.equal(nextInstallment({...imported,due:'2028-02-29'}).next,'2028-03-31');
 assert.equal(nextInstallment({...imported,mode:'Half yearly'}).next,'2028-07-31');
 assert.equal(nextInstallment({...imported,mode:'Quarterly'}).next,'2028-04-30');
 const unknown={...imported,mode:''};
 assert.equal(nextInstallment(unknown).needsDate,true);
 assert.throws(()=>completion(unknown,unknown.due,'2028-01-31'),/after/);
 assert.equal(completion(unknown,unknown.due,'2029-01-31').due,'2029-01-31');
});
test('invalid, deleted, archived, closed and completed due dates never become duplicate reminders',()=>{
 const p=annual();
 assert.equal(active([{...p,deletedAt:'2027-01-01'},{...p,archivedAt:'2027-01-01'},{...p,archived:true},{...p,premiumReminderClosed:true}],'2030-01-01').length,0);
 assert.equal(currentDue({id:'invalid',due:'2027-02-30'}),'');
 assert.equal(currentDue({...p,premiumReminderLastPaidDue:p.due}),'2028-06-15');
});
test('browser projection is shared across reminder and To-Do views, only policy state changes on confirmation',()=>{
 const policy=annual(),db={policies:[policy],tasks:[{id:'legacy',policy:policy.id,due:'2027-06-15'}],renewals:[],customers:[{id:'c1',name:'Client'}]};
 const storage=new Map(),window={};let today='2027-05-15',approved=true,rendered=0;
 const ctx=vm.createContext({window,db,nxOfficeDay:()=>today,nxAccount:{key:k=>'account:'+k},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},get:(key,id)=>db[key].find(r=>r.id===id),money:String,canEditWorkflow:()=>true,confirm:()=>approved,prompt:()=>null,alert:()=>{},render:()=>rendered++,update:(key,id,patch)=>Object.assign(db[key].find(r=>r.id===id),patch)});
 vm.runInContext(readFileSync(new URL('../public/premium-reminders.js',import.meta.url),'utf8'),ctx);
 const api=window.NexuraPremiumReminders;assert.equal(api.visible().length,1);assert.equal(api.tasks().length,1);
 assert.equal(api.tasks()[0].id,'premium:policy-1');assert.equal(api.tasks()[0].due,api.visible()[0].reminder.due);
 approved=false;assert.equal(api.settle(policy.id,policy.due),false);assert.equal(policy.due,'2027-06-15');
 assert.equal(api.confirmCompletion(policy,policy.due,true),null);
 approved=true;assert.equal(api.settle(policy.id,policy.due),true);assert.equal(rendered,1);
 assert.equal(policy.due,'2028-06-15');assert.equal(db.tasks.length,1);assert.equal(db.renewals.length,0);
 assert.equal(api.tasks().length,0);today='2028-05-15';assert.equal(api.tasks().length,1);
 api.setEnabled(false);assert.equal(api.tasks().length,0);assert.equal(db.policies.length,1);
});
test('UI paths use the same canonical policy reminder and preserve legacy task exclusion',()=>{
 const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
 assert.match(read('tile1-diary-premiums.js'),/reminders\.visible\(\)/);
 assert.doesNotMatch(read('tile1-diary-premiums.js'),/dueSchedule\.map/);
 assert.match(read('app.js'),/NexuraPremiumReminders\?\.tasks\(\)/);
 assert.match(read('app.js'),/if\(t\.policy\)return false/);
 assert.doesNotMatch(read('app.js'),/function schedulePremium\(/);
 assert.match(read('client-profile.js'),/confirmCompletion\(policy,expected,true\)/);
 assert.match(read('daily-todo-reminder.js'),/NexuraPremiumReminders\?\.tasks\(\)/);
});
