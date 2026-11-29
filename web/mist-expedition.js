(() => {
  const rules = globalThis.mistRules;
  const growth = globalThis.mistGrowth;
  const play = globalThis.mistPlay;
  const frame = scene => play.editFrame(scene);
  function setup(scene, kind, location) {
    if (!['acampamento', 'estadia'].includes(kind) || !location?.trim()) throw new Error('Informe o local de descanso.');
    const data = frame(scene);
    if (data.expedition && data.expedition.kind !== kind) throw new Error('Use outra cena para iniciar um tipo diferente de descanso.');
    data.expedition ||= { kind, location: '', activities: [] };
    data.expedition.location = location.trim();
  }

  function activity(scene, values) {
    const next = structuredClone(scene);
    const data = frame(next).expedition;
    if (!data) throw new Error('Configure um Acampamento ou uma Estadia.');
    const hero = rules.owner(next, values.hero);
    if (hero?.type !== 'hero') throw new Error('Escolha um Herói da cena.');
    const commands = ['descansar', 'refletir', 'agir'];
    if (!commands.includes(values.type)) throw new Error('Escolha uma atividade.');
    const previous = data.activities.filter(item => item.hero === values.hero);
    if (data.kind === 'acampamento') {
      if (previous.length >= 3 || previous.length === 2 && !values.consequence?.trim()) {
        throw new Error('A terceira atividade exige registrar a Consequência.');
      }
      if (values.type !== 'agir' && previous.some(item => item.type === values.type)) {
        throw new Error('Descansar e Refletir ficam disponíveis uma vez por Acampamento.');
      }
    }
    let budget = null;
    if (values.type === 'agir' && values.safe) {
      if (data.kind !== 'acampamento' || !Number.isInteger(values.power) || values.power < 1) {
        throw new Error('A Ação de Acampamento sem rolagem exige pelo menos 1 de Poder.');
      }
      budget = Math.ceil(values.power / 2);
    }
    if (values.type === 'refletir') {
      const sheet = hero.sessionHero || hero.sheet;
      if (!sheet) throw new Error('A ficha do Herói deve estar disponível para registrar o desenvolvimento.');
      if (data.kind === 'acampamento') growth.improve(sheet, values.theme, values.newPower || '');
      else growth.grantProgress(sheet, values.theme);
    }
    if (values.type === 'descansar' && values.recover) {
      const record = hero.conditions.find(item => item.id === values.recover && !item.removed);
      if (!record || !rules.validTier(values.tier)) throw new Error('Escolha uma Condição e quanto recuperar.');
      record.marks = rules.reduce(record.marks, values.tier);
    }
    if (values.type === 'descansar' && values.recoverTag) {
      const sheet = hero.sessionHero || hero.sheet;
      if (!sheet) throw new Error('A ficha do Herói está indisponível.');
      growth.burn(sheet, values.recoverTag.theme, values.recoverTag.key, false);
    }
    const entry = { id: rules.id(), hero: hero.id, type: values.type, notes: values.notes || '',
      consequence: values.consequence || '', budget };
    data.activities.push(entry);
    play.event(next, { id: entry.id, type: data.kind, actor: hero.id, name: values.type, outcome: entry.notes,
      consequence: entry.consequence, budget });
    return next;
  }

  function renew(scene, values) {
    const next = structuredClone(scene);
    const { expedition, fellowship } = frame(next);
    const hero = rules.owner(next, values.hero);
    if (expedition?.kind !== 'acampamento' || hero?.type !== 'hero') {
      throw new Error('Escolha um Herói no Acampamento.');
    }
    expedition.renewed ||= [];
    if (expedition.renewed.includes(hero.id)) throw new Error('Este Herói já escolheu um benefício da Comitiva neste Acampamento.');
    if (values.fellowshipTag) {
      if (!fellowship?.sheet) throw new Error('Configure o Tema da Comitiva.');
      growth.burn(fellowship.sheet, '1', values.fellowshipTag, false);
    } else {
      const sheet = hero.sessionHero || hero.sheet;
      const bond = sheet?.supplement?.relationships?.find(item => item.id === values.relationship);
      if (!bond?.used) throw new Error('Escolha um relacionamento usado para renovar.');
      bond.used = false;
    }
    expedition.renewed.push(hero.id);
    play.event(next, { id: rules.id(), type: 'comitiva', name: 'Renovação no Acampamento', actor: hero.id });
    return next;
  }

  globalThis.mistExpedition = Object.freeze({ setup, activity, renew });
})();
