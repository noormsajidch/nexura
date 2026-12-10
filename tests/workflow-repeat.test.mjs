import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const start=source.indexOf('function nxRepeatNext('),end=source.indexOf('function save(',start);const ctx=vm.createContext({});vm.runInContext(source.slice(start,end),ctx);
test('repeat schedules support days, weeks and calendar month/year clamping',()=>{assert.equal(ctx.nxRepeatNext('2026-12-10','days',2),'2026-12-12');assert.equal(ctx.nxRepeatNext('2026-12-10','weeks',1),'2026-12-17');assert.equal(ctx.nxRepeatNext('2027-01-31','months',1),'2027-02-28');assert.equal(ctx.nxRepeatNext('2024-02-29','years',1),'2025-02-28');assert.throws(()=>ctx.nxRepeatNext('2026-12-10','days',0));});
test('completion retains occurrence and resets subtasks for next due date',()=>{const t={due:'2026-12-10',reminder:'2026-12-10T09:00',repeatUnit:'weeks',repeatInterval:'1',status:'Completed',subtasks:[{text:'Follow up',done:true}]};ctx.nxAdvanceRepeat(t);assert.equal(t.due,'2026-12-17');assert.equal(t.reminder,'2026-12-17T09:00');assert.equal(t.status,'Planned');assert.equal(t.subtasks[0].done,false);assert.equal(t.repeatHistory[0].subtasks[0].done,true);});
