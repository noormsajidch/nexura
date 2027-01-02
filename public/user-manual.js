(() => {
 'use strict';

 const sections = [
  ['Getting started','آغاز کیسے کریں',
   'Use Menu to open a module. Select a function tile to show its content; select it again to collapse. Dashboard → To-Do’s shows current work. Search before adding a record.',
   'ماڈیول کھولنے کے لیے Menu استعمال کریں۔ ٹائل منتخب کریں؛ دوبارہ منتخب کرنے سے بند ہو جائے گی۔ Dashboard → To-Do’s میں موجودہ کام دیکھیں۔ نیا ریکارڈ شامل کرنے سے پہلے تلاش کریں۔'],
  ['Tasks and linked records','کام اور منسلک ریکارڈز',
   'Use Add Diary / Task to enter work, a due date, a reminder and subtasks. Use Dashboard Live Search to find and open records across modules. Related data remains in its profile; Create Linked File carries task details into File Management.',
   'کام، آخری تاریخ، یاد دہانی اور ذیلی کام درج کرنے کے لیے Add Diary / Task استعمال کریں۔ تمام ماڈیولز کے ریکارڈز Dashboard Live Search سے تلاش کریں۔ متعلقہ ریکارڈز پروفائل میں دیکھیں۔ کام کی تفصیل فائل میں منتقل کرنے کے لیے Create Linked File دبائیں۔'],
  ['Files, dispatch and policies','فائلیں، ڈسپیچ اور پالیسیاں',
   'File Management issues a numeric file number after cloud sync. Open the file to view its source or print a report. Use Head Office Dispatch to record dispatches and Policy Records to review issued policies.',
   'کلاؤڈ سنک کے بعد File Management فائل کو عددی نمبر دیتا ہے۔ اصل ریکارڈ دیکھنے یا رپورٹ پرنٹ کرنے کے لیے فائل کھولیں۔ ڈسپیچ کے لیے Head Office Dispatch اور جاری شدہ پالیسیوں کے لیے Policy Records کھولیں۔'],
  ['Office assignments','دفتری ذمہ داریاں',
   'A Super Admin can assign office work. Open Dashboard → Office Assignments to view your work, update progress or submit the result. The Super Admin can review and close submitted work.',
   'Super Admin دفتری کام تفویض کر سکتا ہے۔ اپنا کام دیکھنے، پیش رفت درج کرنے یا نتیجہ جمع کرانے کے لیے Dashboard → Office Assignments کھولیں۔ جمع شدہ کام کا جائزہ لے کر Super Admin اسے بند کر سکتا ہے۔'],
  ['Account roles','اکاؤنٹ کے اختیارات',
   'Super Admin approves accounts and manages access. Admin manages records and uses Admin Tools in their workspace. Staff works on records in their workspace. Viewer has read-only access. Office Assistant and Office Representative are office positions. Workspace data is separate by account.',
   'Super Admin اکاؤنٹس کی منظوری اور رسائی کا انتظام کرتا ہے۔ Admin اپنے ورک اسپیس میں ریکارڈز اور Admin Tools استعمال کرتا ہے۔ Staff اپنے ورک اسپیس کے ریکارڈز پر کام کرتا ہے۔ Viewer صرف ریکارڈ دیکھ سکتا ہے۔ Office Assistant اور Office Representative دفتری عہدے ہیں۔ ہر اکاؤنٹ کا ورک اسپیس الگ ہے۔'],
  ['Shortcuts and navigation','شارٹ کٹس اور واپسی',
   'Press F2 to open the Add form for the current screen. Press F8 to save the open form after its usual validation. Press Esc to close the form without saving. On some laptop keyboards, use Fn with the function key. Browser Back returns to the selected list after an entry form.',
   'موجودہ اسکرین پر نیا اندراج کھولنے کے لیے F2 دبائیں۔ کھلے فارم کو معمول کی جانچ کے ساتھ محفوظ کرنے کے لیے F8 دبائیں۔ فارم کو محفوظ کیے بغیر بند کرنے کے لیے Esc دبائیں۔ بعض لیپ ٹاپس پر فنکشن کی کے ساتھ Fn دبائیں۔ براؤزر کا Back بٹن آپ کو منتخب فہرست پر واپس لاتا ہے۔'],
  ['Rescheduling and pending reports','تاریخ کی تبدیلی اور زیر التوا رپورٹس',
   'Edit a task due date to update its due status. If you leave its saved reminder untouched, it moves with the due date. Open Pending Office To-Do’s to set a date range, filter or hide report columns, and print your selection.',
   'کام کی آخری تاریخ تبدیل کرنے سے اس کی حالت نئی تاریخ کے مطابق ہو جاتی ہے۔ اگر یاد دہانی کو الگ سے تبدیل نہ کریں تو وہ بھی اسی وقفے سے آگے یا پیچھے ہو جاتی ہے۔ زیر التوا دفتری کام کھول کر تاریخیں منتخب کریں، رپورٹ کو فلٹر کریں، کالم چھپائیں اور منتخب رپورٹ پرنٹ کریں۔'],
  ['Custom lists and finance','حسب ضرورت فہرستیں اور مالیات',
   'Add a currency column in Edit Fields. Print Blank Register makes a paper entry sheet without creating database entries. Finance Overview shows income and expenses by date and current balances. Cashbook transactions show running balances and can store a category, reference and reconciliation status.',
   'فہرست کے فیلڈز میں کرنسی کا کالم شامل کریں۔ خالی رجسٹر پرنٹ کرنے سے ڈیٹابیس میں کوئی اندراج نہیں بنتا۔ مالیاتی جائزے میں منتخب مدت کی آمدن اور اخراجات اور موجودہ بیلنس دیکھیں۔ کیش بک میں ہر لین دین کے بعد بیلنس، زمرہ، حوالہ اور مطابقت درج کی جا سکتی ہے۔'],
  ['Workspace language','ورک اسپیس کی زبان',
   'Admin Tools → Language Settings switches the main navigation and supported controls between English and Urdu. The original text of records stays as entered.',
   'انتظامی امور میں زبان کی ترتیبات سے مرکزی مینو اور دستیاب کنٹرولز کی زبان انگریزی یا اردو منتخب کریں۔ ریکارڈ میں درج اصل متن محفوظ رہتا ہے۔'],
  ['Report inbox and Flashback','رپورٹ ان باکس اور سابقہ نقول',
   'In Actions, choose Flashback & Subscriptions to save the filtered table. Open Dashboard → Dashboard → Reports to view saved copies or schedule a daily, weekly or monthly report. Scheduled reports use cloud-synced records and arrive in your private inbox.',
   'اضافی اختیارات میں سابقہ نقول اور رکنیت سے فلٹر شدہ جدول کی نقل محفوظ کریں۔ مرکزی صفحے میں رپورٹس کھول کر نقول دیکھیں یا روزانہ، ہفتہ وار یا ماہانہ رپورٹ طے کریں۔ طے شدہ رپورٹس کلاؤڈ کے سنک شدہ ریکارڈز سے بن کر نجی ان باکس میں آتی ہیں۔'],
  ['Receivables, payables and budgets','قابل وصول و ادا رقوم اور بجٹ',
   'A manager creates a finance item, reviews it, and records an approved settlement against a synced cashbook. Recurring schedules create pending items for review. Budgets compare the selected category and date range. Finance Audit shows changes captured by the server.',
   'منیجر مالیاتی اندراج بناتا اور جائزہ لیتا ہے، پھر منظور شدہ تصفیہ سنک شدہ کیش بک میں درج کرتا ہے۔ بار بار ہونے والے اندراجات جائزے کے لیے بنتے ہیں۔ بجٹ میں منتخب زمرہ اور مدت کے اخراجات دکھتے ہیں۔ مالیاتی آڈٹ سرور پر درج تبدیلیاں دکھاتا ہے۔'],
  ['Sync, reports and backup','سنک، رپورٹس اور بیک اپ',
   'Changes synchronize automatically while online. Attachments upload directly to D1; wait for the Saved message before closing the form. Check the D1 status; use Sync Now to retry and review any sync warnings. Use Actions for reports where available. If your role permits it, open Admin Tools → Workspace Backup to export a backup.',
   'انٹرنیٹ دستیاب ہو تو ریکارڈ خودکار سنک ہوتے ہیں۔ فائلیں D1 میں اپ لوڈ ہوتی ہیں؛ محفوظ ہونے کی اطلاع کا انتظار کریں۔ جہاں دستیاب ہو، رپورٹس کے لیے Actions استعمال کریں۔ اجازت ہو تو Admin Tools → Workspace Backup سے بیک اپ ایکسپورٹ کریں۔']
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
   (first?'<p>Welcome to NEXURA+. Use this guide to get started.</p><p lang="ur" dir="rtl">نیکسورا پلس میں خوش آمدید۔ آغاز کے لیے یہ رہنما پڑھیں۔</p>':'')+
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
