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

test('mobile cards retain expanded table fields, selected-column visibility and original controls',async()=>{
 const {default:cards}=await import('../public/mobile-record-cards.js');
 function classes(names=[]){
  const set=new Set(names);
  return {contains:v=>set.has(v),toggle(v,on){if(on)set.add(v);else set.delete(v);}};
 }
 const cell=(text,opts={})=>({textContent:text,colSpan:1,rowSpan:1,style:{display:opts.hidden?'none':''},dataset:{...opts.dataset},classList:classes(opts.classes),querySelector:selector=>opts.action&&selector.includes('button')?opts.action:null,...opts.overrides});
 const row=(cells,extra={})=>({cells,hidden:false,dataset:{},classList:classes(),...extra});
 const button={onclick:()=>42};
 const headers=['Name','Actions','Education','Notes','Row Total'].map((name,i)=>cell(name,{dataset:{nxColumn:name},hidden:i===2}));
 const values=[cell('Ali'),cell('Profile',{action:button}),cell('Degree',{hidden:true}),cell('Multi-line note'),cell('10')];
 const visible=row(values);
 const hidden=row(values.slice(0,4),{hidden:true});
 const summary=row([cell('Total: 10',{overrides:{colSpan:4}})],{dataset:{nxReportGenerated:'1'}});
 const table={isConnected:true,tHead:{rows:[row(headers)]},tBodies:[{rows:[visible,hidden,summary]}],dataset:{nxExpanded:'true'},classList:classes()};
 assert.equal(cards.label(table),true);
 assert.ok(table.classList.contains('nx-mobile-cards'));
 assert.deepEqual(values.map(c=>c.dataset.nxLabel),['Name','Actions','Education','Notes','Row Total']);
 assert.equal(values[2].style.display,'none');assert.equal(hidden.hidden,true);
 assert.equal(values[1].querySelector('button'),button);assert.equal(values[1].classList.contains('nx-mobile-actions'),true);
 assert.equal(values[3].classList.contains('nx-mobile-wide'),true);
 assert.equal(summary.classList.contains('nx-mobile-summary'),true);assert.equal(summary.cells[0].dataset.nxLabel,'');
 assert.deepEqual(table.tHead.rows[0].cells,headers);assert.deepEqual(visible.cells,values);
 // Reporting adds a total only for the displayed page. Switching pages
 // must relabel visible rows, while malformed merged tables stay tables.
 hidden.hidden=false;hidden.cells.push(cell('22'));visible.hidden=true;
 assert.equal(cards.label(table),true);assert.equal(hidden.cells[4].dataset.nxLabel,'Row Total');
 hidden.cells.pop();assert.equal(cards.label(table),false);assert.equal(table.classList.contains('nx-mobile-cards'),false);
});

test('mobile card CSS uses screen-only layout, preserves filtered rows and keeps card actions balanced',()=>{
 const css=readFileSync(new URL('../public/professional.css',import.meta.url),'utf8');
 assert.match(css,/@media screen and \(max-width:767px\)\{\s*table\.nx-mobile-cards/);
 assert.match(css,/table\.nx-mobile-cards tbody tr\[hidden\]\{display:none!important\}/);
 assert.match(css,/td\.nx-mobile-actions\{grid-column:1\/-1;order:1;display:flex/);
 assert.doesNotMatch(css,/table\.nx-mobile-cards td\{display:block!important/);
 assert.match(css,/\.nx-section-actions\{flex:1 0 100%;display:grid/);
});
