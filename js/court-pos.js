// PTM Court and Open Play POS, fixed pricing, and separate Utang tracking.

const COURT_POS_DEFAULT_ITEMS = [
  { id: 'court3', name: 'Court 3 Open Play' },
  { id: 'drillhub', name: 'Walk In Drill Hub' },
  { id: 'walkin', name: 'Walk In Open Play' },
  { id: 'rental', name: 'Paddle Rental' },
  { id: 'ptmPickleball', name: 'PTM Pickleball' },
  { id: 'walkinCourtExclusive', name: 'Walk In Court Exclusive' }
];

const COURT_POS_PICKLEBALL_ITEM_ID = 'ptmPickleball';
let courtPaymentSaleId = '';

function courtPOSItemKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isPTMPickleballCatalogItem(item) {
  const key = courtPOSItemKey(item && item.name);
  return ['ptmpickleball', 'ptmballs', 'ptmball'].includes(key);
}

function getCatalogPickleballPrice() {
  const matchingItems = state.catalog.filter(isPTMPickleballCatalogItem);
  const item = matchingItems.find(record =>
    courtPOSItemKey(record.name) === 'ptmpickleball' && Number(record.price) > 0
  ) || matchingItems.find(record => Number(record.price) > 0) ||
    matchingItems.find(record => courtPOSItemKey(record.name) === 'ptmpickleball') ||
    matchingItems[0];
  return item ? money(item.price) : 0;
}

function initializeCourtPOS() {
  const savedItems = new Map((state.courtPosItems || []).map(item => [item.id, item]));
  let changed = false;
  state.courtPosItems = COURT_POS_DEFAULT_ITEMS.map(defaultItem => {
    const saved = savedItems.get(defaultItem.id);
    if (saved) return { ...defaultItem, ...saved };
    changed = true;
    const price = defaultItem.id === COURT_POS_PICKLEBALL_ITEM_ID
      ? getCatalogPickleballPrice()
      : 0;
    return { ...defaultItem, price };
  });
  if (!Array.isArray(state.courtSales)) state.courtSales = [];
  if (changed) saveState();

  const saleDate = document.getElementById('court-sale-date');
  const salesDate = document.getElementById('court-sales-date');
  if (!saleDate.value) saleDate.value = selectedDate || TODAY;
  if (!salesDate.value) salesDate.value = selectedDate || TODAY;
  renderCourtPOS();
}

function allocateCourtPOSAmount(amount, weights) {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) return weights.map(() => 0);
  const totalCents = Math.max(0, Math.round(money(amount) * 100));
  const shares = weights.map((weight, index) => {
    const exactCents = totalCents * weight / totalWeight;
    return { index, cents: Math.floor(exactCents), remainder: exactCents % 1 };
  });
  let centsRemaining = totalCents - shares.reduce((sum, share) => sum + share.cents, 0);
  shares.slice().sort((a, b) => b.remainder - a.remainder || a.index - b.index)
    .forEach(share => {
      if (centsRemaining <= 0) return;
      share.cents++;
      centsRemaining--;
    });
  return shares.sort((a, b) => a.index - b.index).map(share => money(share.cents / 100));
}

function migratePTMPickleballToCourtPOS() {
  if ((Number(state.courtPosMigrationVersion) || 0) >= 1) return;

  const matchingCatalogItems = state.catalog.filter(isPTMPickleballCatalogItem);
  const matchingCatalogIds = new Set(matchingCatalogItems.map(item => String(item.id)));
  const isMatchingTransactionItem = item =>
    (item.catalogId && matchingCatalogIds.has(String(item.catalogId))) ||
    ['ptmpickleball', 'ptmballs', 'ptmball'].includes(courtPOSItemKey(item.name));
  const paymentsByTxn = new Map();
  state.payments.forEach(payment => {
    if (!paymentsByTxn.has(payment.txnId)) paymentsByTxn.set(payment.txnId, []);
    paymentsByTxn.get(payment.txnId).push(payment);
  });

  const nextTransactions = [];
  const nextPayments = [];
  let migratedTransactions = 0;
  state.txns.forEach(txn => {
    const items = txn.items || [];
    const weights = items.map(item => Math.max(0, money(
      item.lineTotal === undefined
        ? (Number(item.price) || 0) * (Number(item.qty) || 0)
        : Number(item.lineTotal) || 0
    )));
    const movedIndexes = items.reduce((indexes, item, index) => {
      if (isMatchingTransactionItem(item)) indexes.push(index);
      return indexes;
    }, []);
    if (!movedIndexes.length) {
      nextTransactions.push(txn);
      nextPayments.push(...(paymentsByTxn.get(txn.id) || []));
      return;
    }

    migratedTransactions++;
    const remainingItems = items.filter((_, index) => !movedIndexes.includes(index));
    const movedGross = money(movedIndexes.reduce((sum, index) => sum + weights[index], 0));
    const depositShares = allocateCourtPOSAmount(txn.depositDeducted || 0, weights);
    const movedDeposit = money(movedIndexes.reduce((sum, index) => sum + depositShares[index], 0));
    const courtSale = {
      id: `court_migrated_${txn.id}`,
      date: txn.date,
      itemId: COURT_POS_PICKLEBALL_ITEM_ID,
      itemName: 'PTM Pickleball',
      qty: movedIndexes.reduce((sum, index) => sum + (Number(items[index].qty) || 1), 0),
      unitPrice: 0,
      type: txn.type,
      client: txn.client || 'Walk-in',
      total: movedGross,
      depositDeducted: movedDeposit,
      payments: [],
      createdAt: txn.createdAt || new Date().toISOString()
    };
    courtSale.unitPrice = courtSale.qty ? money(movedGross / courtSale.qty) : 0;

    (paymentsByTxn.get(txn.id) || []).forEach(payment => {
      const allocations = allocateCourtPOSAmount(payment.amount, weights);
      const movedAmount = money(movedIndexes.reduce((sum, index) => sum + allocations[index], 0));
      if (txn.type === 'Utang' && movedAmount > 0) {
        courtSale.payments.push({
          id: `court_migrated_${payment.id}`,
          paidDate: payment.paidDate || txn.date,
          amount: movedAmount
        });
      }
      const remainingAmount = money((Number(payment.amount) || 0) - movedAmount);
      if (remainingItems.length && remainingAmount > 0) {
        nextPayments.push({ ...payment, amount: remainingAmount });
      }
    });

    if (!state.courtSales.some(sale => sale.id === courtSale.id)) {
      state.courtSales.push(courtSale);
    }

    if (remainingItems.length) {
      const remainingGross = money(weights.reduce((sum, weight, index) =>
        movedIndexes.includes(index) ? sum : sum + weight, 0));
      txn.items = remainingItems;
      txn.subtotal = remainingGross;
      txn.depositDeducted = Math.max(0, money((Number(txn.depositDeducted) || 0) - movedDeposit));
      txn.total = Math.max(0, money((Number(txn.total) || 0) - (movedGross - movedDeposit)));
      txn.updatedAt = new Date().toISOString();
      nextTransactions.push(txn);
    }
  });

  state.txns = nextTransactions;
  state.payments = nextPayments;
  state.catalog = state.catalog.filter(item => !isPTMPickleballCatalogItem(item));
  state.courtPosMigrationVersion = 1;
  saveState();
  if (typeof renderAll === 'function') renderAll();
  showToast(migratedTransactions
    ? `Moved ${migratedTransactions} PTM Pickleball Store transaction${migratedTransactions === 1 ? '' : 's'} to Court POS.`
    : 'PTM Pickleball is now available in the separate Court POS.');
}

function getCourtPOSItem(itemId) {
  return state.courtPosItems.find(item => item.id === itemId);
}

function getCourtSalePaid(sale) {
  const depositPaid = Math.max(0, Number(sale.depositDeducted) || 0);
  return money(depositPaid + (sale.payments || [])
    .filter(payment => payment.paidDate && payment.paidDate <= TODAY)
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0));
}

function getCourtSaleBalance(sale) {
  return Math.max(0, money(sale.total - getCourtSalePaid(sale)));
}

function renderCourtPriceEditor() {
  const editor = document.getElementById('court-price-editor');
  editor.innerHTML = COURT_POS_DEFAULT_ITEMS.map(defaultItem => {
    const item = getCourtPOSItem(defaultItem.id);
    return `<label class="court-price-field" for="court-price-${defaultItem.id}">
      <span>${esc(defaultItem.name)} price (₱)</span>
      <input id="court-price-${defaultItem.id}" type="number" min="0.01" step="0.01" required class="input" value="${item && item.price > 0 ? item.price : ''}" />
    </label>`;
  }).join('');
}

function saveCourtPrices(event) {
  event.preventDefault();
  const updatedItems = COURT_POS_DEFAULT_ITEMS.map(defaultItem => {
    const input = document.getElementById(`court-price-${defaultItem.id}`);
    const price = money(parseFloat(input.value));
    if (!Number.isFinite(price) || price <= 0) {
      showToast(`Enter a price greater than zero for ${defaultItem.name}.`);
      input.focus();
      return null;
    }
    return { ...defaultItem, price };
  });
  if (updatedItems.some(item => item === null)) return;
  state.courtPosItems = updatedItems;
  saveState();
  renderAll();
  showToast('Court POS fixed prices saved.');
}

function updateCourtSaleMode() {
  const isUtang = document.getElementById('court-sale-type').value === 'Utang';
  const clientField = document.getElementById('court-sale-client-field');
  const clientInput = document.getElementById('court-sale-client');
  clientField.hidden = !isUtang;
  clientInput.required = isUtang;
}

function updateCourtSaleEstimate() {
  const selectedId = document.getElementById('court-sale-item').value;
  const item = getCourtPOSItem(selectedId);
  const qty = Math.max(0, Number(document.getElementById('court-sale-qty').value) || 0);
  const price = item ? money(item.price) : 0;
  document.getElementById('court-sale-unit-price').textContent = price > 0 ? peso(price) : 'Set a fixed price first';
  document.getElementById('court-sale-total').textContent = peso(money(price * qty));
  document.getElementById('court-sale-submit').disabled = price <= 0 || qty < 1;
}

function recordCourtSale(event) {
  event.preventDefault();
  const date = document.getElementById('court-sale-date').value;
  const item = getCourtPOSItem(document.getElementById('court-sale-item').value);
  const qty = Number(document.getElementById('court-sale-qty').value);
  const type = document.getElementById('court-sale-type').value;
  const clientInput = document.getElementById('court-sale-client');
  const client = clientInput.value.trim();

  if (!isDateKey(date) || !item || item.price <= 0 || !Number.isInteger(qty) || qty < 1) {
    showToast('Choose a court item with a saved price and a valid quantity/date.');
    return;
  }
  if (type === 'Utang' && !client) {
    showToast('Enter the borrower name for a Court POS Utang sale.');
    clientInput.focus();
    return;
  }

  const sale = {
    id: `court_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date,
    itemId: item.id,
    itemName: item.name,
    qty,
    unitPrice: money(item.price),
    type,
    client: type === 'Utang' ? client : 'Walk-in',
    total: money(item.price * qty),
    depositDeducted: 0,
    payments: [],
    createdAt: new Date().toISOString()
  };
  state.courtSales.push(sale);
  if (type === 'Utang') rememberClient(client);
  document.getElementById('court-sales-date').value = date;
  document.getElementById('court-sale-item').value = '';
  document.getElementById('court-sale-qty').value = '1';
  document.getElementById('court-sale-type').value = 'Cash';
  clientInput.value = '';
  updateCourtSaleMode();
  saveState();
  renderAll();
  showToast(`Recorded ${item.name} × ${qty} (${peso(sale.total)}).`);
}

function renderCourtSalesList() {
  const wrap = document.getElementById('court-sales-list');
  const date = document.getElementById('court-sales-date').value;
  const sales = state.courtSales
    .filter(sale => sale.date === date)
    .slice()
    .sort((a, b) => String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id)));
  if (!sales.length) {
    wrap.innerHTML = `<p class="court-empty">No separate Court POS sales on ${fmtDate(date)}.</p>`;
    return;
  }
  wrap.innerHTML = sales.map(sale => {
    const remaining = getCourtSaleBalance(sale);
    const paid = sale.type === 'Cash' || remaining <= 0.009;
    const status = sale.type === 'Cash'
      ? 'Cash sale · paid'
      : paid ? 'Utang · paid in full' : `Utang · ${peso(remaining)} unpaid`;
    return `<article class="court-sale-row ${paid ? 'is-paid' : 'is-unpaid'}">
      <div class="court-sale-info">
        <strong>${esc(sale.itemName)} · ${sale.qty} × ${peso(sale.unitPrice)}</strong>
        <span>${esc(sale.client || 'Walk-in')} · ${fmtDate(sale.date)} · Total ${peso(sale.total)}</span>
        <span class="court-sale-status ${paid ? 'is-paid' : 'is-unpaid'}">${status}</span>
      </div>
      <div class="court-sale-actions">
        ${sale.type === 'Utang' && remaining > 0.009
          ? `<button type="button" class="btn btn-emerald" onclick="openCourtPayModal('${esc(sale.id)}')">Record Payment</button>`
          : ''}
        <button type="button" class="btn btn-soft" onclick="deleteCourtSale('${esc(sale.id)}')">Delete</button>
      </div>
    </article>`;
  }).join('');
}

function renderCourtUtangsList() {
  const wrap = document.getElementById('court-utangs-list');
  const sales = state.courtSales
    .filter(sale => sale.type === 'Utang' && getCourtSaleBalance(sale) > 0.009)
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!sales.length) {
    wrap.innerHTML = '<p class="court-empty">No outstanding Court POS Utang.</p>';
    return;
  }
  wrap.innerHTML = sales.map(sale => `<article class="court-sale-row is-unpaid">
    <div class="court-sale-info">
      <strong>${esc(sale.itemName)} · ${sale.qty} × ${peso(sale.unitPrice)}</strong>
      <span>${esc(sale.client || 'Borrower')} · ${fmtDate(sale.date)} · Sale total ${peso(sale.total)}</span>
      <span class="court-sale-status is-unpaid">Still owed ${peso(getCourtSaleBalance(sale))}</span>
    </div>
    <div class="court-sale-actions">
      <button type="button" class="btn btn-emerald" onclick="openCourtPayModal('${esc(sale.id)}')">Record Payment</button>
    </div>
  </article>`).join('');
}

function renderCourtPOS() {
  const view = document.getElementById('view-court-pos');
  if (!view) return;
  renderCourtPriceEditor();
  const select = document.getElementById('court-sale-item');
  const selectedId = select.value;
  select.innerHTML = `<option value="" disabled>Select a court item</option>` + state.courtPosItems.map(item =>
    `<option value="${esc(item.id)}"${item.id === selectedId ? ' selected' : ''}>${esc(item.name)}</option>`
  ).join('');
  select.value = state.courtPosItems.some(item => item.id === selectedId) ? selectedId : '';
  updateCourtSaleMode();
  updateCourtSaleEstimate();
  renderCourtSalesList();
  renderCourtUtangsList();
}

function openCourtPayModal(saleId) {
  const sale = state.courtSales.find(record => record.id === saleId);
  if (!sale || sale.type !== 'Utang') return;
  courtPaymentSaleId = saleId;
  document.getElementById('court-pay-sub').textContent = `${sale.client} · ${sale.itemName} · ${fmtDate(sale.date)}`;
  document.getElementById('court-pay-balance').textContent = peso(getCourtSaleBalance(sale));
  document.getElementById('court-pay-amount').value = getCourtSaleBalance(sale).toFixed(2);
  document.getElementById('court-pay-date').value = TODAY;
  document.getElementById('court-pay-modal').classList.remove('hidden');
}

function closeCourtPayModal() {
  courtPaymentSaleId = '';
  document.getElementById('court-pay-modal').classList.add('hidden');
}

function submitCourtPayment(event) {
  event.preventDefault();
  const sale = state.courtSales.find(record => record.id === courtPaymentSaleId);
  if (!sale) {
    closeCourtPayModal();
    return;
  }
  const amount = money(parseFloat(document.getElementById('court-pay-amount').value));
  const paidDate = document.getElementById('court-pay-date').value;
  const remaining = getCourtSaleBalance(sale);
  if (!isDateKey(paidDate) || !Number.isFinite(amount) || amount <= 0 || amount > remaining) {
    showToast('Enter a valid payment date and an amount no greater than the remaining balance.');
    return;
  }
  sale.payments.push({
    id: `court_payment_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    paidDate,
    amount
  });
  sale.updatedAt = new Date().toISOString();
  closeCourtPayModal();
  saveState();
  renderAll();
  showToast(`Recorded ${peso(amount)} Court POS Utang payment.`);
}

async function deleteCourtSale(saleId) {
  const sale = state.courtSales.find(record => record.id === saleId);
  if (!sale) return;
  const authorized = await requireActionPassword({
    title: 'Delete this Court POS sale?',
    message: `${sale.itemName} for ${sale.client || 'Walk-in'} dated ${fmtDate(sale.date)} and its linked payments will be removed.`,
    confirmLabel: 'Delete sale',
    danger: true
  });
  if (!authorized) return;
  state.courtSales = state.courtSales.filter(record => record.id !== saleId);
  saveState();
  renderAll();
  showToast('Court POS sale removed.');
}

initializeCourtPOS();
