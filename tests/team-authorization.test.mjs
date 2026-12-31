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
   async run(){return {meta:{changes:Number(sql.prepare(query).run(...args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v)).changes)}};},
   query,args
  });return make([]);
 };
 return {prepare,async batch(statements){
  sql.exec('BEGIN');try{const result=statements.map(s=>{if(/^\s*(SELECT|WITH)\b/i.test(s.query))return {results:sql.prepare(s.query).all(...s.args)};return {meta:{changes:Number(sql.prepare(s.query).run(...s.args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v)).changes)}};});sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}
 }};
}
async function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT,email TEXT UNIQUE,name TEXT,role TEXT,status TEXT);
 CREATE TABLE tasks(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,description TEXT,status TEXT,due_date TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,task_data TEXT);`);
 for(const name of ['0003_task_revisions','0004_session_revocations','0005_account_records','0006_cloud_files','0007_business_reset','0009_record_collections','0011_workflow_collections','0012_office_access','0014_team_access','0017_custom_fields'])sql.exec(await load('migrations/'+name+'.sql'));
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
 async function token(user,overrides={}){
  const body=Buffer.from(JSON.stringify({id:user,sub:user+'-sub',ver:2,jti:crypto.randomUUID(),exp:Math.floor(Date.now()/1000)+600,...overrides})).toString('base64url');
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return body+'.'+Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(body))).toString('base64url');
 }
 async function request(user,path,method='GET',data,headers={}){
  const h={'Cookie':'nx_session='+await token(user),'X-Nexura-User':user,'Origin':origin,'Content-Type':'application/json',...headers};
  return worker.fetch(new Request(origin+path,{method,headers:h,body:data instanceof Uint8Array?data:data?JSON.stringify(data):undefined}),env);
 }
 const get=async(user,collection)=>{const res=await request(user,'/api/cloud/records?collection='+collection);assert.equal(res.status,200,JSON.stringify(await res.clone().json()));return (await res.json()).records.map(r=>r.id).sort();};
 const write=(user,collection,record,revision=0)=>request(user,'/api/cloud/records?collection='+collection,'POST',{record,revision});
 return {sql,put,request,get,write,token};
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
test('session exposes only the linked member and redacted actual managers in the reporting channel',async()=>{
 const {get,request}=await fixture();
 for(const [user,expected] of [['sr-a',['srA','smA','ssmA','amA']],['sm-a',['smA','ssmA','amA']],['sr-b',['srB','amB']],['am-a',['amA']]]){
  const res=await request(user,'/api/auth/me');assert.equal(res.status,200);
  const channel=(await res.json()).teamAccess.reportingChannel;
  assert.deepEqual(channel.map(x=>x.id),expected);
  for(const member of channel)assert.deepEqual(Object.keys(member).sort(),['code','designation','id','name']);
 }
 assert.deepEqual(await get('sm-a','staff'),['smA','srA']);
 assert.deepEqual(await get('sr-a','staff'),['srA']);
 assert.equal((await (await request('unlinked','/api/auth/me')).json()).teamAccess,null);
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

test('all linked ranks can set personal/downline targets; criteria stay read-only and senior assignments are protected',async()=>{
 const {write,get,put}=await fixture();
 const target=(id,staff)=>({id,staff,title:id,fresh:'10000',targetOwner:'amB'});
 const check=async(p,status)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(await r.clone().json()));return r.json();};
 const own=await check(write('sr-a','targets',target('ownA','srA')),200);assert.equal(own.record.targetOwner,'srA');
 await check(write('sr-a','targets',target('ownB','srB')),403);
 await check(write('sr-a','targets',target('up','smA')),403);
 await check(write('sm-a','targets',target('smAssigned','srA')),200);
 await check(write('ssm-a','targets',target('ssmAssigned','smA')),200);
 await check(write('am-a','targets',target('areaAssigned','srDirect')),200);
 await check(write('sr-b','targets',target('ownB','srB')),200);
 assert.deepEqual(await get('sr-a','targets'),['ownA','smAssigned']);
 assert.deepEqual(await get('sm-a','targets'),['ownA','smAssigned','ssmAssigned']);
 assert.deepEqual(await get('am-b','targets'),['ownB']);
 await check(write('sr-a','targets',target('smAssigned','srA'),1),403);
 await check(write('sm-a','targets',target('ownA','srA'),1),200);
 await check(write('sr-a','criteria',{id:'badcrit',title:'x'}),403);
 await check(write('sr-a','targets',{id:'generic',designation:'Sales Representative'}),403);
 put('targets',{id:'legacyPeer',areaId:'amA',staff:'srDirect',title:'private'});
 assert.deepEqual(await get('sr-a','targets'),['ownA','smAssigned']);
 assert.deepEqual(await get('sr-a','criteria'),['criterionA','default']);
});
test('scoped attachment uploads bind only authorized existing records; user, hierarchy and immutable ID protections',async()=>{
 const {request,sql,write}=await fixture();
 const bytes=new TextEncoder().encode('%PDF-1.7 example synthetic attachment');
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const path=id=>'/api/cloud/file?id='+id;
 const metadata=(collection,recordId)=>({collection,recordId,name:'sample.pdf',mime:'application/pdf',size:bytes.length,digest});
 const start=(user,id,col,record)=>request(user,path(id),'POST',metadata(col,record));
 const part=(user,id)=>request(user,path(id)+'&part=0','PUT',bytes,{'Content-Type':'application/octet-stream'});
 const finish=(user,id)=>request(user,path(id),'POST',{finish:true});
 const status=async(p,n)=>{const r=await p;assert.equal(r.status,n,await r.clone().text());return r;};
 await status(start('sr-b','fileforeign','customers','customerA'),404);
 await status(start('sr-a','fileforeign','staff','smA'),404);
 await status(start('sr-a','fileAAAA','customers','customerA'),200);
 await status(start('sr-b','fileAAAA','customers','customerB'),409);
 await status(part('sm-a','fileAAAA'),404);
 await status(finish('sr-a','fileAAAA'),409);
 await status(part('sr-a','fileAAAA'),200);
 await status(finish('sr-a','fileAAAA'),200);
 await status(finish('sr-a','fileAAAA'),200);
 const read=await status(request('sm-a',path('fileAAAA')+'&part=0'),200);
 assert.deepEqual(new Uint8Array(await read.arrayBuffer()),bytes);
 await status(request('sr-b',path('fileAAAA')),404);
 await status(request('sr-b',path('fileAAAA')+'&part=0'),404);
 await status(write('sr-a','customers',{id:'customerA',staff:'srA',attachmentId:'fileforeign'},2),403);
 await status(start('sr-a','filestaff','staff','srA'),200);
 await status(part('sr-a','filestaff'),200);
 await status(finish('sr-a','filestaff'),200);
 assert.equal(JSON.parse(sql.prepare("SELECT data_json FROM nx_account_records WHERE record_id='srA'").get().data_json).attachmentId,'filestaff');
 await status(start('sm-a','filetaskA','tasks','taskAAAA'),200);
 await status(part('sm-a','filetaskA'),200);
 await status(finish('sm-a','filetaskA'),200);
 await status(request('sr-a',path('filetaskA')),200);
 await status(request('sr-b',path('filetaskA')),404);
 await status(start('sm-a','fileTransfer','customers','customerA'),200);
 sql.prepare("UPDATE nx_account_records SET data_json=json_set(data_json,'$.manager','amB') WHERE record_id='srA'").run();
 await status(request('sm-a',path('fileAAAA')),404);
 await status(part('sm-a','fileTransfer'),409);
 await status(request('am-b',path('fileAAAA')),200);
});

test('staff expiry consolidates duplicate reminders, retains completed renewals and creates one next-cycle reminder',async()=>{
 const {request,sql,write}=await fixture();
 const staff=JSON.parse(sql.prepare("SELECT data_json FROM nx_account_records WHERE record_id='srA'").get().data_json);
 const updateExpiry=async (date,revision)=>{const res=await write('root','staff',{...staff,expiryDate:date},revision);assert.equal(res.status,200,await res.clone().text());};
 const list=async user=>{const response=await request(user,'/api/tasks/v2');assert.equal(response.status,200,await response.clone().text());return (await response.json()).tasks.map(t=>({...JSON.parse(t.task_data),revision:t.revision})).filter(t=>t.staff==='srA'&&t.autoKey?.startsWith('staff-expiry'));};
 const legacy=(id,suffix,status,reminder)=>{const task={id,staff:'srA',autoKey:'staff-expiry-srA-'+suffix,title:'Old reminder',due:'2027-01-10',reminder,status};sql.prepare("INSERT INTO tasks(id,owner_id,title,status,due_date,task_data) VALUES(?,'root',?,?,?,?)").run(id,task.title,task.status,task.due,JSON.stringify(task));};
 await updateExpiry('2027-01-10',1);
 legacy('oldWarning','warning','Planned','2027-01-03T09:00');legacy('oldDue01','due','Planned','2027-01-10T09:00');
 let rows=await list('sr-a');
 assert.equal(rows.filter(t=>t.status!=='Completed').length,1);
 let current=rows.find(t=>t.status!=='Completed');
 assert.equal(current.id,'oldWarning');assert.equal(current.due,'2027-01-10');assert.equal(current.reminder,'2027-01-03T09:00');
 assert.equal(rows.find(t=>t.id==='oldDue01').expirySuperseded,1);
 const firstRevision=current.revision;
 rows=await list('sm-a');assert.equal(rows.find(t=>t.id==='oldWarning').revision,firstRevision);
 assert.equal((await list('sr-b')).length,0);
 // Same generated task can be completed before expiry. Later reads do not recreate it.
 let {revision,...task}=current;let res=await request('sr-a','/api/tasks/v2','PUT',{id:task.id,revision,task_data:{...task,status:'Completed',completedAt:'2027-01-03T10:00:00Z'}});assert.equal(res.status,200,await res.clone().text());
 rows=await list('sr-a');assert.equal(rows.filter(t=>t.status!=='Completed').length,0);
 await updateExpiry('2028-01-10',2);
 rows=await list('sr-a');assert.equal(rows.filter(t=>t.status!=='Completed').length,1);
 current=rows.find(t=>t.status!=='Completed');assert.equal(current.due,'2028-01-10');assert.equal(current.reminder,'2028-01-03T09:00');
 const newId=current.id;rows=await list('sm-a');assert.equal(rows.find(t=>t.status!=='Completed').id,newId);
 ({revision,...task}=current);res=await request('sr-a','/api/tasks/v2','PUT',{id:task.id,revision,task_data:{...task,due:'2028-02-01'}});assert.equal(res.status,403);
 await updateExpiry('',3);rows=await list('sr-a');assert.equal(rows.filter(t=>t.status!=='Completed').length,0);
});


test('Super Admin verified Google login transfer preserves owner ID, denies mismatched Google account and revokes former login',async()=>{
 const {sql,request,token}=await fixture();
 sql.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT');
 const now=Math.floor(Date.now()/1000),fresh=await token('root',{absoluteExp:now+86400});
 const begin=(email,cookie=fresh,user='root')=>request(user,'/api/admin/login-transfer','POST',{email},{Cookie:'nx_session='+cookie});
 assert.equal((await begin('next@example.test',await token('sr-a',{absoluteExp:now+86400}),'sr-a')).status,403);
 assert.equal((await begin('next@example.test',await token('root',{absoluteExp:now+86400-1200}))).status,403);
 assert.equal((await begin('sr-a@test.example')).status,409);
 const previousFetch=globalThis.fetch;
 let google={iss:'accounts.google.com',aud:'test',email_verified:'true',sub:'wrong-new-sub',email:'wrong@example.test'};
 globalThis.fetch=async url=>{
  const address=String(url);
  if(address.startsWith('https://oauth2.googleapis.com/tokeninfo?'))return Response.json(google);
  if(address==='https://oauth2.googleapis.com/token')return Response.json({id_token:'synthetic'});
  throw Error('Unexpected fetch: '+address);
 };
 try{
  const start=await begin('next@example.test');assert.equal(start.status,200,await start.clone().text());
  const state=new URL((await start.json()).url).searchParams.get('state');
  assert.ok(state);assert.match(start.headers.get('Set-Cookie'),/nx_admin_transfer=/);
  const callback=(st,cookie=fresh)=>request('root','/api/auth/google/callback?state='+encodeURIComponent(st)+'&code=synthetic','GET',null,{Cookie:'nx_session='+cookie+'; nx_oauth_state='+st+'; nx_admin_transfer='+st});
  const wrong=await callback(state);assert.equal(wrong.status,302);assert.match(wrong.headers.get('Location'),/login_transfer_failed/);
  assert.equal(sql.prepare("SELECT email FROM users WHERE id='root'").get().email,'root@test.example');
  google={iss:'accounts.google.com',aud:'test',email_verified:'true',sub:'verified-new-sub',email:'next@example.test'};
  const valid=await callback(state);assert.equal(valid.status,302);assert.match(valid.headers.get('Location'),/login_transfer=complete/);
  const owner=sql.prepare("SELECT id,google_sub,email FROM users WHERE id='root'").get();assert.equal(owner.id,'root');assert.equal(owner.google_sub,'verified-new-sub');assert.equal(owner.email,'next@example.test');
  assert.equal(sql.prepare("SELECT count(*) AS n FROM nx_team_access WHERE owner_id='root'").get().n,6);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM nx_account_records WHERE owner_id='root' AND collection='customers'").get().n,3);
  const expired=await request('root','/api/cloud/records?collection=customers','GET',null,{Cookie:'nx_session='+fresh});assert.equal(expired.status,401);
  const newCookie=valid.headers.getSetCookie().find(c=>c.startsWith('nx_session=')).split(';')[0];
  const active=await request('root','/api/cloud/records?collection=customers','GET',null,{Cookie:newCookie});assert.equal(active.status,200,await active.clone().text());
  assert.equal((await callback(state)).headers.get('Location'),'/?auth_error=login_transfer_failed');
 }finally{globalThis.fetch=previousFetch;}
});

test('Custom Field Designer: global and own-area definitions, cross-area/role write denial, scalar validation and archived data retention',async()=>{
 const {write,get,request,sql}=await fixture();
 const def=(key,areaId,kind='customers',type='text',extra={})=>({id:'cf_'+key,kind,type,label:key,areaId,order:100,required:false,showTable:true,archived:false,options:[],defaultValue:'',...extra});
 const global=def('global',''),a=def('areaA','amA'),b=def('areaB','amB');
 assert.equal((await write('root','customFieldDefs',global)).status,200);
 assert.equal((await write('am-a','customFieldDefs',a)).status,200);
 assert.equal((await write('am-b','customFieldDefs',b)).status,200);
 assert.deepEqual(await get('sr-a','customFieldDefs'),['cf_areaA','cf_global']);
 assert.deepEqual(await get('ssm-a','customFieldDefs'),['cf_areaA','cf_global']);
 assert.deepEqual(await get('sr-b','customFieldDefs'),['cf_areaB','cf_global']);
 assert.equal((await write('sr-a','customFieldDefs',def('denied','amA'))).status,403);
 assert.equal((await write('sm-a','customFieldDefs',def('denied2','amA'))).status,403);
 assert.equal((await write('am-a','customFieldDefs',def('forged','amB'))).status,403);
 assert.equal((await write('am-a','customFieldDefs',{...global,label:'Hacked global'},1)).status,403);
 assert.equal((await write('am-a','customFieldDefs',{...a,type:'number'},1)).status,400);
 const current={id:'customerA',staff:'srA',name:'A private client'};
 assert.equal((await write('sr-a','customers',{...current,nxCustomValues:{cf_areaB:'not allowed'}},1)).status,403);
 assert.equal((await write('sr-a','customers',{...current,nxCustomValues:{cf_global:'Shared',cf_areaA:'Private area'}},1)).status,200);
 assert.equal((await write('sr-a','customers',{...current,nxCustomValues:{cf_global:{nested:'invalid'}}},2)).status,400);
 const stored=()=>JSON.parse(sql.prepare("SELECT data_json FROM nx_account_records WHERE owner_id='root' AND collection='customers' AND record_id='customerA'").get().data_json);
 assert.equal(stored().nxCustomValues.cf_areaA,'Private area');
 assert.equal((await write('am-a','customFieldDefs',{...a,archived:true},1)).status,200);
 assert.equal((await write('sr-a','customers',{...current,nxCustomValues:{cf_areaA:'rewrite archived'}},2)).status,400);
 assert.equal((await write('sr-a','customers',{...current,name:'Updated by older device'},2)).status,200);
 assert.equal(stored().nxCustomValues.cf_areaA,'Private area');
 assert.equal((await write('root','customers',{...current,name:'Root update'},3)).status,200);
 assert.equal(stored().nxCustomValues.cf_areaA,'Private area');
 assert.equal((await write('root','customers',{...current,nxCustomValues:{cf_areaB:'wrong area'}},4)).status,403);
 const defs=await request('sr-b','/api/cloud/records?collection=customFieldDefs');
 assert.doesNotMatch(await defs.text(),/Private area|cf_areaA/);
});
test('numeric formulas are restricted to existing numeric operands; tasks and nested proposals validate custom fields',async()=>{
 const {write,request,sql}=await fixture();
 const def=(id,kind,type,extra={})=>({id:'cf_'+id,kind,type,label:id,areaId:'amA',order:100,required:false,showTable:true,archived:false,options:[],defaultValue:'',...extra});
 assert.equal((await write('am-a','customFieldDefs',def('num1','tasks','number'))).status,200);
 assert.equal((await write('am-a','customFieldDefs',def('num2','tasks','number'))).status,200);
 assert.equal((await write('am-a','customFieldDefs',def('unsafe','tasks','formula',{left:'cf_num1',right:'cf_num2',operator:'eval()'}))).status,400);
 assert.equal((await write('am-a','customFieldDefs',def('total','tasks','formula',{left:'cf_num1',right:'cf_num2',operator:'+'}))).status,200);
 const task={id:'taskAAAA',staff:'srA',title:'taskAAAA',status:'Planned',nxCustomValues:{cf_num1:0,cf_num2:3}};
 // The existing scoped task API stores the same validated scalar map as business records.
 const endpoint='/api/tasks/v2';
 const put=async task_data=>request('sr-a',endpoint,'PUT',{id:task_data.id,revision:1,task_data});
 // Verify actual task API route, not just frontend form handling.
 assert.equal((await put({...task,nxCustomValues:{cf_total:3}})).status,400);
 assert.equal((await put(task)).status,200);
 assert.deepEqual(JSON.parse(sql.prepare("SELECT task_data FROM tasks WHERE id='taskAAAA'").get().task_data).nxCustomValues,{cf_num1:0,cf_num2:3});
 assert.equal((await write('am-a','customFieldDefs',def('proposal','proposals','dropdown',{options:['A','B']}))).status,200);
 const client={id:'customerA',staff:'srA',name:'A',proposals:[{id:'proposal1',nxCustomValues:{cf_proposal:'C'}}]};
 assert.equal((await write('sr-a','customers',client,1)).status,400);
 client.proposals[0].nxCustomValues.cf_proposal='A';
 assert.equal((await write('sr-a','customers',client,1)).status,200);
});

test('customer removal enforces nested progress, issued policies, revisions and team scope for both owner and staff',async()=>{
 for(const actor of ['root','sr-a']){
  const {write,sql}=await fixture();
  const stamp='2026-12-31T08:00:00Z',base={id:'expected',staff:'srA',name:'Expected',stage:'Expected Client/ Customer'};
  const check=async(p,status)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json();};
  await check(write(actor,'customers',base),200);
  const discussion={...base,stage:'Discussion / Submission',proposalChecked:true,submissionChecked:true,proposals:[{id:'q'}],payments:[{id:'p',proposalId:'q',amount:1000}]};
  await check(write(actor,'customers',discussion,1),200);
  await check(write(actor,'customers',{...discussion,deletedAt:stamp},2),409);
  await check(write(actor,'customers',{...base,deletedAt:stamp},2),409);
  await check(write(actor,'customers',{...discussion,proposals:[{id:'q',deletedAt:stamp}]},2),409);
  const paymentRemoved={...discussion,submissionChecked:false,payments:[{...discussion.payments[0],deletedAt:stamp}]};
  await check(write(actor,'customers',paymentRemoved,2),200);
  const expected={...paymentRemoved,stage:base.stage,proposalChecked:false,proposals:[{id:'q',deletedAt:stamp}]};
  await check(write(actor,'customers',expected,3),200);
  await check(write(actor,'customers',{...expected,deletedAt:stamp},3),409); // stale revision
  await check(write(actor,'customers',{...expected,deletedAt:stamp},4),200);
  await check(write(actor,'customers',expected,5),409); // no resurrection
  const stored=JSON.parse(sql.prepare("SELECT data_json FROM nx_account_records WHERE owner_id='root' AND collection='customers' AND record_id='expected'").get().data_json);
  assert.equal(stored.deletedAt,stamp);assert.equal(stored.proposals[0].deletedAt,stamp);
  const late=await write(actor,'policies',{id:'latePolicy',customer:'expected',staff:'srA',number:'00123'});
  assert.ok([403,409].includes(late.status),await late.text());
  await check(write(actor,'customers',{id:'customerA',staff:'srA',deletedAt:stamp},1),409);
  const posted={...base,id:'postedClient',stage:'Policy Records',proposals:[{id:'q'}],payments:[{id:'p',proposalId:'q',policyId:'policyA',postedAt:stamp}]};
  await check(write(actor,'customers',posted),200);
  await check(write(actor,'customers',{...posted,payments:[{...posted.payments[0],deletedAt:stamp}]},1),409);
  await check(write(actor,'customers',{...posted,proposals:[{id:'q',deletedAt:stamp}]},1),409);
  await check(write(actor,'customers',{...posted,stage:base.stage,deletedAt:stamp},1),409);
  assert.equal((await write('sr-b','customers',{...base,deletedAt:stamp},5)).status,409);
 }
});
