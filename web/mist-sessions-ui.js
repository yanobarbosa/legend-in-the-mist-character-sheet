const labels = new Map([
  ['estabelecer', 'Estabelecer'], ['acao', 'Ação'], ['consequencias', 'Consequências'],
  ['simples', 'Simples'], ['rapida', 'Rápida'], ['detalhada', 'Detalhada'], ['reacao', 'Reação'],
  ['pendente', 'Pendente'], ['aceita', 'Aceita'], ['recusada', 'Recusada'],
]);
const revealKinds = { cena: 'Cena', desafio: 'Desafio', rotulo: 'Rótulo', condicao: 'Condição',
  ameaca: 'Ameaça', pista: 'Pista', anotacao: 'Anotação', comitiva: 'Comitiva' };

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, task) {
  const node = element('button', text);
  node.type = 'button';
  node.onclick = task;
  return node;
}
function control(form, name, label, options = {}) {
  const wrap = element('label', label);
  const field = options.items ? element('select') : options.multi ? element('textarea') : element('input');
  field.name = name;
  field.required = Boolean(options.required);
  if (options.max) field.maxLength = options.max;
  if (options.items) field.replaceChildren(...options.items.map(([key, text]) => new Option(text, key)));
  field.value = options.value ?? '';
  wrap.append(field);
  form.append(wrap);
  return field;
}

const dialog = element('dialog', '', 'mist-story-dialog mist-session-dialog');
const actionDialog = element('dialog', '', 'mist-story-dialog mist-session-action');
document.body.append(actionDialog);
const heading = element('h2');
heading.id = 'mist-session-title';
dialog.setAttribute('aria-labelledby', heading.id);
const description = element('p');
const status = element('p', '', 'mist-session-status');
status.setAttribute('role', 'status');
const body = element('main');
const header = element('header');
const back = button('Sessões', () => { if (active) void showList(active); });
const close = button('Fechar', () => dialog.close());
header.append(heading, back, close);
dialog.append(header, description, status, body);
document.body.append(dialog);
let active;
let watches = [];

function stop() {
  for (const dispose of watches.splice(0)) dispose();
}
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  stop();
  active = null;
  body.replaceChildren();
});
document.addEventListener('game-accountchange', () => {
  if (actionDialog.open) actionDialog.close();
  if (dialog.open) dialog.close();
});

function sessionError(state, error) {
  if (state !== active) return;
  status.textContent = error.code === 'permission-denied' ? 'Você não tem acesso a esta sessão.' :
    error.code === 'unavailable' ? 'A conexão com a sessão está indisponível.' :
    error.message || 'Não foi possível acessar a sessão.';
}
function task(state, action) {
  return async event => {
    event?.preventDefault();
    if (state !== active || state.busy) return;
    state.busy = true;
    status.textContent = '';
    try { await action(); }
    catch (error) { sessionError(state, error); }
    finally { state.busy = false; }
  };
}
function submit(form, label, handler) {
  const submit = element('button', label);
  submit.type = 'submit';
  form.append(submit);
  form.onsubmit = handler;
}

async function showList(state) {
  stop();
  delete state.room;
  heading.textContent = 'Sessões compartilhadas';
  description.textContent = state.campaign.name;
  body.replaceChildren();
  back.hidden = true;
  status.textContent = 'Consultando sessões…';
  const listVersion = (state.listVersion ?? 0) + 1;
  state.listVersion = listVersion;
  try {
    const rooms = await state.api.list(state.campaign.id);
    if (state !== active || state.listVersion !== listVersion || state.room) return;
    status.textContent = '';
    if (state.narrator) {
      const form = element('form', '', 'mist-form');
      const title = control(form, 'title', 'Nome da sessão', { required: true, max: 100 });
      submit(form, 'Criar sessão', task(state, async () => {
        const name = title.value.trim();
        if (!name) throw new Error('Informe o nome da sessão.');
        await showRoom(state, await state.api.create(state.campaign.id, name));
      }));
      body.append(form);
    }
    const list = element('ul', '', 'mist-session-list');
    for (const room of rooms) {
      const item = element('li');
      item.append(element('strong', room.title), element('span', room.closed ? 'Encerrada' : 'Em andamento'),
        button('Abrir sessão', task(state, () => showRoom(state, room.id))));
      list.append(item);
    }
    body.append(list.children.length ? list : element('p', 'Nenhuma sessão nesta campanha.'));
  } catch (error) { sessionError(state, error); }
}
function section(title, ...children) {
  const node = element('section');
  node.append(element('h3', title), ...children);
  return node;
}
function disclosure(title, ...children) {
  const node = element('details', '', 'mist-session-disclosure');
  node.append(element('summary', title), ...children);
  return node;
}

async function showRoom(state, id) {
  stop();
  state.room = id;
  const campaign = state.campaign.id;
  const room = await state.api.get(campaign, id);
  if (state !== active || state.room !== id) return;
  if (!room) throw new Error('A sessão está indisponível.');
  heading.textContent = room.title;
  back.hidden = false;
  const info = element('div', '', 'mist-session-info');
  const actions = element('div', '', 'mist-session-actions');
  const revelations = element('ul', '', 'mist-session-list');
  const personal = element('ul', '', 'mist-session-list');
  const proposals = element('ul', '', 'mist-session-list');
  const team = element('div');
  const fellowship = section('Comitiva', team);
  fellowship.hidden = true;
  const admin = element('div');
  const own = state.narrator ? null : await state.api.member(campaign);
  if (state !== active || state.room !== id) return;
  if (!state.narrator && !own) throw new Error('Você já não participa desta campanha.');
  body.replaceChildren(actions, info, admin, section('Informações reveladas', revelations),
    fellowship, section(state.narrator ? 'Ações declaradas' : 'Minhas ações', proposals));
  if (own) body.insertBefore(section('Somente para você', personal), proposals.parentElement);

  let current = room;
  const connected = element('span');
  actions.append(connected);
  if (own) actions.append(button('Ver ficha do meu Herói', task(state, () => state.viewHero(own.character))));
  let retry;
  function updateRoom(next, cache) {
    if (state !== active || state.room !== id) return;
    connected.textContent = cache ? 'Conexão pendente' : next?.closed ? 'Sessão encerrada' : 'Conectada';
    if (cache || !next) return;
    current = next;
    heading.textContent = next.title;
    description.textContent = state.campaign.name + ' · ' + (labels.get(next.phase) || next.phase);
    info.replaceChildren();
    if (next.scene) info.append(section('Cena', element('p', next.scene)));
    if (next.stakes) info.append(section('O que está em jogo', element('p', next.stakes)));
    if (next.spotlight) info.append(section('Holofote', element('p', next.spotlight)));
    for (const form of admin.querySelectorAll('form')) form.hidden = next.closed;
    for (const control of actions.querySelectorAll('[data-needs-open]')) control.hidden = next.closed;
    if (!next.closed) retry?.();
  }

  function drawDetails(items, list, audience) {
    list.replaceChildren();
    for (const detail of items) {
      const item = element('li');
      item.append(element('strong', detail.name), element('span', revealKinds[detail.kind]), element('p', detail.text));
      if (state.narrator && !current.closed) item.append(button('Ocultar', task(state, () => state.api.hide(campaign, id, detail.id, audience))));
      list.append(item);
    }
    if (!list.children.length) list.append(element('li', 'Nenhuma informação revelada.'));
  }
  const fail = error => sessionError(state, error);
  watches.push(state.api.watchFellowship(campaign, (record, cache) => {
    if (cache || state !== active) return;
    fellowship.hidden = !record;
    team.replaceChildren();
    if (record) team.append(element('strong', record.name), ...[
      record.description, record.theme, record.mission, record.members, record.resources, record.power, record.weakness,
    ].filter(Boolean).map(value => element('p', value)));
  }, fail));
  const acl = () => {
    if (state !== active) return;
    stop();
    if (actionDialog.open) actionDialog.close();
    body.replaceChildren();
    status.textContent = 'Você já não participa desta campanha.';
  };
  if (state.narrator) {
    const open = button('Abrir Mesa compartilhada', task(state, async () => {
      const opened = await state.openTable(id, () => void openSessions(state.campaign, state, id));
      if (opened && dialog.open) dialog.close();
    }));
    open.dataset.needsOpen = '';
    const end = button('Encerrar sessão', task(state, async () => {
      if (confirm('Encerrar esta sessão para todos os integrantes?')) {
        await state.api.update(campaign, id, current.revision, { closed: true });
      }
    }));
    end.dataset.needsOpen = '';
    actions.append(open, end);

    const form = element('form', '', 'mist-form');
    const phase = control(form, 'phase', 'Fase', { items: ['estabelecer', 'acao', 'consequencias'].map(key => [key, labels.get(key)]), value: room.phase });
    const scene = control(form, 'scene', 'Descrição pública da cena', { multi: true, max: 5000, value: room.scene });
    const stakes = control(form, 'stakes', 'O que está em jogo', { multi: true, max: 2000, value: room.stakes });
    const spotlight = control(form, 'spotlight', 'Holofote', { max: 100, value: room.spotlight });
    let revision = room.revision;
    submit(form, 'Salvar informações públicas', task(state, async () => {
      await state.api.update(campaign, id, revision, { phase: phase.value, scene: scene.value.trim(),
        stakes: stakes.value.trim(), spotlight: spotlight.value.trim() });
      revision++;
      status.textContent = 'Informações atualizadas.';
    }));

    const reveal = element('form', '', 'mist-form');
    const kind = control(reveal, 'kind', 'Tipo', { items: Object.entries(revealKinds), value: 'cena' });
    const name = control(reveal, 'name', 'Título da informação', { max: 100, required: true });
    const text = control(reveal, 'text', 'Informação a revelar', { max: 5000, multi: true, required: true });
    const roster = await state.roster();
    if (state !== active || state.room !== id) return;
    const audience = control(reveal, 'audience', 'Quem pode ver', { items: [['', 'Toda a campanha'],
      ...roster.map(item => [item.owner, item.name])] });
    const direct = element('ul', '', 'mist-session-list');
    const directBox = section('Informações enviadas à pessoa selecionada', direct);
    directBox.hidden = true;
    const showDirect = target => {
      directBox.hidden = !target;
      recipientWatch?.();
      recipientWatch = !target ? null : state.api.watchDetails(campaign, id, target,
        (items, cache) => { if (!cache && target === audience.value) drawDetails(items, direct, target); }, fail);
    };
    let recipientWatch;
    watches.push(() => recipientWatch?.());
    audience.onchange = () => showDirect(audience.value);
    submit(reveal, 'Revelar informação', task(state, async () => {
      if (!name.value.trim() || !text.value.trim()) throw new Error('Preencha o título e o conteúdo.');
      await state.api.reveal(campaign, id, { name: name.value.trim(), text: text.value.trim(), kind: kind.value }, audience.value);
      name.value = text.value = '';
      status.textContent = 'Informação revelada.';
    }));
    admin.append(disclosure('Editar informações públicas', form), disclosure('Revelar informação', reveal, directBox));
  } else {
    let proposed;
    const conditions = element('ul', '', 'mist-session-list');
    const trends = section('Estado do meu Herói nesta cena', conditions);
    trends.hidden = true;
    body.insertBefore(trends, proposals.parentElement);
    const review = button('Revisar alterações da ficha', task(state, async () => {
      if (proposed) await state.reviewHero(proposed, () => dialog.close());
    }));
    review.hidden = true;
    actions.append(review);
    watches.push(state.api.watchReview(campaign, id, (offer, cache) => {
      if (cache || state !== active) return;
      proposed = offer?.hero === own.character ? offer : null;
      review.hidden = !proposed;
      trends.hidden = !proposed;
      conditions.replaceChildren();
      if (proposed) {
        try {
          const patch = JSON.parse(proposed.patch);
          for (const item of patch.conditions || []) conditions.append(element('li',
            item.name + (item.removed ? ' · removida' : '-' + window.mistRules.tier(item.marks))));
          for (const item of patch.tags || []) conditions.append(element('li', item.name));
          if (!conditions.children.length) conditions.append(element('li', 'Há alterações de desenvolvimento para revisar.'));
        } catch { trends.hidden = true; }
      }
    }, fail));

    const form = element('form', '', 'mist-form');
    const resolution = control(form, 'resolution', 'Resolução', { items: ['simples', 'rapida', 'detalhada', 'reacao']
      .map(key => [key, labels.get(key)]), value: 'simples' });
    const text = control(form, 'text', 'Descrição da ação', { required: true, max: 2000, multi: true });
    const objective = control(form, 'objective', 'Objetivo', { max: 500 });
    const key = ['mist:action', state.user, campaign, id].join(':');
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem(key)); } catch {}
    if (pending) {
      form.dataset.pending = 'true';
      text.value = pending.text;
      objective.value = pending.objective;
      resolution.value = pending.resolution;
    }
    let sending = false;
    const send = async () => {
      if (!pending || sending || current.closed || !navigator.onLine) return;
      sending = true;
      try {
        const { operation, ...values } = pending;
        await state.api.declare(campaign, id, operation, values);
        sessionStorage.removeItem(key);
        pending = null;
        text.value = objective.value = '';
        delete form.dataset.pending;
        if (state === active) status.textContent = 'Ação enviada para a Narradora.';
      } catch (error) { sessionError(state, error); }
      finally { sending = false; }
    };
    retry = () => { if (pending) void send(); };
    const queue = async values => {
      if (pending) throw new Error('Uma ação já está pendente neste dispositivo. Aguarde a confirmação.');
      pending = { operation: state.api.newOperation(), ...values };
      sessionStorage.setItem(key, JSON.stringify(pending));
      form.dataset.pending = 'true';
      status.textContent = 'Ação pendente neste dispositivo.';
      await send();
    };
    const assist = button('Assistente de ações e rolagens', task(state, async () => {
      if (pending) throw new Error('Aguarde a confirmação da ação pendente.');
      const record = await state.readHero(own.character);
      if (!record || state !== active) return;
      const scene = window.mistRules.newScene(current.title);
      const sheet = JSON.parse(record.sheet);
      const hero = window.mistRules.addHero(scene, sheet, record.name);
      if (proposed) {
        const patch = JSON.parse(proposed.patch);
        hero.conditions = (patch.conditions || []).filter(item => !item.removed)
          .map(item => window.mistRules.condition(item));
        for (const tag of patch.tags || []) if (!scene.tags.some(item => item.id === tag.id)) {
          scene.tags.push(window.mistRules.storyTag(tag, { id: hero.id, type: 'hero', sceneId: scene.id }));
        }
      }
      const feedback = element('p', '', 'mist-session-status');
      feedback.setAttribute('role', 'status');
      window.MistPlayUI.assist({
        scene, author: state.user, current: () => scene, name: item => item?.name || '',
        hero: () => sheet,
        open(label, ...content) {
          actionDialog.setAttribute('aria-label', label);
          actionDialog.replaceChildren(element('h2', label), ...content,
            element('p', 'Dados digitais gerados neste cliente. O resultado e os gastos serão enviados para revisão.'),
            feedback, button('Fechar', () => actionDialog.close()));
          if (!actionDialog.open) actionDialog.showModal();
        },
        async commit(next) {
          const action = window.mistPlay.events(next).at(-1);
          const effectText = action.effects.map(effect => window.mistPlay.effectNames[effect.type] +
            ' · ' + effect.name + ' · ' + window.mistPlay.effectCost(effect) + ' Poder').join('\n');
          if (action.name.length > 2000 || action.objective.length > 500 || effectText.length > 6000) {
            feedback.textContent = 'Reduza a descrição, o objetivo ou a lista de Efeitos.';
            return;
          }
          const values = { text: action.name, objective: action.objective, resolution: action.mode };
          if (effectText) values.effects = effectText;
          if (action.result) {
            const { dice, power, total } = action.result;
            values.roll = { first: dice[0], second: dice[1], power, total, source: action.source };
          }
          try {
            await queue(values);
            actionDialog.close();
          } catch (error) {
            feedback.textContent = error.message;
          }
        },
      }, { actor: hero.id });
    }));
    assist.dataset.needsOpen = '';
    actions.append(assist);
    window.addEventListener('online', retry);
    watches.push(() => window.removeEventListener('online', retry));
    submit(form, 'Enviar ação', task(state, async () => {
      if (pending) { await send(); return; }
      if (!text.value.trim()) throw new Error('Descreva a ação.');
      await queue({ text: text.value.trim(), objective: objective.value.trim(), resolution: resolution.value });
    }));
    admin.append(section('Declarar ação', form));
    watches.push(state.api.watchMember(campaign, (link, cache) => { if (!cache && !link) acl(); }, fail));
    watches.push(state.api.watchDetails(campaign, id, state.user, (items, cache) => {
      if (!cache && state === active) drawDetails(items, personal);
    }, fail));
  }
  watches.push(state.api.watchDetails(campaign, id, '', (items, cache) => {
    if (!cache && state === active) drawDetails(items, revelations);
  }, fail));
  watches.push(state.api.watchDeclarations(campaign, id, state.narrator, (rows, cache) => {
    if (cache || state !== active) return;
    proposals.replaceChildren(...rows.map(row => {
      const item = element('li');
      item.append(element('strong', labels.get(row.resolution)), element('span', labels.get(row.status)),
        element('p', row.text));
      if (row.objective) item.append(element('p', 'Objetivo: ' + row.objective));
      if (row.roll) item.append(element('p', 'Dados ' + row.roll.first + ' e ' + row.roll.second +
        ' · Poder ' + row.roll.power + ' · Total ' + row.roll.total + ' · ' + row.roll.source));
      if (row.effects) item.append(element('p', row.effects));
      if (state.narrator && row.status === 'pendente' && !current.closed) {
        item.append(button('Aceitar', task(state, () => state.api.decide(campaign, id, row.id, 'aceita'))),
          button('Recusar', task(state, () => state.api.decide(campaign, id, row.id, 'recusada'))));
      }
      return item;
    }));
    if (!proposals.children.length) proposals.append(element('li', 'Nenhuma ação declarada.'));
  }, fail));
  watches.push(state.api.watchRoom(campaign, id, updateRoom, fail));
  updateRoom(room, false);
  if (own) {
    try {
      const hero = await state.readHero(own.character);
      if (state === active && state.room === id && hero?.name)
        actions.prepend(element('strong', hero.name));
    } catch (error) { sessionError(state, error); }
  }
}

export async function openSessions(campaign, options, room) {
  if (!campaign?.id) return;
  stop();
  active = { ...options, campaign, busy: false };
  const state = active;
  status.textContent = '';
  if (!dialog.open) dialog.showModal();
  try {
    if (room) await showRoom(state, room);
    else await showList(state);
  } catch (error) { sessionError(state, error); }
}
