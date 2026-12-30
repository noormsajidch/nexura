'use strict';
const nxUrdu={
 'Dashboard':'مرکزی صفحہ','Diary / Tasks':'ڈائری / کام','Staff / Team':'عملہ / ٹیم',
 'Staff Listing':'عملے کی فہرست','Module functions':'ماڈیول کے امور','Sub-functions':'ذیلی امور',
 'Customers / Clients':'صارفین / گاہک','Finance':'مالیات','File Management':'فائلوں کا انتظام',
 'Admin Tools':'انتظامی امور',"To-Do's":'کاموں کی فہرست',"Today's To-Do's":'آج کے کام',
 "Pending Office To-Do's":'زیر التوا دفتری کام','Office Assignments':'دفتری ذمہ داریاں',
 'Guest Visitors':'مہمان','Archived Tasks':'محفوظ شدہ کام','Premium Reminders':'پریمیم کی یاد دہانیاں',
 'Workspace Backup':'ورک اسپیس بیک اپ','Promotion Review':'ترقی کا جائزہ',
 'Criteria Verification + Diary':'معیار کی تصدیق اور ڈائری','User Management':'صارفین کا انتظام',
 'Custom Fields & Form Designer':'حسب ضرورت فیلڈز اور فارم ڈیزائن','Language Settings':'زبان کی ترتیبات','Cashbooks':'کیش بکس','Payment Reminder':'ادائیگی کی یاد دہانی',
 'Overview':'جائزہ','Transfers':'رقم کی منتقلی','File Records':'فائل ریکارڈز','Archived Files':'محفوظ شدہ فائلیں',
 'Head Office Dispatch':'مرکزی دفتر کو روانگی','Custom Lists':'حسب ضرورت فہرستیں','Reference Library':'حوالہ جاتی لائبریری',
 'Policy Records':'پالیسی ریکارڈز','Proposal Dashboard':'تجاویز کا خلاصہ','Case Tracking':'کیس کی پیش رفت',
 'Title':'عنوان','Description':'تفصیل','Subtasks':'ذیلی کام','Due Date':'آخری تاریخ',
 'Due Time (optional)':'آخری وقت (اختیاری)','Reminder Date & Time':'یاد دہانی کی تاریخ اور وقت',
 'Date':'تاریخ','From date':'ابتدائی تاریخ','Through date':'اختتامی تاریخ','Amount':'رقم',
 'Amount due':'واجب الادا رقم','Reconciled Balance':'مطابقت شدہ بیلنس','Statement balance (Rs.)':'اسٹیٹمنٹ بیلنس (روپے)','Print Voucher':'واؤچر پرنٹ کریں','Receipt Voucher':'وصولی واؤچر','Payment Voucher':'ادائیگی واؤچر','Income':'آمدن','Expenses':'اخراجات','Current Balance':'موجودہ بیلنس',
 'Pending Debit Balances':'واجب الادا بقایا','Running Balance':'ہر اندراج کے بعد بیلنس',
 'Account':'کھاتہ','Account Type':'کھاتے کی قسم','Cashbook':'کیش بک','Cashbook Name':'کیش بک کا نام',
 'Pending date':'زیر التوا تاریخ','Record':'ریکارڈ','Reminder':'یاد دہانی','Module':'ماڈیول',
 'Person':'فرد','Category':'زمرہ','Reference':'حوالہ','Reconciliation':'مطابقت',
 'Voucher / Reference No.':'واؤچر / حوالہ نمبر','Notes':'نوٹس','NOTE':'نوٹ','Details / Notes':'تفصیل / نوٹس',
 'Status':'حالت','Type':'قسم','Role':'اختیار','Name':'نام','Code Number':'کوڈ نمبر',
 'File number':'فائل نمبر','Phone':'فون','Address':'پتہ','Staff':'عملہ','Customer':'صارف',
 'Linked staff':'منسلک اہلکار','Linked client':'منسلک صارف','List name':'فہرست کا نام',
 'Blank rows':'خالی قطاریں','Complete':'مکمل','Payment Due Date':'ادائیگی کی آخری تاریخ',
 'Assigned Staff':'تفویض شدہ اہلکار','Planned':'منصوبہ شدہ','In process':'زیر عمل',
 'Overdue':'تاخیر شدہ','Due Today':'آج واجب','Completed':'مکمل شدہ','Open':'کھولیں',
 'Save':'محفوظ کریں','Edit':'ترمیم کریں','Cancel':'منسوخ کریں','Reset':'دوبارہ ترتیب دیں','Close':'بند کریں',
 'Search records':'ریکارڈ تلاش کریں','Live Search':'براہ راست تلاش','Live Search — All Records':'تمام ریکارڈز میں تلاش',
 'Go To Record':'ریکارڈ کھولیں','Advanced Actions':'اضافی اختیارات','Columns':'کالم',
 'Search & Filters':'تلاش اور فلٹر','Data — Sort':'ترتیب','Data — Group & Aggregate':'گروپ اور مجموعہ',
 'Format — Highlight':'نمایاں کریں','Download / Print':'ڈاؤن لوڈ / پرنٹ','Print':'پرنٹ',
 'Print / Export Column Order':'رپورٹ کے کالموں کی ترتیب','Download CSV':'CSV ڈاؤن لوڈ کریں',
 'PDF / Print':'PDF / پرنٹ','Print / Save PDF':'پرنٹ / PDF محفوظ کریں',
 'Print Pending Office Reminders':'زیر التوا دفتری یاد دہانیاں پرنٹ کریں',
 'Pending Office Reminders':'زیر التوا دفتری یاد دہانیاں','Office Reminders':'دفتری یاد دہانیاں',
 'Print Blank Register':'خالی رجسٹر پرنٹ کریں','Apply Dates':'تاریخیں لاگو کریں',
 'Enable device alerts':'ڈیوائس پر اطلاع فعال کریں','Dismiss for today':'آج کے لیے بند کریں',
 'Daily Office Reminders':'روزانہ دفتری یاد دہانیاں','Records Sync':'ریکارڈز سنک',
 'Sync Now':'ابھی سنک کریں','Sign Out':'سائن آؤٹ','Menu':'مینو','Linked Records':'منسلک ریکارڈز',
 '+ Add Diary / Task':'ڈائری / کام شامل کریں','Add Task':'کام شامل کریں','Edit Task':'کام میں ترمیم کریں',
 'Add Staff':'عملہ شامل کریں','Edit Staff':'عملے میں ترمیم کریں','Add File':'فائل شامل کریں',
 'Add Cashbook':'کیش بک شامل کریں','Create Custom List':'حسب ضرورت فہرست بنائیں','Add List Record':'فہرست میں اندراج کریں',
 'Edit List Record':'اندراج میں ترمیم کریں','Print All / Save PDF':'پرنٹ / PDF محفوظ کریں',
 'Reports':'رپورٹس','Report Inbox & Flashback':'رپورٹ ان باکس اور سابقہ نقول',
 'Report':'رپورٹ','Scheduled Reports':'طے شدہ رپورٹس','Delivered Reports':'موصول شدہ رپورٹس',
 'Saved Flashback Snapshots':'محفوظ رپورٹ نقول','Flashback & Subscriptions':'سابقہ نقول اور رکنیت',
 'Schedule Report':'رپورٹ کا شیڈول بنائیں','Open Report Inbox':'رپورٹ ان باکس کھولیں',
 'Save Current Snapshot':'موجودہ رپورٹ کی نقل محفوظ کریں','Snapshot saved to your report inbox.':'رپورٹ کی نقل آپ کے ان باکس میں محفوظ ہے۔',
 'Next Delivery':'اگلی رپورٹ کی تاریخ','First Delivery Date':'پہلی رپورٹ کی تاریخ',
 'Pending Office Report':'زیر التوا دفتری رپورٹ','Finance Activity Report':'مالیاتی سرگرمی رپورٹ',
 'Frequency':'وقفہ','Daily':'روزانہ','Weekly':'ہفتہ وار','Monthly':'ماہانہ','daily':'روزانہ','weekly':'ہفتہ وار','monthly':'ماہانہ',
 'Receivables':'قابل وصول رقوم','Payables':'قابل ادا رقوم','Budgets':'بجٹ',
 'Receivable':'قابل وصول رقم','Payable':'قابل ادا رقم','Budget':'بجٹ',
 'Add Receivable':'قابل وصول رقم شامل کریں','Add Payable':'قابل ادا رقم شامل کریں','Add Budget':'بجٹ شامل کریں',
 'Recurring Transactions':'بار بار ہونے والے لین دین','Recurring Transaction':'بار بار ہونے والا لین دین',
 'Add Recurring Transaction':'بار بار ہونے والا لین دین شامل کریں',
 'Finance Audit':'مالیاتی آڈٹ','Budget Limit (PKR)':'بجٹ کی حد (روپے)','Spent (PKR)':'خرچ (روپے)',
 'Remaining (PKR)':'باقی رقم (روپے)','Amount (PKR)':'رقم (روپے)','Settlement Date':'تصفیے کی تاریخ',
 'Approve':'منظور کریں','Reject':'مسترد کریں','Record Settlement':'تصفیہ درج کریں',
 'Post to Cashbook':'کیش بک میں درج کریں','Pending approval':'منظوری درکار','Approved':'منظور شدہ',
 'Rejected':'مسترد','Settled':'تصفیہ شدہ','Active':'فعال','Available':'دستیاب','Direction':'قسم',
 'Event':'واقعہ','Actions':'کارروائیاں','Profile':'پروفائل','View':'دیکھیں','Help':'مدد','Archive':'محفوظ کریں',
 'Refresh':'تازہ کریں','Loading…':'لوڈ ہو رہا ہے…','No records yet':'ابھی کوئی ریکارڈ نہیں ہے',
 'No records to save.':'محفوظ کرنے کے لیے کوئی ریکارڈ نہیں ہے۔','Save failed':'محفوظ نہیں ہو سکا',
 'Select cashbook':'کیش بک منتخب کریں','Choose an active, synced cashbook.':'ایک فعال اور سنک شدہ کیش بک منتخب کریں۔',
 'Name, amount and a valid date are required.':'نام، رقم اور درست تاریخ درکار ہیں۔',
 'Record changed; refresh':'ریکارڈ تبدیل ہو گیا ہے۔ صفحہ تازہ کریں۔',
 'Access denied':'رسائی کی اجازت نہیں','Sign in to continue.':'جاری رکھنے کے لیے سائن اِن کریں۔',
 'Record added successfully.':'ریکارڈ کامیابی سے شامل ہو گیا۔','Record saved successfully.':'ریکارڈ کامیابی سے محفوظ ہو گیا۔',
 'Budget limit':'بجٹ کی حد','Show All':'سب دکھائیں','No matching records':'کوئی مماثل ریکارڈ نہیں ملا',
 'Select a record to continue.':'جاری رکھنے کے لیے ریکارڈ منتخب کریں۔','Type to narrow the results.':'تلاش محدود کرنے کے لیے مزید لکھیں۔',
 'Reports arrive in this private inbox from 08:00 Pakistan time. Office reports use synced data.':'رپورٹس پاکستانی وقت کے مطابق صبح آٹھ بجے سے اس نجی ان باکس میں آتی ہیں۔ دفتری رپورٹس سنک شدہ ریکارڈز استعمال کرتی ہیں۔',
 'Choose columns and filters before printing. Flashback saves a read-only copy of the current report to your private inbox.':'پرنٹ سے پہلے کالم اور فلٹر منتخب کریں۔ سابقہ نقل موجودہ رپورٹ کو نجی ان باکس میں صرف پڑھنے کے لیے محفوظ کرتی ہے۔'
,
 'Add File to Existing Dispatch':'فائل موجودہ ڈسپیچ میں شامل کریں',
 'Add File to Dispatch':'فائل ڈسپیچ میں شامل کریں','Dispatch date':'ڈسپیچ کی تاریخ',
 'Existing dispatch':'موجودہ ڈسپیچ','Select a dispatch':'ڈسپیچ منتخب کریں','Open File':'فائل کھولیں',
 'File No.':'فائل نمبر','Select an active dispatch.':'فعال ڈسپیچ منتخب کریں۔',
 'This file is already in the selected dispatch.':'یہ فائل پہلے سے منتخب ڈسپیچ میں ہے۔',
 'No active dispatch on this date. Choose another date or clear the date to see all active dispatches.':'اس تاریخ پر کوئی فعال ڈسپیچ نہیں ہے۔ دوسری تاریخ منتخب کریں یا تمام فعال ڈسپیچ دیکھنے کے لیے تاریخ خالی کریں۔'
,
 'Delete Dispatch':'ڈسپیچ حذف کریں','Delete this archived dispatch?':'یہ محفوظ شدہ ڈسپیچ حذف کریں؟'

};
function nxUiLanguage(){
 try{return localStorage.getItem('nexura-language:'+encodeURIComponent(nxAccount.userId))==='ur'?'ur':'en';}
 catch{return 'en';}
}
function nxUi(value){return nxUiLanguage()==='ur'&&Object.hasOwn(nxUrdu,value)?nxUrdu[value]:value;}
(() => {
 const translations=new WeakMap();
 const selector='#app button,#app summary,#modalBody button,#modalBody summary,#nx-today-reminder button,#nx-auth-signout,#nx-save-status';
 let language='';
 const placeholders='#app [placeholder],#modalBody [placeholder]';
 function controlText(control){
  if(control.matches('[role=option]')||control.closest('.nx-record-picker'))return;
  for(const node of control.childNodes){
   if(node.nodeType!==3)continue;
   const original=translations.get(node)||node.data.trim();
   if(!Object.hasOwn(nxUrdu,original))continue;
   translations.set(node,original);
   const translated=language==='ur'?nxUrdu[original]:original;
   if(node.data.trim()!==translated)node.data=node.data.replace(node.data.trim(),translated);
  }
 }
 function placeholder(field){
  const original=field.dataset.nxPlaceholder||field.getAttribute('placeholder');
  if(!Object.hasOwn(nxUrdu,original))return;
  field.dataset.nxPlaceholder=original;
  const translated=language==='ur'?nxUrdu[original]:original;
  if(field.getAttribute('placeholder')!==translated)field.setAttribute('placeholder',translated);
 }
 function bind(){
  const form=document.getElementById('nx-language-form');
  if(form&&!form.onchange){
   form.elements.language.value=language;
   form.onchange=()=>{try{
    localStorage.setItem('nexura-language:'+encodeURIComponent(nxAccount.userId),form.elements.language.value);
    refresh();render();
   }catch{alert('Could not save the language preference.');}};
  }
 }
 function refresh(){
  language=nxUiLanguage();
  document.documentElement.lang=language;
  document.documentElement.dir=language==='ur'?'rtl':'ltr';
  document.querySelectorAll(selector).forEach(controlText);
  document.querySelectorAll(placeholders).forEach(placeholder);
  bind();
 }
 function start(){
  refresh();
  new MutationObserver(changes=>{
   // Read the preference once per batch, not once per button.
   if(nxUiLanguage()!==language){refresh();return;}
   const perf=window.NexuraWorkPerf;
   for(const node of perf.minimalRoots(changes.flatMap(change=>[...change.addedNodes]))){
    perf.matchesWithin(node,selector,controlText);
    perf.matchesWithin(node,placeholders,placeholder);
   }
   for(const change of changes)if(change.target.matches?.(selector))controlText(change.target);
   bind();
  }).observe(document.body,{childList:true,subtree:true});
 }
 document.addEventListener('DOMContentLoaded',start,{once:true});
})();
