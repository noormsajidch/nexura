(()=>{'use strict';
const day=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const key=nxAccount.key('records')+':daily-todo-reviewed';
function check(){
 if(document.hidden||document.body.classList.contains('nx-session-locked')||!window.NexuraScopedReady)return;
 const today=day(),d=new Date();if(d.getHours()<6)return;
 let seen;try{seen=localStorage.getItem(key);}catch{}if(seen===today)return;
 if(document.getElementById('nx-today-reminder'))return;
 const box=document.createElement('section');box.id='nx-today-reminder';box.className='panel';box.setAttribute('role','status');box.style.cssText='margin:12px auto;max-width:960px;padding:14px;border-left:4px solid #2563eb';
 const h=document.createElement('strong');h.textContent="Good morning — Print or see your today's To-Do's";box.append(h);
 const p=document.createElement('p');p.textContent='Review overdue and due tasks before starting your work.';box.append(p);
 const actions=document.createElement('div');actions.className='row start';box.append(actions);
 const mark=()=>{try{localStorage.setItem(key,today);}catch{}box.remove();};
 const open=()=>{tile=6;tab="To-Do's";subtab='';render();};
 function button(label,fn){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;actions.append(b);}
 button("See Today's To-Do's",()=>{open();mark();});
 button("Print Today's To-Do's",()=>{open();const b=document.getElementById('taskPdf');if(b){b.click();mark();}});
 button('Remind me next time',()=>box.remove());
 const layout=document.querySelector('.layout');if(layout)layout.before(box);
}
function hideLocked(){if(document.body.classList.contains('nx-session-locked'))document.getElementById('nx-today-reminder')?.remove();else check();}
 new MutationObserver(hideLocked).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);setInterval(check,60000);check();
})();