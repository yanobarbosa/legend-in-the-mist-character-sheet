(() => {
  const play = window.mistPlay;
  const rules = window.mistRules;
  const ui = window.mistControls;
  const labels = {
    estabelecer: 'Estabelecer', acao: 'Ação', consequencias: 'Consequências', simples: 'Simples',
    rapida: 'Rápida', detalhada: 'Detalhada', reacao: 'Reação', preparada: 'Preparada',
    anunciada: 'Anunciada', pendente: 'Pendente', evitada: 'Evitada', adiada: 'Adiada',
    modificada: 'Modificada', concretizada: 'Concretizada', cancelada: 'Cancelada',
    clean: 'Sucesso sem Consequências', cost: 'Sucesso com Consequências', failure: 'Consequências sem Sucesso',
    ameaca: 'Ameaça', consequencia: 'Consequência', nota: 'Anotação', correcao: 'Correção',
  };
  const el = (tag, text, className) => ui.node(document, tag, text, className);
  const button = (label, action) => ui.button(document, label, action);
  const field = (label, input) => ui.field(document, label, input);
  const options = (label, records, start) => ui.select(document, label, records, start);
  const toggle = label => {
    const check = ui.input(document, label);
    check.type = 'checkbox';
    return check;
  };
  const holder = (...nodes) => {
    const result = el('div', '', 'mist-controls mist-play-controls');
    result.append(...nodes);
    return result;
  };
  function number(label, value, min, max) {
    const control = ui.input(document, label, value);
    control.type = 'number';
    control.min = min;
    control.max = max;
    return control;
  }
  function pickLabels(label, values, value) {
    return options(label, values.map(key => [key, labels[key] || key]), value);
  }
  function endpoint(scene) {
    return [rules.owner(scene, scene.id), ...scene.elements.flatMap(item => [item, ...(item.groups || [])])];
  }
  function status() {
    const response = el('p', '', 'mist-play-feedback');
    response.setAttribute('role', 'status');
    return response;
  }
  function guard(output, callback) {
    return () => {
      output.textContent = '';
      try { return callback(); }
      catch (error) { output.textContent = error.message; return null; }
    };
  }
  async function publish(context, output, values) {
    try {
      if (!confirm('Revelar este registro para todos os jogadores da campanha?')) return;
      await context.reveal(values);
      output.textContent = 'Registro revelado.';
    } catch (error) {
      output.textContent = error.message || 'Não foi possível revelar o registro.';
    }
  }

  function effectForm(scene, context, output, effects, imminent = () => []) {
    const details = el('details', '', 'mist-play-effects');
    const form = el('div', '', 'mist-form');
    const type = options('Tipo de Efeito', Object.entries(play.effectNames), 'tag');
    const owner = options('Alvo do Efeito', endpoint(scene).map(item => [item.id, context.name(item)]), scene.id);
    const name = ui.input(document, 'Nome do Efeito');
    const amount = number('Qualificador', 1, 1, 6);
    const targetTag = options('Rótulo a riscar', scene.tags.filter(rules.active).map(tag => [tag.id, tag.name]));
    const pending = options('Efeito iminente', []);
    const limit = options('Limite associado', [['', 'Sem Limite vinculado']]);
    const main = toggle('Propósito principal');
    const list = el('ol');
    const rows = new Map(Object.entries({ owner, name, amount, targetTag, pending, limit })
      .map(([key, control]) => [key, field(control.getAttribute('aria-label'), control)]));
    function configure() {
      const scratch = type.value === 'scratch';
      const conclusion = ['discover', 'feat'].includes(type.value);
      const avoid = ['avoidTag', 'avoidCondition'].includes(type.value);
      rows.get('owner').hidden = scratch || conclusion || avoid;
      rows.get('name').hidden = scratch || avoid;
      rows.get('amount').hidden = !['apply', 'reduce', 'avoidCondition'].includes(type.value);
      rows.get('targetTag').hidden = !scratch;
      rows.get('pending').hidden = !avoid;
      const formerLimit = limit.value;
      const limits = play.limitsFor(scene, owner.value);
      limit.replaceChildren(new Option('Sem Limite vinculado', ''),
        ...limits.map(item => new Option(item.name + ' · ' + item.value, item.id)));
      if (limits.some(item => item.id === formerLimit)) limit.value = formerLimit;
      rows.get('limit').hidden = type.value !== 'apply' || !limits.length;
      if (avoid) pending.replaceChildren(...imminent().filter(item =>
        item.type === (type.value === 'avoidTag' ? 'tag' : 'apply')).map(item => new Option(item.name, item.id)));
    }
    function draw() {
      list.replaceChildren(...effects.map((effect, index) => {
        const item = el('li', play.effectNames[effect.type] + ' · ' + effect.name + ' · ' + play.effectCost(effect) + ' Poder');
        item.append(button('Remover', () => { effects.splice(index, 1); draw(); }));
        return item;
      }));
    }
    const add = button('Adicionar Efeito', guard(output, () => {
      const effect = { id: rules.id(), type: type.value, owner: owner.value, name: name.value.trim(),
        tier: Number(amount.value), main: main.checked };
      if (effect.type === 'apply' && limit.value) effect.limit = limit.value;
      if (effect.type === 'scratch') {
        const tag = scene.tags.find(item => item.id === targetTag.value);
        if (!tag) throw new Error('Escolha um rótulo.');
        Object.assign(effect, { name: tag.name, owner: tag.ownerId, tag: tag.id, singleUse: tag.singleUse });
      }
      if (['avoidTag', 'avoidCondition'].includes(effect.type)) {
        const record = imminent().find(item => item.id === pending.value);
        if (!record) throw new Error('Escolha uma Consequência iminente.');
        Object.assign(effect, { name: record.name, imminent: record.id });
      }
      if (!effect.name) throw new Error('Informe o nome do Efeito.');
      play.effectCost(effect);
      effects.push(effect);
      draw();
      name.value = '';
    }));
    form.append(field('Tipo de Efeito', type), ...rows.values(), field('Propósito principal', main), add, list);
    details.append(el('summary', 'Efeitos'), form);
    type.onchange = owner.onchange = configure;
    configure();
    draw();
    return { details, configure };
  }

  function assist(context, preset = {}) {
    const scene = context.scene;
    const form = el('div', '', 'mist-form mist-action-form');
    const output = status();
    const point = el('p', '', 'mist-play-power');
    const description = ui.input(document, 'Descrição da ação', preset.description || '', true);
    const objective = ui.input(document, 'Objetivo', preset.objective || '');
    const actor = options('Herói da ação', [['', 'Sem Herói selecionado'],
      ...scene.elements.filter(item => item.type === 'hero').map(item => [item.id, context.name(item)])], preset.actor || '');
    const mode = pickLabels('Maneira de resolução', play.modes, preset.mode || 'detalhada');
    const virtue = options('Relação de Virtude', [['-6', 'Extremamente ameaçado (−6)'], ['-3', 'Ameaçado (−3)'],
      ['0', 'Equivalente (0)'], ['3', 'Favorecido (+3)'], ['6', 'Extremamente favorecido (+6)']], '0');
    const granted = number('Poder concedido pela Narradora', 0, 0, 99);
    const physical = [number('Primeiro dado físico', '', 1, 6), number('Segundo dado físico', '', 1, 6)];
    const eligible = play.threats(scene).filter(item => item.reaction && !item.reacted && !play.finalThreat(item.status));
    const address = options('Ameaça para a Reação', [['', 'Selecione a Ameaça'],
      ...eligible.map(item => [item.id, item.description])], preset.threat || '');
    const tags = el('details', '', 'mist-play-select');
    const conditions = el('details', '', 'mist-play-select');
    tags.append(el('summary', 'Rótulos relevantes'));
    conditions.append(el('summary', 'Condições relevantes'));
    const personalTags = el('div');
    const personalConditions = el('div');
    const newbornFields = el('div');
    const tagRows = new Map();
    for (const tag of scene.tags.filter(tag => rules.active(tag) && !tag.needsClassification)) {
      const theme = tag.ownerType === 'theme' && rules.owner(scene, tag.ownerId);
      if (theme && !rules.active(rules.themeTitle(scene, theme) || {})) continue;
      const title = tag.name + ' · ' + context.name(rules.owner(scene, tag.ownerId));
      const select = options(title, [['', 'Não invocado'], ['help', 'Útil +1'], ['hinder', 'Prejudicial −1']]);
      tagRows.set(tag, select);
      tags.append(field(title, select));
    }
    const conditionRows = [];
    for (const owner of endpoint(scene)) {
      for (const record of (owner.conditions || []).filter(item => !item.removed && rules.tier(item.marks))) {
        const title = record.name + '-' + rules.tier(record.marks) + ' · ' + context.name(owner);
        const select = options(title, [['', 'Fora da ação'], ['help', 'Favorável'], ['hinder', 'Prejudicial']]);
        conditionRows.push({ owner: owner.id, record, select });
        conditions.append(field(title, select));
      }
    }
    tags.append(personalTags, newbornFields);
    conditions.append(personalConditions);
    const effects = [];
    const spending = effectForm(scene, context, output, effects, () => eligible.find(item => item.id === address.value)?.effects || []);
    let digital;
    const roll = button('Rolar 2d6', () => {
      digital = play.rollDice();
      roll.disabled = true;
      physical.forEach((field, index) => { field.value = digital[index]; field.readOnly = true; });
      display();
    });
    const canBurn = tag => tag.source ? tag.canBurn : !tag.hindering && !tag.singleUse &&
      rules.heroOwnsTag(tag, actor.value, scene);
    const ownedRows = new Map();
    let baseRows = [];
    const newborn = new Map();
    let selectedActor;
    function refreshActor() {
      if (actor.value === selectedActor) return;
      selectedActor = actor.value;
      ownedRows.clear();
      personalTags.replaceChildren();
      personalConditions.replaceChildren();
      newborn.clear();
      newbornFields.replaceChildren();
      const sheet = context.hero(actor.value);
      for (const tag of play.permanentTags(scene, actor.value, sheet)) {
        const title = tag.name + ' · ' + tag.origin;
        const selector = options(title, [['', 'Não invocado'], ['help', 'Útil +1'], ['hinder', 'Prejudicial −1']]);
        ownedRows.set(tag, selector);
        personalTags.append(field(title, selector));
      }
      const actorSheet = rules.owner(scene, actor.value)?.sessionHero || sheet;
      if (actorSheet) for (const theme of window.mistGrowth.themes(actorSheet).filter(item => item.growth.newborn)) {
        const label = 'Novo Rótulo de Poder · ' + theme.fields.titulo;
        const input = ui.input(document, label);
        newborn.set(theme.id, input);
        newbornFields.append(field(label, input));
      }
      baseRows = play.baseConditions(scene, actor.value, sheet).map(record => {
        const title = record.name + '-' + rules.tier(record.marks) + ' · Ficha do Herói';
        const selector = options(title, [['', 'Fora da ação'], ['help', 'Favorável'], ['hinder', 'Prejudicial']]);
        personalConditions.append(field(title, selector));
        return { owner: actor.value, record, select: selector };
      });
    }
    const selection = () => [...tagRows, ...ownedRows].filter(([, select]) => select.value)
      .map(([tag, select]) => ({ id: tag.id, use: select.value, canBurn: canBurn(tag) }));
    const conditionSelection = () => [...conditionRows, ...baseRows].filter(row => row.select.value)
      .map(row => ({ id: row.record.id, owner: row.owner, tier: rules.tier(row.record.marks), use: row.select.value }));

    const compute = () => {
      const basic = mode.value === 'simples';
      const { power, ...part } = play.calculate(selection(), conditionSelection(), basic ? 0 : Number(virtue.value));
      const result = !basic && physical.every(field => field.value) ? play.resolveRoll(physical.map(field => Number(field.value)), power) : null;
      const available = basic || result ? play.budget(mode.value, result?.outcome, power, Number(granted.value)) : 0;
      return { power, part, result, available };
    };
    function display() {
      try {
        const { power, part, result, available } = compute();
        point.textContent = 'Poder ' + power + ' · Rótulos +' + part.useful + ' −' + part.hindering +
          ' · Queima +' + part.burned + ' · Condições +' + part.favorable + ' −' + part.adverse + ' · Virtude ' + part.virtue +
          (result ? ' · Total ' + result.total + ' · ' + labels[result.outcome] : '') + ' · Gastos disponíveis ' + available;
      } catch (error) { point.textContent = error.message; }
    }
    function configure() {
      refreshActor();
      const basic = mode.value === 'simples';
      for (const control of [virtue, ...physical]) control.parentElement.hidden = basic;
      granted.parentElement.hidden = !basic;
      address.parentElement.hidden = mode.value !== 'reacao';
      roll.hidden = basic;
      spending.details.hidden = mode.value === 'rapida';
      for (const [tag, select] of [...tagRows, ...ownedRows]) {
        const eligible = canBurn(tag);
        const burning = [...select.options].find(option => option.value === 'burn');
        if (eligible && !burning) select.append(new Option('Queimar +3', 'burn'));
        else if (!eligible && burning) burning.remove();
      }
      spending.configure();
      display();
    }

    const operation = rules.id();
    const confirmAction = button('Revisar ação', guard(output, () => {
      if (scene !== context.current()) throw new Error('A cena mudou. Reabra o assistente para aplicar a ação.');
      const request = { id: operation, mode: mode.value, actor: actor.value, description: description.value,
        objective: objective.value, tags: selection(), conditions: conditionSelection(), virtue: Number(virtue.value),
        dice: mode.value === 'simples' ? [] : physical.map(field => Number(field.value)), granted: Number(granted.value),
        source: digital ? 'digital' : mode.value === 'simples' ? 'manual' : 'dados físicos', effects: structuredClone(effects),
        threat: address.value, author: context.author || '', heroSheet: context.hero(actor.value),
        newborn: Object.fromEntries([...newborn].map(([id, field]) => [id, field.value])) };
      const next = play.confirmAction(scene, request);
      const entry = play.events(next).at(-1);
      const summary = el('div', '', 'mist-action-review');
      summary.append(el('p', entry.name));
      if (entry.result) summary.append(el('p', entry.result.dice.join(' + ') + ' · ' + labels[entry.result.outcome] + ' · Total ' + entry.result.total));
      const details = el('ul');
      for (const effect of effects) {
        const target = rules.owner(scene, effect.owner);
        details.append(el('li', play.effectNames[effect.type] + ' · ' + effect.name +
          (target ? ' · ' + context.name(target) : '') + ' · ' + play.effectCost(effect) + ' Poder'));
      }
      summary.append(details, el('p', entry.spent + ' de Poder usados · ' + entry.remaining + ' restantes'));
      for (const limit of entry.limitsReached) summary.append(el('p', 'Limite atingido · ' + limit.name + ' ' + limit.value +
        ' · ' + context.name(rules.owner(scene, limit.owner)) + '. Defina o desfecho na ficção.'));
      summary.append(holder(button('Voltar à ação', () => context.open('Assistente de ações', form)),
        button('Confirmar ação', () => { if (scene === context.current()) context.commit(next); })));
      context.open('Revisar ação', summary);
    }));
    form.append(field('Herói da ação', actor), field('Descrição da ação', description), field('Objetivo', objective),
      field('Maneira de resolução', mode), field('Ameaça para a Reação', address), tags, conditions,
      field('Relação de Virtude', virtue), field('Poder concedido pela Narradora', granted),
      field('Primeiro dado físico', physical[0]), field('Segundo dado físico', physical[1]), roll, point,
      spending.details, confirmAction, output);
    form.addEventListener('input', display);
    [actor, mode, address].forEach(field => field.addEventListener('change', configure));
    configure();
    context.open('Assistente de ações', form);
  }

  function threatEditor(context, draft = {}) {
    const scene = context.scene;
    const form = el('div', '', 'mist-form');
    const output = status();
    const description = ui.input(document, 'Descrição da Ameaça', draft.description || '');
    const consequence = ui.input(document, 'Consequência prevista', draft.consequence || '', true);
    const source = options('Origem', endpoint(scene).map(item => [item.id, context.name(item)]), draft.sourceId || scene.id);
    const target = options('Alvos', endpoint(scene).map(item => [item.id, context.name(item)]));
    target.multiple = true;
    for (const option of target.options) option.selected = draft.targets?.includes(option.value) || false;
    const state = pickLabels('Estado da Ameaça', play.threatStates.filter(key => key !== 'concretizada'), draft.status || 'preparada');
    const reaction = toggle('Permitir Reação');
    reaction.checked = Boolean(draft.reaction);
    const effects = structuredClone(draft.effects || []);
    const spending = effectForm(scene, context, output, effects);
    const submit = button('Salvar Ameaça', guard(output, () => context.commit(play.saveThreat(scene, {
      id: draft.id || rules.id(), description: description.value.trim(), consequence: consequence.value.trim(),
      sourceId: source.value, targets: [...target.selectedOptions].map(option => option.value),
      effects, status: state.value, reaction: reaction.checked, visibility: 'private',
    }))));
    form.append(field('Descrição da Ameaça', description), field('Origem', source), field('Alvos', target),
      field('Consequência prevista', consequence), field('Estado da Ameaça', state), field('Permitir Reação', reaction),
      spending.details, submit, output);
    context.open('Ameaça', form);
  }

  function threatList(context) {
    const output = status();
    const list = el('ul', '', 'mist-play-history');
    for (const threat of play.threats(context.scene)) {
      const item = el('li');
      item.append(el('strong', threat.description), el('p', labels[threat.status] + ' · ' + threat.consequence));
      for (const effect of threat.effects || []) {
        const target = rules.owner(context.scene, effect.owner);
        item.append(el('p', play.effectNames[effect.type] + ' · ' + effect.name + (target ? ' · ' + context.name(target) : '') +
          (['apply', 'reduce'].includes(effect.type) ? '-' + effect.tier : '')));
      }
      if (!play.finalThreat(threat.status)) {
        const actions = holder(button('Alterar Ameaça', () => threatEditor(context, threat)));
        if (threat.reaction && !threat.reacted) actions.append(button('Abrir Reação', () => assist(context, { mode: 'reacao', threat: threat.id })));
        actions.append(button('Concretizar', guard(output, () => {
          if (confirm('Aplicar a Consequência e os Efeitos mostrados?')) context.commit(play.concretize(context.scene, threat.id));
        })));
        item.append(actions);
      }
      if (context.reveal && threat.status !== 'preparada') {
        item.append(button('Revelar Ameaça', () => publish(context, output, {
          id: threat.id, kind: 'ameaca', name: threat.description.slice(0, 100), text: threat.description,
        })));
      }
      list.append(item);
    }
    context.open('Ameaças', button('Nova Ameaça', () => threatEditor(context)), list, output);
  }

  function narrative(context) {
    const form = el('div', '', 'mist-form');
    const data = play.frame(context.scene);
    const description = ui.input(document, 'Descrição da cena', data.description, true);
    const stakes = ui.input(document, 'O que está em jogo', data.stakes, true);
    const phase = pickLabels('Fase', play.phases, data.phase);
    const spotlight = options('Holofote', [['', 'Sem holofote'], ...context.scene.elements
      .filter(item => item.type === 'hero').map(item => [item.id, context.name(item)])], data.spotlight);
    form.append(field('Descrição da cena', description), field('O que está em jogo', stakes), field('Fase', phase),
      field('Holofote', spotlight), button('Salvar condução', () => {
        const next = structuredClone(context.scene);
        Object.assign(play.editFrame(next), { description: description.value, stakes: stakes.value,
          phase: phase.value, spotlight: spotlight.value });
        play.event(next, { id: rules.id(), type: 'cena', name: labels[phase.value], actor: spotlight.value });
        context.commit(next);
      }));
    context.open('Condução da cena', form);
  }

  function history(context) {
    const events = play.events(context.scene);
    const search = ui.input(document, 'Buscar no histórico');
    const select = options('Tipo de evento', [['', 'Todos os tipos'], ...[...new Set(events.map(item => item.type))]
      .map(type => [type, labels[type] || type])], '');
    const list = el('ul', '', 'mist-play-history');
    const note = ui.input(document, 'Anotação de histórico', '', true);
    const output = status();
    const eventLine = entry => (labels[entry.type] || entry.type) + ' · ' + entry.name +
      (entry.result ? ' · ' + labels[entry.result.outcome] + ' · Total ' + entry.result.total : '');
    function draw() {
      const term = search.value.trim().toLocaleLowerCase('pt-BR');
      list.replaceChildren(...events.filter(entry => (!select.value || entry.type === select.value) &&
        [eventLine(entry), entry.actor && context.name(rules.owner(context.scene, entry.actor))].some(
          value => value && value.toLocaleLowerCase('pt-BR').includes(term))).reverse().map(entry => {
        const item = el('li', eventLine(entry));
        item.append(el('p', new Date(entry.time).toLocaleString('pt-BR')));
        if (entry.reversible && entry.changes?.length && !events.some(later => later.compensated === entry.id)) {
          item.append(button('Reverter efeitos', guard(output, () => { if (confirm('Reverter os efeitos mecânicos deste evento?')) {
            context.commit(play.compensate(context.scene, entry.id));
          } })));
        }
        if (context.reveal) item.append(button('Revelar este evento', () => publish(context, output, {
          id: entry.id, kind: 'anotacao', name: (labels[entry.type] || entry.type).slice(0, 100), text: eventLine(entry).slice(0, 5000),
        })));
        return item;
      }));
    }
    search.oninput = select.onchange = draw;
    draw();
    context.open('Histórico da cena', holder(field('Buscar', search), field('Tipo de evento', select)),
      list, field('Anotação', note), holder(button('Registrar anotação', () => {
        if (!note.value.trim()) return;
        const next = structuredClone(context.scene);
        play.event(next, { id: rules.id(), type: 'nota', name: note.value.trim() });
        context.commit(next);
      }), button('Gerar resumo', () => {
        const text = ui.input(document, 'Resumo editável', context.scene.name + '\n\n' + events.map(eventLine).join('\n'), true);
        context.open('Resumo da cena', field('Resumo editável', text),
          holder(button('Exportar resumo', () => context.download(text.value)),
            button('Imprimir resumo', guard(output, () => context.printText('Resumo · ' + context.scene.name, [['', text.value]])))),
          output);
      })), output);
  }

  window.MistPlayUI = Object.freeze({
    assist,
    threatEditor,
    panel(context) {
      const frame = play.frame(context.scene);
      const focus = frame.spotlight && rules.owner(context.scene, frame.spotlight);
      return holder(el('strong', labels[frame.phase] || 'Estabelecer'),
        ...(focus ? [el('span', 'Holofote · ' + context.name(focus))] : []),
        button('Condução da cena', () => narrative(context)), button('Assistente de ações', () => assist(context)),
        button('Ameaças', () => threatList(context)), button('Histórico', () => history(context)));
    },
  });
})();
