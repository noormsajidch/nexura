import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const ctx={window:{}};vm.runInNewContext(await readFile(new URL('../public/ratebook-engine.js',import.meta.url),'utf8'),ctx);const e=ctx.window.NexuraRateBook;
const input={sum:500000,rate:48.42,mode:'Yearly',plan:'03'};
test('known quotation and reverse budget',()=>{assert.equal(e.premium(input).total,24060);assert.equal(e.premium({...input,mode:'Half yearly'}).total,12511);const n=e.inverse(input,24060);assert.ok(e.premium({...input,sum:n}).total<=24060);assert.ok(e.premium({...input,sum:n+1}).total>24060);});
test('invalid dates, budgets and unknown plan rules rejected',()=>{assert.throws(()=>e.age('2026-02-30','2026-12-06'));assert.throws(()=>e.inverse(input,Infinity));assert.throws(()=>e.premium({...input,plan:'TE'}));assert.throws(()=>e.premium({...input,manualRules:{factor:1}}));assert.equal(e.lookup('03',30,20).rate,48.42);});
