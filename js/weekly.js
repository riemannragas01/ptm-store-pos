// PTM Store POS Tracker weekly inventory and sales sheet, stock persistence, and print view.

const WEEKLY_STOCK_KEY = 'ptm_store_weekly_stock_v1';
const WEEKLY_LAYOUT_KEY = 'ptm_store_weekly_layout_v1';
const WEEKLY_STANDARD_CATEGORIES = [
  {
    name: 'Drinks',
    items: [
      { name: 'C2', aliases: ['C2solo', 'C2 Solo'] },
      { name: 'Chuckie' },
      { name: 'BOOST', aliases: ['Boost'] },
      { name: 'Coke 1.5', aliases: ['Coke 1.5L'] },
      { name: 'Coke Mismo' },
      { name: 'Coke Zero Can' },
      { name: 'Del Monte 4S Can', aliases: ['Delmonte 4S Can'] },
      { name: 'Del Monte Fiber Can', aliases: ['Delmonte Fiber Can'] },
      { name: 'Dutchmill', aliases: ['Dutch Mill', 'Dutchmilk'] },
      { name: 'Jack dan Coke Can', aliases: ['Jack Daniels Coke Can', 'Jack Daniel Coke Can', 'Jack daniels Coke Can'] },
      { name: 'Kopiko Lucky Day' },
      { name: 'Mogu-mogu' },
      { name: 'Nature Spring 1L', aliases: ["Nature's Spring 1L", 'Natures Spring 1L'] },
      { name: 'Pocari 500 mL', aliases: ['Pocari 500ML', 'Pocari 500 Ml'] },
      { name: 'Red Horse 1L', aliases: ['Red Horse Grande', 'Redhorse 1L'] },
      { name: 'Royal 1.5L', aliases: ['Royal 1.5 L', 'Royal 1.5L'] },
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

const WEEKLY_ITEM_ALIASES = new Map();
let weeklyWeekStart = getWeeklyMonday(selectedDate);
let weeklyDayCount = 7;
let weeklyInventoryDate = selectedDate;
let weeklyStockState = loadWeeklyStockState();
let weeklyStockMigrationChanged = false;
const weeklyCountedMarks = new Set();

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

function getWeeklyDates(weekStart, dayCount) {
  const [year, month, day] = weekStart.split('-').map(Number);
  return Array.from({ length: dayCount === undefined ? 7 : dayCount }, (_, index) => {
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

function emptyWeeklyDayStockRecord() {
  return {
    beginningStock: '',
    beginningManual: false,
    receivedQty: '',
    actualEndingStock: ''
  };
}

function normalizeWeeklyStockRecord(weekStart, stock) {
  if (!stock || typeof stock !== 'object' || Array.isArray(stock)) {
    stock = {};
    weeklyStockMigrationChanged = true;
  }
  if (!stock.dailyCounts || typeof stock.dailyCounts !== 'object' || Array.isArray(stock.dailyCounts)) {
    const weekDates = getWeeklyDates(weekStart);
    const dailyCounts = {};
    const hasBeginning = stock.beginningStock !== undefined &&
      stock.beginningStock !== null && stock.beginningStock !== '';
    const hasManualEnding = stock.endingManual &&
      stock.endingStock !== undefined && stock.endingStock !== null && stock.endingStock !== '';

    if (hasBeginning) {
      dailyCounts[weekDates[0]] = {
        ...emptyWeeklyDayStockRecord(),
        beginningStock: String(stock.beginningStock),
        beginningManual: true
      };
    }
    if (hasManualEnding) {
      if (!dailyCounts[weekDates[6]]) {
        dailyCounts[weekDates[6]] = emptyWeeklyDayStockRecord();
      }
      dailyCounts[weekDates[6]].actualEndingStock = String(stock.endingStock);
    }

    stock.dailyCounts = dailyCounts;
    delete stock.beginningStock;
    delete stock.endingStock;
    delete stock.endingManual;
    weeklyStockMigrationChanged = true;
  }
  return stock;
}

function mergeWeeklyStockRecords(target, source) {
  const targetStorageRoomUpdatedAt = Date.parse(target.storageRoomUpdatedAt || '') || 0;
  const sourceStorageRoomUpdatedAt = Date.parse(source.storageRoomUpdatedAt || '') || 0;
  if (source.storageRoomQty !== undefined &&
      (target.storageRoomQty === undefined || sourceStorageRoomUpdatedAt >= targetStorageRoomUpdatedAt)) {
    target.storageRoomQty = source.storageRoomQty;
    target.storageRoomUpdatedAt = source.storageRoomUpdatedAt;
  }

  Object.keys(source.dailyCounts || {}).forEach(date => {
    const sourceDay = source.dailyCounts[date];
    if (!sourceDay || typeof sourceDay !== 'object' || Array.isArray(sourceDay)) return;
    if (!target.dailyCounts[date] || typeof target.dailyCounts[date] !== 'object') {
      target.dailyCounts[date] = { ...sourceDay };
      return;
    }
    const targetDay = target.dailyCounts[date];
    if (!targetDay.beginningManual && sourceDay.beginningManual) {
      targetDay.beginningStock = sourceDay.beginningStock;
      targetDay.beginningManual = true;
    }
    ['receivedQty', 'actualEndingStock'].forEach(field => {
      if ((targetDay[field] === undefined || targetDay[field] === '') &&
          sourceDay[field] !== undefined && sourceDay[field] !== '') {
        targetDay[field] = sourceDay[field];
      }
    });
  });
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
      const weekKeys = new Set([...Object.keys(weeklyStockState), getWeeklyMonday(weeklyWeekStart)]);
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
      weekItems.dutchmill = normalizeWeeklyStockRecord(weekStart, weekItems.dutchmilk);
    } else {
      const canonical = normalizeWeeklyStockRecord(weekStart, weekItems.dutchmill);
      weekItems.dutchmill = canonical;
      const alias = normalizeWeeklyStockRecord(weekStart, weekItems.dutchmilk);
      mergeWeeklyStockRecords(canonical, alias);
    }
    delete weekItems.dutchmilk;
    weeklyStockMigrationChanged = true;
  }
  if (!weeklyStockState[weekStart].items[itemKey]) {
    weeklyStockState[weekStart].items[itemKey] = { dailyCounts: {} };
  }
  weekItems[itemKey] = normalizeWeeklyStockRecord(weekStart, weekItems[itemKey]);
  return weekItems[itemKey];
}

function getWeeklyDayStockRecord(weekStart, itemKey, date) {
  const stock = getWeeklyStockRecord(getWeeklyMonday(date || weekStart), itemKey);
  if (!stock.dailyCounts[date]) stock.dailyCounts[date] = emptyWeeklyDayStockRecord();
  return stock.dailyCounts[date];
}

function getWeeklyStorageRoomStock(itemKey) {
  let latestValue = '';
  let latestTimestamp = -1;
  Object.keys(weeklyStockState).forEach(weekStart => {
    const itemStock = weeklyStockState[weekStart] &&
      weeklyStockState[weekStart].items &&
      weeklyStockState[weekStart].items[itemKey];
    if (!itemStock || itemStock.storageRoomQty === undefined) return;
    const timestamp = Date.parse(itemStock.storageRoomUpdatedAt || '') || 0;
    if (timestamp >= latestTimestamp) {
      latestTimestamp = timestamp;
      latestValue = String(itemStock.storageRoomQty);
    }
  });
  return latestValue;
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
      const weekKeys = new Set([...Object.keys(weeklyStockState), getWeeklyMonday(weeklyWeekStart)]);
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
          mergeWeeklyStockRecords(
            normalizeWeeklyStockRecord(weekStart, currentStock),
            normalizeWeeklyStockRecord(weekStart, oldStock)
          );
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
  const sales = new Map(weeklyItems.map(item => [item.key, Array(weekDates.length).fill(0)]));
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
  const end = new Date(`${weekDates[weekDates.length - 1]}T00:00:00`);
  const startMonth = start.toLocaleDateString('en-US', { month: 'long' });
  const endMonth = end.toLocaleDateString('en-US', { month: 'long' });
  if (weekDates.length === 1) {
    return `${startMonth} ${start.getDate()}, ${start.getFullYear()}`;
  }
  if (start.getFullYear() !== end.getFullYear()) {
    return `${startMonth} ${start.getDate()}, ${start.getFullYear()}–${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${startMonth} ${start.getDate()}–${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
  }
  return `${startMonth} ${start.getDate()}–${end.getDate()}, ${end.getFullYear()}`;
}

function weeklyStockInputId(weekStart, itemKey, date, field) {
  return `weekly-${field}-${weekStart}-${itemKey}-${date}`;
}

function parseStockCount(value) {
  if (value === '' || value === undefined || value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function getWeeklyDailyInventory(weekStart, item, weekDates, dailySales) {
  let previousExpected = null;
  let previousActual = null;
  return weekDates.map((date, index) => {
    const stock = getWeeklyDayStockRecord(weekStart, item.key, date);
    const manualBeginning = stock.beginningManual
      ? parseStockCount(stock.beginningStock)
      : null;
    const beginningStock = manualBeginning !== null
      ? manualBeginning
      : index === 0
        ? null
        : previousActual !== null ? previousActual : previousExpected;
    const receivedQty = parseStockCount(stock.receivedQty) || 0;
    const sold = Number(dailySales[index]) || 0;
    const storageRoomStock = parseStockCount(getWeeklyStorageRoomStock(item.key));
    const expectedEndingStock = beginningStock === null
      ? null
      : beginningStock + receivedQty - sold;
    const totalStock = beginningStock === null || storageRoomStock === null
      ? null
      : storageRoomStock + beginningStock + receivedQty;
    const actualEndingStock = parseStockCount(stock.actualEndingStock);
    const totalEndingStock = totalStock === null ? null : totalStock - sold;
    const variance = actualEndingStock === null || expectedEndingStock === null
      ? null
      : actualEndingStock - expectedEndingStock;

    previousExpected = expectedEndingStock;
    previousActual = actualEndingStock;
    return {
      beginningStock,
      beginningManual: stock.beginningManual,
      receivedQty: stock.receivedQty,
      sold,
      expectedEndingStock,
      totalStock,
      totalEndingStock,
      actualEndingStock,
      variance
    };
  });
}

function updateWeeklyStock(weekStart, itemKey, date, field, value) {
  if (!getWeeklyDates(weekStart, weeklyDayCount).includes(date)) return;
  if (!['beginningStock', 'receivedQty', 'actualEndingStock'].includes(field)) return;
  if (value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 0)) {
    showToast('Enter a whole number of zero or more.');
    renderWeeklySheet();
    return;
  }

  const stock = getWeeklyDayStockRecord(weekStart, itemKey, date);
  let storageRoomQty;
  if (field === 'receivedQty') {
    const previousReceivedQty = parseStockCount(stock.receivedQty) || 0;
    const nextReceivedQty = parseStockCount(value) || 0;
    const receivedDifference = nextReceivedQty - previousReceivedQty;
    if (receivedDifference > 0) {
      storageRoomQty = parseStockCount(getWeeklyStorageRoomStock(itemKey));
      if (storageRoomQty === null) {
        showToast('Enter the storage-room Stocks quantity before receiving items.');
        renderWeeklySheet();
        return;
      }
      if (receivedDifference > storageRoomQty) {
        showToast(`Only ${storageRoomQty} item${storageRoomQty === 1 ? '' : 's'} available in Stocks.`);
        renderWeeklySheet();
        return;
      }
      setWeeklyStorageRoomStock(itemKey, String(storageRoomQty - receivedDifference));
    } else if (receivedDifference < 0) {
      storageRoomQty = parseStockCount(getWeeklyStorageRoomStock(itemKey));
      if (storageRoomQty !== null) {
        setWeeklyStorageRoomStock(itemKey, String(storageRoomQty - receivedDifference));
      }
    }
  }

  if (field === 'beginningStock') {
    stock.beginningStock = value;
    stock.beginningManual = value !== '';
  } else if (field === 'receivedQty') {
    stock.receivedQty = value;
  } else {
    stock.actualEndingStock = value;
  }
  saveWeeklyStockState();
  renderWeeklySheet();
}

function setWeeklyStorageRoomStock(itemKey, value) {
  const updatedAt = new Date().toISOString();
  const weekKeys = new Set([...Object.keys(weeklyStockState), getWeeklyMonday(weeklyWeekStart)]);
  weekKeys.forEach(weekStart => {
    const stock = getWeeklyStockRecord(weekStart, itemKey);
    stock.storageRoomQty = value;
    stock.storageRoomUpdatedAt = updatedAt;
  });
}

function updateWeeklyStorageStock(itemKey, value) {
  if (value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 0)) {
    showToast('Enter a whole number of zero or more.');
    renderWeeklySheet();
    return;
  }

  setWeeklyStorageRoomStock(itemKey, value);
  saveWeeklyStockState();
  renderWeeklySheet();
}

function applyWeeklyRange() {
  const startDate = document.getElementById('weekly-range-start').value;
  const dayCount = Number(document.getElementById('weekly-range-days').value);
  const parsedStart = new Date(`${startDate}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      toWeeklyISODate(parsedStart) !== startDate ||
      !Number.isInteger(dayCount) || dayCount < 1 || dayCount > 31) {
    showToast('Choose a valid start date and a number of days from 1 to 31.');
    return;
  }
  weeklyWeekStart = startDate;
  weeklyDayCount = dayCount;
  weeklyInventoryDate = startDate;
  renderWeeklySheet();
}

function shiftWeeklyRange(direction) {
  const [year, month, day] = weeklyWeekStart.split('-').map(Number);
  const date = new Date(year, month - 1, day + (Number(direction) * weeklyDayCount));
  weeklyWeekStart = toWeeklyISODate(date);
  weeklyInventoryDate = weeklyWeekStart;
  renderWeeklySheet();
}

function goToThisWeek() {
  weeklyWeekStart = getWeeklyMonday(TODAY);
  weeklyDayCount = 7;
  weeklyInventoryDate = TODAY;
  renderWeeklySheet();
}

function shiftWeeklyInventoryDay(direction) {
  const weekDates = getWeeklyDates(weeklyWeekStart, weeklyDayCount);
  const currentIndex = weekDates.indexOf(weeklyInventoryDate);
  const nextIndex = currentIndex + Number(direction);
  if (currentIndex < 0 || nextIndex < 0 || nextIndex >= weekDates.length) return;
  weeklyInventoryDate = weekDates[nextIndex];
  renderWeeklySheet();
}

function updateWeeklyCountedMark(date, itemKey, checked, checkbox) {
  const key = JSON.stringify([date, itemKey]);
  if (checked) weeklyCountedMarks.add(key);
  else weeklyCountedMarks.delete(key);
  checkbox.closest('tr').classList.toggle('weekly-counted-row', checked);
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
  const weekDates = getWeeklyDates(weeklyWeekStart, weeklyDayCount);
  let inventoryDayIndex = weekDates.indexOf(weeklyInventoryDate);
  if (inventoryDayIndex < 0) {
    inventoryDayIndex = 0;
    weeklyInventoryDate = weekDates[0];
  }
  const inventoryDate = weekDates[inventoryDayIndex];
  const calculationStart = getWeeklyMonday(weeklyWeekStart);
  const leadingDayCount = (new Date(`${weeklyWeekStart}T00:00:00`).getDay() + 6) % 7;
  const calculationDates = getWeeklyDates(calculationStart, leadingDayCount + weeklyDayCount);
  const startDateInput = document.getElementById('weekly-range-start');
  const dayCountInput = document.getElementById('weekly-range-days');
  if (startDateInput) startDateInput.value = weeklyWeekStart;
  if (dayCountInput) dayCountInput.value = String(weeklyDayCount);
  const weeklyItems = getWeeklyItems();
  const flattenedItems = weeklyItems.reduce((all, category) => all.concat(category.items), []);
  const calculationSales = getWeeklySales(calculationDates, flattenedItems);
  const sales = new Map(flattenedItems.map(item => [
    item.key,
    (calculationSales.get(item.key) || Array(calculationDates.length).fill(0)).slice(leadingDayCount)
  ]));
  const dailyTotals = getWeeklyDailyTotals(weekDates);
  const inventoryByItem = new Map(flattenedItems.map(item => [
    item.key,
    getWeeklyDailyInventory(
      calculationStart,
      item,
      calculationDates,
      calculationSales.get(item.key) || Array(calculationDates.length).fill(0)
    ).slice(leadingDayCount)
  ]));
  const range = formatWeeklyRange(weekDates);

  document.getElementById('weekly-week-range').textContent = range;
  const headerCells = weekDates.map(date => {
    const day = new Date(`${date}T00:00:00`);
    const dayLabel = day.toLocaleDateString('en-US', { weekday: 'short' });
    return `<th class="weekly-day-column">${dayLabel}<br><span>${day.getMonth() + 1}/${day.getDate()}</span></th>`;
  }).join('');

  const weeklySalesRows = weeklyItems.map(category => `
    <tbody>
      <tr class="weekly-category-row"><th colspan="${weekDates.length + 4}">${esc(category.name)}</th></tr>
      ${category.items.map(item => {
        const dailySales = sales.get(item.key) || Array(weekDates.length).fill(0);
        const weeklySales = dailySales.reduce((sum, qty) => sum + qty, 0);
        const rangeInventory = inventoryByItem.get(item.key);
        const beginningStock = rangeInventory.length ? rangeInventory[0].beginningStock : null;
        const storageRoomStock = parseStockCount(getWeeklyStorageRoomStock(item.key));
        const received = rangeInventory.reduce(
          (sum, day) => sum + (parseStockCount(day.receivedQty) || 0),
          0
        );
        const totalStock = beginningStock === null || storageRoomStock === null
          ? null
          : storageRoomStock + beginningStock + received;
        const endingStock = totalStock === null ? null : totalStock - weeklySales;
        return `
          <tr>
            <td class="weekly-item-name">${esc(item.name)}</td>
            <td class="weekly-stock-derived">${totalStock === null ? '—' : totalStock}</td>
            ${dailySales.map(qty => `<td>${qty}</td>`).join('')}
            <td class="weekly-total-column weekly-item-week-total">${weeklySales}</td>
            <td class="weekly-stock-derived">${endingStock === null ? '—' : endingStock}</td>
          </tr>
        `;
      }).join('')}
    </tbody>
  `).join('');

  const inventoryDay = new Date(`${inventoryDate}T00:00:00`);
  const inventoryDayLabel = inventoryDay.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  const inventoryCategoryRows = weeklyItems.map(category => `
      <tbody>
        <tr class="weekly-category-row"><th colspan="10">${esc(category.name)}</th></tr>
        ${category.items.map(item => {
          const inventory = inventoryByItem.get(item.key)[inventoryDayIndex];
          const dayStock = getWeeklyDayStockRecord(weeklyWeekStart, item.key, inventoryDate);
          const beginningValue = inventory.beginningManual
            ? dayStock.beginningStock
            : inventory.beginningStock === null ? '' : String(inventory.beginningStock);
          const receivedValue = dayStock.receivedQty === undefined ? '' : String(dayStock.receivedQty);
          const actualValue = dayStock.actualEndingStock === undefined ? '' : String(dayStock.actualEndingStock);
          const beginningId = weeklyStockInputId(weeklyWeekStart, item.key, inventoryDate, 'beginningStock');
          const receivedId = weeklyStockInputId(weeklyWeekStart, item.key, inventoryDate, 'receivedQty');
          const actualId = weeklyStockInputId(weeklyWeekStart, item.key, inventoryDate, 'actualEndingStock');
          const countedKey = JSON.stringify([inventoryDate, item.key]);
          const isCounted = weeklyCountedMarks.has(countedKey);
          const variance = inventory.variance;
          const varianceLabel = variance === null ? '—' : variance > 0 ? `+${variance}` : String(variance);
          const varianceClass = variance === null
            ? ''
            : variance < 0 ? 'weekly-variance-shortage' : variance > 0 ? 'weekly-variance-surplus' : 'weekly-variance-balanced';
          const onChange = field =>
            `onchange="updateWeeklyStock('${weeklyWeekStart}', '${item.key}', '${inventoryDate}', '${field}', this.value)"`;
          return `
            <tr class="${isCounted ? 'weekly-counted-row' : ''}">
              <td class="weekly-item-name"><label class="weekly-count-toggle"><input type="checkbox" class="weekly-count-checkbox" aria-label="${esc(inventoryDayLabel)} counted for ${esc(item.name)}" onchange="updateWeeklyCountedMark('${inventoryDate}', '${item.key}', this.checked, this)"${isCounted ? ' checked' : ''} /><span>${esc(item.name)}</span></label></td>
              <td><input class="weekly-stock-input" type="number" min="0" step="1" value="${esc(getWeeklyStorageRoomStock(item.key))}" aria-label="Storage room stock for ${esc(item.name)}" onchange="updateWeeklyStorageStock('${item.key}', this.value)" /></td>
              <td><input id="${beginningId}" class="weekly-stock-input" type="number" min="0" step="1" value="${esc(beginningValue)}" aria-label="${esc(inventoryDayLabel)} beginning stock for ${esc(item.name)}" ${onChange('beginningStock')} /></td>
              <td><input id="${receivedId}" class="weekly-stock-input" type="number" min="0" step="1" value="${esc(receivedValue)}" aria-label="${esc(inventoryDayLabel)} received quantity for ${esc(item.name)}" ${onChange('receivedQty')} /></td>
              <td>${inventory.sold}</td>
              <td class="weekly-stock-derived">${inventory.expectedEndingStock === null ? '—' : inventory.expectedEndingStock}</td>
              <td class="weekly-stock-derived">${inventory.totalStock === null ? '—' : inventory.totalStock}</td>
              <td class="weekly-stock-derived">${inventory.totalEndingStock === null ? '—' : inventory.totalEndingStock}</td>
              <td><input id="${actualId}" class="weekly-stock-input" type="number" min="0" step="1" value="${esc(actualValue)}" aria-label="${esc(inventoryDayLabel)} actual ending stock for ${esc(item.name)}" ${onChange('actualEndingStock')} /></td>
              <td class="weekly-variance ${varianceClass}" aria-label="Kulang or subra for ${esc(item.name)}: ${esc(varianceLabel)}">${esc(varianceLabel)}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    `).join('');
  const dailyInventoryTable = `
    <table class="weekly-table weekly-inventory-table">
      <thead>
        <tr>
          <th>Item</th>
          <th>Stocks</th>
          <th>Beginning</th>
          <th>Received</th>
          <th>Sold<br>(Cash + Utang)</th>
          <th>Expected<br>End</th>
          <th>Total<br>Stock</th>
          <th>End<br>Stock</th>
          <th>Counted<br>End</th>
          <th>Kulang /<br>Subra</th>
        </tr>
      </thead>
      ${inventoryCategoryRows}
    </table>
  `;

  const weeklyCash = money(dailyTotals.reduce((sum, day) => sum + day.cash, 0));
  const weeklyDebt = money(dailyTotals.reduce((sum, day) => sum + day.debt, 0));
  document.getElementById('weekly-table-wrap').innerHTML = `
    <h3 class="weekly-section-title">Selected Range Sales Overview</h3>
    <table class="weekly-table weekly-sales-table">
      <thead>
        <tr>
          <th rowspan="2">Item</th>
          <th rowspan="2">Beginning<br>Stock</th>
          <th colspan="${weekDates.length}">Sales</th>
          <th class="weekly-total-column" rowspan="2">Range<br>Total Sold</th>
          <th rowspan="2">End<br>Stock</th>
        </tr>
        <tr>${headerCells}</tr>
      </thead>
      ${weeklySalesRows}
      <tfoot>
        <tr class="weekly-summary-row weekly-summary-cash">
          <th>Cash Collected</th>
          <td></td>
          ${dailyTotals.map(day => `<td>${peso(day.cash)}</td>`).join('')}
          <td class="weekly-total-column">${peso(weeklyCash)}</td>
          <td></td>
        </tr>
        <tr class="weekly-summary-row weekly-summary-debt">
          <th>Debt</th>
          <td></td>
          ${dailyTotals.map(day => `<td>${peso(day.debt)}</td>`).join('')}
          <td class="weekly-total-column">${peso(weeklyDebt)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    <h3 class="weekly-section-title">Daily Inventory &amp; Variance</h3>
    <p class="weekly-inventory-help">
      <span>Sold includes item quantities from both Cash and Utang transactions.</span>
      <span>Expected end = beginning + received − sold. Kulang/Subra = counted end − expected end (negative = kulang, positive = subra).</span>
      <span>Beginning stock auto-carries the previous day’s counted end, or expected end if it was not counted. Enter a beginning count to override it; clear it to resume auto-carry.</span>
      <span>The printable Beginning Stock column includes current Stocks + the first day's Beginning + Received over the selected range. End Stock = Beginning Stock − Sold over the range.</span>
      <span>Total Stock = current Stocks + Beginning + Received. End Stock = Total Stock − Sold. Stocks shows the saved current storage-room quantity; increasing Received deducts from it, while edits or clearing adjust it by the difference.</span>
      <span>Checkmarks are temporary and clear when you reload; they are not saved with inventory.</span>
    </p>
    <div class="weekly-inventory-day-nav">
      <button type="button" class="btn btn-soft" aria-label="Previous inventory day" title="Previous inventory day" onclick="shiftWeeklyInventoryDay(-1)"${inventoryDayIndex === 0 ? ' disabled' : ''}>&larr;</button>
      <strong class="weekly-inventory-day-label">${esc(inventoryDayLabel)}</strong>
      <button type="button" class="btn btn-soft" aria-label="Next inventory day" title="Next inventory day" onclick="shiftWeeklyInventoryDay(1)"${inventoryDayIndex === weekDates.length - 1 ? ' disabled' : ''}>&rarr;</button>
    </div>
    <p class="weekly-inventory-scroll-hint">Swipe horizontally to see all inventory columns.</p>
    <section class="weekly-daily-inventory">${dailyInventoryTable}</section>
  `;
  if (weeklyStockMigrationChanged) {
    weeklyStockMigrationChanged = false;
    saveWeeklyStockState();
  }
}
