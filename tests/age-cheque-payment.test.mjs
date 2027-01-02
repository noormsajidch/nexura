import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const clientSource=read('public/client-profile.js'),engineSource=read('public/ratebook-engine.js');
const baseQuote={quoteDate:'2027-01-02',dob:'1997-01-02',gender:'male'};
const engineContext={window:{}};vm.runInNewContext(engineSource,engineContext);
const rates=engineContext.window.NexuraRateBook;
test('direct age and DOB use the identical nearest-birthday rate lookup and gender adjustment',()=>{
 const direct={ageInputMode:'age',enteredAge:'30',quoteDate:baseQuote.quoteDate,gender:'male'};
 assert.equal(rates.quoteAge(direct),30);assert.equal(rates.quoteAge(baseQuote),30);
 assert.equal(rates.quoteRateAge(direct),rates.rateAge(baseQuote.dob,baseQuote.quoteDate,'male'));
 assert.equal(rates.quoteRateAge({...direct,gender:'female'}),28);
 assert.equal(rates.lookup('03',rates.quoteRateAge(direct),20).rate,48.42);
 for(const value of ['', ' ', '-1','2.5','121',NaN,null,false])assert.throws(()=>rates.quoteAge({...direct,enteredAge:value}));
 assert.throws(()=>rates.quoteAge({...direct,quoteDate:'2027-02-30'}));
 assert.throws(()=>rates.quoteAge({...direct,ageInputMode:'unknown'}));
});
function fixture(){
 const person={id:'s',name:'Test SR',designation:'Sales Representative',code:'01'};
 const customer={id:'c',name:'Test client',dob:'1997-01-02',staff:'s',stage:'Expected Client',proposals:[],payments:[]};
 const db={staff:[person],customers:[customer],policies:[]};
 const ctrl=()=>({value:'',checked:false,required:false,disabled:false,parentElement:{hidden:false},addEventListener(){},children:[],querySelectorAll(){return [];}});
 const form={elements:{},querySelector:()=>submitButton,querySelectorAll:()=>[gender],reportValidity:()=>true};
 const submitButton=ctrl(),gender=ctrl(),nodes=new Map();form.elements.gender=gender;form.elements.confirmRate=ctrl();
 const node=sel=>{if(sel==='#editForm')return form;if(!nodes.has(sel))nodes.set(sel,ctrl());return nodes.get(sel);};
 const field=name=>{form.elements[name]??=ctrl();return '';};
 const data=()=>Object.fromEntries(Object.entries(form.elements).filter(([k,v])=>!v.disabled&&(k!=='confirmRate'||v.checked)).map(([k,v])=>[k,v.value]));
 let submit,serial=0,saveCount=0,preview;
 const errors=[];
 const context={
  db,window:{NexuraRateBook:rates},document:{body:{dataset:{nxRole:'super_admin'},classList:{contains:()=>false}}},
  get:(collection,id)=>db[collection]?.find(r=>r.id===id),
  nxCustomModal:(kind,record,title,html,fn)=>{submit=fn;},$:node,field,select:field,note:field,
  option:()=>'',money:n=>'Rs. '+n,now:()=> '2027-01-02',stages:['Expected Client','Submission','Policy Records','Policy Records'],
  id:()=> 'id-'+(++serial),alert:m=>errors.push(m),esc:v=>String(v??''),nxAccount:{read:()=>({}),write(){}},
  save:()=>{saveCount++;return true;},nxShowSuccess:()=>{},formData:data,
  capturePreview:c=>{preview=c;}
 };
 // Stub only the quotation rendering surface; exercise the real shared form,
 // calculation, save path and in-memory proposal record for both entry points.
 const source=clientSource.replace('function proposalReview(c,proposalId=\'\',calculator=false){',"function proposalReview(c,proposalId='',calculator=false){capturePreview(c);return;");
 vm.runInNewContext(source,context);
 return {api:context.window.NexuraClientProfile,customer,form,node,errors,complete:()=>submit(data()),count:()=>saveCount,getPreview:()=>preview};
}
function fillQuote(f){
 const e=f.form.elements;
 e.ageInputMode.value='age';e.ageInputMode.onchange();
 e.enteredAge.value='30';e.enteredAge.oninput();
 assert.equal(e.dob.disabled,true);assert.equal(e.enteredAge.required,true);assert.equal(e.rate.value,48.42);
 e.sumAssured.value='100000';e.confirmRate.checked=true;f.node('#nx-calc-premium').onclick();
 assert.ok(Number(e.premium.value)>0);
}
test('add proposal switches age fields, recalculates on changes and never replaces customer DOB with a guessed date',()=>{
 const f=fixture();f.api.proposalForm(f.customer);
 const e=f.form.elements;
 assert.equal(e.ageInputMode.value,'dob');assert.equal(e.dob.disabled,false);assert.equal(e.enteredAge.disabled,true);
 fillQuote(f);
 e.enteredAge.value='31';e.enteredAge.oninput();
 assert.equal(e.premium.value,'');assert.equal(e.confirmRate.checked,false);
 e.enteredAge.value='30';e.enteredAge.oninput();e.confirmRate.checked=true;f.node('#nx-calc-premium').onclick();
 assert.equal(f.complete(),true);
 assert.equal(f.customer.dob,'1997-01-02');assert.equal(f.customer.proposals[0].dob,'');
 assert.equal(f.customer.proposals[0].enteredAge,30);assert.equal(f.customer.proposals[0].ratingAge,30);
 f.api.proposalForm(f.customer,f.customer.proposals[0].id);
 assert.equal(e.ageInputMode.value,'age');assert.equal(Number(e.enteredAge.value),30);
 e.ageInputMode.value='dob';e.ageInputMode.onchange();assert.equal(e.dob.required,true);assert.equal(e.enteredAge.disabled,true);
});
test('premium calculator direct age produces a quotation without creating or estimating DOB',()=>{
 const f=fixture();f.api.premiumCalculator();fillQuote(f);f.form.elements.calculatorClientName.value='Quotation client';
 assert.equal(f.complete(),false);
 const preview=f.getPreview();assert.equal(preview.name,'Quotation client');assert.equal(preview.dob,'');assert.equal(preview.proposals[0].ageNearestBirthday,30);assert.equal(f.count(),0);
});
test('new payment defaults to Cash, Cheque details are required, preserved as strings, and clear when switching back to Cash',()=>{
 const f=fixture();f.api.paymentForm(f.customer);
 const e=f.form.elements,details=f.node('#nx-cheque-details');
 assert.equal(e.paymentMode.value,'cash');assert.equal(details.hidden,true);assert.equal(e.accountNumber.disabled,true);
 Object.assign(e.amount,{value:'10000'});e.number.value='FORM-01';e.numberType.value='form';e.category.value='first';
 e.paymentMode.value='cheque';e.paymentMode.onchange();
 assert.equal(details.hidden,false);assert.equal(e.accountNumber.required,true);assert.equal(e.chequeNumber.required,true);
 e.accountNumber.value=' 001234567890 ';e.chequeNumber.value='';assert.equal(f.complete(),false);assert.equal(f.count(),0);
 e.chequeNumber.value='000123';assert.equal(f.complete(),true);
 const payment=f.customer.payments[0];assert.equal(payment.paymentMode,'cheque');assert.equal(payment.accountNumber,'001234567890');assert.equal(payment.chequeNumber,'000123');
 const receipt=f.api.paymentText(f.customer,payment);assert.match(receipt,/Payment mode: Cheque/);assert.doesNotMatch(receipt,/001234567890|000123/);
 f.api.paymentForm(f.customer,payment.id);assert.equal(e.paymentMode.value,'cheque');assert.equal(e.accountNumber.value,'001234567890');
 e.paymentMode.value='cash';e.paymentMode.onchange();assert.equal(e.accountNumber.disabled,true);assert.equal(e.chequeNumber.required,false);
 assert.equal(f.complete(),true);assert.equal(f.customer.payments[0].paymentMode,'cash');assert.equal(f.customer.payments[0].accountNumber,'');assert.equal(f.customer.payments[0].chequeNumber,'');
 f.customer.payments[0]={id:'legacy',number:'1',date:'2027-01-01',amount:500,category:'first',numberType:'form'};
 f.api.paymentForm(f.customer,'legacy');assert.equal(e.paymentMode.value,'');assert.equal(f.api.paymentModeLabel(f.customer.payments[0]),'Not recorded');
});
test('Submission Status shows the pending payment amount only, with a legacy amount fallback',()=>{
 const app=read('public/app.js'),start=app.indexOf('function customerTableRow('),end=app.indexOf('function renderCustomers(',start);
 const row=new Function('money','customerHierarchy','window',app.slice(start,end)+'return customerTableRow;')(v=>'Rs. '+v,()=>'',{});
 assert.equal(row({submissionChecked:true,submissionAmount:12000,submissionDate:'2027-01-02'}).at(-1),'Rs. 12000');
 assert.equal(row({submissionChecked:true,submissionAmount:900,payments:[{amount:200},{amount:300},{amount:900,postedAt:'date'},{amount:800,deletedAt:'date'}]}).at(-1),'Rs. 500');
 assert.equal(row({submissionChecked:true}).at(-1),'—');
});
test('server rejects malformed banking data and changes to posted banking details while allowing legacy payment rows',()=>{
 const worker=read('worker.js'),start=worker.indexOf('function nxClientPaymentDetailsError('),end=worker.indexOf('// Cross-record checks',start);
 const guard=new Function('reply',worker.slice(start,end)+'return nxClientRemovalError;')((body,status)=>({body,status}));
 const record=p=>({payments:[p]});
 const cheque={id:'p',paymentMode:'cheque',accountNumber:'00123456',chequeNumber:'000001'};
 assert.equal(guard(record({id:'legacy'}),null),null);
 assert.equal(guard(record(cheque),null),null);
 assert.equal(guard(record({...cheque,chequeNumber:''}),null).status,400);
 assert.equal(guard(record({...cheque,accountNumber:123}),null).status,400);
 assert.equal(guard(record({...cheque,paymentMode:'cash'}),null).status,400);
 assert.equal(guard(record({...cheque,paymentMode:'transfer'}),null).status,400);
 assert.equal(guard(record({...cheque,postedAt:'stamp'}),record(cheque)).status,400);
 assert.equal(guard(record({...cheque,postedAt:'stamp',chequeClearanceDate:'2026-12-30'}),record(cheque)),null);
 assert.equal(guard(record({...cheque,postedAt:'stamp',accountNumber:'new'}),record({...cheque,postedAt:'stamp'})).status,409);
 const columns=new Function(read('public/record-columns.js')+'return nxBusinessColumns;')().payments;
 const view=Object.fromEntries(columns.filter(c=>['accountNumber','chequeNumber','paymentMode'].includes(c.key)).map(c=>[c.key,c.read(cheque)]));
 assert.deepEqual(view,{paymentMode:'Cheque',accountNumber:'•••• 3456',chequeNumber:'•••• 0001'});
});
