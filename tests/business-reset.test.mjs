import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../worker.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const sql=new DatabaseSync(':memory:');
sql.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT,role TEXT,status TEXT,email TEXT,name TEXT);
CREATE TABLE tasks(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,description TEXT,status TEXT,due_date TEXT,task_data TEXT,revision INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE nx_session_revocations(token_id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
INSERT INTO users VALUES('owner','owner-sub','super_admin','active','owner@example.test','Owner'),('other','other-sub','admin','active','other@example.test','Other');
`);
for(const name of ['0001_workspace_foundation.sql','0005_account_records.sql','0006_cloud_files.sql','0007_business_reset.sql','0008_profile_guest.sql','0009_record_collections.sql','0011_workflow_collections.sql','0012_office_access.sql']){
 sql.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
}
sql.exec(`
INSERT INTO nx_workspaces(id,name,created_by) VALUES('own','Own','owner'),('other-workspace','Other','other');
INSERT INTO nx_workspace_members VALUES('own','owner','owner'),('other-workspace','other','owner');
INSERT INTO nx_workspace_records(workspace_id,collection,record_id,data_json,updated_by) VALUES('own','staff','old-staff','{"id":"old-staff"}','owner'),('other-workspace','staff','other-staff','{"id":"other-staff"}','other');
INSERT INTO nx_account_records VALUES('owner','staff','old-record','{"id":"old-record"}',1),('other','staff','other-record','{"id":"other-record"}',1);
INSERT INTO tasks(id,owner_id,title,status,task_data) VALUES('old-task-1','owner','Old task','Planned','{"id":"old-task-1"}'),('other-task','other','Other task','Planned','{"id":"other-task"}');
INSERT INTO nx_cloud_files(owner_id,file_id,name,mime,size,digest,complete) VALUES('owner','old-file-1','old.pdf','application/pdf',1,'hash',1);
INSERT INTO nx_cloud_file_parts VALUES('owner','old-file-1',0,X'01');
`);
function prep(query,args=[]){
 return {bind(...v){return prep(query,v);},async first(){return sql.prepare(query).get(...args)||null;},async all(){return {results:sql.prepare(query).all(...args)};},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};
}
const db={prepare:prep,async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const origin='https://example.test',secret='test-secret';
const env={DB:db,SESSION_SECRET:secret};
async function cookie(id){
 const payload={id,sub:id+'-sub',ver:2,jti:crypto.randomUUID(),exp:Math.floor(Date.now()/1000)+600};
 const body=Buffer.from(JSON.stringify(payload)).toString('base64url');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body));
 return body+'.'+Buffer.from(sig).toString('base64url');
}
const owner=await cookie('owner'),other=await cookie('other');
async function req(path,body,{token=owner,generation=0,from=origin,method='POST',actor='owner'}={}){
 return worker.fetch(new Request(origin+path,{method,headers:{Origin:from,Cookie:'nx_session='+token,'Content-Type':'application/json','X-Nexura-User':actor,'X-Nexura-Generation':String(generation)},body:method==='GET'?undefined:JSON.stringify(body)}),env);
}
const reset='/api/admin/reset-business';
const count=(table,where)=>sql.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE '+where).get().n;
test('reset is restricted, countdown enforced, atomic and single use; stale writes blocked',async()=>{
 assert.equal((await req(reset,{action:'prepare'},{token:other})).status,403);
 assert.equal((await req(reset,{action:'prepare'},{from:'https://foreign.test'})).status,403);
 sql.exec("INSERT INTO nx_workspace_members VALUES('own','other','viewer')");
 assert.equal((await req(reset,{action:'prepare'})).status,409);
 sql.exec("DELETE FROM nx_workspace_members WHERE workspace_id='own' AND user_id='other'");
 const prepared=await req(reset,{action:'prepare'});assert.equal(prepared.status,200);
 const {challenge,waitSeconds}=await prepared.json();assert.equal(waitSeconds,10);
 const confirm={action:'confirm',challenge,confirmation:'RESET ALL BUSINESS DATA'};
 assert.equal((await req(reset,confirm)).status,409);
 assert.equal(count('tasks',"owner_id='owner'"),1);
 sql.exec("UPDATE nx_business_reset SET ready_at=0 WHERE owner_id='owner'");
 assert.equal((await req(reset,{...confirm,confirmation:'wrong'})).status,400);
 const response=await req(reset,confirm);assert.equal(response.status,200,await response.clone().text());
 assert.equal((await response.json()).generation,1);
 for(const table of ['tasks','nx_account_records','nx_cloud_files','nx_cloud_file_parts'])assert.equal(count(table,"owner_id='owner'"),0,table);
 assert.equal(count('nx_workspace_records',"workspace_id='own'"),0);
 assert.equal(count('nx_workspace_records',"workspace_id='other-workspace'"),1);
 assert.equal(count('users','1=1'),2);
 assert.equal(count('tasks',"owner_id='other'"),1);
 assert.equal(count('nx_account_records',"owner_id='other'"),1);
 assert.equal((await req(reset,confirm,{generation:1})).status,409);
 const task={id:'new-task-1',title:'Task',status:'Planned'};
 assert.equal((await req('/api/tasks/v2',{id:task.id,revision:0,task_data:task})).status,409);
 assert.equal((await req('/api/cloud/records?collection=staff',{record:{id:'new-record'},revision:0})).status,409);
 assert.equal((await req('/api/cloud/file?id=new-file-1',{name:'new.pdf',mime:'application/pdf',size:1,digest:'a'.repeat(64)})).status,409);
 assert.equal((await req('/api/tasks/v2',{id:task.id,revision:0,task_data:task},{generation:1})).status,201);
 assert.equal((await req('/api/cloud/records?collection=staff',{record:{id:'new-record'},revision:0},{generation:1})).status,200);
 assert.equal(count('tasks',"owner_id='owner'"),1);
 assert.equal(count('nx_account_records',"owner_id='owner'"),1);
});

test('D1 API round trip, stale revisions and owner isolation',async()=>{
 const path='/api/cloud/records?collection=dispatches';
 const record={id:'audit-dispatch',title:'Synthetic dispatch',items:'Test'};
 assert.equal((await req(path,{record,revision:0},{generation:1})).status,200);
 let result=await req(path,undefined,{method:'GET',generation:1});assert.equal(result.status,200);
 let row=(await result.json()).records.find(r=>r.id===record.id);assert.equal(row.revision,1);assert.deepEqual(JSON.parse(row.data_json),record);
 assert.equal((await req(path,{record:{...record,title:'Updated'},revision:1},{generation:1})).status,200);
 assert.equal((await req(path,{record,revision:1},{generation:1})).status,409);
 assert.equal((await req(path,undefined,{method:'GET',token:other})).status,403);
 assert.equal((await req(path,{record,revision:2},{generation:1,from:'https://foreign.test'})).status,403);
 result=await req(path,undefined,{method:'GET',generation:1});row=(await result.json()).records.find(r=>r.id===record.id);assert.equal(row.revision,2);assert.equal(JSON.parse(row.data_json).title,'Updated');
});
test('cloud profile persists across requests and rejects stale revision',async()=>{
 const path='/api/profile';
 assert.equal((await req(path,{phone:'+923001234567',office:'Synthetic office',revision:0},{generation:1})).status,200);
 const r=await req(path,undefined,{method:'GET',generation:1});assert.equal(r.status,200);assert.equal((await r.json()).profile.office,'Synthetic office');
 assert.equal((await req(path,{phone:'',office:'',revision:0},{generation:1})).status,409);
});

test('file sync assigns stable distinct numbers and preserves legacy numbers',async()=>{
 const path='/api/cloud/records?collection=files';
 const write=(record,revision=0)=>req(path,{record,revision},{generation:1});
 assert.equal((await write({id:'legacy-a',number:'123'})).status,200);
 const first=await write({id:'draft-a',numberPending:true,title:'First'});
 const next=await write({id:'draft-b',numberPending:true,title:'Second'});
 assert.equal(first.status,200);
 assert.equal(next.status,200);
 assert.equal((await first.json()).number,'124');
 assert.equal((await next.json()).number,'125');
 assert.equal((await write({id:'draft-a',numberPending:true,title:'Edited'},1)).status,200);
 assert.equal((await write({id:'legacy-b',number:'123'})).status,409);
 sql.prepare("INSERT INTO nx_account_records VALUES(?,?,?,?,1)").run('owner','files','old-uuid',JSON.stringify({id:'old-uuid',number:'F-old-uuid',taskId:'linked-task'}));
 const upgraded=await write({id:'old-uuid',number:'F-old-uuid',taskId:'linked-task'},1);
 assert.equal(upgraded.status,200);
 const ack=await upgraded.json();
 assert.equal(ack.number,'126');
 assert.equal(ack.previousNumber,'F-old-uuid');
 const records=await req(path,undefined,{method:'GET',generation:1});
 const row=(await records.json()).records.find(item=>item.id==='draft-a');
 assert.deepEqual(JSON.parse(row.data_json),{id:'draft-a',number:'124',title:'Edited'});
});

test('workflow records sync through the additive table',async()=>{
 const path='/api/cloud/records?collection=taskOccurrences';
 const record={id:'test-occurrence',taskId:'test-task',due:'2026-12-10'};
 assert.equal((await req(path,{record,revision:0},{generation:1})).status,200);
 const response=await req(path,undefined,{method:'GET',generation:1});
 assert.equal(response.status,200);
 assert.deepEqual(JSON.parse((await response.json()).records[0].data_json),record);
 assert.equal(count('nx_workflow_records',"record_id='test-occurrence'"),1);
 assert.equal(count('nx_account_records',"record_id='test-occurrence'"),0);
});

test('office assignments are private and scheduled blocks apply to existing sessions',async()=>{
 const settings='/api/admin/accounts',path='/api/office-assignments';
 const access={action:'access',id:'other',officeRole:'assistant',blocked:false,archived:false};
 assert.equal((await req(settings,access)).status,200);
 const send={action:'assign',assignee:'other',kind:'dispatch',title:'Prepare dispatch',instructions:'Review draft'};
 assert.equal((await req(path,send)).status,200);
 const staff={token:other,actor:'other'};
 let result=await req(path,undefined,{...staff,method:'GET'});
 const assignment=(await result.json()).records[0];
 assert.equal(assignment.title,'Prepare dispatch');
 assert.equal((await req(path,{...send,title:'Unauthorized'},staff)).status,403);
 const progress={action:'progress',id:assignment.id,revision:1,status:'Submitted',response:'Ready for review'};
 assert.equal((await req(path,progress)).status,409);
 assert.equal((await req(path,progress,staff)).status,200);
 assert.equal((await req(path,{...progress,revision:2,status:'Closed'})).status,200);
 assert.equal((await req(settings,{...access,blockAt:Math.floor(Date.now()/1000)-1})).status,200);
 assert.equal((await req(path,undefined,{...staff,method:'GET'})).status,401);
 assert.equal((await req(settings,{...access,archived:true})).status,200);
 assert.equal((await req(path,send)).status,409);
 assert.equal((await req(settings,access)).status,200);
 result=await req(path,undefined,{...staff,method:'GET'});
 assert.equal((await result.json()).records[0].status,'Closed');
});
test('duplicate staff registration is rejected per account while legacy records remain editable',async()=>{
 const path='/api/cloud/records?collection=staff';
 const generation=sql.prepare("SELECT generation FROM nx_business_reset WHERE owner_id='owner'").get()?.generation||0;
 const write=(record,revision)=>req(path,{record,revision},{generation});
 assert.equal((await write({id:'registration-one',nationalId:'001-234'},0)).status,200);
 const duplicate=await write({id:'registration-two',nationalId:'001234'},0);
 assert.equal(duplicate.status,409);
 assert.match((await duplicate.json()).error,/registration number/i);
 sql.prepare("INSERT INTO nx_account_records VALUES('owner','staff','registration-legacy',?,1)").run(JSON.stringify({id:'registration-legacy',nationalId:'001234'}));
 assert.equal((await write({id:'registration-legacy',nationalId:'001234',name:'Updated'},1)).status,200);
});
test('linked clerks can see and submit only their supervisor assignments, with owner-only approvals',async()=>{
 const path='/api/office-assignments';
 sql.exec(`INSERT INTO users VALUES
  ('rep','rep-sub','staff','active','rep@example.test','Representative'),
  ('clerk','clerk-sub','viewer','active','clerk@example.test','Clerk'),
  ('unrelated','unrelated-sub','staff','active','unrelated@example.test','Other Representative');`);
 const actor=async id=>({token:await cookie(id),actor:id});
 const [rep,clerk,unrelated]=await Promise.all(['rep','clerk','unrelated'].map(actor));
 const setup={assistantId:'clerk',ownerId:'rep',code:'A208285'};
 assert.equal((await req('/api/office-delegation',setup,rep)).status,403);
 assert.equal((await req('/api/office-delegation',setup)).status,200);
 const send={action:'assign',assignee:'clerk',kind:'dispatch',title:'Prepare head office dispatch'};
 assert.equal((await req(path,send,unrelated)).status,403);
 assert.equal((await req(path,send,rep)).status,200);
 assert.equal((await req(path,{...send,kind:'policy'},rep)).status,403);
 const view=async auth=>(await (await req(path,undefined,{...auth,method:'GET'})).json()).records;
 const [record]=await view(clerk);
 assert.equal(record.owner_id,'rep');
 assert.equal((await view(unrelated)).length,0);
 assert.equal((await req('/api/cloud/records?collection=staff',undefined,{...clerk,method:'GET'})).status,403);
 const progress={action:'progress',id:record.id,revision:1,status:'Submitted'};
 assert.equal((await req(path,{...progress,status:'Closed'},clerk)).status,403);
 assert.equal((await req(path,progress,clerk)).status,200);
 const approve={...progress,status:'Closed',revision:2};
 assert.equal((await req(path,approve,unrelated)).status,409);
 assert.equal((await req(path,approve,rep)).status,200);
 assert.equal((await view(clerk))[0].status,'Closed');
 assert.equal((await req('/api/office-delegation',{...setup,ownerId:'unrelated'})).status,200);
 assert.deepEqual(await view(clerk),[]);
});

test('archived dispatch deletion syncs without losing its linked file or accepting stale restoration',async()=>{
 const path='/api/cloud/records?collection=dispatches';
 const save=(record,revision)=>req(path,{record,revision},{generation:1});
 const original={id:'delete-dispatch-fixture',title:'Head Office',entries:[{fileId:'fixture-file',details:'Linked file'}]};
 assert.equal((await save(original,0)).status,200);
 const tombstone={...original,deletedAt:'2026-12-21T09:00:00Z'};
 assert.equal((await save(tombstone,1)).status,400);
 tombstone.archivedAt='2026-12-21T08:30:00Z';
 assert.equal((await save(tombstone,1)).status,200);
 assert.equal((await save(original,2)).status,409);
 const row=sql.prepare("SELECT data_json FROM nx_account_records WHERE owner_id='owner' AND collection='dispatches' AND record_id=?").get(original.id);
 assert.deepEqual(JSON.parse(row.data_json),tombstone);
});
