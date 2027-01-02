// Run with Playwright Chromium in CI. Synthetic, isolated fixtures only:
// every request is fulfilled locally, including authentication and API errors.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const base='http://localhost:4173';
const assets=new URL('../public/',import.meta.url);
const index=(await readFile(new URL('index.html',assets),'utf8')).replace('<!-- NEXURA_ACCOUNT_CONTEXT -->','<meta name="nx-account-id" content="ui-fixture"><meta name="nx-generation" content="0">');
const staff=Array.from({length:22},(_,i)=>({id:'s'+(i+1),name:'Sample Staff Member '+(i+1),code:'1685-'+(i+1),designation:i?'Sales Representative':'Area Manager',phone:'+923000000000',address:'Sample office address',nationalId:'00000-000000'+i+'-0',appointment:'2025-01-01',expiryDate:'2027-12-31',manager:i?'s1':''}));
const records={staff,customers:Array.from({length:9},(_,i)=>({id:'c'+i,name:'Sample Client '+i,staff:'s2',stage:'Expected Client/ Customer',phone:'+923000000000'})),tasks:Array.from({length:12},(_,i)=>({id:'t'+i,title:'Office follow-up '+i,due:'2027-01-04',status:'Planned',staff:'s2'})),cashbooks:[{id:'b1',name:'Office cashbook',balance:10000}],files:[{id:'f1',name:'Sample document',title:'Sample file',number:'0001',type:'File Record',status:'Available',date:'2027-01-01'}]};
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[1440,900],[390,844],[768,1024],[320,740]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,deviceScaleFactor:1});
  try{
   await ctx.addInitScript(data=>{
    localStorage.setItem('nexura_account_v1:ui-fixture:records',JSON.stringify(data));
    localStorage.setItem('nexura_account_v1:ui-fixture:report-identity',JSON.stringify({office:'State Life Area Office 1685'}));
    localStorage.setItem('nexura-user-manual:ui-fixture:v1','seen');
   },records);
   await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==base)return route.abort();
    if(u.pathname==='/api/auth/me')return route.fulfill({json:{authenticated:true,user:{id:'ui-fixture',name:'Sample Administrator',email:'sample@example.com',role:'super_admin'},generation:0,syncVersion:'fixture'}});
    if(u.pathname==='/api/profile')return route.fulfill({json:{profile:{office:'State Life Area Office 1685',phone:'',revision:1}}});
    if(u.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{error:'Test fixture: remote operations disabled'}});
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:index});
    if(!/^\/[a-zA-Z0-9_.-]+$/.test(u.pathname))return route.abort();
    try{const name=u.pathname.slice(1),data=await readFile(new URL(name,assets));return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'text/plain',body:data});}
    catch{return route.fulfill({status:404,body:'Not found'});}
   });
   const page=await ctx.newPage(),errors=[];
   page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
   await page.goto(base);await page.waitForFunction(()=>!document.body.classList.contains('nx-session-locked'));
   const pageRoute=async(t,b,s='')=>{await page.evaluate(([t,b,s])=>{tile=t;tab=b;subtab=s;render();},[t,b,s]);await page.waitForTimeout(150);};
   const fit=async(label)=>{
    const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(metrics.scroll<=metrics.width+2,width+' '+label+' overflow '+JSON.stringify(metrics));
   };
   await pageRoute(6,'Dashboard');await fit('dashboard');
   await page.waitForFunction(()=>document.body.classList.contains('nx-workspace-mode'));
   const navToggle=page.locator('#nx-menu-toggle');
   if(await navToggle.getAttribute('aria-expanded')!=='true')await navToggle.click();
   const navIcons=page.locator('#nav [data-tile]:visible > .nx-nav-icon');
   await navIcons.first().waitFor({state:'visible'});
   const iconPositions=await navIcons.evaluateAll(icons=>icons.map(icon=>({
    iconLeft:icon.getBoundingClientRect().left,
    buttonLeft:icon.parentElement.getBoundingClientRect().left,
    justification:getComputedStyle(icon.parentElement).justifyContent
   })));
   assert.ok(iconPositions.length>=6,'Expected sidebar module icons');
   for(const item of iconPositions){
    assert.equal(item.justification,'flex-start','Sidebar buttons must be start-aligned');
    assert.ok(Math.abs(item.iconLeft-iconPositions[0].iconLeft)<=1,'Sidebar icons must share the same left edge');
    assert.ok(Math.abs((item.iconLeft-item.buttonLeft)-(iconPositions[0].iconLeft-iconPositions[0].buttonLeft))<=1,'Sidebar padding must be consistent');
   }
   if(width<=800)await navToggle.click();

   for(const [t,b] of [[0,'Diary / Tasks'],[2,'Expected Client/ Customer'],[3,'Cashbooks'],[4,'File Records'],[5,null]]){
    await pageRoute(t,b);await fit('module '+t);
   }
   await pageRoute(1,'');await fit('staff listing');
   const table=page.locator('#staffListing table').first();
   await table.waitFor({state:'visible'});assert.ok(await table.locator('tbody tr').count()>0);
   if(width<768)assert.match(await table.getAttribute('class'),/nx-mobile-cards/);
   const menu=page.locator('#staffListing .nx-report-menu').first(),summary=menu.locator('summary').first();
   await summary.scrollIntoViewIfNeeded();
   const geometry=()=>table.evaluate(e=>({width:e.offsetWidth,top:e.parentElement.offsetTop}));
   const before=await geometry();
   await summary.click();
   const dialog=menu.locator('dialog');await dialog.waitFor({state:'visible'});
   assert.deepEqual(await geometry(),before,'Opening Actions must not reflow the table');
   await dialog.getByText('Columns',{exact:true}).first().click();
   assert.ok(await dialog.locator('details[open]').count()>0);
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await page.locator('[data-staff-profile="s2"]').click();
   const modal=page.locator('#modalBody');await modal.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>document.querySelector('.layout').inert),true);
   await modal.locator(':scope>.nx-dialog-heading').waitFor({state:'visible'});
   const trigger=modal.locator('.nx-profile-add-trigger');
   await trigger.scrollIntoViewIfNeeded();
   await trigger.click();
   const add=page.locator('dialog.nx-profile-add-dialog[open]');await add.waitFor({state:'visible'});
   const profileScroll=await modal.evaluate(e=>e.scrollTop),pageScroll=await page.evaluate(()=>window.scrollY);
   await add.locator('summary').first().click();
   await add.evaluate(e=>{e.scrollTop=e.scrollHeight;});
   const box=await add.boundingBox();
   await page.mouse.move(box.x+20,box.y+25);await page.mouse.wheel(0,1800);await page.waitForTimeout(150);
   assert.ok(Math.abs(await modal.evaluate(e=>e.scrollTop)-profileScroll)<=2,'Overlay scroll must not change the profile behind it');
   assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-pageScroll)<=2,'Overlay scroll must not change the page');
   await page.keyboard.press('Escape');await add.waitFor({state:'hidden'});
   assert.equal(await modal.isVisible(),true);
   await modal.evaluate(e=>{e.scrollTop=e.scrollHeight;});
   await page.mouse.move(width/2,height/2);await page.mouse.wheel(0,2000);await page.waitForTimeout(150);
   assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-pageScroll)<=2,'Record scrolling must stop before the page');
   await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});await page.waitForTimeout(200);
   assert.equal(await page.evaluate(()=>document.querySelector('.layout').inert),false);
   await pageRoute(1,'');await page.locator('[data-open-staff=""]').click();
   const form=modal.locator('#editForm');await form.waitFor({state:'visible'});
   await form.locator('[name=name]').fill('Unsaved sample');
   await page.keyboard.press('Escape');
   const unsaved=page.locator('.nx-unsaved-dialog[open]');await unsaved.waitFor({state:'visible'});
   await unsaved.locator('[data-unsaved=discard]').click();await modal.waitFor({state:'hidden'});await page.waitForTimeout(200);
   await pageRoute(6,null);
   await page.locator(`[data-tab="To-Do's"]`).click();
   await page.locator('#taskTable').waitFor({state:'visible'});
   assert.equal(await page.locator('[data-todo-view="today"]').getAttribute('aria-pressed'),'true');
   await pageRoute(6,'Dashboard');await page.locator('#nx-global-query').fill('Sample Client 1');
   await page.locator('#nx-global-results .nx-global-result').first().waitFor({state:'visible'});
   assert.match(await page.locator('#nx-global-results').innerText(),/Customers \/ Clients/);
   await page.locator('#nx-global-results .nx-global-result').first().getByRole('button',{name:'Go To Record'}).click();
   await modal.waitFor({state:'visible'});
   await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
   await pageRoute(6,null);
   await page.locator('[data-tab="Premium Calculator"]').click();
   await modal.locator('#editForm').waitFor({state:'visible'});
   await modal.locator('[name=ageInputMode]').selectOption('age');
   await modal.locator('[name=enteredAge]').fill('35');
   await modal.locator('[name=gender][value=male]').check();
   await modal.locator('[name=quoteDate]').fill('2027-01-02');
   await modal.locator('[name=plan]').selectOption('03');
   await modal.locator('[name=term]').fill('20');
   await modal.locator('[name=rate]').fill('50');
   await modal.locator('[name=confirmRate]').check();
   await modal.locator('[name=sumAssured]').fill('100000');
   await modal.locator('#nx-calc-premium').click();
   await modal.locator('[name=calculatorClientName]').fill('Quotation Test');
   await modal.locator('[type=submit]').click();
   const print=modal.getByRole('button',{name:'Print',exact:true}),download=modal.getByRole('button',{name:'Download PDF',exact:true});
   await print.waitFor({state:'visible'});await download.waitFor({state:'visible'});
   await modal.locator('[name=quotePaper]').selectOption('legal');
   await modal.locator('[name=quoteOrientation]').selectOption('landscape');
   const downloaded=page.waitForEvent('download');await download.click();
   const downloadedFile=await downloaded;assert.match(downloadedFile.suggestedFilename(),/\.pdf$/);
   const pdfBytes=await readFile(await downloadedFile.path());assert.equal(pdfBytes.subarray(0,8).toString(),'%PDF-1.4');
   assert.match(pdfBytes.toString('latin1'),/\/MediaBox \[0 0 1008 612\]/);
   await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
   assert.equal(await page.locator('.nx-module-actions').count(),0);
   assert.deepEqual(errors,[],'Unhandled frontend errors at '+width);
   console.log('UI smoke passed at '+width+' × '+height);
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
