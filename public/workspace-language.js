'use strict';
const nxUrdu={
 'Dashboard':'مرکزی صفحہ','Diary / Tasks':'ڈائری / کام','Staff / Team':'عملہ / ٹیم',
 'Customers / Clients':'صارفین / گاہک','Finance':'مالیات','File Management':'فائلوں کا انتظام',
 'Admin Tools':'انتظامی امور',"To-Do's":'کاموں کی فہرست',"Today's To-Do's":'آج کے کام',
 "Pending Office To-Do's":'زیر التوا دفتری کام','Office Assignments':'دفتری ذمہ داریاں',
 'Guest Visitors':'مہمان','Archived Tasks':'محفوظ شدہ کام','Premium Reminders':'پریمیم کی یاد دہانیاں',
 'Workspace Backup':'ورک اسپیس بیک اپ','Promotion Review':'ترقی کا جائزہ',
 'Criteria Verification + Diary':'معیار کی تصدیق اور ڈائری','User Management':'صارفین کا انتظام',
 'Language Settings':'زبان کی ترتیبات','Cashbooks':'کیش بکس','Payment Reminder':'ادائیگی کی یاد دہانی',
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
 'Edit List Record':'اندراج میں ترمیم کریں','Print All / Save PDF':'پرنٹ / PDF محفوظ کریں'
};
function nxUiLanguage(){
 try{return localStorage.getItem('nexura-language:'+encodeURIComponent(nxAccount.userId))==='ur'?'ur':'en';}
 catch{return 'en';}
}
function nxUi(value){return nxUiLanguage()==='ur'&&Object.hasOwn(nxUrdu,value)?nxUrdu[value]:value;}
(() => {
 const translations=new WeakMap();
 const selector='#app button,#app summary,#modalBody button,#modalBody summary,#nx-today-reminder button,#nx-auth-signout';
 function refresh(){
  const language=nxUiLanguage();
  document.documentElement.lang=language;
  document.documentElement.dir=language==='ur'?'rtl':'ltr';
  for(const control of document.querySelectorAll(selector)){
   if(control.matches('[role=option]')||control.closest('.nx-record-picker'))continue;
   for(const node of control.childNodes){
    if(node.nodeType!==3)continue;
    const original=translations.get(node)||node.data.trim();
    if(!Object.hasOwn(nxUrdu,original))continue;
    translations.set(node,original);
    const translated=nxUi(original);
    if(node.data.trim()!==translated)node.data=node.data.replace(node.data.trim(),translated);
   }
  }
  const form=document.getElementById('nx-language-form');
  if(form&&!form.onchange){
   form.elements.language.value=language;
   form.onchange=()=>{try{
    localStorage.setItem('nexura-language:'+encodeURIComponent(nxAccount.userId),form.elements.language.value);
    render();
   }catch{alert('Could not save the language preference.');}};
  }
 }
 function start(){
  let queued=false;
  new MutationObserver(()=>{
   if(queued)return;
   queued=true;
   queueMicrotask(()=>{queued=false;refresh();});
  }).observe(document.body,{childList:true,subtree:true});
  refresh();
 }
 document.addEventListener('DOMContentLoaded',start,{once:true});
})();
