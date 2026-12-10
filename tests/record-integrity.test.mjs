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
