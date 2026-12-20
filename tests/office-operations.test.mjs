import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../worker.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://example.test',secret='test-office-secret';

async function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`
  CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT,role TEXT,status TEXT);
  CREATE TABLE tasks(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,status TEXT,due_date TEXT,task_data TEXT);
  CREATE TABLE nx_session_revocations(token_id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
  INSERT INTO users VALUES('owner','owner-sub','admin','active'),('other','other-sub','staff','active');
 `);
 for(const file of ['0005_account_records.sql','0007_business_reset.sql','0012_office_access.sql']){
  sql.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 }
 sql.exec("INSERT INTO nx_account_records VALUES('owner','cashbooks','bank','{\"id\":\"bank\",\"name\":\"Test Bank\"}',1)");
 function prepare(query,args=[]){
  return {
   bind(...values){return prepare(query,values);},
   async first(){return sql.prepare(query).get(...args)||null;},
   async all(){return {results:sql.prepare(query).all(...args)};},
   async run(){
    const stmt=sql.prepare(query);
    if(/^\s*(?:SELECT|WITH)\b/i.test(query))return {results:stmt.all(...args),meta:{changes:0}};
    // D1 includes rows written by triggers in its metadata.
    const before=sql.prepare('SELECT total_changes() AS count').get().count;
    stmt.run(...args);
    return {meta:{changes:sql.prepare('SELECT total_changes() AS count').get().count-before}};
   }
  };
 }
 const db={prepare,async batch(statements){
  sql.exec('BEGIN');
  try{
   const results=[];
   for(const stmt of statements)results.push(await stmt.run());
   sql.exec('COMMIT');
   return results;
  }catch(error){sql.exec('ROLLBACK');throw error;}
 }};
 const env={DB:db,SESSION_SECRET:secret};
 async function cookie(actor){
  const body=Buffer.from(JSON.stringify({id:actor,sub:actor+'-sub',ver:2,jti:crypto.randomUUID(),exp:Math.floor(Date.now()/1000)+600})).toString('base64url');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sign=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body));
  return 'nx_session='+body+'.'+Buffer.from(sign).toString('base64url');
 }
 async function request(space,data,actor='owner',query='',from=origin){
  const response=await worker.fetch(new Request(origin+'/api/office-operations?space='+space+query,{
   method:data?'POST':'GET',
   headers:{Cookie:await cookie(actor),Origin:from,'X-Nexura-User':actor},
   body:data?JSON.stringify(data):undefined
  }),env);
  return {status:response.status,...await response.json()};
 }
 const today=new Date(Date.now()+5*3600000).toISOString().slice(0,10);
 return {sql,env,request,today};
}
test('flashback is scoped to the owning account and validates saved tables',async()=>{
 const {request}=await fixture();
 const data={action:'create',kind:'snapshot',title:'Example',headers:['Name'],rows:[['Example']]};
 assert.equal((await request('reports',data,'owner','','https://other.test')).status,403);
 const created=await request('reports',data);
 assert.equal(created.status,201);
 assert.equal((await request('reports',null,'other','&id='+created.id)).status,404);
 assert.deepEqual((await request('reports',null,'owner','&id='+created.id)).item.data.rows,[['Example']]);
 assert.equal((await request('reports',{...data,rows:[['A','B']]})).status,400);
});

test('approved settlement posts once and preserves an auditable sequence',async()=>{
 const {request,today,sql}=await fixture();
 const item=await request('finance',{action:'create',kind:'receivable',title:'Example receipt',day:today,amount:'15.12',book:'bank'});
 assert.equal(item.status,201);
 assert.equal((await request('finance',{id:item.id,action:'settle',day:today,revision:1})).status,409);
 assert.equal((await request('finance',{id:item.id,action:'approve',revision:1},'other')).status,409);
 assert.equal((await request('finance',{id:item.id,action:'approve',revision:1})).status,200);
 const settlement={id:item.id,action:'settle',day:today,revision:2};
 assert.equal((await request('finance',settlement)).status,200);
 assert.equal((await request('finance',settlement)).status,409);
 const transactions=sql.prepare("SELECT data_json FROM nx_account_records WHERE collection='transactions'").all();
 assert.equal(transactions.length,1);
 assert.equal(JSON.parse(transactions[0].data_json).amount,'15.12');
 assert.equal(JSON.parse(transactions[0].data_json).type,'Credit');
 const events=await request('audit');
 assert.deepEqual(events.audit.map(entry=>entry.event),['created','settled','approved','pending']);
 assert.equal((await request('audit',null,'other')).audit.length,0);
});

test('cron redelivery is idempotent and generates a private inbox entry and a pending recurrence',async()=>{
 const {request,today,sql,env}=await fixture();
 const subscription=await request('reports',{action:'create',kind:'subscription',report:'office',frequency:'weekly',day:today});
 assert.equal(subscription.status,201);
 const recurrence=await request('finance',{action:'create',kind:'recurring',title:'Monthly item',direction:'payable',frequency:'monthly',amount:'1.50',day:today,book:'bank'});
 assert.equal(recurrence.status,201);
 sql.prepare("INSERT INTO tasks VALUES(?,?,?,?,?,?)").run('reminder','owner','Reminder without due date','Planned','',
  JSON.stringify({reminder:today+'T07:30'}));
 sql.prepare("UPDATE nx_account_records SET data_json=? WHERE owner_id='owner' AND record_id='bank'")
  .run(JSON.stringify({id:'bank',name:'Payment reminder',opening:-100,dueDate:today}));
 const event={scheduledTime:Date.parse(today+'T03:10:00Z')};
 await worker.scheduled(event,env);
 await worker.scheduled(event,env);
 const items=sql.prepare('SELECT kind,state,next_day FROM nx_office_items ORDER BY kind').all();
 assert.deepEqual(items.map(i=>i.kind),['delivery','payable','recurring','subscription']);
 assert.equal(items.find(i=>i.kind==='payable').state,'pending');
 assert.equal((await request('reports',null,'other')).items.length,0);
 const delivery=(await request('reports')).items.find(i=>i.kind==='delivery');
 assert.equal(delivery.state,'available');
 const report=(await request('reports',null,'owner','&id='+delivery.id)).item.data;
 assert.ok(report.rows.some(row=>row[0]==='Task'&&row[1]==='Reminder without due date'));
 assert.ok(report.rows.some(row=>row[0]==='Cashbook'&&row[1]==='Payment reminder'));
 assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM nx_account_records WHERE collection='transactions'").get().count,0);
});
