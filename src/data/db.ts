/**
 * Accès minimal à IndexedDB : base « bocal », trois magasins.
 *  - days  : journées, clé = AAAA-MM-JJ
 *  - foods : bibliothèque, clé = id
 *  - meta  : réglages et métadonnées, clé libre
 */
export type StoreName = 'days' | 'foods' | 'meta';
const NAME = 'bocal';
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponible'));
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days');
      if (!db.objectStoreNames.contains('foods')) db.createObjectStore('foods', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet'));
  });
  return dbPromise;
}

function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Transaction annulée'));
  });
}

/** Toutes les paires [clé, valeur] d'un magasin. */
export async function entries<T>(store: StoreName): Promise<[string, T][]> {
  const db = await open();
  const t = db.transaction(store, 'readonly');
  const out: [string, T][] = [];
  const req = t.objectStore(store).openCursor();
  req.onsuccess = () => {
    const c = req.result;
    if (c) { out.push([String(c.key), c.value as T]); c.continue(); }
  };
  await done(t);
  return out;
}

export async function put(store: StoreName, value: unknown, key?: string): Promise<void> {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  if (store === 'foods') t.objectStore(store).put(value); else t.objectStore(store).put(value, key);
  await done(t);
}

export async function remove(store: StoreName, key: string): Promise<void> {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).delete(key);
  await done(t);
}

/** Remplace tout le contenu (restauration d'une sauvegarde), en une seule transaction. */
export async function replaceAll(data: { days: [string, unknown][]; foods: unknown[]; meta: [string, unknown][] }): Promise<void> {
  const db = await open();
  const t = db.transaction(['days', 'foods', 'meta'], 'readwrite');
  const d = t.objectStore('days'), f = t.objectStore('foods'), m = t.objectStore('meta');
  d.clear(); f.clear(); m.clear();
  data.days.forEach(([k, v]) => d.put(v, k));
  data.foods.forEach(v => f.put(v));
  data.meta.forEach(([k, v]) => m.put(v, k));
  await done(t);
}
