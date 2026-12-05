(()=>{'use strict';
const paths={
dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
task:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-12 5 2 2 5-5"/>',
users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
customer:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m4-13v6m-3-3h6"/>',
wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8V5l14-3v3m4 6h-5a3 3 0 0 0 0 6h5m-5-3h.01"/>',
folder:'<path d="M3 7V5a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18"/>',
settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.5 3-2 1-3-1-2 3 2.5 2v2L2.5 15l2 3 3-1 2 1 .5 3h4l.5-3 2-1 3 1 2-3-2.5-2v-2l2.5-2-2-3-3 1-2-1-.5-3z"/>',
chat:'<path d="M3 4h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-5 4V6a2 2 0 0 1 2-2m13 5h3v10l-4-3"/>',
shield:'<path d="M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7zM8 12l3 3 5-6"/>',
chart:'<path d="M3 3v18h18M7 17v-5m5 5V8m5 9V4"/>',
target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
hierarchy:'<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5H5v5m7-5h7v5"/>',
bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8"/>',
list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
transfer:'<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4"/>',
backup:'<path d="M4 4h16v16H4zM8 4v6h8V4M8 20v-6h8v6"/>',
history:'<path d="M3 12a9 9 0 1 1 3 7M3 4v8h8m1-6v6l4 3"/>',
search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
link:'<path d="m10 13 4-4m-6 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 2 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0" transform="translate(1 0)"/>'
};
Object.assign(paths,{next:'<path d="M4 12h16m-6-6 6 6-6 6"/>',add:'<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',submit:'<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',share:'<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="m7 11 10-5M7 13l10 5"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',edit:'<path d="m4 16 12-12 4 4L8 20H4z"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'});
function action(t){if(/^(?:\+\s*)?(add|new|create)\b/i.test(t))return'add';if(/^(proceed|next|continue)\b/i.test(t))return'next';if(/^(submit|save|confirm)\b/i.test(t))return'submit';if(/share|whatsapp/i.test(t))return'share';if(/^download/i.test(t))return'download';if(/^upload/i.test(t))return'upload';if(/^edit/i.test(t))return'edit';if(/^close$/i.test(t))return'close';return null;}
function kind(t){t=t.toLowerCase();if(/dashboard/.test(t))return'dashboard';if(/discussion|proposal|dispatch/.test(t))return'chat';if(/policy|verification|qualification/.test(t))return'shield';if(/backup/.test(t))return'backup';if(/hierarchy|manager|reporting team/.test(t))return'hierarchy';if(/transfer/.test(t))return'transfer';if(/reminder/.test(t))return'bell';if(/performance|promotion review/.test(t))return'chart';if(/criteria|target/.test(t))return'target';if(/finance|cashbook|payment|submission|transaction|credit|debit/.test(t))return'wallet';if(/customer|client|representative/.test(t))return'customer';if(/staff|team|user management/.test(t))return'users';if(/diary|task|to-do|attendance|leave/.test(t))return'task';if(/custom list/.test(t))return'list';if(/file management|file records/.test(t))return'folder';if(/attachment|file|document/.test(t))return'file';if(/previous code|history/.test(t))return'history';if(/admin|settings/.test(t))return'settings';if(/search/.test(t))return'search';return'list';}
function decorate(){for(const e of document.querySelectorAll('#nav [data-tile],#app [data-tab],#app [data-subtab],#modalBody .nx-staff-section > summary,#modalBody .nx-staff-section > h3,button')){if(e.querySelector(':scope > .nx-nav-icon'))continue;const t=e.textContent.trim();if(!t)continue;const nav=e.matches('[data-tile],[data-tab],[data-subtab],.nx-staff-section > summary,.nx-staff-section > h3');const k=nav?kind(t):action(t);if(!k)continue;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','nx-nav-icon');svg.innerHTML=paths[k];e.prepend(svg);}}
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;decorate();});}).observe(document.body,{childList:true,subtree:true});decorate();
})();