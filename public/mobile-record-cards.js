(()=>{'use strict';
const roots=[document.querySelector('.layout'),document.getElementById('modal')].filter(Boolean),mobile=matchMedia('(max-width:767px)');
const pending=new Set();let frame=0;
function label(table){
 if(!table.isConnected||!table.tHead||!table.tBodies.length)return;
 if(table.dataset.nxExpanded){table.classList.remove('nx-mobile-cards');return;}
 const headers=Array.from(table.tHead.rows).at(-1);
 if(!headers||Array.from(headers.cells).some(c=>c.colSpan!==1||c.rowSpan!==1))return;
 const rows=Array.from(table.tBodies).flatMap(b=>Array.from(b.rows));
 if(rows.some(row=>row.cells.length!==headers.cells.length&&!(row.cells.length===1&&row.cells[0].colSpan===headers.cells.length))){table.classList.remove('nx-mobile-cards');return;}
 table.classList.add('nx-mobile-cards');
 const names=Array.from(headers.cells,c=>c.textContent.trim());
 for(const row of rows)Array.from(row.cells).forEach((cell,i)=>{const value=cell.colSpan>1?'':names[i]||'';if(cell.dataset.nxLabel!==value)cell.dataset.nxLabel=value;});
}
function queue(table){if(!mobile.matches||!table)return;pending.add(table);if(!frame)frame=requestAnimationFrame(()=>{frame=0;for(const t of pending)label(t);pending.clear();});}
for(const root of roots)new MutationObserver(changes=>{
 if(!mobile.matches)return;
 for(const change of changes){
  const parent=change.target.nodeType===1?change.target:change.target.parentElement;
  // Header text, row insertion and table replacement can alter labels; ordinary cell edits cannot.
  if(parent?.closest('thead')||change.type==='childList'&&parent?.matches('table,thead,tbody,tr'))queue(parent.closest('table'));
  for(const node of change.addedNodes||[])if(node.nodeType===1)window.NexuraWorkPerf.matchesWithin(node,'table',queue);
 }
}).observe(root,{childList:true,subtree:true,characterData:true});
function all(){if(mobile.matches)for(const root of roots)root.querySelectorAll('table').forEach(queue);}
mobile.addEventListener('change',all);all();
})();
