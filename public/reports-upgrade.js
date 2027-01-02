/* NEXURA+ V2.0 — Unified Interactive Reporting
   Single Actions Menu / Search / Filters / Group / Pivot
   Charts / Saved Views / CSV / HTML / Excel / PDF Print
*/
(() => {
  "use strict";

  const app = document.getElementById("app");
  if (!app) return;

  const installed = new WeakSet();
  function collapseMenu(menu){menu.querySelectorAll("details[open]").forEach(d=>d.open=false);menu.open=false;}
  document.addEventListener("pointerdown",e=>{for(const menu of app.querySelectorAll(".nx-report-menu[open]"))if(!menu.dataset.nxOverlayMenu&&!menu.contains(e.target))collapseMenu(menu);},true);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!document.querySelector("dialog[open]"))for(const menu of app.querySelectorAll(".nx-report-menu[open]"))collapseMenu(menu);});
  document.addEventListener("toggle",e=>{if(e.target.matches?.(".nx-report-menu")&&!e.target.open)e.target.querySelectorAll("details[open]").forEach(d=>d.open=false);},true);
  const STORE = nxAccount.key('reportSettings');

  const style = document.createElement("style");
  style.textContent = `
    .nx-report {
      background:#fff;
      border:1px solid #dbe3ed;
      border-radius:10px;
      padding:12px;
      margin:12px 0;
      color:#18365d;
      font:inherit;
    }
    .nx-report * { box-sizing:border-box; }
    .nx-report-toolbar,
    .nx-report-row {
      display:flex;
      flex-wrap:wrap;
      align-items:center;
      gap:8px;
      margin:6px 0;
    }
    .nx-report input:not([type=checkbox]),
    .nx-report select,
    .nx-report button {
      border:1px solid #cbd5e1;
      border-radius:6px;
      padding:8px;
      background:#fff;
      color:#18365d;
      font:inherit;
      max-width:240px;
    }
    .nx-report button {
      cursor:pointer;
      background:#f1f5f9;
    }
    .nx-report button:disabled {
      opacity:.45;
      cursor:not-allowed;
    }
    .nx-report-search { flex:1; min-width:180px; }
    .nx-report-menu {
      position:relative;
      display:block;
    }
    .nx-report-menu[open] {flex:1 0 100%;max-width:100%;}
    .nx-report-menu[open] > summary {width:max-content;}
    .nx-report-search-field {display:flex;flex-direction:column;gap:5px;flex:1 1 180px;min-width:0!important;}
    .nx-report-search-field input {max-width:none!important;width:100%;min-width:0!important;}
    .nx-report-toolbar > .nx-report-search-field {flex:1 0 100%;width:100%;margin:0!important;}
    .nx-report-toolbar > .nx-report-menu {flex-shrink:0;}
    .nx-report-menu > summary {background:#2563EB!important;color:white!important;}
    .nx-report-menu > summary {
      list-style:none;
      cursor:pointer;
      background:#173b67;
      color:white;
      border-radius:6px;
      padding:9px 15px;
    }
    .nx-report-menu > summary::-webkit-details-marker {
      display:none;
    }
    .nx-report-actions {
      position:static;
      margin-top:8px;
      width:min(360px,85vw);
      max-height:70vh;
      overflow:auto;
      background:white;
      border:1px solid #cbd5e1;
      box-shadow:0 8px 24px #0002;
      border-radius:9px;
      padding:8px;
      z-index:100;
    }
    .nx-report-actions details {
      border-bottom:1px solid #e2e8f0;
      padding:7px 3px;
    }
    .nx-report-actions summary {
      cursor:pointer;
      font-weight:600;
      padding:5px;
    }
    .nx-report-actions label {
      display:flex;
      gap:6px;
      align-items:center;
      margin:5px 0;
    }
    .nx-report-filters > div {
      display:flex;
      flex-wrap:wrap;
      gap:5px;
      margin:6px 0;
    }
    .nx-report-output {
      margin:10px 0;
      overflow:auto;
      max-height:400px;
    }
    .nx-report-output table {
      border-collapse:collapse;
      width:100%;
    }
    .nx-report-output td,
    .nx-report-output th {
      border:1px solid #cbd5e1;
      padding:7px;
    }
    .nx-report-group {
      background:#eaf2fb;
      font-weight:bold;
    }
    .nx-report-highlight {
      background:#fff1bb !important;
    }
    .nx-report canvas {
      max-width:100%;
      height:auto;
    }
    .nx-report-count {
      font-size:12px;
      color:#64748b;
    }
    .nx-report-status {
      font-size:12px;
      color:#475569;
    }
  `;
  document.head.appendChild(style);

  const node = (tag, value = "") => {
    const e = document.createElement(tag);
    e.textContent = value;
    return e;
  };

  const button = (label, callback) => {
    const e = node("button", label);
    e.type = "button";
    e.addEventListener("click", callback);
    return e;
  };

  const select = values => {
    const e = node("select");
    values.forEach(([value, label]) => {
      const symbols={sum:"Σ",average:"x̄",count:"#",min:"↓",max:"↑",bar:"▥",line:"↗",pie:"◕",asc:"↑",desc:"↓"};
      const option = node("option", symbols[value] ? symbols[value]+"  "+label : label);
      option.value = value;
      e.append(option);
    });
    return e;
  };

  const actionColumn = header => /^(actions?|profile|operations?)$/i.test(header.trim());
  const txt = cell => (cell?.textContent || "").trim();
  const reportValue = (cell,header) => {
    if(!cell)return "N/A";
    const copy=cell.cloneNode(true);
    copy.querySelectorAll("[data-grid-task],[data-dispatch-grid-key]").forEach(control=>control.remove());
    copy.querySelectorAll("input,select,textarea").forEach(e=>{const v=e.tagName==="SELECT"?e.selectedOptions?.[0]?.textContent:e.type==="checkbox"?(e.checked?"Yes":"No"):e.value;e.replaceWith(document.createTextNode(v||""));});
    copy.querySelectorAll("button,svg").forEach(e=>e.remove());
    copy.querySelectorAll("br,small,div,p,li,label").forEach(e=>{e.before(document.createTextNode("\n"));});
    let value=copy.textContent.trim();
    if(/channel|hierarchy/i.test(header))value=value.replace(/\s+\/\s+/g,"\n");
    if(/name|staff|representative/i.test(header))value=value.replace(/\s+(\+\d{7,15})\b/g,"\n$1");
    if (/\bnotes?\b/i.test(header)) return nxReportDisplay(value,header);
    return !value||/^(?:—|–|-|N\/A)$/i.test(value)?"N/A":nxReportDisplay(value,header);
  };

  const num = value => {
    const raw = String(value ?? "")
      .replace(/,/g, "")
      .replace(/^(?:Rs\.?|PKR|\$)\s*/i, "")
      .trim();

    return /^[-+]?\d+(\.\d+)?$/.test(raw)
      ? Number(raw)
      : null;
  };

  const fmt = value =>
    new Intl.NumberFormat("en-PK", {
      maximumFractionDigits:2
    }).format(value);

  const dateColumn = header => /\b(?:date|reminder|follow-up|due|appointment|expiry|meeting)\b/i.test(header) && !/amount|balance/i.test(header);
  const sortValue = (cell,header) => dateColumn(header) ? nxDisplaySortKey(txt(cell)) : txt(cell);

  const compare = (a, b) =>
    String(a).localeCompare(String(b), undefined, {
      numeric:true,
      sensitivity:"base"
    });

  const stamp = () => nxFormatDateTime();

  const safeName = value =>
    String(value).replace(/[^\w-]+/g, "_").slice(0, 60);

  const escape = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      '"':"&quot;",
      "'":"&#39;"
    }[c]));

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(STORE) || "{}");
    } catch {
      return {};
    }
  }

  function saveStore(value) {
    try {
      localStorage.setItem(STORE, JSON.stringify(value));
      return true;
    } catch {
      alert("Browser storage unavailable.");
      return false;
    }
  }

  function enhance(table) {
    if (installed.has(table)) return;
    if (!table.tHead || !table.tBodies.length) return;

    const headers = Array.from(
      table.tHead.rows[0]?.cells || []
    ).map((cell, i) => cell.dataset.nxColumn || txt(cell) || `Column ${i + 1}`);

    if (!headers.length) return;

    const wrapper = table.closest(".scroll") || table;
    if (!wrapper.parentNode) return;

    installed.add(table);

    const tbody = table.tBodies[0];
    const original = Array.from(tbody.rows).filter(
      row => row.cells.length === headers.length
    );

    const report = node("section");
    report.className = "nx-report";

    const toolbar = node("div");
    toolbar.className = "nx-report-toolbar";

    const fields = headers.map((h, i) => [String(i), nxAppText(h)]);
    const fieldOptions = [
      ["", "Select Column"],
      ...fields
    ];

    const searchField = select([
      ["all", "All Columns"],
      ...fields
    ]);

    const search = node("input");
    search.type = "search";
    search.placeholder = "Live Search";
    search.setAttribute("aria-label","Live Search");
    search.className = "nx-report-search";

    const count = node("span");
    count.className = "nx-report-count";

    const menu = node("details");
    menu.className = "nx-report-menu";
    menu.append(node("summary", "Actions"));

    const actions = node("div");
    actions.className = "nx-report-actions";
    menu.append(actions);

    const section = title => {
      const d = node("details");
      d.append(node("summary", title));
      actions.append(d);
      d.addEventListener("toggle",()=>{if(d.open)for(const other of d.parentElement.children)if(other!==d&&other.tagName==="DETAILS")other.open=false;});
      return d;
    };

    const columns = section("Columns");
    const defaultColumnOrder=headers.map((_,i)=>i);
    let columnOrder=defaultColumnOrder.slice();
    const exportOrder=node("div");
    exportOrder.className="nx-report-order";
    function showOrder(){
      exportOrder.replaceChildren(...columnOrder.filter(i=>!actionColumn(headers[i])).map(i=>{
        const row=node("div");
        const label=node("span",headers[i]);
        const position=columnOrder.indexOf(i);
        const visible=columnOrder.filter(index=>!actionColumn(headers[index]));
        const rank=visible.indexOf(i);
        const move=offset=>{
          const swapped=columnOrder.indexOf(visible[rank+offset]);
          [columnOrder[position],columnOrder[swapped]]=[columnOrder[swapped],columnOrder[position]];
          showOrder();
        };
        const up=button("↑",()=>move(-1)),down=button("↓",()=>move(1));
        up.setAttribute("aria-label","Move "+headers[i]+" earlier in the report");
        down.setAttribute("aria-label","Move "+headers[i]+" later in the report");
        up.disabled=rank===0;down.disabled=rank===visible.length-1;
        row.append(label,up,down);
        return row;
      }));
    }
    const checks = headers.map(h => {
      const label = node("label");
      const input = node("input");
      input.type = "checkbox";
      input.setAttribute("role","switch");
      label.classList.add("nx-report-toggle");
      input.checked = true;
      label.append(input, document.createTextNode(nxAppText(h)));
      columns.append(label);
      return input;
    });

    const reportOrder=node("details");
    reportOrder.append(node("summary","Print / Export Column Order"),exportOrder);
    columns.append(reportOrder);
    showOrder();

    const filtersSection = section("Filter");
    const filters = node("div");
    filters.className = "nx-report-filters";
    filtersSection.append(filters);

    const filterControls = [];

    const sorting = section("Data — Sort");
    const sort1 = select([["", "No Sorting"], ...fields]);
    const direction1 = select([
      ["asc", "Ascending"],
      ["desc", "Descending"]
    ]);
    const sort2 = select([["", "No Second Sort"], ...fields]);
    const direction2 = select([
      ["asc", "Ascending"],
      ["desc", "Descending"]
    ]);
    sorting.append(sort1, direction1, sort2, direction2);

    const grouping = section("Data — Group & Aggregate");
    const groupField = select(fieldOptions);
    const aggregateField = select(fieldOptions);
    const aggregateMethod = select([
      ["count", "Count"],
      ["sum", "Sum"],
      ["average", "Average"],
      ["min", "Minimum"],
      ["max", "Maximum"]
    ]);

    grouping.append(
      node("p", "Group By"),
      groupField,
      node("p", "Aggregate Column"),
      aggregateField,
      aggregateMethod
    );

    const computeSection = section("Data — Compute");
    const computeScope=select([["column","Column (filtered records)"],["row","One row"],["cells","Selected cells"]]);
    const computeField=select(fieldOptions.filter(([i])=>i===""||!actionColumn(headers[Number(i)])));
    const computeRow=select([["","Select row"]]);
    const computeMethod=select([["sum","Sum"],["average","Average"],["count","Count"],["min","Minimum"],["max","Maximum"]]);
    const computeResult=node("strong"),selectedCells=new Set();
    const numericColumn=i=>!actionColumn(headers[i])&&!/\b(?:code|cnic|phone|mobile|whatsapp|id|registration|date|policy no|file number)\b/i.test(headers[i]);
    const numericValue=(cell,i)=>numericColumn(i)?num(txt(cell)):null;
    const selectable=cell=>cell?.parentElement&&original.includes(cell.parentElement)&&visibleIndexes().includes(cell.cellIndex)&&numericValue(cell,cell.cellIndex)!==null;
    const computeHint=node("p","Choose a column, row or individual numeric cells. Calculations do not change saved records.");
    function enableCells(on){
      for(const row of original)for(const cell of row.cells){if(on&&selectable(cell)){cell.classList.add("nx-compute-cell");cell.tabIndex=0;}else{cell.classList.remove("nx-compute-cell","nx-compute-selected");if(cell.dataset.nxComputeTab==="1")cell.removeAttribute("tabindex");}if(on&&selectable(cell))cell.dataset.nxComputeTab="1";}
      if(!on)selectedCells.clear();
    }
    function chooseCell(e){
      const cell=e.target.closest("td");if(computeScope.value!=="cells"||!selectable(cell)||e.target.closest("button,input,select,a"))return;
      if(e.type==="keydown"&&![" ","Enter"].includes(e.key))return;
      e.preventDefault();if(selectedCells.has(cell))selectedCells.delete(cell);else selectedCells.add(cell);
      cell.classList.toggle("nx-compute-selected",selectedCells.has(cell));computeResult.textContent=selectedCells.size+" cells selected";
    }
    tbody.addEventListener("click",chooseCell);tbody.addEventListener("keydown",chooseCell);
    function computeChoices(){
      const previous=computeRow.value;computeRow.replaceChildren(new Option("Select filtered row",""));
      filtered.forEach((row,i)=>computeRow.add(new Option((i+1)+" — "+txt(row.cells[visibleIndexes().find(j=>!actionColumn(headers[j]))]).slice(0,70),String(i))));
      if([...computeRow.options].some(o=>o.value===previous))computeRow.value=previous;
    }
    function scopeChanged(){
      computeField.hidden=computeScope.value!=="column";computeRow.hidden=computeScope.value!=="row";
      enableCells(computeScope.value==="cells");
      computeHint.textContent=computeScope.value==="cells"?"Close Actions and tap numeric cells in the table to select them. Reopen Compute and calculate.":"Choose a column or filtered row. Calculations are read-only.";
      if(computeScope.value==="row")computeChoices();computeResult.textContent="";
    }
    computeScope.addEventListener("change",scopeChanged);computeRow.hidden=true;
    computeSection.append(computeHint,computeScope,computeField,computeRow,computeMethod,
      button("Calculate",()=>{
        let values=[];
        if(computeScope.value==="column"&&computeField.value!==""){
          const i=Number(computeField.value);values=filtered.map(r=>numericValue(r.cells[i],i));
        }else if(computeScope.value==="row"&&computeRow.value!==""&&filtered[Number(computeRow.value)]){
          const row=filtered[Number(computeRow.value)];values=visibleIndexes().map(i=>numericValue(row.cells[i],i));
        }else if(computeScope.value==="cells")values=[...selectedCells].filter(cell=>filtered.includes(cell.parentElement)&&selectable(cell)).map(cell=>numericValue(cell,cell.cellIndex));
        values=values.filter(v=>v!==null&&Number.isFinite(v));
        computeResult.textContent=values.length?computeMethod.options[computeMethod.selectedIndex].text+": "+fmt(aggregate(values,computeMethod.value))+" ("+values.length+" numeric values)":"No numeric values selected.";
      }),button("Clear selection",()=>{selectedCells.clear();table.querySelectorAll(".nx-compute-selected").forEach(c=>c.classList.remove("nx-compute-selected"));computeResult.textContent="";}),computeResult);
 
    const totalsSection = section("Data — Totals");
    const rowTotalFields = node("fieldset");
    const columnTotalFields = node("fieldset");
    rowTotalFields.append(node("legend","Add these columns on each row"));
    columnTotalFields.append(node("legend","Total these columns across filtered rows"));
    const rowTotals=[],columnTotals=[];
    headers.forEach((header,index)=>{
      if(actionColumn(header)||!original.some(row=>num(txt(row.cells[index]))!==null))return;
      for(const [host,controls] of [[rowTotalFields,rowTotals],[columnTotalFields,columnTotals]]){
        const label=node("label"),box=node("input");box.type="checkbox";box.value=String(index);
        box.addEventListener("change",apply);
        label.append(box,document.createTextNode(header));host.append(label);controls.push(box);
      }
    });
    totalsSection.append(rowTotalFields,columnTotalFields);
    const chosen = controls => controls.filter(control=>control.checked).map(control=>Number(control.value));
    const sum = (rows,index) => rows.reduce((total,row)=>total+(num(txt(row.cells[index]))??0),0);
    function rowTotal(row,indexes){
      const numbers=indexes.map(index=>num(txt(row.cells[index]))).filter(value=>value!==null);
      return numbers.length?fmt(numbers.reduce((total,value)=>total+value,0)):"";
    }
    function totalsRow(indexes,rows){
      const selected=chosen(columnTotals);
      if(!selected.length)return null;
      const cells=indexes.map(index=>selected.includes(index)?fmt(sum(rows,index)):"");
      if(!cells.some(Boolean))return null;
      const labelIndex=indexes.findIndex(index=>!selected.includes(index)&&!actionColumn(headers[index]));
      if(labelIndex>=0)cells[labelIndex]="Filtered total";
      return cells;
    }

    const formatting = section("Format — Highlight");
    const highlightField = select(fieldOptions);
    const highlightOp = select([
      ["contains", "Contains"],
      ["equals", "Equals"],
      ["gt", "Greater Than"],
      ["lt", "Less Than"]
    ]);
    const highlightValue = node("input");
    highlightValue.placeholder = "Value";

    formatting.append(
      highlightField,
      highlightOp,
      highlightValue
    );

    const pivotSection = section("Pivot Table");
    const pivotRow = select(fieldOptions);
    const pivotColumn = select(fieldOptions);
    const pivotValue = select(fieldOptions);
    const pivotMethod = select([
      ["count", "Count"],
      ["sum", "Sum"],
      ["average", "Average"]
    ]);
    const pivotOutput = node("div");
    pivotOutput.className = "nx-report-output";

    pivotSection.append(
      node("p", "Rows / Columns / Values"),
      pivotRow,
      pivotColumn,
      pivotValue,
      pivotMethod,
      button("Generate Pivot", renderPivot),
      pivotOutput
    );

    const chartSection = section("Chart");
    const chartField = select(fieldOptions);
    const chartValue = select(fieldOptions);
    const chartMethod = select([
      ["count", "Count"],
      ["sum", "Sum"],
      ["average", "Average"]
    ]);
    const chartType = select([
      ["bar", "Bar"],
      ["line", "Line"],
      ["area", "Area"],
      ["pie", "Pie"]
    ]);

    const canvas = node("canvas");
    canvas.width = 700;
    canvas.height = 320;

    chartSection.append(
      chartField,
      chartValue,
      chartMethod,
      chartType,
      button("Generate Chart", renderChart),
      canvas
    );

    const savedSection = section("Save / Load Report");
    const viewName = node("input");
    viewName.placeholder = "Report Name";
    const savedList = select([["", "Saved Reports"]]);

    savedSection.append(
      viewName,
      button("Save", saveView),
      savedList,
      button("Load", loadView),
      button("Delete", deleteView)
    );

    const flashback = section("Flashback & Subscriptions");
    const snapshotStatus=node("p");
    snapshotStatus.setAttribute("role","status");
    const snapshot=button("Save Current Snapshot",async()=>{
      const report=data();
      if(!report.rows.length){snapshotStatus.textContent=nxAppText("No records to save.");return;}
      snapshot.disabled=true;
      try{
        await window.NexuraOfficeOperations.saveSnapshot(reportHeading(),report.headers,report.rows);
        snapshotStatus.textContent=nxAppText("Snapshot saved to your report inbox.");
      }catch(error){snapshotStatus.textContent=nxAppText(error.message);}
      finally{snapshot.disabled=false;}
    });
    flashback.append(snapshot,button("Open Report Inbox",()=>window.NexuraOfficeOperations?.openReports()),snapshotStatus);
    const help=section("Help");
    help.append(node("p",nxAppText("Choose columns and filters before printing. Flashback saves a read-only copy of the current report to your private inbox.")));
    const downloadSection = section("Download / Print");
    const paper = select([
      ["A4", "A4"],
      ["A3", "A3"],
      ["letter", "Letter"],
      ["legal", "Legal"],
      ["tabloid", "Tabloid"]
    ]);
    const orientation = select([
      ["auto", "Automatic (Portrait / Landscape)"],
      ["portrait", "Portrait"],
      ["landscape", "Landscape"]
    ]);

    downloadSection.append(
      node("p", "Page Size / Orientation"),
      paper,
      orientation,
      Object.assign(button("CSV", () => exportFile("csv")), {className:"nx-report-csv"}),
      button("HTML", () => exportFile("html")),
      button("Excel", () => exportFile("xls")),
      button("PDF", downloadPDF),
      Object.assign(button("Print", printReport), {className:"nx-report-print"})
    );

    // Move existing sections without rebuilding controls or changing their state.
    actions.prepend(downloadSection, savedSection);
    const paging = node("div");
    paging.className = "nx-report-row";

    const pageSize = select([
      ["10", "10 Rows"],
      ["25", "25 Rows"],
      ["50", "50 Rows"],
      ["100", "100 Rows"],
      ["all", "All Rows"]
    ]);
    pageSize.value = "25";

    let page = 1;
    let filtered = original.slice();

    const pageLabel = node("span");
    pageLabel.className = "nx-report-count";

    const previous = button("Previous", () => {
      page--;
      apply();
    });
    const next = button("Next", () => {
      page++;
      apply();
    });

    paging.append(
      node("span", "Rows Per Page"),
      pageSize,
      previous,
      pageLabel,
      next
    );

    const status = node("div");
    status.className = "nx-report-status";

    function columnTools(index){
      if(actionColumn(headers[index]))return;
      const dialog=node("dialog");dialog.className="nx-column-tools";
      const caption=node("h3",headers[index]+" — Column tools");
      const close=button("Close",()=>dialog.close());
      const filter=node("input");filter.placeholder="Find a value";filter.setAttribute("aria-label","Find a value");
      const values=node("div");values.className="nx-column-values";
      let unique=[...new Set(original.map(row=>txt(row.cells[index])))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
      const pick=value=>{addFilter({join:"AND",field:String(index),op:value?"equals":"empty",value});page=1;apply();dialog.close();};
      function drawValues(){const q=filter.value.toLowerCase();values.replaceChildren(...unique.filter(v=>v.toLowerCase().includes(q)).slice(0,120).map(v=>button(v||"(Empty)",()=>pick(v))));}
      filter.oninput=drawValues;drawValues();
      const sort=dir=>{sort1.value=String(index);direction1.value=dir;page=1;apply();dialog.close();};
      const clear=()=>{for(const f of [...filterControls])if(f.field.value===String(index)){f.row.remove();filterControls.splice(filterControls.indexOf(f),1);}if(sort1.value===String(index))sort1.value="";if(sort2.value===String(index))sort2.value="";page=1;apply();dialog.close();};
      const controls=node("div");controls.className="nx-column-tools-controls";
      controls.append(button("Sort ascending",()=>sort("asc")),button("Sort descending",()=>sort("desc")),button("Clear column filters / sort",clear),button("Hide column",()=>{if(visibleIndexes().filter(i=>!actionColumn(headers[i])).length>1){checks[index].checked=false;apply();dialog.close();}else alert("Keep at least one data column visible.");}));
      dialog.append(caption,controls,node("label","Filter by value"),filter,values,close);document.body.append(dialog);
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
    }
    const quickColumn=section("Column tools");
    const quickField=select(fieldOptions.filter(([i])=>i===""||!actionColumn(headers[Number(i)])));
    quickColumn.append(quickField,button("Open column tools",()=>{if(quickField.value!=="")columnTools(Number(quickField.value));}));
    for(const [i,cell] of Array.from(table.tHead.rows[0].cells).entries()){
      if(actionColumn(headers[i]))continue;
      const trigger=button(headers[i],()=>columnTools(i));trigger.className="nx-column-trigger";trigger.title="Sort or filter "+headers[i];trigger.setAttribute("aria-label","Column tools for "+headers[i]);cell.replaceChildren(trigger);
    }

    // A compact NEXURA+ action tree: nested categories retain all existing tools.
    const dataMenu=section("Data"),formatMenu=section("Format"),reportMenu=section("Report");
    for(const [parent,children] of [[dataMenu,[sorting,grouping,computeSection,totalsSection]],[formatMenu,[formatting]],[reportMenu,[savedSection,flashback]]]){
      for(const child of children){child.querySelector("summary").textContent=child.querySelector("summary").textContent.replace(/^(Data|Format) — /,"");parent.append(child);}
    }
    actions.append(columns,quickColumn,filtersSection,dataMenu,formatMenu,chartSection,pivotSection,reportMenu,downloadSection,help);

    function aggregate(values, method) {
      if (method === "count") return values.length;

      const numbers = values.map(num).filter(
        value => value !== null
      );

      if (!numbers.length) return 0;

      if (method === "sum") {
        return numbers.reduce((a, b) => a + b, 0);
      }
      if (method === "average") {
        return numbers.reduce((a, b) => a + b, 0)
          / numbers.length;
      }
      if (method === "min") return Math.min(...numbers);
      if (method === "max") return Math.max(...numbers);
      return 0;
    }

    function addFilter(saved = null) {
      const row = node("div");
      const join = select([
        ["AND", "AND"],
        ["OR", "OR"]
      ]);
      const field = select(fields);
      const op = select([
        ["contains", "Contains"],
        ["equals", "Equals"],
        ["not", "Does Not Contain"],
        ["ne", "Not Equal"],
        ["gte", "Greater Than or Equal"],
        ["lte", "Less Than or Equal"],
        ["ends", "Ends With"],
        ["in", "In List (comma-separated)"],
        ["starts", "Starts With"],
        ["empty", "Is Empty"],
        ["notempty", "Is Not Empty"],
        ["gt", "Greater Than"],
        ["lt", "Less Than"]
      ]);
      const value = node("input");
      value.placeholder = "Filter Value";

      const entry = { row, join, field, op, value };
      filterControls.push(entry);

      row.append(
        join, field, op, value,
        button("Remove Filter", () => {
          row.remove();
          filterControls.splice(
            filterControls.indexOf(entry), 1
          );
          apply();
        })
      );

      filters.append(row);

      if (saved) {
        join.value = saved.join;
        field.value = saved.field;
        op.value = saved.op;
        value.value = saved.value;
      }

      [join, field, op].forEach(e =>
        e.addEventListener("change", apply)
      );
      value.addEventListener("input", apply);
      apply();
    }

    filtersSection.append(
      button("+ Add Filter", () => addFilter())
    );

    function filterMatch(row, f) {
      const text = txt(
        row.cells[Number(f.field.value)]
      ).toLowerCase();
      const value = f.value.value.trim().toLowerCase();
      const date = dateColumn(headers[Number(f.field.value)]);
      const ordered = date ? compare(nxDisplaySortKey(text),nxDisplaySortKey(nxDateDisplay(value))) :
        num(text)!==null&&num(value)!==null ? num(text)-num(value) : compare(text,value);

      switch (f.op.value) {
        case "contains": return text.includes(value);
        case "equals": return text === value;
        case "not": return !text.includes(value);
        case "starts": return text.startsWith(value);
        case "ends": return text.endsWith(value);
        case "ne": return text !== value;
        case "in": return value.split(",").some(item=>item.trim()===text);
        case "gte": return ordered>=0;
        case "lte": return ordered<=0;
        case "empty": return !text;
        case "notempty": return !!text;
        case "gt": return ordered>0;
        case "lt": return ordered<0;
        default: return true;
      }
    }

    function visibleIndexes() {
      const result = checks.flatMap(
        (input, i) => input.checked ? [i] : []
      );
      return result.length ? result : [0];
    }

    function apply() {
      if (!table.isConnected) return;

      table.querySelectorAll("[data-nx-row-total]").forEach(cell=>cell.remove());
      const q = search.value.trim().toLowerCase();

      filtered = original.filter(row => {
        const haystack = searchField.value==="all" ? Array.from(row.cells).map((cell,i)=>reportValue(cell,headers[i])).join(" ") : reportValue(row.cells[Number(searchField.value)],headers[Number(searchField.value)]);

        if (!haystack.toLowerCase().includes(q)) {
          return false;
        }

        let pass = true;

        filterControls.forEach((f, i) => {
          const matched = filterMatch(row, f);

          if (i === 0) pass = matched;
          else if (f.join.value === "OR") {
            pass = pass || matched;
          } else {
            pass = pass && matched;
          }
        });

        return pass;
      });

      filtered.sort((a, b) => {
        const compareField = (field, direction) => {
          if (field === "") return 0;

          const result = compare(
            sortValue(a.cells[Number(field)],headers[Number(field)]),
            sortValue(b.cells[Number(field)],headers[Number(field)])
          );
          return direction === "desc" ? -result : result;
        };

        return compareField(sort1.value, direction1.value)
          || compareField(sort2.value, direction2.value);
      });

      if(computeScope.value==="row")computeChoices();
      const size = pageSize.value === "all"
        ? Math.max(1, filtered.length)
        : Number(pageSize.value);

      const pages = Math.max(
        1, Math.ceil(filtered.length / size)
      );

      page = Math.max(1, Math.min(page, pages));

      const shown = filtered.slice(
        (page - 1) * size,
        page * size
      );

      tbody.querySelectorAll(
        '[data-nx-report-generated="1"]'
      ).forEach(row => row.remove());

      original.forEach(row => {
        row.hidden = true;
        tbody.append(row);
      });

      const indexes = visibleIndexes();

      Array.from(table.tHead.rows).forEach(row => {
        Array.from(row.cells).forEach((cell, i) => {
          cell.style.display =
            indexes.includes(i) ? "" : "none";
        });
      });

      original.forEach(row => {
        Array.from(row.cells).forEach((cell, i) => {
          cell.style.display =
            indexes.includes(i) ? "" : "none";
          cell.classList.remove("nx-report-highlight");
        });
      });

      const groups = new Map();

      shown.forEach(row => {
        const key = groupField.value === ""
          ? "__all__"
          : txt(row.cells[Number(groupField.value)]) ||
            "(Blank)";

        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });

      groups.forEach((rows, key) => {
        if (groupField.value !== "") {
          addSummary(
            `${headers[Number(groupField.value)]}: ${key}`,
            indexes.length
          );
        }

        rows.forEach(row => {
          row.hidden = false;
          tbody.append(row);

          if (highlightField.value !== "") {
            const cell = row.cells[
              Number(highlightField.value)
            ];

            const f = {
              field:{ value:highlightField.value },
              op:{ value:highlightOp.value },
              value:{ value:highlightValue.value }
            };

            if (filterMatch(row, f)) {
              cell?.classList.add("nx-report-highlight");
            }
          }
        });

        if (aggregateField.value !== "") {
          const values = rows.map(row =>
            txt(row.cells[Number(aggregateField.value)])
          );

          addSummary(
            `${aggregateMethod.value}: ${fmt(
              aggregate(values, aggregateMethod.value)
            )}`,
            indexes.length
          );
        }
      });

      const rowIndexes=chosen(rowTotals);
      if(rowIndexes.length){
        const append=(row,tag,value)=>{
          const cell=node(tag,value);cell.dataset.nxRowTotal="1";row.append(cell);
        };
        append(table.tHead.rows[0],"th","Row Total");
        shown.forEach(row=>append(row,"td",rowTotal(row,rowIndexes)));
        tbody.querySelectorAll('[data-nx-report-generated="1"] td').forEach(cell=>cell.colSpan=indexes.length+1);
      }
      const tableTotals=totalsRow(indexes,filtered);
      if(tableTotals)addSummary("Filtered totals · "+indexes.map((index,i)=>tableTotals[i]&&tableTotals[i]!=="Filtered total"?headers[index]+": "+tableTotals[i]:"").filter(Boolean).join(" · "),indexes.length+Number(Boolean(rowIndexes.length)));
      count.textContent =
        `${filtered.length} / ${original.length} records`;

      pageLabel.textContent = `Page ${page} of ${pages}`;
      if(computeScope.value==="cells")enableCells(true);
      previous.disabled = page <= 1;
      next.disabled = page >= pages;
    }

    function addSummary(value, colspan) {
      const tr = node("tr");
      tr.dataset.nxReportGenerated = "1";
      tr.className = "nx-report-group";

      const td = node("td", value);
      td.colSpan = colspan;

      tr.append(td);
      tbody.append(tr);
    }

    function data() {
      apply();
      const indexes = columnOrder.filter(i=>visibleIndexes().includes(i)&&!actionColumn(headers[i]));
      if(!indexes.length)indexes.push(headers.findIndex(header=>!actionColumn(header)));
      const included=indexes.filter(index=>index>=0);
      const columns=included.map(index=>nxAppText(headers[index]));
      const rows=filtered.map(row=>included.map(i=>reportValue(row.cells[i],headers[i])));
      const rowIndexes=chosen(rowTotals);
      if(rowIndexes.length){
        columns.push("Row Total");
        rows.forEach((row,index)=>row.push(rowTotal(filtered[index],rowIndexes)));
      }
      const totals=totalsRow(included,filtered);
      if(totals){
        if(rowIndexes.length)totals.push("");
        rows.push(totals);
      }
      const completedLines=filtered.map(row=>included.map(i=>{
        const labels=row.cells[i]?.querySelectorAll(".task-check-row:has([data-grid-task]) > span");
        if(!labels?.length)return;
        return Array.from(labels).flatMap(label=>label.textContent.trim().split("\n").map(()=>label.classList.contains("task-done")));
      }));
      return {headers:columns,rows,completedLines};

    }

    const columnWeight=h=>/address|note|channel|hierarchy/i.test(h)?2.4:/name|title/i.test(h)?1.6:/phone|whatsapp|code|date/i.test(h)?1.1:1;
    function reportLabel(){
      if(table.dataset.reportTitle)return table.dataset.reportTitle;
      const module=document.querySelector("#nav [data-tile].active")?.textContent.trim()||"Report";
      const section=document.querySelector("#app [data-tab].active")?.textContent.trim()||"";
      const sub=document.querySelector("#app [data-subtab].active")?.textContent.trim()||"";
      return sub||section||module;
    }
    function reportSubject(){
      if(filtered.length!==1||table.dataset.reportTitle)return "";
      const titleIndex=headers.findIndex(h=>/^(file title|title)$/i.test(h));
      const nameIndex=headers.findIndex(h=>/^(name\b|client name|staff name|list|cashbook|policy number)/i.test(h));
      for(const i of [titleIndex,nameIndex]){
        if(i<0)continue;
        const value=reportValue(filtered[0].cells[i],headers[i]);
        if(value!=="N/A")return value.split("\n")[0];
      }
      return "";
    }
    function reportHeading(){
      const label=reportLabel(),subject=reportSubject();
      if(table.dataset.reportTitle)return label;
      const heading=label.endsWith("Report")?label:label+" Report";
      return subject?subject+" — "+heading:heading;
    }
    function reportFilename(){return nxReportFilename(reportLabel(),reportSubject());}
    function pageOrientation(d=data()){return orientation.value==="auto"?(d.rows.length===1||d.headers.length<=4?"portrait":"landscape"):orientation.value;}
    function htmlTable() {
      const d = data();

      if(d.rows.length===1)return `<table><thead><tr><th style="width:30%">Field</th><th>Details</th></tr></thead><tbody>${d.headers.map((h,i)=>`<tr><th>${escape(h)}</th><td>${nxReportCellHtml(d.rows[0][i],d.completedLines[0]?.[i])}</td></tr>`).join("")}</tbody></table>`;
      return `<table><thead><tr>${
        d.headers.map(h =>
          `<th style="width:${100*columnWeight(h)/d.headers.reduce((sum,x)=>sum+columnWeight(x),0)}%">${escape(h)}</th>`
        ).join("")
      }</tr></thead><tbody>${
        d.rows.map((row,index) =>
          `<tr>${row.map((value,column) =>
            `<td>${nxReportCellHtml(value,d.completedLines[index]?.[column])}</td>`
          ).join("")}</tr>`
        ).join("")
      }</tbody></table>`;
    }

    function reportHtml() {
      const identity=window.NexuraReportIdentity?.get()||{};
      return `<!doctype html>
<html lang="${document.documentElement.lang==='ur'?'ur':'en'}" dir="${document.documentElement.dir==='rtl'?'rtl':'ltr'}">
<head>
<meta charset="utf-8">
<title>${escape(reportFilename())}</title>
<style>
body{font:${data().rows.length===1?13:11}px Arial;margin:18px;color:#172a43}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #aaa;padding:4px;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}table{table-layout:fixed}
th{background:#e9f1fb}
.report-header{margin:0 0 12px;padding-bottom:8px;border-bottom:1px solid #aab7c7;overflow-wrap:anywhere}
.report-header h1{font-size:16px;margin:0 0 4px}.report-header h2{font-size:13px;margin:0 0 4px}
.report-meta{font-size:11px;line-height:1.45}
.report-footer{text-align:center;font-size:11px;margin-top:12px}
@page{size:${paper.value} ${pageOrientation()};margin:8mm}
</style>
</head>
<body>
<header class="report-header"><h1 dir="auto">${escape(identity.office||"NEXURA+")}</h1><h2 dir="auto">${escape(reportHeading())}</h2><div class="report-meta">${escape(nxReportMetadata(identity,stamp()))}</div></header>
${htmlTable()}
<footer class="report-footer"><strong>NEXURA+</strong><br><small>Tech That Works Your Way</small></footer>
</body>
</html>`;
    }

    function download(name, content, mime) {
      const blob = new Blob([content], { type:mime });
      const url = URL.createObjectURL(blob);
      const a = node("a");

      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    function exportFile(type) {
      const d = data();

      if (type === "csv") {
        const quote = nxCsvCell;

        const content = "\ufeff" +
          [d.headers, ...d.rows]
            .map(row => row.map(quote).join(","))
            .join("\r\n");

        download(
          reportFilename()+".csv",
          content,
          "text/csv;charset=utf-8"
        );
      } else if (type === "html") {
        download(
          reportFilename()+".html",
          reportHtml(),
          "text/html;charset=utf-8"
        );
      } else {
        download(
          reportFilename()+".xls",
          reportHtml(),
          "application/vnd.ms-excel"
        );
      }
    }

    function downloadPDF() {
      try {
        const d=data();const blob=window.NexuraReportPDF.generate({...d,paper:paper.value,orientation:pageOrientation(d),identity:window.NexuraReportIdentity?.get()||{},stamp:stamp(),title:reportHeading()});
        download(reportFilename()+".pdf",blob,"application/pdf");
      } catch(e) { alert("PDF download failed: "+e.message); }
    }
    function printReport() {
      const win = window.open("", "_blank");

      if (!win) {
        alert("Please allow pop-ups.");
        return;
      }

      win.document.open();
      win.document.write(reportHtml());
      win.document.close();

      setTimeout(() => {
        win.focus();
        win.print();
      }, 500);
    }

    function renderPivot() {
      pivotOutput.replaceChildren();

      if (pivotRow.value === "" ||
          pivotColumn.value === "") {
        pivotOutput.textContent =
          "Select Row and Column fields.";
        return;
      }

      if (pivotMethod.value !== "count" &&
          pivotValue.value === "") {
        pivotOutput.textContent =
          "Select a numeric Value field.";
        return;
      }

      const rowNames = [...new Set(filtered.map(row =>
        txt(row.cells[Number(pivotRow.value)])
      ))];

      const colNames = [...new Set(filtered.map(row =>
        txt(row.cells[Number(pivotColumn.value)])
      ))];

      if (rowNames.length * colNames.length > 1000) {
        pivotOutput.textContent =
          "Too many pivot cells. Apply filters.";
        return;
      }

      const t = node("table");
      const head = node("tr");

      head.append(node("th", "Row / Column"));
      colNames.forEach(name =>
        head.append(node("th", name || "(Blank)"))
      );
      head.append(node("th", "Total"));
      t.append(head);

      function result(rows) {
        const values = pivotMethod.value === "count"
          ? rows.map(() => 1)
          : rows.map(row =>
              txt(row.cells[Number(pivotValue.value)])
            );

        return fmt(aggregate(values, pivotMethod.value));
      }

      rowNames.forEach(name => {
        const tr = node("tr");
        tr.append(node("th", name || "(Blank)"));

        const rowData = filtered.filter(row =>
          txt(row.cells[Number(pivotRow.value)]) === name
        );

        colNames.forEach(col => {
          tr.append(node("td", result(
            rowData.filter(row =>
              txt(row.cells[Number(pivotColumn.value)]) === col
            )
          )));
        });

        tr.append(node("th", result(rowData)));
        t.append(tr);
      });

      const grand = node("tr");
      grand.append(node("th", "Grand Total"));

      colNames.forEach(col => {
        grand.append(node("th", result(
          filtered.filter(row =>
            txt(row.cells[Number(pivotColumn.value)]) === col
          )
        )));
      });

      grand.append(node("th", result(filtered)));
      t.append(grand);
      pivotOutput.append(t);
    }

    function renderChart() {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (chartField.value === "") return;
      if (chartMethod.value !== "count" &&
          chartValue.value === "") return;

      const groups = new Map();

      filtered.forEach(row => {
        const key = txt(
          row.cells[Number(chartField.value)]
        ) || "(Blank)";

        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });

      const values = Array.from(groups, ([name, rows]) => ({
        name,
        value:aggregate(
          chartMethod.value === "count"
            ? rows.map(() => 1)
            : rows.map(row =>
                txt(row.cells[Number(chartValue.value)])
              ),
          chartMethod.value
        )
      })).slice(0, 12);

      if (!values.length) return;

      const colors = [
        "#2563eb", "#0d9488", "#f59e0b",
        "#8b5cf6", "#e11d48", "#0891b2"
      ];

      ctx.font = "12px Arial";

      if (chartType.value === "pie") {
        if(values.some(item=>item.value<0)){ctx.fillText(nxAppText("Pie charts require non-negative values."),24,35);return;}
        const total = values.reduce(
          (sum, item) => sum + Math.max(0, item.value),
          0
        );
        if (!total) return;

        let angle = -Math.PI / 2;

        values.forEach((item, i) => {
          const slice =
            Math.max(0, item.value) / total * Math.PI * 2;

          ctx.fillStyle = colors[i % colors.length];
          ctx.beginPath();
          ctx.moveTo(180, 155);
          ctx.arc(180, 155, 120, angle, angle + slice);
          ctx.closePath();
          ctx.fill();

          angle += slice;

          ctx.fillRect(360, 15 + i * 22, 12, 12);
          ctx.fillStyle = "#173b67";
          ctx.fillText(
            `${item.name.slice(0, 20)}: ${fmt(item.value)}`,
            380, 26 + i * 22
          );
        });

        return;
      }

      const max=Math.max(0,...values.map(item=>item.value));
      const min=Math.min(0,...values.map(item=>item.value));
      const yFor=value=>265-(value-min)/(max-min||1)*210;
      const baseline=yFor(0),step=620/values.length,width=Math.min(50,step*.6),mode=chartType.value;
      const points=values.map((item,i)=>[55+step*(i+.5),yFor(item.value)]);
      ctx.strokeStyle="#aebcce";
      ctx.beginPath();ctx.moveTo(40,baseline);ctx.lineTo(680,baseline);ctx.stroke();
      values.forEach((item,i)=>{
        const [x,y]=points[i];
        if(mode==="bar"){
          ctx.fillStyle=colors[i % colors.length];
          ctx.fillRect(x-width/2,Math.min(baseline,y),width,Math.abs(baseline-y));
        }
        ctx.fillStyle="#173b67";
        ctx.fillText(fmt(item.value),x-10,y-7);
        ctx.fillText(item.name.slice(0,10),x-20,290);
      });
      if(mode==="line"||mode==="area"){
        ctx.strokeStyle="#2563eb";ctx.lineWidth=3;ctx.beginPath();
        points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
        ctx.stroke();
        if(mode==="area"){
          ctx.lineTo(points.at(-1)[0],baseline);ctx.lineTo(points[0][0],baseline);
          ctx.closePath();ctx.fillStyle="rgba(37,99,235,.22)";ctx.fill();
        }
      }

    }

    function reportKey() {
      // Expanded record grids append fields; keep pre-update saved views usable.
      let stableHeaders=headers;
      if(table.dataset.nxOriginalColumns){
        try{const old=JSON.parse(table.dataset.nxOriginalColumns);
          if(Array.isArray(old)&&old.every((h,i)=>h===headers[i]))stableHeaders=old;
        }catch{}
      }
      return [location.pathname,stableHeaders.join("|")].join("::");
    }

    function refreshViews() {
      savedList.replaceChildren(
        new Option("Saved Reports", "")
      );

      const saved = readStore()[reportKey()] || {};

      Object.keys(saved).sort().forEach(name =>
        savedList.append(new Option(name, name))
      );
    }

    function settings() {
      return {
        search:search.value,
        searchField:searchField.value,
        checks:checks.map(input => input.checked),
        columnOrder:columnOrder.slice(),
        filters:filterControls.map(f => ({
          join:f.join.value,
          field:f.field.value,
          op:f.op.value,
          value:f.value.value
        })),
        sort1:sort1.value,
        direction1:direction1.value,
        sort2:sort2.value,
        direction2:direction2.value,
        group:groupField.value,
        aggregateField:aggregateField.value,
        aggregateMethod:aggregateMethod.value,
        pageSize:pageSize.value
      };
    }

    function saveView() {
      const name = viewName.value.trim();

      if (!name || name.length > 80) {
        alert("Enter a report name (up to 80 characters).");
        return;
      }

      const store = readStore();
      const key = reportKey();

      if (!store[key]) store[key] = {};

      if (store[key][name] &&
          !confirm("Overwrite saved report?")) return;

      store[key][name] = settings();

      if (saveStore(store)) {
        refreshViews();
        savedList.value = name;
        status.textContent = "Report settings saved locally.";
      }
    }

    function loadView() {
      const name = savedList.value;
      const saved = readStore()[reportKey()]?.[name];

      if (!saved) return;

      search.value = saved.search || "";
      searchField.value = saved.searchField || "all";
      const savedOrder=saved.columnOrder;
      columnOrder=Array.isArray(savedOrder)&&savedOrder.length>0&&
       new Set(savedOrder).size===savedOrder.length&&savedOrder.every(i=>defaultColumnOrder.includes(i))
       ? [...savedOrder,...defaultColumnOrder.filter(i=>!savedOrder.includes(i))]:defaultColumnOrder.slice();
      showOrder();
      checks.forEach((input, i) => {
        input.checked = saved.checks?.[i] !== false;
      });

      filterControls.splice(0);
      filters.replaceChildren();

      (saved.filters || []).forEach(f => addFilter(f));

      sort1.value = saved.sort1 || "";
      direction1.value = saved.direction1 || "asc";
      sort2.value = saved.sort2 || "";
      direction2.value = saved.direction2 || "asc";

      groupField.value = saved.group || "";
      aggregateField.value = saved.aggregateField || "";
      aggregateMethod.value = saved.aggregateMethod || "count";
      pageSize.value = saved.pageSize || "25";

      page = 1;
      apply();

      viewName.value = name;
      status.textContent = "Saved report loaded.";
    }

    function deleteView() {
      const name = savedList.value;
      if (!name) return;

      if (!confirm(`Delete "${name}"?`)) return;

      const store = readStore();
      delete store[reportKey()]?.[name];

      if (saveStore(store)) {
        refreshViews();
        viewName.value = "";
      }
    }

    function reset() {
      search.value = "";
      searchField.value = "all";

      filterControls.splice(0);
      filters.replaceChildren();

      checks.forEach(input => input.checked = true);
      columnOrder=defaultColumnOrder.slice();
      showOrder();
      [...rowTotals,...columnTotals].forEach(input=>input.checked=false);

      sort1.value = "";
      sort2.value = "";
      direction1.value = "asc";
      direction2.value = "asc";

      groupField.value = "";
      aggregateField.value = "";
      pageSize.value = "25";

      page = 1;
      apply();
    }

    const existingSearch=wrapper.closest(".panel")?.querySelector("input[type=search]:not(.nx-report-search)");
    if(!existingSearch){const label=node("label","Live Search");label.className="nx-report-search-field";label.append(search);toolbar.append(label);}
    else {searchField.value="all";}
    toolbar.append(
      menu,
      button("Reset", reset),
      count
    );

    report.append(toolbar, paging, status);
    menu.addEventListener("toggle",()=>{if(menu.open){for(const other of app.querySelectorAll(".nx-report-menu[open]"))if(other!==menu)other.open=false;}});

    wrapper.parentNode.insertBefore(report, wrapper);

    [
      searchField,
      sort1, direction1,
      sort2, direction2,
      groupField,
      aggregateField,
      aggregateMethod,
      pageSize,
      highlightField,
      highlightOp
    ].forEach(control =>
      control.addEventListener("change", () => {
        page = 1;
        apply();
      })
    );

    checks.forEach(input =>
      input.addEventListener("change", apply)
    );

    search.addEventListener("input", () => {
      page = 1;
      apply();
    });

    highlightValue.addEventListener("input", apply);

    refreshViews();
    apply();
  }

  const scan = node => {
    window.NexuraWorkPerf.matchesWithin(node,"table",enhance);
    const parent=node.closest("table");
    if(parent&&app.contains(parent))enhance(parent);
  };
  scan(app);
  window.NexuraWorkPerf.observeAdded(app,scan);
  // Business detail tables in profiles get the same column and print controls.
  const modal=document.getElementById('modalBody');
  if(modal){
    const scanModal=root=>window.NexuraWorkPerf.matchesWithin(root,'table[data-nx-expanded]',enhance);
    scanModal(modal);
    window.NexuraWorkPerf.observeAdded(modal,scanModal);
  }
})();
/* NEXURA+ REPORT UI POLISH START */
(() => {
  const style = document.createElement("style");
  style.id = "nx-report-polish";
  style.textContent = `
    /* Main Actions button */
    .nx-report-menu > summary {
      background: #173b67 !important;
      color: #ffffff !important;
      font-weight: 700 !important;
      font-size: 14px !important;
      letter-spacing: .2px;
      border: 1px solid #173b67 !important;
      padding: 10px 18px !important;
      min-width: 105px;
      text-align: center;
      box-shadow: 0 2px 5px rgba(0,0,0,.12);
    }

    .nx-report-menu > summary:hover {
      background: #24558c !important;
      color: #ffffff !important;
    }

    .nx-report-menu[open] > summary {
      background: #0d3159 !important;
      color: #ffffff !important;
    }

    /* Actions dropdown */
    .nx-report-actions {
      width: min(100%, 520px) !important;
      max-height: 65vh !important;
      padding: 12px !important;
      background: #ffffff !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 10px !important;
      box-shadow: 0 12px 30px rgba(0,0,0,.18) !important;
    }

    /* Individual menu sections */
    .nx-report-actions > details {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 8px 10px !important;
      margin-bottom: 8px;
    }

    .nx-report-actions > details[open] {
      background: #f8fafc;
      border-color: #bfdbfe;
    }

    .nx-report-actions > details > summary {
      color: #173b67 !important;
      font-size: 13px;
      font-weight: 700;
      padding: 9px 6px !important;
      line-height: 1.4;
    }

    /* Inputs and buttons */
    .nx-report-actions input:not([type=checkbox]),
    .nx-report-actions select {
      width: 100% !important;
      max-width: 100% !important;
      min-height: 38px;
      margin: 5px 0 !important;
      background: #ffffff !important;
      border: 1px solid #cbd5e1 !important;
      color: #1e293b !important;
      border-radius: 6px !important;
    }

    .nx-report-actions button {
      min-height: 36px;
      padding: 8px 12px !important;
      margin: 4px 4px 4px 0;
      background: #e8f0fb !important;
      color: #173b67 !important;
      border: 1px solid #c4d7f1 !important;
      border-radius: 6px !important;
      font-size: 12px;
      font-weight: 650;
      white-space: nowrap;
    }

    .nx-report-actions button:hover {
      background: #d5e6fb !important;
    }

    .nx-report-actions p {
      margin: 12px 0 5px !important;
      font-size: 12px;
      font-weight: 650;
      color: #475569;
    }

    /* Checkboxes and filters */
    .nx-report-actions label {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 5px;
      color: #334155;
      font-size: 13px;
    }

    .nx-report-actions input[type=checkbox] {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .nx-report-filters > div {
      display: grid !important;
      grid-template-columns: 1fr 1fr;
      gap: 6px !important;
      padding: 9px 0;
      border-bottom: 1px solid #e2e8f0;
    }

    .nx-report-filters > div input {
      grid-column: 1 / -1;
    }

    /* Better report toolbar spacing */
    .nx-report-toolbar {
      gap: 10px !important;
      align-items: center;
    }

    .nx-report-count {
      color: #475569 !important;
      font-weight: 600;
    }

    .nx-report-row {
      gap: 10px !important;
      margin-top: 12px !important;
    }

    @media (max-width: 600px) {
      .nx-report-actions {
        width: 100% !important;
      }

      .nx-report-toolbar > select {
        max-width: 100% !important;
      }
    }
  `;
  document.head.appendChild(style);
})();
/* NEXURA+ REPORT UI POLISH END */
