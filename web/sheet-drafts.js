let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('legend-in-the-mist-sync', 2);
      request.onupgradeneeded = event => {
        if (!event.oldVersion) {
          request.result.createObjectStore('drafts', { keyPath: ['owner', 'kind', 'id'] })
            .createIndex('owner', 'owner');
        }
        request.result.createObjectStore('uploads', { keyPath: ['owner', 'kind', 'localId'] })
          .createIndex('owner', 'owner');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Recarregue as outras abas do editor para atualizar a biblioteca da conta.'));
    }).catch(error => {
      database = null;
      throw error;
    });
  }
  return database;
}

async function access(mode, execute, stores = ['drafts']) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    const store = transaction.objectStore(stores[0]);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
    execute(store, value => { result = value; }, transaction);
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

export function removeDraft(record, discardUpload = false) {
  const unlink = discardUpload && record.firstUpload && record.localId;
  return access('readwrite', (store, done, transaction) => {
    const request = store.get(key(record));
    request.onsuccess = () => {
      if (request.result?.version !== record.version) return done(false);
      store.delete(key(record));
      if (unlink) transaction.objectStore('uploads').delete([record.owner, record.kind, record.localId]);
      done(true);
    };
  }, unlink ? ['drafts', 'uploads'] : ['drafts']);
}

export const listUploads = owner => access('readonly', (store, done) => {
  const request = store.index('owner').getAll(owner);
  request.onsuccess = () => done(request.result);
}, ['uploads']);

export function stageUpload(record, localId) {
  return access('readwrite', (drafts, done, transaction) => {
    const uploads = transaction.objectStore('uploads');
    const request = uploads.get([record.owner, record.kind, localId]);
    request.onsuccess = () => {
      if (request.result) return done(request.result);
      const draft = { ...record, localId, firstUpload: true, version: crypto.randomUUID() };
      const link = { owner: record.owner, kind: record.kind, localId, id: record.id };
      drafts.add(draft);
      uploads.add(link);
      done(link);
    };
  }, ['drafts', 'uploads']);
}
