(() => {
  const mimeType = /^image\/[a-z0-9.+-]+$/i;
  const embeddedImage = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i;
  const assetId = /^mist-asset:sha256:[a-z0-9.+-]+:[a-f0-9]{64}$/;
  let database;

  function openDatabase() {
    database ||= new Promise((resolve, reject) => {
      const request = indexedDB.open('legend-in-the-mist-assets', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('assets', { keyPath: 'id' });
        request.result.createObjectStore('catalog', { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Feche as outras janelas para atualizar a biblioteca de ilustrações.'));
    }).catch(error => { database = null; throw error; });
    return database;
  }

  async function query(storeName, read) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName);
      const request = read(transaction.objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function write(storeNames, change) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, 'readwrite');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('Não foi possível guardar a ilustração.'));
      change(transaction);
    });
  }

  async function toDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function identify(blob) {
    const bytes = await blob.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    return { id: 'mist-asset:sha256:' + blob.type.slice(6) + ':' + hash, hash };
  }

  async function remember(blob, identity) {
    const existing = await query('assets', store => store.get(identity.id));
    if (existing) return existing;
    let width = null;
    let height = null;
    try {
      const image = await createImageBitmap(blob);
      width = image.width;
      height = image.height;
      image.close();
    } catch {
      // Preserve the original bytes even when this browser cannot decode a legacy image.
    }
    const record = { ...identity, kind: 'image', mime: blob.type, width, height,
      bytes: blob.size, blob, sync: 'local' };
    await write(['assets'], transaction => transaction.objectStore('assets').put(record));
    return record;
  }

  async function importFile(file, owner = '') {
    if (!mimeType.test(file.type)) throw new Error('Escolha um arquivo de imagem.');
    const identity = await identify(file);
    const asset = await remember(file.slice(0, file.size, file.type), identity);
    if (asset.width === null) throw new Error('Não foi possível abrir o arquivo de imagem.');
    const name = file.name || 'Ilustração';
    await write(['catalog'], transaction => transaction.objectStore('catalog').put({ owner, id: asset.id, name }));
    return toDataUrl(asset.blob);
  }

  // Return each matching field once, retaining the non-image data and layer geometry.
  function fields(data, matcher, result = new Map()) {
    if (!data || typeof data !== 'object') return result;
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'object') fields(value, matcher, result);
      else if (typeof value === 'string' && matcher(value)) {
        if (!result.has(value)) result.set(value, []);
        result.get(value).push([data, key]);
      }
    }
    return result;
  }

  async function fromEmbedded(value) {
    const matches = value.match(embeddedImage);
    if (!matches) return null;
    let bytes;
    try { bytes = Uint8Array.from(atob(matches[2]), character => character.charCodeAt(0)); }
    catch { return null; }
    const blob = new Blob([bytes], { type: matches[1].toLowerCase() });
    return remember(blob, await identify(blob));
  }

  async function replace(data, matcher, read) {
    const copy = structuredClone(data);
    for (const [value, locations] of fields(copy, matcher)) {
      const replacement = await read(value);
      if (replacement === null) continue;
      for (const [parent, key] of locations) parent[key] = replacement;
    }
    return copy;
  }

  async function pack(data) {
    return replace(data, value => embeddedImage.test(value), async value => (await fromEmbedded(value))?.id ?? null);
  }

  async function unpack(data) {
    return replace(data, value => assetId.test(value), async id => {
      const asset = await query('assets', store => store.get(id));
      if (!asset) throw new Error('Uma ilustração local está indisponível. Confira o armazenamento deste dispositivo.');
      return toDataUrl(asset.blob);
    });
  }

  async function library(owners, records) {
    const entries = new Map();
    for (const owner of owners) {
      const catalog = await query('catalog', store => store.index('owner').getAll(owner));
      for (const { id, name } of catalog) entries.set(id, { name, usedIn: new Set() });
    }
    for (const { name, data } of records) {
      const packed = await pack(data);
      for (const id of fields(packed, value => assetId.test(value)).keys()) {
        if (!entries.has(id)) entries.set(id, { name: 'Ilustração de ' + name, usedIn: new Set() });
        entries.get(id).usedIn.add(name);
      }
    }
    const result = [];
    for (const [id, entry] of entries) {
      const asset = await query('assets', store => store.get(id));
      if (asset) result.push({ ...asset, name: entry.name, usedIn: [...entry.usedIn] });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  window.MistAssets = Object.freeze({ importFile, pack, unpack, library, toDataUrl });
})();
