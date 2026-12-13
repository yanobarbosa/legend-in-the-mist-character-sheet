(() => {
  'use strict';

  const rules = window.mistRules;
  const editors = window.mistEditors;
  const ui = window.mistControls;
  const el = (tag, label, cls) => ui.node(document, tag, label, cls);
  const button = (label, action) => ui.button(document, label, action);
  const input = (label, value, multi) => ui.input(document, label, value, multi);
  const select = (name, options, value) => ui.select(document, name, options, value);
  const field = (name, control) => ui.field(document, name, control);
  const toolbar = (...children) => {
    const row = el('div', '', 'mist-controls');
    row.append(...children);
    return row;
  };
  const byName = (record, fallback) => record.name?.trim() || fallback;
  const isSheet = record => record.type === 'hero' || record.type === 'challenge';
  const isCampaignHero = record => record.type === 'hero' && Boolean(record.campaignHero);
  const matchesCampaign = (record, scope) => scope
    ? record.campaignScope?.id === scope.id && record.campaignScope.owner === scope.owner
    : !record.campaignScope;
  const lastSceneKey = scope => scope ? 'mist:last-scene:' + scope.owner + ':' + scope.id : 'mist:last-scene';
  const preparationScope = scope => scope ? scope.owner + ':' + scope.id : 'device';
  const localTitle = { herois: 'Herói', agressores: 'Desafio' };
  const safeArt = value => /^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(value || '');
  const download = (data, filename) => {
    const link = el('a');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  let database;
  function db() {
    database ||= new Promise((resolve, reject) => {
      const request = indexedDB.open('legend-in-the-mist-scenes', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('scenes', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { database = null; throw error; });
    return database;
  }
  async function savedScenes() {
    const storage = await db();
    return new Promise((resolve, reject) => {
      const request = storage.transaction('scenes').objectStore('scenes').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function readScene(id) {
    const storage = await db();
    const entry = await new Promise((resolve, reject) => {
      const request = storage.transaction('scenes').objectStore('scenes').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return entry ? window.MistAssets.unpack(entry) : entry;
  }
  async function write(data, expected, scope) {
    const storage = await db();
    const packed = await window.MistAssets.pack(data);
    return new Promise((resolve, reject) => {
      const tx = storage.transaction('scenes', 'readwrite');
      const store = tx.objectStore('scenes');
      let conflict;
      tx.oncomplete = resolve;
      tx.onabort = () => reject(conflict || tx.error || new Error('O armazenamento interrompeu o salvamento.'));
      const request = store.get(data.id);
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== expected || (request.result && !matchesCampaign(request.result, scope))) {
          conflict = new Error('Esta cena mudou em outra janela. Exporte as suas alterações ou reabra a cena salva.');
          tx.abort();
          return;
        }
        const record = { ...packed, revision: expected + 1, savedAt: Date.now() };
        if (scope) record.campaignScope = { id: scope.id, owner: scope.owner };
        store.put(record);
      };
    });
  }

  const table = el('dialog', '', 'mist-table');
  const modal = el('dialog', '', 'mist-story-dialog mist-table-dialog');
  const viewer = el('dialog', '', 'mist-sheet-viewer');
  const title = el('h2', 'Mesa de Jogo');
  const contextLabel = el('p', '', 'mist-table-context');
  const heading = el('div', '', 'mist-table-heading');
  heading.append(title, contextLabel);
  const status = el('p', '', 'mist-table-status');
  status.setAttribute('role', 'status');
  const main = el('div', '', 'mist-table-main');
  const header = el('header', '', 'mist-table-header');
  const area = el('div', '', 'mist-table-sections');
  const nav = el('div', '', 'mist-controls mist-table-nav');
  table.append(header, main);
  main.append(status, area);
  document.body.append(table, modal, viewer);

  let scene = rules.newScene();
  let action;
  let revision = 0;
  let dirty = false;
  let changeCount = 0;
  let lastSaved = 0;
  let saver = Promise.resolve();
  let records = [];
  let started = false;
  let openingVersion = 0;
  let campaign = null;
  let campaignHeroes = new Map();
  let observedStories = new Map();
  let storedFellowship = '';
  let sectionFilter = '';
  let roleFilter = '';
  const folded = new Map();

  function report(message, failure = false) {
    status.textContent = message;
    status.dataset.error = failure;
  }
  async function refreshList() {
    const scope = campaign;
    if (scope?.shared) return;
    const stored = await savedScenes();
    if (scope !== campaign) return;
    records = stored.filter(record => matchesCampaign(record, scope));
    records.sort((a, b) => b.savedAt - a.savedAt);
  }
  function save(announce = false) {
    const capture = structuredClone(scene);
    const scope = campaign;
    const number = changeCount;
    const job = saver.then(async () => {
      if (number > lastSaved || !revision) {
        if (scope?.shared) {
          report('Guardando alterações da sessão…');
          revision = await scope.shared.save(capture, revision);
        } else {
          await write(capture, revision, scope);
          revision++;
        }
        if (capture.narrative?.fellowship) {
          const snapshot = JSON.stringify(capture.narrative.fellowship);
          if (snapshot !== storedFellowship) {
            await window.MistPreparation.saveFellowship(preparationScope(scope), capture.narrative.fellowship)
              .then(() => { storedFellowship = snapshot; })
              .catch(() => {});
          }
        }
        lastSaved = number;
        dirty = number !== changeCount;
        if (!scope?.shared) try { localStorage.setItem(lastSceneKey(scope), capture.id); } catch {}
        if (!records.some(record => record.id === capture.id) || announce) {
          await refreshList().catch(() => {});
          if (table.open) refreshHeader();
        }
      }
      if (scope?.shared) report('Cena sincronizada.');
      else if (announce) report('Cena salva neste dispositivo.');
    });
    saver = job.catch(error => report(scope?.shared && (!navigator.onLine || error.code === 'unavailable') ?
      'Sem conexão com a sessão. As alterações estão pendentes neste dispositivo.' :
      error.message || 'Falha ao salvar. Exporte a cena antes de fechar.', true));
    return job;
  }
  function changed(draw = true) {
    refreshLocalHeroStories();
    changeCount++;
    dirty = true;
    if (draw) render();
    save().catch(() => {});
  }
  window.addEventListener('beforeunload', event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = true;
  });
  window.addEventListener('online', () => {
    if (table.open && campaign?.shared && dirty) save().catch(() => {});
  });

  async function switchScene(next, saved = 0, scope = campaign, nextRecords = records, version = openingVersion) {
    let pending;
    do {
      pending = saver;
      await pending;
    } while (pending !== saver);
    if (!next.narrative?.fellowship) {
      const fellow = await window.MistPreparation.fellowship(preparationScope(scope)).catch(() => null);
      if (fellow) window.mistPlay.editFrame(next).fellowship = fellow;
    }
    if (version !== openingVersion) return false;
    if (dirty && !confirm('Há alterações sem salvar. Abrir outra cena mesmo assim? Exporte a cena atual para preservá-las.')) return false;
    if (scope && !scope.isActive()) throw new Error('Entre na conta do narrador para abrir esta Mesa.');
    if (scope !== campaign) campaignHeroes.clear();
    campaign = scope;
    records = nextRecords;
    delete next.campaignScope;
    scene = next;
    storedFellowship = JSON.stringify(scene.narrative?.fellowship || null);
    observedStories = new Map(scene.elements.filter(personalHero).map(hero => [hero.id, storyValue(hero)]));
    revision = saved;
    dirty = false;
    changeCount = lastSaved = 0;
    action = null;
    folded.clear();
    report('');
    if (saved && !scope?.shared) {
      try { localStorage.setItem(lastSceneKey(scope), next.id); } catch {}
    }
    render();
    return true;
  }

  function formDialog(label, fields, submit, { buttonLabel = 'Salvar', initial = {} } = {}) {
    const form = el('form', '', 'mist-form');
    const inputs = {};
    for (const [key, opts] of Object.entries(fields)) {
      const item = opts.choices ? select(opts.label, opts.choices, initial[key])
        : input(opts.label, initial[key], opts.multi);
      item.required = Boolean(opts.required);
      if (opts.type) item.type = opts.type;
      if (opts.accept) item.accept = opts.accept;
      if (opts.type === 'number') { item.min = 1; item.max = 6; }
      inputs[key] = item;
      form.append(field(opts.label, item));
    }
    form.append(el('button', buttonLabel));
    form.onsubmit = event => {
      event.preventDefault();
      perform(async () => {
        const values = Object.fromEntries(Object.entries(inputs).map(([key, item]) => [
          key, item.type === 'file' ? item.files[0] : item.value.trim(),
        ]));
        const result = await submit(values);
        if (result !== false) modal.close();
      });
    };
    openModal(label, form);
  }
  function openModal(label, ...nodes) {
    const error = el('p', '', 'mist-modal-status');
    error.setAttribute('role', 'status');
    modal.replaceChildren(el('h2', label), ...nodes, error, button('Fechar', () => modal.close()));
    if (!modal.open) modal.showModal();
  }
  function playContext() {
    return {
      scene,
      author: campaign?.owner || '',
      scope: preparationScope(campaign),
      current: () => scene,
      name: owner => owner ? ownerName(owner) : 'Elemento indisponível',
      hero: actor => heroSource(rules.owner(scene, actor)),
      open: openModal,
      async load(next) {
        if (!await switchScene(normalizeTableScene(next), campaign?.shared ? revision : 0)) return;
        if (campaign?.shared) { changeCount++; dirty = true; }
        await save(true);
        if (modal.open) modal.close();
      },
      normalize: normalizeTableScene,
      commit(next) {
        scene = next;
        if (modal.open) modal.close();
        changed();
      },
      download: value => download({ scene: scene.name, summary: value }, 'resumo-da-cena.json'),
      downloadFile: download,
      printText,
      reveal: campaign?.shared?.reveal,
      publishFellowship: campaign?.shared?.publishFellowship,
    };
  }
  function printText(title, sections) {
    const win = window.open('', '_blank', 'popup,width=760,height=860');
    if (!win) throw new Error('Permita a abertura da janela de impressão.');
    const doc = win.document;
    doc.title = title;
    const style = doc.createElement('style');
    style.textContent = '@page{margin:16mm}body{font:12pt/1.5 Georgia,serif;color:#281e15}h1,h2{break-after:avoid}p{white-space:pre-wrap;overflow-wrap:anywhere}';
    doc.head.append(style);
    doc.body.replaceChildren(ui.node(doc, 'h1', title));
    for (const [label, text] of sections) {
      if (label) doc.body.append(ui.node(doc, 'h2', label));
      if (text) doc.body.append(ui.node(doc, 'p', text));
    }
    win.focus();
    win.print();
  }
  async function perform(task) {
    try { await task(); }
    catch (error) {
      const outcome = modal.open && modal.querySelector('.mist-modal-status');
      if (outcome) outcome.textContent = error.message || String(error);
      else report(error.message || String(error), true);
    }
  }

  function refreshHeader() {
    const choice = select('Cenas salvas', [
      [scene.id, scene.name], ...records.filter(record => record.id !== scene.id).map(record => [record.id, record.name]),
    ], scene.id);
    choice.onchange = () => perform(async () => {
      const id = choice.value;
      choice.value = scene.id;
      const entry = await readScene(id);
      if (!entry || !matchesCampaign(entry, campaign)) throw new Error('A cena não está mais disponível.');
      await switchScene(rules.importScene(entry), entry.revision);
    });
    const shared = campaign?.shared;
    contextLabel.textContent = campaign ? campaign.name + (shared ? ' · Mesa compartilhada' : ' · Cenas neste dispositivo') : '';
    const common = [
      button('Nomear', () => formDialog('Nome da cena', {
      name: { label: 'Nome', required: true },
    }, ({ name }) => { scene.name = name || scene.name; changed(); }, { initial: scene })),
    button('Nova cena', () => formDialog('Nova cena', { name: { label: 'Nome da cena', required: true } },
      async ({ name }) => {
        if (!await switchScene(rules.newScene(name || 'Cena sem nome'), shared ? revision : 0)) return false;
        if (shared) { changeCount++; dirty = true; }
        await save(true);
      }, { buttonLabel: 'Criar cena' })),
    button('Salvar cena', () => perform(() => save(true))),
    button('Exportar cena', () => {
      const { revision, savedAt, campaignScope, ...file } = scene;
      download(file, (scene.name || 'cena').replace(/[\\/:*?"<>|]/g, '-') + '.json');
    }),
    button('Importar cena', importFile), button('Imprimir / PDF', printDialog),
    button('Voltar às fichas', () => table.close()),
    ];
    const leading = shared ? [
      button('Gerenciar sessão', shared.show),
      button('Carregar versão compartilhada', () => perform(async () => {
        if (dirty && !confirm('Substituir a revisão pendente pela cena compartilhada? Você pode exportá-la primeiro.')) return;
        await saver;
        const current = await shared.read(true);
        await shared.remove();
        dirty = false;
        await switchScene(current ? rules.importScene(current.scene) : rules.newScene(), current?.revision ?? 0);
      })),
    ] : [choice];
    header.replaceChildren(heading, toolbar(...leading, ...common));
  }

  function importFile() {
    const file = input('Arquivo JSON da cena');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.onchange = () => perform(async () => {
      if (!file.files[0]) return;
      let imported = normalizeTableScene(JSON.parse(await file.files[0].text()));
      if (scene.id === imported.id || await readScene(imported.id)) {
        if (!confirm('Já existe uma cena com este identificador. Importar com um novo identificador e manter a cena existente?')) return;
        imported = rules.forkScene(imported, imported.name + ' (importada)');
      }
      if (await switchScene(imported, campaign?.shared ? revision : 0)) {
        if (campaign?.shared) { changeCount++; dirty = true; }
        await save(true);
        modal.close();
      }
    });
    openModal('Importar cena', field('Cena em JSON', file));
    file.click();
  }

  function normalizeTableScene(data) {
    const imported = rules.importScene(data);
    if (imported.elements.some(element => isCampaignHero(element) && element.campaignHero.campaignId !== campaign?.id)) {
      throw new Error('Abra a Mesa da campanha correspondente para importar esta cena.');
    }
    for (const element of imported.elements.filter(item => item.type === 'challenge')) {
      element.profile = editors.normalizeChallenge(element.profile);
      element.sheet = editors.normalizeChallenge(element.sheet);
      const groupKeys = element.sheet.cards.filter(card => !card.linked).map(card => card.id);
      if (groupKeys.length !== element.groups.length || groupKeys.some(key => !element.groups.some(group => group.key === key))) {
        throw new Error('A cena contém cartas independentes sem um estado correspondente.');
      }
    }
    return imported;
  }

  function ownerList() {
    return [rules.owner(scene, scene.id), ...scene.elements.flatMap(item => [item, ...(item.groups || [])])];
  }
  const ownerName = record => !record ? '' : isCampaignHero(record)
    ? campaignHeroes.get(record.campaignHero.characterId)?.name || 'Herói da campanha'
    : record.type === 'theme' ? rules.themeTitle(scene, record)?.name || byName(record, 'Tema de História')
    : byName(record, rules.types[record.type]);
  const personalHero = element => element.type === 'hero' && !isCampaignHero(element) && element.libraryKey &&
    !element.libraryKey.startsWith('account:');
  const heroSource = record => record?.campaignHero ? campaignHeroes.get(record.campaignHero.characterId)?.data : record?.sheet;
  const storyValue = hero => JSON.stringify(rules.heroSheet(scene, { ...hero, sheet: {} }).story);
  function refreshLocalHeroStories() {
    for (const hero of scene.elements.filter(personalHero)) {
      const current = storyValue(hero);
      if (observedStories.has(hero.id) && observedStories.get(hero.id) !== current) {
        hero.storyEdited = true;
        editors.applyLocalHeroStory(hero.libraryKey, JSON.parse(current));
      }
      observedStories.set(hero.id, current);
    }
  }
  const labelOwner = record => ownerName(record) + ' · ' + rules.types[record.type];
  const pickOwners = () => ownerList().map(item => [item.id, labelOwner(item)]);
  function addElement(type, targetId = scene.id, anchor) {
    const title = rules.types[type] || 'Elemento';
    const editing = typeof type === 'object' ? type : null;
    const theme = editing?.type === 'theme' || type === 'theme';
    if (theme) {
      const target = scene;
      const titleTag = editing && rules.themeTitle(scene, editing);
      const parent = select('Proprietário', pickOwners(), editing?.parentId || anchor?.ownerId || targetId);
      const form = ui.storyThemeForm(document, { ...editing, name: titleTag?.name || anchor?.name || editing?.name }, values => {
        if (target !== scene || !modal.open) return;
        if (editing) {
          Object.assign(editing, values);
          if (titleTag) titleTag.name = values.name;
        } else rules.createStoryTheme(scene, anchor?.ownerId || parent.value, values, anchor);
        modal.close();
        changed();
      });
      if (!editing && !anchor) form.prepend(field('Proprietário', parent));
      openModal(editing ? 'Editar Tema de História' : 'Novo Tema de História', form);
      return;
    }
    const types = editing ? {} : { type: { label: 'Tipo', choices:
      Object.entries(rules.types).filter(([key]) => ['npc', 'ally', 'object', 'environment', 'creature', 'construction', 'ritual'].includes(key)) } };
    formDialog(editing ? 'Editar ' + rules.types[editing.type].toLowerCase() : title, {
      name: { label: 'Nome', required: true }, ...types, description: { label: 'Descrição', multi: true },
    }, values => {
      if (!values.name) return false;
      if (editing) Object.assign(editing, values);
      else scene.elements.push({ ...values, id: rules.id(), conditions: [] });
      changed();
    }, { initial: editing || { type } });
  }

  function retireTheme(theme) {
    const descendants = new Set([theme.id, ...rules.themesFor(scene, theme.id).map(item => item.id)]);
    openModal('Destino do Tema de História', ui.retireThemeForm(document, scene, theme,
      pickOwners().filter(([id]) => !descendants.has(id)), destinations => perform(() => {
        rules.retireTheme(scene, theme, destinations);
        modal.close();
        changed();
      })));
  }

  function transferStoryTheme(theme) {
    const forbidden = new Set([theme.id, theme.parentId, ...rules.themesFor(scene, theme.id).map(item => item.id)]);
    formDialog('Transferir ' + ownerName(theme), {
      ownerId: { label: 'Novo proprietário', choices: pickOwners().filter(([id]) => !forbidden.has(id)) },
    }, ({ ownerId }) => {
      rules.transferTheme(scene, theme, ownerId);
      changed();
    }, { buttonLabel: 'Transferir tema' });
  }

  function titleChanged(tag) {
    changed();
    const theme = tag.storyThemeId && rules.owner(scene, tag.storyThemeId);
    if (theme?.anchorId === tag.id && !rules.active(tag)) retireTheme(theme);
  }

  function addLimit(theme) {
    formDialog('Limite do Tema de História', {
      name: { label: 'Nome do limite', required: true },
      value: { label: 'Qualificador', type: 'number', required: true },
      description: { label: 'Efeito quando atingido', multi: true },
    }, values => {
      if (!values.name || !rules.validTier(values.value)) return false;
      theme.limits ||= [];
      theme.limits.push({ id: rules.id(), ...values, value: Number(values.value) });
      changed();
    });
  }

  function editTag(target, record) {
    const defaultTheme = target.type === 'theme' ? target.id : '';
    const tag = record || rules.storyTag({ storyThemeId: defaultTheme },
      { id: target.id, type: target.type, sceneId: scene.id });
    openModal(record ? 'Editar Rótulo de História' : 'Novo Rótulo de História',
      ui.storyForm(document, tag, next => {
        if (record) Object.assign(record, next);
        else scene.tags.push(next);
        modal.close();
        titleChanged(tag);
      }));
  }
  function transferDialog(tag) {
    formDialog('Transferir ' + tag.name, {
      ownerId: { label: 'Novo proprietário', choices: pickOwners()
        .filter(([key]) => key !== tag.ownerId && key !== tag.storyThemeId) },
    }, ({ ownerId }) => {
      rules.transfer(scene, tag, ownerId);
      changed();
    }, { buttonLabel: 'Transferir' });
  }
  function needsAction() {
    if (!action) throw new Error('Comece uma ação para registrar esta invocação.');
    return action;
  }
  function invoke(tag, use) {
    perform(() => {
      const current = needsAction();
      const value = rules.useTag(tag, { use, action: current, actorId: current.actorId, scene });
      current.power += value;
      if (!rules.active(tag)) titleChanged(tag);
      else render();
      report(tag.name + ' · ' + (value > 0 ? '+' : '') + value + ' de Poder');
    });
  }
  function tagActions(record, tag, title = false) {
    const menu = el('details', '', 'mist-tag-menu');
    menu.append(el('summary', title ? 'Ações do título' : 'Ações do rótulo'));
    const options = toolbar(button('Editar', () => editTag(record, tag)));
    if (rules.active(tag)) {
      options.append(button('Transferir', () => transferDialog(tag)));
      const count = action && !tag.needsClassification && !action.invoked.includes(tag.id);
      if (count) options.append(button('Invocar +1', () => invoke(tag, 'help')), button('Invocar −1', () => invoke(tag, 'hinder')));
      if (count && rules.heroOwnsTag(tag, action.actorId, scene) && !tag.singleUse && !action.burned) {
        options.append(button('Queimar por +3', () => {
          if (confirm('Queimar este rótulo diretamente útil para a ação atual?')) invoke(tag, 'burn');
        }));
      }
      options.append(button('Riscar · ' + (tag.singleUse ? '1' : '2') + ' Poder', () => {
        tag.state = 'scratched';
        titleChanged(tag);
      }), button('Expirar', () => { tag.state = 'expired'; titleChanged(tag); }));
      if (!tag.storyThemeId && !tag.needsClassification) {
        options.append(button('Expandir para Tema de História', () => addElement('theme', record.id, tag)));
      }
    } else if (tag.hindering && record?.type === 'theme' && !title && rules.active(rules.themeTitle(scene, record) || {})) {
      options.append(button('Reintroduzir característica', () => {
        tag.state = 'active';
        changed();
      }));
    }
    const theme = tag.storyThemeId && rules.owner(scene, tag.storyThemeId);
    if (theme) options.append(button('Abrir Tema de História', () => scrollToElement(theme.id)));
    menu.append(options);
    return menu;
  }
  function renderTag(record, tag, compact = false) {
    const card = ui.tagCard(document, tag, '', tagActions(record, tag), compact);
    card.dataset.storyTagId = tag.id;
    if (tag.needsClassification) card.append(el('small', 'Propriedade a classificar'));
    card.oncontextmenu = event => {
      event.preventDefault();
      const menu = card.querySelector('details');
      menu.open = true;
      menu.querySelector('summary').focus();
    };
    card.draggable = rules.active(tag);
    card.ondragstart = event => {
      event.stopPropagation();
      event.dataTransfer.setData('application/x-mist-tag', tag.id);
      event.dataTransfer.effectAllowed = 'move';
    };
    return card;
  }
  function scrollToElement(id) {
    const item = document.getElementById('scene-element-' + id);
    if (!item) return;
    item.open = true;
    item.scrollIntoView({ block: 'nearest' });
    item.querySelector('summary').focus({ preventScroll: true });
  }

  function ownersDrop(target, region) {
    region.ondragover = event => {
      if (!event.dataTransfer.types.includes('application/x-mist-tag')) return;
      event.stopPropagation();
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    };
    region.ondrop = event => {
      const id = event.dataTransfer.getData('application/x-mist-tag');
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      perform(() => {
        const tag = scene.tags.find(item => item.id === id);
        if (!tag || tag.ownerId === target.id) return;
        rules.transfer(scene, tag, target.id);
        changed();
      });
    };
  }
  function shelf(record) {
    const wrap = el('section', '', 'mist-tag-group');
    const within = rules.ownedTags(scene, record.id);
    const current = within.filter(rules.active);
    const archive = within.filter(tag => !rules.active(tag));
    const layoutKey = 'layout-' + record.id;
    const compact = record.grouped ?? false;
    const tray = el('div', '', compact ? 'mist-tag-list mist-card' : 'mist-tag-list');
    tray.append(...current.map(tag => renderTag(record, tag, compact)));
    if (archive.length) {
      const old = el('details', '', 'mist-tag-archive');
      old.append(el('summary', 'Riscados e expirados · ' + archive.length), ...archive.map(tag => renderTag(record, tag, true)));
      old.open = folded.get(layoutKey) ?? false;
      old.ontoggle = () => folded.set(layoutKey, old.open);
      tray.append(old);
    }
    const newTag = button('Adicionar rótulo', () => editTag(record));
    const group = button(compact ? 'Exibir cartões' : 'Agrupar rótulos', () => {
      if (record.type === 'scene') scene.grouped = !compact;
      else record.grouped = !compact;
      changed();
    });
    wrap.append(toolbar(newTag, group), tray);
    ownersDrop(record, wrap);
    return wrap;
  }

  function renderConditions(record) {
    if (record.type === 'hero' && !isCampaignHero(record)) return null;
    const key = 'condition-' + record.id;
    const card = ui.trackingCard(document, ownerName(record), record.conditions, {
      expanded: folded.get(key) ?? Boolean(record.conditions.length),
      change(open) { folded.set(key, open); changed(record.type === 'challenge'); },
    });
    card.ontoggle = () => folded.set(key, card.open);
    return card;
  }

  function removeModule(element) {
    if (element.type === 'theme') { retireTheme(element); return; }
    const ids = new Set([element.id, ...(element.groups || []).map(group => group.id)]);
    const direct = scene.elements.filter(item => ids.has(item.parentId));
    if (!confirm('Remover ' + ownerName(element) + ' e seus registros desta cena?')) return;
    for (const child of direct) {
      child.parentId = scene.id;
      const title = child.type === 'theme' && rules.themeTitle(scene, child);
      if (title && ids.has(title.ownerId)) Object.assign(title, { ownerId: scene.id, ownerType: 'scene' });
    }
    const wasRemoved = new Set(scene.tags.filter(tag => ids.has(tag.ownerId)).map(tag => tag.id));
    for (const theme of scene.elements.filter(item => item.type === 'theme' && ids.has(item.conditionOwnerId))) {
      theme.conditions = structuredClone(rules.themeConditions(scene, theme));
      delete theme.conditionOwnerId;
    }
    scene.elements = scene.elements.filter(item => item !== element);
    scene.tags = scene.tags.filter(tag => !ids.has(tag.ownerId));
    for (const tag of scene.tags) if (ids.has(tag.storyThemeId)) tag.storyThemeId = '';
    for (const item of scene.elements) if (wasRemoved.has(item.anchorId)) item.anchorId = '';
    if (action?.actorId === element.id) action = null;
    changed();
  }
  function moveModule(element, destination) {
    const from = scene.elements.indexOf(element);
    if (from < 0 || destination < 0 || destination === from) return;
    scene.elements.splice(from, 1);
    scene.elements.splice(destination, 0, element);
    changed();
    document.getElementById('scene-element-' + element.id)?.querySelector('summary')?.focus({ preventScroll: true });
  }
  const sectionType = item => isSheet(item) ? item.type : 'scene';
  function dragModule(element, section, details) {
    const handle = el('span', '⠿', 'mist-drag');
    handle.title = 'Arrastar para reordenar';
    handle.setAttribute('aria-hidden', 'true');
    handle.draggable = true;
    handle.ondragstart = event => {
      event.dataTransfer.setData('application/x-mist-element', element.id);
      event.dataTransfer.effectAllowed = 'move';
    };
    details.addEventListener('dragover', event => {
      if (event.dataTransfer.types.includes('application/x-mist-element')) event.preventDefault();
    });
    details.addEventListener('drop', event => {
      const source = event.dataTransfer.getData('application/x-mist-element');
      const moving = section.find(item => item.id === source);
      if (moving) { event.preventDefault(); moveModule(moving, scene.elements.indexOf(element)); }
    });
    return handle;
  }

  function challengeCards(element, doc = document, initial = false) {
    const api = document.getElementById('agressores').contentWindow.mistChallenge;
    const host = doc.createElement('div');
    host.className = 'mist-challenge-cards';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = api.styles() + `
      :host { display: block; min-width: 0; }
      .mist-challenge-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 265px), 1fr));
        gap: 10px; justify-items: center; align-items: start; color: #2f2016; font-family: Georgia, serif; }
      .mist-challenge-grid .challenge-card { margin: 0; max-width: 550px; box-sizing: border-box; }
      .mist-challenge-grid .classic-card[data-art-overflow] {
        --classic-art-overhang: 24px;
        max-width: min(550px, calc(100% - var(--art-left, 0px) - var(--art-right, 0px)));
        margin: var(--art-top, 0px) var(--art-right, 0px) 0 var(--art-left, 0px);
      }
      @media print {
        .mist-challenge-grid { display: block; }
        .mist-challenge-grid .challenge-card {
          width: var(--challenge-width)!important; max-width: none;
          zoom: var(--mist-scale); margin: var(--art-top, 0px) auto 6mm!important;
        }
      }
    `;
    const grid = doc.createElement('div');
    grid.className = 'mist-challenge-grid';
    const cards = api.renderCards(rules.challengeSheet(scene, element, initial));
    for (const card of cards) {
      const width = parseFloat(card.style.getPropertyValue('--challenge-width'));
      card.style.setProperty('--mist-scale', String(120 * 96 / (25.4 * width)));
      grid.append(doc.adoptNode(card));
    }
    shadow.append(style, grid);
    if (doc === document) requestAnimationFrame(() => { if (host.isConnected) api.fit(shadow); });
    return host;
  }

  function heroConditionState(data) {
    const names = Object.entries(data.fields || {}).filter(([key, name]) => /^condicao_\d+$/.test(key) && name.trim());
    return names.map(([key, name]) => rules.condition({
      name, marks: rules.tiers.filter(value => data.checks?.[key + '_' + value]), id: key,
    }));
  }

  function viewSheet(element) {
    const kind = element.type === 'hero' ? 'herois' : 'agressores';
    const frame = el('iframe');
    frame.title = ownerName(element);
    const header = toolbar(el('strong', ownerName(element)), button('Imprimir ficha', () =>
      frame.contentDocument.getElementById('print')?.click()), button('Fechar ficha', () => viewer.close()));
    if (element.type === 'hero') header.insertBefore(button('Mochila', () =>
      frame.contentWindow.openHeroBackpack?.()), header.children[1]);
    frame.srcdoc = editors.source(kind).replace('</head>', '<script>window.skipLocalLibrary=true;window.mistTablePreview=true;<\/script></head>');
    frame.onload = () => perform(() => {
      const win = frame.contentWindow, doc = frame.contentDocument;
      const adapter = win.sheetSnapshot;
      adapter.restore(element.type === 'hero' ? rules.heroSheet(scene, element) : rules.challengeSheet(scene, element));
      win.setPlayMode(true);
      if (element.type === 'challenge') {
        doc.querySelector('.challenge-game-chooser button')?.click();
        doc.addEventListener('challengegamechange', () => {
          const current = adapter.snapshot();
          // The scene owns tags and conditions. Retain resource and progress edits from the full card.
          element.sheet = current;
          changed(false);
        });
        return;
      }
      for (const field of doc.querySelectorAll('[contenteditable]')) {
        const editable = /^(condicao_|notas|anotacoes)/.test(field.dataset.field || '');
        field.contentEditable = String(editable);
        field.setAttribute('aria-readonly', String(!editable));
      }
      const sync = event => {
        if (event.type === 'click' && !event.target.closest('[data-check]')) return;
        if (event.target.closest('.mist-story-dialog')) return;
        const data = adapter.snapshot();
        delete data.story;
        element.sheet = data;
        changed(false);
      };
      doc.addEventListener('input', sync);
      doc.addEventListener('click', event => queueMicrotask(() => sync(event)));
      doc.addEventListener('miststorychange', () => {
        rules.replaceHeroStory(scene, element, adapter.snapshot());
        changed();
      });
    });
    viewer.replaceChildren(header, frame);
    viewer.showModal();
  }
  viewer.addEventListener('close', () => { viewer.replaceChildren(); });

  function themeConditionMenu(theme) {
    const targets = ownerList().filter(item => item.type === 'challenge');
    formDialog('Condições do Tema', { target: { label: 'Cartão de Condições', choices: [
      ['', 'Cartão próprio'], ...targets.map(item => [item.id, labelOwner(item)]),
    ] } }, ({ target }) => {
      if (target) theme.conditionOwnerId = target;
      else {
        if (theme.conditionOwnerId) theme.conditions = structuredClone(rules.themeConditions(scene, theme));
        delete theme.conditionOwnerId;
      }
      theme.trackConditions = true;
      changed();
    }, { initial: { target: theme.conditionOwnerId || '' } });
  }

  function storyThemeActions(theme, section) {
    const controls = toolbar(button('Editar tema', () => addElement(theme)));
    const title = rules.themeTitle(scene, theme);
    if (title && rules.active(title)) controls.append(button('Adicionar rótulo', () => editTag(theme)),
      button('Transferir tema', () => transferStoryTheme(theme)));
    controls.append(button(theme.trackConditions || theme.conditionOwnerId || theme.conditions?.length
      ? 'Vincular Condições' : 'Adicionar cartão de Condições', () => themeConditionMenu(theme)),
    button('Adicionar limite', () => addLimit(theme)));
    if (theme.limits?.length) {
      const selection = select('Limite', theme.limits.map(limit => [limit.id, limit.name]));
      controls.append(selection, button('Remover limite', () => {
        theme.limits = theme.limits.filter(limit => limit.id !== selection.value);
        changed();
      }));
    }
    const index = section.indexOf(theme);
    if (index > 0) controls.append(button('Subir', () => moveModule(theme, scene.elements.indexOf(section[index - 1]))));
    if (index < section.length - 1) controls.append(button('Descer', () => moveModule(theme, scene.elements.indexOf(section[index + 1]))));
    controls.append(button(title && rules.active(title) ? 'Remover tema' : 'Resolver destino', () => retireTheme(theme)));
    return controls;
  }

  function publishedStory(hero) {
    const record = campaignHeroes.get(hero.campaignHero.characterId);
    if (!record?.story?.themes?.length) return null;
    return rules.heroStoryGraph({ story: record.story, fields: {} }, record.story.ownerId || record.id, record.name);
  }

  function heroStorySummary(hero) {
    const linked = isCampaignHero(hero);
    const graph = linked ? publishedStory(hero) : { scene, hero };
    if (!graph) return null;
    const themes = rules.themesFor(graph.scene, graph.hero.id);
    if (!themes.length) return null;
    const panel = el('details', '', 'mist-story-collapsible mist-story-summary');
    const grid = el('div', '', 'mist-story-grid');
    grid.append(...themes.map(theme => {
      const full = () => {
        if (!linked) { scrollToElement(theme.id); return; }
        openModal('Carta de Tema de História', ui.storyThemeCard(document, graph.scene, theme, { ownerName: graph.hero.name }));
        ui.fitStoryTitles(modal);
      };
      return ui.storyThemeCard(document, graph.scene, theme, {
        compact: true, ownerName: ownerName(hero), actions: toolbar(button('Abrir carta', full)),
      });
    }));
    panel.append(el('summary', 'Temas de História'), grid);
    panel.open = folded.get('summary-' + hero.id) ?? false;
    panel.ontoggle = () => {
      folded.set('summary-' + hero.id, panel.open);
      if (panel.open) ui.fitStoryTitles(grid);
    };
    return panel;
  }

  function heroDetails(hero) {
    const data = hero.sessionHero || heroSource(hero);
    if (!data) return null;
    const panel = el('details', '', 'mist-play-select');
    panel.append(el('summary', 'Temas, rótulos e desenvolvimento'));
    const profile = [data.fields?.titulo, data.fields?.jogador].filter(Boolean).join(' · ');
    if (profile) panel.append(el('p', profile));
    const themes = window.mistGrowth.themes(data).filter(theme => theme.fields.titulo || theme.fields.missao);
    for (const theme of themes) {
      const card = el('details');
      card.append(el('summary', [theme.fields.titulo, theme.virtue].filter(Boolean).join(' · ')));
      if (theme.fields.missao) card.append(el('p', theme.fields.missao));
      const tags = el('ul');
      for (const tag of window.mistGrowth.tags(theme)) tags.append(el('li',
        tag.name + (tag.weak ? ' · Fraqueza' : '') + (tag.burned ? ' · Riscado' : '')));
      if (tags.children.length) card.append(tags);
      card.append(el('p', ['melhoria', 'marco', 'abandono'].map((key, index) =>
        ['Melhoria', 'Marcos', 'Abandono'][index] + ' ' + window.mistGrowth.count(theme, key) + '/3').join(' · ')));
      if (theme.fields.especial) card.append(el('p', theme.fields.especial));
      panel.append(card);
    }
    const promise = Object.keys(data.checks || {}).filter(key => /^promessa_\d+$/.test(key) && data.checks[key]).length;
    panel.append(el('p', 'Promessa ' + promise + '/5'));
    return panel;
  }
  function hooks() {
    const list = el('ul', '', 'mist-play-history');
    for (const hero of scene.elements.filter(item => item.type === 'hero')) {
      const data = hero.sessionHero || heroSource(hero);
      if (!data) continue;
      const item = el('li');
      item.append(el('strong', ownerName(hero)));
      for (const theme of window.mistGrowth.themes(data)) {
        const weaknesses = window.mistGrowth.tags(theme).filter(tag => tag.weak).map(tag => tag.name);
        const progress = theme.growth.progress ? theme.growth.progress + ' Progresso(s)' : '';
        const milestone = window.mistGrowth.count(theme, 'marco');
        const abandon = window.mistGrowth.count(theme, 'abandono');
        const details = [theme.fields.missao, weaknesses.join(', '), progress,
          milestone >= 2 && 'Marcos ' + milestone + '/3', abandon >= 2 && 'Abandono ' + abandon + '/3'].filter(Boolean);
        if (details.length) item.append(el('p', (theme.fields.titulo || 'Tema') + ' · ' + details.join(' · ')));
      }
      for (const bond of data.supplement?.relationships || []) item.append(el('p', [bond.companion, bond.relationship].filter(Boolean).join(' · ')));
      const promise = Object.keys(data.checks || {}).filter(key => /^promessa_\d+$/.test(key) && data.checks[key]).length;
      if (promise >= 4) item.append(el('p', 'Promessa ' + promise + '/5'));
      list.append(item);
    }
    if (!list.children.length) list.append(el('li', 'Nenhum Herói disponível na cena.'));
    openModal('Ganchos narrativos', list);
  }
  const challengeRoleNames = () => document.getElementById('agressores').contentWindow.mistChallenge?.roles || {};
  const challengeRoles = item => [...new Set(item.sheet.cards.flatMap(card => card.visual?.roles || []))];

  function moduleFor(element, section) {
    const details = el('details', '', 'mist-module');
    details.id = 'scene-element-' + element.id;
    details.dataset.elementId = element.id;
    details.open = folded.get(element.id) ?? !element.collapsed;
    details.ontoggle = () => {
      if (!details.isConnected) return;
      folded.set(element.id, details.open);
      if (element.type === 'theme' && Boolean(element.collapsed) === details.open) {
        element.collapsed = !details.open;
        changed(false);
      }
    };
    const handle = dragModule(element, section, details);
    const summary = el('summary');
    summary.append(handle, el('span', ownerName(element)),
      el('small', isCampaignHero(element) ? 'Herói da campanha · Leitura' : rules.types[element.type]));
    details.append(summary);
    const panel = el('div', '', 'mist-module-body');
    if (element.type === 'theme') {
      details.classList.add('mist-theme-module');
      const card = ui.storyThemeCard(document, scene, element, {
        ownerName: ownerName(rules.owner(scene, element.parentId)), tagActions,
        actions: storyThemeActions(element, section),
        conditionChange() { changed(); return false; },
      });
      panel.append(card);
      ownersDrop(element, card);
      details.append(panel);
      return details;
    }
    if (element.description) panel.append(el('p', element.description, 'mist-description'));
    const parent = element.parentId && rules.owner(scene, element.parentId);
    if (parent) panel.append(el('p', 'Vinculado a ' + ownerName(parent), 'mist-parent'));
    const controls = toolbar();
    if (isCampaignHero(element)) controls.append(button('Ver ficha do jogador', () => perform(async () => {
      if (!campaign?.isActive() || element.campaignHero.campaignId !== campaign.id) {
        throw new Error('Abra a Mesa da campanha para consultar esta ficha.');
      }
      await campaign.viewHero(element.campaignHero.characterId);
    })));
    if (isCampaignHero(element) && campaign?.shared) controls.append(button('Enviar revisão ao jogador', () => perform(async () => {
      const patch = window.MistReview.build(scene, element);
      if (!confirm('Enviar as alterações deste Herói para que seu proprietário possa revisá-las?')) return;
      await campaign.requestHeroReview(element.campaignHero.characterId, patch);
      report('Revisão enviada ao jogador.');
    })));
    else if (isSheet(element)) controls.append(button('Abrir ficha completa', () => viewSheet(element)));
    if (element.type === 'hero' && heroSource(element)) controls.append(button('Carta de Herói', () => {
      const data = isCampaignHero(element) ? element.sessionHero || heroSource(element) : rules.heroSheet(scene, element);
      window.MistHeroCard.open(data, { name:ownerName(element), background:editors.heroBackground() });
    }));
    if (element.type === 'hero' && !isCampaignHero(element)) controls.append(button('Exportar ficha da cena', () =>
      download(rules.heroSheet(scene, element), ownerName(element).replace(/[\\/:*?"<>|]/g, '-') + '.json')));
    if (!isSheet(element)) controls.append(button('Editar', () => addElement(element)));
    if (element.type === 'challenge') {
      controls.append(button('Renomear instância', () => formDialog('Renomear instância', {
        name: { label: 'Nome da instância', required: true },
      }, ({ name }) => { if (name) { element.name = name; changed(); } }, { initial: element })));
      const threats = element.sheet.cards.flatMap(card => (card.visual?.threats || []).map(threat => ({
        ...threat, key: card.id + ':' + threat.id,
        source: card.linked ? element.id : element.groups.find(group => group.key === card.id)?.id || element.id,
      }))).filter(threat => threat.threat || threat.name);
      if (threats.length) controls.append(button('Anunciar Ameaça da carta', () =>
        formDialog('Ameaças da carta', { id: { label: 'Ameaça', choices: threats.map(threat =>
          [threat.key, threat.name || threat.threat]) } }, ({ id }) => {
          const threat = threats.find(record => record.key === id);
          if (!threat) return false;
          window.MistPlayUI.threatEditor(playContext(), { sourceId: threat.source, status: 'anunciada',
            description: threat.threat || threat.name, consequence: (threat.consequences || []).map(item => item.text).filter(Boolean).join('\n') });
          return false;
        }, { buttonLabel: 'Revisar Ameaça' })));
    }
    const index = section.indexOf(element);
    if (index > 0) controls.append(button('Subir', () => moveModule(element, scene.elements.indexOf(section[index - 1]))));
    if (index < section.length - 1) controls.append(button('Descer', () => moveModule(element, scene.elements.indexOf(section[index + 1]))));
    controls.append(button('Remover da cena', () => removeModule(element)));
    panel.append(controls);
    if (element.type === 'hero') {
      const details = heroDetails(element);
      if (details) panel.append(details);
      const story = heroStorySummary(element);
      if (story) panel.append(story);
    }
    if (element.type === 'challenge') {
      const difficulty = Math.max(0, ...element.sheet.cards.map(card => Number(card.visual?.difficulty) || 0));
      const advertised = window.mistPlay.threats(scene).filter(threat =>
        threat.sourceId === element.id && !window.mistPlay.finalThreat(threat.status)).length;
      panel.append(el('p', [...challengeRoles(element).map(role => challengeRoleNames()[role] || role),
        difficulty && 'Dificuldade ' + difficulty, advertised && advertised + ' ameaça(s) pendente(s)'].filter(Boolean).join(' · ')),
      challengeCards(element));
    }
    for (const record of [element, ...(element.groups || [])]) {
      if (element.groups?.length) {
        if (record === element && !element.sheet.cards.some(card => card.linked) && !rules.ownedTags(scene, record.id).length && !record.conditions.length) continue;
        panel.append(el('h4', record === element ? 'Cartas vinculadas' : ownerName(record)));
      }
      const conditions = renderConditions(record);
      if (conditions) {
        if (isCampaignHero(record)) conditions.querySelector('summary').textContent = 'Condições da cena';
        panel.append(conditions);
      }
      if (isCampaignHero(record)) panel.append(el('h4', 'Rótulos da sessão'));
      panel.append(shelf(record));
    }
    details.append(panel);
    return details;
  }

  async function chooseCampaignHeroes() {
    const scope = campaign;
    if (!scope?.isActive()) throw new Error('Entre na conta do narrador para consultar os Heróis.');
    const target = scene;
    const list = el('div', '', 'mist-choice-list');
    const progress = el('p', 'Carregando Heróis da campanha…');
    openModal('Heróis da campanha', progress, list);
    const heroes = await scope.listHeroes();
    if (scope !== campaign || target !== scene || !modal.open || !modal.contains(list)) return;
    campaignHeroes = new Map(heroes.map(hero => [hero.id, hero]));
    const available = heroes.filter(hero => !scene.elements.some(item => item.campaignHero?.characterId === hero.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (!available.length) {
      progress.textContent = heroes.length ? 'Todos os Heróis da campanha já estão na cena.' : 'Nenhum Herói vinculado à campanha.';
      render();
      return;
    }
    const add = entries => {
      if (scope !== campaign || target !== scene || !scope.isActive()) return;
      const added = entries.map(hero => rules.addCampaignHero(scene, scope.id, hero.id));
      modal.close();
      changed();
      if (added.length === 1) scrollToElement(added[0].id);
    };
    list.append(...available.map(hero => button('Adicionar ' + hero.name, () => add([hero]))));
    if (available.length > 1) list.prepend(button('Adicionar todos', () => add(available)));
    progress.textContent = 'As fichas dos jogadores abrem em leitura. Registre as condições desta sessão na Mesa.';
    render();
  }

  async function chooseSheet() {
    const choices = el('div', '', 'mist-choice-list');
    const progress = el('p', 'Carregando biblioteca…');
    const scope = campaign;
    const target = scene;
    const available = entries => scope ? entries.filter(entry => entry.kind === 'agressores') : entries;
    openModal(scope ? 'Adicionar Desafio da biblioteca' : 'Adicionar ficha da biblioteca', progress, choices);
    const subscribe = (entry) => button(entry.name + ' · ' + localTitle[entry.kind] + ' · ' + entry.source, () => perform(async () => {
      const saved = await entry.open();
      if (!modal.open || !modal.contains(choices) || scope !== campaign || target !== scene) return;
      if (!saved?.data) throw new Error('A ficha não está mais disponível.');
      const record = entry.kind === 'herois'
        ? rules.addHero(scene, saved.data, entry.name, entry.key)
        : rules.addChallenge(scene, editors.normalizeChallenge(saved.data), entry.name);
      modal.close();
      changed();
      scrollToElement(record.id);
    }));
    const cloud = window.sheetAccount?.gameChoices().catch(() => []);
    const local = available(await editors.localChoices());
    if (!modal.contains(choices) || !modal.open) return;
    progress.textContent = local.length ? '' : 'Nenhuma ficha salva neste dispositivo.';
    choices.append(...local.map(subscribe));
    if (cloud) {
      const remote = await cloud;
      if (modal.contains(choices) && modal.open) choices.append(...available(remote).map(subscribe));
    }
  }

  function currentSheet(kind) {
    perform(() => {
      const { data, key } = editors.current(kind);
      const name = (kind === 'herois' ? data.fields.nome : data.name)?.trim() || localTitle[kind] + ' sem nome';
      if (kind === 'herois') rules.addHero(scene, data, name, key);
      else rules.addChallenge(scene, editors.normalizeChallenge(data), name);
      changed();
    });
  }

  function actionControls() {
    const controls = toolbar(el('h3', 'Rótulos da ação'));
    const heroes = scene.elements.filter(item => item.type === 'hero');
    const actor = select('Herói da ação', [
      ['', 'Sem Herói selecionado'], ...heroes.map(hero => [hero.id, ownerName(hero)]),
    ], action?.actorId || '');
    actor.disabled = Boolean(action);
    controls.append(actor, button(action ? 'Encerrar ação' : 'Começar ação', () => {
      action = action ? null : { burned: '', invoked: [], actorId: actor.value, power: 0 };
      render();
    }));
    if (action) controls.append(el('output', (action.power > 0 ? '+' : '') + action.power + ' de Poder'));
    return controls;
  }

  function render() {
    refreshHeader();
    nav.replaceChildren(
      campaign ? button('Adicionar Heróis da campanha', () => perform(chooseCampaignHeroes)) :
        button('Adicionar Herói aberto', () => currentSheet('herois')),
      button(campaign ? 'Adicionar Desafio da biblioteca' : 'Adicionar da biblioteca', () => perform(chooseSheet)),
      button('Adicionar Desafio aberto', () => currentSheet('agressores')));
    const sections = [['hero', 'Heróis'], ['scene', 'Cena'], ['challenge', 'Desafios']];
    const layout = toolbar(...[['', 'Tudo'], ...sections].map(([key, label]) => {
      const tab = button(label, () => { sectionFilter = key; render(); });
      tab.setAttribute('aria-pressed', String(sectionFilter === key));
      return tab;
    }));
    layout.setAttribute('aria-label', 'Áreas da Mesa');
    area.replaceChildren(nav, window.MistPlayUI.panel(playContext()), actionControls(), layout);
    area.insertBefore(toolbar(button('Ganchos narrativos', hooks), button('Comitiva', () => window.MistCampaignTools.fellowship(playContext())),
      button('Acampamento e Estadia', () => window.MistCampaignTools.camp(playContext())),
      button('Preparação de aventuras', () => window.MistCampaignTools.openPreparation(playContext()))), layout);
    for (const [key, heading] of sections) {
      const items = scene.elements.filter(item => sectionType(item) === key &&
        (key !== 'challenge' || !roleFilter || challengeRoles(item).includes(roleFilter)));
      const section = el('section', '', 'mist-table-section');
      section.dataset.section = key;
      section.hidden = Boolean(sectionFilter && key !== sectionFilter);
      section.append(el('h3', heading));
      if (key === 'challenge' && scene.elements.some(item => item.type === 'challenge')) {
        const filter = select('Papel dos Desafios', [['', 'Todos os papéis'], ...Object.entries(challengeRoleNames())], roleFilter);
        filter.onchange = () => { roleFilter = filter.value; render(); };
        section.append(field('Papel', filter));
      }
      if (key === 'scene') {
        const target = { ...rules.owner(scene, scene.id), grouped: scene.grouped };
        section.append(toolbar(button('Adicionar elemento', () => addElement('npc')),
          button('Adicionar Tema de História', () => addElement('theme'))), renderConditions(target), shelf(target));
      }
      const panels = el('div', '', 'mist-table-grid');
      panels.append(...items.map(item => moduleFor(item, items)));
      section.append(panels);
      area.append(section);
    }
    const notes = el('section', '', 'mist-table-section');
    const pad = input('Anotações da cena', scene.notes, true);
    pad.oninput = () => { scene.notes = pad.value; changed(false); };
    notes.append(el('h3', 'Anotações'), pad);
    area.append(notes);
    requestAnimationFrame(() => ui.fitStoryTitles(area));
  }

  function printDialog() {
    const selection = el('div', '', 'mist-print-selection');
    const choices = ownerList().filter(item =>
      (item.id === scene.id && (item.conditions.length || rules.ownedTags(scene, item.id).some(rules.active))) ||
      scene.elements.includes(item));
    const options = choices.map(record => {
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      selection.append(field(labelOwner(record), checkbox));
      return { record, checkbox };
    });
    const notes = el('input');
    notes.type = 'checkbox';
    notes.checked = Boolean(scene.notes);
    selection.append(field('Anotações da cena', notes));
    const includeCards = el('input');
    includeCards.type = 'checkbox';
    includeCards.checked = true;
    selection.append(field('Incluir Cartas de Desafio', includeCards));
    const tagChoices = el('details');
    tagChoices.append(el('summary', 'Escolher Cartões de Rótulos'));
    const printedTags = new Set();
    for (const tag of scene.tags.filter(tag => rules.active(tag) && !tag.needsClassification)) {
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      printedTags.add(tag.id);
      checkbox.onchange = () => checkbox.checked ? printedTags.add(tag.id) : printedTags.delete(tag.id);
      tagChoices.append(field(tag.name + ' · ' + ownerName(rules.owner(scene, tag.ownerId)), checkbox));
    }
    if (printedTags.size) selection.append(tagChoices);
    const initial = select('Estado de Desafios', [['current', 'Estado atual'], ['initial', 'Perfil inicial']]);
    const finish = select('Acabamento do PDF', [['compatible', 'Compatível'], ['textured', 'Com texturas']]);
    openModal('Imprimir Mesa de Jogo', selection, field('Estado de Desafios', initial), field('Acabamento do PDF', finish),
      button('Imprimir selecionados', () => perform(() => {
        const selected = options.filter(option => option.checkbox.checked).map(option => option.record);
        if (!selected.length && !notes.checked) throw new Error('Selecione o que deseja imprimir.');
        printSelection(selected, initial.value === 'initial', finish.value, notes.checked, includeCards.checked, printedTags);
      })));
  }
  function printSelection(records, initial, finish, includeNotes, includeCards, printedTags) {
    const win = window.open('', '_blank', 'popup,width=850,height=900');
    if (!win) throw new Error('Permita pop-ups para abrir a impressão.');
    const doc = win.document;
    doc.title = scene.name + ' · Mesa de Jogo';
    doc.documentElement.lang = 'pt-BR';
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = editors.stylesheet();
    const ready = new Promise(resolve => { css.onload = css.onerror = resolve; });
    const layout = doc.createElement('style');
    layout.textContent = `
      @page { size: A4; margin: 10mm; }
      html { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body { margin: 0; color: #3e2b1d; font: 15px Georgia, serif; }
      h1, h2 { break-after: avoid; }
      article { margin: 0 0 7mm; }
      .mist-card { margin: 0 0 3mm; }
      .mist-tag, .mist-card tr { break-inside: avoid; }
      .mist-tag:not(.mist-card) { background: #f5e6ca; }
      img.mist-print-art { width: min(60%, 120mm); max-height: 95mm; object-fit: contain; }
      .mist-print-notes { white-space: pre-wrap; }
      ${finish === 'compatible' ? '.mist-card { background: #f4e7cc!important; }' : ''}
    `;
    doc.head.append(css, layout);
    if (finish === 'textured') {
      doc.documentElement.style.setProperty('--mist-paper', table.style.getPropertyValue('--mist-paper'));
    }
    doc.body.append(ui.node(doc, 'h1', scene.name));
    if (campaign) doc.body.append(ui.node(doc, 'p', campaign.name));
    for (const record of records) {
      const panel = ui.node(doc, 'article');
      if (record.type === 'theme') {
        panel.append(ui.storyThemeCard(doc, scene, record, {
          print: true, ownerName: ownerName(rules.owner(scene, record.parentId)), printedTags,
        }));
        doc.body.append(panel);
        continue;
      }
      panel.append(ui.node(doc, 'h2', record.type === 'scene' ? 'Cena' : ownerName(record)));
      if (record.description) panel.append(ui.node(doc, 'p', record.description));
      if (safeArt(record.art)) {
        const art = ui.node(doc, 'img', '', 'mist-print-art');
        art.src = record.art;
        art.alt = '';
        panel.append(art);
      }
      if (record.type === 'challenge' && includeCards) {
        const cards = challengeCards(record, doc, initial);
        if (finish === 'compatible') {
          const style = doc.createElement('style');
          style.textContent = document.getElementById('pdf-compatible-style').textContent;
          cards.shadowRoot.append(style);
        }
        panel.append(cards);
      }
      for (const item of [record, ...(record.groups || [])]) {
        const original = item === record ? record.profile?.shared : record.profile?.cards.find(card => card.id === item.key)?.own;
        const useInitial = initial && record.type === 'challenge';
        const conditions = record.type === 'hero' && !isCampaignHero(record) ? heroConditionState(record.sheet) : useInitial
          ? (original?.conditions || []).filter(condition => !condition.temporary) : item.conditions;
        if (conditions.some(condition => !condition.removed && rules.tier(useInitial ? condition.initial : condition.marks))) {
          panel.append(ui.trackingCard(doc, item === record ? '' : ownerName(item), conditions, { print: true, initial: useInitial }));
        }
        if (record.type !== 'challenge' || (!includeCards && !initial)) {
          for (const tag of rules.ownedTags(scene, item.id).filter(tag => printedTags.has(tag.id) &&
            !records.some(record => record.type === 'theme' && record.anchorId === tag.id))) {
            panel.append(ui.tagCard(doc, tag));
          }
        }
      }
      for (const limit of record.limits || []) {
        panel.append(ui.node(doc, 'p', limit.name + ' · ' + limit.value + (limit.description ? ' · ' + limit.description : '')));
      }
      doc.body.append(panel);
    }
    if (includeNotes) doc.body.append(ui.node(doc, 'h2', 'Anotações'), ui.node(doc, 'p', scene.notes, 'mist-print-notes'));
    const cards = [...doc.querySelectorAll('.mist-challenge-cards')];
    const images = [...doc.images, ...cards.flatMap(card => [...card.shadowRoot.querySelectorAll('img')])];
    Promise.race([
      Promise.allSettled([ready, doc.fonts.ready, ...images.map(image => image.decode())]),
      new Promise(resolve => setTimeout(resolve, 5000)),
    ]).then(() => {
      if (win.closed) return;
      if (images.some(image => !image.complete || !image.naturalWidth) &&
          !win.confirm('Uma ou mais imagens não carregaram. Continuar a impressão?')) return;
      const api = document.getElementById('agressores').contentWindow.mistChallenge;
      for (const card of cards) api.fit(card.shadowRoot);
      win.focus();
      win.print();
    });
  }

  async function openTable(scope = null) {
    const version = ++openingVersion;
    if (scope && !scope.isActive()) throw new Error('Entre na conta do narrador para abrir esta Mesa.');
    const sameScope = started && scope?.id === campaign?.id && scope?.owner === campaign?.owner &&
      scope?.shared?.id === campaign?.shared?.id;
    if (!sameScope) {
      if (scope?.shared) {
        const last = await scope.shared.read();
        if (!await switchScene(last ? rules.importScene(last.scene) : rules.newScene(), last?.revision ?? 0, scope, [], version)) return false;
        if (last?.pending) {
          changeCount++;
          dirty = true;
          report(last.recovered ? 'Revisão recuperada de outra janela. Confira a cena e use Salvar cena para enviar.' :
            'Há uma revisão pendente neste dispositivo.');
          if (navigator.onLine && !last.recovered) save().catch(() => {});
        }
      } else {
        const stored = (await savedScenes()).filter(record => matchesCampaign(record, scope))
          .sort((a, b) => b.savedAt - a.savedAt);
        if (version !== openingVersion) return false;
        let lastId;
        try { lastId = localStorage.getItem(lastSceneKey(scope)); } catch {}
        const last = stored.find(record => record.id === lastId) || stored[0];
        const next = last ? rules.importScene(await window.MistAssets.unpack(last)) : rules.newScene();
        if (!await switchScene(next, last?.revision ?? 0, scope, stored, version)) return false;
      }
    } else {
      campaign = scope;
      render();
    }
    started = true;
    const hero = document.getElementById('herois').contentDocument;
    const paper = hero?.defaultView?.getComputedStyle(hero.documentElement).getPropertyValue('--paper');
    if (paper) table.style.setProperty('--mist-paper', paper);
    if (!table.open) table.showModal();
    if (scope && scene.elements.some(isCampaignHero)) {
      void scope.listHeroes().then(heroes => {
        if (campaign !== scope || !scope.isActive() || !table.open) return;
        campaignHeroes = new Map(heroes.map(hero => [hero.id, hero]));
        render();
      }).catch(() => {
        if (campaign === scope && table.open) report('Não foi possível atualizar os Heróis da campanha.', true);
      });
    }
    return true;
  }

  window.mistTable = Object.freeze({
    openCampaign: openTable,
    async flushScene() {
      await saver;
      if (dirty) await save();
    },
    assetOwner: () => campaign?.owner || '',
    async artRecords(owner) {
      return (await savedScenes())
        .filter(entry => !entry.campaignScope || entry.campaignScope.owner === owner)
        .map(entry => ({ name: entry.name, data: entry }));
    },
    updateLocalHeroStory(key, data) {
      const hero = scene.elements.find(item => personalHero(item) && item.libraryKey === key);
      if (!hero) return;
      hero.storyEdited = true;
      rules.replaceHeroStory(scene, hero, data);
      observedStories.set(hero.id, storyValue(hero));
      changed();
    },
    readLocalHeroStory(key) {
      const hero = scene.elements.find(item => personalHero(item) && item.libraryKey === key && item.storyEdited);
      if (hero) return JSON.parse(storyValue(hero));
    },
    async transferHeroTheme(data, localId, themeId) {
      const key = localId ? 'device:herois:' + localId : data.story?.ownerId;
      if (!key || !await openTable()) return false;
      const hero = rules.addHero(scene, data, data.fields?.nome || 'Herói', key);
      rules.replaceHeroStory(scene, hero, data);
      const theme = rules.themesFor(scene, hero.id).find(item => item.id === themeId);
      if (!theme) return false;
      changed();
      transferStoryTheme(theme);
      return true;
    },
  });
  document.getElementById('open-mist-table').onclick = () => perform(() => openTable());
  document.addEventListener('game-accountchange', () => {
    if (!campaign) return;
    openingVersion++;
    campaignHeroes.clear();
    if (modal.open) modal.close();
    if (viewer.open) viewer.close();
    if (table.open) table.close();
    header.replaceChildren();
    area.replaceChildren();
    report('');
  });
})();
