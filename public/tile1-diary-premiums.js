/* Focused Tile 1 update: premium reminders only inside Diary tabs */
(()=>{
'use strict';
const originalDiary=diary, premiumTab='Premium Reminders', reminders=window.NexuraPremiumReminders;
let premiumSearch='';
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function drawPremium(){
 const target=document.getElementById('nx-premium-list');if(!target)return;
 const records=reminders.visible().filter(({policy:p})=>{if(!premiumSearch.trim())return true;const c=db.customers.find(x=>x.id===p.customer)||{},st=db.staff.find(x=>x.id===p.staff)||{};return [JSON.stringify(p),JSON.stringify(c),JSON.stringify(st),p.importChannel,p.hierarchySnapshot,staffName(p.staff)].join(' ').toLocaleLowerCase().includes(premiumSearch.toLocaleLowerCase().trim())}).map(({policy,reminder:r})=>({...policy,due:r.due,notice:r.notice,reminderStatus:r.status}));

 const columns=['Policy Number','Client Name','Father / Spouse / Guardian','Phone / WhatsApp','Risk Date','Due Date','Reminder Date','Status','Address','Sum Assured','Premium','Premium Mode','SR Code','SM Code','SSM Code','AM Code','Staff Channel'];
 const report=records.map(p=>{const c=db.customers.find(x=>x.id===p.customer)||{};const st=db.staff.find(x=>x.id===p.staff)||{};const channel=String(p.importChannel||p.hierarchySnapshot||staffName(p.staff)||'');return [p.number||'',c.name||p.importName||'',c.guardian||c.guardianName||c.fatherSpouse||p.guardian||'',c.phone||p.phone||'',p.risk||'',p.due||'',p.notice,p.reminderStatus,c.address||p.address||'',p.sumAssured??p.sum??(p.source==='bulk-import'?p.amount:''),p.premium||'',p.mode||'',p.importCodes?.sr||p.channel?.find(x=>x.designation==='Sales Representative')?.code||p.srCode||st.code||'',p.importCodes?.sm||p.channel?.find(x=>x.designation==='Sales Manager')?.code||p.smCode||'',p.importCodes?.ssm||p.channel?.find(x=>x.designation==='Senior Sales Manager')?.code||p.ssmCode||'',p.importCodes?.am||p.channel?.find(x=>x.designation==='Area Manager')?.code||p.amCode||'',channel]});
 const extra=nxPickColumns('policies',[],['number','name','guardianName','phone','risk','due','address','sumAssured','premium','mode','srCode','smCode','ssmCode','amCode']);
 const expanded=nxExpandedExport(columns,report,records,extra);
 target.innerHTML='<p class="muted">'+records.length+' active reminder(s) · One per policy</p>'+nxExpandedTable([...columns,'Action'],records,(p,i)=>'<tr class="'+(p.reminderStatus==='Overdue'?'task-overdue':p.reminderStatus==='Due Today'?'task-today':'task-upcoming')+'">'+report[i].map(v=>'<td>'+safe(v)+'</td>').join('')+'<td>'+(canEditWorkflow()?'<button type="button" class="primary small" data-premium-complete="'+safe(p.id)+'" data-premium-due="'+safe(p.due)+'">Mark Paid</button>':'')+'</td></tr>',extra);
 target.querySelectorAll('[data-premium-complete]').forEach(button=>button.onclick=()=>reminders.settle(button.dataset.premiumComplete,button.dataset.premiumDue));
 document.getElementById('nx-premium-csv').onclick=()=>nxUseSelectedReport('#nx-premium-list','csv',()=>csv('nexura-premium-reminders',expanded.headers,expanded.rows));
 document.getElementById('nx-premium-pdf').onclick=()=>nxUseSelectedReport('#nx-premium-list','print',()=>pdf('Premium Reminders',expanded.headers,expanded.rows));
}
diary=function(){
 if(tab!==premiumTab){
  return originalDiary().replace('Overdue, today and upcoming tasks · completed tasks are hidden from To-Do\'s','To-Do\'s: overdue and today only').replace('Regular tasks and meetings · premium reminders are available separately in Customers','Regular tasks and meetings · premium reminders are available separately in Premium Reminders');
 }
 return main('Diary / Tasks','',tabs(['Diary / Tasks',premiumTab,'Archived Tasks'])+`<div class="panel"><div class="row"><h3>Premium Reminders</h3><label class="nx-switch-label"><span>OFF</span><span class="nx-switch"><input id="nx-premium-enabled" type="checkbox" role="switch" aria-label="Premium reminders" ${reminders.enabled()?'checked':''}><span class="nx-switch-track"></span></span><span>ON</span></label></div><p class="muted">One active reminder per policy. It stays overdue until full payment is confirmed; future installments are not listed before their notice date.</p><div id="nx-premium-content" ${reminders.enabled()?'':'hidden'}><div class="nx-premium-toolbar"><label>Advance notice<select id="nx-premium-lead">${[['7','7 days'],['15','15 days'],['30','30 days'],['month','1 calendar month'],['60','60 days'],['90','90 days']].map(([v,label])=>option(v,label)).join('')}</select></label><label class="nx-premium-search">Live Search <input id="nx-premium-search" type="search" placeholder="Live Search" value="${safe(premiumSearch)}"></label><div class="nx-premium-actions"><button type="button" class="secondary small" id="nx-premium-csv">Download CSV</button><button type="button" class="secondary small" id="nx-premium-pdf">PDF / Print</button></div></div><div id="nx-premium-list"></div></div><p id="nx-premium-off" class="muted" ${reminders.enabled()?'hidden':''}>Reminders are OFF.</p></div>`);
};
const previousRender=render;
render=function(){previousRender();if(tile!==0||tab!==premiumTab)return;
 const toggle=document.getElementById('nx-premium-enabled');if(!toggle)return;
 const ps=document.getElementById('nx-premium-search');if(ps)ps.oninput=()=>{premiumSearch=ps.value;drawPremium()};
 const lead=document.getElementById('nx-premium-lead');if(lead){lead.value=reminders.lead();lead.onchange=()=>{try{reminders.setLead(lead.value);drawPremium();}catch(error){alert(error.message);}};}
 toggle.onchange=()=>{reminders.setEnabled(toggle.checked);document.getElementById('nx-premium-content').hidden=!toggle.checked;document.getElementById('nx-premium-off').hidden=toggle.checked;if(toggle.checked)drawPremium()};
 if(reminders.enabled())drawPremium();
};
})();
