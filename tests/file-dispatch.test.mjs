import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../public/office-tools.js',import.meta.url),'utf8');
const file={id:'fileA',number:'177',name:'Client',title:'Proposal',code:'P5',taskId:'taskA'};
const ctx=vm.createContext({get:(collection,id)=>collection==='files'&&id===file.id?file:undefined});
vm.runInContext(source.slice(source.indexOf('function dispatchEntries'),source.indexOf('function dispatchFile(')),ctx);
const append=(dispatch,item=file)=>ctx.appendDispatchFile(dispatch,item);

test('appending a file preserves the existing dispatch and its legacy entries',()=>{
 const original={id:'dispatchA',title:'Head Office',date:'2026-12-21',note:'Afternoon batch',items:'First legacy entry'};
 const result=append(original);
 assert.equal(result.id,original.id);
 assert.equal(result.note,original.note);
 assert.equal(result.date,original.date);
 assert.equal(original.entries,undefined);
 assert.equal(result.entries.length,2);
 assert.equal(result.entries[0].details,'First legacy entry');
 assert.equal(result.entries[1].fileId,file.id);
 assert.equal(result.entries[1].done,false);
 assert.match(result.items,/First legacy entry\nClient.*P5.*File No\. 177/);
 assert.equal(ctx.dispatchLinksFile(result,file.id),true);
 assert.equal(ctx.dispatchLinksTask(result,'taskA'),true);
});

test('a file cannot be duplicated in the same dispatch or appended to a closed one',()=>{
 const active={id:'dispatchB',entries:[{details:'Prior item',done:true}]};
 const result=append(active);
 assert.equal(result.entries[0].done,true);
 assert.throws(()=>append(result),/already in/);
 assert.throws(()=>append({...active,fileId:file.id}),/already in/);
 for(const field of ['deletedAt','archivedAt','completedAt']){
  assert.throws(()=>append({...active,[field]:'2026-12-21'}),/active dispatch/);
 }
 assert.throws(()=>append(active,{...file,number:''}),/issued file number/);
});
