// IndexedDB Store for PolaKain Demo Mode
// Provides isolated, zero-latency browser storage without touching Firebase Firestore

import { getInitialDemoData } from './initialDemoData';

const DB_NAME = 'polakain_demo_db';
const DB_VERSION = 1;

export const DEMO_TABLES = [
  'users',
  'customers',
  'products',
  'product_sizes',
  'orders',
  'order_items',
  'order_status_histories',
  'stock_items',
  'stock_movements',
  'deliveries',
  'expenses',
  'employees',
  'payrolls',
];

let dbInstance = null;
let dbReadyPromise = null;

/**
 * Open or initialize the IndexedDB instance
 */
export function openDemoDb() {
  if (dbInstance) return Promise.resolve(dbInstance);
  if (dbReadyPromise) return dbReadyPromise;

  dbReadyPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB is not supported in this browser environment.'));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      DEMO_TABLES.forEach((table) => {
        if (!db.objectStoreNames.contains(table)) {
          db.createObjectStore(table, { keyPath: 'id' });
        }
      });
    };

    request.onsuccess = async (event) => {
      dbInstance = event.target.result;

      // Handle DB version changes or closes
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
      };

      try {
        await ensureDemoSeeded(dbInstance);
        resolve(dbInstance);
      } catch (err) {
        console.error('Error during demo seeding:', err);
        resolve(dbInstance);
      }
    };

    request.onerror = (event) => {
      console.error('IndexedDB open error:', event.target.error);
      reject(event.target.error);
    };
  });

  return dbReadyPromise;
}

/**
 * Check if the DB has been seeded, otherwise insert initial dataset
 */
async function ensureDemoSeeded(db) {
  const usersCount = await getStoreCount(db, 'users');
  if (usersCount === 0) {
    console.log('🌱 PolaKain Demo: Seeding IndexedDB with initial demo data...');
    const seed = getInitialDemoData();
    const tx = db.transaction(DEMO_TABLES, 'readwrite');
    for (const table of DEMO_TABLES) {
      const store = tx.objectStore(table);
      const items = seed[table] || [];
      for (const item of items) {
        store.put(item);
      }
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    console.log('✅ PolaKain Demo: IndexedDB successfully seeded!');
  }
}

function getStoreCount(db, tableName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(tableName, 'readonly');
    const store = tx.objectStore(tableName);
    const countReq = store.count();
    countReq.onsuccess = () => resolve(countReq.result);
    countReq.onerror = () => reject(countReq.error);
  });
}

/**
 * Reset the entire demo database back to clean initial demo state
 */
export async function resetDemoDatabase() {
  const db = await openDemoDb();
  const seed = getInitialDemoData();

  const tx = db.transaction(DEMO_TABLES, 'readwrite');
  for (const table of DEMO_TABLES) {
    const store = tx.objectStore(table);
    store.clear();
    const items = seed[table] || [];
    for (const item of items) {
      store.put(item);
    }
  }

  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  console.log('🔄 PolaKain Demo: Database has been reset to initial state!');
  return { success: true, message: 'Database demo berhasil di-reset ke data bawaan!' };
}

/**
 * Get all records from a table
 */
export async function dbGetAll(tableName) {
  const db = await openDemoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(tableName, 'readonly');
    const store = tx.objectStore(tableName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Get a single record by primary key (id)
 */
export async function dbGetById(tableName, id) {
  const db = await openDemoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(tableName, 'readonly');
    const store = tx.objectStore(tableName);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Find first record matching predicate
 */
export async function dbFind(tableName, predicate) {
  const all = await dbGetAll(tableName);
  return all.find(predicate) || null;
}

/**
 * Filter records matching predicate
 */
export async function dbFilter(tableName, predicate) {
  const all = await dbGetAll(tableName);
  return all.filter(predicate);
}

/**
 * Insert or replace a record
 */
export async function dbInsert(tableName, item) {
  const db = await openDemoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(tableName, 'readwrite');
    const store = tx.objectStore(tableName);
    const req = store.put(item);
    req.onsuccess = () => resolve(item);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Update an existing record by id with partial changes
 */
export async function dbUpdate(tableName, id, updates) {
  const existing = await dbGetById(tableName, id);
  if (!existing) return null;
  const updated = { ...existing, ...updates, updated_at: new Date().toISOString() };
  await dbInsert(tableName, updated);
  return updated;
}

/**
 * Delete a record by id
 */
export async function dbDelete(tableName, id) {
  const db = await openDemoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(tableName, 'readwrite');
    const store = tx.objectStore(tableName);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}
