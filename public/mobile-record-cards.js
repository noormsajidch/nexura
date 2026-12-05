(()=>{'use strict';
const root=document.querySelector('.layout');
function labelTables(){
 for(const table of document.querySelectorAll('.layout table,#modal table')){
  if(!table.tHead||!table.tBodies.length)continue;
  const headers=Array.from(table.tHead.rows).at(-1);
  if(!headers||Array.from(headers.cells).some(c=>c.colSpan!==1||c.rowSpan!==1))continue;
  const rows=Array.from(table.tBodies).flatMap(b=>Array.from(b.rows));
  if(rows.some(row=>row.cells.length!==headers.cells.length&&!(row.cells.length===1&&row.cells[0].colSpan===headers.cells.length))){table.classList.remove('nx-mobile-cards');continue;}
  table.classList.add('nx-mobile-cards');
  for(const row of rows)Array.from(row.cells).forEach((cell,i)=>{const label=cell.colSpan>1?'':headers.cells[i]?.textContent.trim()||'';if(cell.dataset.nxLabel!==label)cell.dataset.nxLabel=label;});
 }
}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;labelTables()});};
new MutationObserver(schedule).observe(root,{childList:true,subtree:true,characterData:true});
const modal=document.getElementById('modal');if(modal&&!root.contains(modal))new MutationObserver(schedule).observe(modal,{childList:true,subtree:true,characterData:true});
labelTables();
})();