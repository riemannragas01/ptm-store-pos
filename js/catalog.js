// PTM Store POS Tracker catalog, clients, and deposit management.

const ITEM_NAME_ALIASES = new Map([
  ['dutchmilk', 'dutchmill'],
  ['jackdanielscokecan', 'jackdancokecan'],
  ['jackdanielcokecan', 'jackdancokecan'],
  ['redhorsegrande', 'redhorse1l'],
  ['royal1.5l', 'royal1.5l']
]);
const ITEM_CANONICAL_NAMES = new Map([
  ['dutchmill', 'Dutchmill'],
  ['jackdancokecan', 'Jack dan Coke Can'],
  ['jackdanielscokecan', 'Jack dan Coke Can'],
  ['jackdanielcokecan', 'Jack dan Coke Can'],
  ['redhorse1l', 'Red Horse 1L'],
  ['redhorsegrande', 'Red Horse 1L'],
  ['royal1.5l', 'Royal 1.5L']
]);
const CATALOG_CATEGORIES = ['Court / Pickleball', 'Food', 'Drinks', 'Ice Cream', 'Others'];

function detectCatalogCategory(name, preferredCategory) {
  if (CATALOG_CATEGORIES.includes(preferredCategory) && preferredCategory !== 'Others') {
    return preferredCategory;
  }
  if (typeof getWeeklyCategoryForItem === 'function') {
    const weeklyCategory = getWeeklyCategoryForItem(name);
    if (weeklyCategory && weeklyCategory !== 'Others') return weeklyCategory;
  }
  const key = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (/\b(court|pickleball|pickle ball|paddle|open play|drill hub)\b/.test(key) ||
      (key.includes('ptm') && /\b(ball|balls)\b/.test(key))) {
    return 'Court / Pickleball';
  }
  if (/\b(ice cream|icecream|sorbet|gelato)\b/.test(key)) return 'Ice Cream';
  if (/\b(drink|juice|water|coke|cola|coffee|kopiko|milk|tea|beer|soda|yakult|vitamilk|mogu|c2\s?solo|c2|chuckie|del\s?monte|dutch\s*m(?:illk?|ilk)|nature'?s?\s+spring|pocari|red horse|san mig|smirnoff|jack\s+daniels)\b/.test(key)) {
    return 'Drinks';
  }
  if (/\b(food|snack|chips|chicharon|bread|rice|noodle|biscuit|cookie|candy|chocolate|ding\s?dong|happy|nova|piattos)\b/.test(key)) {
    return 'Food';
  }
  return 'Others';
}

function getCatalogCategory(item) {
  if (item && typeof getWeeklyCategoryForItem === 'function') {
    const weeklyCategory = getWeeklyCategoryForItem(item.name, item.id);
    if (weeklyCategory && weeklyCategory !== 'Others' &&
        (item.category === 'Others' || item.category === 'Court / Pickleball')) {
      return weeklyCategory;
    }
  }
  return detectCatalogCategory(item && item.name, item && item.category);
}

function initializeCatalogCategorySelect() {
  const select = document.getElementById('new-item-category');
  if (!select) return;
  select.innerHTML = `<option value="">Auto-detect</option>` + CATALOG_CATEGORIES.map(category =>
    `<option value="${esc(category)}">${esc(category)}</option>`
  ).join('');
}

function normalizeItemName(name) {
  const compact = String(name || '').trim().toLowerCase().replace(/\s+/g, '');
  return ITEM_NAME_ALIASES.get(compact) || compact;
}

function canonicalItemName(name) {
  const cleanName = String(name || '').trim();
  return ITEM_CANONICAL_NAMES.get(normalizeItemName(cleanName)) || cleanName;
}

function groupItemsByName(items) {
  const grouped = new Map();
  (items || []).forEach(item => {
    const key = normalizeItemName(item.name);
    if (!key) return;
    const qty = Number(item.qty) || 1;
    const price = money(item.price);
    if (!grouped.has(key)) {
      grouped.set(key, { name: canonicalItemName(item.name), qty: 0, line: 0 });
    }
    const group = grouped.get(key);
    group.qty += qty;
    const line = item.lineTotal === undefined || item.lineTotal === null
      ? price * qty
      : Number(item.lineTotal) || 0;
    group.line = money(group.line + line);
  });
  return Array.from(grouped.values()).map(item => ({
    ...item,
    price: item.qty ? money(item.line / item.qty) : 0
  }));
}

function getCatalogItemId(item) {
  return item && item.id !== undefined && item.id !== null ? String(item.id) : '';
}

function createCatalogItemId() {
  return 'cat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

function ensureCatalogItemIds() {
  state.catalog.forEach(item => {
    if (!getCatalogItemId(item)) item.id = createCatalogItemId();
  });
}

function findCatalogItemById(catalogId) {
  const target = String(catalogId || '');
  return target ? state.catalog.find(item => getCatalogItemId(item) === target) : null;
}

function findCatalogItemByName(name) {
  const key = normalizeItemName(name);
  return key ? state.catalog.find(item => normalizeItemName(item.name) === key) : null;
}

function linkTransactionItemsToCatalog() {
  ensureCatalogItemIds();
  state.txns.forEach(txn => {
    (txn.items || []).forEach(item => {
      if (item.isCustom && !item.catalogId) return;
      const catalogItem = findCatalogItemById(item.catalogId) || findCatalogItemByName(item.name);
      if (!catalogItem) return;
      item.catalogId = getCatalogItemId(catalogItem);
      item.name = canonicalItemName(catalogItem.name);
      if (item.isCustom) delete item.isCustom;
    });
  });
}

function syncCatalogItemReferences(catalogId, mergedCatalogIds, oldNames, newName) {
  const targetId = String(catalogId || '');
  const catalogIds = new Set([targetId, ...(mergedCatalogIds || []).map(String)]);
  const previousKeys = new Set((Array.isArray(oldNames) ? oldNames : [oldNames])
    .map(normalizeItemName)
    .filter(Boolean));
  const canonicalName = canonicalItemName(newName);
  const updateItem = item => {
    const linkedById = item.catalogId && catalogIds.has(String(item.catalogId));
    const linkedByName = !item.catalogId && !item.isCustom && previousKeys.has(normalizeItemName(item.name));
    if (!linkedById && !linkedByName) return;
    item.catalogId = targetId;
    item.name = canonicalName;
    if (item.isCustom) delete item.isCustom;
  };

  state.txns.forEach(txn => (txn.items || []).forEach(updateItem));
  cart.forEach(updateItem);
  const mergedCart = [];
  cart.forEach(item => {
    const existing = item.catalogId && !item.isCustom
      ? mergedCart.find(entry =>
        !entry.isCustom &&
        entry.catalogId === item.catalogId &&
        normalizeItemName(entry.name) === normalizeItemName(item.name)
      )
      : null;
    if (!existing) {
      mergedCart.push(item);
      return;
    }

    const previousQty = Number(existing.qty) || 0;
    const addedQty = Number(item.qty) || 0;
    const previousTotal = existing.lineTotal === undefined
      ? existing.price * previousQty
      : Number(existing.lineTotal) || 0;
    const addedTotal = item.lineTotal === undefined
      ? item.price * addedQty
      : Number(item.lineTotal) || 0;
    existing.qty = previousQty + addedQty;
    existing.lineTotal = money(previousTotal + addedTotal);
    existing.price = existing.qty ? money(existing.lineTotal / existing.qty) : 0;
  });
  cart = mergedCart;
  if (typeof syncWeeklyCatalogItemReferences === 'function') {
    syncWeeklyCatalogItemReferences(targetId, Array.from(catalogIds), oldNames, canonicalName);
  }
}

function rememberClient(name) {
      const clean = String(name || '').trim();
      if (!clean || clean.toLowerCase() === 'walk-in') return;
      state.clients = [
        clean,
        ...state.clients.filter(c => c.toLowerCase() !== clean.toLowerCase())
      ];
    }

    function getDepositBalance(clientName) {
      const target = String(clientName || '').trim().toLowerCase();
      if (!target) return 0;
      return money(
        state.deposits
          .filter(d => String(d.client || '').trim().toLowerCase() === target)
          .reduce((sum, d) => sum + (Number(d.remaining) || 0), 0)
      );
    }

    function getDepositSummary(clientName) {
      const target = String(clientName || '').trim().toLowerCase();
      const deposits = state.deposits.filter(d => String(d.client || '').trim().toLowerCase() === target);
      const deposited = money(deposits.reduce((sum, d) => sum + (Number(d.amount) || 0), 0));
      const remaining = money(deposits.reduce((sum, d) => sum + (Number(d.remaining) || 0), 0));
      const returned = money(state.depositReturns
        .filter(r => String(r.client || '').trim().toLowerCase() === target)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
      const spent = Math.max(0, money(deposited - returned - remaining));
      return { deposited, returned, remaining, spent };
    }

    function getTotalDeposits() {
      return money(state.deposits.reduce((sum, d) => sum + (Number(d.remaining) || 0), 0));
    }

    function returnRemainingCash(clientName) {
      const client = String(clientName || '').trim();
      const amount = getDepositBalance(client);
      if (!client || amount <= 0) return;

      state.deposits.forEach(d => {
        if (String(d.client || '').trim().toLowerCase() === client.toLowerCase()) {
          d.remaining = 0;
        }
      });
      state.depositReturns.push({
        id: 'refund_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        client,
        date: selectedDate,
        amount,
        createdAt: new Date().toISOString()
      });

      saveState();
      renderAll();
      showToast(`Returned ${peso(amount)} to ${client}; total deposit spent: ${peso(getDepositSummary(client).spent)}`);
    }

    function deductDeposit(clientName, amount) {
      let need = money(amount);
      if (need <= 0) return 0;
      const target = String(clientName || '').trim().toLowerCase();
      let deducted = 0;

      for (let i = 0; i < state.deposits.length && need > 0; i++) {
        const dep = state.deposits[i];
        if (String(dep.client || '').trim().toLowerCase() === target && (Number(dep.remaining) || 0) > 0) {
          const take = Math.min(money(dep.remaining), need);
          dep.remaining = money(dep.remaining - take);
          deducted = money(deducted + take);
          need = money(need - take);
        }
      }
      return deducted;
    }

// Catalog (A-Z)
    function addCatalogItem(e) {
      e.preventDefault();
      const nameEl = document.getElementById('new-item-name');
      const priceEl = document.getElementById('new-item-price');
      const name = nameEl.value.trim();
      const price = money(parseFloat(priceEl.value));
      const category = document.getElementById('new-item-category').value;

      if (!name || isNaN(price) || price <= 0) return;

      ensureCatalogItemIds();
      const itemKey = normalizeItemName(name);
      const matches = state.catalog.filter(i => normalizeItemName(i.name) === itemKey);
      const existing = matches[0];
      if (existing) {
        existing.name = canonicalItemName(name);
        existing.price = price;
        existing.category = detectCatalogCategory(name, category);
        existing.mostPurchased = matches.some(item => item.mostPurchased);
        syncCatalogItemReferences(
          getCatalogItemId(existing),
          matches.map(getCatalogItemId),
          matches.map(item => item.name),
          existing.name
        );
        state.catalog = state.catalog.filter(item =>
          item === existing || normalizeItemName(item.name) !== itemKey
        );
        showToast(`Updated "${existing.name}" to ${peso(price)}`);
      } else {
        const id = createCatalogItemId();
        state.catalog.push({
          id,
          name: canonicalItemName(name),
          price,
          category: detectCatalogCategory(name, category),
          mostPurchased: false
        });
        showToast(`Saved "${canonicalItemName(name)}" (${peso(price)})`);
      }

      saveState();
      nameEl.value = '';
      priceEl.value = '';
      document.getElementById('new-item-category').value = '';
      nameEl.focus();
      renderAll();
    }

    function startEditItem(id, ev) {
      ev.stopPropagation();
      editingId = id;
      renderCatalog();
    }

    function cancelEditItem(ev) {
      ev.stopPropagation();
      editingId = null;
      renderCatalog();
    }

    function saveEditItem(id, ev) {
      ev.stopPropagation();
      const name = document.getElementById('edit-n-' + id).value.trim();
      const price = money(parseFloat(document.getElementById('edit-p-' + id).value));
      const category = document.getElementById('edit-c-' + id).value;
      if (!name || isNaN(price) || price <= 0) return;

      const item = state.catalog.find(i => i.id === id);
      if (item) {
        ensureCatalogItemIds();
        const oldName = item.name;
        const oldId = getCatalogItemId(item);
        const itemKey = normalizeItemName(name);
        const duplicates = state.catalog.filter(i => i.id !== id && normalizeItemName(i.name) === itemKey);
        const duplicate = duplicates[0];
        if (duplicate) {
          const mergedIds = [oldId, ...duplicates.map(getCatalogItemId)];
          const previousNames = [oldName, ...duplicates.map(existing => existing.name)];
          duplicate.name = canonicalItemName(name);
          duplicate.price = price;
          duplicate.category = detectCatalogCategory(name, category);
          duplicate.mostPurchased = item.mostPurchased || duplicates.some(existing => existing.mostPurchased);
          syncCatalogItemReferences(
            getCatalogItemId(duplicate),
            mergedIds,
            previousNames,
            duplicate.name
          );
          state.catalog = state.catalog.filter(i =>
            i.id === duplicate.id || (i.id !== id && normalizeItemName(i.name) !== itemKey)
          );
          showToast(`Merged into "${duplicate.name}"`);
        } else {
          item.name = canonicalItemName(name);
          item.price = price;
          item.category = detectCatalogCategory(name, category);
          syncCatalogItemReferences(oldId, [], [oldName], item.name);
          showToast(`Updated "${item.name}"`);
        }
        saveState();
      }
      editingId = null;
      renderAll();
    }

    async function deleteCatalogItem(id, ev) {
      ev.stopPropagation();
      const item = state.catalog.find(i => i.id === id);
      if (!item) return;
      const authorized = await requireActionPassword({
        title: 'Delete this catalog item?',
        message: `"${item.name}" will be removed from the store catalog.`,
        confirmLabel: 'Delete item',
        danger: true
      });
      if (!authorized) return;
      state.catalog = state.catalog.filter(i => i.id !== id);
      if (editingId === id) editingId = null;
      saveState();
      renderCatalog();
      showToast('Item removed');
    }

    function toggleMostPurchased(id, ev) {
      ev.stopPropagation();
      const item = state.catalog.find(i => i.id === id);
      if (!item) return;
      item.mostPurchased = !item.mostPurchased;
      saveState();
      renderCatalog();
      showToast(item.mostPurchased
        ? `"${item.name}" marked as most purchased`
        : `"${item.name}" removed from most purchased`);
    }

    function getCatalogCartQuantity(item) {
      return cart.reduce((qty, cartItem) =>
        qty + (normalizeItemName(cartItem.name) === normalizeItemName(item.name)
          ? Number(cartItem.qty) || 0
          : 0), 0);
    }

    function updateCatalogCartCounts() {
      state.catalog.forEach(item => {
        const indicator = document.getElementById(`catalog-qty-${item.id}`);
        if (!indicator) return;
        const qty = getCatalogCartQuantity(item);
        indicator.textContent = `In receipt: ${qty}`;
        indicator.classList.toggle('has-quantity', qty > 0);
      });
    }

    function renderCatalog() {
      const wrap = document.getElementById('catalog-list');
      const q = normalizeItemName(document.getElementById('cat-search').value || '');
      const uniqueItems = new Map();
      state.catalog.forEach(item => {
        const key = normalizeItemName(item.name);
        if (!key) return;
        if (!uniqueItems.has(key)) {
          uniqueItems.set(key, { ...item, name: canonicalItemName(item.name) });
        } else if (item.mostPurchased) {
          uniqueItems.get(key).mostPurchased = true;
        }
      });

      const sorted = Array.from(uniqueItems.values())
        .filter(item => !q || normalizeItemName(item.name).includes(q))
        .sort((a, b) => {
          if (Boolean(a.mostPurchased) !== Boolean(b.mostPurchased)) {
            return a.mostPurchased ? -1 : 1;
          }
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        });

      document.getElementById('cat-count').textContent = `${sorted.length} item${sorted.length === 1 ? '' : 's'}`;

      if (sorted.length === 0) {
        wrap.innerHTML = `<p style="grid-column:1/-1; text-align:center; padding:1.5rem; font-size:0.75rem; color:var(--text-muted);">No items yet. Add items above to build your A–Z catalog.</p>`;
        return;
      }

      wrap.innerHTML = sorted.map(item => {
        if (editingId === item.id) {
          return `
            <div class="cat-card" style="flex-direction:column; align-items:stretch; border-color:var(--primary);">
              <input type="text" id="edit-n-${item.id}" value="${esc(item.name)}" class="input" style="margin-bottom:0.35rem;" />
              <label for="edit-c-${item.id}">Category</label>
              <select id="edit-c-${item.id}" class="input" style="margin-bottom:0.35rem;">
                ${CATALOG_CATEGORIES.map(category => `<option value="${esc(category)}"${getCatalogCategory(item) === category ? ' selected' : ''}>${esc(category)}</option>`).join('')}
              </select>
              <input type="number" id="edit-p-${item.id}" step="0.01" min="0.01" value="${item.price}" class="input" style="margin-bottom:0.35rem;" />
              <div style="display:flex; justify-content:flex-end; gap:0.35rem;">
                <button type="button" onclick="cancelEditItem(event)" class="mini-btn">Cancel</button>
                <button type="button" onclick="saveEditItem('${item.id}', event)" class="btn btn-primary" style="padding:0.25rem 0.6rem; font-size:0.72rem;">Save</button>
              </div>
            </div>
          `;
        }
        return `
          <div onclick="addToCart('${item.id}')" class="cat-card${item.mostPurchased ? ' cat-card-featured' : ''}">
            <div style="min-width:0;">
              <div class="cat-name truncate">${esc(item.name)}</div>
              <div class="cat-price">${peso(item.price)}</div>
              ${item.mostPurchased ? '<span class="catalog-featured-badge">★ Most Purchased</span>' : ''}
              <span id="catalog-qty-${item.id}" class="catalog-qty${getCatalogCartQuantity(item) > 0 ? ' has-quantity' : ''}" aria-live="polite">In receipt: ${getCatalogCartQuantity(item)}</span>
            </div>
            <details class="catalog-actions" onclick="event.stopPropagation()">
              <summary aria-label="Actions for ${esc(item.name)}" title="Item actions">⋮</summary>
              <div class="catalog-actions-menu">
                <button type="button" onclick="addToCart('${item.id}'); this.closest('details').open = false">Add to Receipt</button>
                <button type="button" onclick="toggleMostPurchased('${item.id}', event)" aria-pressed="${Boolean(item.mostPurchased)}">${item.mostPurchased ? '★ Remove Most Purchased' : '☆ Mark Most Purchased'}</button>
                <button type="button" onclick="startEditItem('${item.id}', event)">Edit Item</button>
                <button type="button" class="catalog-action-delete" onclick="deleteCatalogItem('${item.id}', event)">Delete Item</button>
              </div>
            </details>
          </div>
        `;
      }).join('');
    }

    initializeCatalogCategorySelect();

    // Client Deposits
    function addDeposit(e) {
      e.preventDefault();
      const nameEl = document.getElementById('dep-name');
      const amtEl = document.getElementById('dep-amount');
      const client = nameEl.value.trim();
      const amount = money(parseFloat(amtEl.value));
      if (!client || isNaN(amount) || amount <= 0) return;

      rememberClient(client);
      state.deposits.push({
        id: 'dep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        client,
        date: selectedDate,
        amount,
        remaining: amount,
        createdAt: new Date().toISOString()
      });

      saveState();
      nameEl.value = '';
      amtEl.value = '';
      renderAll();
      showToast(`Added ${peso(amount)} deposit for ${client}`);
    }

function renderClients() {
      const names = [...new Set([
        ...state.clients,
        ...state.deposits.map(d => d.client),
        ...state.txns.map(t => t.client).filter(n => n && n.toLowerCase() !== 'walk-in')
      ])].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

      document.getElementById('client-datalist').innerHTML =
        names.map(n => `<option value="${esc(n)}"></option>`).join('');

      document.getElementById('client-chips').innerHTML = names.map(name => {
        const bal = getDepositBalance(name);
        return `<button type="button" onclick="pickClient('${esc(name)}')" class="chip ${bal > 0 ? 'deposit' : ''}">${esc(name)}${bal > 0 ? ` (${peso(bal)})` : ''}</button>`;
      }).join('');

      const depositClients = names.filter(name => getDepositSummary(name).deposited > 0);
      document.getElementById('deposit-chips').innerHTML = depositClients.map(name => {
        const summary = getDepositSummary(name);
        return `
          <div style="display:flex; align-items:center; flex-wrap:wrap; gap:0.35rem;">
            <button type="button" onclick="pickClient('${esc(name)}')" class="chip deposit">${esc(name)}: ${peso(summary.remaining)}</button>
            <span style="font-size:0.65rem; color:var(--text-muted);">Deposited ${peso(summary.deposited)} · Returned ${peso(summary.returned)} · Spent ${peso(summary.spent)}</span>
            ${summary.remaining > 0 ? `<button type="button" onclick="returnRemainingCash(this.dataset.client)" data-client="${esc(name)}" class="mini-btn">Return Remaining Cash</button>` : ''}
          </div>
        `;
      }).join('');
    }

    function pickClient(name) {
      document.getElementById('in-client').value = name;
      renderCart();
    }
