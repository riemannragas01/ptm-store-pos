// PTM Store POS Tracker calendar, selected-day summaries, and activity views.

// Calendar & Daily Breakdowns
    function shiftMonth(delta) {
      viewMonth += delta;
      if (viewMonth < 0) { viewMonth = 11; viewYear--; }
      if (viewMonth > 11) { viewMonth = 0; viewYear++; }
      const maxD = new Date(viewYear, viewMonth + 1, 0).getDate();
      const curD = Math.min(Number(selectedDate.split('-')[2]) || 1, maxD);
      selectedDate = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(curD).padStart(2, '0')}`;
      renderAll();
    }

    function jumpToday() {
      selectedDate = TODAY;
      const [y, m] = TODAY.split('-').map(Number);
      viewYear = y;
      viewMonth = m - 1;
      renderAll();
    }

    function selectDay(iso) {
      selectedDate = iso;
      renderAll();
    }

    function shiftSelectedDay(delta) {
      const [year, month, day] = selectedDate.split('-').map(Number);
      const date = new Date(year, month - 1, day + delta);
      selectedDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      viewYear = date.getFullYear();
      viewMonth = date.getMonth();
      renderAll();
    }

    function renderCalendar() {
      const titleEl = document.getElementById('cal-month-title');
      titleEl.textContent = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

      const firstDay = new Date(viewYear, viewMonth, 1).getDay();
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

      const dayMap = {};
      const getSlot = (d) => {
        if (!dayMap[d]) dayMap[d] = { cash: 0, utang: 0 };
        return dayMap[d];
      };

      state.txns.forEach(t => {
        const slot = getSlot(t.date);
        if (t.type === 'Cash') slot.cash += t.total;
        if (t.type === 'Utang') slot.utang += getUtangInfoOnOriginDate(t).remaining;
      });
      state.payments.forEach(p => {
        getSlot(p.paidDate).cash += p.amount;
      });
      state.deposits.forEach(d => {
        if (d.date) getSlot(d.date).cash += (Number(d.amount) || 0);
      });
      state.depositReturns.forEach(r => {
        if (r.date) getSlot(r.date).cash -= (Number(r.amount) || 0);
      });

      const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
      const monthTotals = Object.entries(dayMap).reduce((totals, [date, info]) => {
        if (date.startsWith(monthPrefix)) {
          totals.cash += info.cash;
          totals.utang += info.utang;
        }
        return totals;
      }, { cash: 0, utang: 0 });
      document.getElementById('cal-month-cash').textContent = peso(money(monthTotals.cash));
      document.getElementById('cal-month-utang').textContent = peso(money(monthTotals.utang));

      let html = '';
      for (let i = 0; i < firstDay; i++) {
        html += `<div class="cal-day empty"></div>`;
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isSel = iso === selectedDate;
        const info = dayMap[iso];
        html += `
          <button type="button" onclick="selectDay('${iso}')" class="cal-day ${isSel ? 'selected' : ''}">
            <span style="font-size:0.75rem; font-weight:800;">${d}</span>
            <div style="overflow:hidden;">
              ${info && info.cash !== 0 ? `<div class="truncate" style="font-size:0.65rem; font-weight:800; color:${info.cash < 0 ? (isSel ? '#fecdd3' : 'var(--rose)') : (isSel ? '#a7f3d0' : 'var(--emerald)')};">${info.cash < 0 ? '-₱' : '₱'}${Math.round(Math.abs(info.cash))}</div>` : ''}
              ${info && info.utang > 0 ? `<div class="truncate" style="font-size:0.62rem; font-weight:700; color:${isSel ? '#fde68a' : 'var(--amber)'};">₱${Math.round(info.utang)}</div>` : ''}
            </div>
          </button>
        `;
      }
      document.getElementById('cal-days').innerHTML = html;
    }

    function renderPurchasedItemsSummary(dayTxns) {
      document.getElementById('sum-items-date').textContent = selectedDate;
      const wrap = document.getElementById('purchased-items-table-wrap');

      const map = new Map();
      let units = 0;
      let totalAmt = 0;
      const onlinePayment = money(dayTxns.reduce((sum, txn) =>
        txn.type === 'Online' ? sum + (Number(txn.total) || 0) : sum, 0));
      const dayUtang = money(dayTxns.reduce((sum, t) => {
        if (t.type !== 'Utang') return sum;
        return sum + getUtangInfoOnOriginDate(t).remaining;
      }, 0));
      const paymentsFromEarlierUtangs = state.payments.reduce((sum, payment) => {
        if (payment.paidDate !== selectedDate) return sum;
        const txn = state.txns.find(transaction => transaction.id === payment.txnId);
        return txn && txn.type === 'Utang' && txn.date !== selectedDate
          ? sum + (Number(payment.amount) || 0)
          : sum;
      }, 0);
      const totalUtangPaid = money(paymentsFromEarlierUtangs);

      dayTxns.forEach(t => {
        (t.items || []).forEach(it => {
          const qty = Number(it.qty) || 1;
          const price = money(it.price);
          const line = money(it.lineTotal === undefined ? qty * price : Number(it.lineTotal) || 0);
          units += qty;
          totalAmt = money(totalAmt + line);

          const cleanName = canonicalItemName(it.name);
          const itemKey = normalizeItemName(cleanName);
          if (!map.has(itemKey)) {
            map.set(itemKey, { name: cleanName, qty: 0, paidQty: 0, unpaidQty: 0, line: 0 });
          }
          const itemSummary = map.get(itemKey);
          itemSummary.qty += qty;
          if (t.type === 'Utang' && !getUtangInfoOnOriginDate(t).settled) itemSummary.unpaidQty += qty;
          else itemSummary.paidQty += qty;
          itemSummary.line = money(itemSummary.line + line);
        });
      });
      const totalSalesMoney = money(totalAmt - dayUtang + paymentsFromEarlierUtangs);
      const totalCash = money(totalSalesMoney - onlinePayment);
      document.getElementById('sum-items-units').textContent = `${units} unit${units === 1 ? '' : 's'}`;

      const rows = Array.from(map.values()).map(item => ({
        ...item,
        price: item.qty ? money(item.line / item.qty) : 0
      })).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      );

      if (rows.length === 0) {
        wrap.innerHTML = `
          <p style="font-size:0.72rem; color:var(--text-muted); padding:0.5rem 0;">No purchased items on this date.</p>
          <div class="sum-total-bar" style="background:var(--sky-soft); color:#075985;"><span>Total Online Payment</span><span>${peso(onlinePayment)}</span></div>
          <div class="sum-total-bar"><span>Total Cash</span><span>${peso(totalCash)}</span></div>
          ${totalUtangPaid > 0
            ? `<div class="sum-total-bar" style="background:var(--emerald-soft); color:var(--emerald);"><span>Previous Utang Paid</span><span>${peso(totalUtangPaid)}</span></div>`
            : ''}
          <div class="sum-total-bar" style="background:var(--emerald-soft); color:var(--emerald);"><span>Total Sales Money (Cash + Online)</span><span>${peso(totalSalesMoney)}</span></div>
        `;
        return;
      }

      wrap.innerHTML = `
        <div class="daily-summary-table-wrap">
          <table class="sum-table">
            <thead>
              <tr>
                <th>Item (A–Z)</th>
                <th class="num">Qty</th>
                <th class="num paid-column">Paid</th>
                <th class="num">Unpaid Utang</th>
                <th class="num">Price</th>
                <th class="num">Total</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td style="font-weight:700;">${esc(r.name)}</td>
                  <td class="num">${r.qty}</td>
                  <td class="num paid-column">${r.paidQty}</td>
                  <td class="num">${r.unpaidQty}</td>
                  <td class="num">${peso(r.price)}</td>
                  <td class="num" style="font-weight:800;">${peso(r.line)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="sum-total-bar">
          <span>Total of Purchased Items</span>
          <span>${peso(totalAmt)}</span>
        </div>
        <div class="sum-total-bar" style="background:var(--amber-soft); color:var(--amber);">
          <span>Utang</span>
          <span>-${peso(dayUtang)}</span>
        </div>
        <div class="sum-total-bar" style="background:var(--sky-soft); color:#075985;">
          <span>Total Online Payment</span>
          <span>${peso(onlinePayment)}</span>
        </div>
        <div class="sum-total-bar">
          <span>Total Cash</span>
          <span>${peso(totalCash)}</span>
        </div>
        ${totalUtangPaid > 0 ? `
        <div class="sum-total-bar" style="background:var(--emerald-soft); color:var(--emerald);">
          <span>Previous Utang Paid</span>
          <span>${peso(totalUtangPaid)}</span>
        </div>
        ` : ''}
        <div class="sum-total-bar" style="background:var(--emerald-soft); color:var(--emerald);">
          <span>Total Sales Money (Cash + Online)</span>
          <span>${peso(totalSalesMoney)}</span>
        </div>
      `;
    }

    function renderDailyInventorySummary() {
      const wrap = document.getElementById('daily-inventory-summary');
      const weekStart = getWeeklyMonday(selectedDate);
      const weekDates = getWeeklyDates(weekStart);
      const dayIndex = weekDates.indexOf(selectedDate);
      const categories = getWeeklyItems();
      const items = categories.reduce((all, category) => all.concat(category.items), []);
      const sales = getWeeklySales(weekDates, items);
      const inventoryByItem = new Map(items.map(item => [
        item.key,
        getWeeklyDailyInventory(weekStart, item, weekDates, sales.get(item.key) || Array(7).fill(0))[dayIndex]
      ]));
      const displayCount = value => value === null || value === undefined || value === '' ? '—' : String(value);
      const categoryRows = categories.map(category => `
        <tbody>
          <tr><th colspan="10">${esc(category.name)}</th></tr>
          ${category.items.map(item => {
            const inventory = inventoryByItem.get(item.key);
            const variance = inventory.variance;
            const varianceLabel = variance === null ? '—' : variance > 0 ? `+${variance}` : String(variance);
            const varianceClass = variance === null
              ? ''
              : variance < 0 ? 'weekly-variance-shortage' : variance > 0 ? 'weekly-variance-surplus' : 'weekly-variance-balanced';
            return `
              <tr>
                <td style="font-weight:700;">${esc(item.name)}</td>
                <td class="num">${displayCount(getWeeklyStorageRoomStock(item.key))}</td>
                <td class="num">${displayCount(inventory.beginningStock)}</td>
                <td class="num">${Number(inventory.receivedQty) || 0}</td>
                <td class="num">${inventory.sold}</td>
                <td class="num">${displayCount(inventory.expectedEndingStock)}</td>
                <td class="num">${displayCount(inventory.totalStock)}</td>
                <td class="num">${displayCount(inventory.totalEndingStock)}</td>
                <td class="num">${displayCount(inventory.actualEndingStock)}</td>
                <td class="num weekly-variance ${varianceClass}">${esc(varianceLabel)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      `).join('');

      wrap.innerHTML = `
        <div class="daily-summary-table-wrap">
          <table class="sum-table">
            <thead>
              <tr>
                <th>Item</th>
                <th class="num">Stocks</th>
                <th class="num">Beginning</th>
                <th class="num">Received</th>
                <th class="num">Sold<br>Cash + Utang</th>
                <th class="num">Expected End</th>
                <th class="num">Total Stock</th>
                <th class="num">End Stock</th>
                <th class="num">Counted End</th>
                <th class="num">Kulang / Subra</th>
              </tr>
            </thead>
            ${categoryRows}
          </table>
        </div>
      `;
      if (weeklyStockMigrationChanged) {
        weeklyStockMigrationChanged = false;
        saveWeeklyStockState();
      }
    }

    function renderActivity() {
      document.getElementById('act-date-label').textContent = selectedDate;
      document.getElementById('daily-summaries-date').textContent = `(${fmtDate(selectedDate)})`;
      const list = document.getElementById('activity-list');

      const dayTxns = state.txns.filter(t => t.date === selectedDate);
      const dayPays = state.payments.filter(p => p.paidDate === selectedDate);
      const dayDeps = state.deposits.filter(d => d.date === selectedDate);
      const dayReturns = state.depositReturns.filter(r => r.date === selectedDate);

      renderPurchasedItemsSummary(dayTxns);
      renderDailyInventorySummary();
      renderUtangBorrowersSummary(dayTxns, dayPays);
      renderDepositorSummary(dayTxns);

      if (dayTxns.length === 0 && dayPays.length === 0 && dayDeps.length === 0 && dayReturns.length === 0) {
        list.innerHTML = `<p style="padding:1.5rem; text-align:center; font-size:0.75rem; color:var(--text-muted);">No activity on ${fmtDate(selectedDate)}.</p>`;
        return;
      }

      let html = '';

      dayDeps.forEach(d => {
        html += `
          <div class="act-row act-row-deposit">
            <div>
              <span class="tag tag-dep">DEPOSIT</span>
              <strong style="margin-left:0.35rem;">${esc(d.client)}</strong>
              <div style="color:var(--text-muted); margin-top:0.2rem;">Remaining balance: ${peso(d.remaining)}</div>
              <div class="activity-time">${activityTimeLabel(d)}</div>
            </div>
            <div style="text-align:right; font-weight:800; color:var(--sky);">+${peso(d.amount)}</div>
          </div>
        `;
      });

      dayReturns.forEach(r => {
        html += `
          <div class="act-row act-row-refund">
            <div>
              <span class="tag tag-utang">CASH REFUND</span>
              <strong style="margin-left:0.35rem;">${esc(r.client)}</strong>
              <div style="color:var(--text-muted); margin-top:0.2rem;">Returned remaining client deposit</div>
              <div class="activity-time">${activityTimeLabel(r)}</div>
            </div>
            <div style="text-align:right; font-weight:800; color:var(--rose);">-${peso(r.amount)}</div>
          </div>
        `;
      });

      dayPays.forEach(p => {
        const txn = state.txns.find(t => t.id === p.txnId);
        const statusAsOfDate = txn ? getUtangInfoAsOf(txn, selectedDate) : null;
        const paymentLabel = txn && txn.date !== selectedDate
          ? 'PREVIOUS UTANG PAID'
          : statusAsOfDate && statusAsOfDate.settled
            ? 'SETTLED'
            : 'UTANG PAYMENT';
        const paymentDetail = txn
          ? `For ${fmtShort(txn.date)} utang · ${statusAsOfDate.settled ? `Paid on ${fmtDate(selectedDate)}` : `Remaining ${peso(statusAsOfDate.remaining)}`}`
          : `For ${fmtShort(p.origDate)} utang`;
        const paymentClass = statusAsOfDate && statusAsOfDate.settled ? 'act-row-paid' : 'act-row-partial';
        html += `
          <div class="act-row ${paymentClass}">
            <div>
              <span class="tag ${statusAsOfDate && statusAsOfDate.settled ? 'tag-paid' : 'tag-dep'}">${paymentLabel}</span>
              <strong style="margin-left:0.35rem;">${esc(p.client)}</strong>
              <div style="color:var(--text-muted); margin-top:0.2rem;">${paymentDetail}</div>
              <div class="activity-time">${activityTimeLabel(p)}</div>
            </div>
            <div style="text-align:right; font-weight:800; color:var(--emerald);">+${peso(p.amount)}</div>
          </div>
        `;
      });

      dayTxns.forEach(t => {
        const itemsText = groupItemsByName(t.items)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
          .map(i => `${i.name} (${i.qty}x ${peso(i.price)})`)
          .join(', ');

        if (t.type === 'Cash' || t.type === 'Online') {
          const onlinePayment = t.type === 'Online';
          html += `
            <div class="act-row act-row-cash">
              <div style="min-width:0;">
                <span class="tag ${onlinePayment ? 'tag-online' : 'tag-cash'}">${onlinePayment ? 'ONLINE PAYMENT' : 'CASH'}</span>
                <strong style="margin-left:0.35rem;">${esc(t.client)}</strong>
                <div style="color:var(--text-muted); margin-top:0.2rem;">${esc(itemsText)}</div>
                <div class="activity-time">${activityTimeLabel(t)}</div>
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <div style="font-weight:800;">${peso(t.total)}</div>
                <button type="button" onclick="deleteTxn('${t.id}')" class="mini-btn" style="margin-top:0.2rem;">Delete</button>
              </div>
            </div>
          `;
        } else {
          const info = getUtangInfo(t);
          const originDateInfo = getUtangInfoOnOriginDate(t);
          const settledDate = getUtangSettledDate(t);
          const paidLater = settledDate && settledDate !== t.date;
          const activityClass = info.settled ? 'act-row-paid' : info.paid > 0 ? 'act-row-partial' : 'act-row-unpaid';
          const statusLabel = originDateInfo.settled ? 'SETTLED' : 'UTANG';
          html += `
            <div class="act-row ${activityClass}">
              <div style="min-width:0;">
                <span class="tag ${originDateInfo.settled ? 'tag-paid' : 'tag-utang'}">${statusLabel}</span>
                <strong style="margin-left:0.35rem;">${esc(t.client)}</strong>
                <div style="color:var(--text-muted); margin-top:0.2rem;">${esc(itemsText)}</div>
                <div class="activity-time">${activityTimeLabel(t)}</div>
                ${!originDateInfo.settled ? `<div style="color:var(--rose); font-weight:700; margin-top:0.15rem;">Utang on ${fmtShort(t.date)}: ${peso(originDateInfo.remaining)}</div>` : `<div style="color:var(--emerald); font-weight:700; margin-top:0.15rem;">Paid on ${fmtShort(t.date)}</div>`}
                ${paidLater ? `<div style="margin-top:0.25rem;"><span class="tag tag-paid">Paid on ${fmtDate(settledDate)}</span></div>` : ''}
                ${!info.settled && info.paid > originDateInfo.paid ? `<div style="color:var(--text-muted); margin-top:0.15rem;">Current remaining: ${peso(info.remaining)}</div>` : ''}
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <div style="font-weight:800;">${peso(t.total)}</div>
                ${!info.settled ? `<button type="button" onclick="openPayModal('${t.id}')" class="btn btn-emerald" style="padding:0.25rem 0.55rem; font-size:0.7rem; margin-top:0.25rem;">Pay</button>` : ''}
                <button type="button" onclick="deleteTxn('${t.id}')" class="mini-btn" style="margin-top:0.25rem;">Delete</button>
              </div>
            </div>
          `;
        }
      });

      list.innerHTML = html;
    }

    function renderUtangBorrowersSummary(dayTxns, dayPays) {
      const wrap = document.getElementById('utang-borrowers-summary');
      const borrowers = dayTxns.filter(t => t.type === 'Utang');
      const unpaid = [];
      const settled = [];
      const utangPaid = [];
      const byClient = {};
      borrowers.forEach(t => {
        const key = String(t.client || '').trim().toLowerCase();
        if (!byClient[key]) byClient[key] = { client: t.client, amount: 0, paid: 0, remaining: 0, items: [] };
        const originInfo = getUtangInfoOnOriginDate(t);
        byClient[key].amount = money(byClient[key].amount + (Number(t.total) || 0));
        byClient[key].paid = money(byClient[key].paid + originInfo.paid);
        byClient[key].remaining = money(byClient[key].remaining + originInfo.remaining);
        byClient[key].items.push(...(t.items || []));
      });

      const renderBorrower = borrower => {
        const items = groupItemsByName(borrower.items)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
          .map(i => `${esc(i.name)} (${i.qty}x ${peso(i.price)})`)
          .join(', ');
        return `
          <div class="daily-summary-record daily-summary-utang-card ${borrower.cardClass}">
            <div class="daily-summary-record-heading">
              <strong>${esc(borrower.client)}</strong>
              <strong class="c-amber">${peso(borrower.amount)}</strong>
            </div>
            <div style="color:var(--text-muted); margin-top:0.15rem;">${items || 'No item details'}</div>
            <div class="summary-status-row">
              <span class="tag ${borrower.className}">${borrower.label}</span>
              <span class="summary-status-detail">Paid ${peso(borrower.paid)} · Remaining ${peso(borrower.remaining)}</span>
            </div>
          </div>
        `;
      };

      Object.values(byClient).forEach(borrower => {
        if (borrower.remaining <= 0.009) {
          settled.push({
            ...borrower,
            label: 'SETTLED',
            className: 'tag-paid',
            cardClass: 'daily-summary-utang-card-paid'
          });
        } else {
          unpaid.push({
            ...borrower,
            label: 'UNPAID',
            className: 'tag-utang',
            cardClass: 'daily-summary-utang-card-unpaid'
          });
        }
      });

      const utangPaidByClient = {};
      (dayPays || []).forEach(payment => {
        const txn = state.txns.find(t => t.id === payment.txnId);
        if (!txn || txn.type !== 'Utang' || txn.date === selectedDate) return;
        const key = String(txn.client || payment.client || '').trim().toLowerCase();
        if (!utangPaidByClient[key]) {
          utangPaidByClient[key] = {
            client: txn.client || payment.client || 'Borrower',
            amount: 0,
            paid: 0,
            remaining: 0,
            items: [],
            label: 'UTANG PAID',
            className: 'tag-dep',
            cardClass: 'daily-summary-utang-card-partial'
          };
        }
        const paidAmount = money(Number(payment.amount) || 0);
        utangPaidByClient[key].amount = money(utangPaidByClient[key].amount + paidAmount);
        utangPaidByClient[key].paid = money(utangPaidByClient[key].paid + paidAmount);
        utangPaidByClient[key].items.push(...(txn.items || []));
      });
      Object.values(utangPaidByClient).forEach(borrower => utangPaid.push(borrower));

      const sortBorrowers = borrowers => borrowers.sort((a, b) =>
        a.client.localeCompare(b.client, undefined, { sensitivity: 'base' })
      );
      const renderGroup = (title, group, color, groupClass) => `
        <section class="daily-utang-group ${groupClass}" style="margin-top:0.4rem;">
          <h4 style="font-size:0.72rem; font-weight:800; color:${color}; margin-bottom:0.2rem;">${title}</h4>
          ${group.length ? sortBorrowers(group).map(renderBorrower).join('') : `<p style="font-size:0.7rem; color:var(--text-muted); padding:0.25rem 0;">No ${title.toLowerCase()}.</p>`}
        </section>
      `;
      wrap.innerHTML =
        renderGroup('Previous Utang Paid', utangPaid, 'var(--sky)', 'daily-utang-group-utang-paid') +
        renderGroup('Unpaid', unpaid, 'var(--rose)', 'daily-utang-group-unpaid') +
        renderGroup('Settled', settled, 'var(--emerald)', 'daily-utang-group-paid');
    }

    function renderDepositorSummary(dayTxns) {
      const wrap = document.getElementById('deposit-purchases-summary');
      const purchases = dayTxns.filter(t => (Number(t.depositDeducted) || 0) > 0);
      if (purchases.length === 0) {
        wrap.innerHTML = `<p style="font-size:0.72rem; color:var(--text-muted);">No client deposits were used on this date.</p>`;
        return;
      }

      const byClient = {};
      purchases.forEach(t => {
        const key = String(t.client || '').trim().toLowerCase();
        if (!byClient[key]) byClient[key] = { client: t.client, amount: 0, items: [] };
        const borrower = byClient[key];
        borrower.amount = money(borrower.amount + (Number(t.depositDeducted) || 0));
        borrower.items.push(...(t.items || []));
      });

      wrap.innerHTML = Object.values(byClient).map(depositor => {
        const items = groupItemsByName(depositor.items)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
          .map(item => `${esc(item.name)} (${item.qty}x ${peso(item.price)})`)
          .join(', ');
        const depositSummary = getDepositSummary(depositor.client);
        const hasReturnedCash = depositSummary.returned > 0;
        const returnStatus = hasReturnedCash
          ? { label: 'RETURNED', className: 'tag-paid' }
          : { label: 'NOT RETURNED', className: 'tag-utang' };
        const returnDetail = hasReturnedCash
          ? `Cash returned: ${peso(depositSummary.returned)} · Current balance: ${peso(depositSummary.remaining)}`
          : depositSummary.remaining > 0
            ? `No cash returned · Current balance: ${peso(depositSummary.remaining)}`
            : 'Deposit spent · No cash returned';
        return `
          <div class="daily-summary-record" style="padding:0.45rem 0; border-bottom:1px solid var(--border); font-size:0.75rem;">
            <div class="daily-summary-record-heading">
              <strong>${esc(depositor.client)}</strong>
              <strong class="c-sky">Deposit used: ${peso(depositor.amount)}</strong>
            </div>
            <div style="color:var(--text-muted); margin-top:0.15rem;">Items purchased: ${items || 'No item details'}</div>
            <div class="summary-status-row">
              <span class="tag ${returnStatus.className}">${returnStatus.label}</span>
              <span class="summary-status-detail">${returnDetail}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    function toggleDailySummaries() {
      const modal = document.getElementById('daily-summaries-modal');
      const button = document.getElementById('btn-toggle-daily-summaries');
      const expanded = modal.classList.contains('hidden');

      modal.classList.toggle('hidden', !expanded);
      button.setAttribute('aria-expanded', String(expanded));
    }

    function printDailySummaries() {
      const previousTitle = document.title;
      const [year, month, day] = selectedDate.split('-').map(Number);
      const printTitle = new Date(year, month - 1, day).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      });
      const cleanup = () => {
        document.body.classList.remove('daily-summaries-printing');
        document.title = previousTitle;
      };
      document.title = printTitle;
      document.body.classList.add('daily-summaries-printing');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      window.setTimeout(cleanup, 2000);
    }

    function renderSummary() {
      let dayCash = 0;
      let dayUtang = 0;
      let totalUtang = 0;
      let unpaidCount = 0;

      state.txns.forEach(t => {
        if (t.type === 'Cash' && t.date === selectedDate) dayCash += t.total;
        if (t.type === 'Utang') {
          const info = getUtangInfo(t);
          if (!info.settled) {
            totalUtang += info.remaining;
            unpaidCount++;
          }
          if (t.date === selectedDate) dayUtang += getUtangInfoOnOriginDate(t).remaining;
        }
      });

      state.payments.forEach(p => {
        if (p.paidDate === selectedDate) dayCash += p.amount;
      });

      state.deposits.forEach(d => {
        if (d.date === selectedDate) dayCash += (Number(d.amount) || 0);
      });
      state.depositReturns.forEach(r => {
        if (r.date === selectedDate) dayCash -= (Number(r.amount) || 0);
      });

      document.getElementById('lbl-day-cash').textContent = `Cash Collected (${fmtShort(selectedDate)})`;
      document.getElementById('val-day-cash').textContent = peso(dayCash);
      document.getElementById('lbl-day-utang').textContent = `Day Unpaid Utang (${fmtShort(selectedDate)})`;
      document.getElementById('val-day-utang').textContent = peso(dayUtang);
      document.getElementById('activity-total-money').textContent = peso(dayCash);
      document.getElementById('activity-current-utang').textContent = peso(dayUtang);
      document.getElementById('val-deposits').textContent = peso(getTotalDeposits());
      document.getElementById('val-total-utang').textContent = peso(totalUtang);
      document.getElementById('pos-date').textContent = selectedDate;

      const badge = document.getElementById('unpaid-badge');
      if (unpaidCount > 0) {
        badge.textContent = unpaidCount;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

function renderAll() {
      renderCatalog();
      renderCart();
      renderSummary();
      renderCalendar();
      renderActivity();
      renderClients();
      if (!document.getElementById('view-ledger').classList.contains('hidden')) {
        renderLedger();
      }
      if (typeof renderBreakdown === 'function' &&
          !document.getElementById('view-breakdown').classList.contains('hidden')) {
        renderBreakdown();
      }
      if (typeof renderCourtPOS === 'function' &&
          !document.getElementById('view-court-pos').classList.contains('hidden')) {
        renderCourtPOS();
      }
      if (typeof renderCashLedger === 'function' &&
          !document.getElementById('view-cash-ledger').classList.contains('hidden')) {
        renderCashLedger();
      }
    }

loadState();
    setPaymentMode('Cash');
    renderAll();
