import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../public/'+name, import.meta.url),'utf8');
const app=read('app.js');
const helpers=app.slice(app.indexOf('function nxFunctionTiles('),app.indexOf('function main('));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(overrides={}){
 const ctx=vm.createContext({tile:6,tab:'Dashboard',subtab:'',selectedBook:'',esc,nxAppText:v=>v,...overrides});
 vm.runInContext(helpers,ctx);return ctx;
}
test('function tiles preserve the route key and expose exactly one active tile and its heading',()=>{
 const ctx=fixture({tile:1,tab:''});
 const html=vm.runInContext('tabs([["","Staff Listing"],"Hierarchy / Transfers","Attendance and Leaves"])',ctx);
 assert.match(html,/class="tabs nx-function-tiles"/);
 assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
 assert.match(html,/class="nx-function-tile active" data-tab="" aria-pressed="true"/);
 assert.match(html,/<\/div><h3[^>]*data-nx-current-section>Staff Listing<\/h3>$/);
 assert.match(html,/type="button"/);
});
test('nested navigation names the selected view separately; unselected groups have no false heading',()=>{
 const ctx=fixture();
 const html=vm.runInContext(`nxFunctionTiles([['today',"Today's To-Do's"],['office-pending',"Pending Office To-Do's"]],'office-pending','todo-view',true)`,ctx);
 assert.match(html,/data-todo-view="office-pending" aria-pressed="true"/);
 assert.match(html,/<h4[^>]*>Pending Office To-Do&#39;s<\/h4>$/);
 assert.match(html,/nx-function-tiles-nested/);
 assert.doesNotMatch(vm.runInContext(`nxFunctionTiles(['Criteria','Target'],'','subtab',true)`,ctx),/aria-pressed="true"|data-nx-current-section/);
});
test('labels and headings support translation and HTML escaping without changing route keys',()=>{
 const ctx=fixture({nxAppText:v=>v==='Criteria'?'A & <B>':v});
 const html=vm.runInContext(`nxFunctionTiles(['Criteria'],'Criteria')`,ctx);
 assert.match(html,/data-tab="Criteria"/);
 assert.equal((html.match(/A &amp; &lt;B&gt;/g)||[]).length,2);
 assert.doesNotMatch(html,/<B>/);
 assert.match(vm.runInContext(`nxFunctionTiles(["To-Do's"],"To-Do's")`,ctx),/nx-todo-warning/);
});
test('navigation keeps staff routes stable, offers explicit listing, clears nested state and restores focus',()=>{
 const buttons=[{dataset:{tab:'Hierarchy / Transfers'}},{dataset:{tab:''}}];
 let renders=0,focused='';
 const ctx=fixture({tile:1,tab:'Hierarchy / Transfers',subtab:'Hierarchy Check',$$:s=>s==='[data-tab]'?buttons:[],render:()=>renders++,$:s=>({focus:()=>{focused=s;}})});
 vm.runInContext('bindTabs()',ctx);
 buttons[0].onclick();
 assert.equal(ctx.subtab,'Hierarchy Check');assert.equal(renders,0);
 buttons[1].onclick();
 assert.equal(ctx.tab,'');assert.equal(ctx.subtab,'');assert.equal(renders,1);
 assert.equal(focused,'[data-tab][aria-pressed="true"]');
});
test('all seven modules retain shared tiles and alternate views retain complete navigation',()=>{
 assert.match(app,/function dashboardTabs\(\)\{return tabs\(/);
 for(const module of ['diary','staff','finance','files','adminTile','customers']){
  const start=app.indexOf('function '+module+'(');
  const end=app.indexOf('\nfunction ',start+1);
  assert.match(app.slice(start,end),/tabs\(/,module);
 }
 assert.match(app,/tabs\(\[\['','Staff Listing'\],\.\.\.t\]\)/);
 assert.match(read('policy-records-stage2.js'),/tabs\(\[\.\.\.new Set\(stages\),'Proposal Dashboard','Case Tracking'\]\)/);
 assert.match(read('tile1-diary-premiums.js'),/tabs\(\['Diary \/ Tasks',premiumTab,'Archived Tasks'\]\)/);
 assert.match(app,/only Super Admin may manage accounts/);
 assert.match(app,/Unauthorized: this section is not allowed for your account/);
});
test('tile styles provide large tap targets, two mobile columns, wrapping and selected focus',()=>{
 const css=read('professional.css');
 const rules=css.slice(css.indexOf('/* Module navigation: full-width'));
 assert.match(rules,/min-block-size:84px!important/);
 assert.match(rules,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(rules,/overflow-wrap:anywhere/);
 assert.match(rules,/\.nx-function-tile\.active/);
 assert.match(rules,/\.nx-function-tile:focus-visible/);
 assert.match(read('index.html'),/professional\.css\?v=function-tiles-1/);
});
