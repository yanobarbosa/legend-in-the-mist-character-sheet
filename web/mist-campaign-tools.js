(() => {
  const rules = window.mistRules;
  const play = window.mistPlay;
  const growth = window.mistGrowth;
  const prep = window.MistPreparation;
  const expedition = window.mistExpedition;
  const ui = window.mistControls;
  const el = (tag, text, style) => ui.node(document, tag, text, style);
  const button = (label, task) => ui.button(document, label, task);
  const field = (label, control) => ui.field(document, label, control);
  const input = (label, value, multiline = false) => ui.input(document, label, value, multiline);
  const select = (label, choices, value) => ui.select(document, label, choices, value);
  const form = () => el('div', '', 'mist-form');
  const message = () => {
    const output = el('p');
    output.setAttribute('role', 'status');
    return output;
  };
  const run = (task, output) => async () => {
    try { output.textContent = ''; await task(); }
    catch (error) { output.textContent = error.message; }
  };

  async function openPreparation(context) {
    const output = message();
    const tools = form();
    const filter = input('Buscar preparação');
    const list = el('ul', '', 'mist-play-history');
    const fields = { adventure: 'Aventura', chapter: 'Capítulo', name: 'Nome da preparação', introduction: 'Introdução',
      stakes: 'O que está em jogo', clues: 'Pistas', secrets: 'Segredos', branches: 'Possíveis desdobramentos',
      rewards: 'Recompensas', notes: 'Anotações privadas' };
    function editor(existing) {
      const edit = form();
      const feedback = message();
      const inputs = Object.fromEntries(Object.entries(fields).map(([key, label]) => {
        const node = input(label, existing?.[key] || (key === 'name' ? context.scene.name : ''), !['adventure', 'chapter', 'name'].includes(key));
        edit.append(field(label, node));
        return [key, node];
      }));
      edit.append(button('Salvar preparação', run(async () => {
        const values = Object.fromEntries(Object.entries(inputs).map(([key, node]) => [key, node.value]));
        const scene = existing ? await window.MistAssets.unpack(existing.scene) : context.scene;
        await prep.save(context.scope, { ...values, scene, id: existing?.id });
        await openPreparation(context);
      }, feedback)), feedback);
      context.open('Preparar cena', edit);
    }

    const file = input('Pacote JSON da aventura');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    file.onchange = run(async () => {
      const selected = file.files[0];
      if (!selected) return;
      await prep.importPackage(context.scope, JSON.parse(await selected.text()), context.normalize);
      await openPreparation(context);
    }, output);
    tools.append(field('Pesquisar preparações', filter), button('Preparar a partir desta cena', () => editor()),
      button('Importar aventura', () => file.click()), file);
    context.open('Preparação de aventuras', tools, list, output);
    try {
      const records = await prep.list(context.scope);
      function draw() {
        const term = filter.value.trim().toLocaleLowerCase('pt-BR');
        list.replaceChildren(...records.filter(record => [record.name, record.chapter, record.adventure].some(value =>
          value.toLocaleLowerCase('pt-BR').includes(term))).map(record => {
          const item = el('li');
          item.append(el('strong', [record.adventure, record.chapter, record.name].filter(Boolean).join(' · ')),
            button('Iniciar cena', run(() => prep.instantiate(record).then(context.load), output)),
            button('Editar preparação', () => editor(record)),
            button('Exportar para a Narradora', run(async () => context.downloadFile(await prep.portable([record]), 'aventura.json'), output)),
            button('Imprimir para jogadores', run(() => context.printText(record.name,
              [['Introdução', record.introduction], ['O que está em jogo', record.stakes]]), output)),
            button('Remover preparação', run(async () => {
              if (!confirm('Remover a preparação “' + record.name + '”?')) return;
              await prep.remove(context.scope, record.id);
              await openPreparation(context);
            }, output)));
          return item;
        }));
      }
      filter.oninput = draw;
      if (records.length) tools.append(button('Exportar todas as preparações',
        run(async () => context.downloadFile(await prep.portable(records), 'preparacoes.json'), output)));
      draw();
    } catch (error) { output.textContent = error.message; }
  }

  function camp(context) {
    const scene = context.scene;
    const previous = play.frame(scene).expedition;
    const tools = form();
    const output = message();
    const kind = select('Modalidade', [['acampamento', 'Acampamento'], ['estadia', 'Estadia']], previous?.kind || 'acampamento');
    const location = input('Local', previous?.location || '');
    tools.append(field('Modalidade', kind), field('Local', location), button('Salvar local', run(() => {
      const next = structuredClone(scene);
      expedition.setup(next, kind.value, location.value);
      context.commit(next);
    }, output)));
    if (previous) {
      const owner = select('Herói', scene.elements.filter(item => item.type === 'hero').map(item => [item.id, context.name(item)]));
      const type = select('Atividade', [['descansar', 'Descansar'], ['refletir', 'Refletir'], ['agir', 'Ação do período']], 'descansar');
      const notes = input('Atividade, recuperação ou preparação', '', true);
      const consequence = input('Consequência do período adicional', '', true);
      const theme = select('Tema para refletir', []);
      const target = select('Condição a reduzir', []);
      const recover = select('Rótulo de Poder a recuperar', []);
      const safe = input('Usar metade do Poder sem rolar');
      safe.type = 'checkbox';
      const amount = input('Poder calculado ou intensidade recuperada');
      amount.type = 'number';
      amount.min = '1';
      const newPower = input('Novo Rótulo de Poder para Tema nascente');
      const themeField = field('Tema para refletir', theme);
      const targetField = field('Condição a reduzir conforme a Narradora', target);
      const recoverField = field('Rótulo a recuperar conforme a Narradora', recover);
      const safeField = field('Usar metade do Poder sem rolar', safe);
      const amountField = field('Poder ou intensidade', amount);
      const nascent = field('Novo Rótulo de Poder para Tema nascente', newPower);
      const configure = () => {
        const hero = rules.owner(scene, owner.value);
        const sheet = hero?.sessionHero || hero?.sheet || context.hero(owner.value);
        const themes = sheet ? growth.themes(sheet) : [];
        const previousRecovery = recover.value;
        recover.replaceChildren(new Option('Manter os rótulos riscados', ''), ...themes.flatMap(theme =>
          growth.tags(theme).filter(tag => tag.burned && !tag.weak).map(tag =>
            new Option(tag.name, JSON.stringify({ theme: theme.id, key: tag.key })))));
        if ([...recover.options].some(option => option.value === previousRecovery)) recover.value = previousRecovery;
        const previousTheme = theme.value;
        theme.replaceChildren(...themes.map(item => new Option(item.fields.titulo || 'Tema ' + item.id, item.id)));
        if (themes.some(item => item.id === previousTheme)) theme.value = previousTheme;
        const records = hero?.conditions || [];
        const previousTarget = target.value;
        target.replaceChildren(new Option('Registrar recuperação manualmente', ''), ...records.filter(item => rules.tier(item.marks))
          .map(item => new Option(item.name + '-' + rules.tier(item.marks), item.id)));
        if (records.some(item => item.id === previousTarget)) target.value = previousTarget;
        themeField.hidden = type.value !== 'refletir';
        targetField.hidden = type.value !== 'descansar';
        recoverField.hidden = targetField.hidden;
        safeField.hidden = type.value !== 'agir' || previous.kind !== 'acampamento';
        amountField.hidden = type.value === 'refletir' || type.value === 'agir' && (safeField.hidden || !safe.checked) ||
          type.value === 'descansar' && !target.value;
        nascent.hidden = type.value !== 'refletir' || !themes.find(item => item.id === theme.value)?.growth.newborn;
      };
      [owner, type, theme, target, safe].forEach(node => node.onchange = configure);
      configure();
      tools.append(el('h3', 'Registrar atividade'), field('Herói', owner), field('Atividade', type),
        themeField, nascent, targetField, recoverField, safeField, amountField, field('Anotação', notes),
        field('Consequência do período adicional', consequence), button('Confirmar atividade', run(() => {
          const next = structuredClone(scene);
          const hero = rules.owner(next, owner.value);
          // Campaign Heroes receive changes in the scene and can review them afterward.
          if (type.value === 'refletir' || type.value === 'descansar' && recover.value) play.prepareCampaignHero(hero, context.hero(owner.value));
          context.commit(expedition.activity(next, { hero: owner.value, type: type.value, theme: theme.value,
            recover: target.value, tier: Number(amount.value), power: Number(amount.value),
            recoverTag: recover.value ? JSON.parse(recover.value) : null,
            newPower: newPower.value, safe: !safeField.hidden && safe.checked, notes: notes.value,
            consequence: consequence.value }));
        }, output)));
      if (previous.kind === 'acampamento') {
        const choices = form();
        const fellow = play.frame(scene).fellowship?.sheet;
        const usedTags = fellow ? growth.tags(growth.themes(fellow)[0]).filter(tag => tag.burned && !tag.weak) : [];
        const benefit = select('Benefício da Comitiva', []);
        const refresh = () => {
          const hero = rules.owner(scene, owner.value);
          const sheet = hero?.sessionHero || hero?.sheet || context.hero(owner.value);
          benefit.replaceChildren(new Option('Escolha um rótulo para renovar', ''),
            ...usedTags.map(tag => new Option(tag.name + ' · Comitiva', 'f:' + tag.key)),
            ...(sheet?.supplement?.relationships || []).filter(item => item.used)
              .map(item => new Option(item.relationship + ' · ' + item.companion, 'r:' + item.id)));
        };
        owner.addEventListener('change', refresh);
        refresh();
        choices.append(field('Benefício da Comitiva', benefit), button('Renovar rótulo', run(() => {
          if (!benefit.value) throw new Error('Escolha um rótulo disponível.');
          const next = structuredClone(scene);
          const hero = rules.owner(next, owner.value);
          const fellow = benefit.value.startsWith('f:');
          if (!fellow) play.prepareCampaignHero(hero, context.hero(owner.value));
          context.commit(expedition.renew(next, { hero: owner.value,
            fellowshipTag: fellow ? benefit.value.slice(2) : '', relationship: fellow ? '' : benefit.value.slice(2) }));
        }, output)));
        tools.append(choices);
      }
      const recorded = el('ul', '', 'mist-play-history');
      for (const item of previous.activities) {
        recorded.append(el('li', [context.name(rules.owner(scene, item.hero)), item.type, item.notes,
          item.budget != null ? 'Poder disponível ' + item.budget : '', item.consequence].filter(Boolean).join(' · ')));
      }
      tools.append(recorded);
    }
    context.open('Acampamento e Estadia', tools, output);
  }

  function fellowship(context) {
    const scene = context.scene;
    const data = play.frame(scene).fellowship || {};
    const tools = form();
    const name = input('Nome da Comitiva', data.name || '');
    const description = input('Descrição', data.description || '', true);
    const resources = input('Recursos comuns', data.resources || '', true);
    const members = input('Integrantes', data.members || '', true);
    const theme = input('Título do Tema', data.sheet?.fields?.tema_1_titulo || '');
    const mission = input('Missão', data.sheet?.fields?.tema_1_missao || '', true);
    const cardFields = data.sheet?.fields || {};
    const labels = (type, size) => Array.from({ length: size }, (_, index) => cardFields['tema_1_' + type + '_' + (index + 1)])
      .filter(Boolean).join('\n');
    const power = input('Rótulos de Poder', labels('poder', 6), true);
    const weakness = input('Rótulos de Fraqueza', labels('fraqueza', 2), true);
    const output = message();
    tools.append(field('Nome', name), field('Descrição', description), field('Integrantes', members),
      field('Recursos comuns', resources), field('Tema', theme), field('Missão', mission),
      field('Rótulos de Poder (um por linha)', power), field('Rótulos de Fraqueza (um por linha)', weakness),
      button('Salvar Comitiva', run(() => {
        if (!name.value.trim()) throw new Error('Informe o nome da Comitiva.');
        const next = structuredClone(scene);
        const sheet = structuredClone(data.sheet || { fields: {}, checks: {} });
        Object.assign(sheet.fields, { tema_1_titulo: theme.value.trim(), tema_1_missao: mission.value.trim() });
        const tags = power.value.split('\n').map(value => value.trim()).filter(Boolean);
        const weak = weakness.value.split('\n').map(value => value.trim()).filter(Boolean);
        if (tags.length > 6 || weak.length > 2) throw new Error('A carta aceita até seis Rótulos de Poder e duas Fraquezas nestes campos.');
        for (let i = 1; i <= 6; i++) sheet.fields['tema_1_poder_' + i] = tags[i - 1] || '';
        for (let i = 1; i <= 2; i++) sheet.fields['tema_1_fraqueza_' + i] = weak[i - 1] || '';
        play.editFrame(next).fellowship = { name: name.value.trim(), description: description.value,
          resources: resources.value, members: members.value, sheet };
        context.commit(next);
      }, output)));
    if (data.sheet) tools.append(button('Desenvolvimento da Comitiva', () => window.MistGrowthUI.open({
      fellowship: true,
      snapshot: () => play.frame(context.current()).fellowship.sheet,
      apply(next) {
        const updated = structuredClone(context.current());
        play.editFrame(updated).fellowship.sheet = next;
        context.commit(updated);
      },
    })));
    if (data.sheet) tools.append(button('Imprimir Comitiva', run(() => context.printText(data.name, [
      ['', data.description], ['Integrantes', data.members], ['Recursos comuns', data.resources],
      ['Tema', cardFields.tema_1_titulo], ['Missão', cardFields.tema_1_missao],
      ['Rótulos de Poder', labels('poder', 6)], ['Rótulos de Fraqueza', labels('fraqueza', 2)],
    ]), output)));
    if (data.sheet && context.publishFellowship) tools.append(button('Publicar Comitiva para a campanha', run(async () => {
      if (!confirm('Compartilhar a ficha da Comitiva com os integrantes desta campanha?')) return;
      const publicTags = growth.tags(growth.themes(data.sheet)[0]);
      const names = weak => publicTags.filter(tag => tag.weak === weak)
        .map(tag => tag.name + (tag.burned ? ' · usado' : '')).join('\n');
      await context.publishFellowship({
        name: data.name, description: data.description || '', members: data.members || '', resources: data.resources || '',
        theme: cardFields.tema_1_titulo || '', mission: cardFields.tema_1_missao || '',
        power: names(false), weakness: names(true),
      });
      output.textContent = 'Ficha da Comitiva publicada.';
    }, output)));
    context.open('Comitiva', tools, output);
  }
  window.MistCampaignTools = Object.freeze({ openPreparation, camp, fellowship });
})();
