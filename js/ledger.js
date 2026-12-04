// Cash, payables, and purchases ledger.

const CASH_LEDGER_COURT_ITEM_IDS = new Set([
  'court3',
  'drillhub',
  'walkin',
  'rental',
  'ptmPickleball'
]);
let cashLedgerInitialized = false;
const cashLedgerSelectedDates = new Set();

function createCashLedgerId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getCashLedgerPeriod() {
  const timeframe = document.getElementById('cash-ledger-timeframe').value;
  if (timeframe === 'dates') {
    const dates = Array.from(cashLedgerSelectedDates).sort();
    return dates.length ? { dates, label: dates.map(fmtDate).join(', ') } : null;
  }

  if (timeframe === 'weekly') {
    const selected = document.getElementById('cash-ledger-week-date').value;
    if (!isDateKey(selected)) return null;
    const dates = getWeeklyDates(getWeeklyMonday(selected));
    return { dates, label: `${fmtDate(dates[0])} – ${fmtDate(dates[6])}` };
  }

  const month = document.getElementById('cash-ledger-month').value;
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  if (monthNumber < 1 || monthNumber > 12) return null;
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const dates = Array.from({ length: lastDay }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, '0')}`
  );
  return {
    dates,
    label: new Date(year, monthNumber - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    })
  };
}

function updateCashLedgerTimeframe() {
  const timeframe = document.getElementById('cash-ledger-timeframe').value;
  document.getElementById('cash-ledger-date-picker').hidden = timeframe !== 'dates';
  document.getElementById('cash-ledger-week-field').hidden = timeframe !== 'weekly';
  document.getElementById('cash-ledger-month-field').hidden = timeframe !== 'monthly';
  renderCashLedger();
}

function updateCashLedgerPayablesFilter() {
  const range = document.getElementById('cash-ledger-payables-range').value;
  document.getElementById('cash-ledger-payables-month-field').hidden = range !== 'monthly';
  renderCashLedger();
}

function addCashLedgerDate() {
  const input = document.getElementById('cash-ledger-date');
  if (!isDateKey(input.value)) {
    input.focus();
    showToast('Choose a valid date before adding it.');
    return;
  }
  if (cashLedgerSelectedDates.has(input.value)) {
    showToast('That date is already selected.');
    return;
  }
  cashLedgerSelectedDates.add(input.value);
  input.value = '';
  renderCashLedger();
}

function removeCashLedgerDate(date) {
  cashLedgerSelectedDates.delete(date);
  renderCashLedger();
}

function renderCashLedgerSelectedDates() {
  const wrap = document.getElementById('cash-ledger-selected-dates');
  if (!wrap) return;
  const dates = Array.from(cashLedgerSelectedDates).sort();
  wrap.innerHTML = dates.length
    ? dates.map(date => `
      <span class="cash-ledger-date-chip">
        <span>${esc(fmtDate(date))}</span>
        <button type="button" aria-label="Remove ${esc(fmtDate(date))}" onclick="removeCashLedgerDate('${date}')">×</button>
      </span>
    `).join('')
    : '<span class="cash-ledger-empty">No dates selected.</span>';
}

function getCashLedgerTotals(period) {
  const dateSet = new Set(period ? period.dates : []);
  const inPeriod = date => dateSet.has(date);
  const storeSales = money(state.txns
    .filter(txn => inPeriod(txn.date))
    .reduce((sum, txn) => {
      const itemTotal = (txn.items || []).reduce((itemSum, item) => {
        const lineTotal = item.lineTotal === undefined
          ? (Number(item.price) || 0) * (Number(item.qty) || 0)
          : Number(item.lineTotal) || 0;
        return itemSum + Math.max(0, lineTotal);
      }, 0);
      return sum + Math.max(0, itemTotal || Number(txn.subtotal) || Number(txn.total) || 0);
    }, 0));
  let storeCash = 0;
  let courtCash = 0;

  state.txns.forEach(txn => {
    if (txn.type === 'Cash' && inPeriod(txn.date)) {
      storeCash += Number(txn.total) || 0;
    }
  });
  state.payments.forEach(payment => {
    if (inPeriod(payment.paidDate)) storeCash += Number(payment.amount) || 0;
  });
  state.deposits.forEach(deposit => {
    if (inPeriod(deposit.date)) storeCash += Number(deposit.amount) || 0;
  });
  state.depositReturns.forEach(record => {
    if (inPeriod(record.date)) storeCash -= Number(record.amount) || 0;
  });

  state.courtSales.forEach(sale => {
    if (CASH_LEDGER_COURT_ITEM_IDS.has(String(sale.itemId)) &&
        sale.type === 'Cash' && inPeriod(sale.date)) {
      courtCash += Math.max(0, money(
        (Number(sale.total) || 0) - (Number(sale.depositDeducted) || 0)
      ));
    }
    if (CASH_LEDGER_COURT_ITEM_IDS.has(String(sale.itemId)) && sale.type === 'Utang') {
      (sale.payments || []).forEach(payment => {
        if (inPeriod(payment.paidDate)) courtCash += Number(payment.amount) || 0;
      });
    }
  });

  const entries = state.cashLedgerEntries.filter(entry => inPeriod(entry.date));
  const payables = state.payables;
  const activePayablesTotal = money(state.payables
    .filter(payable => !payable.paid)
    .reduce((sum, payable) => sum + (Number(payable.amount) || 0), 0));
  const adjustments = state.cashAdjustments.filter(adjustment => inPeriod(adjustment.date));

  entries.forEach(entry => {
    if (entry.source === 'Court') courtCash -= Number(entry.amount) || 0;
    else storeCash -= Number(entry.amount) || 0;
  });
  payables.forEach(payable => {
    if (!payable.paid || !inPeriod(payable.paidDate)) return;
    if (payable.source === 'Court') courtCash -= Number(payable.amount) || 0;
    else storeCash -= Number(payable.amount) || 0;
  });
  adjustments.forEach(adjustment => {
    if (adjustment.source === 'Court') courtCash += Number(adjustment.amount) || 0;
    else storeCash += Number(adjustment.amount) || 0;
  });

  const purchasedOrders = money(entries
    .filter(entry => entry.category === 'restock')
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0));
  const expenses = money(entries
    .filter(entry => entry.category === 'expense')
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0));
  storeCash = money(storeCash);
  courtCash = money(courtCash);
  const combinedCash = money(storeCash + courtCash);

  return {
    storeCash,
    courtCash,
    combinedCash,
    storeSales,
    activePayables: activePayablesTotal,
    purchasedOrders,
    expenses,
    entryTotal: money(purchasedOrders + expenses),
    entries,
    payables,
    adjustments
  };
}

function renderCashLedger() {
  if (!cashLedgerInitialized) initializeCashLedger();
  renderCashLedgerSelectedDates();
  const period = getCashLedgerPeriod();
  const periodLabel = document.getElementById('cash-ledger-period-label');
  if (!period) {
    periodLabel.textContent = document.getElementById('cash-ledger-timeframe').value === 'dates'
      ? 'Add one or more dates to see cash and ledger totals.'
      : 'Choose a valid date or month to see totals.';
  } else {
    periodLabel.textContent = document.getElementById('cash-ledger-timeframe').value === 'dates'
      ? `${period.dates.length} selected date${period.dates.length === 1 ? '' : 's'} · ${period.label}`
      : period.label;
  }

  const totals = getCashLedgerTotals(period);
  document.getElementById('cash-ledger-store-cash').textContent = peso(totals.storeCash);
  document.getElementById('cash-ledger-court-cash').textContent = peso(totals.courtCash);
  document.getElementById('cash-ledger-combined-cash').textContent = peso(totals.combinedCash);
  document.getElementById('cash-ledger-store-sales').textContent = peso(totals.storeSales);
  document.getElementById('cash-ledger-active-payables-total').textContent = peso(totals.activePayables);
  document.getElementById('cash-ledger-restock-total').textContent = peso(totals.purchasedOrders);
  document.getElementById('cash-ledger-expense-total').textContent = peso(totals.expenses);
  document.getElementById('cash-ledger-entry-total').textContent = peso(totals.entryTotal);
  renderCashLedgerPayables(totals.payables);
  renderCashLedgerEntries(totals.entries);
  renderCashLedgerAdjustments(totals.adjustments);
}

function renderCashLedgerPayables(payables) {
  const range = document.getElementById('cash-ledger-payables-range').value;
  const month = document.getElementById('cash-ledger-payables-month').value;
  const validMonth = /^\d{4}-\d{2}$/.test(month);
  const matchesMonth = date => typeof date === 'string' && date.slice(0, 7) === month;
  const filteredPayables = range === 'monthly'
    ? (validMonth
      ? payables.filter(payable => matchesMonth(payable.paid ? payable.paidDate || payable.date : payable.date))
      : [])
    : payables;
  const active = filteredPayables.filter(payable => !payable.paid);
  const paid = filteredPayables.filter(payable => payable.paid);
  const activeEmptyMessage = range === 'monthly' && !validMonth
    ? 'Choose a month to filter payables.'
    : 'No active payables for this selection.';
  const paidEmptyMessage = range === 'monthly' && !validMonth
    ? 'Choose a month to filter payables.'
    : 'No paid / settled payables for this selection.';
  const sortByDate = records => records.slice().sort((a, b) =>
    b.date.localeCompare(a.date) || a.description.localeCompare(b.description)
  );
  const renderRow = payable => `
    <article class="cash-ledger-row${payable.paid ? ' is-paid' : ''}">
      <label class="cash-ledger-check" title="${payable.paid ? 'Mark as unpaid' : 'Mark as paid'}">
        <input type="checkbox" ${payable.paid ? 'checked' : ''} onchange="toggleCashPayable('${esc(payable.id)}', this.checked)" />
        <span class="sr-only">${payable.paid ? 'Mark as unpaid' : 'Mark as paid'}</span>
      </label>
      <div class="cash-ledger-row-details">
        <strong class="cash-ledger-description">${esc(payable.description)}</strong>
        <span>${esc(payable.source)} · Added ${esc(fmtDate(payable.date))}</span>
        ${payable.paidDate ? `<span class="cash-ledger-paid-date">Paid ${esc(fmtDate(payable.paidDate))}</span>` : ''}
      </div>
      <strong class="cash-ledger-row-amount">${peso(payable.amount)}</strong>
      <button type="button" class="mini-btn" onclick="deleteCashLedgerRecord('payable', '${esc(payable.id)}')">Delete</button>
    </article>
  `;
  document.getElementById('cash-ledger-active-payables').innerHTML = active.length
    ? sortByDate(active).map(renderRow).join('')
    : `<p class="cash-ledger-empty">${activeEmptyMessage}</p>`;
  document.getElementById('cash-ledger-paid-payables').innerHTML = paid.length
    ? sortByDate(paid).map(renderRow).join('')
    : `<p class="cash-ledger-empty">${paidEmptyMessage}</p>`;
}

function renderCashLedgerEntries(entries) {
  const wrap = document.getElementById('cash-ledger-entries-list');
  const sorted = entries.slice().sort((a, b) =>
    b.date.localeCompare(a.date) || a.description.localeCompare(b.description)
  );
  wrap.innerHTML = sorted.length
    ? sorted.map(entry => `
      <article class="cash-ledger-row cash-ledger-simple-row">
        <div class="cash-ledger-row-details">
          <strong class="cash-ledger-description">${esc(entry.description)}</strong>
          <span>${esc(entry.source)} · ${entry.category === 'restock' ? 'Restock / Purchased Order' : 'Store/Court Expense'} · ${esc(fmtDate(entry.date))}</span>
        </div>
        <strong class="cash-ledger-row-amount cash-ledger-outflow">−${peso(entry.amount)}</strong>
        <button type="button" class="mini-btn" onclick="deleteCashLedgerRecord('entry', '${esc(entry.id)}')">Delete</button>
      </article>
    `).join('')
    : '<p class="cash-ledger-empty">No purchased orders or expenses in this period.</p>';
}

function renderCashLedgerAdjustments(adjustments) {
  const wrap = document.getElementById('cash-ledger-adjustments-list');
  const sorted = adjustments.slice().sort((a, b) =>
    b.date.localeCompare(a.date) || a.description.localeCompare(b.description)
  );
  wrap.innerHTML = sorted.length
    ? sorted.map(adjustment => {
      const amount = Number(adjustment.amount) || 0;
      return `
        <article class="cash-ledger-row cash-ledger-simple-row">
          <div class="cash-ledger-row-details">
            <strong class="cash-ledger-description">${esc(adjustment.description)}</strong>
            <span>${esc(adjustment.source)} · ${esc(fmtDate(adjustment.date))} · Cash count adjustment</span>
          </div>
          <strong class="cash-ledger-row-amount${amount < 0 ? ' cash-ledger-outflow' : ''}">${amount >= 0 ? '+' : '−'}${peso(Math.abs(amount))}</strong>
          <button type="button" class="mini-btn" onclick="deleteCashLedgerRecord('adjustment', '${esc(adjustment.id)}')">Delete</button>
        </article>
      `;
    }).join('')
    : '<p class="cash-ledger-empty">No cash adjustments in this period.</p>';
}

function addCashPayable(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const amount = money(document.getElementById('cash-payable-amount').value);
  if (amount <= 0) {
    showToast('Enter a payable amount greater than zero.');
    return;
  }
  state.payables.push({
    id: createCashLedgerId('payable'),
    date: document.getElementById('cash-payable-date').value,
    description: document.getElementById('cash-payable-description').value.trim(),
    source: document.getElementById('cash-payable-source').value,
    amount,
    paid: false,
    paidDate: ''
  });
  form.reset();
  document.getElementById('cash-payable-date').value = selectedDate || TODAY;
  saveState();
  renderCashLedger();
  showToast('Payable added.');
}

async function toggleCashPayable(id, isPaid) {
  const payable = state.payables.find(record => record.id === id);
  if (!payable) {
    showToast('That payable could not be found. Refresh the ledger and try again.');
    renderCashLedger();
    return;
  }
  if (payable.paid !== isPaid) {
    const statusLabel = isPaid ? 'paid' : 'unpaid';
    const authorized = await requireActionPassword({
      title: `Mark payable as ${statusLabel}`,
      message: `Enter the password to mark "${payable.description}" as ${statusLabel}.`,
      confirmLabel: `Mark as ${statusLabel}`
    });
    if (!authorized) {
      renderCashLedger();
      return;
    }
  }
  const currentPayable = state.payables.find(record => record.id === id);
  if (!currentPayable) {
    showToast('That payable could not be found. Refresh the ledger and try again.');
    renderCashLedger();
    return;
  }
  currentPayable.paid = isPaid;
  currentPayable.paidDate = isPaid ? TODAY : '';
  saveState();
  renderCashLedger();
  showToast(isPaid ? `Marked paid on ${fmtDate(TODAY)}.` : 'Payable marked unpaid.');
}

function addCashLedgerEntry(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const amount = money(document.getElementById('cash-entry-amount').value);
  if (amount <= 0) {
    showToast('Enter an amount greater than zero.');
    return;
  }
  state.cashLedgerEntries.push({
    id: createCashLedgerId('entry'),
    date: document.getElementById('cash-entry-date').value,
    description: document.getElementById('cash-entry-description').value.trim(),
    category: document.getElementById('cash-entry-category').value,
    source: document.getElementById('cash-entry-source').value,
    amount
  });
  form.reset();
  document.getElementById('cash-entry-date').value = selectedDate || TODAY;
  saveState();
  renderCashLedger();
  showToast('Purchased order or expense added.');
}

function addCashAdjustment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const amount = money(document.getElementById('cash-adjustment-amount').value);
  if (amount <= 0) {
    showToast('Enter an adjustment amount greater than zero.');
    return;
  }
  const direction = document.getElementById('cash-adjustment-direction').value;
  state.cashAdjustments.push({
    id: createCashLedgerId('adjustment'),
    date: document.getElementById('cash-adjustment-date').value,
    description: document.getElementById('cash-adjustment-description').value.trim(),
    source: document.getElementById('cash-adjustment-source').value,
    amount: direction === 'subtract' ? -amount : amount
  });
  form.reset();
  document.getElementById('cash-adjustment-date').value = selectedDate || TODAY;
  document.getElementById('cash-adjustment-description').value = '';
  saveState();
  renderCashLedger();
  showToast('Cash count adjustment added.');
}

async function deleteCashLedgerRecord(type, id) {
  const collection = type === 'payable'
    ? state.payables
    : type === 'entry'
      ? state.cashLedgerEntries
      : state.cashAdjustments;
  const record = collection.find(item => item.id === id);
  if (!record) {
    showToast('That ledger record could not be found.');
    renderCashLedger();
    return;
  }
  const authorized = await requireActionPassword({
    title: 'Delete ledger record',
    message: `Delete "${record.description}" from the cash ledger?`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!authorized) return;
  const index = collection.findIndex(item => item.id === id);
  if (index < 0) {
    showToast('That ledger record was already removed.');
    return;
  }
  collection.splice(index, 1);
  saveState();
  renderCashLedger();
  showToast('Ledger record deleted.');
}

function initializeCashLedger() {
  if (cashLedgerInitialized) return;
  const initialDate = selectedDate || TODAY;
  cashLedgerSelectedDates.add(initialDate);
  document.getElementById('cash-ledger-date').value = initialDate;
  document.getElementById('cash-ledger-week-date').value = initialDate;
  document.getElementById('cash-ledger-month').value = initialDate.slice(0, 7);
  document.getElementById('cash-ledger-payables-month').value = initialDate.slice(0, 7);
  document.getElementById('cash-payable-date').value = initialDate;
  document.getElementById('cash-entry-date').value = initialDate;
  document.getElementById('cash-adjustment-date').value = initialDate;
  cashLedgerInitialized = true;
  updateCashLedgerTimeframe();
}

initializeCashLedger();
