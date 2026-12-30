(()=>{
'use strict';
const storageKey=()=>nxAccount.key('records')+':daily-office-';
const read=name=>{try{return localStorage.getItem(storageKey()+name);}catch{return null;}};
const write=(name,value)=>{try{localStorage.setItem(storageKey()+name,value);}catch{}};
const message="Check today's To-Do's, Head Office Dispatch and Finance reminders.";
let notifying=false;
const officeClock=new Intl.DateTimeFormat('en-GB',{timeZone:nxOfficeTimezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const shown=new Set();
const alertKey=task=>JSON.stringify([task.id,task.due||'',task.dueTime||'',task.reminder||'']);
const activeTask=task=>task&&!task.policy&&!task.deletedAt&&!task.expirySuperseded&&task.status!=='Completed';
function timedAlerts(current){
 const today=nxOfficeDay(current),time=officeClock.format(current);
 const minute=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
 return [...db.tasks,...(window.NexuraPremiumReminders?.tasks()||[])].filter(activeTask).flatMap(task=>{
  const scheduled=[['Due',nxTaskDue(task)],['Reminder',task.reminder||'']];
  const eligible=scheduled.filter(([,value])=>{
   if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||!value.startsWith(today+'T'))return false;
   const age=minute(time)-minute(value.slice(11));
   return age>=0&&age<=5;
  });
  if(!eligible.length)return [];
  const value=eligible.map(([,date])=>date).sort().at(-1);
  return [{key:alertKey(task),taskId:task.id,title:task.title,value,premiumPolicyId:task.premiumPolicyId,premiumDue:task.due,
   label:eligible.filter(([,date])=>date===value).map(([label])=>label).join(' / ')}];
 });
}
const sections=["To-Do's","Head Office Dispatch","Finance"];

// Estimate sunrise for Karachi using solar declination and the equation of time.
function sunrise(isoDay){
 const utc=new Date(isoDay+'T00:00:00Z');
 const radians=Math.PI/180;
 const yearDay=(utc-Date.UTC(utc.getUTCFullYear(),0,1))/86400000;
 const angle=2*Math.PI*yearDay/365;
 const equation=229.18*(.000075+.001868*Math.cos(angle)-.032077*Math.sin(angle)-.014615*Math.cos(2*angle)-.040849*Math.sin(2*angle));
 const declination=.006918-.399912*Math.cos(angle)+.070257*Math.sin(angle)-.006758*Math.cos(2*angle)+.000907*Math.sin(2*angle)-.002697*Math.cos(3*angle)+.00148*Math.sin(3*angle);
 const latitude=24.86*radians;
 const hourAngle=Math.acos(Math.cos(90.833*radians)/(Math.cos(latitude)*Math.cos(declination))-Math.tan(latitude)*Math.tan(declination));
 return new Date(+utc+(720-4*(67.01+hourAngle/radians)-equation)*60000);
}

function available(){
 return !document.body.classList.contains('nx-session-locked')&&document.body.dataset.nxRole!=='viewer'&&window.NexuraScopedReady;
}
function reportRows(from,to){
 const inRange=date=>date?(!from||date>=from)&&(!to||date<=to):!from;
 const firstDate=(...dates)=>dates.filter(Boolean).sort()[0]||'';
 const tasks=[...db.tasks,...(window.NexuraPremiumReminders?.tasks()||[])].filter(task=>activeTask(task)&&
  [task.due,task.reminder?.slice(0,10)].filter(Boolean).some(inRange))
  .map(task=>[sections[0],firstDate(...[nxTaskDue(task),task.reminder].filter(date=>date&&inRange(date.slice(0,10)))),task.title,task.reminder||'', '',task.note||'']);
 const dispatches=window.NexuraOfficeTools.pendingDispatchRows(db.dispatches,from,to)
  .map(([date,title,index,item])=>[sections[1],date,title+' #'+index,'','',item]);
 const finance=db.cashbooks.filter(book=>!book.deletedAt&&bookBalance(book.id)<0&&
  ([book.dueDate,book.reminder?.slice(0,10)].filter(Boolean).some(inRange)||(!book.dueDate&&!book.reminder&&!from)))
  .map(book=>[sections[2],firstDate(...[book.dueDate,book.reminder?.slice(0,10)].filter(inRange)),book.name,book.reminder||'',money(Math.abs(bookBalance(book.id))),book.note||'']);
 return [tasks,dispatches,finance].flatMap(rows=>rows.sort((a,b)=>(a[1]||'9999').localeCompare(b[1]||'9999')));
}
async function browserNotice(key,title,body){
 if(notifying||!window.Notification||Notification.permission!=='granted'||read('notifications')!=='enabled'||read('notified:'+key))return;
 notifying=true;
 const options={body,tag:'work-n-adapt-'+key};
 try{
  if(navigator.serviceWorker){
   const registration=await navigator.serviceWorker.register('/office-notification-worker.js');
   if(!registration.active||!available())return;
   await registration.showNotification(title,options);
  }else{
   new Notification(title,options);
  }
  write('notified:'+key,'1');
 }catch{
  // The in-app reminder remains available when device alerts are unavailable.
 }finally{notifying=false;}
}
function topPanel(){
 let box=document.getElementById('nx-today-reminder');
 if(box)return box;
 box=document.createElement('section');box.id='nx-today-reminder';box.className='panel nx-office-reminder';
 box.innerHTML='<div class="row start" id="nx-reminder-summary"></div><div id="nx-timed-alerts" aria-live="polite"></div>';
 document.querySelector('.layout')?.before(box);
 return box;
}
function button(host,label,fn){
 const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;host.append(b);
}
function bindPendingActions(){
 const actions=document.getElementById('nx-pending-office-actions');
 if(!actions||actions.children.length)return;
 const headers=['Module','Pending date','Record','Reminder','Amount due','Notes'];
 actions.innerHTML='<form class="row start nx-office-range">'+field('fromDate','From date','date')+
  field('toDate','Through date','date')+'<button type="submit" class="secondary">Apply Dates</button></form>'+
  '<div class="row start nx-office-report-actions"></div><div class="nx-office-report"></div>';
 const form=actions.querySelector('form'),report=actions.querySelector('.nx-office-report');
 const controls=actions.querySelector('.nx-office-report-actions');
 form.elements.toDate.value=nxOfficeDay();
 const show=()=>{
  const from=form.elements.fromDate.value,to=form.elements.toDate.value;
  if(from&&to&&from>to){form.elements.toDate.setCustomValidity('Through date must be on or after From date.');form.reportValidity();return;}
  const rows=reportRows(from,to);
  report.innerHTML=table(headers,rows,row=>'<tr>'+row.map(value=>'<td dir="auto">'+esc(value)+'</td>').join('')+'</tr>');
  report.querySelector('table').dataset.reportTitle='Pending Office Reminders';
 };
 form.oninput=()=>form.elements.toDate.setCustomValidity('');
 form.onsubmit=event=>{event.preventDefault();if(available())show();};
 show();
 button(controls,'Print Pending Office Reminders',()=>{
  if(available())report.querySelector('.nx-report-print')?.click();
 });

 if(window.Notification&&Notification.permission!=='denied'&&read('notifications')!=='enabled'){
  button(controls,'Enable device alerts',async event=>{
   const control=event.currentTarget;
   try{
    if(await Notification.requestPermission()!=='granted')return;
    write('notifications','enabled');
    control.remove();
    check();
   }catch{}
  });
 }
}
function check(){
 if(!available()){
  document.getElementById('nx-today-reminder')?.remove();
  shown.clear();
  return;
 }
 const current=new Date(),today=nxOfficeDay(current);
 bindPendingActions();
 const overview=tile===6&&(tab===null||(tab==='Dashboard'&&!subtab));
 const review=overview&&current>=sunrise(today)&&read('reviewed')!==today;
 const alerts=timedAlerts(current);
 const previous=document.getElementById('nx-today-reminder');
 for(const line of previous?.querySelectorAll('[data-premium-alert-policy]')||[]){
  const policy=get('policies',line.dataset.premiumAlertPolicy);
  if(!window.NexuraPremiumReminders?.enabled()||window.NexuraPremiumReminders.currentDue(policy)!==line.dataset.premiumAlertDue)line.remove();
 }
 for(const line of previous?.querySelectorAll('[data-task-alert-id]')||[]){
  if(line.dataset.premiumAlertPolicy)continue;
  const task=get('tasks',line.dataset.taskAlertId);
  if(!activeTask(task)||alertKey(task)!==line.dataset.taskAlertKey)line.remove();
 }
 if(!review&&!alerts.length&&!previous?.querySelector('#nx-timed-alerts').children.length){
  previous?.remove();
  return;
 }
 const box=topPanel();
 const summary=box.querySelector('#nx-reminder-summary');
 const state=JSON.stringify([today,review]);
 if(summary.dataset.state!==state){
  summary.dataset.state=state;
  summary.replaceChildren();
  if(review){
   const heading=document.createElement('strong');heading.textContent='Daily Office Reminders';summary.append(heading);
   const open=(module,section)=>{tile=module;tab=section;subtab=module===6&&section==="To-Do's"?'today':'';render();window.scrollTo(0,0);};
   button(summary,"To-Do's",()=>open(6,"To-Do's"));
   button(summary,'Head Office Dispatch',()=>open(4,'Head Office Dispatch'));
   button(summary,'Finance',()=>open(3,'Payment Reminder'));
   button(summary,'Dismiss for today',()=>{write('reviewed',today);check();});
  }
 }
 const timed=box.querySelector('#nx-timed-alerts');
 for(const alert of alerts){
  if(shown.has(alert.key))continue;
  shown.add(alert.key);if(shown.size>2000)shown.delete(shown.values().next().value);
  const line=document.createElement('div');line.className='row start';line.dataset.taskAlertId=alert.taskId;line.dataset.taskAlertKey=alert.key;
  if(alert.premiumPolicyId){line.dataset.premiumAlertPolicy=alert.premiumPolicyId;line.dataset.premiumAlertDue=alert.premiumDue;}
  const text=document.createElement('strong');text.textContent=alert.label+' • '+alert.title+' • '+nxDateDisplay(alert.value);line.append(text);
  button(line,'Dismiss',()=>{line.remove();check();});
  timed.append(line);
 }
 box.hidden=!summary.children.length&&!timed.children.length;
 const pending=alerts.find(alert=>!read('notified:task:'+alert.key));
 if(pending){
  browserNotice('task:'+pending.key,'NEXURA+ — Scheduled tasks','A task is due or has a scheduled reminder. Open NEXURA+ to review it.');
 }else if(review){
  browserNotice('daily:'+today,'NEXURA+ — Office reminders',message);
 }
}
new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class','data-nx-role']});
new MutationObserver(check).observe(document.getElementById('app'),{childList:true});
window.addEventListener('focus',check);
document.addEventListener('visibilitychange',check);
setInterval(check,15000);
check();
})();
