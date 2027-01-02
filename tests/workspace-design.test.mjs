import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {canScroll}=require('../public/workspace-overlays.js');
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
test('vertical scroll guard allows interior movement but rejects both overlay boundaries',()=>{
 assert.equal(canScroll(0,300,900,-15),false);
 assert.equal(canScroll(0,300,900,15),true);
 assert.equal(canScroll(250,300,900,-15),true);
 assert.equal(canScroll(250,300,900,15),true);
 assert.equal(canScroll(600,300,900,15),false);
 assert.equal(canScroll(600,300,900,-15),true);
 assert.equal(canScroll(0,300,300,15),false);
 assert.equal(canScroll(599.5,300,900,15),false);
 assert.equal(canScroll(250,300,900,0),false);
});
test('shared overlay keeps original action nodes and handlers and hands off related-record actions',async()=>{
 const [js,reports,html]=await Promise.all(['workspace-overlays.js','reports-upgrade.js','index.html'].map(read));
 assert.match(js,/dialog\.append\(heading,content\);menu\.append\(dialog\)/);
 assert.match(js,/menu\.open=true;dialog\.showModal\(\)/);
 assert.match(js,/content\.addEventListener\('click'.*finish\(\).*true\)/);
 assert.match(js,/dialog\.addEventListener\('cancel',e=>\{e\.preventDefault\(\);finish\(\);\}\)/);
 assert.match(reports,/!menu\.dataset\.nxOverlayMenu/);
 assert.match(reports,/e\.key==="Escape"&&!document\.querySelector\("dialog\[open\]"\)/);
 assert.match(html,/professional\.css[^\n]+\n<link rel="stylesheet" href="workspace-design\.css\?v=/);
});
test('record screen uses an independent scroll surface, sticky heading and inert background',async()=>{
 const [js,css]=await Promise.all(['workspace-overlays.js','workspace-design.css'].map(read));
 assert.match(js,/\.layout'\)\.inert=true/);
 assert.match(js,/\.layout'\)\.inert=false/);
 assert.match(js,/head\.append\(title,close\)/);
 assert.match(js,/body\.scrollTop=0;body\.scrollLeft=0/);
 assert.match(js,/doc\.addEventListener\('wheel'/);
 assert.match(js,/doc\.addEventListener\('touchmove'/);
 assert.match(css,/html\.nx-overlay-open\{overflow:hidden!important;overscroll-behavior:none!important\}/);
 assert.match(css,/#modal>\.inside\{[^}]+overflow:auto;overscroll-behavior:contain/s);
 assert.match(css,/\.nx-dialog-heading[^}]+position:sticky/s);
 assert.match(css,/table\.nx-mobile-cards[^}]+border-radius:11px/s);
});
test('Add Details already has an icon; shared icon decorator does not duplicate it',async()=>{
 const [js,icons]=await Promise.all(['app.js','navigation-icons.js'].map(read));
 assert.match(js,/class="nx-add-detail-icon"/);
 assert.match(icons,/:scope > \.nx-add-detail-icon/);
});

test('Dashboard search is the only global record finder; legacy manual connections are retained as data',async()=>{
 const [js,html]=await Promise.all(['app.js','index.html'].map(read));
 assert.doesNotMatch(js,/Find \/ Related Records|data-workflow="actions"/);
 assert.doesNotMatch(html,/src="workflow-links\.js/);
 assert.match(js,/workflowLinks:\[\]/);
});

test('sidebar module buttons align icons and text to the start of each row',async()=>{
 const css=await read('workspace-design.css');
 assert.match(css,/body\.nx-workspace-mode #nav button\{[^}]*justify-content:flex-start[^}]*text-align:start/s);
});
