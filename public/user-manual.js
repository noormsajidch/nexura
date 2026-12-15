(() => {
 'use strict';

 const sections = [
  ['Getting started','آغاز کیسے کریں',
   'Use Menu to open a module. Dashboard → To-Do’s shows your current work. Search for an existing record before adding one.',
   'ماڈیول کھولنے کے لیے Menu استعمال کریں۔ Dashboard → To-Do’s میں موجودہ کام دیکھیں۔ نیا ریکارڈ بنانے سے پہلے موجودہ ریکارڈ تلاش کریں۔'],
  ['Tasks and linked records','کام اور منسلک ریکارڈز',
   'Use Add Diary / Task to enter work, a due date, a reminder and subtasks. Use Linked Records for related records, and Create Linked File to carry task details into File Management.',
   'کام، آخری تاریخ، یاد دہانی اور ذیلی کام درج کرنے کے لیے Add Diary / Task استعمال کریں۔ متعلقہ ریکارڈز Linked Records میں دیکھیں۔ کام کی تفصیل فائل میں منتقل کرنے کے لیے Create Linked File دبائیں۔'],
  ['Files, dispatch and policies','فائلیں، ڈسپیچ اور پالیسیاں',
   'File Management issues a numeric file number after cloud sync. Open the file to view its source or print a report. Use Head Office Dispatch to record dispatches and Policy Records to review issued policies.',
   'کلاؤڈ سنک کے بعد File Management فائل کو عددی نمبر دیتا ہے۔ اصل ریکارڈ دیکھنے یا رپورٹ پرنٹ کرنے کے لیے فائل کھولیں۔ ڈسپیچ کے لیے Head Office Dispatch اور جاری شدہ پالیسیوں کے لیے Policy Records کھولیں۔'],
  ['Office assignments','دفتری ذمہ داریاں',
   'A Super Admin can assign office work. Open Dashboard → Office Assignments to view your work, update progress or submit the result. The Super Admin can review and close submitted work.',
   'Super Admin دفتری کام تفویض کر سکتا ہے۔ اپنا کام دیکھنے، پیش رفت درج کرنے یا نتیجہ جمع کرانے کے لیے Dashboard → Office Assignments کھولیں۔ جمع شدہ کام کا جائزہ لے کر Super Admin اسے بند کر سکتا ہے۔'],
  ['Account roles','اکاؤنٹ کے اختیارات',
   'Super Admin approves accounts and manages access. Admin manages records and uses Admin Tools in their workspace. Staff works on records in their workspace. Viewer has read-only access. Office Assistant and Office Representative are office positions. Workspace data is separate by account.',
   'Super Admin اکاؤنٹس کی منظوری اور رسائی کا انتظام کرتا ہے۔ Admin اپنے ورک اسپیس میں ریکارڈز اور Admin Tools استعمال کرتا ہے۔ Staff اپنے ورک اسپیس کے ریکارڈز پر کام کرتا ہے۔ Viewer صرف ریکارڈ دیکھ سکتا ہے۔ Office Assistant اور Office Representative دفتری عہدے ہیں۔ ہر اکاؤنٹ کا ورک اسپیس الگ ہے۔'],
  ['Sync, reports and backup','سنک، رپورٹس اور بیک اپ',
   'Use Sync Now when online and review any sync warnings. Use Advanced Actions for reports where available. If your role permits it, open Admin Tools → Workspace Backup to export a backup.',
   'انٹرنیٹ دستیاب ہو تو Sync Now دبائیں اور سنک کی اطلاع دیکھیں۔ جہاں دستیاب ہو، رپورٹس کے لیے Advanced Actions استعمال کریں۔ اجازت ہو تو Admin Tools → Workspace Backup سے بیک اپ ایکسپورٹ کریں۔']
 ];
 const key='nexura-user-manual:'+encodeURIComponent(nxAccount.userId)+':v1';
 let dismissed=false;
 let checked=false;

 function render(){
  const host=document.getElementById('nx-manual-entry');
  if(!host)return;
  host.innerHTML='<h3>User Manual <span lang="ur" dir="rtl">· رہنمائے صارف</span></h3><button type="button" class="secondary" id="nx-open-manual">Open User Manual · رہنما کھولیں</button>';
  host.querySelector('button').onclick=()=>open(false);
 }
 function open(first){
  if(document.body.classList.contains('nx-session-locked'))return;
  const dialog=document.getElementById('nx-manual-dialog');
  if(dialog.open)return;
  dialog.innerHTML='<button type="button" class="secondary nx-modal-close" data-manual-close="skipped" aria-label="Close manual">×</button><header><h2 id="nx-manual-title">User Manual · رہنمائے صارف</h2>'+
   (first?'<p>Welcome to Work N Adapt. Use this guide to get started.</p><p lang="ur" dir="rtl">ورک این اڈاپٹ میں خوش آمدید۔ آغاز کے لیے یہ رہنما پڑھیں۔</p>':'')+
   '</header><nav aria-label="Manual language"><button type="button" data-manual-language="en" aria-pressed="true">English</button> <button type="button" data-manual-language="ur" aria-pressed="false" lang="ur">اردو</button></nav>'+
   '<div id="nx-manual-content"></div><footer>'+
   (first?'<button type="button" class="secondary" data-manual-close="skipped">Skip · چھوڑ دیں</button><button type="button" class="primary" data-manual-close="seen">Seen · پڑھ لیا</button>':'')+
   '</footer>';
  const content=dialog.querySelector('#nx-manual-content');
  const buttons=[...dialog.querySelectorAll('[data-manual-language]')];
  function show(lang){
   const ur=lang==='ur';
   content.lang=lang;
   content.dir=ur?'rtl':'ltr';
   content.innerHTML=sections.map(section=>'<section><h3>'+section[ur?1:0]+'</h3><p>'+section[ur?3:2]+'</p></section>').join('');
   for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.manualLanguage===lang));
  }
  for(const button of buttons)button.onclick=()=>show(button.dataset.manualLanguage);
  function close(value){
   if(first){
    dismissed=true;
    try{localStorage.setItem(key,value);}catch{}
   }
   dialog.close();
  }
  for(const button of dialog.querySelectorAll('[data-manual-close]'))button.onclick=()=>close(button.dataset.manualClose);
  dialog.oncancel=event=>{event.preventDefault();close('skipped');};
  show('en');
  dialog.showModal();
 }
 function signedIn(){
  if(checked||document.body.classList.contains('nx-session-locked'))return;
  checked=true;
  try{dismissed=Boolean(localStorage.getItem(key));}catch{}
  if(!dismissed)open(true);
 }
 function lock(){
  const dialog=document.getElementById('nx-manual-dialog');
  if(dialog.open)dialog.close();
 }
 window.NexuraManual=Object.freeze({render,signedIn,lock});
 render();
})();
