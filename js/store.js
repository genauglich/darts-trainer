// Speicher auf dem Handy (IndexedDB): Aufnahmen und das zugehörige Kamerabild
const Store = (() => {
  let db;
  const open = () => db || (db = new Promise((ok, no) => {
    const r = indexedDB.open('darts-trainer', 2);
    r.onupgradeneeded = () => { for (const n of ['turns', 'images', 'games']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); }; r.onerror = () => no(r.error);
  }));
  async function run(store, mode, fn) {
    const d = await open();
    return new Promise((ok, no) => {
      const t = d.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error);
    });
  }
  return {
    put: (store, v) => run(store, 'readwrite', s => s.put(v)),
    remove: (store, id) => run(store, 'readwrite', s => s.delete(id)),
    all: store => run(store, 'readonly', s => s.getAll()),
    get: (store, id) => run(store, 'readonly', s => s.get(id)),
    keys: store => run(store, 'readonly', s => s.getAllKeys()),
    putAll: (store, l) => run(store, 'readwrite', s => { l.forEach(v => s.put(v)); }),
    removeAll: (store, ids) => run(store, 'readwrite', s => { ids.forEach(id => s.delete(id)); }),
    count: store => run(store, 'readonly', s => s.count()),
  };
})();
