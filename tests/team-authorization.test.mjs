import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const source=await load('worker.js');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://nexura.test',secret='synthetic-test-not-a-production-secret';
function adapter(sql){
 const prepare=query=>{
  const make=args=>({
   bind(...a){return make(a);},
   async first(){return sql.prepare(query).get(...args)||null;},
   async all(){return {results:sql.prepare(query).all(...args)};},
   async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};},
   query,args
  });return make([]);
 };
 return {prepare,async batch(statements){
  sql.exec('BEGIN');try{const result=statements.map(s=>{if(/^\s*(SELECT|WITH)\b/i.test(s.query))return {results:sql.prepare(s.query).all(...s.args)};return {meta:{changes:Number(sql.prepare(s.query).run(...s.args).changes)}};});sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}
 }};
}
async function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT,email TEXT UNIQUE,name TEXT,role TEXT,status TEXT);
 CREATE TABLE tasks(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,description TEXT,status TEXT,due_date TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,task_data TEXT);`);
 for(const name of ['0003_task_revisions','0004_session_revocations','0005_account_records','0006_cloud_files','0007_business_reset','0009_record_collections','0011_workflow_collections','0012_office_access','0014_team_access'])sql.exec(await load('migrations/'+name+'.sql'));
 const addUser=(id,role)=>sql.prepare("INSERT INTO users VALUES(?,?,?,?,?,'active')").run(id,id+'-sub',id+'@test.example',id,role);
 for(const [id,role] of [['root','super_admin'],['am-a','admin'],['am-b','admin'],['ssm-a','manager'],['sm-a','manager'],['sr-a','staff'],['sr-b','staff'],['unlinked','staff'],['legacy','viewer']])addUser(id,role);
 const put=(collection,record,owner='root')=>sql.prepare("INSERT INTO nx_account_records VALUES(?,?,?,?,1)").run(owner,collection,record.id,JSON.stringify(record));
 const staff=(id,designation,manager,code)=>({id,designation,manager,code,name:id,nationalId:'ID-'+code});
 for(const s of [staff('amA','Area Manager','','010'),staff('amB','Area Manager','','020'),staff('ssmA','Senior Sales Manager','amA','011'),staff('smA','Sales Manager','ssmA','012'),staff('srA','Sales Representative','smA','013'),staff('srDirect','Sales Representative','amA','014'),staff('srB','Sales Representative','amB','021')])put('staff',s);
 const link=(user,id)=>sql.prepare("INSERT INTO nx_team_access VALUES(?,?,?,?,?)").run(user,'root',id,'code','link-'+user);
 for(const [u,id] of [['am-a','amA'],['am-b','amB'],['ssm-a','ssmA'],['sm-a','smA'],['sr-a','srA'],['sr-b','srB']])link(u,id);
 put('customers',{id:'customerA',staff:'srA',name:'A private client'});
 put('customers',{id:'customerB',staff:'srB',name:'B confidential client'});
 put('customers',{id:'unassigned',name:'Unassigned private'});
 put('customers',{id:'privateLegacy',staff:'srA',name:'Private legacy account'},'sr-a');
 put('performanceEntries',{id:'pastA',staff:'srA',fresh:10000,kind:'period'});
 put('performanceEntries',{id:'pastB',staff:'srB',fresh:30000,kind:'period'});
 put('cashbooks',{id:'bookA',staffId:'srA',name:'A'});
 put('cashbooks',{id:'bookB',staffId:'srB',name:'B'});
 put('transactions',{id:'txA',book:'bookA',personType:'Staff',personId:'srA',type:'Debit',amount:100});
 put('transactions',{id:'txB',book:'bookB',personType:'Staff',personId:'srB',type:'Debit',amount:150});
 put('criteria',{id:'default',title:'Default'});
 put('criteria',{id:'criterionA',areaId:'amA',title:'Area A'});
 put('criteria',{id:'criterionB',areaId:'amB',title:'Area B'});
 put('policies',{id:'policyA',staff:'srA',customer:'customerA',number:'1'});
 put('policies',{id:'policyB',staff:'srB',customer:'customerB',number:'2'});
 put('events',{id:'eventA',policy:'policyA',staff:'srA',amount:10000});
 put('events',{id:'eventB',policy:'policyB',staff:'srB',amount:30000});
 for(const [id,st] of [['taskAAAA','srA'],['taskBBBB','srB'],['taskFREE','']])sql.prepare("INSERT INTO tasks(id,owner_id,title,status,task_data) VALUES(?,'root',?,'Planned',?)").run(id,id,JSON.stringify({id,staff:st,title:id,status:'Planned'}));
 const env={DB:adapter(sql),SESSION_SECRET:secret,GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'};
 async function token(user){
  const body=Buffer.from(JSON.stringify({id:user,sub:user+'-sub',ver:2,jti:crypto.randomUUID(),exp:Math.floor(Date.now()/1000)+600})).toString('base64url');
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return body+'.'+Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(body))).toString('base64url');
 }
 async function request(user,path,method='GET',data,headers={}){
  const h={'Cookie':'nx_session='+await token(user),'X-Nexura-User':user,'Origin':origin,'Content-Type':'application/json',...headers};
  return worker.fetch(new Request(origin+path,{method,headers:h,body:data?JSON.stringify(data):undefined}),env);
 }
 const get=async(user,collection)=>{const res=await request(user,'/api/cloud/records?collection='+collection);assert.equal(res.status,200,JSON.stringify(await res.clone().json()));return (await res.json()).records.map(r=>r.id).sort();};
 const write=(user,collection,record,revision=0)=>request(user,'/api/cloud/records?collection='+collection,'POST',{record,revision});
 return {sql,put,request,get,write};
}
test('D1 visibility: Area Managers, SSM, SM and SR can only read actual downline; no cross-account or unassigned records',async()=>{
 const {get,request}=await fixture();
 assert.deepEqual(await get('am-a','staff'),['amA','smA','srA','srDirect','ssmA']);
 assert.deepEqual(await get('am-b','staff'),['amB','srB']);
 assert.deepEqual(await get('ssm-a','staff'),['smA','srA','ssmA']);
 assert.deepEqual(await get('sm-a','staff'),['smA','srA']);
 assert.deepEqual(await get('sr-a','staff'),['srA']);
 for(const [col,ids] of [['customers',['customerA']],['performanceEntries',['pastA']],['cashbooks',['bookA']],['transactions',['txA']],['policies',['policyA']],['events',['eventA']],['criteria',['criterionA','default']]])assert.deepEqual(await get('am-a',col),ids);
 assert.deepEqual(await get('sr-a','customers'),['customerA']);
 assert.equal((await request('unlinked','/api/cloud/records?collection=staff')).status,403);
 assert.equal((await request('sr-a','/api/cloud/records?collection=customers','GET',null,{'X-Nexura-User':'root'})).status,403);
 assert.equal((await request('am-a','/api/admin/accounts')).status,403);
 assert.equal((await request('am-a','/api/workspaces')).status,403);
});
test('D1 writes: no foreign record mutation or forged hierarchy, role-specific criteria, staff-only history',async()=>{
 const {get,write,sql}=await fixture();
 const check=async(p,n)=>{const r=await p;assert.equal(r.status,n,JSON.stringify(await r.clone().json()));return r.json();};
 await check(write('sr-a','customers',{id:'newB',staff:'srB',name:'attack'}),403);
 await check(write('am-a','customers',{id:'customerB',staff:'srA',name:'attack'},1),409);
 await check(write('sm-a','staff',{id:'smNew',designation:'Sales Manager',manager:'smA',name:'bad'}),403);
 await check(write('sr-a','staff',{id:'srA',designation:'Sales Representative',manager:'smA',name:'bad'},1),403);
 await check(write('sm-a','criteria',{id:'badcriterion',title:'bad'}),403);
 await check(write('am-a','criteria',{id:'criterionB',title:'hacked'},1),409);
 await check(write('am-a','criteria',{id:'default',title:'hacked'},1),403);
 const area=await check(write('am-a','criteria',{id:'newcriterion',title:'local',areaId:'amB'}),200);
 assert.equal(area.record.areaId,'amA');
 assert.deepEqual(await get('am-b','criteria'),['criterionB','default']);
 await check(write('sr-a','performanceEntries',{id:'badpast',staff:'srA',fresh:100000}),403);
 const past=await check(write('sm-a','performanceEntries',{id:'newpast',staff:'srA',fresh:1000,kind:'period',performanceChannel:[{id:'amB'}]}),200);
 assert.deepEqual(past.record.performanceChannel.map(x=>x.id),['srA']);
 const client=await check(write('sr-a','customers',{id:'newA',staff:'srA',name:'New Client'}),200);
 assert.equal(client.record.staff,'srA');
 const policy=await check(write('sr-a','policies',{id:'newPolicy',staff:'srA',customer:'newA',number:'1234',channel:[{id:'amB'}]}),200);
 assert.deepEqual(policy.record.channel.map(x=>x.id),['srA','smA','ssmA','amA']);
 await check(write('sr-a','events',{id:'newEvent',policy:'newPolicy',staff:'srB',amount:1000,channel:[{id:'amB'}]}),200);
 assert.equal(JSON.parse(sql.prepare("SELECT data_json FROM nx_account_records WHERE record_id='newEvent'").get().data_json).staff,'srA');
 await check(write('am-a','transactions',{id:'badtx',book:'bookB',personType:'Staff',personId:'srA',type:'Credit',amount:10}),403);
 await check(write('am-a','transactions',{id:'goodtx',book:'bookA',personType:'Staff',personId:'srA',type:'Credit',amount:10}),200);
 await check(write('am-a','cashbooks',{id:'duplicateBook',staffId:'srA',name:'duplicate',opening:0}),409);
 await check(write('am-a','files',{id:'newFile',staff:'srA',title:'New file',numberPending:true}),200);
});
test('direct D1 task read/write authorization, transfer revocation and no forged account header',async()=>{
 const {request,get,sql}=await fixture();
 const read=async(user)=>{const res=await request(user,'/api/tasks/v2');assert.equal(res.status,200,JSON.stringify(await res.clone().json()));return (await res.json()).tasks.map(t=>t.id);};
 assert.deepEqual(await read('am-a'),['taskAAAA']);
 assert.deepEqual(await read('sr-b'),['taskBBBB']);
 const task=(id,staff)=>({id,staff,title:'new',status:'Planned'});
 let r=await request('sr-a','/api/tasks/v2','POST',{id:'taskNEW1',revision:0,task_data:task('taskNEW1','srB')});assert.equal(r.status,403);
 r=await request('sr-a','/api/tasks/v2','POST',{id:'taskNEW1',revision:0,task_data:task('taskNEW1','srA')});assert.equal(r.status,201,JSON.stringify(await r.clone().json()));
 assert.deepEqual(await read('am-a'),['taskAAAA','taskNEW1']);
 r=await request('sr-a','/api/tasks/v2','PUT',{id:'taskBBBB',revision:1,task_data:task('taskBBBB','srA')});assert.equal(r.status,409);
 sql.prepare("UPDATE nx_account_records SET data_json=json_set(data_json,'$.manager','amB') WHERE owner_id='root' AND collection='staff' AND record_id='srA'").run();
 assert.deepEqual(await get('am-a','customers'),[]);
 assert.deepEqual(await get('am-b','customers'),['customerA','customerB']);
 assert.deepEqual(await read('am-a'),[]);
 assert.deepEqual(await read('am-b'),['taskAAAA','taskBBBB','taskNEW1']);
});
test('only Super Admin links verified unique staff identity; invalid role/duplicate identifier fails',async()=>{
 const {request}=await fixture();
 const invite=(user,body)=>request(user,'/api/admin/accounts','POST',{action:'invite',...body});
 const payload={role:'staff',email:'new@test.example',identifierKind:'code',identifierValue:'014'};
 assert.equal((await invite('am-a',payload)).status,403);
 assert.equal((await invite('root',{...payload,identifierValue:'021'})).status,409);
 assert.equal((await invite('root',{...payload,role:'admin'})).status,400);
 assert.equal((await invite('root',{...payload,identifierKind:'nationalId',identifierValue:'ID-014'})).status,200);
 const users=await (await request('root','/api/admin/accounts')).json();
 assert.equal(users.users.find(u=>u.email===payload.email).staff_id,'srDirect');
});
test('repeating task history shares only the actual permitted task; storage stats and linkage management remain Super Admin only',async()=>{
 const {request,get,write,sql}=await fixture();
 const occurrence={id:'occA',taskId:'taskAAAA',due:'2026-12-26',completedAt:'2026-12-26T01:00:00Z'};
 assert.equal((await write('sr-a','taskOccurrences',occurrence)).status,200);
 assert.deepEqual(await get('am-a','taskOccurrences'),['occA']);
 assert.deepEqual(await get('am-b','taskOccurrences'),[]);
 assert.equal((await write('sr-b','taskOccurrences',{...occurrence,id:'foreign'})).status,403);
 assert.equal((await request('am-a','/api/admin/storage')).status,403);
 assert.equal((await request('root','/api/admin/storage')).status,200);
 sql.prepare("INSERT INTO nx_account_access(user_id,blocked,archived,updated_at) VALUES('sr-a',1,0,1)").run();
 assert.equal((await request('sr-a','/api/cloud/records?collection=staff')).status,401);
});
