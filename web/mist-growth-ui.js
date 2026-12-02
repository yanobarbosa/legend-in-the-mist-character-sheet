(() => {
  const ui = window.mistControls;
  const growth = window.mistGrowth;
  const dialog = ui.node(document, 'dialog', '', 'mist-story-dialog mist-growth-dialog');
  dialog.setAttribute('aria-labelledby', 'mist-growth-title');
  const el = (tag, text) => ui.node(document, tag, text);
  const button = (label, action) => ui.button(document, label, action);
  const input = (label, value, multi) => ui.input(document, label, value, multi);
  const select = (label, choices, value) => ui.select(document, label, choices, value);
  const field = (label, control) => ui.field(document, label, control);
  document.body.append(dialog);
  document.addEventListener('game-accountchange', () => { if (dialog.open) dialog.close(); });

  function open({ snapshot, apply, fellowship = false }) {
    const title = el('h2', fellowship ? 'Tema da Comitiva' : 'Desenvolvimento do Herói');
    title.id = 'mist-growth-title';
    const content = ui.node(document, 'div', '', 'mist-form');
    const error = ui.node(document, 'p', '', 'mist-story-feedback');
    error.setAttribute('role', 'status');
    const close = button('Fechar', () => dialog.close());
    dialog.replaceChildren(title, content, error, ui.dialogFooter(document, close));
    let currentTheme;
    function update(operation, confirmation) {
      return () => {
        error.textContent = '';
        try {
          if (confirmation && !confirm(confirmation)) return;
          const next = structuredClone(snapshot());
          operation(next);
          apply(next);
          draw();
        } catch (failure) { error.textContent = failure.message; }
      };
    }

    function draw() {
      const data = snapshot();
      const themes = growth.themes(data).filter(theme => !fellowship || theme.id === '1');
      if (!themes.some(theme => theme.id === currentTheme)) currentTheme = themes[0]?.id;
      const chooser = select('Tema', themes.map(theme => [theme.id, theme.fields.titulo || 'Tema ' + theme.id]), currentTheme);
      chooser.onchange = () => { currentTheme = chooser.value; draw(); };
      const theme = themes.find(theme => theme.id === currentTheme);
      content.replaceChildren(field('Tema', chooser));
      if (!theme) return;
      const form = ui.node(document, 'div', '', 'mist-form');
      const progress = theme.growth.progress || 0;
      const totals = ui.node(document, 'dl', '', 'mist-growth-progress');
      for (const [label, value] of [['Melhoria', growth.count(theme, 'melhoria') + '/3'],
        ['Marcos', growth.count(theme, 'marco') + '/3'], ['Abandono', growth.count(theme, 'abandono') + '/3'],
        ['Progressos disponíveis', String(progress)]]) {
        const item = el('div');
        item.append(el('dt', label), el('dd', value));
        totals.append(item);
      }
      form.append(totals);
      const accelerated = theme.growth.newborn && growth.tags(theme).filter(tag => !tag.weak).length < 3;
      const newPower = input('Novo Rótulo de Poder');
      if (accelerated) form.append(field('Novo Rótulo de Poder do Tema nascente', newPower));
      const improve = button(accelerated ? 'Adquirir Rótulo de Poder' : 'Marcar Melhoria',
        update(next => growth.improve(next, theme.id, newPower.value)));
      improve.dataset.variant = 'primary';
      form.append(improve);
      if (progress) {
        const options = [['poder', 'Novo Rótulo de Poder'], ['fraqueza', 'Novo Rótulo de Fraqueza'],
          ['removerFraqueza', 'Remover Fraqueza'], ['especial', 'Progresso Especial'],
          ['abandono', 'Zerar Abandono'], ['marco', 'Zerar Marcos'], ['ambos', 'Zerar Abandono e Marcos']];
        if (!fellowship) options.push(['promessa', 'Marcar Promessa']);
        const choice = select('Escolha de Progresso', options, options[0][0]);
        const name = input('Nome');
        const detail = input('Descrição do Progresso Especial', '', true);
        const uses = input('Usos ou recursos');
        const weak = select('Fraqueza', growth.tags(theme).filter(tag => tag.weak).map(tag => [tag.key, tag.name]));
        const rewrite = select('Reescrever um rótulo', [['', 'Manter os rótulos existentes'],
          ...growth.tags(theme).map(tag => [tag.key, tag.name])], '');
        const replacement = input('Novo texto do rótulo');
        const entries = [field('Nome', name), field('Descrição', detail), field('Usos ou recursos', uses),
          field('Fraqueza', weak), field('Novo texto', replacement)];
        const configure = () => {
          entries[0].hidden = !['poder', 'fraqueza', 'especial'].includes(choice.value);
          entries[1].hidden = entries[2].hidden = choice.value !== 'especial';
          entries[3].hidden = choice.value !== 'removerFraqueza';
          entries[4].hidden = !rewrite.value;
        };
        choice.onchange = rewrite.onchange = configure;
        configure();
        form.append(field('Escolha de Progresso', choice), ...entries.slice(0, 4),
          field('Reescrever um rótulo', rewrite), entries[4], button('Confirmar Progresso',
            update(next => growth.spend(next, theme.id, choice.value, { name: name.value, description: detail.value,
              uses: uses.value, tag: weak.value, rewrite: rewrite.value, replacement: replacement.value, fellowship }))));
      }

      if (theme.growth.special?.length) {
        const panel = ui.node(document, 'details', '', 'mist-form-section');
        panel.append(el('summary', 'Progressos Especiais'));
        for (const special of theme.growth.special) panel.append(el('p',
          [special.name, special.description, special.uses].filter(Boolean).join(' · ')));
        form.append(panel);
      }
      if (!fellowship) {
        const lifecycle = ui.node(document, 'details', '', 'mist-form-section');
        lifecycle.append(el('summary', 'Evolução e substituição'));
        if (growth.count(theme, 'marco') === 3) lifecycle.append(el('p', 'Este Tema está pronto para evoluir.'));
        if (growth.count(theme, 'abandono') === 3) lifecycle.append(el('p', 'Este Tema está pronto para ser substituído.'));
        const kind = select('Mudança do Tema', [['evoluir', 'Evoluir'], ['substituir', 'Substituir']], 'evoluir');
        const name = input('Novo título', theme.fields.titulo);
        const themeType = input('Novo tipo', theme.fields.tipo);
        const mission = input('Missão', theme.fields.missao, true);
        const weakness = input('Fraqueza inicial');
        const virtue = select('Virtude', [['origem', 'Origem'], ['aventura', 'Aventura'], ['grandeza', 'Grandeza']], theme.virtue || 'origem');
        const convert = input('Converter características excedentes');
        convert.type = 'checkbox';
        const weakField = field('Fraqueza inicial', weakness);
        const convertField = field('Converter características excedentes em Progressos (' + growth.excess(theme) + ')', convert);
        const configure = () => { weakField.hidden = kind.value !== 'substituir'; convertField.hidden = kind.value !== 'evoluir'; };
        kind.onchange = configure;
        configure();
        lifecycle.append(field('Mudança', kind), field('Título', name), field('Tipo', themeType), field('Virtude', virtue),
          field('Missão', mission), weakField, convertField, button('Confirmar mudança', update(next =>
            growth.transform(next, theme.id, { type: kind.value, name: name.value, themeType: themeType.value,
              mission: mission.value, weakness: weakness.value, virtue: virtue.value, convertExcess: convert.checked }),
          'Registrar esta mudança e guardar o Tema anterior no histórico?')));
        form.append(lifecycle);
      }

      const history = growth.existing(data);
      if (!fellowship) for (const entry of (history.realizations || []).filter(item => item.status === 'pendente')) {
        const panel = ui.node(document, 'details', '', 'mist-form-section');
        panel.append(el('summary', 'Momento de Realização pendente'));
        const choice = select('Realização', growth.realizations.map(value => [value, value]), growth.realizations[0]);
        const name = input('Nome da Quintessência');
        const description = input('Descrição da Realização', '', true);
        const effect = input('Efeito');
        const resources = input('Recursos');
        const limits = input('Limites');
        const current = input('Estado atual');
        const essence = [field('Nome', name), field('Efeito', effect), field('Recursos', resources), field('Limites', limits), field('Estado atual', current)];
        const configure = () => { for (const node of essence) node.hidden = choice.value !== 'Ganhar uma Quintessência'; };
        choice.onchange = configure;
        configure();
        panel.append(field('Realização', choice), field('Descrição', description), ...essence,
          button('Registrar Realização', update(next => growth.realize(next, entry.id, choice.value,
            { name: name.value, description: description.value, effect: effect.value, resources: resources.value,
              limits: limits.value, current: current.value }), 'Registrar a Realização escolhida?')));
        form.append(panel);
      }
      if (history.history?.length) {
        const past = ui.node(document, 'details', '', 'mist-form-section');
        past.append(el('summary', 'Histórico de desenvolvimento'));
        for (const entry of [...history.history].reverse()) {
          past.append(el('p', [entry.operation, entry.previous?.fields.titulo, entry.choice, entry.name].filter(Boolean).join(' · ')));
        }
        form.append(past);
      }
      content.append(form);
    }
    draw();
    if (!dialog.open) dialog.showModal();
    content.querySelector('select')?.focus({ preventScroll: true });
  }

  window.MistGrowthUI = Object.freeze({ open });
})();
