import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../public/'+f,import.meta.url),'utf8');
const code=read('custom-fields.js');
const defs=[
 {id:'cf_global',kind:'customers',type:'text',label:'Status',areaId:'',order:100,showTable:true},
 {id:'cf_a',kind:'customers',type:'currency',label:'Amount A',areaId:'a',order:200,showTable:true},
 {id:'cf_b',kind:'customers',type:'number',label:'B restricted',areaId:'b',order:300,showTable:true},
 {id:'cf_hidden',kind:'customers',type:'text',label:'Hidden field',areaId:'a',order:400,showTable:false},
 {id:'cf_archived',kind:'customers',type:'text',label:'Old field',areaId:'a',order:500,showTable:true,archived:true},
 {id:'cf_formula',kind:'customers',type:'formula',label:'Total',areaId:'a',order:600,showTable:true,left:'cf_a',right:'cf_other',operator:'+'}
];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(role='admin'){
 const db={customFieldDefs:defs,staff:[{id:'a',designation:'Area Manager',name:'A',code:'01'},{id:'b',designation:'Area Manager',name:'B',code:'02'},{id:'sr',designation:'Sales Representative',manager:'a'}]};
 const ctx=vm.createContext({window:{NexuraTeamAccess:{areaId:'a'}},document:{body:{dataset:{nxRole:role},classList:{contains:()=>false}}},db,get:(col,id)=>db[col]?.find(v=>v.id===id),esc,TextEncoder});
 vm.runInContext(code,ctx);
 return ctx.window.NexuraCustomFields;
}
test('custom columns respect team scope, order and hidden/archive settings; original built-in column name is protected',()=>{
 const api=fixture(),columns=api.columns('customers');
 assert.deepEqual(Array.from(columns,c=>c.key),['custom:cf_global','custom:cf_a','custom:cf_formula']);
 assert.equal(columns[0].label,'Status (Custom)');
 assert.equal(columns[1].read({nxCustomValues:{cf_a:0}}),0);
 assert.ok(fixture('super_admin').columns('customers').some(c=>c.key==='custom:cf_b'));
 assert.equal(columns.at(-1).read({staff:'sr',nxCustomValues:{cf_a:2,cf_other:3}}),5);
});
test('safe arithmetic never evaluates arbitrary expressions or divides by zero',()=>{
 const api=fixture(),values={cf_a:4,cf_b:2};
 for(const [operator,want] of [['+',6],['-',2],['*',8],['/',2],['eval()','']])assert.equal(api.calc({left:'cf_a',right:'cf_b',operator},values),want);
 assert.equal(api.calc({left:'cf_a',right:'cf_b',operator:'/'},{cf_a:1,cf_b:0}),'');
 assert.equal(api.calc({left:'cf_a',right:'cf_b',operator:'+'},{cf_a:'4',cf_b:2}),'');
});
test('profile output escapes values, retains archived data and excludes the other area definition',()=>{
 const api=fixture(),html=api.display('customers',{staff:'sr',nxCustomValues:{cf_global:'<script>bad</script>',cf_archived:'Retained',cf_hidden:'Hidden only in tables',cf_b:'Do not display'}});
 assert.match(html,/&lt;script&gt;bad&lt;\/script&gt;/);
 assert.match(html,/Old field \(Archived\)/);assert.match(html,/Retained/);
 assert.match(html,/Hidden only in tables/);
 assert.doesNotMatch(html,/B restricted|Do not display|<script>/);
});
test('designer uses direct D1 acknowledgement, shared forms and dynamic selected report columns',()=>{
 const app=read('app.js'),sync=read('record-cloud-sync.js');
 assert.match(app,/Custom Fields & Form Designer/);
 assert.match(app,/NexuraCustomFields\?\.collect\(form,data\)/);
 for(const k of ['tasks','staff','customers','cashbooks','transactions','files','movements','performanceEntries','policies']){
  if(k==='transactions')assert.match(app,/nxCustomModal\(attachmentOnly\|\|record\?\.transferId\?null:'transactions'/);
  else if(k==='policies')assert.ok(read('client-profile.js').includes("nxCustomModal('policies'"));
  else assert.ok(app.includes("nxCustomModal('"+k+"'"),k);
 }
 assert.match(sync,/await call\('customFieldDefs','POST',\{record,revision\}\)/);
 assert.match(sync,/ack\.revision!==revision\+1/);
 assert.match(read('record-columns.js'),/NexuraCustomFields\?\.columns\(kind\)/);
 assert.match(app,/taskExportHead=\(\)=>/);
});
