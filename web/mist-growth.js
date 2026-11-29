(() => {
  const rules = globalThis.mistRules;
  const list = value => Array.isArray(value) ? value : [];
  const range = length => Array.from({ length }, (_, index) => index + 1);
  const realizations = ['Chegar ao Fim da Jornada', 'Reforjado', 'Ganhar uma Quintessência',
    'Abalar as Fundações da Magia', 'Proferir Palavras Eternas', 'Desenterrar Verdades Perdidas'];
  const existing = data => data.development || { themes: {}, history: [], realizations: [] };
  const state = data => data.development ||= existing(data);

  function themes(data) {
    const fields = data?.fields || {};
    const checks = data?.checks || {};
    const main = range(4).map((number) => {
      const prefix = 'tema_' + number + '_';
      const extract = source => Object.fromEntries(Object.entries(source).filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key.slice(prefix.length), value]));
      return { id: String(number), fields: extract(fields), checks: extract(checks), virtue: data.virtues?.[number - 1] };
    });
    return [...main, ...list(data.extraThemes)].map(theme => ({
      ...theme,
      growth: existing(data).themes?.[theme.id] || {},
    }));
  }
  function write(data, theme) {
    if (/^[1-4]$/.test(theme.id)) {
      data.fields ||= {};
      data.checks ||= {};
      for (const [key, value] of Object.entries(theme.fields)) data.fields['tema_' + theme.id + '_' + key] = value;
      for (const [key, value] of Object.entries(theme.checks)) data.checks['tema_' + theme.id + '_' + key] = value;
      data.virtues ||= [];
      if (theme.virtue) data.virtues[Number(theme.id) - 1] = theme.virtue;
    } else {
      const extra = data.extraThemes?.find(item => item.id === theme.id);
      if (!extra) throw new Error('O Tema está indisponível.');
      Object.assign(extra, { fields: theme.fields, checks: theme.checks, virtue: theme.virtue });
    }
    const storage = state(data);
    storage.themes ||= {};
    storage.themes[theme.id] = theme.growth;
  }

  function tags(theme) {
    const fields = theme.fields || {};
    const checks = theme.checks || {};
    const displayed = Object.entries(fields).filter(([key, value]) =>
      /^(titulo|poder_\d+|fraqueza_\d+)$/.test(key) && typeof value === 'string' && value.trim()).map(([key, name]) => ({
      key, name, weak: key.startsWith('fraqueza'), burned: Boolean(checks[key + '_burn']),
    }));
    return [...displayed, ...list(theme.growth?.extraTags)];
  }
  function get(data, id) {
    const theme = themes(data).find(theme => theme.id === id);
    if (!theme) throw new Error('O Tema está indisponível.');
    return theme;
  }
  const count = (theme, track) => range(3).filter(index => theme.checks[track + '_' + index]).length;
  function reset(theme, track) {
    for (const index of range(3)) theme.checks[track + '_' + index] = false;
  }
  function appendHistory(data, operation, details) {
    const growth = state(data);
    growth.history = [...list(growth.history), { id: rules.id(), operation, time: new Date().toISOString(), ...details }];
  }
  function setTag(theme, name, weak) {
    if (!name?.trim()) throw new Error('Informe o nome do rótulo.');
    const prefix = weak ? 'fraqueza_' : 'poder_';
    const location = range(weak ? 2 : 6).map(index => prefix + index).find(key => !theme.fields[key]);
    if (location) {
      theme.fields[location] = name.trim();
      theme.checks[location + '_burn'] = false;
      theme.checks[location + '_owned'] = true;
    } else {
      theme.growth.extraTags ||= [];
      theme.growth.extraTags.push({ key: 'extra-' + rules.id(), name: name.trim(), weak, burned: false });
    }
  }

  function improve(data, id, name = '') {
    const theme = get(data, id);
    if (theme.growth.newborn && tags(theme).filter(tag => !tag.weak).length < 3) {
      if (!name.trim()) throw new Error('Escolha o Rótulo de Poder que o Tema nascente vai adquirir.');
      setTag(theme, name, false);
      if (tags(theme).filter(tag => !tag.weak).length >= 3) theme.growth.newborn = false;
    } else if (count(theme, 'melhoria') >= 2) {
      reset(theme, 'melhoria');
      theme.growth.progress = (theme.growth.progress || 0) + 1;
    } else theme.checks['melhoria_' + range(3).find(index => !theme.checks['melhoria_' + index])] = true;
    write(data, theme);
    appendHistory(data, 'melhoria', { theme: id, name: name.trim() });
  }

  function grantProgress(data, id) {
    const theme = get(data, id);
    theme.growth.progress = (theme.growth.progress || 0) + 1;
    write(data, theme);
    appendHistory(data, 'progresso', { theme: id });
  }

  function promise(data, amount = 1) {
    if (!Number.isInteger(amount) || amount < 0) throw new Error('Quantidade de Promessas inválida.');
    data.checks ||= {};
    const total = range(5).filter(index => data.checks['promessa_' + index]).length + amount;
    for (const index of range(5)) data.checks['promessa_' + index] = index <= total % 5;
    const storage = state(data);
    storage.realizations = [...list(storage.realizations), ...range(Math.floor(total / 5)).map(() =>
      ({ id: rules.id(), status: 'pendente' }))];
    appendHistory(data, 'promessa', { amount });
  }

  function tagChange(theme, key, name) {
    const tag = tags(theme).find(item => item.key === key);
    if (!tag) throw new Error('Escolha um rótulo existente.');
    if (key.startsWith('extra-')) {
      if (name) tag.name = name;
      else theme.growth.extraTags = theme.growth.extraTags.filter(item => item.key !== key);
    } else {
      theme.fields[key] = name;
      if (!name) {
        theme.checks[key + '_burn'] = false;
        theme.checks[key + '_owned'] = false;
      }
    }
    return tag;
  }

  function spend(data, id, choice, details = {}) {
    const theme = get(data, id);
    const name = details.name?.trim() || '';
    if (!theme.growth.progress) throw new Error('Não há Progresso disponível neste Tema.');
    if (choice === 'poder' || choice === 'fraqueza') setTag(theme, name, choice === 'fraqueza');
    else if (choice === 'removerFraqueza') {
      if (!tags(theme).some(item => item.key === details.tag && item.weak)) throw new Error('Escolha um Rótulo de Fraqueza.');
      tagChange(theme, details.tag, '');
    } else if (choice === 'especial') {
      const stored = list(theme.growth.special);
      if (!name || stored.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        throw new Error('Informe um Progresso Especial que este Tema ainda não possui.');
      }
      theme.growth.special = [...stored, { name, description: details.description || '', uses: details.uses || '' }];
      if (!theme.fields.especial) theme.fields.especial = [name, details.description].filter(Boolean).join(' · ');
    } else if (['abandono', 'marco', 'ambos'].includes(choice)) {
      if (choice !== 'marco') reset(theme, 'abandono');
      if (choice !== 'abandono') reset(theme, 'marco');
    } else if (choice === 'promessa') {
      if (details.fellowship) throw new Error('O Progresso da Comitiva não concede Promessa.');
      promise(data);
    } else throw new Error('Escolha um desenvolvimento disponível.');
    if (details.rewrite) {
      if (!details.replacement?.trim()) throw new Error('Informe o novo texto para reescrever o rótulo.');
      tagChange(theme, details.rewrite, details.replacement.trim());
    }
    theme.growth.progress--;
    write(data, theme);
    appendHistory(data, 'escolha', { theme: id, choice, name });
  }

  function excess(theme) {
    const all = tags(theme);
    const specials = list(theme.growth.special).length || Number(Boolean(theme.fields.especial));
    return Math.max(0, all.filter(tag => !tag.weak).length - 3) + Math.max(0, all.filter(tag => tag.weak).length - 1) + specials;
  }

  function transform(data, id, details) {
    const theme = get(data, id);
    const type = details.type;
    if (!['evoluir', 'substituir'].includes(type)) throw new Error('Mudança de Tema inválida.');
    if (!details.name?.trim() || !details.mission?.trim()) throw new Error('Preencha o título e a Missão.');
    if (!['origem', 'aventura', 'grandeza'].includes(details.virtue)) throw new Error('Escolha uma Virtude.');
    const former = structuredClone(theme);
    const extra = excess(theme);
    if (type === 'substituir') {
      if (!details.weakness?.trim()) throw new Error('Informe a Fraqueza do Tema nascente.');
      for (const key of Object.keys(theme.fields)) theme.fields[key] = '';
      for (const key of Object.keys(theme.checks)) theme.checks[key] = false;
      theme.fields.fraqueza_1 = details.weakness.trim();
      theme.growth = { newborn: true, progress: 0 };
      promise(data, 1 + extra);
    } else {
      reset(theme, 'marco');
      promise(data, 1);
      if (details.convertExcess) {
        const power = tags(theme).filter(tag => !tag.weak).slice(3);
        const weak = tags(theme).filter(tag => tag.weak).slice(1);
        for (const tag of [...power, ...weak]) tagChange(theme, tag.key, '');
        theme.growth.special = [];
        theme.fields.especial = '';
        theme.growth.progress = (theme.growth.progress || 0) + extra;
      }
    }
    theme.fields.titulo = details.name.trim();
    theme.fields.missao = details.mission.trim();
    theme.fields.tipo = details.themeType?.trim() || '';
    theme.virtue = details.virtue;
    write(data, theme);
    appendHistory(data, type, { theme: id, previous: former });
  }

  function realize(data, id, choice, details = {}) {
    const selected = list(state(data).realizations).find(item => item.id === id);
    if (!selected || selected.status !== 'pendente' || !realizations.includes(choice)) throw new Error('A Realização está indisponível.');
    if (choice === 'Ganhar uma Quintessência') {
      if (!details.name?.trim()) throw new Error('Informe o nome da Quintessência.');
      data.supplement ||= {};
      data.supplement.quintessences ||= [];
      data.supplement.quintessences.push({ name: details.name.trim(), description: details.description || '',
        effect: details.effect || '', resources: details.resources || '', limits: details.limits || '', current: details.current || '' });
    }
    Object.assign(selected, { status: 'registrada', choice, ...details });
    appendHistory(data, 'realizacao', { choice, id });
  }

  function burn(data, id, key, burned = true) {
    const theme = get(data, id);
    const tag = tags(theme).find(item => item.key === key);
    if (!tag || tag.weak || tag.burned === burned) throw new Error('O estado do Rótulo de Poder mudou.');
    if (tag.key.startsWith('extra-')) tag.burned = burned;
    else theme.checks[tag.key + '_burn'] = burned;
    write(data, theme);
  }

  globalThis.mistGrowth = Object.freeze({ themes, tags, count, improve, grantProgress, promise, spend, transform, excess,
    realizations, realize, burn, existing });
})();
