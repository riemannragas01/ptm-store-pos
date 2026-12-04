// PTM Store POS Tracker persistence, per-day data grouping, imports, and exports.

const STORAGE_KEY = 'ptm_store_pos_clean_v1';
const SUPABASE_URL = '';
const SUPABASE_ANON_KEY = '';
const SUPABASE_CONFIG_KEY = 'ptm_supabase_config_v1';
const SYNC_QUEUE_KEY = 'ptm_sync_queue_v1';
const WEEKLY_SYNC_META_KEY = 'ptm_weekly_sync_meta_v1';

const SYNC_TABLES = [
  {
    name: 'catalog_items',
    stateKey: 'catalog',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      name: record.name,
      price: record.price,
      category: typeof getCatalogCategory === 'function'
        ? getCatalogCategory(record)
        : (record.category || 'Others'),
      most_purchased: Boolean(record.mostPurchased),
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      name: row.name,
      price: row.price,
      mostPurchased: Boolean(row.most_purchased),
      ...(row.category ? { category: row.category } : {}),
      updatedAt: row.updated_at
    })
  },
  {
    name: 'court_pos_items',
    stateKey: 'courtPosItems',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      name: record.name,
      price: record.price,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      name: row.name,
      price: Number(row.price) || 0,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'court_pos_sales',
    stateKey: 'courtSales',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      date: record.date,
      item_id: record.itemId,
      item_name: record.itemName,
      qty: record.qty,
      unit_price: record.unitPrice,
      type: record.type,
      client: record.client || '',
      total: record.total,
      deposit_deducted: record.depositDeducted || 0,
      payments: record.payments || [],
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      date: row.date,
      itemId: row.item_id,
      itemName: row.item_name,
      qty: Number(row.qty) || 0,
      unitPrice: Number(row.unit_price) || 0,
      type: row.type,
      client: row.client || '',
      total: Number(row.total) || 0,
      depositDeducted: Number(row.deposit_deducted) || 0,
      payments: Array.isArray(row.payments) ? row.payments : [],
      updatedAt: row.updated_at
    })
  },
  {
    name: 'deposits',
    stateKey: 'deposits',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      client: record.client,
      date: record.date,
      amount: record.amount,
      remaining: record.remaining,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      client: row.client,
      date: row.date,
      amount: row.amount,
      remaining: row.remaining,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'deposit_returns',
    stateKey: 'depositReturns',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      client: record.client,
      date: record.date,
      amount: record.amount,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      client: row.client,
      date: row.date,
      amount: row.amount,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'transactions',
    stateKey: 'txns',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      date: record.date,
      client: record.client,
      type: record.type,
      items: record.items || [],
      subtotal: record.subtotal,
      deposit_deducted: record.depositDeducted || 0,
      total: record.total,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      date: row.date,
      client: row.client,
      type: row.type,
      items: Array.isArray(row.items) ? row.items : [],
      subtotal: row.subtotal,
      depositDeducted: row.deposit_deducted || 0,
      total: row.total,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'utang_payments',
    stateKey: 'payments',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      txn_id: record.txnId,
      client: record.client,
      orig_date: record.origDate,
      paid_date: record.paidDate,
      amount: record.amount,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      txnId: row.txn_id,
      client: row.client,
      origDate: row.orig_date,
      paidDate: row.paid_date,
      amount: row.amount,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'cash_ledger_payables',
    stateKey: 'payables',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      date: record.date,
      description: record.description,
      source: record.source,
      amount: record.amount,
      paid: Boolean(record.paid),
      paid_date: record.paidDate || null,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      date: row.date,
      description: row.description,
      source: row.source,
      amount: Number(row.amount) || 0,
      paid: Boolean(row.paid),
      paidDate: row.paid_date || '',
      updatedAt: row.updated_at
    })
  },
  {
    name: 'cash_ledger_entries',
    stateKey: 'cashLedgerEntries',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      date: record.date,
      description: record.description,
      category: record.category,
      source: record.source,
      amount: record.amount,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      date: row.date,
      description: row.description,
      category: row.category,
      source: row.source,
      amount: Number(row.amount) || 0,
      updatedAt: row.updated_at
    })
  },
  {
    name: 'cash_ledger_adjustments',
    stateKey: 'cashAdjustments',
    key: 'id',
    toCloud: (record, updatedAt) => ({
      id: record.id,
      date: record.date,
      source: record.source,
      description: record.description,
      amount: record.amount,
      updated_at: updatedAt,
      deleted_at: null
    }),
    fromCloud: row => ({
      id: row.id,
      date: row.date,
      source: row.source,
      description: row.description,
      amount: Number(row.amount) || 0,
      updatedAt: row.updated_at
    })
  }
];

let syncConfig = loadSyncConfig();
let supabaseClient = null;
let supabaseClientConfigKey = '';
let supabaseAuthSubscription = null;
let supabaseUser = null;
let syncTrackingReady = false;
let syncApplyingChanges = false;
let syncRunning = false;
let syncLastError = '';
let savedRecordSnapshots = {};
let syncListenersAdded = false;
let missingOptionalSyncTables = new Set();
const OPTIONAL_SYNC_TABLES = new Set([
  'court_pos_items',
  'court_pos_sales',
  'cash_ledger_payables',
  'cash_ledger_entries',
  'cash_ledger_adjustments'
]);

function loadSyncConfig() {
  try {
    const stored = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || '{}');
    return {
      url: stored.url || SUPABASE_URL,
      anonKey: stored.anonKey || SUPABASE_ANON_KEY
    };
  } catch (error) {
    console.error('Could not load Supabase configuration:', error);
    return { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY };
  }
}

function readSyncQueue() {
  try {
    const queue = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
    if (!Array.isArray(queue)) throw new Error('Stored sync queue must be an array.');
    return queue;
  } catch (error) {
    console.error('Could not read the pending sync queue:', error);
    return [];
  }
}

function writeSyncQueue(queue) {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('Could not persist the pending sync queue:', error);
    showToast('Could not save the pending cloud sync queue in this browser.');
  }
  updateSyncStatus();
}

function syncQueueOperation(operation) {
  const queue = readSyncQueue();
  const existingIndex = queue.findIndex(entry =>
    entry.table === operation.table && String(entry.keyValue) === String(operation.keyValue)
  );
  const queued = { ...operation, operationId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}` };
  if (existingIndex >= 0) queue[existingIndex] = queued;
  else queue.push(queued);
  writeSyncQueue(queue);
  if (syncTrackingReady && !syncRunning && navigator.onLine && syncConfig.url && syncConfig.anonKey) {
    window.setTimeout(syncNow, 0);
  }
}

function removeSyncQueueOperation(operationId) {
  writeSyncQueue(readSyncQueue().filter(entry => entry.operationId !== operationId));
}

function timestampValue(value) {
  const timestamp = Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function recordUpdatedAt(record) {
  return record && (record.updatedAt || record.createdAt) || null;
}

function snapshotStateRecords() {
  const snapshots = {};
  SYNC_TABLES.forEach(table => {
    snapshots[table.name] = new Map(
      (state[table.stateKey] || []).map(record => [String(record.id), JSON.stringify(record)])
    );
  });
  return snapshots;
}

function trackStateChanges() {
  const now = new Date().toISOString();
  SYNC_TABLES.forEach(table => {
    const previous = savedRecordSnapshots[table.name] || new Map();
    const current = state[table.stateKey] || [];
    const seen = new Set();
    current.forEach(record => {
      const id = String(record.id);
      seen.add(id);
      const previousSnapshot = previous.get(id);
      if (previousSnapshot === JSON.stringify(record)) return;
      record.updatedAt = now;
      syncQueueOperation({
        table: table.name,
        operation: 'upsert',
        key: table.key,
        keyValue: record.id,
        updated_at: now,
        payload: table.toCloud(record, now)
      });
    });
    previous.forEach((snapshot, id) => {
      if (seen.has(id)) return;
      syncQueueOperation({
        table: table.name,
        operation: 'delete',
        key: table.key,
        keyValue: id,
        updated_at: now
      });
    });
  });
}

function updateSyncStatus() {
  const badge = document.getElementById('sync-status');
  if (!badge) return;
  const pending = readSyncQueue().length;
  let stateName = 'online';
  let label = 'Online • Ready';
  let title = '';

  if (!navigator.onLine) {
    stateName = 'offline';
    label = `Offline • ${pending} pending`;
  } else if (syncRunning) {
    label = 'Syncing...';
  } else if (syncLastError) {
    stateName = 'error';
    label = `Sync error • ${pending} pending`;
    title = syncLastError;
  } else if (!syncConfig.url || !syncConfig.anonKey) {
    label = pending ? `Cloud not configured • ${pending} pending` : 'Cloud not configured';
  } else if (!supabaseClient) {
    stateName = 'error';
    label = 'Cloud library unavailable';
    title = 'Supabase JS did not load. Check your internet connection and reload.';
  } else if (!supabaseUser) {
    label = pending ? `Sign in to sync • ${pending} pending` : 'Sign in to sync';
  } else if (pending) {
    label = `Online • ${pending} pending`;
    if (missingOptionalSyncTables.size) {
      title = `Create the missing optional Supabase table(s) to sync all data: ${Array.from(missingOptionalSyncTables).join(', ')}.`;
    }
  } else {
    stateName = 'synced';
    label = 'Online • Synced';
  }
  badge.dataset.state = stateName;
  badge.textContent = label;
  badge.title = title;
}

function initializeSupabaseClient() {
  const library = window.supabase;
  if (!syncConfig.url || !syncConfig.anonKey || !library || typeof library.createClient !== 'function') {
    if (supabaseAuthSubscription) supabaseAuthSubscription.unsubscribe();
    supabaseClient = null;
    supabaseAuthSubscription = null;
    supabaseClientConfigKey = '';
    supabaseUser = null;
    renderSupabaseAuthStatus();
    updateSyncStatus();
    return false;
  }
  const configKey = `${syncConfig.url}\n${syncConfig.anonKey}`;
  if (supabaseClient && supabaseClientConfigKey === configKey) return true;
  try {
    if (supabaseAuthSubscription) supabaseAuthSubscription.unsubscribe();
    supabaseUser = null;
    supabaseClient = library.createClient(syncConfig.url, syncConfig.anonKey);
    if (!supabaseClient.auth ||
        typeof supabaseClient.auth.signInWithPassword !== 'function' ||
        typeof supabaseClient.auth.getSession !== 'function') {
      throw new Error('Supabase authentication is unavailable in the loaded client.');
    }
    supabaseClientConfigKey = configKey;
    const subscriptionResult = supabaseClient.auth.onAuthStateChange((event, session) => {
      setSupabaseUser(session && session.user);
      if (session && navigator.onLine) window.setTimeout(() => syncNow(), 0);
    });
    supabaseAuthSubscription = subscriptionResult && subscriptionResult.data
      ? subscriptionResult.data.subscription
      : null;
    supabaseClient.auth.getSession().then(({ data, error }) => {
      if (error) {
        syncLastError = error.message || 'Could not restore the Supabase session.';
        updateSyncStatus();
        return;
      }
      setSupabaseUser(data && data.session && data.session.user);
    }).catch(error => {
      syncLastError = error.message || 'Could not restore the Supabase session.';
      updateSyncStatus();
    });
    updateSyncStatus();
    return true;
  } catch (error) {
    supabaseClient = null;
    supabaseClientConfigKey = '';
    syncLastError = error.message || 'Could not initialize Supabase.';
    updateSyncStatus();
    return false;
  }
}

function renderSupabaseAuthStatus(message) {
  const status = document.getElementById('supabase-auth-status');
  const signOutButton = document.getElementById('btn-sign-out-supabase');
  if (status) {
    status.textContent = message || (supabaseUser
      ? `Signed in as ${supabaseUser.email || 'Supabase user'}.`
      : 'Not signed in.');
  }
  if (signOutButton) signOutButton.hidden = !supabaseUser;
}

function setSupabaseUser(user) {
  supabaseUser = user || null;
  const emailInput = document.getElementById('supabase-email');
  if (emailInput && supabaseUser && supabaseUser.email) emailInput.value = supabaseUser.email;
  renderSupabaseAuthStatus();
  updateSyncStatus();
}

async function refreshSupabaseSession() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  setSupabaseUser(data && data.session && data.session.user);
  return supabaseUser;
}

function initializeSyncSettings() {
  const urlInput = document.getElementById('supabase-url');
  const keyInput = document.getElementById('supabase-anon-key');
  if (urlInput) urlInput.value = syncConfig.url;
  if (keyInput) keyInput.value = syncConfig.anonKey;
  renderSupabaseAuthStatus();
  updateSyncStatus();
}

function saveSupabaseConfig() {
  const url = document.getElementById('supabase-url').value.trim();
  const anonKey = document.getElementById('supabase-anon-key').value.trim();
  if ((url && !anonKey) || (!url && anonKey)) {
    showToast('Enter both the Supabase project URL and public anon key.');
    return;
  }
  if (url && !/^https?:\/\/[^/]+/i.test(url)) {
    showToast('Enter a valid Supabase project URL.');
    return;
  }
  syncConfig = { url, anonKey };
  try {
    localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(syncConfig));
  } catch (error) {
    console.error('Could not save Supabase configuration:', error);
    showToast('Could not save the Supabase connection settings in this browser.');
    return;
  }
  syncLastError = '';
  initializeSupabaseClient();
  if (syncConfig.url && navigator.onLine) syncNow();
  else updateSyncStatus();
  showToast(syncConfig.url ? 'Supabase connection settings saved.' : 'Cloud sync configuration cleared.');
}

async function signInSupabase() {
  const email = document.getElementById('supabase-email').value.trim();
  const passwordInput = document.getElementById('supabase-password');
  const password = passwordInput.value;
  if (!syncConfig.url || !syncConfig.anonKey) {
    showToast('Save your Supabase connection settings first.');
    return;
  }
  if (!email || !password) {
    showToast('Enter your Supabase account email and password.');
    return;
  }
  if (!initializeSupabaseClient()) {
    renderSupabaseAuthStatus(syncLastError || 'Supabase client is unavailable.');
    return;
  }
  renderSupabaseAuthStatus('Signing in...');
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    passwordInput.value = '';
    setSupabaseUser(data && data.user);
    showToast('Signed in to Supabase.');
    await syncNow();
  } catch (error) {
    console.error('Supabase sign-in failed:', error);
    renderSupabaseAuthStatus(`Sign-in failed: ${error.message || 'Authentication error.'}`);
  }
}

async function signOutSupabase() {
  if (!supabaseClient) return;
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    setSupabaseUser(null);
    showToast('Signed out of Supabase. Local data and pending changes are unchanged.');
  } catch (error) {
    console.error('Supabase sign-out failed:', error);
    renderSupabaseAuthStatus(`Sign-out failed: ${error.message || 'Authentication error.'}`);
  }
}

function readWeeklySyncMeta() {
  try {
    const meta = JSON.parse(localStorage.getItem(WEEKLY_SYNC_META_KEY) || '{}');
    return {
      weeks: meta.weeks && typeof meta.weeks === 'object' ? meta.weeks : {},
      layout: meta.layout || null
    };
  } catch (error) {
    console.error('Could not read weekly sync timestamps:', error);
    return { weeks: {}, layout: null };
  }
}

function writeWeeklySyncMeta(meta) {
  localStorage.setItem(WEEKLY_SYNC_META_KEY, JSON.stringify(meta));
}

function queueWeeklySheetSync(weekKey) {
  if (!syncTrackingReady || syncApplyingChanges) return;
  const key = weekKey || (typeof weeklyWeekStart === 'string' ? getWeeklyMonday(weeklyWeekStart) : '');
  if (!key || typeof weeklyLayoutState === 'undefined' || typeof weeklyStockState === 'undefined') return;
  const updatedAt = new Date().toISOString();
  const meta = readWeeklySyncMeta();
  meta.weeks[key] = updatedAt;
  meta.layout = updatedAt;
  writeWeeklySyncMeta(meta);
  syncQueueOperation({
    table: 'weekly_sheets',
    operation: 'upsert',
    key: 'week_key',
    keyValue: key,
    updated_at: updatedAt,
    payload: {
      week_key: key,
      layout: JSON.parse(JSON.stringify(weeklyLayoutState)),
      stocks: JSON.parse(JSON.stringify(weeklyStockState[key] || { items: {} })),
      updated_at: updatedAt,
      deleted_at: null
    }
  });
}

function localWeeklyKeys() {
  const keys = new Set();
  if (typeof weeklyStockState !== 'undefined') Object.keys(weeklyStockState).forEach(key => keys.add(key));
  if (typeof weeklyWeekStart === 'string') keys.add(getWeeklyMonday(weeklyWeekStart));
  return Array.from(keys);
}

async function fetchCloudTableRows(tableName) {
  const rows = [];
  let start = 0;
  while (true) {
    const response = await supabaseClient.from(tableName).select('*').range(start, start + 999);
    if (response.error) throw response.error;
    const batch = response.data || [];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
    start += batch.length;
  }
}

function isMissingOptionalSyncTableError(error) {
  const code = String(error && error.code || '');
  const message = String(error && error.message || '');
  return code === '42P01' || code === 'PGRST205' ||
    /relation .* does not exist|could not find the table .* schema cache/i.test(message);
}

async function fetchCloudRowsForSync(tableNames, missingTables) {
  const results = await Promise.all(tableNames.map(async tableName => {
    try {
      return [tableName, await fetchCloudTableRows(tableName)];
    } catch (error) {
      if (OPTIONAL_SYNC_TABLES.has(tableName) && isMissingOptionalSyncTableError(error)) {
        missingTables.add(tableName);
        return [tableName, []];
      }
      throw error;
    }
  }));
  return Object.fromEntries(results);
}

function rowKey(tableName, row) {
  return String(tableName === 'weekly_sheets' ? row.week_key : row.id);
}

function cloudRowTimestamp(row) {
  return timestampValue(row.updated_at);
}

function queueBootstrapUpsert(tableName, table, localRecord, keyValue, weeklyLayout) {
  const updatedAt = recordUpdatedAt(localRecord) || new Date().toISOString();
  if (localRecord && !localRecord.updatedAt) localRecord.updatedAt = updatedAt;
  const payload = tableName === 'weekly_sheets'
    ? {
        week_key: keyValue,
        layout: JSON.parse(JSON.stringify(weeklyLayout || weeklyLayoutState)),
        stocks: JSON.parse(JSON.stringify(weeklyStockState[keyValue] || { items: {} })),
        updated_at: updatedAt,
        deleted_at: null
      }
    : table.toCloud(localRecord, updatedAt);
  syncQueueOperation({
    table: tableName,
    operation: 'upsert',
    key: table ? table.key : 'week_key',
    keyValue,
    updated_at: updatedAt,
    payload
  });
}

function queueBootstrapRecords(cloudRowsByTable) {
  SYNC_TABLES.forEach(table => {
    const cloudKeys = new Set((cloudRowsByTable[table.name] || []).map(row => rowKey(table.name, row)));
    (state[table.stateKey] || []).forEach(record => {
      if (!cloudKeys.has(String(record.id))) queueBootstrapUpsert(table.name, table, record, record.id);
    });
  });

  const weeklyCloudKeys = new Set((cloudRowsByTable.weekly_sheets || []).map(row => rowKey('weekly_sheets', row)));
  const newestCloudWeeklyRow = (cloudRowsByTable.weekly_sheets || [])
    .filter(row => !row.deleted_at)
    .sort((a, b) => cloudRowTimestamp(b) - cloudRowTimestamp(a))[0];
  localWeeklyKeys().forEach(weekKey => {
    if (!weeklyCloudKeys.has(weekKey)) {
      queueBootstrapUpsert(
        'weekly_sheets',
        null,
        null,
        weekKey,
        newestCloudWeeklyRow && newestCloudWeeklyRow.layout
      );
    }
  });
}

async function pushSyncOperation(operation, cloudRowsByTable) {
  const currentRows = cloudRowsByTable[operation.table] || [];
  const existing = currentRows.find(row => rowKey(operation.table, row) === String(operation.keyValue));
  const cloudTimestamp = existing ? cloudRowTimestamp(existing) : 0;
  const localTimestamp = timestampValue(operation.updated_at);

  if (operation.operation === 'upsert') {
    if (existing && cloudTimestamp >= localTimestamp) {
      removeSyncQueueOperation(operation.operationId);
      return;
    }
    const response = await supabaseClient
      .from(operation.table)
      .upsert(operation.payload, { onConflict: operation.key })
      .select('*');
    if (response.error) throw response.error;
    const savedRow = response.data && response.data[0] ? response.data[0] : operation.payload;
    const rows = currentRows.filter(row => rowKey(operation.table, row) !== String(operation.keyValue));
    rows.push(savedRow);
    cloudRowsByTable[operation.table] = rows;
  } else {
    if (!existing) {
      removeSyncQueueOperation(operation.operationId);
      return;
    }
    if (cloudTimestamp >= localTimestamp) {
      removeSyncQueueOperation(operation.operationId);
      return;
    }
    const response = await supabaseClient
      .from(operation.table)
      .update({ deleted_at: operation.updated_at, updated_at: operation.updated_at })
      .eq(operation.key, operation.keyValue)
      .select('*');
    if (response.error) throw response.error;
    if (!response.data || response.data.length === 0) {
      throw new Error(`Could not record the delete marker for ${operation.table} ${operation.keyValue}.`);
    }
    const rows = currentRows.filter(row => rowKey(operation.table, row) !== String(operation.keyValue));
    rows.push(response.data[0]);
    cloudRowsByTable[operation.table] = rows;
  }
  removeSyncQueueOperation(operation.operationId);
}

function hasPendingOperation(tableName, keyValue) {
  return readSyncQueue().some(operation =>
    operation.table === tableName && String(operation.keyValue) === String(keyValue)
  );
}

function mergeCloudRowsIntoState(cloudRowsByTable) {
  SYNC_TABLES.forEach(table => {
    const localRecords = state[table.stateKey] || [];
    const recordsById = new Map(localRecords.map(record => [String(record.id), record]));
    (cloudRowsByTable[table.name] || []).forEach(row => {
      const id = rowKey(table.name, row);
      const localRecord = recordsById.get(id);
      const cloudTimestamp = cloudRowTimestamp(row);
      const localTimestamp = timestampValue(recordUpdatedAt(localRecord));
      if (row.deleted_at) {
        if (localRecord && cloudTimestamp >= localTimestamp) recordsById.delete(id);
        else if (localRecord && !hasPendingOperation(table.name, id)) {
          queueBootstrapUpsert(table.name, table, localRecord, id);
        }
      } else if (!localRecord || cloudTimestamp >= localTimestamp) {
        recordsById.set(id, table.fromCloud(row));
      } else if (!hasPendingOperation(table.name, id)) {
        queueBootstrapUpsert(table.name, table, localRecord, id);
      }
    });
    state[table.stateKey] = Array.from(recordsById.values());
  });

  const weeklyRows = cloudRowsByTable.weekly_sheets || [];
  if (typeof weeklyStockState !== 'undefined' && typeof weeklyLayoutState !== 'undefined') {
    const meta = readWeeklySyncMeta();
    let newestLayoutRow = null;
    weeklyRows.forEach(row => {
      const key = rowKey('weekly_sheets', row);
      const cloudTimestamp = cloudRowTimestamp(row);
      if (row.deleted_at) {
        if (cloudTimestamp >= timestampValue(meta.weeks[key])) delete weeklyStockState[key];
        return;
      }
      if (cloudTimestamp >= timestampValue(meta.weeks[key])) {
        weeklyStockState[key] = row.stocks || { items: {} };
        meta.weeks[key] = row.updated_at;
      } else if (!hasPendingOperation('weekly_sheets', key)) {
        queueBootstrapUpsert('weekly_sheets', null, null, key);
      }
      if (!newestLayoutRow || cloudTimestamp > cloudRowTimestamp(newestLayoutRow)) newestLayoutRow = row;
    });
    if (newestLayoutRow && !newestLayoutRow.deleted_at &&
        cloudRowTimestamp(newestLayoutRow) >= timestampValue(meta.layout)) {
      weeklyLayoutState = normalizeWeeklyLayout(newestLayoutRow.layout || []);
      meta.layout = newestLayoutRow.updated_at;
    }
    writeWeeklySyncMeta(meta);
    localStorage.setItem(WEEKLY_STOCK_KEY, JSON.stringify(weeklyStockState));
    localStorage.setItem(WEEKLY_LAYOUT_KEY, JSON.stringify(weeklyLayoutState));
  }
}

async function performCloudSync() {
  const tableNames = SYNC_TABLES.map(table => table.name).concat('weekly_sheets');
  const missingTables = new Set();
  const cloudRowsByTable = await fetchCloudRowsForSync(tableNames, missingTables);

  queueBootstrapRecords(cloudRowsByTable);
  const operations = readSyncQueue();
  for (const operation of operations) {
    if (missingTables.has(operation.table)) continue;
    await pushSyncOperation(operation, cloudRowsByTable);
  }

  const latestCloudRows = await fetchCloudRowsForSync(tableNames, missingTables);
  syncApplyingChanges = true;
  try {
    mergeCloudRowsIntoState(latestCloudRows);
    saveState();
    if (typeof renderAll === 'function') renderAll();
    if (typeof renderWeeklySheet === 'function') renderWeeklySheet();
    if (typeof renderCashLedger === 'function') renderCashLedger();
  } finally {
    syncApplyingChanges = false;
  }
  missingOptionalSyncTables = missingTables;
  updateSyncStatus();
}

async function syncNow(manual) {
  if (syncRunning) return;
  if (!navigator.onLine) {
    updateSyncStatus();
    if (manual === true) showToast('Cloud sync will resume when this device is online.');
    return;
  }
  if (!syncConfig.url || !syncConfig.anonKey) {
    updateSyncStatus();
    if (manual === true) showToast('Add your Supabase project URL and public anon key in Data & Backup first.');
    return;
  }
  if (!initializeSupabaseClient()) {
    syncLastError = 'Supabase JS did not load. Check the connection and reload.';
    updateSyncStatus();
    if (manual === true) showToast(syncLastError);
    return;
  }

  syncRunning = true;
  syncLastError = '';
  updateSyncStatus();
  try {
    const user = await refreshSupabaseSession();
    if (!user) {
      if (manual === true) showToast('Sign in to Supabase before syncing.');
      return;
    }
    await performCloudSync();
  } catch (error) {
    syncLastError = error.message || 'Cloud sync failed.';
    console.error('Supabase sync failed:', error);
  } finally {
    syncRunning = false;
    updateSyncStatus();
    if (!syncLastError && missingOptionalSyncTables.size === 0 &&
        supabaseUser && readSyncQueue().length && navigator.onLine) {
      window.setTimeout(syncNow, 0);
    }
  }
}

function startCloudSync() {
  initializeSyncSettings();
  initializeSupabaseClient();
  if (!syncTrackingReady) {
    if (typeof ensureCatalogItemIds === 'function') {
      const needsCatalogIds = state.catalog.some(item => !item.id);
      ensureCatalogItemIds();
      if (needsCatalogIds) saveState();
    }
    savedRecordSnapshots = snapshotStateRecords();
    syncTrackingReady = true;
    if (typeof migratePTMPickleballToCourtPOS === 'function') {
      migratePTMPickleballToCourtPOS();
    }
  }
  if (!syncListenersAdded) {
    window.addEventListener('online', () => syncNow());
    window.addEventListener('offline', updateSyncStatus);
    syncListenersAdded = true;
  }
  if (navigator.onLine && syncConfig.url && syncConfig.anonKey) syncNow();
}

async function resetAllOperationalData() {
  const confirmed = window.confirm(
    'Reset all saved operational data in this browser and connected cloud? ' +
    'The Store Catalog will be kept. This cannot be undone.'
  );
  if (!confirmed) return;
  if (syncRunning) {
    showToast('Wait for the current cloud sync to finish, then reset again.');
    return;
  }

  const cloudConfigured = Boolean(syncConfig.url && syncConfig.anonKey);
  if (cloudConfigured && !navigator.onLine) {
    showToast('Connect to the internet before resetting so cloud data does not return.');
    return;
  }
  if (cloudConfigured && !initializeSupabaseClient()) {
    showToast(syncLastError || 'Could not connect to Supabase. No data was reset.');
    return;
  }

  syncRunning = true;
  syncLastError = '';
  updateSyncStatus();
  let localResetCompleted = false;
  try {
    let cloudRowsByTable = null;
    const missingTables = new Set();
    if (cloudConfigured) {
      const user = await refreshSupabaseSession();
      if (!user) {
        showToast('Sign in to Supabase before resetting. No data was reset.');
        return;
      }

      const operationalTables = SYNC_TABLES.filter(table => table.name !== 'catalog_items');
      const tableNames = operationalTables.map(table => table.name).concat('weekly_sheets');
      cloudRowsByTable = await fetchCloudRowsForSync(tableNames, missingTables);
    }

    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    writeSyncQueue(readSyncQueue().filter(operation => operation.table === 'catalog_items'));

    const updatedAt = new Date().toISOString();
    if (cloudRowsByTable) {
      SYNC_TABLES.filter(table => table.name !== 'catalog_items').forEach(table => {
        const defaultCourtItemIds = table.name === 'court_pos_items'
          ? new Set(COURT_POS_DEFAULT_ITEMS.map(item => item.id))
          : new Set();
        (cloudRowsByTable[table.name] || []).forEach(row => {
          if (defaultCourtItemIds.has(String(row.id))) return;
          syncQueueOperation({
            table: table.name,
            operation: 'delete',
            key: table.key,
            keyValue: row.id,
            updated_at: updatedAt
          });
        });
      });
    }

    const weeklyKeys = new Set([
      ...Object.keys(weeklyStockState),
      getWeeklyMonday(weeklyWeekStart),
      ...((cloudRowsByTable && cloudRowsByTable.weekly_sheets) || []).map(row => String(row.week_key))
    ]);

    state.courtPosItems = COURT_POS_DEFAULT_ITEMS.map(item => ({ ...item, price: 0 }));
    state.courtSales = [];
    state.courtPosMigrationVersion = 1;
    state.deposits = [];
    state.depositReturns = [];
    state.txns = [];
    state.payments = [];
    state.payables = [];
    state.cashLedgerEntries = [];
    state.cashAdjustments = [];
    state.clients = [];
    dailyData = {};
    cart = [];
    paymentMode = 'Cash';
    editingId = null;
    payingTxnId = null;
    if (typeof selectedUtangBorrowers !== 'undefined') selectedUtangBorrowers.clear();
    if (typeof cashLedgerSelectedDates !== 'undefined') cashLedgerSelectedDates.clear();
    if (typeof breakdownCustomDates !== 'undefined') breakdownCustomDates.clear();

    weeklyStockState = {};
    weeklyLayoutState = createDefaultWeeklyLayout();
    if (cloudRowsByTable) {
      const courtItemsTable = SYNC_TABLES.find(table => table.name === 'court_pos_items');
      if (!courtItemsTable) throw new Error('Court POS sync configuration is missing.');
      state.courtPosItems.forEach(item => {
        syncQueueOperation({
          table: courtItemsTable.name,
          operation: 'upsert',
          key: courtItemsTable.key,
          keyValue: item.id,
          updated_at: updatedAt,
          payload: courtItemsTable.toCloud(item, updatedAt)
        });
      });
    }
    saveState();
    const storedResetRaw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
    if (!storedResetRaw) {
      throw new Error('Could not save the reset data in browser storage.');
    }
    const storedReset = JSON.parse(storedResetRaw);
    const clearedCollections = [
      'courtSales',
      'payables',
      'cashLedgerEntries',
      'cashAdjustments',
      'clients'
    ];
    if (clearedCollections.some(key =>
      !Array.isArray(storedReset[key]) || storedReset[key].length > 0
    ) || Object.keys(storedReset.dailyData || {}).length > 0) {
      throw new Error('Browser storage still contains operational records after the reset.');
    }
    localStorage.setItem(WEEKLY_STOCK_KEY, JSON.stringify(weeklyStockState));
    localStorage.setItem(WEEKLY_LAYOUT_KEY, JSON.stringify(weeklyLayoutState));
    localStorage.removeItem(WEEKLY_SYNC_META_KEY);
    weeklyKeys.forEach(weekKey => {
      if (cloudRowsByTable) {
        syncQueueOperation({
          table: 'weekly_sheets',
          operation: 'delete',
          key: 'week_key',
          keyValue: weekKey,
          updated_at: updatedAt
        });
      }
    });
    localResetCompleted = true;

    renderAll();
    renderCourtPOS();
    renderWeeklySheet();
    renderCashLedger();
    const clientInput = document.getElementById('in-client');
    if (clientInput) clientInput.value = '';
    toggleBackupModal();

    if (cloudConfigured) {
      await performCloudSync();
      showToast('All operational data was reset. Store Catalog preserved.');
    } else {
      showToast('Local operational data reset. Cloud is not configured, so remote data was not changed.');
    }
  } catch (error) {
    syncLastError = error.message || 'Could not reset all operational data.';
    console.error('Could not reset all operational data:', error);
    showToast(localResetCompleted
      ? cloudConfigured
        ? 'Local data reset, but cloud sync failed. Pending changes were kept for retry.'
        : 'Data reset locally, but the app could not finish refreshing.'
      : `Reset failed: ${syncLastError}`);
  } finally {
    syncRunning = false;
    updateSyncStatus();
  }
}

    function todayISO() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    const TODAY = todayISO();
    const [INIT_Y, INIT_M] = TODAY.split('-').map(Number);
    let actionAuthorizationResolver = null;

    let state = {
      catalog: [],   // { id, name, price }
      courtPosItems: [],
      courtSales: [],
      courtPosMigrationVersion: 0,
      deposits: [],  // { id, client, date, amount, remaining }
      depositReturns: [], // { id, client, date, amount }
      txns: [],      // { id, date, client, type: 'Cash'|'Online'|'Utang', items: [{ name, catalogId?, isCustom?, price, qty, lineTotal? }], subtotal, depositDeducted, total }
      payments: [],  // { id, txnId, client, origDate, paidDate, amount }
      payables: [],
      cashLedgerEntries: [],
      cashAdjustments: [],
      clients: []    // [string]
    };

    let memFallback = '';
    let dailyData = {};
    let dailyDataFolderHandle = null;
    let cart = [];
    let paymentMode = 'Cash';
    let selectedDate = TODAY;
    let viewYear = INIT_Y;
    let viewMonth = INIT_M - 1;
    let editingId = null;
    let payingTxnId = null;

    function money(n) {
      return Math.round((Number(n) || 0) * 100) / 100;
    }

    function peso(n) {
      return '₱' + (Number(n) || 0).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function esc(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function fmtDate(iso) {
      if (!iso) return '';
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    }

    function fmtShort(iso) {
      if (!iso) return '';
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
      });
    }

    function activityTimeLabel(record) {
      const timestamp = record.updatedAt || record.createdAt;
      if (!timestamp) return 'Time not recorded';
      const date = new Date(timestamp);
      if (Number.isNaN(date.getTime())) return 'Time not recorded';
      const label = record.updatedAt ? 'Updated at' : 'Recorded at';
      return `${label} ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(el._timer);
      el._timer = setTimeout(() => el.classList.add('hidden'), 3000);
    }

    function requireActionPassword({ title, message, confirmLabel, danger = false }) {
      if (actionAuthorizationResolver) return Promise.resolve(false);
      document.getElementById('action-confirm-title').textContent = title;
      document.getElementById('action-confirm-message').textContent = message;
      document.getElementById('action-confirm-submit').textContent = confirmLabel || 'Confirm';
      document.getElementById('action-confirm-submit').className = danger ? 'btn btn-danger' : 'btn btn-primary';
      document.getElementById('action-confirm-error').hidden = true;
      document.getElementById('action-confirm-password').value = '';
      document.getElementById('action-confirm-modal').classList.remove('hidden');

      return new Promise(resolve => {
        actionAuthorizationResolver = resolve;
        document.getElementById('action-confirm-password').focus();
      });
    }

    function finishActionAuthorization(authorized) {
      const resolve = actionAuthorizationResolver;
      if (!resolve) return;
      actionAuthorizationResolver = null;
      document.getElementById('action-confirm-modal').classList.add('hidden');
      document.getElementById('action-confirm-password').value = '';
      resolve(authorized);
    }

    function submitActionAuthorization(event) {
      event.preventDefault();
      const passwordInput = document.getElementById('action-confirm-password');
      if (passwordInput.value !== 'ptmstore') {
        const error = document.getElementById('action-confirm-error');
        error.textContent = 'That password is not correct. Please try again.';
        error.hidden = false;
        passwordInput.value = '';
        passwordInput.focus();
        return;
      }
      finishActionAuthorization(true);
    }

    function closeActionAuthorization() {
      finishActionAuthorization(false);
    }

    function createDailyEntry(date) {
      return {
        date,
        deposits: [],
        depositReturns: [],
        transactions: [],
        utangs: [],
        payments: [],
        courtSales: [],
        courtPayments: [],
        purchasedItems: [],
        totalPurchasedItems: 0,
        totalUtang: 0
      };
    }

    function rebuildDailyData() {
      const grouped = {};
      const getEntry = (date) => {
        if (!date) return null;
        if (!grouped[date]) grouped[date] = createDailyEntry(date);
        return grouped[date];
      };

      state.deposits.forEach(record => {
        const entry = getEntry(record.date);
        if (entry) entry.deposits.push(record);
      });
      state.depositReturns.forEach(record => {
        const entry = getEntry(record.date);
        if (entry) entry.depositReturns.push(record);
      });
      state.txns.forEach(record => {
        const entry = getEntry(record.date);
        if (entry) {
          entry.transactions.push(record);
          if (record.type === 'Utang') entry.utangs.push(record);
        }
      });
      state.payments.forEach(record => {
        const entry = getEntry(record.paidDate);
        if (entry) entry.payments.push(record);
      });
      state.courtSales.forEach(record => {
        const saleEntry = getEntry(record.date);
        if (saleEntry) {
          const { payments, ...saleWithoutPayments } = record;
          saleEntry.courtSales.push({ ...saleWithoutPayments, payments: [] });
        }
        (record.payments || []).forEach(payment => {
          const paymentEntry = getEntry(payment.paidDate);
          if (paymentEntry) paymentEntry.courtPayments.push({ ...payment, saleId: record.id });
        });
      });

      Object.keys(grouped).forEach(date => {
        const entry = grouped[date];
        const itemMap = new Map();
        let totalPurchasedItems = 0;
        entry.transactions.forEach(txn => {
          (txn.items || []).forEach(item => {
            const name = canonicalItemName(item.name);
            const price = money(item.price);
            const qty = Number(item.qty) || 1;
            const key = normalizeItemName(name);
            if (!itemMap.has(key)) itemMap.set(key, { name, price: 0, qty: 0, paidQty: 0, unpaidQty: 0, total: 0 });
            const groupedItem = itemMap.get(key);
            const lineTotal = money(item.lineTotal === undefined ? price * qty : Number(item.lineTotal) || 0);
            groupedItem.qty += qty;
            if (txn.type === 'Utang') groupedItem.unpaidQty += qty;
            else groupedItem.paidQty += qty;
            groupedItem.total = money(groupedItem.total + lineTotal);
            groupedItem.price = groupedItem.qty ? money(groupedItem.total / groupedItem.qty) : 0;
            totalPurchasedItems = money(totalPurchasedItems + lineTotal);
          });
        });

        entry.purchasedItems = Array.from(itemMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );
        entry.totalPurchasedItems = totalPurchasedItems;
        entry.totalUtang = money(entry.utangs.reduce((sum, txn) => {
          const paidSameDay = entry.payments
            .filter(payment => payment.txnId === txn.id)
            .reduce((paid, payment) => paid + (Number(payment.amount) || 0), 0);
          return sum + Math.max(0, money(txn.total - paidSameDay));
        }, 0));
      });

      dailyData = grouped;
      return dailyData;
    }

    const CLIENT_NAME_ALIASES = new Map([
      ['princess', 'Ate Princess'],
      ['gwen', 'Maam Gwen'],
      ['maam gwen', 'Maam Gwen'],
      ['love', 'Maam Love'],
      ['maam love', 'Maam Love']
    ]);

    function normalizeClientName(name) {
      if (typeof name !== 'string') return name;
      const key = name.trim().toLowerCase().replace(/['’]/g, '');
      return CLIENT_NAME_ALIASES.get(key) || name;
    }

    function normalizeClientReferences() {
      ['deposits', 'depositReturns', 'txns', 'payments', 'courtSales'].forEach(collection => {
        state[collection].forEach(record => {
          record.client = normalizeClientName(record.client);
        });
      });

      const canonicalClientNames = new Set(
        Array.from(CLIENT_NAME_ALIASES.values()).map(name => name.toLowerCase())
      );
      const seenCanonicalClients = new Set();
      state.clients = state.clients
        .map(normalizeClientName)
        .filter(name => {
          if (typeof name !== 'string') return true;
          const key = name.trim().toLowerCase();
          if (!canonicalClientNames.has(key)) return true;
          if (seenCanonicalClients.has(key)) return false;
          seenCanonicalClients.add(key);
          return true;
        });
    }

    function applyStoredData(parsed) {
      const indexed = parsed.dailyData && typeof parsed.dailyData === 'object' && !Array.isArray(parsed.dailyData)
        ? Object.values(parsed.dailyData)
        : [];
      const hasIndexedRecords = indexed.some(day =>
        ['deposits', 'depositReturns', 'transactions', 'txns', 'utangs', 'payments', 'courtSales', 'courtPayments']
          .some(key => Array.isArray(day[key]))
      );

      if (hasIndexedRecords) {
        const records = (key, fallbackKey) => indexed.reduce((all, day) => {
          const list = Array.isArray(day[key]) ? day[key] : Array.isArray(day[fallbackKey]) ? day[fallbackKey] : [];
          return all.concat(list);
        }, []);
        const transactions = indexed.reduce((all, day) => {
          const list = Array.isArray(day.transactions)
            ? day.transactions
            : Array.isArray(day.txns)
              ? day.txns
              : Array.isArray(day.utangs) ? day.utangs : [];
          return all.concat(list);
        }, []);
        const hasStoredCourtSales = Array.isArray(parsed.courtSales);
        const courtSales = hasStoredCourtSales ? parsed.courtSales : records('courtSales');
        if (!hasStoredCourtSales) {
          records('courtPayments').forEach(payment => {
            const sale = courtSales.find(record => record.id === payment.saleId);
            if (sale) {
              if (!Array.isArray(sale.payments)) sale.payments = [];
              sale.payments.push({ id: payment.id, paidDate: payment.paidDate, amount: payment.amount });
            }
          });
        }
        state = {
          catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
          courtPosItems: Array.isArray(parsed.courtPosItems) ? parsed.courtPosItems : [],
          courtSales,
          courtPosMigrationVersion: Number(parsed.courtPosMigrationVersion) || 0,
          deposits: records('deposits'),
          depositReturns: records('depositReturns'),
          txns: transactions,
          payments: records('payments'),
          payables: Array.isArray(parsed.payables) ? parsed.payables : [],
          cashLedgerEntries: Array.isArray(parsed.cashLedgerEntries) ? parsed.cashLedgerEntries : [],
          cashAdjustments: Array.isArray(parsed.cashAdjustments) ? parsed.cashAdjustments : [],
          clients: Array.isArray(parsed.clients) ? parsed.clients : []
        };
      } else {
        state = {
          catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
          courtPosItems: Array.isArray(parsed.courtPosItems) ? parsed.courtPosItems : [],
          courtSales: Array.isArray(parsed.courtSales) ? parsed.courtSales : [],
          courtPosMigrationVersion: Number(parsed.courtPosMigrationVersion) || 0,
          deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
          depositReturns: Array.isArray(parsed.depositReturns) ? parsed.depositReturns : [],
          txns: Array.isArray(parsed.txns) ? parsed.txns : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          payables: Array.isArray(parsed.payables) ? parsed.payables : [],
          cashLedgerEntries: Array.isArray(parsed.cashLedgerEntries) ? parsed.cashLedgerEntries : [],
          cashAdjustments: Array.isArray(parsed.cashAdjustments) ? parsed.cashAdjustments : [],
          clients: Array.isArray(parsed.clients) ? parsed.clients : []
        };
      }
      normalizeClientReferences();
      rebuildDailyData();
    }

    function createBackupData() {
      return {
        schemaVersion: 5,
        catalog: state.catalog,
        courtPosItems: state.courtPosItems,
        courtSales: state.courtSales,
        courtPosMigrationVersion: state.courtPosMigrationVersion,
        payables: state.payables,
        cashLedgerEntries: state.cashLedgerEntries,
        cashAdjustments: state.cashAdjustments,
        clients: state.clients,
        dailyData: rebuildDailyData()
      };
    }

    function saveState() {
      normalizeClientReferences();
      if (typeof getCatalogCategory === 'function') {
        state.catalog.forEach(item => { item.category = getCatalogCategory(item); });
      }
      if (typeof linkTransactionItemsToCatalog === 'function') linkTransactionItemsToCatalog();
      if (syncTrackingReady && !syncApplyingChanges) trackStateChanges();
      const raw = JSON.stringify(createBackupData());
      memFallback = raw;
      try {
        localStorage.setItem(STORAGE_KEY, raw);
      } catch (err) {
        try { sessionStorage.setItem(STORAGE_KEY, raw); } catch (e2) {}
      }
      if (syncTrackingReady) savedRecordSnapshots = snapshotStateRecords();
    }

    function loadState() {
      let raw = '';
      try { raw = localStorage.getItem(STORAGE_KEY) || ''; } catch (e) {}
      if (!raw) {
        try { raw = sessionStorage.getItem(STORAGE_KEY) || ''; } catch (e) {}
      }
      if (!raw) raw = memFallback;

      if (raw) {
        try {
          applyStoredData(JSON.parse(raw));
          saveState();
        } catch (err) {
          console.error('Failed to parse saved data:', err);
        }
      } else {
        rebuildDailyData();
      }
    }

    function isDateKey(value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    }

    function getDailyFileData(date) {
      const indexed = rebuildDailyData();
      return indexed[date] || createDailyEntry(date);
    }

    function downloadJSON(filename, data) {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function chooseDailyDataFolder() {
      if (typeof window.showDirectoryPicker !== 'function') {
        showToast('Folder access is not supported by this browser. Day data cannot be saved directly to data/daily.');
        return false;
      }

      try {
        dailyDataFolderHandle = await window.showDirectoryPicker({ id: 'ptm-daily-data', mode: 'readwrite' });
        showToast('Daily data folder selected. Files will be written directly into it.');
        return true;
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Could not select the daily data folder:', err);
          showToast(`Could not select folder: ${err.message || 'permission denied'}`);
        }
        return false;
      }
    }

    async function saveDayData() {
      const date = selectedDate;
      const data = { format: 'ptm-store-daily', ...getDailyFileData(date) };
      const filename = `${date}.json`;
      const contents = JSON.stringify(data, null, 2);

      if (!dailyDataFolderHandle) {
        const selected = await chooseDailyDataFolder();
        if (!selected) return;
      }

      try {
        if (typeof dailyDataFolderHandle.queryPermission === 'function') {
          let permission = await dailyDataFolderHandle.queryPermission({ mode: 'readwrite' });
          if (permission !== 'granted') {
            permission = await dailyDataFolderHandle.requestPermission({ mode: 'readwrite' });
          }
          if (permission !== 'granted') throw new Error('Write permission was not granted.');
        }
        const fileHandle = await dailyDataFolderHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        try {
          await writable.write(contents);
          await writable.close();
        } catch (err) {
          try { await writable.abort(); } catch (abortErr) { console.error('Could not abort the daily file write:', abortErr); }
          throw err;
        }
        showToast(`Saved ${filename} in the selected daily data folder.`);
      } catch (err) {
        console.error('Could not save daily data:', err);
        showToast(`Could not save ${filename}: ${err.message || 'write failed'}`);
      }
    }

    function importDayData(e) {
      const input = e.target;
      const file = input.files && input.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          let date = parsed.date;
          if (!isDateKey(date) && parsed.dailyData && typeof parsed.dailyData === 'object') {
            const dates = Object.keys(parsed.dailyData);
            if (dates.length === 1) date = dates[0];
          }
          if (!isDateKey(date)) {
            const filenameDate = file.name.match(/\d{4}-\d{2}-\d{2}/);
            if (filenameDate) date = filenameDate[0];
          }
          if (!isDateKey(date)) throw new Error('The JSON file does not contain a valid day.');

          const day = parsed.dailyData && parsed.dailyData[date] ? parsed.dailyData[date] : parsed;
          const hasDailyRecords = ['deposits', 'depositReturns', 'transactions', 'txns', 'utangs', 'payments', 'courtSales', 'courtPayments']
            .some(key => Array.isArray(day[key]));
          if (!hasDailyRecords) throw new Error('The JSON file does not contain daily records.');

          const importedTxns = Array.isArray(day.transactions)
            ? day.transactions
            : Array.isArray(day.txns) ? day.txns : Array.isArray(day.utangs) ? day.utangs : [];
          const importedDeposits = Array.isArray(day.deposits) ? day.deposits : [];
          const importedReturns = Array.isArray(day.depositReturns) ? day.depositReturns : [];
          const importedPayments = Array.isArray(day.payments) ? day.payments : [];
          const importedCourtSales = Array.isArray(day.courtSales) ? day.courtSales : [];
          const importedCourtPayments = Array.isArray(day.courtPayments) ? day.courtPayments : [];
          const previousIds = new Set(state.txns.filter(txn => txn.date === date).map(txn => txn.id));
          const importedIds = new Set(importedTxns.map(txn => txn.id));
          const removedTxnIds = new Set([...previousIds].filter(id => !importedIds.has(id)));

          state.txns = state.txns.filter(txn => txn.date !== date).concat(importedTxns.map(txn => ({ ...txn, date })));
          state.deposits = state.deposits.filter(record => record.date !== date)
            .concat(importedDeposits.map(record => ({ ...record, date })));
          state.depositReturns = state.depositReturns.filter(record => record.date !== date)
            .concat(importedReturns.map(record => ({ ...record, date })));
          state.payments = state.payments
            .filter(record => record.paidDate !== date && !removedTxnIds.has(record.txnId))
            .concat(importedPayments.map(record => ({ ...record, paidDate: date })));
          state.courtSales = state.courtSales
            .filter(record => record.date !== date)
            .map(record => ({
              ...record,
              payments: (record.payments || []).filter(payment => payment.paidDate !== date)
            }))
            .concat(importedCourtSales.map(record => ({ ...record, date, payments: [] })));
          importedCourtPayments.forEach(payment => {
            const sale = state.courtSales.find(record => record.id === payment.saleId);
            if (sale) sale.payments.push({ id: payment.id, paidDate: date, amount: payment.amount });
          });

          selectedDate = date;
          const [year, month] = date.split('-').map(Number);
          viewYear = year;
          viewMonth = month - 1;
          saveState();
          renderAll();
          toggleBackupModal();
          showToast(`Imported ${date}. Existing records for that date were replaced.`);
        } catch (err) {
          console.error('Could not import daily data:', err);
          showToast(err instanceof SyntaxError ? 'Invalid JSON file' : `Could not import day data: ${err.message}`);
        } finally {
          input.value = '';
        }
      };
      reader.onerror = () => showToast('Could not read the selected JSON file.');
      reader.readAsText(file);
    }

function toggleBackupModal() {
      document.getElementById('backup-modal').classList.toggle('hidden');
    }

    function exportBackup() {
      downloadJSON(`PTM_Store_Backup_${TODAY}.json`, createBackupData());
      showToast('Backup exported');
    }

    function importBackup(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          applyStoredData(parsed);
          saveState();
          renderAll();
          toggleBackupModal();
          showToast('Backup imported');
        } catch (err) {
          console.error('Could not import backup:', err);
          showToast(err instanceof SyntaxError ? 'Invalid JSON file' : `Could not import backup: ${err.message}`);
        } finally {
          e.target.value = '';
        }
      };
      reader.onerror = () => showToast('Could not read the selected backup file.');
      reader.readAsText(file);
    }

