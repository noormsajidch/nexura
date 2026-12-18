(()=>{
'use strict';
const storageKey=()=>nxAccount.key('records')+':daily-office-';
const read=name=>{try{return localStorage.getItem(storageKey()+name);}catch{return null;}};
const write=(name,value)=>{try{localStorage.setItem(storageKey()+name,value);}catch{}};
const message="Check today's To-Do's, Head Office Dispatch and Finance reminders.";
let notifying=false;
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
 const tasks=db.tasks.filter(task=>!task.policy&&!task.deletedAt&&task.status!=='Completed'&&
  [task.due,task.reminder?.slice(0,10)].filter(Boolean).some(inRange))
  .map(task=>[sections[0],firstDate(...[task.due,task.reminder?.slice(0,10)].filter(date=>date&&inRange(date))),task.title,task.reminder||'', '',task.note||'']);
 const dispatches=window.NexuraOfficeTools.pendingDispatchRows(db.dispatches,from,to)
  .map(([date,title,index,item])=>[sections[1],date,title+' #'+index,'','',item]);
 const finance=db.cashbooks.filter(book=>!book.deletedAt&&bookBalance(book.id)<0&&
  ([book.dueDate,book.reminder?.slice(0,10)].filter(Boolean).some(inRange)||(!book.dueDate&&!book.reminder&&!from)))
  .map(book=>[sections[2],firstDate(...[book.dueDate,book.reminder?.slice(0,10)].filter(inRange)),book.name,book.reminder||'',money(Math.abs(bookBalance(book.id))),book.note||'']);
 return [tasks,dispatches,finance].flatMap((rows,index)=>rows.length?
  rows.sort((a,b)=>(a[1]||'9999').localeCompare(b[1]||'9999')):
  [[sections[index],'','No pending records in this date range','','','']]);
}
function printReminders(){
 modal('Print Office Reminders',field('fromDate','From date','date')+field('toDate','Through date','date')+
  '<p class="muted">The report includes pending To-Do’s, Head Office Dispatch items and Finance balances. Leave the start blank to include overdue items.</p>',data=>{
  if(!available())return false;
  if(data.fromDate&&data.toDate&&data.fromDate>data.toDate){alert('From date must be on or before the through date.');return false;}
  const range=[data.fromDate?nxDateDisplay(data.fromDate):'Earliest',data.toDate?nxDateDisplay(data.toDate):'Any date'].join(' to ');
  pdf('Office Reminders',['Module','Pending date','Record','Reminder','Amount due','Notes'],reportRows(data.fromDate,data.toDate),{caption:range});
 });
 $('#editForm').elements.toDate.value=nxOfficeDay();
 $('#editForm [type=submit]').textContent='Print All / Save PDF';
}

async function browserNotice(today){
 if(notifying||!window.Notification||Notification.permission!=='granted'||read('notifications')!=='enabled'||read('notified')===today)return;
 notifying=true;
 const options={body:message,tag:'work-n-adapt-office-reminders'};
 try{
  if(navigator.serviceWorker){
   const registration=await navigator.serviceWorker.register('/office-notification-worker.js');
   if(!registration.active)return;
   if(!available())return;
   await registration.showNotification('Work N Adapt — Office reminders',options);
  }else{
   new Notification('Work N Adapt — Office reminders',options);
  }
  write('notified',today);
 }catch{
  // The in-app reminder remains available when device alerts are unavailable.
 }finally{notifying=false;}
}
function check(){
 if(!available()){document.getElementById('nx-today-reminder')?.remove();return;}
 const today=nxOfficeDay();
 const showBanner=Date.now()>=sunrise(today)&&read('reviewed')!==today;
 if(showBanner)browserNotice(today);
 const dashboard=document.getElementById('nx-dashboard-reminders');
 if(dashboard&&!dashboard.firstChild){
  const print=document.createElement('button');
  print.type='button';print.className='secondary';
  print.textContent='Print Pending Office Reminders';print.onclick=printReminders;
  dashboard.append(print);
 }
 if(document.hidden||!showBanner||document.getElementById('nx-today-reminder'))return;
 const box=document.createElement('section');box.id='nx-today-reminder';box.className='panel nx-office-reminder';
 const heading=document.createElement('strong');heading.textContent='Good morning';box.append(heading);
 const description=document.createElement('p');description.textContent=message;box.append(description);
 const actions=document.createElement('div');actions.className='row start';box.append(actions);
 const open=(module,section)=>{tile=module;tab=section;subtab='';render();window.scrollTo(0,0);};
 function button(label,fn){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;actions.append(b);}
 button("To-Do's",()=>open(6,"To-Do's"));
 button('Head Office Dispatch',()=>open(4,'Head Office Dispatch'));
 button('Finance',()=>open(3,'Payment Reminder'));
 button('Print All',printReminders);
 if(window.Notification&&Notification.permission!=='denied'&&read('notifications')!=='enabled'){
  button('Enable device alerts',async event=>{
   const control=event.currentTarget;
   try{
    if(await Notification.requestPermission()!=='granted')return;
    write('notifications','enabled');
    control.remove();
    browserNotice(today);
   }catch{}
  });
 }
 button('Dismiss for today',()=>{write('reviewed',today);box.remove();});
 document.querySelector('.layout')?.before(box);
}
new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class','data-nx-role']});
new MutationObserver(check).observe(document.getElementById('app'),{childList:true});
window.addEventListener('focus',check);
document.addEventListener('visibilitychange',check);
setInterval(check,60000);
check();
})();
