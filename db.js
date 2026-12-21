// Stockage local de l'iPad (IndexedDB) : dossiers, fichiers joints, documents de l'entreprise
'use strict';
const DB = (() => {
  const NAME = 'stratus-ao-v2';
  const STORES = ['dossiers', 'documents', 'library', 'kv'];
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('dossiers', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('documents', { keyPath: 'id', autoIncrement: true }).createIndex('dossierId', 'dossierId');
        d.createObjectStore('library', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('kv');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbp;
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const store = async (name, mode = 'readonly') => (await open()).transaction(name, mode).objectStore(name);

  return {
    STORES,
    all: async (n) => req((await store(n)).getAll()),
    get: async (n, k) => req((await store(n)).get(k)),
    put: async (n, v) => req((await store(n, 'readwrite')).put(v)),
    del: async (n, k) => req((await store(n, 'readwrite')).delete(k)),
    clear: async (n) => req((await store(n, 'readwrite')).clear()),
    byDossier: async (id) => req((await store('documents')).index('dossierId').getAll(id)),
    kvGet: async (k, def = null) => { const v = await req((await store('kv')).get(k)); return v === undefined ? def : v; },
    kvSet: async (k, v) => req((await store('kv', 'readwrite')).put(v, k)),
    kvAll: async () => {
      const s = await store('kv');
      const [keys, vals] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      return keys.map((k, i) => [k, vals[i]]);
    },
  };
})();
