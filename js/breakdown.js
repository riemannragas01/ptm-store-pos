// PTM Store POS Tracker revenue breakdown and custom selection calculator.

const BREAKDOWN_CATEGORIES = ['Court / Pickleball', 'Food', 'Drinks', 'Ice Cream', 'Others'];
const BREAKDOWN_PICKLEBALL_CARDS = {
  court3: name => normalizeBreakdownName(name).includes('court3') &&
    normalizeBreakdownName(name).includes('openplay'),
  drillhub: name => normalizeBreakdownName(name).includes('drillhub'),
  walkin: name => normalizeBreakdownName(name).includes('walkinopenplay'),
  courtExclusive: name => normalizeBreakdownName(name).includes('walkincourtexclusive'),
  rental: name => normalizeBreakdownName(name).includes('paddlerental'),
  ptm: name => {
    const key = normalizeBreakdownName(name);
    return key.startsWith('ptm') && (key.includes('ball') || key.includes('pickleball'));
  }
};

let breakdownInitialized = false;
const breakdownCustomDates = new Set();

function normalizeBreakdownName(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getBreakdownRange() {
  const timeframe = document.getElementById('breakdown-timeframe').value;
  if (timeframe === 'custom') {
    const dates = Array.from(breakdownCustomDates).sort();
    return dates.length
      ? { dates, label: dates.map(fmtDate).join(', ') }
      : null;
  }
  if (timeframe === 'monthly') {
    const month = document.getElementById('breakdown-month').value;
    if (!/^\d{4}-\d{2}$/.test(month)) return null;
    const [year, monthNumber] = month.split('-').map(Number);
    if (monthNumber < 1 || monthNumber > 12) return null;
    const lastDay = new Date(year, monthNumber, 0).getDate();
    return {
      start: `${month}-01`,
      end: `${month}-${String(lastDay).padStart(2, '0')}`,
      label: new Date(year, monthNumber - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    };
  }

  const selected = document.getElementById('breakdown-date').value;
  if (!isDateKey(selected)) return null;
  if (timeframe === 'weekly') {
    const dates = getWeeklyDates(selected);
    return {
      dates,
      start: dates[0],
      end: dates[6],
      label: `${fmtDate(dates[0])} – ${fmtDate(dates[6])}`
    };
  }
  return { start: selected, end: selected, label: fmtDate(selected) };
}

function getBreakdownItemInfo(item) {
  const catalogItem = findCatalogItemById(item.catalogId) || findCatalogItemByName(item.name);
  const name = catalogItem ? catalogItem.name : item.name;
  const weeklyCategory = typeof getWeeklyCategoryForItem === 'function'
    ? getWeeklyCategoryForItem(name, catalogItem ? getCatalogItemId(catalogItem) : item.catalogId)
    : '';
  return {
    name: canonicalItemName(name),
    category: weeklyCategory && weeklyCategory !== 'Others'
      ? weeklyCategory
      : catalogItem
      ? getCatalogCategory(catalogItem)
      : detectCatalogCategory(item.name)
  };
}

function createBreakdownMap() {
  return new Map();
}

function getBreakdownMetric(map, name, category, keyOverride) {
  const key = keyOverride || normalizeBreakdownName(name);
  if (!map.has(key)) {
    map.set(key, { name, category, amount: 0, qty: 0, paid: 0, unpaid: 0 });
  }
  return map.get(key);
}

function allocateBreakdownAmount(txn, amount, callback) {
  const items = (txn.items || []).map(item => {
    const lineTotal = Math.max(0, money(
      item.lineTotal === undefined ? (Number(item.price) || 0) * (Number(item.qty) || 0) : Number(item.lineTotal) || 0
    ));
    return { item, lineTotal };
  }).filter(entry => entry.lineTotal > 0);
  const lineTotal = items.reduce((sum, entry) => sum + entry.lineTotal, 0);
  if (lineTotal <= 0) return;
  const amountCents = Math.max(0, Math.round(money(amount) * 100));
  const shares = items.map((entry, index) => {
    const exactCents = amountCents * entry.lineTotal / lineTotal;
    return { entry, index, cents: Math.floor(exactCents), remainder: exactCents % 1 };
  });
  let centsRemaining = amountCents - shares.reduce((sum, share) => sum + share.cents, 0);
  shares.slice().sort((a, b) => b.remainder - a.remainder).forEach(share => {
    if (centsRemaining <= 0) return;
    share.cents++;
    centsRemaining--;
  });
  shares.sort((a, b) => a.index - b.index).forEach(share => {
    callback(share.entry.item, money(share.cents / 100), share.entry.lineTotal);
  });
}

function getBreakdownMetrics(range) {
  const sales = createBreakdownMap();
  const collected = createBreakdownMap();
  const selectedDates = range.dates ? new Set(range.dates) : null;
  const inRange = date => selectedDates
    ? selectedDates.has(date)
    : date >= range.start && date <= range.end;
  const paymentsByTxn = new Map();
  const transactionsById = new Map(state.txns.map(txn => [txn.id, txn]));
  state.payments.forEach(payment => {
    if (!paymentsByTxn.has(payment.txnId)) paymentsByTxn.set(payment.txnId, []);
    paymentsByTxn.get(payment.txnId).push(payment);
  });

  state.txns.forEach(txn => {
    if (!inRange(txn.date)) return;
    const txnItems = txn.items || [];
    const itemTotal = txnItems.reduce((sum, item) => {
      const lineTotal = item.lineTotal === undefined
        ? (Number(item.price) || 0) * (Number(item.qty) || 0)
        : Number(item.lineTotal) || 0;
      return sum + Math.max(0, lineTotal);
    }, 0);
    const total = Math.max(0, money(itemTotal || txn.subtotal || txn.total));
    const paidList = (paymentsByTxn.get(txn.id) || [])
      .filter(payment => payment.paidDate && payment.paidDate <= TODAY);
    const paid = money(paidList.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0));
    const outstanding = txn.type === 'Utang'
      ? Math.min(total, Math.max(0, money((Number(txn.total) || 0) - paid)))
      : 0;
    const unpaidByItem = new Map();
    allocateBreakdownAmount(txn, outstanding, (item, amount) => unpaidByItem.set(item, amount));
    const collectedAmount = txn.type === 'Utang'
      ? 0
      : Math.max(0, money(Number(txn.total) || total));

    allocateBreakdownAmount(txn, total, (item, lineShare) => {
      const info = getBreakdownItemInfo(item);
      const metric = getBreakdownMetric(sales, info.name, info.category);
      const qty = Math.max(0, Number(item.qty) || 0);
      const unpaidShare = unpaidByItem.get(item) || 0;
      metric.amount = money(metric.amount + lineShare);
      metric.qty += qty;
      metric.unpaid = money(metric.unpaid + unpaidShare);
      metric.paid = money(metric.paid + Math.max(0, lineShare - unpaidShare));
    });

    if (collectedAmount > 0) {
      allocateBreakdownAmount(txn, collectedAmount, (item, amount) => {
        const info = getBreakdownItemInfo(item);
        const metric = getBreakdownMetric(collected, info.name, info.category);
        metric.amount = money(metric.amount + amount);
      });
    }
  });

  state.payments.forEach(payment => {
    if (!inRange(payment.paidDate)) return;
    const txn = transactionsById.get(payment.txnId);
    if (!txn || txn.type !== 'Utang') return;
    allocateBreakdownAmount(txn, Math.max(0, Number(payment.amount) || 0), (item, amount) => {
      const info = getBreakdownItemInfo(item);
      const metric = getBreakdownMetric(collected, info.name, info.category);
      metric.amount = money(metric.amount + amount);
    });
  });

  state.courtSales.forEach(sale => {
    const courtKey = `court:${sale.itemId}`;
    if (inRange(sale.date)) {
      const metric = getBreakdownMetric(sales, sale.itemName, 'Court / Pickleball', courtKey);
      const amount = Math.max(0, money(sale.total));
      const paid = sale.type === 'Cash'
        ? amount
        : Math.min(amount, getCourtSalePaid(sale));
      metric.amount = money(metric.amount + amount);
      metric.qty += Number(sale.qty) || 0;
      metric.paid = money(metric.paid + paid);
      metric.unpaid = money(metric.unpaid + Math.max(0, amount - paid));
    }
    if (sale.type === 'Cash' && inRange(sale.date)) {
      const metric = getBreakdownMetric(collected, sale.itemName, 'Court / Pickleball', courtKey);
      const collectedAmount = Math.max(0, money(
        (Number(sale.total) || 0) - (Number(sale.depositDeducted) || 0)
      ));
      metric.amount = money(metric.amount + collectedAmount);
    }
    (sale.payments || []).forEach(payment => {
      if (sale.type !== 'Utang' || !inRange(payment.paidDate)) return;
      const metric = getBreakdownMetric(collected, sale.itemName, 'Court / Pickleball', courtKey);
      metric.amount = money(metric.amount + Math.max(0, Number(payment.amount) || 0));
    });
  });

  return { sales, collected };
}

function getSelectedBreakdownMetrics(sales, collected, basis) {
  const selectedCategories = new Set(
    Array.from(document.querySelectorAll('[data-breakdown-kind="category"]:checked'))
      .map(input => input.dataset.breakdownValue)
  );
  const selectedItems = new Set(
    Array.from(document.querySelectorAll('[data-breakdown-kind="item"]:checked'))
      .map(input => normalizeBreakdownName(input.dataset.breakdownValue))
  );
  const allMetrics = new Map([...sales, ...collected]);
  const selected = [];
  allMetrics.forEach((_, key) => {
    const sale = sales.get(key);
    const collectedMetric = collected.get(key);
    const metric = sale || collectedMetric;
    if (!selectedCategories.has(metric.category) &&
        !selectedItems.has(normalizeBreakdownName(metric.name))) return;
    selected.push({
      name: metric.name,
      category: metric.category,
      qty: sale ? sale.qty : 0,
      amount: basis === 'collected'
        ? (collectedMetric ? collectedMetric.amount : 0)
        : (sale ? sale.amount : 0),
      paid: sale ? sale.paid : 0,
      unpaid: sale ? sale.unpaid : 0
    });
  });
  return selected;
}

function renderBreakdownSelectionOptions(sales, collected) {
  const wrap = document.getElementById('breakdown-selection-options');
  if (!wrap) return;
  const existingSearch = document.getElementById('breakdown-item-search');
  const searchValue = existingSearch ? existingSearch.value : '';
  const selected = new Set(
    Array.from(wrap.querySelectorAll('input:checked'))
      .map(input => `${input.dataset.breakdownKind}:${input.dataset.breakdownValue}`)
  );
  const itemNames = new Map();
  state.catalog.forEach(item => {
    const name = canonicalItemName(item.name);
    itemNames.set(normalizeBreakdownName(name), name);
  });
  state.courtPosItems.forEach(item => {
    itemNames.set(normalizeBreakdownName(item.name), item.name);
  });
  sales.forEach(metric => itemNames.set(normalizeBreakdownName(metric.name), metric.name));
  collected.forEach(metric => itemNames.set(normalizeBreakdownName(metric.name), metric.name));

  const itemsByCategory = new Map(BREAKDOWN_CATEGORIES.map(category => [category, []]));
  Array.from(itemNames.values())
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .forEach(name => {
      const isCourtItem = state.courtPosItems.some(item =>
        normalizeBreakdownName(item.name) === normalizeBreakdownName(name)
      );
      const category = isCourtItem ? 'Court / Pickleball' : getBreakdownItemInfo({ name }).category;
      if (!itemsByCategory.has(category)) itemsByCategory.set(category, []);
      itemsByCategory.get(category).push(name);
    });
  const categorySections = Array.from(itemsByCategory.entries()).map(([category, names]) => {
    const categoryKey = `category:${category}`;
    const itemOptions = names.map(name => {
      const itemKey = `item:${name}`;
      return `<label class="breakdown-choice">
        <input type="checkbox" data-breakdown-kind="item" data-breakdown-value="${esc(name)}"${selected.has(itemKey) ? ' checked' : ''} onchange="renderBreakdown()" />
        <span>${esc(name)}</span>
      </label>`;
    }).join('');
    return `<section class="breakdown-category-section">
      <label class="breakdown-category-choice">
        <input type="checkbox" data-breakdown-kind="category" data-breakdown-value="${esc(category)}"${selected.has(categoryKey) ? ' checked' : ''} onchange="renderBreakdown()" />
        <span>${esc(category)}</span>
        <small>${names.length} item${names.length === 1 ? '' : 's'}</small>
      </label>
      <div class="breakdown-item-options">${itemOptions || '<p class="breakdown-empty">No items found for this category.</p>'}</div>
    </section>`;
  }).join('');

  wrap.innerHTML = `
    <div class="breakdown-selection-toolbar">
      <label class="breakdown-item-search" for="breakdown-item-search">
        <span>Search items</span>
        <input id="breakdown-item-search" type="search" value="${esc(searchValue)}" placeholder="Type an item name..." oninput="filterBreakdownChoices(this.value)" />
      </label>
      <span id="breakdown-selection-count" class="breakdown-selection-count"></span>
    </div>
    <div class="breakdown-category-sections">${categorySections}</div>
  `;
  updateBreakdownSelectionCount();
  if (searchValue) filterBreakdownChoices(searchValue);
}

function updateBreakdownSelectionCount() {
  const count = document.querySelectorAll('#breakdown-selection-options input[type="checkbox"]:checked').length;
  const countLabel = document.getElementById('breakdown-selection-count');
  if (countLabel) countLabel.textContent = `${count} selected`;
}

function filterBreakdownChoices(searchText) {
  const query = String(searchText || '').trim().toLowerCase();
  const sections = document.querySelectorAll('#breakdown-selection-options .breakdown-category-section');
  let visibleItems = 0;
  sections.forEach(section => {
    const choices = section.querySelectorAll('.breakdown-item-options .breakdown-choice');
    let sectionVisible = 0;
    choices.forEach(choice => {
      const matches = !query || choice.textContent.toLowerCase().includes(query);
      choice.style.display = matches ? '' : 'none';
      if (matches) sectionVisible++;
    });
    section.style.display = query && sectionVisible === 0 ? 'none' : '';
    visibleItems += sectionVisible;
  });
  const sectionList = document.querySelector('#breakdown-selection-options .breakdown-category-sections');
  let empty = sectionList && sectionList.querySelector('.breakdown-search-empty');
  if (!empty && sectionList) {
    empty = document.createElement('p');
    empty.className = 'breakdown-empty breakdown-search-empty';
    empty.textContent = 'No matching items.';
    sectionList.appendChild(empty);
  }
  if (empty) empty.style.display = query && visibleItems === 0 ? '' : 'none';
  updateBreakdownSelectionCount();
}

function setBreakdownSelection(checked) {
  document.querySelectorAll('#breakdown-selection-options input[type="checkbox"]')
    .forEach(input => { input.checked = checked; });
  renderBreakdown();
}

function updateBreakdownTimeframe() {
  const timeframe = document.getElementById('breakdown-timeframe').value;
  const isMonthly = timeframe === 'monthly';
  const isCustom = timeframe === 'custom';
  document.getElementById('breakdown-date-field').hidden = isMonthly || isCustom;
  document.getElementById('breakdown-month-field').hidden = !isMonthly;
  document.getElementById('breakdown-custom-days').hidden = !isCustom;
  document.getElementById('breakdown-date-label').textContent =
    timeframe === 'weekly' ? 'Start date · 7 days' : 'Date';
  renderBreakdown();
}

function addCustomBreakdownDay() {
  const dateInput = document.getElementById('breakdown-custom-date');
  const message = document.getElementById('breakdown-custom-day-message');
  const date = dateInput.value;
  if (!isDateKey(date)) {
    message.textContent = 'Choose a date before adding it.';
    dateInput.focus();
    return;
  }
  breakdownCustomDates.add(date);
  message.textContent = '';
  dateInput.value = '';
  renderCustomBreakdownDays();
  renderBreakdown();
}

function removeCustomBreakdownDay(date) {
  breakdownCustomDates.delete(date);
  renderCustomBreakdownDays();
  renderBreakdown();
}

function renderCustomBreakdownDays() {
  const list = document.getElementById('breakdown-custom-day-list');
  if (!list) return;
  const dates = Array.from(breakdownCustomDates).sort();
  list.innerHTML = dates.length
    ? dates.map(date => `
      <span class="breakdown-custom-day">
        <span>${esc(fmtDate(date))}</span>
        <button type="button" aria-label="Remove ${esc(fmtDate(date))}" onclick="removeCustomBreakdownDay('${date}')">×</button>
      </span>
    `).join('')
    : '<span class="breakdown-custom-day-empty">No days selected yet.</span>';
}

function renderBreakdown() {
  const view = document.getElementById('view-breakdown');
  if (!view) return;
  if (!breakdownInitialized) initializeBreakdown();

  const range = getBreakdownRange();
  const label = document.getElementById('breakdown-period-label');
  if (!range) {
    renderBreakdownEmpty(document.getElementById('breakdown-timeframe').value === 'custom'
      ? 'Add one or more days to view sales.'
      : 'Choose a valid date range to view sales.');
    return;
  }
  label.textContent = `${range.label} · ${document.getElementById('breakdown-basis').value === 'collected'
    ? 'Cash and online payment sales plus Utang payments received in this period'
    : 'All item sales recorded in this period'}`;

  const basis = document.getElementById('breakdown-basis').value;
  const { sales, collected } = getBreakdownMetrics(range);
  const basisMap = basis === 'collected' ? collected : sales;
  const totalByCategory = category => Array.from(basisMap.values())
    .filter(metric => metric.category === category)
    .reduce((sum, metric) => money(sum + metric.amount), 0);
  const qtyByCategory = category => Array.from(sales.values())
    .filter(metric => metric.category === category)
    .reduce((sum, metric) => sum + metric.qty, 0);

  const pickleballKeys = Object.keys(BREAKDOWN_PICKLEBALL_CARDS);
  const pickleballTotals = {};
  const pickleballQty = {};
  pickleballKeys.forEach(key => {
    pickleballTotals[key] = 0;
    pickleballQty[key] = 0;
  });
  basisMap.forEach(metric => {
    pickleballKeys.forEach(key => {
      if (BREAKDOWN_PICKLEBALL_CARDS[key](metric.name)) {
        pickleballTotals[key] = money(pickleballTotals[key] + metric.amount);
      }
    });
  });
  sales.forEach(metric => {
    pickleballKeys.forEach(key => {
      if (BREAKDOWN_PICKLEBALL_CARDS[key](metric.name)) {
        pickleballQty[key] += metric.qty;
      }
    });
  });

  document.querySelectorAll('[data-pickleball-card]').forEach(card => {
    const key = card.dataset.pickleballCard;
    card.querySelector('strong').textContent = peso(pickleballTotals[key]);
    card.querySelector('small').textContent = key === 'ptm'
      ? `${pickleballQty[key]} units sold`
      : `${pickleballQty[key]} sales`;
  });
  const explicitlyPickleball = metric => pickleballKeys.some(key => BREAKDOWN_PICKLEBALL_CARDS[key](metric.name));
  const otherCourtSales = Array.from(sales.values())
    .filter(metric => metric.category === 'Court / Pickleball' && !explicitlyPickleball(metric));
  const otherCourtBasis = Array.from(basisMap.values())
    .filter(metric => metric.category === 'Court / Pickleball' && !explicitlyPickleball(metric));
  const pickleballTotal = money(
    pickleballKeys.reduce((sum, key) => sum + pickleballTotals[key], 0) +
    otherCourtBasis.reduce((sum, metric) => sum + metric.amount, 0)
  );
  const pickleballUnits = pickleballKeys.reduce((sum, key) => sum + pickleballQty[key], 0) +
    otherCourtSales.reduce((sum, metric) => sum + metric.qty, 0);
  document.getElementById('breakdown-pickleball-total').textContent = peso(pickleballTotal);
  document.getElementById('breakdown-pickleball-qty').textContent = `${pickleballUnits} items sold`;

  const storeCategories = BREAKDOWN_CATEGORIES.filter(category => category !== 'Court / Pickleball');
  const storeSales = Array.from(sales.values())
    .filter(metric => storeCategories.includes(metric.category));
  const storeTotal = money(storeCategories.reduce((sum, category) =>
    sum + totalByCategory(category)
  , 0));
  const storeItemsSold = storeSales.reduce((sum, metric) => sum + metric.qty, 0);
  const storePaid = money(storeSales.reduce((sum, metric) => sum + metric.paid, 0));
  const storeUnpaid = money(storeSales.reduce((sum, metric) => sum + metric.unpaid, 0));
  document.querySelector('[data-breakdown-store-total]').innerHTML = `
    <div class="breakdown-store-total-heading">
      <h3>${basis === 'collected' ? 'Total Store Collections' : 'Total Store Sales'}</h3>
      <strong class="breakdown-category-total">${peso(storeTotal)}</strong>
      <span>${storeItemsSold} item${storeItemsSold === 1 ? '' : 's'} sold</span>
    </div>
    <div class="breakdown-paid-split"><span>Paid</span><strong>${peso(storePaid)}</strong></div>
    <div class="breakdown-unpaid-split"><span>Unpaid Utang</span><strong>${peso(storeUnpaid)}</strong></div>
  `;

  document.querySelectorAll('[data-breakdown-category]').forEach(card => {
    const category = card.dataset.breakdownCategory;
    const salesMetrics = Array.from(sales.values()).filter(metric => metric.category === category);
    const paid = money(salesMetrics.reduce((sum, metric) => sum + metric.paid, 0));
    const unpaid = money(salesMetrics.reduce((sum, metric) => sum + metric.unpaid, 0));
    const itemsSold = qtyByCategory(category);
    card.innerHTML = `
      <h3>${esc(category)}</h3>
      <strong class="breakdown-category-total">${peso(totalByCategory(category))}</strong>
      <span>${itemsSold} item${itemsSold === 1 ? '' : 's'} sold</span>
      <div class="breakdown-paid-split"><span>Paid</span><strong>${peso(paid)}</strong></div>
      <div class="breakdown-unpaid-split"><span>Unpaid Utang</span><strong>${peso(unpaid)}</strong></div>
    `;
  });

  renderBreakdownSelectionOptions(sales, collected);
  const selected = getSelectedBreakdownMetrics(sales, collected, basis);
  const qty = selected.reduce((sum, metric) => sum + metric.qty, 0);
  const amount = money(selected.reduce((sum, metric) => sum + metric.amount, 0));
  const paid = basis === 'collected'
    ? amount
    : money(selected.reduce((sum, metric) => sum + metric.paid, 0));
  const unpaid = money(selected.reduce((sum, metric) => sum + metric.unpaid, 0));
  document.getElementById('breakdown-calculator-basis-note').textContent = basis === 'collected'
    ? 'Collections include Cash and Online Payment sales plus Utang payments received during the period; unpaid is the current balance of sales made during this period.'
    : 'Paid and unpaid amounts show the current payment status of sales made during this period.';
  document.getElementById('breakdown-calculator-results').innerHTML = `
    <div class="breakdown-result-total"><span>Combined Total Money</span><strong>${peso(amount)}</strong></div>
    <div class="breakdown-result-stat"><span>Total Quantity Sold</span><strong>${qty}</strong></div>
    <div class="breakdown-result-stat breakdown-result-paid"><span>${basis === 'collected' ? 'Collected Amount' : 'Paid Amount'}</span><strong>${peso(paid)}</strong></div>
    <div class="breakdown-result-stat breakdown-result-unpaid"><span>Unpaid Utang</span><strong>${peso(unpaid)}</strong></div>
  `;
}

function renderBreakdownEmpty(message) {
  document.getElementById('breakdown-period-label').textContent = message;
  document.getElementById('breakdown-pickleball-total').textContent = peso(0);
  document.getElementById('breakdown-pickleball-qty').textContent = '0 items sold';
  document.querySelectorAll('[data-pickleball-card]').forEach(card => {
    card.querySelector('strong').textContent = peso(0);
    card.querySelector('small').textContent = card.dataset.pickleballCard === 'ptm' ? '0 units sold' : '0 sales';
  });
  document.querySelectorAll('[data-breakdown-category]').forEach(card => {
    const category = card.dataset.breakdownCategory;
    card.innerHTML = `<h3>${esc(category)}</h3>
      <strong class="breakdown-category-total">${peso(0)}</strong>
      <span>0 items sold</span>
      <div class="breakdown-paid-split"><span>Paid</span><strong>${peso(0)}</strong></div>
      <div class="breakdown-unpaid-split"><span>Unpaid Utang</span><strong>${peso(0)}</strong></div>`;
  });
  document.querySelector('[data-breakdown-store-total]').innerHTML = `
    <div class="breakdown-store-total-heading">
      <h3>Total Store Sales</h3>
      <strong class="breakdown-category-total">${peso(0)}</strong>
      <span>0 items sold</span>
    </div>
    <div class="breakdown-paid-split"><span>Paid</span><strong>${peso(0)}</strong></div>
    <div class="breakdown-unpaid-split"><span>Unpaid Utang</span><strong>${peso(0)}</strong></div>
  `;
  renderBreakdownSelectionOptions(new Map(), new Map());
  document.getElementById('breakdown-calculator-basis-note').textContent = message;
  document.getElementById('breakdown-calculator-results').innerHTML = `
    <div class="breakdown-result-total"><span>Combined Total Money</span><strong>${peso(0)}</strong></div>
    <div class="breakdown-result-stat"><span>Total Quantity Sold</span><strong>0</strong></div>
    <div class="breakdown-result-stat breakdown-result-paid"><span>Paid Amount</span><strong>${peso(0)}</strong></div>
    <div class="breakdown-result-stat breakdown-result-unpaid"><span>Unpaid Utang</span><strong>${peso(0)}</strong></div>
  `;
}

function initializeBreakdown() {
  const dateInput = document.getElementById('breakdown-date');
  const monthInput = document.getElementById('breakdown-month');
  if (!dateInput || !monthInput) return;
  dateInput.value = selectedDate || TODAY;
  monthInput.value = (selectedDate || TODAY).slice(0, 7);
  document.getElementById('breakdown-custom-date').value = selectedDate || TODAY;
  renderCustomBreakdownDays();
  breakdownInitialized = true;
  updateBreakdownTimeframe();
}
