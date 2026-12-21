(() => {
 'use strict';
 const visible=button=>!button.disabled&&!button.closest('[hidden],.hidden,details:not([open])')&&button.getClientRects().length>0;
 const createSelector=[
  '[data-create-record]','[data-office-command="create"]','[data-office-command="schedule"]','[data-open-task=""]','[data-open-staff=""]','[data-open-customer=""]','[data-open-file=""]',
  '#customerAddButton','#addBook','#credit','#transfer','#directPolicy','#nx-profile-list-add',
  '#nx-ref-add','#newPerformance','#newCriterion','#profilePerformance','#nx-linked-file',
  '[data-office-action="new-dispatch"]','[data-office-action="new-list"]','[data-office-action="new-row"]'
 ].join(',');
 document.addEventListener('keydown',event=>{
  const key=event.key;
  if((key!=='F2'&&key!=='F8'&&key!=='Escape')||event.defaultPrevented||event.repeat||event.isComposing
   ||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey
   ||document.body.classList.contains('nx-session-locked')||document.querySelector('dialog[open]'))return;
  const openModal=document.querySelector('#modal:not(.hidden)');
  if(key==='Escape'){
   if(!openModal?.querySelector('form'))return;
   const close=openModal.querySelector('#closeModal');
   if(!close||!visible(close))return;
   event.preventDefault();
   close.click();
  }else if(key==='F8'){
   const form=openModal?.querySelector('form#editForm:not([data-no-save-shortcut])');
   const submit=form?.querySelector('[type=submit]');
   if(!submit||!visible(submit))return;
   event.preventDefault();
   form.requestSubmit(submit);
  }else{
   if(openModal?.querySelector('form'))return;
   const scope=openModal||document.getElementById('app');
   const buttons=[...scope.querySelectorAll(createSelector)].filter(visible);
   const button=tile===3&&selectedBook?buttons.find(node=>node.id==='credit')||buttons[0]:buttons[0];
   const primary=button||[...scope.querySelectorAll('button')].find(node=>
    visible(node)&&/^\+?\s*(?:Add|New|Create) (?:Transaction|Diary|Task|Staff|Customer|Client|File|List|Record|Reference|Dispatch|Proposal)\b/i.test(node.textContent.trim()));
   if(!primary)return;
   event.preventDefault();
   primary.click();
  }
 });
})();
