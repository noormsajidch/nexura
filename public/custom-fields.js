/* Account/area-scoped form metadata. Original business properties are never renamed. */
(()=>{'use strict';
const kinds={tasks:'Diary / Tasks',staff:'Staff / Team',customers:'Customers / Clients',proposals:'Proposals',payments:'Submissions / Payments',policies:'Policy Records',criteria:'Promotion Criteria',targets:'Targets',performanceEntries:'Previous Performance',cashbooks:'Cashbooks',transactions:'Finance Transactions',files:'File Records',movements:'File Movements',dispatches:'Head Office Dispatches',customLists:'Custom List Details'};
const types={text:'Text',longText:'Long text',number:'Number',currency:'Currency (Rs.)',percent:'Percentage',date:'Date',dropdown:'Dropdown',yesNo:'Yes / No',formula:'Calculated column'};
const numeric=['number','currency','percent'];
const role=()=>document.body.dataset.nxRole;
const ownArea=()=>window.NexuraTeamAccess?.areaId||'';
const canManage=d=>!document.body.classList.contains('nx-session-locked')&&(role()==='super_admin'||role()==='admin'&&!!ownArea()&&(!d||d.areaId===ownArea()));
const definitions=()=>Array.isArray(db.customFieldDefs)?db.customFieldDefs.filter(d=>d&&Object.hasOwn(kinds,d.kind)&&Object.hasOwn(types,d.type)&&/^cf_[A-Za-z0-9_-]{1,80}$/.test(d.id)): [];
const ordered=arr=>arr.slice().sort((a,b)=>a.order-b.order||a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
const areaName=area=>{const staff=area&&get('staff',area);return area?(staff?staff.name+' ('+staff.code+')':'Assigned area'):'All areas';};
function staffArea(staff){
 const seen=new Set();let p=get('staff',staff);
 while(p&&!seen.has(p.id)){seen.add(p.id);if(p.designation==='Area Manager')return p.id;p=get('staff',p.manager);}
 return '';
}
function recordArea(kind,r={}){
 if(kind==='staff')return r.designation==='Area Manager'?r.id||'':staffArea(r.manager);
 const book=kind==='transactions'&&get('cashbooks',r.book);
 const file=kind==='movements'&&get('files',r.file);
 return staffArea(r.staff||r.staffId||r.nxScopeStaff||book?.staffId||book?.nxScopeStaff||file?.staff||file?.nxScopeStaff)||r.areaId||'';
}
const fields=(kind,area)=>ordered(definitions().filter(d=>d.kind===kind&&!d.archived&&(!d.areaId||d.areaId===area)));
function calc(def,values){
 const a=values?.[def.left],b=values?.[def.right];
 if(typeof a!=='number'||typeof b!=='number'||!Number.isFinite(a)||!Number.isFinite(b))return '';
 const result=def.operator==='+'?a+b:def.operator==='-'?a-b:def.operator==='*'?a*b:def.operator==='/'&&b!==0?a/b:NaN;
 return Number.isFinite(result)?Math.round(result*1e6)/1e6:'';
}
function value(def,record,context){
 const values=record?.nxCustomValues||{};
 if(def.type==='formula'){
  if(def.areaId&&def.areaId!==(role()==='super_admin'?recordArea(def.kind,{...context,...record}):ownArea()))return '';
  return calc(def,values);
 }
 return Object.hasOwn(values,def.id)?values[def.id]:'';
}
function columns(kind){
 const permitted=definitions().filter(d=>d.kind===kind&&!d.archived&&d.showTable&&(role()==='super_admin'||!d.areaId||d.areaId===ownArea()));
 return ordered(permitted).map(d=>({key:'custom:'+d.id,label:d.label+' (Custom'+(role()==='super_admin'&&d.areaId?' · '+areaName(d.areaId):'')+')',read:(r,c)=>value(d,r,c)}));
}
function display(kind,r,context={}){
 const area=role()==='super_admin'?recordArea(kind,{...context,...r}):ownArea();
 const visible=ordered(definitions().filter(d=>d.kind===kind&&(!d.areaId||d.areaId===area||role()==='super_admin'&&Object.hasOwn(r.nxCustomValues||{},d.id))&&(!d.archived||Object.hasOwn(r.nxCustomValues||{},d.id))));
 if(!visible.length)return '';
 return '<details class="nx-custom-profile"><summary>Custom Fields</summary><dl>'+visible.map(d=>'<dt>'+esc(d.label)+(d.archived?' (Archived)':'')+'</dt><dd>'+esc(value(d,r,context)===''?'—':value(d,r,context))+'</dd>').join('')+'</dl></details>';
}
const mounted=new WeakMap();
function fieldControl(def,v){
 const name='nxcf_'+def.id,req=def.required?' required':'',attr=' name="'+esc(name)+'" data-nx-cf="'+esc(def.id)+'"'+req;
 const label=esc(def.label)+(def.type==='currency'?' (Rs.)':def.type==='percent'?' (%)':'')+(def.required?' *':'');
 let input;
 if(def.type==='formula')return '<div class="nx-custom-formula"><label>'+label+'</label><output data-nx-calc="'+esc(def.id)+'">—</output></div>';
 if(def.type==='longText')input='<textarea rows="3" maxlength="1500"'+attr+'>'+esc(v)+'</textarea>';
 else if(def.type==='dropdown'||def.type==='yesNo'){
  const choices=def.type==='yesNo'?['Yes','No']:def.options||[];
  input='<select'+attr+'>'+option('','Select')+choices.map(x=>'<option value="'+esc(x)+'"'+(v===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
 }else{
  const type=numeric.includes(def.type)?'number':def.type==='date'?'date':'text';
  input='<input type="'+type+'"'+attr+' value="'+esc(v)+'"'+(type==='number'?' step="any" min="'+(def.type==='percent'?0:-1e12)+'" max="'+(def.type==='percent'?100:1e12)+'"':type==='text'?' maxlength="250"':'')+'>';
 }
 return '<label class="nx-custom-control">'+label+input+'</label>';
}
function normalized(def,raw){
 if(raw==='')return '';
 if(numeric.includes(def.type)){const n=Number(raw);if(!Number.isFinite(n)||Math.abs(n)>1e12||def.type==='percent'&&(n<0||n>100))throw Error('Invalid '+def.label);return n;}
 return String(raw);
}
function mount(form,kind,record={}){
 if(!form||!kind||!Object.hasOwn(kinds,kind))return;
 const region=document.createElement('fieldset');region.className='nx-custom-form-fields';region.hidden=true;
 const submit=form.querySelector('[type=submit]');if(!submit)return;
 submit.parentElement.before(region);
 const state={kind,record,region,defs:[],values:{...record.nxCustomValues},area:null};
 mounted.set(form,state);
 function readControls(){for(const input of region.querySelectorAll('[data-nx-cf]'))if(!input.disabled){const d=state.defs.find(x=>x.id===input.dataset.nxCf);if(d)state.values[d.id]=normalized(d,input.value);}}
 function currentArea(){
  if(role()!=='super_admin')return ownArea();
  const r={...record};for(const key of ['staff','staffId','manager','designation','book']){const el=form.elements.namedItem(key);if(el?.value)r[key]=el.value;}
  if(!r.staff&&form.elements.customer?.value)r.staff=get('customers',form.elements.customer.value)?.staff;
  return recordArea(kind,r);
 }
 function preview(){const vals={...state.values};for(const el of region.querySelectorAll('[data-nx-cf]')){const d=state.defs.find(x=>x.id===el.dataset.nxCf);try{vals[d.id]=normalized(d,el.value);}catch{vals[d.id]='';}}
  for(const output of region.querySelectorAll('[data-nx-calc]')){const d=state.defs.find(x=>x.id===output.dataset.nxCalc);const v=calc(d,vals);output.textContent=v===''?'—':String(v);}
 }
 function draw(){
  if(!form.isConnected)return;
  const omit=kind==='policies'&&!record.id&&form.elements.premiumCategory?.value&&form.elements.premiumCategory.value!=='first';const area=currentArea();const key=omit?'__omit__':area;if(state.area===key)return;
  try{readControls();}catch{}state.area=key;
  state.defs=omit?[]:fields(kind,area);
  region.hidden=!state.defs.length;
  region.innerHTML='<legend>Custom Fields</legend><div class="grid">'+state.defs.map(d=>fieldControl(d,state.values[d.id]??(record.id?'':d.defaultValue??''))).join('')+'</div>';
  if(submit.disabled)for(const input of region.querySelectorAll('input,select,textarea'))input.disabled=true;
  preview();
 }
 region.addEventListener('input',preview);
 form.addEventListener('change',e=>{if(['staff','staffId','manager','designation','book','customer','premiumCategory'].includes(e.target.name))draw();});
 // Existing forms populate their selectors immediately after opening.
 queueMicrotask(draw);
}
function collect(form,data){
 const state=mounted.get(form);if(!state)return data;
 const result={...state.record.nxCustomValues};
 let any=false;
 for(const el of state.region.querySelectorAll('[data-nx-cf]')){
  delete data[el.name];if(el.disabled)continue;
  const d=state.defs.find(x=>x.id===el.dataset.nxCf);if(!d)continue;
  const v=normalized(d,el.value);if(d.required&&v==='')throw Error('Complete '+d.label);
  if(v!==''||Object.hasOwn(result,d.id)){result[d.id]=v;any=true;}
 }
 if(any){if(Object.keys(result).length>100||new TextEncoder().encode(JSON.stringify(result)).length>(state.kind==='tasks'?4000:10000))throw Error('Custom values are too large. Shorten the entries.');data.nxCustomValues=result;}
 return data;
}
let kindFilter='staff',areaFilter='',showArchived=false;
const allAreas=()=>db.staff.filter(s=>s.designation==='Area Manager'&&!s.deletedAt&&!s.archivedAt);
const areaOptions=()=>option('','All areas (global)')+allAreas().map(s=>option(s.id,s.name+' ('+s.code+')')).join('');
function editor(old){
 if(!canManage(old)){alert('Unauthorized: only Super Admin or the owning Area Manager may manage custom fields.');return;}
 const original=old||{kind:kindFilter,areaId:role()==='super_admin'?areaFilter:ownArea(),type:'text',label:'',required:false,showTable:true,archived:false,options:[],defaultValue:'',order:Math.min(10000,Math.max(0,...definitions().filter(d=>d.kind===kindFilter).map(d=>d.order))+100)};
 modal(old?'Edit Custom Field':'Add Custom Field',
  '<div class="grid"><label>Module / Table<select name="kind" '+(old?'disabled':'')+'>'+Object.entries(kinds).map(([v,n])=>option(v,n)).join('')+'</select></label>'+
  (role()==='super_admin'?'<label>Area<select name="areaId" '+(old?'disabled':'')+'>'+areaOptions()+'</select></label>':'<p>Area: '+esc(areaName(ownArea()))+'</p>')+
  '<label>Field name<input name="label" required maxlength="80"></label><label>Field type<select name="type" '+(old?'disabled':'')+'>'+Object.entries(types).map(([v,n])=>option(v,n)).join('')+'</select></label>'+
  '<label id="nx-cf-options" hidden>Dropdown choices (one per line)<textarea name="options" rows="4"></textarea></label>'+
  '<label id="nx-cf-default">Default value<input name="defaultValue" maxlength="1500"></label>'+
  '<div class="wide" id="nx-cf-formula" hidden><label>First numeric custom field<select name="left"></select></label><label>Calculation<select name="operator">'+[['+','Add'],['-','Subtract'],['*','Multiply'],['/','Divide']].map(([v,n])=>option(v,n)).join('')+'</select></label><label>Second numeric custom field<select name="right"></select></label><p class="muted">Calculated from saved numeric fields; does not change official premium, finance or promotion calculations.</p></div>'+
  '<label>Field order<input type="number" name="order" min="0" max="10000" step="1" required></label>'+
  '<label id="nx-cf-required"><input type="checkbox" name="required"> Required on manual data entry</label>'+
  '<label><input type="checkbox" name="showTable"> Show in tables and reports</label></div><p class="muted">Original system fields are protected. Table, area and type are fixed after creation. Archive fields instead of deleting historical values.</p>',
  async data=>{
   const f=$('#editForm'),kind=old?.kind||f.elements.kind.value,type=old?.type||f.elements.type.value,areaId=old?.areaId??(role()==='super_admin'?f.elements.areaId.value:ownArea());
   const label=data.label.trim();if(!label)throw Error('Enter field name');
   if(definitions().some(d=>d.id!==old?.id&&d.kind===kind&&d.areaId===areaId&&!d.archived&&d.label.toLowerCase()===label.toLowerCase()))throw Error('That field name already exists in this table and area');
   if(!old&&definitions().filter(d=>d.kind===kind&&d.areaId===areaId&&!d.archived).length>=30)throw Error('Use up to 30 active custom fields per table and area');
   const choices=type==='dropdown'?[...new Set(String(data.options||'').split('\n').map(v=>v.trim()).filter(Boolean))]:[];
   if(type==='dropdown'&&(!choices.length||choices.length>30||choices.some(v=>v.length>100)))throw Error('Enter 1–30 choices, maximum 100 characters each');
   if(old?.type==='dropdown'&&old.options.some(v=>!choices.includes(v)))throw Error('Keep existing dropdown choices so old values remain valid');
   const defaultValue=type==='formula'?'':normalized({type,label},String(data.defaultValue||''));
   if(type==='dropdown'&&defaultValue!==''&&!choices.includes(defaultValue)||type==='yesNo'&&defaultValue!==''&&!['Yes','No'].includes(defaultValue))throw Error('Default value must match an available choice');
   const record={id:old?.id||'cf_'+id(),kind,type,areaId,label,order:Number(data.order),required:type!=='formula'&&f.elements.required.checked,showTable:f.elements.showTable.checked,archived:old?.archived||false,options:choices,defaultValue,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
   if(type==='formula')Object.assign(record,{left:data.left,right:data.right,operator:data.operator});
   await window.NexuraRecordSync.saveCustomDefinition(record,old);
   kindFilter=kind;areaFilter=areaId;
   f.dataset.nxCloudConfirmed='true';return true;
  });
 const f=$('#editForm');for(const [k,v] of Object.entries(original)){const el=f.elements.namedItem(k);if(el&&el.type!=='checkbox'&&['string','number'].includes(typeof v))el.value=v;}
 f.elements.options.value=(original.options||[]).join('\n');f.elements.required.checked=original.required;f.elements.showTable.checked=original.showTable;
 const show=()=>{
  const t=f.elements.type.value,k=f.elements.kind.value,a=role()==='super_admin'?f.elements.areaId.value:ownArea(),calc=t==='formula';
  $('#nx-cf-options').hidden=t!=='dropdown';$('#nx-cf-default').hidden=calc;$('#nx-cf-required').hidden=calc;$('#nx-cf-formula').hidden=!calc;
  const choices=definitions().filter(d=>d.kind===k&&numeric.includes(d.type)&&(!d.archived||[original.left,original.right].includes(d.id))&&(!d.areaId||d.areaId===a));
  for(const key of ['left','right']){const ex=f.elements[key],v=ex.value||original[key]||'';ex.innerHTML=option('','Select numeric field')+choices.map(d=>option(d.id,d.label)).join('');ex.value=v;ex.required=calc;}
 };
 f.elements.kind.onchange=show;f.elements.type.onchange=show;if(f.elements.areaId)f.elements.areaId.onchange=show;show();
}
async function changeDef(d,patch){
 if(!canManage(d))return;
 try{await window.NexuraRecordSync.saveCustomDefinition({...d,...patch,updatedAt:new Date().toISOString()},d);nxShowSuccess('Custom field settings saved to D1.');render();}catch(e){alert(e.message);}
}
function renderDesigner(){
 const host=$('#nx-custom-field-designer');if(!host)return;
 if(!canManage()){host.textContent='Unauthorized. Custom field design requires Area Manager or Super Admin.';return;}
 if(role()!=='super_admin')areaFilter=ownArea();
 host.innerHTML='<div class="row"><button type="button" class="primary" id="nx-cf-add">+ Add Custom Field</button></div><p>Custom fields appear on the selected data-entry form and, when enabled, in its table and reports. Existing system fields and historical values are protected.</p><div class="grid"><label>Module / Table<select id="nx-cf-kind">'+Object.entries(kinds).map(([k,n])=>option(k,n)).join('')+'</select></label>'+
 (role()==='super_admin'?'<label>Area<select id="nx-cf-area">'+areaOptions()+'</select></label>':'<p>Area: '+esc(areaName(ownArea()))+'</p>')+
 '<label><input type="checkbox" id="nx-cf-archived" '+(showArchived?'checked':'')+'> Show archived fields</label></div><div id="nx-cf-list"></div>';
 const kind=$('#nx-cf-kind');kind.value=kindFilter;kind.onchange=()=>{kindFilter=kind.value;renderDesigner();};
 const area=$('#nx-cf-area');if(area){area.value=areaFilter;area.onchange=()=>{areaFilter=area.value;renderDesigner();};}
 $('#nx-cf-archived').onchange=e=>{showArchived=e.target.checked;renderDesigner();};
 $('#nx-cf-add').onclick=()=>editor();
 const list=ordered(definitions().filter(d=>d.kind===kindFilter&&(role()==='super_admin'?d.areaId===areaFilter:!d.areaId||d.areaId===areaFilter)&&(showArchived||!d.archived)));
 const root=$('#nx-cf-list');
 if(!list.length){root.innerHTML='<p class="muted">No custom fields in this table and area yet.</p>';return;}
 root.innerHTML=table(['Field','Type','Area','Order','Required','Tables / Reports','State','Actions'],list,d=>'<tr draggable="'+canManage(d)+'" data-cf-row="'+esc(d.id)+'"><td>'+esc(d.label)+'</td><td>'+esc(types[d.type])+'</td><td>'+esc(areaName(d.areaId))+'</td><td>'+d.order+'</td><td>'+(d.required?'Yes':'No')+'</td><td>'+(d.showTable?'Shown':'Hidden')+'</td><td>'+(d.archived?'Archived':'Active')+'</td><td>'+(canManage(d)?'<button type="button" class="secondary small" data-cf-edit="'+esc(d.id)+'">Edit</button> <button type="button" class="secondary small" data-cf-archive="'+esc(d.id)+'">'+(d.archived?'Restore':'Archive')+'</button>':'Read-only')+'</td></tr>');
 const find=key=>list.find(d=>d.id===key);
 root.querySelectorAll('[data-cf-edit]').forEach(b=>b.onclick=()=>editor(find(b.dataset.cfEdit)));
 root.querySelectorAll('[data-cf-archive]').forEach(b=>b.onclick=()=>{const d=find(b.dataset.cfArchive);if(confirm(d.archived?'Restore this field?':'Archive this field? Saved historical values will be retained.'))changeDef(d,{archived:!d.archived});});
 // Drag onto a row to place before it; keyboard/mobile users can edit Field order directly.
 root.querySelectorAll('[data-cf-row]').forEach(row=>{
  row.ondragstart=e=>{const d=find(row.dataset.cfRow);if(!canManage(d)){e.preventDefault();return;}e.dataTransfer.setData('text/plain',d.id);};
  row.ondragover=e=>e.preventDefault();
  row.ondrop=e=>{e.preventDefault();const d=find(e.dataTransfer.getData('text/plain')),target=find(row.dataset.cfRow);if(!d||!target||d.id===target.id||d.areaId!==target.areaId||!canManage(d))return;
   const same=list.filter(x=>x.id!==d.id&&x.areaId===d.areaId),i=same.findIndex(x=>x.id===target.id),lo=i>0?same[i-1].order:-1,hi=target.order;
   if(hi-lo<=1){alert('Edit Field order to leave space between these positions.');return;}changeDef(d,{order:Math.floor((lo+hi)/2)});
  };
 });
}
window.NexuraCustomFields=Object.freeze({columns,display,mount,collect,renderDesigner,calc,recordArea});
})();
