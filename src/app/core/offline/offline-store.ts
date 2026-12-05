/**
 * Device storage for offline billing (IndexedDB, survives reloads and power cuts).
 * Two stores: "kv" (the offline pack) and "sales" (offline sales, keyed by clientSaleId).
 * When IndexedDB is not available (unit tests, some private windows) it falls back to memory, so the app still works.
 */
const DB_NAME = 'srm-offline';
const DB_VERSION = 1;

export interface OfflineStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  allSales<T>(): Promise<T[]>;
  putSale<T extends { clientSaleId: string }>(sale: T): Promise<void>;
  deleteSale(clientSaleId: string): Promise<void>;
}

export function createOfflineStore(): OfflineStore {
  return typeof indexedDB === 'undefined' ? memoryStore() : indexedDbStore();
}

function indexedDbStore(): OfflineStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = () =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('sales')) d.createObjectStore('sales', { keyPath: 'clientSaleId' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        db = null;
        reject(req.error);
      };
    }));

  const run = async <T>(store: 'kv' | 'sales', mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    const d = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = d.transaction(store, mode);
      const req = op(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  return {
    get: <T>(key: string) => run<T | undefined>('kv', 'readonly', (s) => s.get(key)),
    set: async <T>(key: string, value: T) => void (await run('kv', 'readwrite', (s) => s.put(value, key))),
    remove: async (key: string) => void (await run('kv', 'readwrite', (s) => s.delete(key))),
    allSales: <T>() => run<T[]>('sales', 'readonly', (s) => s.getAll()),
    putSale: async <T extends { clientSaleId: string }>(sale: T) => void (await run('sales', 'readwrite', (s) => s.put(sale))),
    deleteSale: async (id: string) => void (await run('sales', 'readwrite', (s) => s.delete(id))),
  };
}

export function memoryStore(): OfflineStore {
  const kv = new Map<string, unknown>();
  const sales = new Map<string, unknown>();
  const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
  return {
    get: async <T>(key: string) => copy(kv.get(key) as T | undefined),
    set: async <T>(key: string, value: T) => void kv.set(key, copy(value)),
    remove: async (key: string) => void kv.delete(key),
    allSales: async <T>() => [...sales.values()].map((v) => copy(v as T)),
    putSale: async <T extends { clientSaleId: string }>(sale: T) => void sales.set(sale.clientSaleId, copy(sale)),
    deleteSale: async (id: string) => void sales.delete(id),
  };
}
