(() => {
  'use strict';

  const list = value => Array.isArray(value) ? value : [];
  const text = value => typeof value === 'string' ? value : '';
  const id = () => globalThis.crypto?.randomUUID?.() ?? 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const validId = value => typeof value === 'string' && /^[\w-]{1,180}$/.test(value);
  const tiers = [1, 2, 3, 4, 5, 6];
  const validTier = value => tiers.includes(Number(value));
  const marks = values => tiers.filter(value => list(values).some(mark => Number(mark) === value));
  const tier = values => marks(values).at(-1) || 0;
  function apply(values, incoming) {
    const current = marks(values);
    if (!validTier(incoming)) return current;
    const next = tiers.find(value => value >= Number(incoming) && !current.includes(value));
    return next ? marks([...current, next]) : current;
  }
  const reduce = (values, amount) => validTier(amount)
    ? marks(marks(values).map(value => value - Number(amount))) : marks(values);
  function condition(data = {}) {
    return { ...data, id: validId(data.id) ? data.id : id(), name: text(data.name),
      initial: marks(data.initial), marks: marks(data.marks), temporary: Boolean(data.temporary) };
  }

  const types = {
    hero: 'Herói', challenge: 'Desafio', ally: 'Aliado', npc: 'PNJ', object: 'Objeto',
    environment: 'Ambiente', creature: 'Criatura', construction: 'Construção', ritual: 'Ritual',
    scene: 'Cena', theme: 'Tema de História', unclassified: 'Propriedade a classificar',
  };
  const active = tag => tag.state === 'active';
  function storyTag(data, owner) {
    const state = ['active', 'scratched', 'expired'].includes(data.state) ? data.state :
      (data.expired ? 'expired' : data.burned ? 'scratched' : 'active');
    return { ...data, id: validId(data.id) ? data.id : id(), name: text(data.name ?? data.text),
      description: text(data.description), ownerType: owner.type, ownerId: owner.id,
      sceneId: owner.sceneId || '', singleUse: Boolean(data.singleUse), consumable: Boolean(data.consumable),
      hindering: Boolean(data.hindering || data.type === 'weak'), state, source: text(data.source),
      expiration: text(data.expiration), storyThemeId: text(data.storyThemeId) };
  }

  // The fixed sheet slots are a projection. Their keys remain readable by older editors.
  function readBackpack(data, ownerId) {
    const owner = { id: ownerId, type: 'hero' };
    if (data.story?.version === 1 && Array.isArray(data.story.tags)) {
      return data.story.tags.map(tag => storyTag(tag, {
        ...owner, type: tag.ownerType === 'unclassified' ? 'unclassified' : 'hero',
      }));
    }
    const fields = data.fields || {}, checks = data.checks || {};
    const fromSlot = key => ({
      id: ownerId + '-' + key, name: text(fields[key]), slot: key,
      owned: checks[key + '_owned'] === true, burned: checks[key + '_burn'] === true,
    });
    const keys = Array.from({ length: 20 }, (_, index) => 'mochila_' + (index + 1));
    const historyKeys = Object.keys(fields).filter(key => /^historia_\d+$/.test(key));
    const legacy = [...keys, ...new Set(historyKeys)].map(fromSlot)
      .filter(entry => entry.name.trim() || entry.owned || entry.burned);
    const extra = list(data.supplement?.backpack).filter(entry => entry && typeof entry === 'object')
      .map((entry, index) => ({ id: ownerId + '-extra-' + index, ...entry }));
    const standalone = list(data.storyTags).filter(entry => entry && typeof entry === 'object')
      .map((entry, index) => ({
        id: ownerId + '-story-' + index, ...entry,
        ownerType: entry.ownerType || (entry.ownerId === ownerId ? 'hero' : 'unclassified'),
      }));
    const records = new Map();
    for (const entry of [...legacy, ...extra, ...standalone]) {
      const type = entry.ownerType && entry.ownerType !== 'hero' ? 'unclassified' : 'hero';
      const original = type === 'unclassified' ? {
        legacyOwnerType: entry.ownerType, legacyOwnerId: text(entry.ownerId),
      } : {};
      records.set(entry.id, storyTag({ ...records.get(entry.id), ...entry, ...original }, { ...owner, type }));
    }
    return [...records.values()];
  }

  function writeBackpack(data, ownerId, tags, themes = []) {
    data.story = { version: 1, ownerId, tags: tags.map(tag => storyTag(tag, {
      type: tag.ownerType === 'unclassified' ? 'unclassified' : 'hero', id: ownerId,
    })), themes };
    const projected = new Map(data.story.tags.map(tag => [tag.id, tag]));
    data.fields ||= {};
    data.checks ||= {};
    for (const key of Object.keys(data.fields)) {
      if (/^(mochila|historia)_\d+$/.test(key)) delete data.fields[key];
    }
    for (const key of Object.keys(data.checks)) {
      if (/^(mochila|historia)_\d+_(burn|owned)$/.test(key)) delete data.checks[key];
    }
    const slots = Array.from({ length: 10 }, (_, index) => 'mochila_' + (index + 1));
    const used = new Set();
    const entries = tags.filter(tag => tag.ownerType === 'hero');
    for (const tag of entries) {
      if (slots.includes(tag.slot) && !used.has(tag.slot)) used.add(tag.slot);
    }
    const occupied = new Set();
    const overflow = [];
    for (const tag of entries) {
      // Preserve original crossed-out records in the JSON; advance active entries to free slots.
      const legacy = { ...tag, burned: !active(tag) };
      const fixed = slots.includes(tag.slot) && !occupied.has(tag.slot);
      const slot = fixed ? tag.slot : !tag.slot && active(tag) ? slots.find(key => !used.has(key) && !occupied.has(key)) : null;
      if (slot) {
        occupied.add(slot);
        projected.get(tag.id).slot = slot;
        data.fields[slot] = tag.name;
        data.checks[slot + '_owned'] = Boolean(tag.owned);
        data.checks[slot + '_burn'] = legacy.burned;
      } else if (active(tag) || tag.slot || tag.owned) overflow.push(legacy);
    }
    if (overflow.length || data.supplement) {
      data.supplement ||= {};
      if (overflow.length) data.supplement.backpack = overflow;
      else delete data.supplement.backpack;
    }
    return data;
  }

  function owner(scene, ownerId) {
    if (ownerId === scene.id) return { id: scene.id, type: 'scene', name: scene.name, conditions: scene.conditions };
    return scene.elements.find(element => element.id === ownerId) ||
      scene.elements.flatMap(element => list(element.groups)).find(group => group.id === ownerId);
  }

  const ownedTags = (scene, ownerId) => scene.tags.filter(tag => tag.ownerId === ownerId);
  const themeTitle = (scene, theme) => scene.tags.find(tag => tag.id === theme.anchorId);
  const themeConditions = (scene, theme) => owner(scene, theme.conditionOwnerId)?.conditions || theme.conditions;

  function createStoryTheme(scene, parentId, values = {}, anchor) {
    const parent = owner(scene, parentId);
    const name = text(values.name || anchor?.name).trim();
    if (!parent || !name || (anchor && (!scene.tags.includes(anchor) || !active(anchor) || anchor.storyThemeId))) {
      throw new Error('Escolha um proprietário e um rótulo principal disponível.');
    }
    if (anchor && anchor.ownerId !== parent.id) throw new Error('O rótulo principal pertence a outro elemento.');
    const theme = { ...values, id: id(), name, type: 'theme', parentId, conditions: [], limits: [] };
    const title = anchor || storyTag({ name, owned: true }, { ...parent, sceneId: scene.id });
    title.name = name;
    title.storyThemeId = theme.id;
    theme.anchorId = title.id;
    if (!anchor) scene.tags.push(title);
    scene.elements.push(theme);
    return theme;
  }

  function transferTheme(scene, theme, destinationId) {
    const title = themeTitle(scene, theme);
    if (!title || theme.type !== 'theme') throw new Error('O tema não tem rótulo principal.');
    transfer(scene, title, destinationId);
  }

  function retireTheme(scene, theme, destinations = {}) {
    const tags = ownedTags(scene, theme.id);
    const targetIds = tags.filter(tag => active(tag) && destinations[tag.id]).map(tag => destinations[tag.id]);
    const descendants = targetIds.some(id => {
      for (let record = owner(scene, id); record; record = owner(scene, record.parentId)) {
        if (record.id === theme.id) return true;
      }
      return !owner(scene, id);
    });
    if (descendants) throw new Error('Escolha um destino fora do tema que será removido.');
    for (const tag of tags.filter(tag => active(tag) && destinations[tag.id])) transfer(scene, tag, destinations[tag.id]);
    const title = themeTitle(scene, theme);
    if (title && active(title)) title.state = 'scratched';
    if (title) title.storyThemeId = '';
    for (const child of scene.elements.filter(record => record.parentId === theme.id)) {
      child.parentId = theme.parentId;
      const childTitle = child.type === 'theme' && themeTitle(scene, child);
      const parent = owner(scene, child.parentId);
      if (childTitle && parent) Object.assign(childTitle, { ownerId: parent.id, ownerType: parent.type });
    }
    scene.tags = scene.tags.filter(tag => tag.ownerId !== theme.id);
    for (const tag of scene.tags) if (tag.storyThemeId === theme.id) tag.storyThemeId = '';
    scene.elements = scene.elements.filter(record => record !== theme);
  }

  function transfer(scene, tag, destinationId) {
    const destination = owner(scene, destinationId);
    if (!destination || !active(tag) || !scene.tags.includes(tag)) throw new Error('Transferência indisponível.');
    const theme = tag.storyThemeId && owner(scene, tag.storyThemeId);
    if (theme?.anchorId === tag.id) {
      for (let target = destination; target; target = owner(scene, target.parentId)) {
        if (target.id === theme.id) throw new Error('O rótulo principal não pode pertencer ao próprio tema.');
      }
    }
    if (tag.ownerId !== destinationId) {
      Object.assign(tag, { ownerId: destinationId, ownerType: destination.type, sceneId: scene.id });
      delete tag.needsClassification;
      delete tag.slot;
      if (tag.storyThemeId) {
        if (theme?.anchorId === tag.id) theme.parentId = destinationId;
      }
      if (destination.type === 'theme' && theme?.anchorId !== tag.id) tag.storyThemeId = destination.id;
      else if (theme?.anchorId !== tag.id) tag.storyThemeId = '';
    }
    return tag;
  }

  function useTag(tag, { use, actorId, action, scene } = {}) {
    if (!active(tag) || tag.needsClassification || tag.ownerType === 'unclassified') {
      throw new Error('Este rótulo está indisponível.');
    }
    if (scene && tag.ownerType === 'theme') {
      for (let holder = owner(scene, tag.ownerId); holder?.type === 'theme'; holder = owner(scene, holder.parentId)) {
        if (!active(themeTitle(scene, holder) || {})) throw new Error('Resolva o destino do Tema de História antes de invocar seus rótulos.');
      }
    }
    if (use === 'burn') {
      if (tag.singleUse || !heroOwnsTag(tag, actorId, scene) || !action || action.burned || action.invoked.includes(tag.id)) {
        throw new Error('A queima exige um rótulo pessoal, de uso repetido, diretamente útil e uma ação sem outra queima.');
      }
      action.burned = tag.id;
      action.invoked.push(tag.id);
      tag.state = 'scratched';
      return 3;
    }
    if (use !== 'help' && use !== 'hinder') return 0;
    if (action?.invoked.includes(tag.id)) throw new Error('Este rótulo já foi invocado nesta ação.');
    action?.invoked.push(tag.id);
    if (tag.singleUse) tag.state = 'scratched';
    return use === 'help' ? 1 : -1;
  }

  function heroOwnsTag(tag, actorId, scene) {
    if (tag.ownerType === 'hero') return tag.ownerId === actorId;
    if (!scene || tag.ownerType !== 'theme') return false;
    let parent = owner(scene, tag.ownerId);
    while (parent?.type === 'theme') parent = owner(scene, parent.parentId);
    return parent?.type === 'hero' && parent.id === actorId;
  }

  const scenesFormat = 'legend-in-the-mist/scene';
  const newScene = (name = 'Cena sem nome') => ({
    type: scenesFormat, version: 1, id: id(), name, notes: '', elements: [], tags: [], conditions: [],
  });

  function importScene(data) {
    if (data?.type !== scenesFormat || data.version !== 1 || !validId(data.id) ||
        !Array.isArray(data.elements) || !Array.isArray(data.tags)) throw new Error('Arquivo de cena incompatível.');
    const scene = structuredClone(data);
    scene.name = text(scene.name).trim() || 'Cena sem nome';
    scene.notes = text(scene.notes);
    scene.conditions = list(scene.conditions).map(condition);
    const ids = new Set([scene.id]);
    const campaignHeroes = new Set();
    const unique = value => {
      if (!validId(value) || ids.has(value)) throw new Error('A cena contém identificadores inválidos ou repetidos.');
      ids.add(value);
    };
    for (const element of scene.elements) {
      unique(element?.id);
      if (!Object.hasOwn(types, element.type) || element.type === 'scene') throw new Error('Tipo de elemento inválido.');
      if (element.type === 'hero' && element.campaignHero) {
        const { campaignId, characterId } = element.campaignHero;
        if (!validId(campaignId) || !validId(characterId) || campaignHeroes.has(campaignId + ':' + characterId)) {
          throw new Error('A cena contém um vínculo de Herói inválido ou repetido.');
        }
        campaignHeroes.add(campaignId + ':' + characterId);
        element.campaignHero = { campaignId, characterId };
        delete element.sheet;
        delete element.name;
        delete element.libraryKey;
      } else if (element.type === 'hero' && !element.sheet?.fields) throw new Error('A cena contém um Herói inválido.');
      if (element.type === 'challenge' && (!element.sheet?.shared || !element.sheet?.cards?.length ||
          !element.profile?.shared || !Array.isArray(element.groups))) throw new Error('A cena contém um Desafio inválido.');
      element.name = text(element.name);
      element.conditions = list(element.conditions).map(condition);
      element.groups = list(element.groups);
      for (const group of element.groups) {
        unique(group?.id);
        group.type = 'challenge';
        group.name = text(group.name);
        group.conditions = list(group.conditions).map(condition);
      }
    }
    scene.tags = scene.tags.map(tag => {
      unique(tag?.id);
      const location = owner(scene, tag.ownerId);
      if (!location) throw new Error('A cena contém um rótulo sem proprietário válido.');
      return storyTag(tag, { id: location.id, type: location.type, sceneId: scene.id });
    });
    normalizeThemes(scene);
    for (const element of scene.elements) {
      if (element.parentId && !owner(scene, element.parentId)) throw new Error('A cena contém um vínculo inválido.');
      if (element.anchorId && !scene.tags.some(tag => tag.id === element.anchorId)) throw new Error('A cena contém um tema sem rótulo principal.');
    }
    for (const element of scene.elements) {
      const parents = new Set([element.id]);
      for (let linked = owner(scene, element.parentId); linked; linked = owner(scene, linked.parentId)) {
        if (parents.has(linked.id)) throw new Error('A cena contém um ciclo de elementos vinculados.');
        parents.add(linked.id);
      }
    }
    if (scene.tags.some(tag => tag.storyThemeId && owner(scene, tag.storyThemeId)?.type !== 'theme')) {
      throw new Error('A cena contém um rótulo vinculado a um tema ausente.');
    }
    return scene;
  }

  function forkScene(scene, name = scene.name) {
    const next = structuredClone(scene);
    const previousId = next.id;
    next.id = id();
    next.name = name;
    delete next.revision;
    delete next.savedAt;
    delete next.campaignScope;
    for (const tag of next.tags) {
      if (tag.ownerId === previousId) tag.ownerId = next.id;
      tag.sceneId = next.id;
    }
    for (const element of next.elements) if (element.parentId === previousId) element.parentId = next.id;
    for (const threat of next.narrative?.threats || []) {
      if (threat.sourceId === previousId) threat.sourceId = next.id;
      threat.targets = list(threat.targets).map(target => target === previousId ? next.id : target);
      for (const effect of list(threat.effects)) if (effect.owner === previousId) effect.owner = next.id;
    }
    return next;
  }

  function addHero(scene, data, name, libraryKey = '') {
    const source = validId(data.story?.ownerId) ? data.story.ownerId : '';
    const existing = scene.elements.find(element =>
      (libraryKey && element.libraryKey === libraryKey) || (source && element.storyOwnerId === source));
    if (existing) return existing;
    const identity = id();
    const hero = { id: identity, type: 'hero', name, sheet: structuredClone(data), libraryKey, storyOwnerId: source, conditions: [] };
    scene.elements.push(hero);
    restoreHeroThemes(scene, hero, data);
    delete hero.sheet.story;
    return hero;
  }

  function normalizeThemes(scene) {
    const tags = new Set(scene.tags.map(tag => tag.id));
    const anchors = new Set();
    for (const theme of scene.elements.filter(item => item.type === 'theme')) {
      const parent = owner(scene, theme.parentId || scene.id);
      if (!parent) continue;
      theme.parentId = parent.id;
      theme.conditions = list(theme.conditions).map(condition);
      theme.limits = list(theme.limits);
      const title = themeTitle(scene, theme);
      if (!title && !theme.anchorId) {
        const legacyId = 'title-' + theme.id;
        const tag = storyTag({ id: validId(legacyId) && !tags.has(legacyId) ? legacyId : id(), name: theme.name || 'Tema de História',
          storyThemeId: theme.id, owned: true }, { ...parent, sceneId: scene.id });
        scene.tags.push(tag);
        tags.add(tag.id);
        theme.anchorId = tag.id;
      } else if (title) {
        if (anchors.has(title.id)) throw new Error('O mesmo rótulo principal está vinculado a dois temas.');
        anchors.add(title.id);
        title.storyThemeId = theme.id;
      }
      const linkedConditions = owner(scene, theme.conditionOwnerId);
      if (theme.conditionOwnerId && (!validId(theme.conditionOwnerId) || (linkedConditions && linkedConditions.type !== 'challenge'))) {
        delete theme.conditionOwnerId;
      }
    }
  }

  function restoreHeroThemes(scene, hero, data) {
    const saved = data.story?.ownerId || hero.id;
    const themes = list(data.story?.themes).filter(theme => theme && typeof theme === 'object' && !Array.isArray(theme));
    const themeIds = new Map(themes.map(theme => [theme.id, validId(theme.id) && !owner(scene, theme.id) ? theme.id : id()]));
    const existingIds = new Set(scene.tags.map(tag => tag.id));
    const tagIds = new Map();
    for (const record of [...readBackpack(data, saved), ...themes.flatMap(theme => list(theme.tags)
      .filter(tag => tag && typeof tag === 'object').map(tag => ({ ...tag, ownerId: theme.id })))]) {
      const ownerId = themeIds.get(record.ownerId) || hero.id;
      const recordId = existingIds.has(record.id) ? id() : record.id;
      existingIds.add(recordId);
      tagIds.set(record.id, recordId);
      const tag = storyTag({ ...record, id: recordId, storyThemeId: themeIds.get(record.storyThemeId) || '' },
        { type: ownerId === hero.id ? 'hero' : 'theme', id: ownerId, sceneId: scene.id });
      if (record.ownerType === 'unclassified') tag.needsClassification = true;
      scene.tags.push(tag);
    }
    for (const record of themes) {
      const { tags, ...theme } = record;
      scene.elements.push({ ...theme, id: themeIds.get(theme.id), type: 'theme', parentId: themeIds.get(theme.parentId) || hero.id,
        anchorId: tagIds.get(theme.anchorId) || '' });
    }
    normalizeThemes(scene);
  }

  function heroStoryGraph(data, ownerId, name = '') {
    const scene = newScene();
    const hero = { id: ownerId, type: 'hero', name, sheet: data };
    scene.elements.push(hero);
    restoreHeroThemes(scene, hero, data);
    return { scene, hero };
  }

  function replaceHeroStory(scene, hero, data) {
    const before = themesFor(scene, hero.id);
    const owners = new Set([hero.id, ...before.map(theme => theme.id)]);
    const stage = { ...scene, tags: scene.tags.filter(tag => !owners.has(tag.ownerId)),
      elements: scene.elements.filter(element => !before.includes(element)) };
    restoreHeroThemes(stage, hero, data);
    for (const theme of themesFor(stage, hero.id)) {
      const linked = owner(stage, theme.conditionOwnerId);
      if (linked?.type === 'challenge' && theme.conditions) linked.conditions = theme.conditions;
    }
    scene.tags = stage.tags;
    scene.elements = stage.elements;
  }

  function addCampaignHero(scene, campaignId, characterId) {
    if (!validId(campaignId) || !validId(characterId)) throw new Error('Vínculo de Herói inválido.');
    const existing = scene.elements.find(element =>
      element.campaignHero?.campaignId === campaignId && element.campaignHero.characterId === characterId);
    if (existing) return existing;
    const hero = { id: id(), type: 'hero', campaignHero: { campaignId, characterId }, conditions: [] };
    scene.elements.push(hero);
    return hero;
  }

  function themesFor(scene, parentId) {
    return scene.elements.filter(theme => {
      if (theme.type !== 'theme') return false;
      const seen = new Set([theme.id]);
      for (let parent = owner(scene, theme.parentId); parent && !seen.has(parent.id); parent = owner(scene, parent.parentId)) {
        if (parent.id === parentId) return true;
        seen.add(parent.id);
      }
      return false;
    });
  }

  function heroSheet(scene, hero) {
    const tags = ownedTags(scene, hero.id).map(tag => tag.needsClassification ? { ...tag, ownerType: 'unclassified' } : tag);
    const themes = themesFor(scene, hero.id)
      .map(theme => ({ ...theme, name: themeTitle(scene, theme)?.name || theme.name,
        conditions: themeConditions(scene, theme), tags: ownedTags(scene, theme.id).map(tag => ({ ...tag, sceneId: '' })) }));
    return writeBackpack(structuredClone(hero.sheet), hero.id, tags, themes);
  }

  function addChallenge(scene, profile, name) {
    const element = {
      id: id(), type: 'challenge', name, profile: structuredClone(profile), sheet: structuredClone(profile),
      conditions: [], groups: [],
    };
    const groups = [
      { key: 'shared', data: profile.shared, target: element },
      ...profile.cards.filter(card => !card.linked).map(card => ({
        key: card.id, data: card.own, target: { id: id(), type: 'challenge', name: card.own.name || card.label || name },
      })),
    ];
    element.groups = groups.slice(1).map(({ key, target }) => ({ key, ...target }));
    for (const { key, data, target } of groups) {
      const group = key === 'shared' ? element : element.groups.find(group => group.key === key);
      group.conditions = list(data.conditions).filter(record => !record.temporary).map(record => condition({
        ...record, marks: record.initial, removed: false,
      }));
      for (const record of list(data.tags)) {
        if (!text(record.text ?? record.name).trim()) continue;
        const tag = storyTag({ ...record, id: id(), profileTagId: record.id, state: 'active', origin: 'profile' },
          { id: target.id, type: 'challenge', sceneId: scene.id });
        scene.tags.push(tag);
      }
    }
    scene.elements.push(element);
    return element;
  }

  function initialChallenge(profile) {
    const result = structuredClone(profile);
    for (const data of [result.shared, ...result.cards.filter(card => !card.linked).map(card => card.own)]) {
      data.conditions = list(data.conditions).filter(record => !record.temporary)
        .map(record => ({ ...record, removed: false, marks: marks(record.initial) }));
      data.tags = list(data.tags).map(tag => ({ ...tag, burned: false, state: 'active' }));
      data.session = { notes: '', tags: [] };
      data.limits?.forEach(limit => delete limit.progress);
      data.progress?.forEach(item => { item.current = 0; });
    }
    return result;
  }

  function challengeSheet(scene, element, initial = false) {
    if (initial) return initialChallenge(element.profile);
    const result = structuredClone(element.sheet);
    const applyGroup = (data, group) => {
      data.conditions = group.conditions.filter(record => !record.removed);
      data.tags = ownedTags(scene, group.id).filter(active).map(tag => ({
        ...tag, text: tag.name, type: tag.hindering ? 'weak' : 'story', burned: false,
      }));
      data.session = { ...data.session, tags: [] };
    };
    applyGroup(result.shared, element);
    for (const card of result.cards.filter(card => !card.linked)) {
      applyGroup(card.own, element.groups.find(group => group.key === card.id));
    }
    return result;
  }

  globalThis.mistRules = Object.freeze({
    id, validId, types, tiers, validTier, marks, tier, apply, reduce, condition, storyTag,
    active, readBackpack, writeBackpack, owner, ownedTags, transfer, useTag, newScene, importScene, forkScene,
    addHero, addCampaignHero, heroSheet, addChallenge, challengeSheet, initialChallenge,
    themeTitle, themeConditions, createStoryTheme, transferTheme, retireTheme, themesFor, heroStoryGraph, replaceHeroStory, heroOwnsTag,
  });
})();
