const nxOfficeTimezone = 'Asia/Karachi';
const nxOfficeDayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: nxOfficeTimezone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const nxOfficeTimeFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: nxOfficeTimezone, hour: '2-digit', minute: '2-digit', hour12: true
});
function nxOfficeDay(value = new Date()) {
  const [day, month, year] = nxOfficeDayFormat.format(value).split('/');
  return [year, month, day].join('-');
}
function nxClock(hour, minute) {
  return String(Number(hour) % 12 || 12).padStart(2, '0') + ':' + minute + (Number(hour) < 12 ? ' AM' : ' PM');
}
function nxDateDisplay(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return nxOfficeDayFormat.format(value) + ' | ' + nxOfficeTimeFormat.format(value);
  }
  return String(value ?? '').replace(/(?<![\w+/-])(\d{4})-(\d{2})-(\d{2})(?:(?:T| \| | )(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?(?: ([AP]M))?)?(?![\w/-])/g,
    (match, year, month, day, hour, minute, zone, period) => {
      if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) return match;
      const date = [day, month, year].join('/');
      if (!hour) return date;
      if (Number(hour) > 23 || Number(minute) > 59) return match;
      if (zone) return nxDateDisplay(new Date(match)) || match;
      return date + ' | ' + (period ? hour + ':' + minute + ' ' + period : nxClock(hour, minute));
    });
}
function nxReportDisplay(value, header) {
  const text = String(value ?? '');
  if (/\bnotes?\b/i.test(header)) return /^\s*(?:N\/A|—|–|-)?\s*$/i.test(text) ? '' : text;
  if (!/date|time/i.test(header)&&/\b(?:number|code|id|phone|whatsapp|reference)\b/i.test(header)) return text;
  if (/\btime\b/i.test(header)) {
    const clock = text.match(/^(\d{1,2}):(\d{2})(?:\s*([ap]m))?$/i);
    if (clock) return clock[3] ? clock[1].padStart(2, '0') + ':' + clock[2] + ' ' + clock[3].toUpperCase() : nxClock(clock[1], clock[2]);
  }
  return nxDateDisplay(text);
}
function nxDisplaySortKey(value) {
  return String(value).replace(/^(\d{2})\/?(\d{2})\/?(\d{4})(?: \| (\d{2}):(\d{2}) (AM|PM))?$/i, (_, day, month, year, hour, minute, period) =>
    year + '-' + month + '-' + day + (hour ? 'T' + String(Number(hour) % 12 + (period.toUpperCase() === 'PM' ? 12 : 0)).padStart(2, '0') + ':' + minute : ''));
}
(() => {
  const calendarControl='input[type=date],input[type=datetime-local],input[type=time]';
  const previews=new WeakMap();
  function updatePreview(control) {
    if (control.closest('form')?.querySelector('#nx-dispatch-date-preview')&&control.name==='date') return;
    let preview=previews.get(control);
    if (!preview) {
      preview=document.createElement('small');
      preview.className='nx-date-preview';
      control.after(preview);
      previews.set(control,preview);
    }
    preview.textContent=nxReportDisplay(control.value,control.type==='time'?'Time':'Date');
    preview.hidden=!control.value;
  }
  function inspect(root) {
    if (root.nodeType===Node.ELEMENT_NODE) {
      if (root.matches(calendarControl)) updatePreview(root);
      for (const control of root.querySelectorAll(calendarControl)) updatePreview(control);
    }
    format(root);
  }
  document.addEventListener('input',event=>{
    if(event.target.matches(calendarControl))updatePreview(event.target);
  });

  const excluded = 'script,style,textarea,input,option,[contenteditable],.nx-raw-text,.nx-record-picker';
  function format(root) {
    if (root.nodeType === Node.TEXT_NODE) {
      const parent = root.parentElement;
      if (parent && !parent.closest(excluded)) {
        const cell = parent.closest('td');
        const heading = cell?.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent || '';
        const value = nxReportDisplay(root.data, heading);
        if (value !== root.data) root.data = value;
      }
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE || root.closest(excluded)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) format(walker.currentNode);
  }
  inspect(document.body);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'characterData') format(change.target);
      else for (const node of change.addedNodes) inspect(node);
    }
  }).observe(document.body, {childList:true, subtree:true, characterData:true});
})();
