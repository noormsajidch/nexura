(() => {
 'use strict';
 const labels={'cash':'Cash','bank':'Bank','wallet':'Digital Wallet'};
 const accountType=book=>labels[book.accountType]||labels.cash;
 function ledger(book,transactions){
  let balance=Math.round((Number(book.opening)||0)*100);
  return transactions.filter(tx=>tx.book===book.id&&!tx.deletedAt).slice()
   .sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||
    String(a.createdAt||'').localeCompare(String(b.createdAt||'')))
   .map(record=>{
    balance+=(record.type==='Credit'?1:-1)*Math.round((Number(record.amount)||0)*100);
    return {record,balance:balance/100};
   });
 }
 function render(host){
  const scope=db.cashbooks.filter(book=>!book.deletedAt);
  host.innerHTML='<form class="panel row start nx-office-range">'+field('from','From date','date')+
   field('to','Through date','date')+'<button type="submit" class="secondary">Apply Dates</button></form>'+
   '<div id="nx-finance-summary"></div><div id="nx-finance-report"></div>';
  const form=host.querySelector('form'),summary=host.querySelector('#nx-finance-summary'),report=host.querySelector('#nx-finance-report');
  const show=()=>{
   const from=form.elements.from.value,to=form.elements.to.value;
   if(from&&to&&from>to){form.elements.to.setCustomValidity('Through date must be on or after From date.');form.reportValidity();return;}
   const totals={income:0,expenses:0,balance:0,pending:0};
   const rows=scope.map(book=>{
    let income=0,expenses=0;
    for(const tx of db.transactions){
     if(tx.deletedAt||tx.transferId||tx.book!==book.id||(from&&tx.date<from)||(to&&tx.date>to))continue;
     const amount=Math.round((Number(tx.amount)||0)*100);
     if(tx.type==='Credit')income+=amount;
     if(tx.type==='Debit')expenses+=amount;
    }
    const balance=Math.round(bookBalance(book.id)*100);
    totals.income+=income;totals.expenses+=expenses;totals.balance+=balance;
    totals.pending+=Math.max(0,-balance);
    return [book.name,accountType(book),money(income/100),money(expenses/100),money(balance/100)];
   });
   const cards=[['Income',totals.income],['Expenses',totals.expenses],['Current Balance',totals.balance],['Pending Debit Balances',totals.pending]];
   summary.innerHTML='<div class="stats">'+cards.map(([label,value])=>'<div class="stat"><span>'+esc(label)+'</span><strong>'+esc(money(value/100))+'</strong></div>').join('')+
    '</div><p class="muted">Income and expenses use the selected dates and exclude transfers. Balances are current.</p>';
   report.innerHTML=table(['Account','Account Type','Income','Expenses','Current Balance'],rows,row=>
    '<tr>'+row.map(value=>'<td dir="auto">'+esc(value)+'</td>').join('')+'</tr>');
   report.querySelector('table').dataset.reportTitle='Finance Overview';
  };
  form.elements.to.value=now();
  form.oninput=()=>form.elements.to.setCustomValidity('');
  form.onsubmit=event=>{event.preventDefault();show();};
  show();
 }
 function reconcile(host){
  const books=db.cashbooks.filter(book=>!book.deletedAt);
  host.innerHTML='<div class="panel">'+select('reconcileAccount','Account',option('','Select account')+
   books.map(book=>option(book.id,book.name)).join(''))+field('statementBalance','Statement balance (Rs.)','number','step="0.01"')+
   '<p class="muted">Compare the statement balance with the opening balance and reconciled transactions. Mark transactions as reconciled from the cashbook.</p><div id="nx-reconcile-result" aria-live="polite"></div></div>';
  const account=host.querySelector('[name=reconcileAccount]'),statement=host.querySelector('[name=statementBalance]');
  const result=host.querySelector('#nx-reconcile-result');
  const show=()=>{
   const book=books.find(value=>value.id===account.value);
   if(!book){result.replaceChildren();return;}
   const verified=ledger(book,db.transactions.filter(tx=>tx.reconciled==='yes')).at(-1)?.balance??(Number(book.opening)||0);
   const hasStatement=statement.value!==''&&Number.isFinite(statement.valueAsNumber);
   const difference=hasStatement?Math.round(statement.valueAsNumber*100)-Math.round(verified*100):null;
   const rows=[['Current Balance',money(bookBalance(book.id))],['Reconciled Balance',money(verified)]];
   if(difference!==null)rows.push(['Difference (statement less reconciled)',money(difference/100)]);
   result.innerHTML='<dl>'+rows.map(([label,value])=>'<div class="row start"><dt>'+esc(nxAppText(label))+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
  };
  account.onchange=show;
  statement.oninput=show;
  if(books.length===1)account.value=books[0].id;
  show();
 }
 function voucher(record){
  const person=record.personName||(record.personType==='Customer'?clientName(record.personId):staffName(record.personId));
  const title=record.type==='Credit'?'Receipt Voucher':'Payment Voucher';
  pdf(title,['Date','Account','Reference','Person','Category','Amount','Notes'],[[
   record.date,get('cashbooks',record.book)?.name||'',record.reference||'',person,record.category||'',money(record.amount),record.note||''
  ]],{orientation:'portrait'});
 }
 window.NexuraFinance=Object.freeze({render,ledger,accountType,reconcile,voucher});
})();
