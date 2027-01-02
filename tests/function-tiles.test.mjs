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
test('select and reselect toggle primary and nested tiles, preserving Staff Listing empty route and focus',()=>{
 let renders=0,focused='';
 const button=(attribute,value,dataset)=>({dataset,getAttribute:name=>name==='data-'+attribute?value:null,focus:()=>{focused=value;}});
 const buttons=[button('tab','Hierarchy / Transfers',{tab:'Hierarchy / Transfers'}),button('tab','',{tab:''})];
 const todo=button('todo-view','today',{todoView:'today'});
 const report=button('dashboard-view','Reports',{dashboardView:'Reports'});
 const ctx=fixture({tile:1,tab:'Hierarchy / Transfers',subtab:'Hierarchy Check',$$:s=>s==='[data-tab]'?buttons:s==='[data-todo-view]'?[todo]:s==='[data-dashboard-view]'?[report]:[],render:()=>renders++});
 vm.runInContext('bindTabs()',ctx);
 buttons[0].onclick();
 assert.equal(ctx.tab,null);assert.equal(ctx.subtab,'');assert.equal(renders,1);assert.equal(focused,'Hierarchy / Transfers');
 buttons[1].onclick();
 assert.equal(ctx.tab,'');assert.equal(ctx.subtab,'');assert.equal(renders,2);assert.equal(focused,'');
 buttons[1].onclick();assert.equal(ctx.tab,null);
 ctx.tile=6;ctx.tab="To-Do's";todo.onclick();assert.equal(ctx.subtab,'today');todo.onclick();assert.equal(ctx.subtab,'today');
 ctx.tab='Dashboard';report.onclick();assert.equal(ctx.subtab,'Reports');report.onclick();assert.equal(ctx.subtab,'');
});
test('all modules start collapsed; Dashboard order, nested Reports and calculator route are correct',()=>{
 const ctx=fixture({tab:null,document:{body:{dataset:{nxRole:'super_admin'}}},window:{},tiles:['Diary / Tasks','Staff / Team','Customers / Clients','Finance','File Management','Admin'],stages:['Expected Client/ Customer','Discussion / Submission','Policy Records'],main:(title,actions,content)=>content,db:{tasks:[],staff:[],customers:[],policies:[],cashbooks:[],files:[]}});
 vm.runInContext(app.slice(app.indexOf('function nxDashboardTiles('),app.indexOf('function nxMyPerformance(')),ctx);
 vm.runInContext(app.slice(app.indexOf('function dashboardTodos('),app.indexOf('function adminTile(')),ctx);
 for(let i=0;i<7;i++){
  ctx.tile=i;
  const html=vm.runInContext('nxCollapsedModule()',ctx);
  assert.ok(html.includes('data-tab='));
  assert.doesNotMatch(html,/aria-pressed="true"|data-nx-current-section/);
 }
 const html=vm.runInContext('nxCollapsedModule()',ctx);
 assert.deepEqual([...html.matchAll(/data-tab="([^"]*)"/g)].map(m=>m[1]),['Dashboard','Premium Calculator','To-Do&#39;s','Office Assignments','Guest Visitors']);
 assert.doesNotMatch(html,/Reports/);
 ctx.tab='Dashboard';assert.match(vm.runInContext('dashboardTile()',ctx),/data-dashboard-view="Reports" aria-pressed="false"/);
 ctx.subtab='Reports';const reports=vm.runInContext('dashboardTile()',ctx);
 assert.match(reports,/data-dashboard-view="Reports" aria-pressed="true"/);assert.match(reports,/id="nx-report-inbox"/);assert.doesNotMatch(reports,/nx-dashboard-sync/);
 ctx.subtab='';ctx.tab='Premium Calculator';assert.match(vm.runInContext('dashboardTile()',ctx),/id="nx-premium-calculator"/);
 ctx.taskPanel=()=>'<div id="taskTable"></div>';ctx.tab="To-Do's";const todos=vm.runInContext('dashboardTodos()',ctx);assert.match(todos,/data-todo-view="today" aria-pressed="true"/);assert.match(todos,/id="taskTable"/);assert.doesNotMatch(todos,/nx-pending-office-actions/);
 assert.match(app,/let tile=6,tab=null/);
});
test('premium calculator tile opens once, then collapses on reselect',()=>{
 let opens=0;const b={dataset:{tab:'Premium Calculator'},getAttribute:()=>'Premium Calculator',focus(){}};
 const ctx=fixture({tab:null,window:{NexuraClientProfile:{premiumCalculator:()=>opens++}},$$:s=>s==='[data-tab]'?[b]:[],render:()=>{}});
 vm.runInContext('bindTabs()',ctx);b.onclick();assert.equal(ctx.tab,'Premium Calculator');assert.equal(opens,1);b.onclick();assert.equal(ctx.tab,null);assert.equal(opens,1);
});
test('complete reporting channel shows assigned hierarchy and missing direct-report levels, not unrelated data',()=>{
 const designations=['Sales Representative','Sales Manager','Senior Sales Manager','Area Manager'];
 const [sr,sm,ssm,am]=designations.map((designation,i)=>({id:'s'+i,name:'Staff '+i,code:'C'+i,designation,manager:i<3?'s'+(i+1):''}));
 let visible=[sr,sm,ssm,am];
 const ctx=fixture({designations,window:{},get:(c,id)=>visible.find(r=>r.id===id),staff:sr});
 vm.runInContext(app.slice(app.indexOf('function nxReportingChannel('),app.indexOf('function staffProfile(')),ctx);
 assert.deepEqual(Array.from(vm.runInContext('nxReportingChannel(staff).map(s=>s.id)',ctx)),['s0','s1','s2','s3']);
 assert.match(vm.runInContext('nxReportingChannelMarkup(staff)',ctx),/Area Manager<\/small><strong>Staff 3 · C3/);
 // A linked SM can see their own redacted ancestors, without adding full ancestor records to the local staff collection.
 visible=[sr,sm];ctx.window.NexuraTeamAccess={staffId:sm.id,reportingChannel:[sm,ssm,am]};
 assert.deepEqual(Array.from(vm.runInContext('nxReportingChannel(staff).map(s=>s.id)',ctx)),['s0','s1','s2','s3']);
 assert.equal(visible.length,2);
 sm.manager='other';assert.deepEqual(Array.from(vm.runInContext('nxReportingChannel(staff).map(s=>s.id)',ctx)),['s0','s1']);
 ctx.window.NexuraTeamAccess=null;visible=[sr,am];sr.manager=am.id;
 const direct=vm.runInContext('nxReportingChannelMarkup(staff)',ctx);
 assert.match(direct,/Sales Manager<\/small><strong>Not assigned in reporting channel/);
 assert.match(direct,/Area Manager<\/small><strong>Staff 3 · C3/);
 sr.manager=sr.id;assert.equal(vm.runInContext('nxReportingChannel(staff).length',ctx),1);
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
 assert.match(read('index.html'),/professional\.css\?v=[^"]+/);
});

test('main positions creation actions with the selected section heading before search or filters',()=>{
 const ctx=fixture({tile:1,tab:'',subtab:''});
 vm.runInContext(app.slice(app.indexOf('function nxPlaceSectionActions('),app.indexOf('function render(){')),ctx);
 const html=vm.runInContext(`main('Staff / Team','<button id="addStaff">Add Staff</button><button id="addPerformance">Add Previous Performance</button>',tabs([['','Staff Listing'],'Hierarchy / Transfers'])+'<input id="staffSearch" type="search">')`,ctx);
 const header=html.indexOf('nx-module-header'),tiles=html.indexOf('nx-function-tiles'),toolbar=html.indexOf('nx-section-toolbar'),heading=html.indexOf('data-nx-current-section'),add=html.indexOf('id="addStaff"'),search=html.indexOf('id="staffSearch"');
 assert.ok(header<tiles&&tiles<toolbar&&toolbar<heading&&heading<add&&add<search);
 assert.equal((html.match(/id="addStaff"/g)||[]).length,1);
 assert.doesNotMatch(html,/Find \/ Related Records|nx-workflow-records/);
 assert.match(html,/data-nx-current-section>Staff Listing<\/h3>/);
 ctx.tile=6;ctx.tab="To-Do's";ctx.subtab='today';
 const nested=vm.runInContext(`main('Dashboard','<button id="addTask">Add Task</button>',nxFunctionTiles(["To-Do's"],tab)+nxFunctionTiles([['today',"Today's To-Do's"]],subtab,'todo-view',true)+'<input type="search">')`,ctx);
 assert.match(nested,/nx-section-toolbar"><h4[^>]*data-nx-current-section>Today&#39;s To-Do&#39;s<\/h4><div class="nx-section-actions"><button id="addTask"/);
 assert.match(vm.runInContext(`main('Fallback','<button id="safe">Add</button>','<p>Content</p>')`,ctx),/nx-module-header.*id="safe"/);
});
