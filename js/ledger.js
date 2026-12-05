// Cash, payables, and purchases ledger.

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
  const entries = state.cashLedgerEntries.filter(entry => inPeriod(entry.date));
  const payables = state.payables;
  const activePayablesTotal = money(state.payables
    .filter(payable => !payable.paid)
    .reduce((sum, payable) => sum + (Number(payable.amount) || 0), 0));
  const adjustments = state.cashAdjustments.filter(adjustment => inPeriod(adjustment.date));
  const sumAmounts = (records, getAmount) => money(records.reduce((sum, record) =>
    sum + (Number(getAmount(record)) || 0), 0));
  const storeCashSales = sumAmounts(state.txns.filter(txn =>
    txn.type === 'Cash' && inPeriod(txn.date)
  ), txn => txn.total);
  const storeOnlineSales = sumAmounts(state.txns.filter(txn =>
    txn.type === 'Online' && inPeriod(txn.date)
  ), txn => txn.total);
  const storeUtangPayments = sumAmounts(state.payments.filter(payment =>
    inPeriod(payment.paidDate)
  ), payment => payment.amount);
  const storeAdjustments = sumAmounts(adjustments.filter(adjustment =>
    adjustment.source !== 'Court'
  ), adjustment => adjustment.amount);
  const storePaidPayables = sumAmounts(payables.filter(payable =>
    payable.paid && inPeriod(payable.paidDate) && payable.source !== 'Court'
  ), payable => payable.amount);
  const storePurchasedOrders = sumAmounts(entries.filter(entry =>
    entry.source !== 'Court' && entry.category === 'restock'
  ), entry => entry.amount);
  const storeExpenses = sumAmounts(entries.filter(entry =>
    entry.source !== 'Court' && entry.category === 'expense'
  ), entry => entry.amount);
  const storeGrossCash = money(
    storeCashSales + storeOnlineSales + storeUtangPayments + storeAdjustments
  );
  const storeCash = money(
    storeGrossCash - storePaidPayables - storePurchasedOrders - storeExpenses
  );

  const courtCashSales = money(state.courtSales
    .filter(sale => sale.type === 'Cash' && inPeriod(sale.date))
    .reduce((sum, sale) => sum + Math.max(0, Number(sale.total) || 0), 0));
  const courtUtangPayments = sumAmounts(state.courtSales.flatMap(sale =>
    sale.type === 'Utang' ? (sale.payments || []).filter(payment => inPeriod(payment.paidDate)) : []
  ), payment => payment.amount);
  const courtAdjustments = sumAmounts(adjustments.filter(adjustment =>
    adjustment.source === 'Court'
  ), adjustment => adjustment.amount);
  const courtPaidPayables = sumAmounts(payables.filter(payable =>
    payable.paid && inPeriod(payable.paidDate) && payable.source === 'Court'
  ), payable => payable.amount);
  const courtPurchasedOrders = sumAmounts(entries.filter(entry =>
    entry.source === 'Court' && entry.category === 'restock'
  ), entry => entry.amount);
  const courtExpenses = sumAmounts(entries.filter(entry =>
    entry.source === 'Court' && entry.category === 'expense'
  ), entry => entry.amount);
  const courtGrossCash = money(courtCashSales + courtUtangPayments + courtAdjustments);
  const courtCash = money(
    courtGrossCash - courtPaidPayables - courtPurchasedOrders - courtExpenses
  );

  const purchasedOrders = money(entries
    .filter(entry => entry.category === 'restock')
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0));
  const expenses = money(entries
    .filter(entry => entry.category === 'expense')
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0));
  const combinedCash = money(storeCash + courtCash);

  return {
    storeCash,
    storeGrossCash,
    storeCashSales,
    storeOnlineSales,
    storeUtangPayments,
    storeAdjustments,
    storePaidPayables,
    storePurchasedOrders,
    storeExpenses,
    courtCash,
    courtGrossCash,
    courtCashSales,
    courtUtangPayments,
    courtAdjustments,
    courtPaidPayables,
    courtPurchasedOrders,
    courtExpenses,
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

function formatCashAdjustment(amount) {
  const value = money(amount);
  return value < 0 ? `−${peso(Math.abs(value))}` : `+${peso(value)}`;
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
  document.getElementById('cash-ledger-store-gross-cash').textContent = peso(totals.storeGrossCash);
  document.getElementById('cash-ledger-store-adjustments').textContent = formatCashAdjustment(totals.storeAdjustments);
  document.getElementById('cash-ledger-store-cash-sales').textContent = peso(totals.storeCashSales);
  document.getElementById('cash-ledger-store-utang-payments').textContent = peso(totals.storeUtangPayments);
  document.getElementById('cash-ledger-store-online-sales').textContent = peso(totals.storeOnlineSales);
  document.getElementById('cash-ledger-store-actual-gross').textContent = peso(totals.storeGrossCash);
  document.getElementById('cash-ledger-store-paid-payables').textContent = `−${peso(totals.storePaidPayables)}`;
  document.getElementById('cash-ledger-store-purchases').textContent = `−${peso(totals.storePurchasedOrders)}`;
  document.getElementById('cash-ledger-store-expenses').textContent = `−${peso(totals.storeExpenses)}`;
  document.getElementById('cash-ledger-court-cash').textContent = peso(totals.courtCash);
  document.getElementById('cash-ledger-court-adjustments').textContent = formatCashAdjustment(totals.courtAdjustments);
  document.getElementById('cash-ledger-court-cash-sales').textContent = peso(totals.courtCashSales);
  document.getElementById('cash-ledger-court-utang-payments').textContent = peso(totals.courtUtangPayments);
  document.getElementById('cash-ledger-court-gross-cash').textContent = peso(totals.courtGrossCash);
  document.getElementById('cash-ledger-court-paid-payables').textContent = `−${peso(totals.courtPaidPayables)}`;
  document.getElementById('cash-ledger-court-purchases').textContent = `−${peso(totals.courtPurchasedOrders)}`;
  document.getElementById('cash-ledger-court-expenses').textContent = `−${peso(totals.courtExpenses)}`;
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
        ${payable.paid
          ? `<span class="cash-ledger-paid-date">${payable.paidDate ? `Paid ${esc(fmtDate(payable.paidDate))} · ` : ''}${payable.paymentMethod ? `Payment method: ${esc(payable.paymentMethod)}` : 'Payment method not recorded'}</span>`
          : `<label class="cash-ledger-payment-method-label">
              <span>Pay by</span>
              <select id="cash-payable-method-${esc(payable.id)}" class="input cash-ledger-payment-method-select" aria-label="Payment method for ${esc(payable.description)}" onchange="setCashPayablePaymentMethod('${esc(payable.id)}', this.value)">
                <option value="Cash"${payable.paymentMethod === 'Online' ? '' : ' selected'}>Cash</option>
                <option value="Online"${payable.paymentMethod === 'Online' ? ' selected' : ''}>Online</option>
              </select>
            </label>`}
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

function setCashPayablePaymentMethod(id, paymentMethod) {
  const payable = state.payables.find(record => record.id === id);
  if (!payable || payable.paid || !['Cash', 'Online'].includes(paymentMethod)) {
    showToast('Choose Cash or Online for an active payable.');
    renderCashLedger();
    return;
  }
  if (payable.paymentMethod === paymentMethod) return;
  payable.paymentMethod = paymentMethod;
  saveState();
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
  const paymentMethodField = isPaid
    ? document.getElementById(`cash-payable-method-${id}`)
    : null;
  if (isPaid && (!paymentMethodField || !['Cash', 'Online'].includes(paymentMethodField.value))) {
    showToast('Choose Cash or Online as the payment method.');
    renderCashLedger();
    return;
  }
  const paymentMethod = isPaid ? paymentMethodField.value : '';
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
  currentPayable.paymentMethod = paymentMethod;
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
