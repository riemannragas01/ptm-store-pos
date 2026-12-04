// PTM Store POS Tracker cart, checkout, Utang payments, and ledger.

const ACTIVE_VIEW_KEY = 'ptm_store_active_view_v1';
let selectedUtangBorrowers = new Set();

function getUtangInfo(txn) {
      const paidList = state.payments.filter(p => p.txnId === txn.id);
      return summarizeUtangPayments(txn, paidList);
    }

    function getUtangInfoOnOriginDate(txn) {
      const paidList = state.payments.filter(p => p.txnId === txn.id && p.paidDate === txn.date);
      return summarizeUtangPayments(txn, paidList);
    }

    function getUtangInfoAsOf(txn, date) {
      const paidList = state.payments.filter(p =>
        p.txnId === txn.id && p.paidDate && p.paidDate <= date
      );
      return summarizeUtangPayments(txn, paidList);
    }

    function summarizeUtangPayments(txn, paidList) {
      const paid = money(paidList.reduce((s, p) => s + (Number(p.amount) || 0), 0));
      const remaining = Math.max(0, money(txn.total - paid));
      return {
        paid,
        remaining,
        settled: remaining <= 0.009,
        paidList
      };
    }

    function getUtangSettledDate(txn) {
      const payments = state.payments
        .filter(p => p.txnId === txn.id && p.paidDate)
        .slice()
        .sort((a, b) => a.paidDate.localeCompare(b.paidDate));
      let paid = 0;
      for (const payment of payments) {
        paid = money(paid + (Number(payment.amount) || 0));
        if (money(txn.total - paid) <= 0.009) return payment.paidDate;
      }
      return '';
    }

    function setView(view) {
      const views = {
        pos: document.getElementById('view-pos'),
        'court-pos': document.getElementById('view-court-pos'),
        ledger: document.getElementById('view-ledger'),
        weekly: document.getElementById('view-weekly'),
        breakdown: document.getElementById('view-breakdown'),
        'cash-ledger': document.getElementById('view-cash-ledger')
      };
      const buttons = {
        pos: document.getElementById('btn-tab-pos'),
        'court-pos': document.getElementById('btn-tab-court-pos'),
        ledger: document.getElementById('btn-tab-ledger'),
        weekly: document.getElementById('btn-tab-weekly'),
        breakdown: document.getElementById('btn-tab-breakdown'),
        'cash-ledger': document.getElementById('btn-tab-cash-ledger')
      };
      const selectedView = views[view] ? view : 'pos';
      try {
        window.localStorage.setItem(ACTIVE_VIEW_KEY, selectedView);
      } catch (error) {
        console.error('Could not save the selected app page:', error);
        showToast('Could not remember the selected page in this browser.');
      }
      Object.keys(views).forEach(name => {
        views[name].classList.toggle('hidden', name !== selectedView);
        buttons[name].classList.toggle('active', name === selectedView);
      });
      document.querySelector('.stats-grid').classList.toggle('hidden', selectedView !== 'pos');

      if (selectedView === 'court-pos') renderCourtPOS();
      if (selectedView === 'ledger') renderLedger();
      if (selectedView === 'weekly') renderWeeklySheet();
      if (selectedView === 'breakdown') renderBreakdown();
      if (selectedView === 'cash-ledger') renderCashLedger();
    }

    function getSavedView() {
      try {
        return window.localStorage.getItem(ACTIVE_VIEW_KEY) || 'pos';
      } catch (error) {
        console.error('Could not load the selected app page:', error);
        showToast('Could not restore the last page in this browser.');
        return 'pos';
      }
    }

    function initializeResponsiveClientDetails() {
      const clientDetails = document.getElementById('pos-client-details');
      const desktopSlot = document.getElementById('desktop-client-details-slot');
      const mobileSlot = document.getElementById('mobile-client-details-slot');
      const depositPanel = document.querySelector('.deposit-panel');
      const desktopDepositSlot = document.getElementById('desktop-deposit-slot');
      const mobileDepositSlot = document.getElementById('mobile-deposit-slot');
      const mobileLayout = window.matchMedia('(max-width: 1023px)');
      const placeClientDetails = () => {
        const target = mobileLayout.matches ? mobileSlot : desktopSlot;
        if (clientDetails && target && clientDetails.parentElement !== target) {
          target.appendChild(clientDetails);
        }
        const depositTarget = mobileLayout.matches ? mobileDepositSlot : desktopDepositSlot;
        if (depositPanel && depositTarget && depositPanel.parentElement !== depositTarget) {
          depositTarget.appendChild(depositPanel);
        }
      };

      placeClientDetails();
      mobileLayout.addEventListener('change', placeClientDetails);
      window.addEventListener('resize', placeClientDetails);
    }

    initializeResponsiveClientDetails();

// Cart & Checkout
    function addCartLine(name, price, qty, catalogId, isCustom) {
      const itemName = canonicalItemName(name);
      const itemKey = normalizeItemName(itemName);
      const found = cart.find(c =>
        normalizeItemName(c.name) === itemKey &&
        (isCustom
          ? c.isCustom && !c.catalogId
          : !c.isCustom || (catalogId && c.catalogId === String(catalogId)))
      );
      if (found) {
        const previousQty = Number(found.qty) || 0;
        const addedQty = Number(qty) || 0;
        const combinedQty = previousQty + addedQty;
        const previousLineTotal = found.lineTotal === undefined
          ? found.price * previousQty
          : Number(found.lineTotal) || 0;
        const addedLineTotal = price * addedQty;
        found.lineTotal = money(previousLineTotal + addedLineTotal);
        found.price = combinedQty ? money(found.lineTotal / combinedQty) : 0;
        found.qty = combinedQty;
        found.name = itemName;
        if (catalogId) {
          found.catalogId = String(catalogId);
          delete found.isCustom;
        } else if (!found.catalogId && isCustom) {
          found.isCustom = true;
        }
      } else {
        const cartItem = {
          id: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          name: itemName,
          price,
          qty,
          lineTotal: money(price * qty)
        };
        if (catalogId) cartItem.catalogId = String(catalogId);
        if (isCustom && !catalogId) cartItem.isCustom = true;
        cart.push(cartItem);
      }
    }

    function addToCart(catId) {
      const item = state.catalog.find(i => i.id === catId);
      if (!item) return;
      addCartLine(item.name, item.price, 1, getCatalogItemId(item));
      renderCart();
    }

    function addCustomItemToCart(e) {
      e.preventDefault();
      const nameInput = document.getElementById('custom-item-name');
      const priceInput = document.getElementById('custom-item-price');
      const qtyInput = document.getElementById('custom-item-qty');
      const name = nameInput.value.trim();
      const price = Number(priceInput.value);
      const qty = Number(qtyInput.value);

      if (!name) {
        showToast('Enter a name for the custom item');
        nameInput.focus();
        return;
      }
      if (!Number.isFinite(price) || price <= 0) {
        showToast('Enter a valid custom item price');
        priceInput.focus();
        return;
      }
      if (!Number.isInteger(qty) || qty < 1) {
        showToast('Enter a whole-number quantity of at least 1');
        qtyInput.focus();
        return;
      }

      addCartLine(name, money(price), qty, null, true);
      nameInput.value = '';
      priceInput.value = '';
      qtyInput.value = '1';
      renderCart();
      showToast(`Added ${qty} × ${name} to the receipt`);
    }

    function changeQty(cartId, delta) {
      const item = cart.find(c => c.id === cartId);
      if (!item) return;
      item.qty += delta;
      if (item.qty <= 0) cart = cart.filter(c => c.id !== cartId);
      else item.lineTotal = money(item.price * item.qty);
      renderCart();
    }

    function clearCart() {
      cart = [];
      renderCart();
    }

    function setPaymentMode(m) {
      paymentMode = m;
      document.getElementById('mode-cash').className = 'mode-btn' + (m === 'Cash' ? ' active-cash' : '');
      document.getElementById('mode-online').className = 'mode-btn' + (m === 'Online' ? ' active-online' : '');
      document.getElementById('mode-utang').className = 'mode-btn' + (m === 'Utang' ? ' active-utang' : '');
      updateSaveLabel();
    }

    function getCartSubtotal() {
      return money(cart.reduce((sum, item) =>
        sum + (item.lineTotal === undefined ? item.price * item.qty : Number(item.lineTotal) || 0), 0));
    }

    function getCartDepositDeduction() {
      const client = (document.getElementById('in-client').value || '').trim();
      const sub = getCartSubtotal();
      if (!client || sub <= 0) return 0;
      return money(Math.min(getDepositBalance(client), sub));
    }

    function getCartNetDue() {
      return Math.max(0, money(getCartSubtotal() - getCartDepositDeduction()));
    }

    function updateSaveLabel() {
      const btn = document.getElementById('btn-save-txn');
      const net = peso(getCartNetDue());
      if (paymentMode === 'Cash') {
        btn.className = 'btn btn-emerald w-full';
        btn.style.padding = '0.7rem';
        btn.textContent = `Save Cash Sale (${net})`;
      } else if (paymentMode === 'Online') {
        btn.className = 'btn btn-primary w-full';
        btn.style.padding = '0.7rem';
        btn.textContent = `Save Online Payment (${net})`;
      } else {
        btn.className = 'btn btn-amber w-full';
        btn.style.padding = '0.7rem';
        btn.textContent = `Save Utang on ${fmtShort(selectedDate)} (${net})`;
      }
    }

    function renderCart() {
      const listEl = document.getElementById('cart-items');
      const client = (document.getElementById('in-client').value || '').trim();
      const availDep = getDepositBalance(client);
      const sub = getCartSubtotal();
      const deduct = getCartDepositDeduction();
      const net = getCartNetDue();

      const banner = document.getElementById('deposit-banner');
      if (client && availDep > 0) {
        banner.classList.remove('hidden');
        document.getElementById('dep-banner-name').textContent = `${client}'s Deposit`;
        document.getElementById('dep-banner-bal').textContent = peso(availDep);
        document.getElementById('dep-banner-detail').textContent =
          `Will auto-deduct ${peso(deduct)} • Remaining after save: ${peso(money(availDep - deduct))}`;
      } else {
        banner.classList.add('hidden');
      }

      const sortedCart = cart.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      if (sortedCart.length === 0) {
        listEl.innerHTML = `<p style="padding:1rem; text-align:center; font-size:0.75rem; color:var(--text-muted);">No items in receipt yet.</p>`;
      } else {
        listEl.innerHTML = sortedCart.map(c => `
          <div class="cart-item">
            <div style="min-width:0;">
              <div style="font-weight:700;" class="truncate">${esc(c.name)}</div>
              <div style="color:var(--text-muted);">${peso(c.price)} each</div>
            </div>
            <div class="qty-ctrl">
              <button type="button" onclick="changeQty('${c.id}', -1)" class="qty-btn">-</button>
              <span style="width:1.4rem; text-align:center; font-weight:800;">${c.qty}</span>
              <button type="button" onclick="changeQty('${c.id}', 1)" class="qty-btn">+</button>
              <span style="width:4rem; text-align:right; font-weight:800;">${peso(c.lineTotal === undefined ? c.price * c.qty : c.lineTotal)}</span>
            </div>
          </div>
        `).join('');
      }

      const deductRow = document.getElementById('cart-deduct-row');
      if (deduct > 0) {
        deductRow.classList.remove('hidden');
        document.getElementById('cart-deduct-val').textContent = `-${peso(deduct)}`;
      } else {
        deductRow.classList.add('hidden');
      }

      document.getElementById('cart-total-label').textContent = deduct > 0 ? 'Net Due After Deposit' : 'Receipt Total';
      document.getElementById('cart-total-val').textContent = peso(net);
      updateSaveLabel();
      updateCatalogCartCounts();
    }

    function closeDateMismatchModal() {
      document.getElementById('date-mismatch-modal').classList.add('hidden');
    }

    function confirmDateMismatchSave() {
      closeDateMismatchModal();
      saveTransaction(true);
    }

    function saveTransaction(dateMismatchConfirmed = false) {
      if (cart.length === 0) {
        showToast('Add at least one item first');
        return;
      }

      const clientInput = document.getElementById('in-client');
      let client = clientInput.value.trim();

      if (paymentMode === 'Utang' && !client) {
        showToast('Enter borrower name for Utang');
        clientInput.focus();
        return;
      }
      const actualToday = todayISO();
      if (!dateMismatchConfirmed && selectedDate !== actualToday) {
        document.getElementById('date-mismatch-selected').textContent = fmtDate(selectedDate);
        document.getElementById('date-mismatch-today').textContent = fmtDate(actualToday);
        document.getElementById('date-mismatch-modal').classList.remove('hidden');
        return;
      }
      if (!client) client = 'Walk-in';

      const items = cart.map(c => {
        const item = {
          name: canonicalItemName(c.name),
          price: money(c.price),
          qty: Number(c.qty) || 1,
          lineTotal: money(c.lineTotal === undefined ? c.price * c.qty : c.lineTotal)
        };
        if (c.catalogId) item.catalogId = String(c.catalogId);
        if (c.isCustom && !c.catalogId) item.isCustom = true;
        return item;
      });
      const sub = getCartSubtotal();
      const deducted = deductDeposit(client, sub);
      const netDue = Math.max(0, money(sub - deducted));

      rememberClient(client);

      const effectiveType = paymentMode === 'Utang'
        ? netDue > 0 ? 'Utang' : 'Cash'
        : paymentMode === 'Online' ? 'Online' : 'Cash';

      if (effectiveType === 'Utang') {
        const sameDayUtang = state.txns.find(
          t => t.date === selectedDate && t.type === 'Utang' && t.client.toLowerCase() === client.toLowerCase()
        );
        if (sameDayUtang) {
          items.forEach(inc => {
            const ex = sameDayUtang.items.find(x =>
              normalizeItemName(x.name) === normalizeItemName(inc.name) &&
              (inc.isCustom
                ? x.isCustom && !x.catalogId
                : !x.isCustom || (inc.catalogId && x.catalogId === String(inc.catalogId)))
            );
            if (ex) {
              const previousQty = Number(ex.qty) || 0;
              const addedQty = Number(inc.qty) || 0;
              const combinedQty = previousQty + addedQty;
              const previousLineTotal = ex.lineTotal === undefined
                ? ex.price * previousQty
                : Number(ex.lineTotal) || 0;
              ex.lineTotal = money(previousLineTotal + inc.lineTotal);
              ex.price = combinedQty ? money(ex.lineTotal / combinedQty) : 0;
              ex.qty = combinedQty;
              ex.name = canonicalItemName(inc.name);
              if (inc.catalogId) {
                ex.catalogId = String(inc.catalogId);
                delete ex.isCustom;
              }
            } else {
              sameDayUtang.items.push({ ...inc, name: canonicalItemName(inc.name) });
            }
          });
          sameDayUtang.subtotal = money((sameDayUtang.subtotal || sameDayUtang.total) + sub);
          sameDayUtang.depositDeducted = money((sameDayUtang.depositDeducted || 0) + deducted);
          sameDayUtang.total = money(sameDayUtang.total + netDue);
          sameDayUtang.updatedAt = new Date().toISOString();

          cart = [];
          clientInput.value = '';
          saveState();
          renderAll();
          showToast(`Merged into ${sameDayUtang.client}'s utang (${peso(sameDayUtang.total)})`);
          return;
        }
      }

      state.txns.push({
        id: 'txn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        date: selectedDate,
        client,
        type: effectiveType,
        items,
        subtotal: sub,
        depositDeducted: deducted,
        total: netDue,
        createdAt: new Date().toISOString()
      });

      cart = [];
      clientInput.value = '';
      saveState();
      renderAll();
      showToast(effectiveType === 'Utang'
        ? `Saved utang for ${client}`
        : effectiveType === 'Online'
          ? `Saved online payment (${peso(netDue)})`
          : `Saved cash sale (${peso(netDue)})`);
    }

    async function deleteTxn(id) {
      const txn = state.txns.find(t => t.id === id);
      if (!txn) return;
      const type = txn.type === 'Utang' ? 'Utang' : 'sale';
      const authorized = await requireActionPassword({
        title: `Delete this ${type}?`,
        message: `This removes the ${type} for ${txn.client} dated ${fmtDate(txn.date)} and any linked payments.`,
        confirmLabel: 'Delete record',
        danger: true
      });
      if (!authorized) return;
      state.txns = state.txns.filter(t => t.id !== id);
      state.payments = state.payments.filter(p => p.txnId !== id);
      saveState();
      renderAll();
      showToast('Record deleted');
    }

    // Utang Payments
    function openPayModal(txnId) {
      const txn = state.txns.find(t => t.id === txnId);
      if (!txn) return;
      const info = getUtangInfo(txn);
      payingTxnId = txnId;
      document.getElementById('pay-sub').textContent = `Borrower: ${txn.client}`;
      document.getElementById('pay-orig-date').textContent = fmtDate(txn.date);
      document.getElementById('pay-rem-bal').textContent = peso(info.remaining);
      document.getElementById('pay-amount').max = info.remaining.toFixed(2);
      document.getElementById('pay-amount').value = info.remaining.toFixed(2);
      document.getElementById('pay-date').value = TODAY;
      document.getElementById('pay-modal').classList.remove('hidden');
    }

    function closePayModal() {
      payingTxnId = null;
      document.getElementById('pay-modal').classList.add('hidden');
    }

    function setFullPayAmount() {
      const txn = state.txns.find(t => t.id === payingTxnId);
      if (!txn) return;
      document.getElementById('pay-amount').value = getUtangInfo(txn).remaining.toFixed(2);
    }

    async function confirmPay(e) {
      e.preventDefault();
      const txn = state.txns.find(t => t.id === payingTxnId);
      if (!txn) return;
      const info = getUtangInfo(txn);
      const amt = money(parseFloat(document.getElementById('pay-amount').value));
      const paidDate = document.getElementById('pay-date').value || TODAY;

      if (isNaN(amt) || amt <= 0 || amt > info.remaining + 0.009) {
        showToast('Enter a valid payment within remaining balance');
        return;
      }
      const authorized = await requireActionPassword({
        title: 'Save this payment?',
        message: `Record ${peso(amt)} for ${txn.client} on ${fmtShort(paidDate)}.`,
        confirmLabel: 'Save payment'
      });
      if (!authorized) return;

      state.payments.push({
        id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        txnId: txn.id,
        client: txn.client,
        origDate: txn.date,
        paidDate,
        amount: amt,
        createdAt: new Date().toISOString()
      });

      saveState();
      closePayModal();
      renderAll();
      showToast(`Recorded ${peso(amt)} payment on ${fmtShort(paidDate)}`);
    }

    function getSelectedUtangTransactions() {
      return state.txns.filter(txn =>
        txn.type === 'Utang' &&
        selectedUtangBorrowers.has(String(txn.client || '').trim().toLowerCase()) &&
        getUtangInfo(txn).remaining > 0.009
      );
    }

    function getUtangBorrowerNames(transactions) {
      const names = new Map();
      transactions.forEach(txn => {
        const key = String(txn.client || '').trim().toLowerCase();
        if (!names.has(key)) names.set(key, txn.client);
      });
      return Array.from(names.values());
    }

    function updateUtangSelectionSummary() {
      const activeBorrowers = new Set(state.txns
        .filter(txn => txn.type === 'Utang' && getUtangInfo(txn).remaining > 0.009)
        .map(txn => String(txn.client || '').trim().toLowerCase()));
      Array.from(selectedUtangBorrowers).forEach(key => {
        if (!activeBorrowers.has(key)) selectedUtangBorrowers.delete(key);
      });

      const selectedTransactions = getSelectedUtangTransactions();
      const selectedNames = getUtangBorrowerNames(selectedTransactions);
      const total = money(selectedTransactions.reduce((sum, txn) => sum + getUtangInfo(txn).remaining, 0));
      const summary = document.getElementById('selected-utang-summary');
      const totalSummary = document.getElementById('selected-utang-total');
      const clearButton = document.getElementById('btn-clear-selected-utangs');
      const payButton = document.getElementById('btn-pay-selected-utangs');

      summary.textContent = selectedNames.length
        ? `${selectedNames.length} selected (${selectedNames.join(', ')})`
        : 'Select borrowers to total their outstanding Utang.';
      totalSummary.textContent = `Total outstanding: ${peso(total)}`;
      totalSummary.hidden = selectedNames.length === 0;
      clearButton.disabled = selectedNames.length === 0;
      payButton.disabled = selectedNames.length === 0;
    }

    function toggleUtangBorrowerSelection(clientKey, selected) {
      const key = String(clientKey || '').trim().toLowerCase();
      if (selected) {
        selectedUtangBorrowers.add(key);
      } else {
        selectedUtangBorrowers.delete(key);
      }
      updateUtangSelectionSummary();
    }

    function clearSelectedUtangBorrowers() {
      selectedUtangBorrowers.clear();
      renderLedger();
    }

    function openBulkPayModal() {
      const selectedTransactions = getSelectedUtangTransactions();
      if (selectedTransactions.length === 0) {
        updateUtangSelectionSummary();
        showToast('Select at least one borrower with an outstanding Utang');
        return;
      }

      const selectedNames = getUtangBorrowerNames(selectedTransactions);
      document.getElementById('bulk-pay-summary').textContent =
        `This will fully settle the remaining Utang for ${selectedNames.join(', ')}.`;
      document.getElementById('bulk-pay-total').textContent = peso(
        selectedTransactions.reduce((sum, txn) => sum + getUtangInfo(txn).remaining, 0)
      );
      document.getElementById('bulk-pay-date').value = todayISO();
      document.getElementById('bulk-pay-modal').classList.remove('hidden');
    }

    function closeBulkPayModal() {
      document.getElementById('bulk-pay-modal').classList.add('hidden');
    }

    async function confirmBulkPay(e) {
      e.preventDefault();
      const selectedTransactions = getSelectedUtangTransactions();
      const paidDate = document.getElementById('bulk-pay-date').value;
      if (selectedTransactions.length === 0 || !isDateKey(paidDate)) {
        showToast('Select outstanding borrowers and a valid payment date');
        return;
      }
      const authorized = await requireActionPassword({
        title: 'Pay all selected borrowers?',
        message: `This will record a total payment of ${peso(money(selectedTransactions.reduce((sum, txn) => sum + getUtangInfo(txn).remaining, 0)))}.`,
        confirmLabel: 'Pay all selected'
      });
      if (!authorized) return;

      const total = money(selectedTransactions.reduce((sum, txn) => sum + getUtangInfo(txn).remaining, 0));
      const createdAt = new Date().toISOString();
      selectedTransactions.forEach(txn => {
        const remaining = getUtangInfo(txn).remaining;
        if (remaining <= 0.009) return;
        state.payments.push({
          id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          txnId: txn.id,
          client: txn.client,
          origDate: txn.date,
          paidDate,
          amount: remaining,
          createdAt
        });
      });

      const borrowerCount = getUtangBorrowerNames(selectedTransactions).length;
      selectedUtangBorrowers.clear();
      saveState();
      closeBulkPayModal();
      renderAll();
      showToast(`Recorded ${peso(total)} to settle ${borrowerCount} borrower${borrowerCount === 1 ? '' : 's'}`);
    }

function renderLedger() {
      const depWrap = document.getElementById('ledger-deposits');
      const byClient = {};
      state.deposits.forEach(d => {
        const k = d.client.toLowerCase();
        if (!byClient[k]) byClient[k] = { client: d.client };
      });
      const depList = Object.values(byClient);
      depWrap.innerHTML = depList.length === 0
        ? `<p style="font-size:0.75rem; color:var(--text-muted);">No client deposits.</p>`
        : depList.map(d => {
          const summary = getDepositSummary(d.client);
          return `
            <div class="ledger-deposit-record">
              <div class="ledger-deposit-details">
                <strong class="ledger-deposit-client">${esc(d.client)}</strong>
                <div class="ledger-deposit-breakdown">
                  <span>Deposited: <strong>${peso(summary.deposited)}</strong></span>
                  <span>Returned: <strong>${peso(summary.returned)}</strong></span>
                  <span>Spent: <strong>${peso(summary.spent)}</strong></span>
                </div>
              </div>
              <div class="ledger-deposit-actions">
                <div class="ledger-deposit-remaining">
                  <span>Balance remaining</span>
                  <strong>${peso(summary.remaining)}</strong>
                </div>
                ${summary.remaining > 0 ? `<button type="button" onclick="returnRemainingCash(this.dataset.client)" data-client="${esc(d.client)}" class="btn btn-soft ledger-deposit-return">Return Balance</button>` : ''}
              </div>
            </div>
          `;
        }).join('');

      const filter = (document.getElementById('ledger-filter').value || '').trim().toLowerCase();
      const utangWrap = document.getElementById('ledger-utangs');
      const utangs = state.txns.filter(t => t.type === 'Utang' && (!filter || t.client.toLowerCase().includes(filter)));

      if (utangs.length === 0) {
        utangWrap.innerHTML = `<p style="font-size:0.75rem; color:var(--text-muted);">No utang records.</p>`;
        updateUtangSelectionSummary();
        return;
      }

      const byStatus = {
        unpaid: new Map(),
        paid: new Map()
      };
      utangs.forEach(txn => {
        const key = String(txn.client || '').trim().toLowerCase();
        const info = getUtangInfo(txn);
        const status = info.settled ? 'paid' : 'unpaid';
        const borrowers = byStatus[status];
        if (!borrowers.has(key)) borrowers.set(key, { key, client: txn.client, transactions: [], remaining: 0, paid: 0 });
        const borrower = borrowers.get(key);
        borrower.transactions.push(txn);
        borrower.remaining = money(borrower.remaining + info.remaining);
        borrower.paid = money(borrower.paid + info.paid);
      });

      const renderBorrowers = (borrowers, isPaid) => Array.from(borrowers.values())
        .sort((a, b) => a.client.localeCompare(b.client, undefined, { sensitivity: 'base' }))
        .map(borrower => {
          const checked = selectedUtangBorrowers.has(borrower.key);
          const records = borrower.transactions.map(txn => {
            const info = getUtangInfo(txn);
            const itemsStr = groupItemsByName(txn.items)
              .map(item => `${item.name} (${item.qty}x ${peso(item.price)})`)
              .join(', ');
            return `
              <div class="ledger-utang-record ${info.settled ? 'is-paid' : 'is-unpaid'}">
                <div class="ledger-utang-info">
                  <span class="ledger-utang-date">Date: ${fmtDate(txn.date)}</span>
                  <div class="ledger-utang-items">${esc(itemsStr)}</div>
                </div>
                <div class="ledger-utang-record-actions">
                  <strong class="ledger-record-balance ${info.settled ? 'is-paid' : 'is-unpaid'}">${info.settled ? `Paid in full · ${peso(txn.total)}` : `Still owed · ${peso(info.remaining)}`}</strong>
                  ${!info.settled ? `<button type="button" onclick="openPayModal('${txn.id}')" class="btn btn-emerald">Record Payment</button>` : ''}
                </div>
              </div>
            `;
          }).join('');
          const borrowerName = isPaid
            ? `<strong>${esc(borrower.client)}</strong>`
            : `<label class="ledger-select-borrower"><input type="checkbox" data-borrower="${esc(borrower.key)}" onchange="toggleUtangBorrowerSelection(this.dataset.borrower, this.checked)" ${checked ? 'checked' : ''} /><strong>${esc(borrower.client)}</strong></label>`;

          return `
            <section class="ledger-borrower-group ${isPaid ? 'is-paid' : 'is-unpaid'}">
              <div class="ledger-borrower-heading">
                <div class="ledger-borrower-identity">
                  ${borrowerName}
                  <span class="ledger-borrower-status ${isPaid ? 'is-paid' : 'is-unpaid'}">${isPaid ? 'PAID' : 'UNPAID'}</span>
                </div>
                <strong class="ledger-borrower-total ${isPaid ? 'is-paid' : 'is-unpaid'}">${isPaid ? `Total paid: ${peso(borrower.paid)}` : `Outstanding: ${peso(borrower.remaining)}`}</strong>
              </div>
              <div class="ledger-borrower-records">${records}</div>
            </section>
          `;
        }).join('');
      const renderStatusSection = (title, borrowers, isPaid, color) => `
        <section style="margin-top:0.65rem;">
          <h3 style="font-size:0.82rem; font-weight:800; color:${color}; border-bottom:1px solid var(--border); padding-bottom:0.35rem;">${title}</h3>
          ${borrowers.size ? renderBorrowers(borrowers, isPaid) : `<p style="font-size:0.75rem; color:var(--text-muted); padding:0.5rem 0;">No ${title.toLowerCase()} borrowers.</p>`}
        </section>
      `;

      utangWrap.innerHTML =
        renderStatusSection('Unpaid Utang', byStatus.unpaid, false, 'var(--rose)') +
        renderStatusSection('Paid Utang', byStatus.paid, true, 'var(--emerald)');

      updateUtangSelectionSummary();
    }
