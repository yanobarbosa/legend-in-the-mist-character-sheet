(() => {
  const rules = window.mistRules;
  let storage;

  function database() {
    storage ||= new Promise((resolve, reject) => {
      const request = indexedDB.open('legend-in-the-mist-preparation', 2);
      request.onupgradeneeded = event => {
        if (!event.oldVersion) request.result.createObjectStore('templates', { keyPath: ['scope', 'id'] })
          .createIndex('scope', 'scope');
        request.result.createObjectStore('fellowships');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); storage = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Feche outras janelas do app para atualizar as preparações.'));
    }).catch(error => { storage = null; throw error; });
    return storage;
  }

  async function access(mode, run, name = 'templates') {
    const db = await database();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(name, mode);
      const request = run(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || new Error('Não foi possível guardar a preparação.'));
    });
  }

  const format = 'legend-in-the-mist/adventure';
  const fields = ['adventure', 'chapter', 'name', 'introduction', 'stakes', 'clues', 'secrets', 'branches', 'rewards', 'notes'];
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }

  async function save(scope, template) {
    const scene = rules.importScene(template.scene);
    const record = Object.fromEntries(fields.map(key => [key, text(template[key])]));
    record.name ||= scene.name;
    Object.assign(record, { scope, id: rules.validId(template.id) ? template.id : rules.id(),
      updated: Date.now(), scene: await window.MistAssets.pack(scene) });
    await access('readwrite', store => store.put(record));
    return record.id;
  }

  async function list(scope) {
    const records = await access('readonly', store => store.index('scope').getAll(scope));
    return records.sort((a, b) => b.updated - a.updated);
  }
  const remove = (scope, id) => access('readwrite', store => store.delete([scope, id]));
  const fellowship = scope => access('readonly', store => store.get(scope), 'fellowships');
  const saveFellowship = (scope, data) => access('readwrite', store => store.put(data, scope), 'fellowships');

  async function portable(records) {
    return { type: format, version: 1, templates: await Promise.all(records.map(async record => {
      const { scope, updated, ...item } = record;
      return { ...item, scene: await window.MistAssets.unpack(item.scene) };
    })) };
  }

  async function importPackage(scope, file, normalize) {
    if (file?.type !== format || file.version !== 1 || !Array.isArray(file.templates) || !file.templates.length) {
      throw new Error('Arquivo de aventura incompatível.');
    }
    const imported = file.templates.map(template => ({
      ...template, id: rules.id(), scene: normalize(template.scene),
    }));
    const prepared = await Promise.all(imported.map(async template => {
      const entry = Object.fromEntries(fields.map(key => [key, text(template[key])]));
      return { ...entry, name: entry.name || template.scene.name, id: template.id, scope, updated: Date.now(),
        scene: await window.MistAssets.pack(template.scene) };
    }));
    const db = await database();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('templates', 'readwrite');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      const store = transaction.objectStore('templates');
      for (const item of prepared) store.add(item);
    });
  }

  async function instantiate(template) {
    const scene = rules.forkScene(rules.importScene(await window.MistAssets.unpack(template.scene)), template.name);
    const frame = window.mistPlay.editFrame(scene);
    frame.stakes = template.stakes;
    frame.description = template.introduction || frame.description || '';
    frame.events = [];
    frame.threats = (frame.threats || []).map(item => ({ ...item, status: 'preparada', revision: 0, reacted: false }));
    scene.notes = [scene.notes, template.notes, template.clues && 'Pistas: ' + template.clues,
      template.secrets && 'Segredos: ' + template.secrets, template.branches && 'Desdobramentos: ' + template.branches,
      template.rewards && 'Recompensas: ' + template.rewards].filter(Boolean).join('\n\n');
    return scene;
  }

  window.MistPreparation = Object.freeze({ save, list, remove, portable, importPackage, instantiate, fellowship, saveFellowship });
})();
