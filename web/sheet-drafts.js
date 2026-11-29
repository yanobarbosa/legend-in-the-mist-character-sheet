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

const transformSheet = async (record, transform) => {
  if (!record) return record;
  return { ...record, sheet: JSON.stringify(await transform(JSON.parse(record.sheet))) };
};

// List rows use metadata. Hydrate only the selected draft when opening or reviewing it.
export const listDrafts = owner => access('readonly', (store, done) => {
  const request = store.index('owner').getAll(owner);
  request.onsuccess = () => done(request.result);
});

export const getDraft = async record => {
  const stored = await access('readonly', (store, done) => {
    const request = store.get(key(record));
    request.onsuccess = () => done(request.result);
  });
  return transformSheet(stored, window.MistAssets.unpack);
};

export async function writeDraft(record, previousVersion) {
  const stored = await transformSheet(record, window.MistAssets.pack);
  return access('readwrite', (store, done) => {
    const request = store.get(key(record));
    request.onsuccess = () => {
      if (request.result?.version !== previousVersion) return done(null);
      const next = { ...record, version: crypto.randomUUID() };
      store.put({ ...stored, version: next.version });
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

export function unlinkUpload(record) {
  return access('readwrite', (drafts, done, transaction) => {
    const request = drafts.get(key(record));
    request.onsuccess = () => {
      if (request.result?.firstUpload) drafts.put({ ...request.result, firstUpload: false });
      done(Boolean(request.result));
    };
    const links = transaction.objectStore('uploads').index('owner').openCursor(record.owner);
    links.onsuccess = () => {
      const cursor = links.result;
      if (!cursor) return;
      if (cursor.value.kind === record.kind && cursor.value.id === record.id) cursor.delete();
      cursor.continue();
    };
  }, ['drafts', 'uploads']);
}

export async function stageUpload(record, localId) {
  const stored = await transformSheet(record, window.MistAssets.pack);
  return access('readwrite', (drafts, done, transaction) => {
    const uploads = transaction.objectStore('uploads');
    const request = uploads.get([record.owner, record.kind, localId]);
    request.onsuccess = () => {
      if (request.result) return done(request.result);
      const draft = { ...stored, localId, firstUpload: true, version: crypto.randomUUID() };
      const link = { owner: record.owner, kind: record.kind, localId, id: record.id };
      drafts.add(draft);
      uploads.add(link);
      done(link);
    };
  }, ['drafts', 'uploads']);
}
