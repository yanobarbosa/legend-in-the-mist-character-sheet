(() => {
  const rules = globalThis.mistRules;
  const growth = globalThis.mistGrowth;
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const list = value => Array.isArray(value) ? value : [];
  const modes = ['simples', 'rapida', 'detalhada', 'reacao'];
  const phases = ['estabelecer', 'acao', 'consequencias'];
  const threatStates = ['preparada', 'anunciada', 'pendente', 'evitada', 'adiada', 'modificada', 'concretizada', 'cancelada'];
  const finalThreat = value => ['evitada', 'concretizada', 'cancelada'].includes(value);
  const frame = scene => scene.narrative || { phase: 'estabelecer', stakes: '', description: '', spotlight: '', threats: [], events: [] };
  const editFrame = scene => scene.narrative ||= frame(scene);
  const events = scene => list(frame(scene).events);
  const threats = scene => list(frame(scene).threats);
  const heroData = (scene, actor, published) => {
    const hero = rules.owner(scene, actor);
    return hero?.type === 'hero' ? hero.sessionHero || hero.sheet || published : null;
  };
  function permanentTags(scene, actor, published) {
    const sheet = heroData(scene, actor, published);
    if (!sheet) return [];
    const themes = growth.themes(sheet).flatMap(theme => growth.tags(theme).filter(tag => !tag.burned).map(tag => ({
      id: 'theme:' + theme.id + ':' + tag.key, source: 'theme', theme: theme.id, key: tag.key,
      name: tag.name, origin: theme.fields.titulo || 'Tema ' + theme.id, weak: tag.weak, canBurn: !tag.weak,
    })));
    const bonds = list(sheet.supplement?.relationships).filter(entry => entry.relationship && !entry.used).map(entry => ({
      id: 'bond:' + entry.id, source: 'bond', key: entry.id, name: entry.relationship,
      origin: entry.companion || 'Comitiva', canBurn: false,
    }));
    const party = frame(scene).fellowship;
    const sharedTheme = party?.sheet && growth.themes(party.sheet)[0];
    const shared = sharedTheme ? growth.tags(sharedTheme).filter(tag => !tag.burned).map(tag => ({
      id: 'fellowship:' + tag.key, source: 'fellowship', theme: sharedTheme.id, key: tag.key,
      weak: tag.weak, name: tag.name, origin: party.name, canBurn: false,
    })) : [];
    return [...themes, ...bonds, ...shared];
  }
  function baseConditions(scene, actor, published) {
    const sheet = heroData(scene, actor, published);
    return Object.entries(sheet?.fields || {}).filter(([key, name]) => /^condicao_\d+$/.test(key) && name)
      .map(([key, name]) => ({ id: 'sheet:' + key, name, marks: rules.tiers.filter(index => sheet.checks?.[key + '_' + index]) }))
      .filter(record => rules.tier(record.marks) && !rules.owner(scene, actor).conditions.some(item => item.name === record.name));
  }
  function sessionHero(sheet) {
    const fields = Object.fromEntries(Object.entries(sheet.fields || {}).filter(([key]) => /^(tema_|condicao_)/.test(key)));
    const checks = Object.fromEntries(Object.entries(sheet.checks || {}).filter(([key]) => /^(tema_|condicao_|promessa_)/.test(key)));
    return structuredClone({ fields, checks, virtues: sheet.virtues, extraThemes: sheet.extraThemes,
      development: sheet.development, supplement: { relationships: sheet.supplement?.relationships } });
  }
  function prepareCampaignHero(hero, published) {
    if (!hero?.campaignHero || hero.sessionHero) return;
    if (!published) throw new Error('A ficha publicada do Herói está indisponível.');
    hero.sessionHero = sessionHero(published);
    hero.sessionHeroBase = structuredClone(hero.sessionHero);
  }

  function calculate(tags = [], conditions = [], virtue = 0, special = 0) {
    if (![-6, -3, 0, 3, 6].includes(virtue) || !Number.isInteger(special)) throw new Error('Modificador inválido.');
    const tagsSeen = new Set();
    let useful = 0, hindering = 0, burned = 0;
    for (const tag of tags) {
      if (tagsSeen.has(tag.id)) throw new Error('O mesmo rótulo já foi selecionado.');
      tagsSeen.add(tag.id);
      if (tag.use === 'help') useful++;
      else if (tag.use === 'hinder') hindering++;
      else if (tag.use === 'burn' && !burned && tag.canBurn) burned = 3;
      else throw new Error('A queima exige um único rótulo diretamente útil e elegível.');
    }
    const conditionKeys = new Set();
    let favorable = 0, adverse = 0;
    for (const record of conditions) {
      if (conditionKeys.has(record.id)) throw new Error('A mesma Condição já foi selecionada.');
      conditionKeys.add(record.id);
      if (!rules.validTier(record.tier)) throw new Error('Qualificador inválido.');
      if (record.use === 'help') favorable = Math.max(favorable, record.tier);
      else if (record.use === 'hinder') adverse = Math.max(adverse, record.tier);
      else throw new Error('Indique como a Condição afeta a ação.');
    }
    return { useful, hindering, burned, favorable, adverse, virtue, special,
      power: useful - hindering + burned + favorable - adverse + virtue + special };
  }

  function rollDice() {
    const dice = [];
    const byte = new Uint8Array(1);
    while (dice.length < 2) {
      crypto.getRandomValues(byte);
      if (byte[0] < 252) dice.push(byte[0] % 6 + 1);
    }
    return dice;
  }

  function resolveRoll(dice, power) {
    if (dice.length !== 2 || !dice.every(value => Number.isInteger(value) && rules.validTier(value)) ||
        !Number.isInteger(power)) throw new Error('Informe dois dados válidos, de 1 a 6.');
    const total = dice[0] + dice[1] + power;
    const double = dice[0] === dice[1] && [1, 6].includes(dice[0]) ? dice[0] : 0;
    const outcome = double === 1 ? 'failure' : double === 6 ? 'clean' : total >= 10 ? 'clean' : total >= 7 ? 'cost' : 'failure';
    return { dice: [...dice], power, total, double, outcome };
  }

  function budget(mode, outcome, power, granted = 0) {
    if (mode === 'simples') return Math.max(0, Number.isInteger(granted) ? granted : 0);
    if (outcome === 'failure') return 0;
    if (mode === 'detalhada') return Math.max(1, power);
    if (mode === 'reacao') return outcome === 'clean' ? Math.max(2, power + 1) : Math.max(1, power);
    return 0;
  }

  const effectNames = {
    tag: 'Adicionar ou dar rótulo', scratch: 'Riscar rótulo', apply: 'Aplicar Condição',
    reduce: 'Reduzir Condição', discover: 'Descobrir detalhe', feat: 'Realizar feito extra',
    single: 'Criar rótulo de uso único', avoidTag: 'Evitar rótulo iminente', avoidCondition: 'Reduzir Condição iminente',
  };
  function effectCost(effect) {
    if (!Object.hasOwn(effectNames, effect.type)) throw new Error('Efeito indisponível.');
    if (['discover', 'feat', 'single'].includes(effect.type)) return 1;
    if (effect.type === 'scratch') return effect.singleUse ? 1 : 2;
    if (['apply', 'reduce', 'avoidCondition'].includes(effect.type)) {
      if (!rules.validTier(effect.tier)) throw new Error('Informe um qualificador entre 1 e 6.');
      return Number(effect.tier);
    }
    return 2;
  }

  function costs(effects, available, reactionOnly = false) {
    let spent = 0;
    let purpose = false;
    for (const [index, effect] of effects.entries()) {
      if (reactionOnly && !['avoidTag', 'avoidCondition'].includes(effect.type)) {
        throw new Error('Nesta Reação, o Poder serve apenas para reduzir as Consequências.');
      }
      if (effect.type === 'feat' && !purpose) throw new Error('Gaste Poder no propósito principal antes de escolher um feito extra.');
      spent += effectCost(effect);
      if (spent > available) throw new Error('Os Efeitos ultrapassam o Poder disponível.');
      if (effect.type === 'single' && (spent !== available || index !== effects.length - 1)) {
        throw new Error('Crie o rótulo de uso único com o último ponto de Poder.');
      }
      if (effect.main && !['feat', 'single'].includes(effect.type)) purpose = true;
    }
    return { spent, remaining: available - spent };
  }

  function conditionsOf(scene, target) {
    return target.type === 'theme' ? rules.themeConditions(scene, target) : target.conditions;
  }
  function applyEffect(scene, effect) {
    if (['discover', 'feat'].includes(effect.type)) return;
    if (['avoidTag', 'avoidCondition'].includes(effect.type)) throw new Error('Este Efeito precisa de uma Consequência iminente.');
    if (effect.type === 'scratch') {
      const tag = scene.tags.find(item => item.id === effect.tag);
      if (!tag || !rules.active(tag) || tag.ownerId !== effect.owner || tag.singleUse !== Boolean(effect.singleUse)) {
        throw new Error('O rótulo a riscar mudou. Confira o Efeito.');
      }
      tag.state = 'scratched';
      return;
    }
    const target = rules.owner(scene, effect.owner);
    const name = effect.name?.trim();
    if (!target || !name) throw new Error('Preencha o alvo e o nome do Efeito.');
    if (effect.type === 'tag' || effect.type === 'single') {
      scene.tags.push(rules.storyTag({ name, state: 'active', singleUse: effect.type === 'single', source: 'Efeito' },
        { ...target, sceneId: scene.id }));
      return;
    }
    const conditions = conditionsOf(scene, target);
    const existing = conditions.find(item => !item.removed && item.name === name);
    if (effect.type === 'reduce' && !existing) throw new Error('A Condição a reduzir está indisponível.');
    const record = existing || rules.condition({ name, temporary: true });
    record.marks = effect.type === 'reduce' ? rules.reduce(record.marks, effect.tier) : rules.apply(record.marks, effect.tier);
    if (!existing) conditions.push(record);
  }

  function limitsFor(scene, target) {
    const owner = rules.owner(scene, target);
    if (!owner) return [];
    if (owner.type === 'theme') return list(owner.limits);
    if (owner.type !== 'challenge') return [];
    if (owner.sheet) return list(owner.sheet.shared?.limits).filter(limit => !limit.type || limit.type === 'normal');
    const parent = scene.elements.find(item => list(item.groups).includes(owner));
    return list(parent?.sheet?.cards.find(card => card.id === owner.key)?.own?.limits)
      .filter(limit => !limit.type || limit.type === 'normal');
  }

  function reachedLimits(scene, effects) {
    return effects.filter(effect => effect.type === 'apply' && effect.limit).flatMap(effect => {
      const limit = limitsFor(scene, effect.owner).find(item => item.id === effect.limit);
      const target = rules.owner(scene, effect.owner);
      const record = target && conditionsOf(scene, target).find(item => !item.removed && item.name === effect.name);
      if (!limit || !record || rules.tier(record.marks) < Number(limit.value)) return [];
      return [{ owner: effect.owner, name: limit.name, value: Number(limit.value) }];
    });
  }

  function changedState(scene) {
    return {
      tags: structuredClone(scene.tags),
      conditions: Object.fromEntries([rules.owner(scene, scene.id), ...scene.elements, ...scene.elements.flatMap(item => list(item.groups))]
        .filter(item => Array.isArray(item.conditions)).map(item => [item.id, structuredClone(item.conditions)])),
    };
  }

  function mechanics(before, after) {
    const edits = [];
    if (!same(before.tags, after.tags)) edits.push({ kind: 'tags', before: before.tags, after: after.tags });
    for (const [owner, markers] of Object.entries(after.conditions)) {
      if (!same(before.conditions[owner], markers)) edits.push({ kind: 'conditions', owner, before: before.conditions[owner], after: markers });
    }
    return edits;
  }

  function event(scene, input) {
    if (!input.id || events(scene).some(item => item.id === input.id)) throw new Error('Esta operação já foi registrada.');
    const narrative = editFrame(scene);
    narrative.events = [...events(scene), { time: new Date().toISOString(), visibility: 'private', ...input }];
  }

  function resolveReaction(next, request, effects, result) {
    const threat = threats(next).find(item => item.id === request.threat);
    if (!threat || !threat.reaction || finalThreat(threat.status)) throw new Error('A Reação exige uma Consequência pendente autorizada.');
    if (threat.reacted) throw new Error('Esta Ameaça já recebeu uma Reação.');
    threat.reacted = true;
    if (result.outcome === 'failure') return;
    for (const effect of effects) {
      if (!['avoidTag', 'avoidCondition'].includes(effect.type)) {
        applyEffect(next, effect);
        continue;
      }
      const imminent = threat.effects.find(item => item.id === effect.imminent);
      if (!imminent || imminent.type !== (effect.type === 'avoidTag' ? 'tag' : 'apply')) {
        throw new Error('A Consequência já foi evitada ou não corresponde ao Efeito.');
      }
      if (effect.type === 'avoidTag' || imminent.tier <= effect.tier) {
        if (effect.type === 'avoidCondition' && imminent.tier < effect.tier) throw new Error('A redução supera a Condição iminente.');
        threat.effects = threat.effects.filter(item => item.id !== imminent.id);
      } else imminent.tier -= effect.tier;
    }
  }

  function confirmAction(scene, request) {
    if (events(scene).some(item => item.id === request.id)) return scene;
    if (!request.description?.trim() || !modes.includes(request.mode)) throw new Error('Descreva a ação e escolha a resolução.');
    const next = structuredClone(scene);
    const before = changedState(next);
    const availableTags = new Map(permanentTags(next, request.actor, request.heroSheet).map(tag => [tag.id, tag]));
    const parsed = (request.tags || []).map(selection => {
      if (availableTags.has(selection.id)) return { ...availableTags.get(selection.id), use: selection.use };
      const tag = next.tags.find(item => item.id === selection.id);
      if (!tag || !rules.active(tag) || tag.needsClassification) throw new Error('Um rótulo selecionado ficou indisponível.');
      const parent = tag.ownerType === 'theme' && rules.owner(next, tag.ownerId);
      if (parent && !rules.active(rules.themeTitle(next, parent) || {})) throw new Error('O Tema de História está suspenso.');
      return { id: tag.id, use: selection.use, name: tag.name, canBurn: !tag.singleUse && !tag.hindering &&
        rules.heroOwnsTag(tag, request.actor, next) };
    });
    const conditions = (request.conditions || []).map(selection => {
      const stored = rules.owner(next, selection.owner)?.conditions || [];
      const source = selection.owner === request.actor ? [...stored, ...baseConditions(next, request.actor, request.heroSheet)] : stored;
      const record = source.find(item => item.id === selection.id && !item.removed);
      if (!record) throw new Error('Uma Condição selecionada ficou indisponível.');
      return { id: record.id, use: selection.use, tier: rules.tier(record.marks), name: record.name };
    });
    const modifier = calculate(parsed, conditions, request.mode === 'simples' ? 0 : request.virtue, request.special);
    const result = request.mode === 'simples' ? null : resolveRoll(request.dice || [], modifier.power);
    const available = budget(request.mode, result?.outcome, modifier.power, request.granted);
    const effects = request.effects || [];
    const spending = costs(effects, available, request.mode === 'reacao' && result.outcome === 'cost');
    const action = { invoked: [], burned: '' };
    for (const tag of parsed.filter(item => !item.source)) {
      rules.useTag(next.tags.find(item => item.id === tag.id), { use: tag.use, actorId: request.actor, action, scene: next });
    }
    const hero = rules.owner(next, request.actor);
    const sharedTags = parsed.filter(tag => tag.source === 'fellowship');
    for (const tag of sharedTags) {
      const team = frame(next).fellowship.sheet;
      if (tag.weak) growth.improve(team, tag.theme);
      else growth.burn(team, tag.theme, tag.key);
    }
    const mutations = parsed.filter(tag => tag.source === 'bond' || tag.source === 'theme' && (tag.weak || tag.use === 'burn'));
    if (mutations.length) {
      prepareCampaignHero(hero, request.heroSheet);
      const sheet = hero.sessionHero || hero.sheet;
      for (const tag of mutations) {
        if (tag.source === 'bond') {
          const entry = sheet.supplement.relationships.find(entry => entry.id === tag.key);
          entry.used = true;
        } else if (tag.weak) growth.improve(sheet, tag.theme, request.newborn?.[tag.theme] || '');
        else growth.burn(sheet, tag.theme, tag.key);
      }
    }
    if (request.mode === 'reacao') resolveReaction(next, request, effects, result);
    else for (const effect of effects) applyEffect(next, effect);
    event(next, { id: request.id, type: 'acao', name: request.description, author: request.author || '', actor: request.actor || '',
      mode: request.mode, objective: request.objective || '', result, source: request.source, modifier,
      tags: parsed, conditions, effects, ...spending, limitsReached: reachedLimits(next, effects),
      changes: mechanics(before, changedState(next)),
      reversible: request.mode !== 'reacao' && !mutations.length && !sharedTags.length });
    return next;
  }

  function saveThreat(scene, details) {
    const next = structuredClone(scene);
    const narrative = editFrame(next);
    const current = threats(next).find(item => item.id === details.id);
    if (current && finalThreat(current.status)) throw new Error('A Ameaça já foi resolvida.');
    if (!details.description?.trim() || !threatStates.includes(details.status) || details.status === 'concretizada') {
      throw new Error('Informe uma descrição e a situação da Ameaça.');
    }
    const record = { ...details, revision: (current?.revision || 0) + 1, reacted: current?.reacted || false };
    narrative.threats = [...threats(next).filter(item => item.id !== details.id), record];
    event(next, { id: rules.id(), type: 'ameaca', name: details.description, actor: details.sourceId || '',
      status: details.status, target: details.targets, threat: details.id });
    return next;
  }

  function concretize(scene, id) {
    const current = threats(scene).find(item => item.id === id);
    if (!current || finalThreat(current.status) || (current.reaction && !current.reacted)) {
      throw new Error('Resolva ou retire primeiro a Reação pendente.');
    }
    const next = structuredClone(scene);
    const record = threats(next).find(item => item.id === id);
    const before = changedState(next);
    for (const effect of record.effects || []) applyEffect(next, effect);
    record.status = 'concretizada';
    record.revision++;
    event(next, { id: rules.id(), type: 'consequencia', name: record.consequence || record.description,
      actor: record.sourceId || '', threat: id, effects: record.effects, changes: mechanics(before, changedState(next)) });
    return next;
  }

  function compensate(scene, id) {
    const original = events(scene).find(item => item.id === id);
    if (!original?.reversible || !original.changes?.length || events(scene).some(item => item.compensated === id)) {
      throw new Error('O evento não tem uma reversão mecânica disponível.');
    }
    const next = structuredClone(scene);
    for (const update of original.changes) {
      const target = update.kind === 'tags' ? { object: next, key: 'tags' } :
        { object: rules.owner(next, update.owner), key: 'conditions' };
      if (!target.object || !same(target.object[target.key], update.after)) {
        throw new Error('Alterações posteriores atingiram esses registros. Revise-os manualmente.');
      }
      if (update.kind === 'conditions' && update.owner === next.id) next.conditions = structuredClone(update.before);
      else target.object[target.key] = structuredClone(update.before);
    }
    event(next, { id: rules.id(), type: 'correcao', name: 'Reversão de ' + original.name, compensated: id });
    return next;
  }

  globalThis.mistPlay = Object.freeze({ phases, modes, threatStates, finalThreat, effectNames, frame, editFrame, events, threats,
    calculate, rollDice, resolveRoll, budget, effectCost, costs, confirmAction, saveThreat, concretize, compensate, event,
    permanentTags, baseConditions, prepareCampaignHero, limitsFor });
})();
