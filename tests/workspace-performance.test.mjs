import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const {createRefreshScheduler,minimalRoots,debounce}=require('../public/workspace-performance.js');
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('background updates wait until interaction is idle and an open editor is closed',()=>{
 let now=0,blocked=false,renders=0,job=null;
 const scheduler=createRefreshScheduler({now:()=>now,delay:(fn,ms)=>{job={fn,at:now+ms};return job;},cancel:()=>{job=null;},isBlocked:()=>blocked,refresh:()=>renders++,idleMs:500});
 const advance=ms=>{now+=ms;if(job&&job.at<=now){const fn=job.fn;job=null;fn();}};
 scheduler.request();scheduler.activity();advance(300);scheduler.activity();advance(300);assert.equal(renders,0);
 blocked=true;advance(500);assert.equal(renders,0);
 blocked=false;advance(500);assert.equal(renders,1);
 scheduler.request();scheduler.consumed();advance(2000);assert.equal(renders,1);
});
test('new DOM mutation roots are deduplicated instead of repeatedly scanning the whole page',()=>{
 const parent={nodeType:1,isConnected:true,parentElement:null};
 const child={nodeType:1,isConnected:true,parentElement:parent};
 const detached={nodeType:1,isConnected:false};
 assert.deepEqual(minimalRoots([child,parent,child,detached,{nodeType:3}]),[parent]);
});
test('bursty live search runs once with final value; detached control is ignored',async()=>{
 const results=[];const run=debounce(v=>results.push(v.target.value),15);
 const target={value:'a',isConnected:true};
 run({target});target.value='ab';run({target});target.value='abc';run({target});
 await new Promise(r=>setTimeout(r,40));assert.deepEqual(results,['abc']);
 run({target});target.isConnected=false;await new Promise(r=>setTimeout(r,40));assert.deepEqual(results,['abc']);
});
const collections=['staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows','taskOccurrences','workflowLinks'];
async function syncFixture(count,{withPending=false,withBase=true,download=false,failDownload=false}={}){
 const staff=Array.from({length:count},(_,i)=>({id:'person-'+i,name:'Person '+i,designation:'Sales Representative'}));
 const cloud=staff.map(record=>({id:record.id,data_json:JSON.stringify(record),revision:1}));
 const bases={staff:Object.fromEntries(staff.map(record=>[record.id,{record,revision:1}]))};
 const values=new Map([['test:cloud-bases-v1',JSON.stringify(withBase?bases:{})],['test:cloud-bases-v1:new-records',JSON.stringify(withPending?{staff:Object.fromEntries(staff.map(r=>[r.id,true]))}:{})]]);
 const writes=[];let yields=0,uploads=0,recordWrites=0;
 const db=Object.fromEntries(collections.map(c=>[c,c==='staff'&&!download?structuredClone(staff):[]]));
 const ctx={window:{addEventListener(){},NexuraScopedReady:true,NexuraWorkPerf:{yieldUI:async()=>{yields++;},requestRefresh(){}}},document:{hidden:false,getElementById:()=>null,addEventListener(){},body:{classList:{contains:()=>false},dataset:{nxRole:'admin'}}},navigator:{onLine:true},nxAccount:{key:()=> 'test',userId:'u',generation:0,write(){recordWrites++;if(failDownload)throw Error('Quota exceeded');}},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>{writes.push(k);values.set(k,v);}},db,AbortSignal,setTimeout,queueMicrotask,fetch:async(url,options)=>{const collection=new URL(url,'https://example.test').searchParams.get('collection');if(options.method==='POST')uploads++;return {ok:true,json:async()=>({ok:true,records:collection==='staff'?cloud:[],next_cursor:null})};}};
 vm.runInNewContext(await load('public/record-cloud-sync.js'),ctx);
 await ctx.window.NexuraRecordSync.refresh();
 return {db,writes,yields,uploads,values,recordWrites};
}
test('already synchronized records perform zero revision writes and yield between batches',async()=>{
 const result=await syncFixture(250);
 assert.equal(result.writes.length,0);assert.ok(result.yields>=4);assert.equal(result.uploads,0);assert.equal(result.db.staff.length,250);
});
test('new matching bases and approved markers are committed in bounded batches',async()=>{
 const result=await syncFixture(250,{withPending:true,withBase:false});
 const key='test:cloud-bases-v1';
 assert.equal(Object.keys(JSON.parse(result.values.get(key)).staff).length,250);
 assert.equal(Object.keys(JSON.parse(result.values.get(key+':new-records')).staff).length,0);
 assert.ok(result.writes.length<25);assert.equal(result.uploads,0);
});
test('cloud downloads persist in bounded slices, with rollback if storage fails',async()=>{
 const result=await syncFixture(250,{download:true,withBase:false});
 assert.equal(result.db.staff.length,250);assert.equal(result.uploads,0);assert.ok(result.recordWrites>0&&result.recordWrites<15);
 const failed=await syncFixture(50,{download:true,withBase:false,failDownload:true});
 assert.equal(failed.db.staff.length,0);assert.equal(failed.writes.length,0);
});
test('Fusion footer is outside the replaceable main area and the header contains only office identity',async()=>{
 const html=await load('public/index.html'),svg=await load('public/brand-mark.svg');
 const header=html.match(/<header>[\s\S]*?<\/header>/)?.[0]||'';
 assert.match(header,/id="nx-office-title"/);assert.doesNotMatch(header,/nx-brand-mark|nx-brand-tagline|nx-footer-wordmark/);
 assert.match(html,/<main id="app"><\/main>\s*<footer id="nx-brand-footer"/);
 assert.match(svg,/fusion-cutout/);assert.match(svg,/#2563EB/);assert.match(svg,/#0F766E/);
 assert.ok(html.indexOf('workspace-performance.js')<html.indexOf('workspace-guard.js'));
});
