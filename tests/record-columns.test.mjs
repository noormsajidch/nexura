import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/record-columns.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const tableSource=app.slice(app.indexOf('function table(headers'),app.indexOf('// NEXURA+ Security Patch 04')).trim();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(){
 const db={staff:[{id:'staff-a',name:'Staff A',code:'001'}],customers:[{id:'client-a',name:'Client A',nationalId:'0012',payments:[{id:'submission-a',number:'0001'}]}],cashbooks:[],policies:[],files:[]};
 const get=(collection,id)=>db[collection]?.find(r=>r.id===id);
 const ctx=vm.createContext({db,get,staffName:id=>get('staff',id)?.name||'—',clientName:id=>get('customers',id)?.name||'—',esc,nxAppText:v=>v,window:{},periodMetrics:[['fresh','FYP']],regularRuleLabels:{education:'Education'},badgeColors:[['#14834b','Green']]});
 vm.runInContext(source+'\n'+tableSource,ctx);return ctx;
}
test('expanded tables expose saved fields and preserve existing actions and scoped rows',()=>{
 const c=fixture(),html=vm.runInContext(`nxExpandedTable(['Name','Actions'],[{name:'A',education:'Master',note:'<script>$&</script>',mmsc:'no',personalNote:'private!',attachmentId:'internal-id',attachmentName:'document.pdf'}],r=>'<tr><td>'+esc(r.name)+'</td><td><button>Profile</button></td></tr>',nxPickColumns('staff'))`,c);
 assert.match(html,/Education/);assert.match(html,/Master/);assert.match(html,/No/);assert.match(html,/document\.pdf/);assert.match(html,/&lt;script&gt;\$&amp;&lt;\/script&gt;/);
 assert.match(html,/<button>Profile<\/button>/);assert.doesNotMatch(html,/private!|internal-id|<script>/);
 assert.equal((html.match(/<th /g)||[]).length,(html.match(/<td(?: | >|>)/g)||[]).length);
});
test('table and export share identical column ordering; preserve zero and leading-zero identifiers',()=>{
 const c=fixture(),value=vm.runInContext(`nxExpandedExport(['Record'],[['A']],[{customer:'client-a',staff:'staff-a',paymentId:'submission-a',premium:0,source:'issued',sumAssured:0}],nxPickColumns('policies'))`,c);
 const row=value.rows[0],headers=value.headers;
 assert.equal(headers.length,row.length);assert.equal(row[headers.indexOf('Premium (Rs.)')],0);
 assert.equal(row[headers.indexOf('National ID / Form / Policy Number')],'0012');
 assert.equal(row[headers.indexOf('Submission Number')],'0001');
 assert.equal(row[headers.indexOf('Sales Representative')],'Staff A');
});
test('empty lists retain every column and an accurate colspan; unknown properties are never enumerated',()=>{
 const c=fixture(),html=vm.runInContext(`nxFullRecordTable('performanceEntries',[])`,c);
 const count=(html.match(/<th /g)||[]).length;assert.ok(count>=30);assert.match(html,new RegExp('colspan="'+count+'"'));
 const values=vm.runInContext(`nxColumnValues(nxPickColumns('proposals'),{riders:'legacy-invalid',discussionPoints:null,rate:0,secret:'restricted'})`,c);
 assert.ok(values.includes(0));assert.ok(!values.includes('restricted'));
});
test('previous performance, proposal, staff, customer, task and policy forms have business-column coverage',()=>{
 const c=fixture();
 for(const [kind,keys] of Object.entries({staff:['education','mmsc','cadreContinuous','fcMosc','ssmContinuous','note','attachment'],customers:['guardianName','nationalId','dob','occupation','staff','note','attachment'],tasks:['note','repeatUnit','repeatInterval','repeatWeekdays','customer','attachment','dueTime'],policies:['number','guardianName','premium','term','sumAssured','receiptDate','srCode','smCode','ssmCode','amCode'],proposals:['plan','premium','dob','gender','quoteDate','rate','rateSource','riders','discussionPoints','note'],performanceEntries:['staff','performanceScope','fresh','renewal','nop','persistency','sourceConfirmed','alternativeQuota','note']})){
  const got=vm.runInContext('nxPickColumns('+JSON.stringify(kind)+').map(x=>x.key)',c);for(const key of keys)assert.ok(got.includes(key),kind+': '+key);
 }
});
