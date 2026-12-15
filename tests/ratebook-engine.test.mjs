import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const ctx={window:{}};vm.runInNewContext(await readFile(new URL('../public/ratebook-engine.js',import.meta.url),'utf8'),ctx);const e=ctx.window.NexuraRateBook;
const input={sum:500000,rate:48.42,mode:'Yearly',plan:'03'};
test('known quotation and reverse budget',()=>{assert.equal(e.premium(input).total,24060);assert.equal(e.premium({...input,mode:'Half yearly'}).total,12511);const n=e.inverse(input,24060);assert.ok(e.premium({...input,sum:n}).total<=24060);assert.ok(e.premium({...input,sum:n+1}).total>24060);});
test('invalid dates, budgets and unknown plan rules rejected',()=>{assert.throws(()=>e.age('2026-02-30','2026-12-06'));assert.throws(()=>e.inverse(input,Infinity));assert.throws(()=>e.premium({...input,plan:'TE'}));assert.throws(()=>e.premium({...input,manualRules:{factor:1}}));assert.equal(e.lookup('03',30,20).rate,48.42);});
test('female lookup uses two fewer years and verified flat fee supports forward and reverse quotations',()=>{
 assert.equal(e.rateAge('1990-12-15','2026-12-15','female'),34);
 assert.equal(e.rateAge('1990-12-15','2026-12-15','male'),36);
 const q={sum:2000000,rate:110.27,mode:'Yearly',plan:'81',manualRules:{feeRate:0,feeCap:0,flatFee:100,rebate:0,threshold:0,factor:1}};
 assert.equal(e.premium(q).total,220640);
 const n=e.inverse(q,220640);
 assert.ok(n>=2000000);
 assert.ok(e.premium({...q,sum:n+1}).total>220640);
});
