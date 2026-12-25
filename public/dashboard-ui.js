"use strict";
(()=>{
 const panel=document.getElementById('nx-sync-panel'),header=document.querySelector('.nx-account'),admin=document.getElementById('nx-admin'),nav=document.getElementById('nav'),toggle=document.getElementById('nx-menu-toggle');
 function park(){if(panel.parentNode!==header)header.append(panel);panel.hidden=true;}
 function place(){
  const host=document.getElementById('nx-dashboard-sync');
  if(host){if(panel.parentNode!==host)host.append(panel);panel.hidden=false;}
  else{if(panel.parentNode!==header)header.append(panel);panel.hidden=true;}
  const a=document.getElementById('nx-dashboard-admin');if(a)a.hidden=admin.hidden;
 }
 let previousMetrics="";
 function metrics(){
  const a=document.getElementById('nx-sync-review').textContent.match(/(\d+) synced \| (\d+) device only \| (\d+) cloud only \| (\d+) conflicts \| (\d+) invalid/);
  const b=document.getElementById('nx-record-sync').textContent.match(/(\d+) synced \| (\d+) held \| (\d+) errors(?: \| (\d+) conflicts)?/);
  const root=document.getElementById('nx-combined-metrics');
  const pairs=[['Synced',a&&b?+a[1]+ +b[1]:null],['Device only',a?+a[2]:null],['Cloud only',a?+a[3]:null],['Conflicts',a||b?(a?+a[4]:0)+(b?+(b[4]||0):0):null],['Held',b?+b[2]:null],['Errors',b?+b[3]:null],['Invalid',a?+a[5]:null]];
  const signature=JSON.stringify(pairs);if(signature===previousMetrics)return;previousMetrics=signature;
  root.replaceChildren(...pairs.map(([label,n])=>{const d=document.createElement('div'),l=document.createElement('span'),v=document.createElement('strong');d.className='nx-metric';l.textContent=label;v.textContent=n===null?'—':n;if(n>0&&['Conflicts','Held','Errors','Invalid'].includes(label))d.classList.add('nx-metric-warning');d.append(l,v);if(n>0&&['Held','Errors','Conflicts'].includes(label)){d.tabIndex=0;d.setAttribute('role','button');const review=()=>{const detail=document.getElementById(label==='Errors'?'nx-error-details':label==='Conflicts'?'nx-record-conflicts':'nx-held-details');if(label==='Conflicts'){const p=document.getElementById('nx-profile-review');if(p&&!p.hidden)p.open=true;}if(detail&&!detail.hidden){detail.open=true;detail.scrollIntoView({block:'nearest'});}};d.onclick=review;d.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();review();}};}return d;}));
  root.setAttribute('aria-label',pairs.map(([k,v])=>k+': '+(v??'unavailable')).join(', '));
 }
 for(const id of ['nx-sync-review','nx-record-sync'])new MutationObserver(metrics).observe(document.getElementById(id),{childList:true,subtree:true,characterData:true});
 window.NexuraDashboard=Object.freeze({place,park});
 place();metrics();
 if(!document.body.classList.contains('nx-workspace-mode')){const btn=nav.querySelector('[data-tile="6"]');if(btn)btn.click();}
})();