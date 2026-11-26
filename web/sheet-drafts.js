let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('legend-in-the-mist-sync', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('drafts', { keyPath: ['owner', 'kind', 'id'] })
          .createIndex('owner', 'owner');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = null;
      throw error;
    });
  }
  return database;
}

async function access(mode, execute) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', mode);
    const store = transaction.objectStore('drafts');
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
    execute(store, value => { result = value; });
  });
}

const key = record => [record.owner, record.kind, record.id];

export const listDrafts = owner => access('readonly', (store, done) => {
  const request = store.index('owner').getAll(owner);
  request.onsuccess = () => done(request.result);
});

export const getDraft = record => access('readonly', (store, done) => {
  const request = store.get(key(record));
  request.onsuccess = () => done(request.result);
});

export function writeDraft(record, previousVersion) {
  return access('readwrite', (store, done) => {
    const request = store.get(key(record));
    request.onsuccess = () => {
      if (request.result?.version !== previousVersion) return done(null);
      const next = { ...record, version: crypto.randomUUID() };
      store.put(next);
      done(next);
    };
  });
}

export function removeDraft(record) {
  return access('readwrite', (store, done) => {
    const request = store.get(key(record));
    request.onsuccess = () => {
      if (request.result?.version !== record.version) return done(false);
      store.delete(key(record));
      done(true);
    };
  });
}
