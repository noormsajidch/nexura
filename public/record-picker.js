(() => {
  'use strict';

  const recordFields = [
    'staff', 'customer', 'manager', 'representative', 'senior', 'book', 'from',
    'to', 'personId', 'policyId', 'recordId', 'targetId', 'proposalId',
    'proposalA', 'proposalB', 'paymentId'
  ];
  const selector = [
    ...recordFields.map(name => `select[name="${name}"]`),
    'select#customerRep', 'select#nxv-staff', 'select#nx-criterion', 'select[data-record-picker]'
  ].join(',');
  const installed = new WeakSet();
  let nextId = 0;
  let opened=null;
  document.addEventListener('pointerdown',event=>{
    if(opened&&!opened.picker.contains(event.target))opened.close();
  },true);

  function enhance(select) {
    if (installed.has(select) || select.multiple || select.size > 1) return;
    installed.add(select);

    const picker = document.createElement('div');
    picker.className = 'nx-record-picker';
    const input = document.createElement('input');
    const list = document.createElement('div');
    const status = document.createElement('p');
    const label = select.previousElementSibling?.matches('label') ? select.previousElementSibling : select.labels[0];
    input.id = 'nx-record-input-' + ++nextId;
    input.type = 'text';
    input.setAttribute("data-nx-picker-input","");
    input.autocomplete = 'off';
    input.dir = 'auto';
    input.placeholder = 'Search records';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-label', select.getAttribute('aria-label') || label?.textContent.trim() || 'Search records');
    if (label) label.htmlFor = input.id;
    list.id = input.id + '-results';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Matching records');
    input.setAttribute('aria-controls', list.id);
    status.setAttribute('role', 'status');
    const popup = document.createElement('div');
    popup.className = 'nx-record-results';
    popup.append(list, status);
    picker.append(input, popup);
    select.before(picker);
    select.hidden = true;
    select.tabIndex = -1;

    let choices = [];
    let active = -1, cachedOptions=null, touching=false;
    const selectedLabel = () => select.value ? select.selectedOptions[0]?.textContent.trim() || '' : '';
    function close() {
      popup.hidden = true;
      if(opened?.picker===picker)opened=null;
      input.value = selectedLabel();
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function choose(option) {
      const previous = select.value;
      select.value = option.value;
      input.removeAttribute('aria-invalid');
      close();
      if (select.value !== previous) {
        select.dispatchEvent(new Event('input', {bubbles:true}));
        select.dispatchEvent(new Event('change', {bubbles:true}));
      }
    }
    function setActive(index) {
      list.children[active]?.classList.remove('active');
      active = index;
      const item = list.children[index];
      if (!item) return;
      item.classList.add('active');
      input.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({block:'nearest'});
    }
    function show() {
      const terms = input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      if(!cachedOptions)cachedOptions=[...select.options].filter(option=>!option.disabled&&!option.hidden&&
        !option.closest('optgroup')?.disabled&&(option.value||!select.required))
        .map(option=>({option,search:[option.textContent,option.value,option.dataset.search].join(' ').toLocaleLowerCase()}));
      const matches=cachedOptions.filter(({search})=>terms.every(term=>search.includes(term))).map(({option})=>option);
      choices = matches.slice(0, 60);
      active = -1;
      input.removeAttribute('aria-activedescendant');
      list.replaceChildren(...choices.map((option, index) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.tabIndex = -1;
        item.id = list.id + '-' + index;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(select.selectedIndex === option.index));
        item.dir = 'auto';
        item.textContent = option.textContent.trim() || 'Clear selection';
        item.addEventListener('pointerdown', event => {if(event.pointerType==='mouse'||event.pointerType==='pen')event.preventDefault();});
        item.onclick = () => choose(option);
        return item;
      }));
      status.textContent = !matches.length ? 'No matching records' : matches.length > choices.length ? 'Type to narrow the results.' : '';
      status.hidden = !status.textContent;
      if(opened&&opened.picker!==picker)opened.close();
      opened={picker,close};
      popup.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function open() {
      if (!popup.hidden) return;
      input.value = '';
      show();
    }

    input.addEventListener('focus', open);
    input.addEventListener('click', open);
    input.addEventListener('input', show);
    popup.addEventListener('pointerdown',()=>{touching=true;});
    popup.addEventListener('pointerup',()=>setTimeout(()=>{touching=false;},0));
    popup.addEventListener('pointercancel',()=>{touching=false;});
    picker.addEventListener('focusout', event => { if (!touching&&!picker.contains(event.relatedTarget)) close(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !popup.hidden) {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
        if (choices.length) setActive(active < 0 && event.key === 'ArrowUp'
          ? choices.length - 1 : (active + choices.length + (event.key === 'ArrowDown' ? 1 : -1)) % choices.length);
      } else if (event.key === 'Enter' && !popup.hidden) {
        event.preventDefault();
        if (active >= 0 || choices.length === 1) choose(choices[active >= 0 ? active : 0]);
      }
    });
    select.addEventListener('change', close);
    select.addEventListener('invalid', event => {
      if (!picker.getClientRects().length) return;
      event.preventDefault();
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      status.hidden = false;
      status.textContent = 'Select a record to continue.';
    });
    function sync() {
      cachedOptions=null;
      input.disabled = select.disabled;
      input.setAttribute('aria-required', String(select.required));
      if (popup.hidden || input.disabled) close();
      else show();
    }
    close();
    sync();
    new MutationObserver(sync).observe(select, {
      childList:true, subtree:true, characterData:true, attributes:true,
      attributeFilter:['disabled','hidden','required','selected']
    });
    select.form?.addEventListener('reset', () => queueMicrotask(close));
  }

  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) enhance(node);
    node.querySelectorAll(selector).forEach(enhance);
  }
  scan(document.body);
  new MutationObserver(changes => {
    for (const change of changes) change.addedNodes.forEach(scan);
  }).observe(document.body, {childList:true, subtree:true});
})();
