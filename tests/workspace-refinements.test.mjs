import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {levels,assignments,audit,missingSelections}=require('../public/hierarchy-check.js');
const {state}=require('../public/workspace-guard.js');
const member=(id,rank,manager='',extra={})=>({id,name:id,designation:levels[rank],manager,...extra});
test('direct reporting skips unselected fields without overwriting unrelated managers',()=>{
 assert.deepEqual(assignments(['sr','','','am']),[['sr','am']]);
 assert.deepEqual(assignments(['sr','sm','ssm','']),[['sr','sm'],['sm','ssm']]);
 assert.deepEqual(missingSelections(['sr','sm','ssm','']),['Area Manager']);
 assert.deepEqual(assignments(['','sm','','']),[]);
});
test('hierarchy check finds every affected descendant without flagging valid direct AM reports',()=>{
 const rows=audit([member('sr',0,'sm'),member('sm',1,'ssm'),member('ssm',2),member('am',3),member('direct',0,'am')]);
 assert.deepEqual(rows.filter(r=>r.missing.includes('Area Manager')).map(r=>r.staff.id),['sr','sm','ssm']);
 assert.deepEqual(rows.find(r=>r.staff.id==='direct').missing,['Sales Manager','Senior Sales Manager']);
 assert.deepEqual(rows.find(r=>r.staff.id==='sr').chain.map(s=>s.id),['sm','ssm']);
 assert.equal(rows.find(r=>r.staff.id==='am').missing.length,0);
});
test('inactive supervisors and cycles are reported without looping',()=>{
 const rows=audit([member('a',0,'b'),member('b',1,'a'),member('c',0,'d'),member('d',3,'',{archivedAt:'2026-01-01'})]);
 assert.equal(rows[0].issue,'Circular reporting chain');
 assert.equal(rows.find(r=>r.staff.id==='c').issue,'Missing or inactive supervisor');
 assert.equal(rows.some(r=>r.staff.id==='d'),false);
});
test('dirty guard tracks edits, dynamic fields, checkboxes and successful saves',()=>{
 const inputs=[{name:'name',type:'text',value:'Original'},{name:'active',type:'checkbox',value:'yes',checked:true},{name:'id',type:'text',value:'001',readOnly:true}];
 const form={querySelectorAll:()=>inputs};
 const guard=state();guard.track(form);assert.equal(guard.dirty(form),false);
 inputs[0].value='Changed';assert.equal(guard.dirty(form),true);
 guard.track(form);assert.equal(guard.dirty(form),true);
 guard.saving(form,true);assert.equal(guard.busy(form),true);
 guard.clean(form);guard.saving(form,false);assert.equal(guard.dirty(form),false);
 inputs[1].checked=false;assert.equal(guard.dirty(form),true);
 guard.clean(form);inputs.push({name:'row2',type:'text',value:'New row'});assert.equal(guard.dirty(form),true);
});
test('workspace wires office identity, guard, hierarchy and public brand asset',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const worker=readFileSync(new URL('../worker.js',import.meta.url),'utf8');
 assert.match(html,/<dialog id="nx-account-profile"/);
 assert.match(html,/nx-office-title/);
 assert.ok(html.indexOf('workspace-guard.js')<html.indexOf('app.js'));
 assert.match(app,/Do you really want to assign this incomplete channel/);
 assert.match(app,/Missing Area Manager/);
 assert.match(worker,/brand-mark\.svg/);
});
