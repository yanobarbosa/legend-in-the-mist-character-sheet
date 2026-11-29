(() => {
  const rules = window.mistRules;
  const equal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const changed = (before, after) => ({ before: before ?? null, after: after ?? null });
  const write = (target, key, after) => { if (after === null) delete target[key]; else target[key] = structuredClone(after); };

  function build(scene, hero) {
    const base = hero.sessionHeroBase || {};
    const current = hero.sessionHero || {};
    const patch = { values: {}, mechanical: {}, conditions: [], tags: [] };
    for (const group of ['fields', 'checks']) {
      patch.values[group] = Object.fromEntries(Object.keys(current[group] || {}).filter(key => !equal(base[group]?.[key], current[group][key]))
        .map(key => [key, changed(base[group]?.[key], current[group][key])]));
    }
    for (const key of ['virtues', 'extraThemes', 'development']) {
      if (!equal(current[key], base[key])) patch.mechanical[key] = changed(base[key], current[key]);
    }
    if (!equal(current.supplement?.relationships, base.supplement?.relationships)) {
      patch.relationships = changed(base.supplement?.relationships, current.supplement?.relationships);
    }
    patch.conditions = hero.conditions.filter(item => item.name && (item.removed || rules.tier(item.marks)))
      .map(item => ({ name: item.name, marks: item.removed ? [] : rules.marks(item.marks), removed: Boolean(item.removed) }));
    patch.tags = rules.ownedTags(scene, hero.id).filter(tag => !tag.storyThemeId && rules.active(tag) && !tag.needsClassification)
      .map(({ id, name, description, singleUse, consumable, hindering, expiration }) =>
        ({ id, name, description, singleUse, consumable, hindering, expiration }));
    if (!Object.keys(patch.values.fields).length && !Object.keys(patch.values.checks).length &&
        !Object.keys(patch.mechanical).length && !patch.relationships && !patch.conditions.length && !patch.tags.length) {
      throw new Error('Este Herói ainda não tem alterações de sessão para revisar.');
    }
    return patch;
  }

  function pick(target, key, diff) {
    if (!equal(target[key], diff.before) && !equal(target[key], diff.after)) {
      throw new Error('A ficha já mudou desde a sessão. Consulte a Narradora antes de reaplicar essa revisão.');
    }
    write(target, key, diff.after);
  }

  function apply(current, patch) {
    const next = structuredClone(current);
    for (const group of ['fields', 'checks']) {
      next[group] ||= {};
      for (const [key, diff] of Object.entries(patch.values?.[group] || {})) {
        if (/^(tema_[\w-]+_|condicao_\d|promessa_\d)\w*$/.test(key)) pick(next[group], key, diff);
      }
    }
    for (const key of ['virtues', 'extraThemes', 'development']) {
      if (patch.mechanical?.[key]) pick(next, key, patch.mechanical[key]);
    }
    if (patch.relationships) {
      next.supplement ||= {};
      pick(next.supplement, 'relationships', patch.relationships);
    }
    for (const item of patch.conditions || []) {
      if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
      const slots = Array.from({ length: 7 }, (_, index) => 'condicao_' + (index + 1));
      const previous = slots.find(key => next.fields[key] === item.name);
      if (!previous && item.removed) continue;
      const key = previous || slots.find(id => !next.fields[id]);
      if (!key) throw new Error('Libere uma linha de Condições na ficha para incorporar esta revisão.');
      next.fields[key] = item.removed ? '' : item.name;
      for (const tier of rules.tiers) next.checks[key + '_' + tier] = !item.removed && rules.marks(item.marks).includes(tier);
    }
    if (Array.isArray(patch.tags) && patch.tags.length) {
      const owner = next.story?.ownerId || rules.id();
      const tags = rules.readBackpack(next, owner);
      for (const record of patch.tags) {
        if (!rules.validId(record.id) || !record.name || tags.some(tag => tag.id === record.id)) continue;
        tags.push(rules.storyTag({ ...record, state: 'active' }, { id: owner, type: 'hero' }));
      }
      rules.writeBackpack(next, owner, tags, next.story?.themes || []);
    }
    return next;
  }
  window.MistReview = Object.freeze({ build, apply });
})();
