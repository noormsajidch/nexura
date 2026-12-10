import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const start=source.indexOf('function pinnedStaffIds(');
const end=source.indexOf('function choosePolicyStep(',start);

function workspace(role='staff'){
 const customer={id:'customer',staff:'representative'};
 const task={id:'task',customer:customer.id,status:'Planned',subtasks:[{text:'Revival',done:false},{text:'Get contact',done:false}]};
 const db={customers:[customer],staff:[{id:'manager'}],tasks:[task]};
 const get=(collection,id)=>db[collection].find(record=>record.id===id);
 const context=vm.createContext({
  get,
  update:(collection,id,fields)=>Object.assign(get(collection,id),fields),
  document:{body:{classList:{contains:()=>false},dataset:{nxRole:role}}}
 });
 vm.runInContext(source.slice(start,end),context);
 return {context,customer,task};
}

test('customer pins are idempotent and preserve the representative',()=>{
 const {context,customer}=workspace();
 assert.equal(context.setCustomerPin('customer','manager',true),true);
 assert.equal(context.setCustomerPin('customer','manager',true),true);
 assert.equal(customer.pinnedStaffIds.join(','),'manager');
 assert.equal(customer.staff,'representative');
 assert.equal(context.setCustomerPin('customer','manager',false),true);
 assert.equal(customer.pinnedStaffIds.length,0);
 assert.equal(workspace('viewer').context.setCustomerPin('customer','manager',true),false);
});

test('policy evidence completes only the selected matching-customer subtask',()=>{
 const {context,task}=workspace();
 const policy={id:'policy',customer:'customer'};
 assert.equal(context.completePolicyStep('task',0,'Revival',{...policy,customer:'other'},'revived','2026-12-10'),false);
 assert.equal(context.completePolicyStep('task',0,'Revival',policy,'revived','2026-12-10'),true);
 assert.equal(task.subtasks[0].policyId,'policy');
 assert.equal(task.subtasks[0].policyAction,'revived');
 assert.equal(task.subtasks[1].done,false);
 assert.equal(task.status,'Planned');
 task.subtasks[1].done=true;
 task.subtasks[0].done=false;
 assert.equal(context.completePolicyStep('task',0,'Revival',policy,'revived','2026-12-10'),true);
 assert.equal(task.status,'Completed');
});
