/* Shared dirty-form protection for Escape and intentional dismissals. */
(function(root){
'use strict';
function signature(scope){
 return JSON.stringify([...scope.querySelectorAll('input,select,textarea')].filter(el=>!el.readOnly&&!el.closest?.('.nx-record-picker')&&el.type!=='button'&&el.type!=='submit'&&el.type!=='reset').map(el=>{
  let value=el.value;
  if(el.type==='checkbox'||el.type==='radio')value=[el.value,el.checked];
  else if(el.type==='file')value=[...(el.files||[])].map(f=>[f.name,f.size,f.lastModified]);
  else if(el.multiple)value=[...el.selectedOptions].map(o=>o.value);
  return [el.name||el.id||'',el.type,value];
 }));
}
function state(){
 const initial=new WeakMap(),inFlight=new WeakSet();
 return {
  track(scope){if(scope&&!initial.has(scope))initial.set(scope,signature(scope));},
  clean(scope){if(scope)initial.set(scope,signature(scope));},
  dirty(scope){return !!scope&&initial.has(scope)&&initial.get(scope)!==signature(scope);},
  saving(scope,value){if(value)inFlight.add(scope);else inFlight.delete(scope);},
  busy(scope){return !!scope&&inFlight.has(scope);}
 };
}
if(typeof module!=='undefined'&&module.exports){module.exports={signature,state};return;}
const doc=root.document,tracker=state();
let prompt=null;
function cancelPrompt(){if(prompt){prompt.close();prompt.remove();prompt=null;}}
function track(scope){if(scope)queueMicrotask(()=>{if(scope.isConnected)tracker.track(scope);});}
function request(scope,discard,save){
 if(tracker.busy(scope)){root.alert('Save in progress. Please wait.');return false;}
 if(!tracker.dirty(scope)){discard();return true;}
 if(prompt?.open)return false;
 prompt=doc.createElement('dialog');prompt.className='nx-unsaved-dialog';prompt.setAttribute('aria-labelledby','nx-unsaved-title');
 prompt.innerHTML='<h2 id="nx-unsaved-title">Unsaved changes</h2><p>Your entered data has not been saved. Save it before closing, or discard your changes.</p><div class="row start"><button type="button" class="primary" data-unsaved="save">Save &amp; Close</button><button type="button" class="danger" data-unsaved="discard">Discard changes</button><button type="button" class="secondary" data-unsaved="keep">Keep editing</button></div>';
 doc.body.append(prompt);
 const current=prompt,finish=()=>{current.close();current.remove();if(prompt===current)prompt=null;};
 const saveButton=current.querySelector('[data-unsaved=save]');
 saveButton.hidden=typeof save!=='function';
 saveButton.onclick=()=>{finish();save?.();};
 current.querySelector('[data-unsaved=discard]').onclick=()=>{finish();tracker.clean(scope);discard();};
 current.querySelector('[data-unsaved=keep]').onclick=finish;
 current.addEventListener('cancel',e=>{e.preventDefault();finish();});
 current.showModal();current.querySelector('[data-unsaved=keep]').focus();
 return false;
}
function saveForm(form){
 const button=form?.querySelector('[type=submit]:not([hidden])');
 if(form?.requestSubmit&&button&&!button.disabled)return ()=>form.requestSubmit(button);
 return null;
}
function modalForm(){return doc.querySelector('#modal:not(.hidden) #editForm:not([data-no-save-shortcut])');}
const trackedSelector='#editForm:not([data-no-save-shortcut]), #nx-account-profile form, [data-nx-guard]';
root.NexuraWorkPerf.observeAdded(doc.body,node=>root.NexuraWorkPerf.matchesWithin(node,trackedSelector,track));
doc.addEventListener('focusin',e=>{const el=e.target.closest?.('#editForm,#nx-account-profile form,[data-nx-guard]');if(el)track(el);});
doc.addEventListener('click',e=>{
 const button=e.target.closest?.('#modal #closeModal,#modal #closeTaskView');
 if(!button||doc.body.classList.contains('nx-session-locked'))return;
 const form=modalForm();
 if(!tracker.dirty(form)&&!tracker.busy(form))return;
 e.preventDefault();e.stopImmediatePropagation();
 request(form,()=>button.click(),saveForm(form));
},true);
function closeModal(){const button=doc.querySelector('#modal:not(.hidden) #closeModal');if(button){button.click();return true;}return false;}
function escape(event){
 if(event.defaultPrevented||event.isComposing||event.repeat||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||event.key!=='Escape'||doc.body.classList.contains('nx-session-locked'))return;
 // Native dialogs have their own cancel handling; do not close underlying screens.
 if(doc.querySelector('dialog[open]')||event.target.closest?.('.nx-record-picker')?.querySelector('.nx-record-results:not([hidden])'))return;
 if(closeModal()){event.preventDefault();event.stopImmediatePropagation();return;}
 const panel=[...doc.querySelectorAll('#nx-team-review:not([hidden]),#nx-review:not([hidden]),#nx-verification:not([hidden])')].at(-1);
 if(panel){panel.hidden=true;event.preventDefault();event.stopImmediatePropagation();return;}
 const inline=doc.querySelector('[data-nx-guard]');
 if(inline&&inline.offsetParent!==null){
  const closer=()=>{if(inline.matches('form')){inline.reset();tracker.clean(inline);}else if(typeof subtab!=='undefined'){subtab='';render();}else inline.querySelector('form')?.reset();};
  const button=inline.querySelector('[data-nx-inline-save]');
  request(inline,closer,button?()=>button.click():inline.matches('form')?saveForm(inline):null);
  event.preventDefault();event.stopImmediatePropagation();return;
 }
 const details=event.target.closest?.('details[open]')||doc.querySelector('.nx-report-menu[open],.nx-module-actions[open]');
 if(details){details.open=false;event.preventDefault();event.stopImmediatePropagation();return;}
 if(typeof subtab!=='undefined'&&subtab){subtab='';render();event.preventDefault();event.stopImmediatePropagation();}
 else if(typeof tab!=='undefined'&&tab!==null&&!['viewer','unlinked'].includes(doc.body.dataset.nxRole)){tab=null;render();event.preventDefault();event.stopImmediatePropagation();}
}
doc.addEventListener('keydown',escape,true);
root.addEventListener('beforeunload',e=>{
 const forms=[modalForm(),doc.querySelector('#nx-account-profile[open] form'),doc.querySelector('[data-nx-guard]')];
 if(forms.some(f=>tracker.dirty(f)&&!tracker.busy(f))){e.preventDefault();e.returnValue='';}
});
root.NexuraWorkspaceGuard=Object.freeze({...tracker,track,request,saveForm,modalForm,closeModal,cancelPrompt});
})(typeof window!=='undefined'?window:globalThis);
