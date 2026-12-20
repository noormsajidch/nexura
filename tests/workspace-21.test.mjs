import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const read = name => readFile(new URL('../public/'+name,import.meta.url),'utf8');
const app = await read('app.js');
const ctx = vm.createContext({now:()=> '2026-12-20'});
vm.runInContext(app.slice(app.indexOf('function nxTaskStatus('),app.indexOf('function taskTable(')),ctx);

test('rescheduling an overdue task moves its unchanged reminder and returns it to planned',()=>{
 const record={due:'2026-12-18',reminder:'2026-12-17T09:30',status:'In process'};
 const result=ctx.nxRescheduleTask(record,{due:'2026-12-28',reminder:record.reminder,status:'In process'});
 assert.equal(result.status,'Planned');
 assert.equal(result.reminder,'2026-12-27T09:30');
 assert.equal(ctx.nxTaskStatus({...record,...result}),'Planned');
 assert.equal(ctx.nxTaskStatus(record),'Overdue');
 assert.equal(record.due,'2026-12-18');
});

test('explicit reminders and completed task status survive a due date update',()=>{
 const record={due:'2026-12-18',reminder:'2026-12-17T09:30',status:'Completed'};
 const change={due:'2026-12-28',reminder:'2026-12-25T10:30'};
 const result=ctx.nxRescheduleTask(record,change);
 assert.equal(result.reminder,change.reminder);
 assert.equal(ctx.nxTaskStatus({...record,...result}),'Completed');
 assert.equal(ctx.nxTaskStatus({due:'2026-12-20'}),'Due Today');
 assert.equal(ctx.nxTaskStatus({}),'Planned');
});

test('cashbook ledger sorts transactions chronologically and tracks cents',async()=>{
 const finance=vm.createContext({window:{}});
 vm.runInContext(await read('finance-overview.js'),finance);
 const records=[
  {id:'out',book:'a',date:'2026-12-20',type:'Debit',amount:'0.20'},
  {id:'in',book:'a',date:'2026-12-19',type:'Credit',amount:'0.10'},
  {id:'deleted',book:'a',date:'2026-12-19',amount:'15',deletedAt:'2026-12-20'}
 ];
 const rows=finance.window.NexuraFinance.ledger({id:'a',opening:'0.20'},records);
 assert.equal(rows.length,2);
 assert.equal(rows[0].record.id,'in');
 assert.equal(rows[0].balance,.3);
 assert.equal(rows[1].balance,.1);
});
