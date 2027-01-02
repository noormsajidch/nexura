import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
const app=await read('app.js');
test('global search finds scoped records and nested submissions with module, submodule, identifiers, phone and notes',async()=>{
 const db={staff:[{id:'s1',name:'Sample Staff',code:'0123',nationalId:'12345-1234567-1',phone:'+923001234567',address:'Office Road'},{id:'s2',name:'Deleted',deletedAt:'2027'}],customers:[{id:'c1',name:'Sample Client',nationalId:'11111-1111111-1',proposals:[{id:'p1',reference:'PROP-123',plan:'03'}],payments:[{id:'p2',number:'FORM-456',note:'Cheque received'},{id:'p3',deletedAt:'date'}]}],files:[{id:'f1',name:'Office File',number:'000123',type:'Reference Document',note:'Rate book'}],customLists:[{id:'l1',title:'Register',fields:[{id:'n'}]},{id:'l2',deletedAt:'date'}],customRows:[{id:'r1',listId:'l1',values:{n:'Visitor name'}},{id:'r2',listId:'l2',values:{n:'Deleted row'}}]};
 const window={},ctx={window,db,get:(c,k)=>(db[c]||[]).find(r=>r.id===k),document:{body:{dataset:{nxRole:'super_admin'}}},$:()=>null};
 vm.runInNewContext(await read('global-search.js'),ctx);
 const api=window.NexuraGlobalSearch,all=api.records();
 const staff=all.find(x=>x.record.id==='s1');
 assert.equal(staff.module,'Staff / Team');assert.equal(staff.source,'Staff Listing');
 assert.match(staff.details,/National ID: 12345-1234567-1/);assert.match(staff.details,/Phone: \+923001234567/);assert.match(staff.details,/Address: Office Road/);
 assert.equal(api.matches(staff,'1234512345671'),true);
 assert.equal(api.matches(staff,'923001234567'),true);
 assert.equal(api.matches(staff,'Office Road'),true);
 const pay=all.find(x=>x.record.id==='p2');
 assert.equal(pay.parent.id,'c1');assert.equal(pay.source,'Discussion / Submission');assert.equal(api.matches(pay,'FORM-456'),true);
 assert.equal(all.find(x=>x.record.id==='f1').source,'Reference Library');
 assert.equal(all.find(x=>x.record.id==='r1').source,'Custom Lists · Register');
 assert.equal(all.some(x=>['s2','p3','r2'].includes(x.record.id)),false);
 ctx.document.body.dataset.nxRole='staff';window.NexuraTeamAccess={staffId:'other'};
 assert.equal(api.records().some(x=>x.collection==='staff'),false);
});
test('direct cloud upload works for both account types, reports progress, retries transient chunks and sends generation',async()=>{
 const script=await read('cloud-files.js');
 for(const teamVersion of ['', 'scope']){
  const requests=[],progress=[];let failedOnce=false;
  const state={online:true};
  const window={},file=new Blob([new Uint8Array(300000)],{type:'application/pdf'});file.name='fixture.pdf';
  const ctx={window,navigator:{get onLine(){return state.online;}},document:{hidden:false,body:{classList:{contains:()=>false}}},nxAccount:{teamVersion,userId:'u1',generation:3},crypto:webcrypto,Blob,AbortSignal,attachmentType:async()=>file.type,URL,setTimeout:fn=>{fn();},fileOperation:()=>{throw Error('IndexedDB must not be used')},fetch:async(url,options)=>{
   requests.push({url,options});
   if(options.method==='PUT'&&!failedOnce){failedOnce=true;throw Error('temporary network');}
   return {ok:true,json:async()=>({ok:true,complete:false})};
  }};
  vm.runInNewContext(script,ctx);
  const result=await window.NexuraCloudFiles.uploadToRecord(file,'files','file-record',(done,total)=>progress.push([done,total]),'fixture-file-id');
  assert.equal(result,'fixture-file-id');
  assert.deepEqual(progress,[[262144,300000],[300000,300000]]);
  assert.deepEqual(requests.map(r=>r.options.method),['POST','PUT','PUT','PUT','POST']);
  for(const r of requests){assert.equal(r.options.headers['X-Nexura-Generation'],'3');assert.equal(r.options.headers['X-Nexura-User'],'u1');}
  assert.equal(JSON.parse(requests[0].options.body).recordId,'file-record');
  assert.equal(JSON.parse(requests.at(-1).options.body).finish,true);
  assert.equal(await window.NexuraCloudFiles.ensure(result),true);assert.equal(requests.length,5);
  state.online=false;await assert.rejects(window.NexuraCloudFiles.uploadToRecord(file,'files','file-record'),/Online session required/);
 }
});
test('attachment failure never reports saved, retry refers to the existing parent and D1 acknowledgement is required',async()=>{
 const text=app.slice(app.indexOf('async function saveRecordAttachment('),app.indexOf('// Deliberate confirmation'));
 let succeed=false,recordConfirmed=true,uploadCount=0;const progress=[],alerts=[],form={querySelector:()=>button},button={textContent:'Save'},status={hidden:true,set textContent(v){progress.push(v)}};
 const record={id:'r1'},file=new File(['%PDF-1.7'],'test.pdf',{type:'application/pdf'});
 const ctx={get:()=>record,$:s=>s==='#editForm'?form:status,attachmentAllowed:async()=>true,attachmentType:async()=>file.type,File,id:()=> 'stable-file-id',nxSaveNotice:new Map(),nxAttachmentUploading:0,nxSuccessTimer:0,clearTimeout(){},setTimeout:()=>0,alert:v=>alerts.push(v),nxAccount:{teamVersion:'scope'},window:{NexuraRecordSync:{waitForRecord:async()=>recordConfirmed,refresh:async()=>{}},NexuraCloudFiles:{uploadToRecord:async(f,c,r,cb,fid)=>{uploadCount++;assert.equal(r,'r1');assert.equal(fid,'stable-file-id');if(!succeed)throw Error('Network error');cb(5,5);return fid;}}}};
 vm.runInNewContext(text,ctx);
 assert.equal(await ctx.saveRecordAttachment('files','r1',file),false);
 assert.equal(form.nxAttachmentRetry.recordId,'r1');assert.ok(!progress.includes('✓ Saved'));assert.match(alerts[0],/not confirmed/);
 succeed=true;recordConfirmed=false;assert.equal(await ctx.saveRecordAttachment('files','r1',file),false);assert.equal(uploadCount,1);
 recordConfirmed=true;assert.equal(await ctx.saveRecordAttachment('files','r1',file),true);assert.equal(form.nxAttachmentRetry,undefined);assert.equal(progress.at(-1),'✓ Saved');
});
test('ordinary messages are concise and reference uploads use the same cloud-first path',async()=>{
 assert.doesNotMatch(app,/Record queued for D1 synchronization|Saved locally\. Synchronizing|async function storeAttachment/);
 assert.match(app,/nxShowSuccess\('Saved'\)/);assert.match(app,/Team assigned successfully/);
 const reference=await read('reference-library.js');
 assert.match(reference,/saveRecordAttachment\('files',saved.id,file\)/);assert.doesNotMatch(reference,/storeAttachment/);
 assert.match(await read('client-profile.js'),/calculator\?'Print':'PDF \/ Print'/);
 assert.match(await read('client-profile.js'),/if\(calculator\)downloadPDF=btn\('Download PDF'/);
});
