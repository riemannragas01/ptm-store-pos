// PTM Store POS Tracker weekly inventory and sales sheet, stock persistence, and print view.

const WEEKLY_STOCK_KEY = 'ptm_store_weekly_stock_v1';
const WEEKLY_LAYOUT_KEY = 'ptm_store_weekly_layout_v1';
const WEEKLY_STANDARD_CATEGORIES = [
  {
    name: 'Drinks',
    items: [
      { name: 'C2', aliases: ['C2solo', 'C2 Solo'] },
      { name: 'Chuckie' },
      { name: 'Coke 1.5', aliases: ['Coke 1.5L'] },
      { name: 'Coke Mismo' },
      { name: 'Coke Zero Can' },
      { name: 'Del Monte 4S Can', aliases: ['Delmonte 4S Can'] },
      { name: 'Del Monte Fiber Can', aliases: ['Delmonte Fiber Can'] },
      { name: 'Dutchmill', aliases: ['Dutch Mill', 'Dutchmilk'] },
      { name: 'Jack Daniels Coke Can' },
      { name: 'Kopiko Lucky Day' },
      { name: 'Mogu-mogu' },
      { name: 'Nature Spring 1L', aliases: ["Nature's Spring 1L", 'Natures Spring 1L'] },
      { name: 'Pocari 500 mL', aliases: ['Pocari 500ML', 'Pocari 500 Ml'] },
      { name: 'Red Horse Grande' },
      { name: 'San Mig Flavored Can' },
      { name: 'San Mig Light Bottle' },
      { name: 'Smirnoff Mule Bottle' },
      { name: 'Vitamilk' },
      { name: 'Yakult' }
    ]
  },
  {
    name: 'Food',
    items: [
      { name: 'Ding Dong 100g', aliases: ['Dingdong', 'Dingdong 100g'] },
      { name: 'Happy 100g' },
      { name: 'Nova Small', aliases: ['Nova'] },
      { name: 'Piattos Small', aliases: ['Piattos'] },
      { name: 'PTM Balls', aliases: ['PTM Pickle Ball', 'PTM Ball', 'PTM Balls'] }
    ]
  },
  { name: 'Ice Cream', items: [] },
  { name: 'Others', items: [] }
];

const WEEKLY_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Th', 'Fri', 'Sat', 'Sun'];
const WEEKLY_ITEM_ALIASES = new Map();
let weeklyWeekStart = getWeeklyMonday(selectedDate);
let weeklyStockState = loadWeeklyStockState();

WEEKLY_STANDARD_CATEGORIES.forEach(category => {
  category.items.forEach(item => {
    const key = normalizeWeeklyItemName(item.name);
    const standardItem = { key, name: item.name, category: category.name };
    WEEKLY_ITEM_ALIASES.set(key, standardItem);
    (item.aliases || []).forEach(alias => WEEKLY_ITEM_ALIASES.set(normalizeWeeklyItemName(alias), standardItem));
  });
});

let weeklyLayoutState = loadWeeklyLayoutState();

function normalizeWeeklyItemName(name) {
  const raw = String(name || '').trim().toLowerCase();
  const normalized = normalizeItemName(raw).replace(/[^a-z0-9]/g, '');
  if (normalized) return normalized;
  const encoded = Array.from(raw).map(character => character.charCodeAt(0).toString(16)).join('-');
  return `item-${encoded || 'unnamed'}`;
}

function getWeeklyMonday(isoDate) {
  const [year, month, day] = String(isoDate || TODAY).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return toWeeklyISODate(date);
}

function toWeeklyISODate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getWeeklyDates(weekStart) {
  const [year, month, day] = weekStart.split('-').map(Number);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(year, month - 1, day + index);
    return toWeeklyISODate(date);
  });
}

function loadWeeklyStockState() {
  try {
    const raw = window.localStorage.getItem(WEEKLY_STOCK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Stored weekly stock data has an invalid format.');
    }
    return parsed;
  } catch (error) {
    console.error('Could not load weekly stock data:', error);
    showToast('Could not load saved weekly stock counts.');
    return {};
  }
}

function saveWeeklyStockState() {
  try {
    window.localStorage.setItem(WEEKLY_STOCK_KEY, JSON.stringify(weeklyStockState));
  } catch (error) {
    console.error('Could not save weekly stock data:', error);
    showToast('Could not save weekly stock counts in this browser.');
    return;
  }
  if (typeof queueWeeklySheetSync === 'function') {
    try {
      const weekKeys = new Set([...Object.keys(weeklyStockState), weeklyWeekStart]);
      weekKeys.forEach(weekKey => queueWeeklySheetSync(weekKey));
    } catch (error) {
      console.error('Could not queue weekly stock cloud sync:', error);
      showToast('Weekly stock was saved locally, but cloud sync could not be queued.');
    }
  }
}

function getWeeklyStockRecord(weekStart, itemKey) {
  if (!weeklyStockState[weekStart]) weeklyStockState[weekStart] = { items: {} };
  if (!weeklyStockState[weekStart].items) weeklyStockState[weekStart].items = {};
  const weekItems = weeklyStockState[weekStart].items;
  if (itemKey === 'dutchmill' && weekItems.dutchmilk) {
    if (!weekItems.dutchmill) {
      weekItems.dutchmill = weekItems.dutchmilk;
    } else {
      const canonical = weekItems.dutchmill;
      const alias = weekItems.dutchmilk;
      if ((canonical.beginningStock === undefined || canonical.beginningStock === '') &&
          alias.beginningStock !== undefined && alias.beginningStock !== '') {
        canonical.beginningStock = alias.beginningStock;
      }
      if (alias.endingManual && !canonical.endingManual) {
        canonical.endingStock = alias.endingStock;
        canonical.endingManual = true;
      } else if ((canonical.endingStock === undefined || canonical.endingStock === '') &&
          alias.endingStock !== undefined && alias.endingStock !== '') {
        canonical.endingStock = alias.endingStock;
      }
    }
  }
  if (!weeklyStockState[weekStart].items[itemKey]) {
    weeklyStockState[weekStart].items[itemKey] = {
      beginningStock: '',
      endingStock: '',
      endingManual: false
    };
  }
  return weeklyStockState[weekStart].items[itemKey];
}

function resolveWeeklyItem(name) {
  const cleanName = String(name || '').trim();
  const normalized = normalizeWeeklyItemName(cleanName);
  return WEEKLY_ITEM_ALIASES.get(normalized) || {
    key: normalized,
    name: cleanName,
    category: 'Others'
  };
}

function getWeeklyCategoryForItem(name, catalogId) {
  if (typeof weeklyLayoutState === 'undefined') return '';
  const targetId = String(catalogId || '');
  const targetName = resolveWeeklyItem(name).key;
  for (const category of weeklyLayoutState) {
    const match = category.items.find(item =>
      (targetId && String(item.catalogId || '') === targetId) ||
      (targetName && resolveWeeklyItem(item.name).key === targetName)
    );
    if (match) return category.name;
  }
  return '';
}

function createDefaultWeeklyLayout() {
  const layout = WEEKLY_STANDARD_CATEGORIES.map(category => ({
    name: category.name,
    items: category.items.map(item => {
      const catalogItem = findCatalogItemByName(item.name);
      return {
        name: canonicalItemName(item.name),
        ...(catalogItem ? { catalogId: getCatalogItemId(catalogItem) } : {})
      };
    })
  }));
  const knownKeys = new Set();
  layout.forEach(category => category.items.forEach(item => {
    knownKeys.add(resolveWeeklyItem(item.name).key);
  }));

  const discoveredItems = [];
  state.catalog.forEach(item => discoveredItems.push(item.name));
  state.txns.forEach(txn => (txn.items || []).forEach(item => discoveredItems.push(item.name)));
  discoveredItems.forEach(name => {
    const resolved = resolveWeeklyItem(name);
    if (resolved.name && !knownKeys.has(resolved.key)) {
      knownKeys.add(resolved.key);
      const catalogItem = findCatalogItemByName(name);
      layout.find(category => category.name === resolved.category).items.push({
        name: canonicalItemName(resolved.name),
        ...(catalogItem ? { catalogId: getCatalogItemId(catalogItem) } : {})
      });
    }
  });

  layout.forEach(category => category.items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));
  return layout;
}

function normalizeWeeklyLayout(parsed) {
  if (!Array.isArray(parsed)) throw new Error('Stored weekly item layout has an invalid format.');
  const usedKeys = new Set();
  return WEEKLY_STANDARD_CATEGORIES.map(category => {
    const storedCategory = parsed.find(entry => entry && entry.name === category.name);
    const items = storedCategory && Array.isArray(storedCategory.items) ? storedCategory.items : [];
    return {
      name: category.name,
      items: items.reduce((result, item) => {
        const name = typeof item === 'string' ? item : item && item.name;
        const catalogId = item && typeof item === 'object' ? item.catalogId : '';
        const catalogItem = findCatalogItemById(catalogId) || findCatalogItemByName(name);
        const resolved = resolveWeeklyItem(catalogItem ? catalogItem.name : name);
        if (!resolved.name || usedKeys.has(resolved.key)) return result;
        usedKeys.add(resolved.key);
        result.push({
          name: canonicalItemName(resolved.name),
          ...(catalogItem
            ? { catalogId: getCatalogItemId(catalogItem) }
            : catalogId ? { catalogId: String(catalogId) } : {})
        });
        return result;
      }, [])
    };
  });
}

function loadWeeklyLayoutState() {
  try {
    const raw = window.localStorage.getItem(WEEKLY_LAYOUT_KEY);
    if (!raw) {
      const layout = createDefaultWeeklyLayout();
      saveWeeklyLayoutState(layout);
      return layout;
    }
    const parsed = JSON.parse(raw);
    const layout = normalizeWeeklyLayout(parsed);
    if (JSON.stringify(parsed) !== JSON.stringify(layout)) saveWeeklyLayoutState(layout);
    return layout;
  } catch (error) {
    console.error('Could not load weekly item layout:', error);
    showToast('Could not load the saved weekly item layout. Default items were restored.');
    const layout = createDefaultWeeklyLayout();
    saveWeeklyLayoutState(layout);
    return layout;
  }
}

function saveWeeklyLayoutState(layout) {
  try {
    window.localStorage.setItem(WEEKLY_LAYOUT_KEY, JSON.stringify(layout || weeklyLayoutState));
  } catch (error) {
    console.error('Could not save weekly item layout:', error);
    showToast('Could not save the weekly item layout in this browser.');
    return;
  }
  if (typeof queueWeeklySheetSync === 'function') {
    try {
      const weekKeys = new Set([...Object.keys(weeklyStockState), weeklyWeekStart]);
      weekKeys.forEach(weekKey => queueWeeklySheetSync(weekKey));
    } catch (error) {
      console.error('Could not queue weekly layout cloud sync:', error);
      showToast('Weekly layout was saved locally, but cloud sync could not be queued.');
    }
  }
}

function syncWeeklyCatalogItemReferences(catalogId, mergedCatalogIds, oldNames, newName) {
  const targetId = String(catalogId || '');
  const catalogIds = new Set([targetId, ...(mergedCatalogIds || []).map(String)]);
  const oldNameList = (Array.isArray(oldNames) ? oldNames : [oldNames]).filter(Boolean);
  const oldKeys = new Set(oldNameList
    .map(normalizeWeeklyItemName)
    .filter(Boolean));
  const canonicalName = canonicalItemName(newName);
  let changed = false;
  const newItemKey = resolveWeeklyItem(canonicalName).key;

  weeklyLayoutState.forEach(category => {
    category.items.forEach(item => {
      const linkedById = item.catalogId && catalogIds.has(String(item.catalogId));
      const linkedByName = !item.catalogId && oldKeys.has(normalizeWeeklyItemName(item.name));
      if (!linkedById && !linkedByName) return;
      item.catalogId = targetId;
      item.name = canonicalName;
      changed = true;
    });
  });

  if (changed) {
    saveWeeklyLayoutState();
    oldNameList.forEach(oldName => {
      const oldItemKey = resolveWeeklyItem(oldName).key;
      if (oldItemKey === newItemKey) return;
      Object.keys(weeklyStockState).forEach(weekStart => {
        const weekItems = weeklyStockState[weekStart] && weeklyStockState[weekStart].items;
        if (!weekItems || !weekItems[oldItemKey]) return;
        const oldStock = weekItems[oldItemKey];
        const currentStock = weekItems[newItemKey];
        if (!currentStock) {
          weekItems[newItemKey] = oldStock;
        } else {
          if ((currentStock.beginningStock === undefined || currentStock.beginningStock === '') &&
              oldStock.beginningStock !== undefined && oldStock.beginningStock !== '') {
            currentStock.beginningStock = oldStock.beginningStock;
          }
          if (oldStock.endingManual && !currentStock.endingManual) {
            currentStock.endingStock = oldStock.endingStock;
            currentStock.endingManual = true;
          } else if ((currentStock.endingStock === undefined || currentStock.endingStock === '') &&
              oldStock.endingStock !== undefined && oldStock.endingStock !== '') {
            currentStock.endingStock = oldStock.endingStock;
          }
        }
        delete weekItems[oldItemKey];
      });
    });
    saveWeeklyStockState();
    const weeklyView = document.getElementById('view-weekly');
    if (weeklyView && !weeklyView.classList.contains('hidden')) renderWeeklySheet();
  }
}

function getWeeklyItems() {
  return weeklyLayoutState.map(category => ({
    name: category.name,
    items: category.items.map(item => {
      const catalogItem = findCatalogItemById(item.catalogId) || findCatalogItemByName(item.name);
      const resolved = resolveWeeklyItem(catalogItem ? catalogItem.name : item.name);
      return {
        ...resolved,
        name: canonicalItemName(resolved.name),
        catalogId: catalogItem ? getCatalogItemId(catalogItem) : item.catalogId,
        category: category.name
      };
    })
  }));
}

function getWeeklyCatalogItems() {
  const items = new Map();
  state.catalog.forEach(item => {
    const resolved = resolveWeeklyItem(item.name);
    if (resolved.name && !items.has(resolved.key)) items.set(resolved.key, canonicalItemName(resolved.name));
  });
  return Array.from(items.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function renderWeeklyCustomizationPanel() {
  const panel = document.getElementById('weekly-customizer-body');
  if (!panel) return;
  const catalogItems = getWeeklyCatalogItems();
  const categoryOptions = WEEKLY_STANDARD_CATEGORIES
    .map(category => `<option value="${esc(category.name)}">${esc(category.name)}</option>`)
    .join('');
  const categoryChoices = `<option value="" selected disabled>Choose a category</option>${categoryOptions}`;
  const editor = getWeeklyItems().map(category => `
    <section class="weekly-layout-category">
      <h3>${esc(category.name)} <span>(${category.items.length})</span></h3>
      <details class="weekly-category-catalog-picker">
        <summary>Pick from Store Catalog</summary>
        <div class="weekly-catalog-choice-list">
          ${catalogItems.length ? catalogItems.map(name => {
            const key = resolveWeeklyItem(name).key;
            const pickedCategory = weeklyLayoutState.find(entry =>
              entry.items.some(item => resolveWeeklyItem(item.name).key === key)
            );
            const alreadyHere = pickedCategory && pickedCategory.name === category.name;
            const status = alreadyHere
              ? 'Already picked here'
              : pickedCategory
                ? `Picked in ${pickedCategory.name} — select to move`
                : 'Not picked yet';
            const pickedClass = pickedCategory ? ' weekly-catalog-choice-picked' : '';
            return `
              <label class="weekly-catalog-choice${pickedClass}">
                <input type="checkbox" class="weekly-catalog-choice-input" data-weekly-category="${esc(category.name)}" value="${esc(name)}"${alreadyHere ? ' checked disabled' : ''} />
                <span><strong>${esc(name)}</strong><small>${esc(status)}</small></span>
              </label>
            `;
          }).join('') : '<p class="weekly-layout-empty">No catalog items available yet.</p>'}
        </div>
        <button type="button" class="btn btn-primary" onclick="addSelectedWeeklyCatalogItems('${category.name}')">Add Selected to ${esc(category.name)}</button>
      </details>
      ${category.items.length ? category.items.map((item, index) => `
        <div class="weekly-layout-item">
          <span class="weekly-layout-item-name">${esc(item.name)}</span>
          <label class="weekly-layout-category-select">
            <span class="sr-only">Category for ${esc(item.name)}</span>
            <select aria-label="Category for ${esc(item.name)}" onchange="moveWeeklyItem('${item.key}', this.value)">
              ${WEEKLY_STANDARD_CATEGORIES.map(option => `<option value="${esc(option.name)}"${option.name === category.name ? ' selected' : ''}>${esc(option.name)}</option>`).join('')}
            </select>
          </label>
          <div class="weekly-layout-item-actions">
            <button type="button" class="btn btn-soft" aria-label="Move ${esc(item.name)} up" title="Move up" onclick="reorderWeeklyItem('${item.key}', -1)" ${index === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-soft" aria-label="Move ${esc(item.name)} down" title="Move down" onclick="reorderWeeklyItem('${item.key}', 1)" ${index === category.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="btn btn-soft weekly-remove-item" aria-label="Remove ${esc(item.name)}" onclick="removeWeeklyItem('${item.key}')">Remove</button>
          </div>
        </div>
      `).join('') : '<p class="weekly-layout-empty">No items in this category.</p>'}
    </section>
  `).join('');

  panel.innerHTML = `
    <div class="weekly-custom-item-add">
      <form class="weekly-item-add-form" onsubmit="addWeeklyCustomItem(event)">
        <label class="weekly-form-field" for="weekly-custom-item-name">
          <span>Add a custom item</span>
          <input id="weekly-custom-item-name" type="text" maxlength="100" placeholder="Type item name" required />
        </label>
        <label class="weekly-form-field" for="weekly-custom-item-category">
          <span>Category</span>
          <select id="weekly-custom-item-category" required>${categoryChoices}</select>
        </label>
        <button type="submit" class="btn btn-primary">Add Custom Item</button>
      </form>
    </div>
    <p class="weekly-customizer-help">Each category has its own catalog picker. Check multiple items and add them together. Green items are already on the sheet; selecting one from another category moves it. Changes save automatically.</p>
    <div class="weekly-layout-editor">${editor}</div>
  `;
}

function saveAndRenderWeeklyLayout() {
  saveWeeklyLayoutState();
  renderWeeklySheet();
}

function addWeeklyItem(name, categoryName) {
  const cleanName = String(name || '').trim();
  const category = weeklyLayoutState.find(entry => entry.name === categoryName);
  if (!cleanName || !category) {
    showToast('Enter an item name and choose a valid category.');
    return false;
  }
  const catalogItem = findCatalogItemByName(cleanName);
  const item = resolveWeeklyItem(catalogItem ? catalogItem.name : cleanName);
  const existingCategory = weeklyLayoutState.find(entry => entry.items.some(existing => resolveWeeklyItem(existing.name).key === item.key));
  if (existingCategory) {
    const existingIndex = existingCategory.items.findIndex(existing => resolveWeeklyItem(existing.name).key === item.key);
    if (existingCategory.name === category.name) {
      const existingItem = existingCategory.items[existingIndex];
      if (catalogItem && !existingItem.catalogId) {
        existingItem.catalogId = getCatalogItemId(catalogItem);
        saveAndRenderWeeklyLayout();
      }
      showToast('That item is already in this weekly sheet category.');
      return false;
    }
    const [existingItem] = existingCategory.items.splice(existingIndex, 1);
    if (catalogItem) {
      existingItem.catalogId = getCatalogItemId(catalogItem);
      existingItem.name = canonicalItemName(item.name);
    }
    category.items.push(existingItem);
    saveAndRenderWeeklyLayout();
    showToast(`${item.name} moved to ${category.name}.`);
    return true;
  }
  category.items.push({
    name: canonicalItemName(item.name),
    ...(catalogItem ? { catalogId: getCatalogItemId(catalogItem) } : {})
  });
  saveAndRenderWeeklyLayout();
  return true;
}

function addSelectedWeeklyCatalogItems(categoryName) {
  const destination = weeklyLayoutState.find(category => category.name === categoryName);
  if (!destination) return;
  const selectedNames = Array.from(document.querySelectorAll('.weekly-catalog-choice-input:checked'))
    .filter(input => input.dataset.weeklyCategory === categoryName && !input.disabled)
    .map(input => input.value);
  if (!selectedNames.length) {
    showToast('Select one or more catalog items first.');
    return;
  }

  selectedNames.forEach(name => {
    const catalogItem = findCatalogItemByName(name);
    const resolved = resolveWeeklyItem(catalogItem ? catalogItem.name : name);
    const source = weeklyLayoutState.find(category =>
      category.items.some(item => resolveWeeklyItem(item.name).key === resolved.key)
    );
    if (source) {
      const index = source.items.findIndex(item => resolveWeeklyItem(item.name).key === resolved.key);
      const [existingItem] = source.items.splice(index, 1);
      if (catalogItem) {
        existingItem.catalogId = getCatalogItemId(catalogItem);
        existingItem.name = canonicalItemName(resolved.name);
      }
      destination.items.push(existingItem);
    } else {
      destination.items.push({
        name: canonicalItemName(resolved.name),
        ...(catalogItem ? { catalogId: getCatalogItemId(catalogItem) } : {})
      });
    }
  });
  saveAndRenderWeeklyLayout();
}

function addWeeklyCustomItem(event) {
  event.preventDefault();
  const nameInput = document.getElementById('weekly-custom-item-name');
  const category = document.getElementById('weekly-custom-item-category').value;
  if (addWeeklyItem(nameInput.value, category)) {
    const refreshedInput = document.getElementById('weekly-custom-item-name');
    if (refreshedInput) refreshedInput.value = '';
  }
}

function moveWeeklyItem(itemKey, categoryName) {
  const destination = weeklyLayoutState.find(category => category.name === categoryName);
  if (!destination) return;
  let movedItem = null;
  weeklyLayoutState.forEach(category => {
    const index = category.items.findIndex(item => resolveWeeklyItem(item.name).key === itemKey);
    if (index >= 0) movedItem = category.items.splice(index, 1)[0];
  });
  if (movedItem && destination) destination.items.push(movedItem);
  saveAndRenderWeeklyLayout();
}

async function removeWeeklyItem(itemKey) {
  const authorized = await requireActionPassword({
    title: 'Remove this weekly item?',
    message: 'This item will be removed from the weekly inventory and sales sheet.',
    confirmLabel: 'Remove item',
    danger: true
  });
  if (!authorized) return;
  weeklyLayoutState.forEach(category => {
    category.items = category.items.filter(item => resolveWeeklyItem(item.name).key !== itemKey);
  });
  saveAndRenderWeeklyLayout();
}

function reorderWeeklyItem(itemKey, direction) {
  const category = weeklyLayoutState.find(entry => entry.items.some(item => resolveWeeklyItem(item.name).key === itemKey));
  if (!category) return;
  const index = category.items.findIndex(item => resolveWeeklyItem(item.name).key === itemKey);
  const targetIndex = index + Number(direction);
  if (targetIndex < 0 || targetIndex >= category.items.length) return;
  [category.items[index], category.items[targetIndex]] = [category.items[targetIndex], category.items[index]];
  saveAndRenderWeeklyLayout();
}

function getWeeklySales(weekDates, weeklyItems) {
  const dayIndex = new Map(weekDates.map((date, index) => [date, index]));
  const sales = new Map(weeklyItems.map(item => [item.key, Array(7).fill(0)]));
  state.txns.forEach(txn => {
    const index = dayIndex.get(txn.date);
    if (index === undefined) return;
    (txn.items || []).forEach(item => {
      const catalogItem = findCatalogItemById(item.catalogId) || findCatalogItemByName(item.name);
      const resolved = resolveWeeklyItem(catalogItem ? catalogItem.name : item.name);
      const quantities = sales.get(resolved.key);
      if (quantities) quantities[index] += Number(item.qty) || 1;
    });
  });
  return sales;
}

function getWeeklyDailyTotals(weekDates) {
  return weekDates.map(date => {
    let cash = 0;
    let debt = 0;
    state.txns.forEach(txn => {
      if (txn.date === date && txn.type === 'Cash') cash += Number(txn.total) || 0;
      if (txn.date === date && txn.type === 'Utang') {
        debt += getUtangInfoOnOriginDate(txn).remaining;
      }
    });
    state.payments.forEach(payment => {
      if (payment.paidDate === date) cash += Number(payment.amount) || 0;
    });
    state.deposits.forEach(deposit => {
      if (deposit.date === date) cash += Number(deposit.amount) || 0;
    });
    state.depositReturns.forEach(record => {
      if (record.date === date) cash -= Number(record.amount) || 0;
    });
    return { cash: money(cash), debt: money(debt) };
  });
}

function formatWeeklyRange(weekDates) {
  const start = new Date(`${weekDates[0]}T00:00:00`);
  const end = new Date(`${weekDates[6]}T00:00:00`);
  const startMonth = start.toLocaleDateString('en-US', { month: 'long' });
  const endMonth = end.toLocaleDateString('en-US', { month: 'long' });
  if (start.getFullYear() !== end.getFullYear()) {
    return `${startMonth} ${start.getDate()}, ${start.getFullYear()}–${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${startMonth} ${start.getDate()}–${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
  }
  return `${startMonth} ${start.getDate()}–${end.getDate()}, ${end.getFullYear()}`;
}

function weeklyStockInputId(weekStart, itemKey, field) {
  return `weekly-${field}-${weekStart}-${itemKey}`;
}

function updateWeeklyStock(weekStart, itemKey, field, value) {
  const stock = getWeeklyStockRecord(weekStart, itemKey);
  if (field === 'beginningStock') {
    stock.beginningStock = value;
    if (!stock.endingManual) {
      const endingInput = document.getElementById(weeklyStockInputId(weekStart, itemKey, 'endingStock'));
      const weeklySales = endingInput ? Number(endingInput.dataset.weeklySales) || 0 : 0;
      stock.endingStock = value === '' ? '' : String(Number(value) - weeklySales);
      if (endingInput) endingInput.value = stock.endingStock;
    }
  } else if (field === 'endingStock') {
    stock.endingManual = value !== '';
    stock.endingStock = value;
    if (!stock.endingManual) {
      const beginning = stock.beginningStock;
      const endingInput = document.getElementById(weeklyStockInputId(weekStart, itemKey, 'endingStock'));
      const weeklySales = endingInput ? Number(endingInput.dataset.weeklySales) || 0 : 0;
      stock.endingStock = beginning === '' ? '' : String(Number(beginning) - weeklySales);
      if (endingInput) endingInput.value = stock.endingStock;
    }
  } else {
    return;
  }
  saveWeeklyStockState();
}

function updateWeeklyStockDerivedValues(weekStart, item, weeklySales) {
  const stock = getWeeklyStockRecord(weekStart, item.key);
  const beginningStock = stock.beginningStock === undefined ? '' : String(stock.beginningStock);
  if (!stock.endingManual) {
    const computedEnding = beginningStock === ''
      ? ''
      : String(Number(beginningStock) - weeklySales);
    if (stock.endingStock !== computedEnding) {
      stock.endingStock = computedEnding;
      return true;
    }
  }
  return false;
}

function shiftWeeklyWeek(offsetDays) {
  const [year, month, day] = weeklyWeekStart.split('-').map(Number);
  const date = new Date(year, month - 1, day + offsetDays);
  weeklyWeekStart = toWeeklyISODate(date);
  renderWeeklySheet();
}

function goToThisWeek() {
  weeklyWeekStart = getWeeklyMonday(TODAY);
  renderWeeklySheet();
}

function printWeeklySheet() {
  toggleWeeklySheetFullscreen(false);
  document.body.classList.add('weekly-printing');
  window.addEventListener('afterprint', () => document.body.classList.remove('weekly-printing'), { once: true });
  window.print();
  window.setTimeout(() => document.body.classList.remove('weekly-printing'), 2000);
}

function toggleWeeklySheetFullscreen(forceOpen) {
  const sheet = document.getElementById('weekly-sheet');
  const button = document.getElementById('btn-weekly-fullscreen');
  if (!sheet || !button) return;

  const shouldOpen = typeof forceOpen === 'boolean'
    ? forceOpen
    : !sheet.classList.contains('weekly-sheet-fullscreen');
  sheet.classList.toggle('weekly-sheet-fullscreen', shouldOpen);
  document.body.classList.toggle('weekly-sheet-fullscreen-open', shouldOpen);
  button.setAttribute('aria-expanded', String(shouldOpen));
  button.textContent = shouldOpen ? 'Exit Full Screen' : 'View Full Screen';
  if (shouldOpen) sheet.scrollTop = 0;
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') toggleWeeklySheetFullscreen(false);
});

function renderWeeklySheet() {
  renderWeeklyCustomizationPanel();
  const weekDates = getWeeklyDates(weeklyWeekStart);
  const weeklyItems = getWeeklyItems();
  const flattenedItems = weeklyItems.reduce((all, category) => all.concat(category.items), []);
  const sales = getWeeklySales(weekDates, flattenedItems);
  const dailyTotals = getWeeklyDailyTotals(weekDates);
  const range = formatWeeklyRange(weekDates);
  let stockChanged = false;

  document.getElementById('weekly-week-range').textContent = range;
  const headerCells = weekDates.map((date, index) => {
    const day = new Date(`${date}T00:00:00`);
    return `<th class="weekly-day-column">${WEEKLY_DAY_LABELS[index]}<br><span>${day.getMonth() + 1}/${day.getDate()}</span></th>`;
  }).join('');

  const categoryRows = weeklyItems.map(category => `
    <tbody>
      <tr class="weekly-category-row"><th colspan="11">${category.name}</th></tr>
      ${category.items.map(item => {
        const dailySales = sales.get(item.key) || Array(7).fill(0);
        const weeklySales = dailySales.reduce((sum, qty) => sum + qty, 0);
        const stock = getWeeklyStockRecord(weeklyWeekStart, item.key);
        if (updateWeeklyStockDerivedValues(weeklyWeekStart, item, weeklySales)) stockChanged = true;
        const beginningStock = stock.beginningStock === undefined ? '' : String(stock.beginningStock);
        const endingStock = stock.endingStock === undefined ? '' : String(stock.endingStock);
        const beginningId = weeklyStockInputId(weeklyWeekStart, item.key, 'beginningStock');
        const endingId = weeklyStockInputId(weeklyWeekStart, item.key, 'endingStock');
        return `
          <tr>
            <td class="weekly-item-name">${esc(item.name)}</td>
            <td><input id="${beginningId}" class="weekly-stock-input" type="number" min="0" step="1" value="${esc(beginningStock)}" aria-label="Beginning stock for ${esc(item.name)}" oninput="updateWeeklyStock('${weeklyWeekStart}', '${item.key}', 'beginningStock', this.value)" /></td>
            ${dailySales.map(qty => `<td>${qty}</td>`).join('')}
            <td class="weekly-total-column weekly-item-week-total">${weeklySales}</td>
            <td><input id="${endingId}" class="weekly-stock-input" type="number" step="1" value="${esc(endingStock)}" data-weekly-sales="${weeklySales}" aria-label="Ending stock for ${esc(item.name)}" oninput="updateWeeklyStock('${weeklyWeekStart}', '${item.key}', 'endingStock', this.value)" /></td>
          </tr>
        `;
      }).join('')}
    </tbody>
  `).join('');

  const weeklyCash = money(dailyTotals.reduce((sum, day) => sum + day.cash, 0));
  const weeklyDebt = money(dailyTotals.reduce((sum, day) => sum + day.debt, 0));
  document.getElementById('weekly-table-wrap').innerHTML = `
    <table class="weekly-table">
      <thead>
        <tr>
          <th rowspan="2">Item</th>
          <th class="weekly-stock-column" rowspan="2">Beginning<br>Stock</th>
          <th colspan="7">Sales</th>
          <th class="weekly-total-column" rowspan="2">Weekly<br>Total Sold</th>
          <th class="weekly-stock-column" rowspan="2">Ending<br>Stock</th>
        </tr>
        <tr>${headerCells}</tr>
      </thead>
      ${categoryRows}
      <tfoot>
        <tr class="weekly-summary-row weekly-summary-cash">
          <th colspan="2">Cash Collected</th>
          ${dailyTotals.map(day => `<td>${peso(day.cash)}</td>`).join('')}
          <td class="weekly-total-column">${peso(weeklyCash)}</td>
          <td></td>
        </tr>
        <tr class="weekly-summary-row weekly-summary-debt">
          <th colspan="2">Debt</th>
          ${dailyTotals.map(day => `<td>${peso(day.debt)}</td>`).join('')}
          <td class="weekly-total-column">${peso(weeklyDebt)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
  `;
  if (stockChanged) saveWeeklyStockState();
}
