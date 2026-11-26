import { getDraft, listDrafts, removeDraft, writeDraft } from './sheet-drafts.js';
import { differences } from './sheet-diff.js';

const el = id => document.getElementById(id);
const dialog = el('campaigns-dialog');
const viewer = el('cloud-viewer');
const comparison = el('cloud-comparison');
const joinForm = el('cloud-join');
const saveForm = el('cloud-save');
const tokenPattern = /^[a-f0-9]{32}$/;
let pendingInvite;
let pendingShare;
let store;
let auth;
let user;
let invite;
let editing;
let reviewed;
let draftWrites = Promise.resolve();
let busy = false;
let characters = [];
let rosterCampaign;
let publicAfter;
const publicPageSize = 30;
const visibilityNames = {
  private: 'Privada', public: 'Pública', campaign: 'Jogadores da campanha', link: 'Por link',
};

function status(message = '', error = false) {
  const output = el('cloud-status');
  output.textContent = message;
  output.dataset.error = String(error);
}

function open() {
  if (!dialog.open) dialog.showModal();
}

function message(error) {
  if (error.code === 'sheet-revision-changed') return error.message;
  const messages = {
    'permission-denied': 'Acesso indisponível. A permissão pode ter mudado ou o link pode ter expirado.',
    unavailable: 'O Firebase está indisponível. Verifique sua conexão.',
    'auth/invalid-credential': 'E-mail ou senha inválidos.',
    'auth/email-already-in-use': 'Já existe uma conta com esse e-mail.',
    'auth/invalid-email': 'Informe um e-mail válido.',
    'auth/weak-password': 'A senha precisa ter pelo menos seis caracteres.',
    'auth/network-request-failed': 'Não foi possível conectar ao serviço de login.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde e tente novamente.',
    'auth/popup-blocked': 'Permita pop-ups para entrar com Google.',
    'auth/popup-closed-by-user': 'O login com Google foi fechado.',
    'auth/account-exists-with-different-credential': 'Esta conta já usa outro método de acesso. Entre com o método original.',
  };
  return messages[error.code] || (error.code ? 'Falha ao acessar o Firebase. Tente novamente.' : error.message);
}

async function action(task) {
  if (busy) return;
  busy = true;
  dialog.setAttribute('aria-busy', 'true');
  status();
  try {
    await task();
  } catch (error) {
    status(message(error), true);
  } finally {
    busy = false;
    dialog.removeAttribute('aria-busy');
  }
}

function submit(id, task) {
  el(id).addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    action(() => task(values, event.submitter?.value, form));
  });
}

function button(label, task) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.addEventListener('click', () => action(task));
  return node;
}

function row(label, ...actions) {
  const item = document.createElement('li');
  const controls = document.createElement('div');
  controls.className = 'cloud-row';
  controls.append(...actions);
  item.append(document.createTextNode(label), controls);
  return item;
}

function list(id, rows, empty) {
  const placeholder = document.createElement('li');
  placeholder.textContent = empty;
  el(id).replaceChildren(...(rows.length ? rows : [placeholder]));
}

function link(type, token) {
  const url = new URL(location.pathname, location.origin);
  url.hash = new URLSearchParams({ [type]: token }).toString();
  el('cloud-link-value').value = url.href;
  el('cloud-link').hidden = false;
  el('cloud-link-value').select();
}

function clearLink() {
  el('cloud-link').hidden = true;
  el('cloud-link-value').value = '';
}

function clearFragment() {
  history.replaceState(history.state, '', location.pathname + location.search);
}

function selectedKind() {
  return el('tab-agressores').getAttribute('aria-selected') === 'true' ? 'agressores' : 'herois';
}

function editorFrame(kind) {
  const cloud = el('cloud-editor-frame');
  return cloud?.dataset.kind === kind ? cloud : el(kind);
}

function readSheet(frame, kind) {
  const api = frame?.contentWindow?.sheetSnapshot;
  if (!api) throw new Error('Aguarde o carregamento da ficha.');
  const data = api.snapshot();
  const name = kind === 'herois' ? data.fields.nome : data.name;
  return { name: String(name || '').trim(), sheet: JSON.stringify(data) };
}

function editingControls() {
  const kind = selectedKind();
  const active = editing?.kind === kind ? editing : null;
  el('cloud-editing').hidden = !active;
  el('cloud-editing').textContent = active ?
    (active.pending ? 'Alterações pendentes · ' : 'Ficha da conta · ') + (active.name || 'Sem nome') : '';
  el('cloud-visibility').hidden = kind !== 'herois';
  el('cloud-stage').textContent = active ? 'Duplicar como ficha pendente' : 'Adicionar ficha atual à sincronização';
  saveForm.elements.visibility.value = active?.visibility || 'private';
}

function closeEditor() {
  el('cloud-editor-frame')?.remove();
  editing = null;
  document.dispatchEvent(new Event('editorchange'));
  el('cloud-editor-close').hidden = true;
  editingControls();
}

function standaloneEditor(kind, readOnly) {
  const original = el(kind).srcdoc;
  if (!original.includes('window.sheetSnapshot=')) throw new Error('Aguarde o carregamento da ficha.');
  const editor = readOnly ? original.replace('<body ', '<body class="editor-viewer" ') : original;
  return editor.replace('</head>',
    '<script>window.skipLocalLibrary=true;</script><style>#localLibrary{display:none!important}</style></head>');
}

function loadFrame(frame, kind, readOnly = false) {
  const source = standaloneEditor(kind, readOnly);
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  frame.srcdoc = source;
  return loaded;
}

async function loadEditor(record, kind, draft, closeDialog = true) {
  const data = JSON.parse(record.sheet);
  const previous = el('cloud-editor-frame');
  const frame = document.createElement('iframe');
  frame.title = 'Editar ficha da conta';
  frame.dataset.kind = kind;
  frame.referrerPolicy = 'no-referrer';
  frame.style.visibility = 'hidden';
  const loaded = loadFrame(frame, kind);
  el('editors').append(frame);
  try {
    await loaded;
    if (record.owner !== user?.uid) return;
    frame.contentWindow.setPlayMode(false);
    frame.contentWindow.sheetSnapshot.restore(data);
    const initial = readSheet(frame, kind);
    await captureDraft();
    if (record.owner !== user?.uid) return;
    previous?.remove();
    frame.id = 'cloud-editor-frame';
    watchDraft(frame);
    frame.style.removeProperty('visibility');
    editing = { id: record.id, kind, owner: record.owner, name: record.name,
      visibility: record.visibility, last: initial.sheet, pending: draft?.version };
    el('cloud-editor-close').hidden = false;
    el('tab-' + kind).click();
    editingControls();
    document.dispatchEvent(new Event('editorchange'));
    if (closeDialog) dialog.close();
  } finally {
    if (!frame.id) frame.remove();
  }
}

function watchDraft(frame) {
  const doc = frame.contentDocument;
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (frame === el('cloud-editor-frame')) captureDraft().catch(() => {});
    }, 50);
  };
  for (const event of ['input', 'change', 'click', 'pointerup']) doc.addEventListener(event, schedule);
  const sheet = doc.querySelector('#sheet,#card');
  new MutationObserver(schedule).observe(sheet, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'style', 'aria-pressed', 'src'],
  });
}

function captureDraft(visibility) {
  const active = editing;
  if (!active || selectedKind() !== active.kind) return draftWrites;
  const values = readSheet(el('cloud-editor-frame'), active.kind);
  const nextVisibility = visibility ?? active.visibility;
  if (active.last === values.sheet && nextVisibility === active.visibility) return draftWrites;
  active.last = values.sheet;
  active.visibility = nextVisibility;
  active.name = values.name;
  const record = { ...values, owner: active.owner, kind: active.kind, id: active.id };
  if (active.kind === 'herois') record.visibility = nextVisibility;
  draftWrites = draftWrites.catch(() => {}).then(async () => {
    const saved = await writeDraft(record, active.pending);
    if (!saved) throw new Error('O rascunho mudou em outra aba. Exporte sua ficha antes de reabrir a versão local.');
    active.pending = saved.version;
    if (active === editing && dialog.open && !comparison.open) {
      editingControls();
      await refreshPending();
    }
  }).catch(error => {
    if (active === editing && active.last === values.sheet) active.last = null;
    status(error.message || 'Não foi possível salvar o rascunho neste dispositivo.', true);
    throw error;
  });
  draftWrites.catch(() => {});
  return draftWrites;
}

async function refreshPending() {
  const session = user?.uid;
  if (!session) return;
  const pending = await listDrafts(session);
  if (session !== user?.uid) return;
  list('cloud-pending', pending.map(draft => row(
    (draft.name || 'Sem nome') + (draft.kind === 'herois' ? ' · Herói' : ' · Agressor'),
    button('Abrir local', async () => {
      await captureDraft();
      const latest = await getDraft(draft);
      if (latest) await loadEditor(latest, latest.kind, latest);
    }),
    button('Comparar versões', () => compareDraft(draft)),
  )), 'Nenhuma alteração pendente.');
}

async function compareDraft(draft) {
  await captureDraft();
  const local = await getDraft(draft);
  if (!local) {
    await refreshPending();
    throw new Error('A ficha já foi sincronizada.');
  }
  const cloud = await store.getSheet(local.kind, local.id);
  if (local.owner !== user?.uid) return;
  reviewed = { local, cloud };
  el('cloud-comparison-title').textContent = local.name || cloud?.name || 'Ficha sem nome';
  el('cloud-comparison-status').textContent = cloud ? 'Confira os campos que mudaram.' :
    'Esta ficha ainda não existe na nuvem.';
  const changes = differences(cloud, local);
  const rows = changes.map(values => {
    const line = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      if (value?.image) {
        const image = document.createElement('img');
        image.src = value.image;
        image.alt = 'Imagem incorporada na ficha';
        image.loading = 'lazy';
        cell.append(image);
      } else {
        cell.textContent = value;
      }
      line.append(cell);
    }
    return line;
  });
  el('cloud-comparison-rows').replaceChildren(...rows);
  if (!rows.length) el('cloud-comparison-status').textContent = 'As versões têm o mesmo conteúdo.';
  el('cloud-keep-cloud').textContent = cloud ? 'Manter versão da nuvem' : 'Descartar ficha local';
  if (!comparison.open) comparison.showModal();
}

async function resolveDraft(keepLocal) {
  const { local, cloud } = reviewed;
  await captureDraft();
  if ((await getDraft(local))?.version !== local.version) {
    await compareDraft(local);
    throw new Error('A versão local mudou. Confira a comparação atualizada.');
  }
  if (keepLocal && (!local.name || local.name.length > 100)) throw new Error('Preencha um nome com até 100 caracteres.');
  if (keepLocal && new TextEncoder().encode(local.sheet).length > 900000) {
    throw new Error('A ficha excede 900 KB. Reduza as imagens antes de sincronizar.');
  }
  if (!keepLocal && !cloud && !confirm('Descartar esta ficha local pendente?')) return;
  let saved;
  try {
    saved = await store.syncSheet(local, cloud, keepLocal);
  } catch (error) {
    if (error.code === 'sheet-revision-changed') await compareDraft(local);
    throw error;
  }
  if (!(await removeDraft(local))) {
    await compareDraft(local);
    throw new Error('Uma alteração local mais recente foi preservada. Confira a nova comparação.');
  }
  if (local.owner !== user?.uid) return;
  if (editing?.id === local.id && editing.kind === local.kind) {
    closeEditor();
    if (saved) await loadEditor(saved, local.kind, null, false);
  }
  comparison.close();
  await refresh();
  if (saved?.token && keepLocal) link('ficha', saved.token);
  status(keepLocal ? 'Versão local sincronizada no Firebase.' :
    saved ? 'Versão da nuvem mantida.' : 'Ficha local descartada.');
}

async function view(character, shared = false) {
  if (!character) throw new Error('A ficha não está disponível.');
  const data = JSON.parse(character.sheet);
  const frame = el('cloud-viewer-frame');
  viewer.dataset.shared = String(shared);
  el('cloud-viewer-title').textContent = character.name;
  const loaded = loadFrame(frame, 'herois', true);
  if (!viewer.open) viewer.showModal();
  await loaded;
  if (!viewer.open) return;
  try {
    frame.contentWindow.loadData(data);
    frame.contentDocument.getElementById('sheet').inert = true;
  } catch {
    viewer.close();
    throw new Error('Não foi possível exibir esta ficha.');
  }
}

async function viewCharacter(id) {
  const session = user?.uid;
  const character = await store.getCharacter(id);
  if (session && session === user?.uid) await view(character);
}

function renderJoin() {
  el('cloud-invite').hidden = !invite;
  if (!invite) return;
  el('cloud-invite-name').textContent = invite.name;
  const selected = joinForm.elements.character;
  selected.replaceChildren(new Option('Criar personagem', ''),
    ...characters.filter(character => !character.campaign).map(character => new Option(character.name, character.id)));
  updateJoinName();
}

function updateJoinName() {
  const creating = !joinForm.elements.character.value;
  el('cloud-join-name').hidden = !creating;
  joinForm.elements.name.required = creating;
}

function editButton(record, kind) {
  return button('Editar', async () => {
    await captureDraft();
    const draft = await getDraft({ owner: record.owner, kind, id: record.id });
    const current = draft || await store.getSheet(kind, record.id);
    if (!current) throw new Error('A ficha não existe mais.');
    await loadEditor(current, kind, draft);
  });
}

async function refresh() {
  if (!user) return;
  const session = user.uid;
  await refreshPending();
  const [own, narrated, aggressors] = await Promise.all([store.mine(), store.narrated(), store.myAggressors()]);
  const linked = [...new Set(own.map(character => character.campaign).filter(Boolean))];
  const campaigns = await Promise.all(linked.filter(id => !narrated.some(target => target.id === id))
    .map(id => store.getCampaign(id)));
  if (session !== user?.uid) return;
  characters = own;
  const targets = [...narrated, ...campaigns.filter(Boolean)];
  const names = new Map(targets.map(target => [target.id, target.name]));
  list('cloud-characters', own.map(character => {
    const actions = [editButton(character, 'herois')];
    if (character.token) actions.push(button('Link da ficha', () => link('ficha', character.token)));
    if (character.campaign) actions.push(button('Sair da campanha', async () => {
      if (!confirm('Desvincular este personagem da campanha?')) return;
      await store.leave(character.id);
      rosterCampaign = null;
      el('cloud-roster').hidden = true;
      await refresh();
      status('Personagem desvinculado.');
    }));
    const campaignName = names.get(character.campaign);
    return row([character.name, visibilityNames[character.visibility], campaignName].filter(Boolean).join(' · '), ...actions);
  }), 'Nenhum personagem salvo na conta.');
  list('cloud-aggressors', aggressors.map(record => row(record.name, editButton(record, 'agressores'))),
    'Nenhum agressor salvo na conta.');
  list('cloud-campaigns', targets.map(target => {
    const narrator = target.narrator === session;
    const actions = [button('Ver fichas', () => showRoster(target))];
    if (narrator) actions.push(button('Gerar convite', async () => {
      link('convite', await store.createInvite(target));
      status('Convite de uso único, válido por sete dias.');
    }));
    return row(target.name + (narrator ? ' · Você é o narrador' : ' · Jogador'), ...actions);
  }), 'Nenhuma campanha.');
  renderJoin();
}

async function showRoster(target) {
  rosterCampaign = target.id;
  let resolved;
  if (target.narrator === user.uid) {
    const members = await store.roster(target.id);
    resolved = await Promise.all(members.map(async member => {
      try {
        return await store.getCharacter(member.character);
      } catch (error) {
        if (error.code !== 'permission-denied') throw error;
        return null;
      }
    }));
  } else {
    const [visible, everyone, own] = await Promise.all([
      store.campaignCharacters(target.id, 'campaign'),
      store.campaignCharacters(target.id, 'public'),
      store.mine(),
    ]);
    resolved = [...new Map([...visible, ...everyone, ...own.filter(item => item.campaign === target.id)]
      .map(item => [item.id, item])).values()];
  }
  if (rosterCampaign !== target.id) return;
  el('cloud-roster-title').textContent = target.name + ' · Fichas';
  list('cloud-roster-list', resolved.filter(Boolean).map(character =>
    row(character.name, button('Visualizar', () => viewCharacter(character.id)))),
  'Nenhuma ficha disponível.');
  el('cloud-roster').hidden = false;
  el('cloud-roster').scrollIntoView({ block: 'nearest' });
}

async function showPublic(append) {
  const session = user?.uid;
  const records = await store.publicCharacters(append ? publicAfter : null, publicPageSize);
  if (session !== user?.uid) return;
  const rows = records.map(character =>
    row(character.name, button('Visualizar', () => viewCharacter(character.id))));
  if (append) el('cloud-public').append(...rows);
  else list('cloud-public', rows, 'Nenhum personagem público.');
  publicAfter = records.at(-1)?.id;
  el('cloud-public-more').hidden = records.length < publicPageSize;
}

async function onAccount(next) {
  const changed = user?.uid !== next?.uid;
  if (changed) {
    captureDraft().catch(() => {});
    if (comparison.open) comparison.close();
    invite = null;
    rosterCampaign = null;
    characters = [];
    closeEditor();
    if (viewer.open && viewer.dataset.shared !== 'true') viewer.close();
    clearLink();
    el('cloud-roster').hidden = true;
    el('cloud-public-more').hidden = true;
    publicAfter = null;
    for (const id of ['cloud-public', 'cloud-characters', 'cloud-aggressors', 'cloud-pending', 'cloud-campaigns']) el(id).replaceChildren();
    renderJoin();
  }
  user = next;
  el('cloud-email').textContent = next?.email || '';
  el('cloud-login').hidden = Boolean(next);
  el('cloud-account').hidden = !next;
  status(next || !pendingInvite ? '' : 'Entre na sua conta para aceitar o convite.');
  if (!next) return;
  try {
    await resolveInvite();
    await refresh();
  } catch (error) {
    status(message(error), true);
    await refresh().catch(() => {});
  }
}

async function resolveInvite() {
  const token = pendingInvite;
  const session = user?.uid;
  if (!token || !session) return;
  if (!tokenPattern.test(token)) throw new Error('Link de convite inválido.');
  const candidate = await store.getInvite(token);
  if (token === pendingInvite && session === user?.uid) {
    invite = candidate;
    renderJoin();
  }
}

function readFragment() {
  const fragment = new URLSearchParams(location.hash.slice(1));
  pendingInvite = fragment.get('convite');
  pendingShare = fragment.get('ficha');
  if (pendingInvite || pendingShare) open();
}

async function openSharedSheet() {
  const token = pendingShare;
  if (!tokenPattern.test(token)) throw new Error('Link de ficha inválido.');
  const shared = await store.getShare(token);
  if (pendingShare === token) await view(shared, true);
}

el('campaigns-open').addEventListener('click', () => {
  open();
  editingControls();
  if (user) action(async () => {
    await captureDraft();
    await refresh();
  });
});
for (const kind of ['herois', 'agressores']) el('tab-' + kind).addEventListener('click', editingControls);
document.addEventListener('beforeeditorchange', () => captureDraft().catch(() => {}));
window.addEventListener('pagehide', () => captureDraft().catch(() => {}));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) captureDraft().catch(() => {});
});
el('cloud-comparison-close').addEventListener('click', () => comparison.close());
comparison.addEventListener('close', () => {
  reviewed = null;
  el('cloud-comparison-rows').replaceChildren();
});
for (const [id, keepLocal] of [['cloud-keep-local', true], ['cloud-keep-cloud', false]]) {
  el(id).addEventListener('click', async () => {
    if (busy || !reviewed) return;
    busy = true;
    try {
      await resolveDraft(keepLocal);
    } catch (error) {
      if (comparison.open) el('cloud-comparison-status').textContent = message(error);
      else status(message(error), true);
    } finally {
      busy = false;
    }
  });
}
el('campaigns-close').addEventListener('click', () => dialog.close());
el('cloud-editor-close').addEventListener('click', () => action(async () => {
  await captureDraft();
  closeEditor();
}));
el('cloud-viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('close', () => {
  if (!viewer.open) el('cloud-viewer-frame').removeAttribute('srcdoc');
});
el('cloud-copy').addEventListener('click', () => action(async () => {
  await navigator.clipboard.writeText(el('cloud-link-value').value);
  status('Link copiado.');
}));
el('cloud-logout').addEventListener('click', () => action(async () => { await captureDraft(); await auth.signOut(store.auth); }));
el('cloud-public-open').addEventListener('click', () => action(() => showPublic(false)));
el('cloud-public-more').addEventListener('click', () => action(() => showPublic(true)));
joinForm.elements.character.addEventListener('change', updateJoinName);

el('cloud-google').addEventListener('click', () => action(async () => {
  const button = el('cloud-google');
  const cancel = el('cloud-google-cancel');
  const desktop = window.legendDesktop;
  button.disabled = true;
  try {
    if (desktop) {
      cancel.hidden = false;
      status('Conclua o login no navegador do sistema e volte a esta janela.');
      const result = await desktop.googleSignIn();
      if (!result.credential) throw new Error(result.error);
      const { idToken, accessToken } = result.credential;
      await auth.signInWithCredential(store.auth, auth.GoogleAuthProvider.credential(idToken, accessToken));
    } else {
      if (navigator.userAgent.includes('Electron/')) {
        throw new Error('Atualize o aplicativo desktop para entrar com Google.');
      }
      const provider = new auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await auth.signInWithPopup(store.auth, provider);
    }
  } finally {
    cancel.hidden = true;
    button.disabled = false;
  }
}));
el('cloud-google-cancel').addEventListener('click', () => {
  void window.legendDesktop?.cancelGoogleSignIn().catch(error => status(message(error), true));
});

submit('cloud-auth-form', async (values, mode, form) => {
  const email = values.get('email').trim();
  if (mode === 'reset') {
    if (!form.elements.email.reportValidity()) return;
    await auth.sendPasswordResetEmail(store.auth, email);
    status('Se houver uma conta com esse e-mail, você receberá o link para redefinir a senha.');
    return;
  }
  const login = mode === 'signup' ? auth.createUserWithEmailAndPassword : auth.signInWithEmailAndPassword;
  await login(store.auth, email, values.get('password'));
  form.reset();
});

submit('cloud-create', async (values, _, form) => {
  const name = values.get('name').trim();
  if (!name) throw new Error('Informe o nome da campanha.');
  await store.createCampaign(name);
  form.reset();
  await refresh();
  status('Campanha criada.');
});

saveForm.elements.visibility.addEventListener('change', () => {
  if (selectedKind() === 'herois' && editing?.kind === 'herois') {
    captureDraft(saveForm.elements.visibility.value).catch(() => {});
  }
});

submit('cloud-save', async values => {
  const kind = selectedKind();
  await captureDraft();
  const record = { ...readSheet(editorFrame(kind), kind), id: crypto.randomUUID(), owner: user.uid, kind };
  if (kind === 'herois') record.visibility = values.get('visibility');
  const draft = await writeDraft(record);
  if (!draft) throw new Error('Não foi possível preparar a ficha para sincronização.');
  await loadEditor(draft, kind, draft, false);
  await refreshPending();
  status('Ficha adicionada à sincronização pendente.');
});

submit('cloud-join', async (values, _, form) => {
  if (!invite) throw new Error('Este convite não está disponível.');
  const selected = values.get('character');
  const name = values.get('name').trim();
  if (!selected && !name) throw new Error('Informe o nome do personagem.');
  await captureDraft();
  const newCharacter = selected ? null : {
    name, sheet: JSON.stringify({ fields: { nome: name }, checks: {} }),
  };
  const record = await store.join(pendingInvite, { id: invite.campaign }, selected, newCharacter);
  invite = null;
  pendingInvite = null;
  clearFragment();
  form.reset();
  renderJoin();
  await refresh();
  status('Você entrou na campanha.');
  if (!selected) await loadEditor(record, 'herois');
});

readFragment();
window.addEventListener('hashchange', async () => {
  readFragment();
  invite = null;
  renderJoin();
  if (!store) return;
  if (pendingInvite && !user) status('Entre na sua conta para aceitar o convite.');
  try {
    if (pendingInvite && user) await resolveInvite();
    if (pendingShare) await openSharedSheet();
  } catch (error) {
    status(message(error), true);
  }
});

try {
  const cloud = await import('./campaign-store.js');
  auth = await import('https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js');
  store = await cloud.connect();
  auth.onAuthStateChanged(store.auth, next => void onAccount(next), error => status(message(error), true));
  if (pendingShare) {
    await store.auth.authStateReady();
    await action(openSharedSheet);
  }
} catch (error) {
  status('Campanhas indisponíveis. O editor local continua disponível.', true);
  console.warn(error);
}
