import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const sql=new DatabaseSync(':memory:');
sql.exec("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b');");
sql.exec(await load('migrations/0005_account_records.sql'));
sql.exec("INSERT INTO nx_account_records VALUES('a','staff','s1','{\"id\":\"s1\",\"name\":\"Test\"}',7)");
sql.exec(await load('migrations/0009_record_collections.sql'));
sql.exec(await load('migrations/0011_workflow_collections.sql'));
test('migration preserves records and revisions; all 18 collections accepted',()=>{
 assert.equal(sql.prepare("SELECT revision FROM nx_account_records WHERE owner_id='a' AND record_id='s1'").get().revision,7);
 for(const collection of ['staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows','taskOccurrences','workflowLinks']){
  const table=['taskOccurrences','workflowLinks'].includes(collection)?'nx_workflow_records':'nx_account_records';
  sql.prepare(`INSERT INTO ${table} VALUES(?,?,?,?,1)`).run('b',collection,'new','{"id":"new"}');
 }
 assert.equal(sql.prepare("SELECT (SELECT count(*) FROM nx_account_records WHERE owner_id='b')+(SELECT count(*) FROM nx_workflow_records WHERE owner_id='b') AS n").get().n,18);
 assert.throws(()=>sql.prepare("INSERT INTO nx_account_records VALUES(?,?,?,?,1)").run('b','unknown','x','{}'));
});
const ctx={window:{addEventListener(){}},document:{addEventListener(){}},nxAccount:{key:()=> 'test'}};
vm.runInNewContext(await load('public/record-cloud-sync.js'),ctx);
const decide=ctx.window.NexuraRecordSync.decide;
const r={record:{id:'a',name:'old'},revision:1},l={id:'a',name:'new'},c={record:{id:'a',name:'cloud'},revision:2};
test('sync decisions preserve conflicts and unapproved local-only records',()=>{
 assert.equal(decide(l,null,null,false),'local-only');
 assert.equal(decide(l,null,null,true),'create');
 assert.equal(decide(null,r,null,false),'download');
 assert.equal(decide(l,r,r,false),'update');
 assert.equal(decide(r.record,c,r,false),'download');
 assert.equal(decide(l,c,r,false),'conflict');
 assert.equal(decide(l,c,null,true),'conflict');
 assert.equal(decide(null,r,r,false),'local-missing');
 assert.equal(decide(r.record,r,null,false),'matching');
});

const merge=ctx.window.NexuraRecordSync.mergeCustomRow;
const base={id:'entry1',listId:'list1',completed:'No',values:{name:'Sara',amount:'100',note:''}};
const edited={...base,values:{...base.values,amount:'125'}};
const remoteEdit={...base,values:{...base.values,note:'Checked'}};
test('independent custom-list fields merge, same field and deletion are held for review',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(merge(base,edited,remoteEdit))),{...base,values:{name:'Sara',amount:'125',note:'Checked'}});
 assert.equal(merge(base,edited,{...base,values:{...base.values,amount:'200'}}),null);
 assert.equal(merge(base,edited,{...base,deletedAt:'2026-12-31'}),null);
 assert.equal(merge(base,{...edited,archivedAt:'2026-12-31'},remoteEdit),null);
 assert.equal(merge(base,edited,{...remoteEdit,listId:'another-list'}),null);
 assert.equal(decide({...base,deletedAt:'now'}, {record:remoteEdit,revision:2},{record:base,revision:1},false),'conflict');
});
test('custom-list sync uses latest server revision for a verified three-way merge and rebases edits during upload',async()=>{
 const clone=x=>JSON.parse(JSON.stringify(x)),key='test:cloud-bases-v1';
 const store=new Map([[key,JSON.stringify({customRows:{entry1:{record:base,revision:1}}})]]);
 const cache={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const collections=['staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows','taskOccurrences','workflowLinks','customFieldDefs'];
 const db=Object.fromEntries(collections.map(c=>[c,[]]));db.customRows=[clone(edited)];let posted,revision=2;
 const document={hidden:false,body:{dataset:{nxRole:'super_admin'},classList:{contains:()=>false}},addEventListener(){},getElementById:()=>null};
 const window={NexuraScopedReady:true,addEventListener(){},NexuraWorkPerf:{yieldUI:async()=>{},requestRefresh(){}}};
 const context={db,window,document,navigator:{onLine:true},nxAccount:{key:()=> 'test',cache,write(){}},AbortSignal,URL,setTimeout,queueMicrotask,fetch:async (url,opts)=>{
  const collection=new URL(url,'https://example.test').searchParams.get('collection');
  if(opts.method==='POST'){posted=JSON.parse(opts.body);assert.equal(posted.revision,revision);revision++;db.customRows[0].values.name='Saira';return {ok:true,json:async()=>({ok:true,id:'entry1',revision})};}
  return {ok:true,json:async()=>({ok:true,records:collection==='customRows'?[{id:'entry1',revision,data_json:JSON.stringify(remoteEdit)}]:[],next_cursor:null})};
 }};
 vm.runInNewContext(await load('public/record-cloud-sync.js'),context);
 await window.NexuraRecordSync.refresh();
 assert.equal(posted.record.values.note,'Checked');assert.equal(posted.record.values.amount,'125');
 assert.equal(db.customRows[0].values.name,'Saira');assert.equal(db.customRows[0].values.note,'Checked');
 assert.equal(JSON.parse(store.get(key)).customRows.entry1.revision,3);
 assert.equal(JSON.parse(store.get(key)).customRows.entry1.record.values.name,'Sara');
});
