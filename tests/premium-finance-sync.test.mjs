import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const app=await load('public/app.js'),client=await load('public/client-profile.js'),sync=await load('public/record-cloud-sync.js');
test('dashboard calculator is the existing proposal workflow with manual name and optional client linkage',()=>{
 assert.match(app,/id="nx-premium-calculator"/);
 assert.match(app,/premiumCalculator\(\)/);
 assert.match(client,/premiumCalculator:\(\)=>proposalForm\(\{proposals:\[\]\},'',true\)/);
 assert.match(client,/calculator\?field\('calculatorClientName','Client Full Name'/);
 assert.match(client,/proposalReview\(\{name,dob:d.dob,proposals:\[record\]\},record.id,true\)/);
 assert.match(client,/const nameField=.*reportContactName/);
 assert.match(client,/Add to selected staff’s clients/);
 assert.match(client,/staff:person.id,dob:c.dob,stage:stages\[1\],proposalChecked:true,proposals:\[record\]/);
});
test('staff cashbook creation is stable by staff ID; legacy match needs confirmation',()=>{
 const text=app.slice(app.indexOf('function nxStaffCashbook('),app.indexOf('function transactionForm('));
 const person={id:'s1',name:'Ahmed',code:'012'},db={staff:[person],cashbooks:[]};
 let approvals=0,confirmValue=true;
 const get=(c,i)=>db[c].find(r=>r.id===i);
 const add=(c,r)=>{db[c].push(r);return r;};
 const update=(c,i,f)=>Object.assign(get(c,i),f);
 const make=new Function('db','get','add','update','confirm',text+'return nxStaffCashbook;');
 const book=make(db,get,add,update,()=>{approvals++;return confirmValue;});
 assert.equal(book('s1',false),null);assert.equal(book('s1',true).id,'staffbook-s1');
 assert.equal(book('s1',true).staffId,'s1');assert.equal(db.cashbooks.length,1);
 db.cashbooks=[{id:'legacy',name:'Ahmed (012)'}];confirmValue=false;
 assert.throws(()=>book('s1',true),/not linked/);assert.equal(approvals,1);
 confirmValue=true;assert.equal(book('s1',true).id,'legacy');assert.equal(db.cashbooks[0].staffId,'s1');
});
test('held retry downloads missing local cloud records, conservatively verifies 409 and has bounded feedback',async()=>{
 assert.match(sync,/action==='local-missing'&&recover&&row\)action='download'/);
 assert.match(sync,/if\(latest&&equal\(latest.record,record\)\)/);
 assert.match(sync,/Recover device copy/);
 assert.match(sync,/Cloud copy is missing/);
 assert.match(await load('public/sync-panel.js'),/Date.now\(\)\+60000/);
});
test('linked staff account uses volatile business record storage instead of persistent device cache',async()=>{
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),length:0};
 const doc={querySelector:s=>({content:s.includes('nx-account-id')?'user':s.includes('nx-generation')?'0':s.includes('nx-team-scope')?'scope1':''})};
 const ctx={document:doc,localStorage:storage,window:{fetch:()=>{}},URL,Request,Headers,location:{href:'https://example.test'}};
 vm.runInNewContext(await load('public/account-storage.js'),ctx);
 const scoped=ctx.window.NexuraAccountStorage.fromPage();
 scoped.write('records',{staff:[{id:'secret'}]});
 assert.equal(scoped.read('records').staff[0].id,'secret');
 assert.equal(storage.getItem(scoped.key('records')),null);
 scoped.write('reportIdentity',{office:'Office'});assert.ok(storage.getItem(scoped.key('reportIdentity')));
 const reloaded=ctx.window.NexuraAccountStorage.fromPage();
 assert.equal(reloaded.read('records'),null);
});

test('proposal verification and calculation are in top-to-bottom order, shared by both workflows',()=>{
 const body=client.slice(client.indexOf('function proposalForm'),client.indexOf('function quoteTotals'));
 const rate=body.indexOf("field('rate'"),check=body.indexOf('name="confirmRate"'),sum=body.indexOf("field('sumAssured'"),calc=body.indexOf('id="nx-calc-premium"'),premium=body.indexOf("field('premium'"),name=body.indexOf("field('calculatorClientName'");
 assert.ok(rate>=0&&rate<check&&check<sum&&sum<calc&&calc<premium&&premium<name);
 for(const key of ['rebate','flatFee','installments'])assert.ok(body.indexOf("field('"+key+"'")<calc);
 assert.match(body,/if\(!f.elements.confirmRate.checked\)throw Error/);
 assert.match(body,/invalidatePremium/);
});
