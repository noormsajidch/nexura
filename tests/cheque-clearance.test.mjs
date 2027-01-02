import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const worker=read('worker.js');
const guard=new Function('reply',worker.slice(worker.indexOf('function nxClientPaymentDetailsError('),worker.indexOf('// Cross-record checks'))+'return nxClientRemovalError;')((body,status)=>({body,status}));
const writeGuard=new Function(worker.slice(worker.indexOf('function nxClientWriteGuard('),worker.indexOf('async function nxTeamRecordAPI('))+'return nxClientWriteGuard;')();
const payment={id:'pay',paymentMode:'cheque',accountNumber:'123456',chequeNumber:'000123',date:'2026-12-29',amount:'10000'};
const stamp='2027-01-01T08:00:00.000Z';
const post={...payment,postedAt:stamp,policyId:'policy'};
const cleared={...payment,chequeClearanceDate:'2026-12-30',chequeClearedAt:stamp};
const customer=p=>({id:'client',payments:[p]});

test('D1 validation allows cash/legacy, requires clearance or an exact posting override and keeps late-clearance history immutable',()=>{
 assert.equal(guard(customer(payment),null),null);
 assert.equal(guard(customer(post),customer(payment)).status,400);
 for(const day of ['2026-12-28','2026-02-30','2099-01-01'])assert.equal(guard(customer({...post,chequeClearanceDate:day}),customer(payment)).status,400);
 assert.equal(guard(customer({...post,chequeClearanceDate:'2026-12-30'}),customer(payment)),null);
 assert.equal(guard(customer({...payment,chequeClearanceBypassAt:stamp}),customer(payment)).status,400);
 assert.equal(guard(customer({...post,chequeClearanceBypassAt:'2026-12-31T08:00:00Z'}),customer(payment)).status,400);
 const bypass={...post,chequeClearanceBypassAt:stamp};
 assert.equal(guard(customer(bypass),customer(payment)),null);
 const late={...bypass,chequeClearanceDate:'2027-01-01',chequeClearedAt:stamp};
 assert.equal(guard(customer(late),customer(bypass)),null);
 assert.equal(guard(customer({...late,chequeClearanceBypassAt:''}),customer(late)).status,409);
 assert.equal(guard(customer({...late,chequeClearanceDate:''}),customer(late)).status,409);
 assert.equal(guard(customer({...late,amount:'20000'}),customer(late)).status,409);
 // A cheque posted on a legacy version can still be cleared without a fabricated bypass event.
 assert.equal(guard(customer({...post,chequeClearanceDate:'2027-01-01'}),customer(post)),null);
 assert.equal(guard(customer({...payment,paymentMode:'cash',accountNumber:'',chequeNumber:'',chequeClearanceDate:'2026-12-30'}),null).status,400);
 assert.equal(guard(customer({id:'legacy',postedAt:stamp,policyId:'policy'}),null),null);
});
test('editing an uncleared/unposted cheque or resetting clearance is safe; offline edit plus new clearance needs fresh evidence',()=>{
 assert.equal(guard(customer({...cleared,amount:'20000'}),customer(cleared)).status,409);
 assert.equal(guard(customer({...cleared,amount:'20000',chequeClearanceDate:'',chequeClearedAt:''}),customer(cleared)),null);
 assert.equal(guard(customer({...cleared,amount:'20000',chequeClearanceDate:'2026-12-31',chequeClearedAt:'2027-01-01T09:00:00.000Z'}),customer(cleared)),null);
 assert.equal(guard(customer({...cleared,chequeClearanceDate:'2026-12-31'}),customer(cleared)).status,409);
});
test('atomic SQLite insertion guard blocks cheque-linked issuance/renewals until customer clearance or bypass is synchronized',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE nx_account_records(owner_id TEXT,collection TEXT,record_id TEXT,data_json TEXT,PRIMARY KEY(owner_id,collection,record_id))');
  const put=(col,id,data)=>db.prepare('INSERT OR REPLACE INTO nx_account_records VALUES (?,?,?,?)').run('owner',col,id,JSON.stringify(data));
  const allowed=(collection,record,revision=0)=>{
   const g=writeGuard(collection,record,'owner',revision);
   return !!db.prepare('SELECT 1 AS allowed WHERE 1=1'+g.sql).get(...g.args);
  };
  const policy={id:'policy',customer:'client',paymentId:'pay',sourcePaymentMode:'cheque'};
  const renewal={id:'renewal',policy:'policy',paymentId:'pay',sourcePaymentMode:'cheque'};
  put('policies','policy',policy);
  assert.equal(allowed('policies',policy),false);assert.equal(allowed('renewals',renewal),false);
  put('customers','client',customer(payment));
  assert.equal(allowed('policies',policy),false);assert.equal(allowed('renewals',renewal),false);
  assert.equal(allowed('policies',{...policy,sourcePaymentMode:undefined}),false);
  put('customers','client',customer(post));assert.equal(allowed('policies',policy),false);
  put('customers','client',customer({...post,chequeClearanceBypassAt:stamp}));
  assert.equal(allowed('policies',policy),true);assert.equal(allowed('renewals',renewal),true);
  assert.equal(allowed('policies',{...policy,id:'another-policy'}),false);
  put('customers','client',customer({...post,chequeClearanceDate:'2026-12-30'}));
  assert.equal(allowed('policies',policy),true);
  put('customers','client',customer({...post,deletedAt:stamp,chequeClearanceDate:'2026-12-30'}));assert.equal(allowed('policies',policy),false);
  assert.equal(allowed('policies',policy,1),true);
  put('customers','client',customer({...post,paymentMode:'cash'}));
  assert.equal(allowed('policies',{...policy,sourcePaymentMode:'cash'}),true);
  assert.equal(allowed('policies',{id:'direct',customer:'client'}),true);
 }finally{db.close();}
});
test('clearance status is available on tables and linked policy records and previous bypass remains distinguishable',()=>{
 const columns=new Function('get',read('public/record-columns.js')+'return nxBusinessColumns;')(()=>customer({...post,chequeClearanceBypassAt:stamp,chequeClearanceDate:'2026-12-30'}));
 const statuses=columns.payments.find(c=>c.key==='paymentStatus');
 assert.match(statuses.read({...post,chequeClearanceBypassAt:stamp}),/Pending clearance.*issued without clearance/);
 assert.equal(statuses.read({...post,chequeClearanceBypassAt:stamp,chequeClearanceDate:'2026-12-30'}),'Cleared');
 assert.equal(columns.policies.find(c=>c.key==='paymentStatus').read({customer:'client',paymentId:'pay'}),'Cleared');
 assert.equal(columns.payments.find(c=>c.key==='chequeClearanceBypassAt').read({...post,chequeClearanceBypassAt:stamp}),'Yes');
 assert.match(read('public/app.js'),/paymentRows=.*p.paymentMode==='cheque'/s);
});
