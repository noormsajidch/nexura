/* Render the same report table rows as cards on phones; never clone data,
 * rebuild controls, reorder columns or alter reporting/export visibility. */
(function(root){'use strict';
function summaryRow(row,count){
 return row.cells.length===1&&(row.dataset.nxReportGenerated==='1'||(count>1&&row.cells[0].colSpan===count)||row.cells[0].classList.contains('empty'));
}
function label(table){
 if(!table.isConnected||!table.tHead||!table.tBodies.length)return false;
 const headers=Array.from(table.tHead.rows).at(-1);
 const cells=Array.from(headers?.cells||[]);
 const rows=Array.from(table.tBodies).flatMap(b=>Array.from(b.rows));
 // Genuine multi-row/merged grids cannot safely be converted to field cards.
 // Report-generated subtotal rows and paginated (hidden) rows are exceptions.
 const valid=cells.length>0&&table.tHead.rows.length===1&&cells.every(c=>c.colSpan===1&&c.rowSpan===1)&&
  rows.every(row=>row.hidden||summaryRow(row,cells.length)||(row.cells.length===cells.length&&Array.from(row.cells).every(c=>c.colSpan===1&&c.rowSpan===1)));
 table.classList.toggle('nx-mobile-cards',valid);
 if(!valid)return false;
 const names=cells.map(c=>c.textContent.trim());
 const keys=cells.map(c=>c.dataset.nxColumn||c.textContent.trim());
 for(const row of rows){
  if(row.hidden)continue;
  const summary=summaryRow(row,cells.length);
  row.classList.toggle('nx-mobile-summary',summary);
  Array.from(row.cells).forEach((cell,i)=>{
   const value=summary?'':names[i]||'';
   if(cell.dataset.nxLabel!==value)cell.dataset.nxLabel=value;
   // Display row actions together at the end of the card while leaving DOM
   // order (and the column indexes consumed by reports) untouched.
   const action=!summary&&/^(?:actions?|profile|details|view\s*\/\s*edit)$/i.test(keys[i]||'')&&!!cell.querySelector('button,a,[role=button]');
   cell.classList.toggle('nx-mobile-actions',action);
   cell.classList.toggle('nx-mobile-wide',!summary&&!action&&(/note|address|description|details|requirements|subtasks|discussion|history/i.test(keys[i]||'')||!!cell.querySelector('textarea,.task-check-row')));
  });
 }
 return true;
}
if(typeof module!=='undefined'&&module.exports){module.exports={label};return;}
const doc=root.document;
const roots=[doc.querySelector('.layout'),doc.getElementById('modal')].filter(Boolean),mobile=root.matchMedia('(max-width:767px)');
const pending=new Set();let frame=0;
function queue(table){
 if(!mobile.matches||!table)return;
 pending.add(table);
 if(!frame)frame=root.requestAnimationFrame(()=>{frame=0;for(const t of pending)label(t);pending.clear();});
}
for(const container of roots)new MutationObserver(changes=>{
 if(!mobile.matches)return;
 for(const change of changes){
  const parent=change.target.nodeType===1?change.target:change.target.parentElement;
  // Header text, row insertion, report totals and table replacement can alter
  // labels; attributes set by this adapter do not trigger the observer.
  if(parent?.closest('thead')||change.type==='childList'&&parent?.matches('table,thead,tbody,tr'))queue(parent.closest('table'));
  if(change.type==='attributes'&&parent?.matches('tr'))queue(parent.closest('table'));
  for(const node of change.addedNodes||[])if(node.nodeType===1)root.NexuraWorkPerf.matchesWithin(node,'table',queue);
 }
}).observe(container,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
function all(){if(mobile.matches)for(const container of roots)container.querySelectorAll('table').forEach(queue);}
mobile.addEventListener('change',all);all();
})(typeof window!=='undefined'?window:globalThis);
