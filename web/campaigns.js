import { getDraft, listDrafts, listUploads, removeDraft, stageUpload, unlinkUpload, writeDraft } from './sheet-drafts.js';
import { differences } from './sheet-diff.js';
import { openSessions } from './mist-sessions-ui.js';

const el = id => document.getElementById(id);
const dialog = el('campaigns-dialog');
const viewer = el('cloud-viewer');
const comparison = el('cloud-comparison');
const profileDialog = el('cloud-profile');
const joinForm = el('cloud-join');
const saveForm = el('cloud-save');
const saveDialog = el('cloud-save-dialog');
let saveTarget;
let uploads = new Map();
const uploadKey = (kind, id) => kind + ':' + id;
const linkDialog = el('open-link-dialog');
const linkInput = el('open-link-form').elements.link;
const publishedEditor = new URL('https://legend-mist-fichas.web.app/');
const alternateEditor = 'https://legend-mist-fichas.firebaseapp.com';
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
let openProfile;
const publicPageSize = 30;
const visibilityNames = {
  private: 'Privada', public: 'Pública', campaign: 'Jogadores da campanha', link: 'Por link',
};

function status(message = '', error = false, output = el(profileDialog.open ? 'cloud-profile-status' : 'cloud-status')) {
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
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const url = local ? new URL(location.pathname, location.origin) : new URL(publishedEditor);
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
  return ['herois', 'agressores'].find(kind => el('tab-' + kind).getAttribute('aria-selected') === 'true');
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

const notifyAccount = () => document.dispatchEvent(new Event('sheetaccountchange'));
const notifySave = () => window.updateSheetSaveBar?.(el('cloud-editor-frame'));
function showSaveOptions(frame, visibilityOnly = false) {
  const kind = visibilityOnly ? editing.kind : frame.id;
  saveTarget = { frame, kind, owner: user.uid, visibilityOnly };
  el('cloud-save-title').textContent = visibilityOnly ? 'Visibilidade da ficha' : 'Enviar à nuvem';
  el('cloud-save-description').textContent = visibilityOnly ?
    'Você pode revisar esta mudança antes de sincronizar.' :
    'A ficha ficará disponível na sua conta. A cópia deste dispositivo continuará na Biblioteca.';
  el('cloud-visibility').hidden = kind !== 'herois';
  el('cloud-stage').textContent = visibilityOnly ? 'Salvar visibilidade' : 'Enviar à nuvem';
  saveForm.elements.visibility.value = visibilityOnly ? editing.visibility : 'private';
  el('cloud-save-status').textContent = '';
  if (!saveDialog.open) saveDialog.showModal();
}

function closeEditor() {
  el('cloud-editor-frame')?.remove();
  editing = null;
  document.dispatchEvent(new Event('editorchange'));
  el('cloud-editor-close').hidden = true;
  notifySave();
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
    frame.contentWindow.mistAssetOwner = record.owner;
    frame.contentWindow.sheetSnapshot.restore(data);
    const initial = readSheet(frame, kind);
    await captureDraft();
    if (record.owner !== user?.uid) return;
    previous?.remove();
    frame.id = 'cloud-editor-frame';
    watchDraft(frame);
    frame.style.removeProperty('visibility');
    editing = { id: record.id, kind, owner: record.owner, name: record.name,
      visibility: record.visibility, last: initial.sheet, pending: draft?.version,
      firstUpload: Boolean(draft?.firstUpload), localId: draft?.localId, writing: 0, error: '', syncError: '' };
    el('cloud-editor-close').hidden = false;
    el('tab-' + kind).click();
    notifySave();
    document.dispatchEvent(new Event('editorchange'));
    if (closeDialog) dialog.close();
  } finally {
    if (!frame.id) frame.remove();
  }
}

function watchDraft(frame) {
  const doc = frame.contentDocument;
  doc.addEventListener('sheetreplacementrequest', event => {
    event.preventDefault();
    event.detail.completion = openLocalReplacement(frame, event.detail.data, event.detail.blank);
  });
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (frame === el('cloud-editor-frame')) captureDraft().catch(() => {});
    }, 50);
  };
  for (const event of ['input', 'change', 'click', 'pointerup']) doc.addEventListener(event, schedule);
  const sheet = doc.getElementById('workspace');
  if (sheet) new MutationObserver(schedule).observe(sheet, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'style', 'aria-pressed', 'src'],
  });
}

async function openLocalReplacement(frame, data, blank) {
  const previous = editing;
  if (busy || frame !== el('cloud-editor-frame') || previous?.kind !== selectedKind()) {
    throw new Error('Aguarde a operação atual.');
  }
  const local = el(previous.kind).contentWindow.sheetLibrary;
  if (!local) throw new Error('Aguarde a biblioteca local.');
  busy = true;
  frame.inert = true;
  try {
    await captureDraft();
    if (previous !== editing) return;
    await local.replaceCurrent(data, blank);
    if (previous === editing) closeEditor();
  } finally {
    frame.inert = false;
    busy = false;
  }
}

function captureDraft(visibility) {
  const active = editing;
  if (!active || selectedKind() !== active.kind) return draftWrites;
  const values = readSheet(el('cloud-editor-frame'), active.kind);
  const nextVisibility = visibility ?? active.visibility;
  if (active.last === values.sheet && nextVisibility === active.visibility && !active.error) return draftWrites;
  active.last = values.sheet;
  active.visibility = nextVisibility;
  active.name = values.name;
  const record = { ...values, owner: active.owner, kind: active.kind, id: active.id };
  if (active.kind === 'herois') record.visibility = nextVisibility;
  if (active.firstUpload) Object.assign(record, { firstUpload: true, localId: active.localId });
  active.syncError = '';
  active.writing++;
  notifySave();
  draftWrites = draftWrites.catch(() => {}).then(async () => {
    const saved = await writeDraft(record, active.pending);
    if (!saved) throw new Error('O rascunho mudou em outra aba. Exporte sua ficha antes de reabri-la.');
    active.pending = saved.version;
    active.error = '';
  }).catch(error => {
    active.error = error.message || 'Não foi possível guardar as alterações neste dispositivo.';
    throw error;
  }).finally(() => {
    active.writing--;
    if (active === editing) notifySave();
  });
  draftWrites.catch(() => {});
  return draftWrites;
}

async function openAccountSheet(record, kind = record.kind) {
  if (record.owner !== user?.uid) throw new Error('Entre na conta da ficha.');
  await captureDraft();
  const draft = await getDraft({ owner: record.owner, kind, id: record.id });
  const current = draft || await store.getSheet(kind, record.id);
  if (!current) {
    await forgetUpload(record, kind);
    throw new Error('A ficha não está mais disponível na conta.');
  }
  if (editing?.id === current.id && editing.kind === kind) {
    if (kind !== selectedKind()) el('tab-' + kind).click();
    return;
  }
  await loadEditor(current, kind, draft, false);
}

async function forgetUpload(record, kind) {
  const pending = await unlinkUpload({ ...record, kind });
  if (record.owner !== user?.uid) return;
  for (const [key, link] of uploads) {
    if (link.kind === kind && link.id === record.id) uploads.delete(key);
  }
  if (editing?.id === record.id && editing.kind === kind) {
    if (pending) editing.firstUpload = false;
    else closeEditor();
  }
  notifySave();
}

async function deleteAccountSheet(record, kind) {
  if (record.owner !== user?.uid) throw new Error('Entre na conta da ficha.');
  const campaign = record.campaign ? ' O personagem também sairá da campanha.' : '';
  if (!confirm('Excluir “' + record.name + '” da nuvem?' + campaign +
      ' As cópias e os rascunhos deste dispositivo serão mantidos.')) return '';
  await captureDraft();
  await store.deleteSheet(record, kind);
  clearLink();
  let feedback = 'Ficha excluída da nuvem.';
  try {
    await forgetUpload(record, kind);
  } catch {
    feedback += ' O vínculo com a cópia deste dispositivo será atualizado ao reabri-la.';
  }
  if (dialog.open && record.owner === user?.uid) {
    rosterCampaign = null;
    el('cloud-roster').hidden = true;
    await refresh().catch(() => {});
    if (el('cloud-public').children.length) await showPublic(false).catch(() => {});
  }
  return feedback;
}

function deleteButton(record, kind) {
  return button('Excluir da nuvem', async () => {
    const feedback = await deleteAccountSheet(record, kind);
    if (feedback) {
      notifyAccount();
      status(feedback);
    }
  });
}

async function compareDraft(draft) {
  await captureDraft();
  const local = await getDraft(draft);
  if (!local) {
    notifyAccount();
    throw new Error('A ficha já foi sincronizada.');
  }
  const cloud = await store.getSheet(local.kind, local.id);
  if (local.owner !== user?.uid) return;
  const deleted = !cloud && !local.firstUpload;
  if (deleted && [...uploads.values()].some(link => link.id === local.id && link.kind === local.kind)) {
    await forgetUpload(local, local.kind);
    if (local.owner !== user?.uid) return;
  }
  reviewed = { local, cloud };
  el('cloud-comparison-title').textContent = local.name || cloud?.name || 'Ficha sem nome';
  el('cloud-comparison-status').textContent = cloud ? 'Escolha qual versão você quer manter.' : deleted ?
    'A ficha foi excluída da nuvem. Você pode voltar ao editor para exportar o rascunho em JSON ou descartá-lo.' :
    'A ficha está guardada neste dispositivo e aguarda o primeiro envio à nuvem.';
  const changes = cloud ? differences(cloud, local) : [];
  comparison.querySelector('.cloud-diff-scroll').hidden = !cloud;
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
  if (cloud && !rows.length) el('cloud-comparison-status').textContent = 'As versões têm o mesmo conteúdo.';
  el('cloud-keep-cloud').textContent = cloud ? 'Usar versão da nuvem' : deleted ? 'Descartar rascunho' : 'Cancelar envio';
  const keepLocal = el('cloud-keep-local');
  keepLocal.textContent = cloud ? 'Enviar minhas alterações' : 'Enviar à nuvem';
  keepLocal.hidden = deleted;
  if (!comparison.open) comparison.showModal();
}

async function resolveDraft(keepLocal, review = reviewed) {
  const { local, cloud } = review;
  if (!local || local.owner !== user?.uid) throw new Error('Entre na conta da ficha.');
  await captureDraft();
  const currentDraft = await getDraft(local);
  if (currentDraft?.version !== local.version || currentDraft.firstUpload !== local.firstUpload) {
    await compareDraft(local);
    throw new Error('A versão local mudou. Confira a comparação atualizada.');
  }
  if (keepLocal && (!local.name || local.name.length > 100)) throw new Error('Preencha um nome com até 100 caracteres.');
  if (keepLocal && new TextEncoder().encode(local.sheet).length > 900000) {
    throw new Error('A ficha excede 900 KB. Reduza as imagens antes de sincronizar.');
  }
  if (!keepLocal && !confirm(cloud ? 'Usar a versão da nuvem e descartar as alterações deste dispositivo?' :
    local.firstUpload ? 'Cancelar o primeiro envio e descartar o rascunho da conta?' : 'Descartar este rascunho deste dispositivo?')) return;
  if (local.owner !== user?.uid) throw new Error('Entre na conta da ficha.');
  let saved;
  try {
    saved = await store.syncSheet(local, cloud, keepLocal);
  } catch (error) {
    if (error.code === 'sheet-revision-changed') await compareDraft(local);
    throw error;
  }
  if (!(await removeDraft(local, !keepLocal && !cloud))) {
    await compareDraft(local);
    throw new Error('Uma alteração local mais recente foi preservada. Confira a nova comparação.');
  }
  if (local.owner !== user?.uid) return;
  if (editing?.id === local.id && editing.kind === local.kind) {
    closeEditor();
    if (saved) await loadEditor(saved, local.kind, null, false);
  }
  if (!saved && local.localId) uploads.delete(uploadKey(local.kind, local.localId));
  if (comparison.open) comparison.close();
  notifyAccount();
  if (dialog.open) await refresh().catch(() => {});
}

async function view(character, shared = false) {
  if (!character) throw new Error('A ficha não está disponível.');
  const data = JSON.parse(character.sheet);
  const session = user?.uid;
  const author = !shared && character.visibility === 'public' ? await store.publicName(character.owner) : null;
  if (!shared && session !== user?.uid) return;
  const frame = el('cloud-viewer-frame');
  viewer.dataset.shared = String(shared);
  el('cloud-viewer-title').textContent = character.name;
  const authorCredit = el('cloud-viewer-author');
  authorCredit.replaceChildren(...(author ? ['Por ', authorButton(character.owner, author)] : []));
  authorCredit.hidden = true;
  const loaded = loadFrame(frame, 'herois', true);
  if (!viewer.open) viewer.showModal();
  await loaded;
  if (!viewer.open) return;
  try {
    frame.contentWindow.loadData(data);
    for (const sheet of frame.contentDocument.querySelectorAll('.sheet')) sheet.inert = true;
    authorCredit.hidden = !author;
  } catch {
    viewer.close();
    throw new Error('Não foi possível exibir esta ficha.');
  }
}

async function viewCharacter(id, publicOnly = false) {
  const session = user?.uid;
  const character = await store.getCharacter(id);
  if (publicOnly && character?.visibility !== 'public') throw new Error('Esta ficha deixou de ser pública.');
  if (session && session === user?.uid) await view(character);
}

function authorButton(owner, name) {
  const author = button(name, () => showProfile(owner));
  author.className = 'cloud-author';
  return author;
}

async function characterRows(records) {
  const owners = [...new Set(records.filter(character => character.visibility === 'public')
    .map(character => character.owner))];
  const names = new Map(await Promise.all(owners.map(async owner => [owner, await store.publicName(owner)])));
  return records.map(character => {
    const item = row(character.name, button('Visualizar',
      () => viewCharacter(character.id, character.visibility === 'public')));
    if (character.visibility === 'public') {
      const credit = document.createElement('div');
      credit.append('Por ', authorButton(character.owner, names.get(character.owner)));
      item.insertBefore(credit, item.lastChild);
    }
    return item;
  });
}

async function showProfile(owner) {
  if (viewer.open) viewer.close();
  if (!profileDialog.open) profileDialog.showModal();
  const target = { owner, session: user?.uid, after: null };
  openProfile = target;
  el('cloud-profile-name').textContent = 'Perfil';
  el('cloud-profile-more').hidden = true;
  el('cloud-profile-characters').replaceChildren();
  el('cloud-profile-campaigns').replaceChildren();
  status('Carregando perfil…');
  const [name, campaigns] = await Promise.all([store.publicName(owner), store.profileCampaigns(owner)]);
  if (!isOpenProfile(target)) return;
  el('cloud-profile-name').textContent = name;
  list('cloud-profile-campaigns', campaigns
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map(campaign => row(campaign.name + (campaign.role === 'narrator' ? ' · Narrador' : ' · Jogador'))),
  'Nenhuma campanha.');
  await showProfileCharacters(target);
  if (isOpenProfile(target)) status();
}

function isOpenProfile(target) {
  return profileDialog.open && openProfile === target && target.session === user?.uid;
}

async function showProfileCharacters(target, append = false) {
  const records = await store.publicCharacters(target.after, publicPageSize, target.owner);
  if (!isOpenProfile(target)) return;
  const rows = records.map(character => row(character.name, button('Visualizar', () => viewCharacter(character.id, true))));
  if (append) el('cloud-profile-characters').append(...rows);
  else list('cloud-profile-characters', rows, 'Nenhum personagem público.');
  target.after = records.at(-1)?.id;
  el('cloud-profile-more').hidden = records.length < publicPageSize;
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
  return button('Abrir no editor', async () => {
    await openAccountSheet(record, kind);
    if (dialog.open) dialog.close();
  });
}

async function narratedRoster(id) {
  const members = await store.roster(id);
  const sheets = await Promise.all(members.map(async member => {
    try {
      const character = await store.getCharacter(member.character);
      return character?.campaign === id ? character : null;
    } catch (error) {
      if (error.code === 'permission-denied') return null;
      throw error;
    }
  }));
  return sheets.filter(Boolean);
}

async function openCampaignTable(id, shared) {
  const owner = user?.uid;
  const current = await store.getCampaign(id);
  const isActive = () => Boolean(owner && owner === user?.uid);
  if (!isActive() || current?.narrator !== owner) throw new Error('A Mesa da campanha pertence ao narrador.');
  const requireAccount = () => {
    if (!isActive()) throw new Error('Entre na conta do narrador para acessar esta Mesa.');
  };
  const opened = await window.mistTable.openCampaign({
    id, owner, name: current.name, isActive, shared,
    async listHeroes() {
      requireAccount();
      const roster = await narratedRoster(id);
      requireAccount();
      return roster.map(({ id, name, sheet }) => {
        let data;
        try { data = JSON.parse(sheet); } catch {}
        return { id, name, data, story: data?.story };
      });
    },
    async viewHero(characterId) {
      requireAccount();
      const character = await store.getCharacter(characterId);
      requireAccount();
      if (character?.campaign !== id) throw new Error('Esta ficha não está mais vinculada à campanha.');
      await view(character);
    },
    async requestHeroReview(characterId, patch) {
      requireAccount();
      if (!shared) throw new Error('Abra uma sessão compartilhada para enviar a revisão.');
      const character = await store.getCharacter(characterId);
      if (!character || character.campaign !== id) throw new Error('O personagem deixou a campanha.');
      await store.sessions.offerReview(id, shared.id, character.owner, characterId, patch);
    },
  });
  if (opened && dialog.open) dialog.close();
  return opened;
}

function campaignSessions(target) {
  const owner = user.uid;
  return openSessions(target, {
    user: owner,
    narrator: target.narrator === owner,
    api: store.sessions,
    roster: () => narratedRoster(target.id),
    readHero: id => store.getCharacter(id),
    viewHero: id => viewCharacter(id),
    async reviewHero(offer, close) {
      const character = await store.getCharacter(offer.hero);
      if (owner !== user?.uid || character?.owner !== owner || character.campaign !== target.id) {
        throw new Error('A revisão não está mais disponível para esta conta.');
      }
      const pending = { id: character.id, kind: 'herois', owner, name: character.name, visibility: character.visibility };
      await captureDraft();
      if (await getDraft(pending)) throw new Error('Sincronize ou guarde o rascunho desta ficha antes de aplicar uma revisão da sessão.');
      const next = window.MistReview.apply(JSON.parse(character.sheet), JSON.parse(offer.patch));
      pending.sheet = JSON.stringify(next);
      if (!await writeDraft(pending, undefined)) throw new Error('Outra janela abriu uma revisão da ficha.');
      if (owner !== user?.uid) return;
      close();
      if (editing?.id === character.id && editing.kind === 'herois') closeEditor();
      await openAccountSheet(pending);
      await compareDraft(pending);
      notifyAccount();
    },
    openTable: (id, show) => openCampaignTable(target.id, {
      ...store.sessions.sceneEditor(target.id, id), show,
      async reveal(value) {
        if (owner !== user?.uid) throw new Error('Entre na conta da Narradora.');
        await store.sessions.reveal(target.id, id, value, '', value.id);
      },
      async publishFellowship(values) {
        if (owner !== user?.uid) throw new Error('Entre na conta da Narradora.');
        await store.sessions.publishFellowship(target.id, values);
      },
    }),
  });
}

async function refresh() {
  if (!user) return;
  const session = user.uid;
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
    actions.push(deleteButton(character, 'herois'));
    const campaignName = names.get(character.campaign);
    return row([character.name, visibilityNames[character.visibility], campaignName].filter(Boolean).join(' · '), ...actions);
  }), 'Nenhum personagem salvo na conta.');
  list('cloud-aggressors', aggressors.map(record => row(record.name, editButton(record, 'agressores'), deleteButton(record, 'agressores'))),
    'Nenhum agressor salvo na conta.');
  list('cloud-campaigns', targets.map(target => {
    const narrator = target.narrator === session;
    const actions = narrator ? [button('Abrir Mesa', () => openCampaignTable(target.id))] : [];
    actions.push(button('Sessões compartilhadas', () => campaignSessions(target)));
    actions.push(button('Ver fichas', () => showRoster(target)));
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
    resolved = await narratedRoster(target.id);
  } else {
    const [visible, everyone, own] = await Promise.all([
      store.campaignCharacters(target.id, 'campaign'),
      store.campaignCharacters(target.id, 'public'),
      store.mine(),
    ]);
    resolved = [...new Map([...visible, ...everyone, ...own.filter(item => item.campaign === target.id)]
      .map(item => [item.id, item])).values()];
  }
  const rows = await characterRows(resolved.filter(Boolean));
  if (target.narrator === user?.uid) {
    resolved.filter(Boolean).forEach((record, index) => {
      if (record.owner === user.uid) return;
      rows[index].querySelector('.cloud-row').append(button('Remover jogador', async () => {
        if (!confirm('Remover o jogador de “' + record.name + '” da campanha?')) return;
        await store.removePlayer(target.id, record.owner);
        await showRoster(target);
        status('Jogador removido da campanha.');
      }));
    });
  }
  if (rosterCampaign !== target.id) return;
  el('cloud-roster-title').textContent = target.name + ' · Fichas';
  list('cloud-roster-list', rows, 'Nenhuma ficha disponível.');
  el('cloud-roster').hidden = false;
  el('cloud-roster').scrollIntoView({ block: 'nearest' });
}

async function showPublic(append) {
  const session = user?.uid;
  const records = await store.publicCharacters(append ? publicAfter : null, publicPageSize);
  const rows = await characterRows(records);
  if (session !== user?.uid) return;
  if (append) el('cloud-public').append(...rows);
  else list('cloud-public', rows, 'Nenhum personagem público.');
  publicAfter = records.at(-1)?.id;
  el('cloud-public-more').hidden = records.length < publicPageSize;
}

async function onAccount(next) {
  const changed = user?.uid !== next?.uid;
  if (changed) {
    document.dispatchEvent(new Event('game-accountchange'));
    captureDraft().catch(() => {});
    if (comparison.open) comparison.close();
    if (profileDialog.open) profileDialog.close();
    invite = null;
    rosterCampaign = null;
    characters = [];
    closeEditor();
    if (viewer.open && viewer.dataset.shared !== 'true') viewer.close();
    if (saveDialog.open) saveDialog.close();
    uploads.clear();
    clearLink();
    el('cloud-roster').hidden = true;
    el('cloud-public-more').hidden = true;
    publicAfter = null;
    for (const id of ['cloud-public', 'cloud-characters', 'cloud-aggressors', 'cloud-campaigns']) el(id).replaceChildren();
    renderJoin();
  }
  user = next;
  el('cloud-email').textContent = next?.email || '';
  el('cloud-login').hidden = Boolean(next);
  el('cloud-account').hidden = !next;
  const nameInput = el('cloud-public-name').elements.displayName;
  nameInput.value = '';
  status(next || !pendingInvite ? '' : 'Entre na sua conta para aceitar o convite.');
  notifyAccount();
  if (!next) return;
  void listUploads(next.uid).then(records => {
    if (next.uid !== user?.uid) return;
    for (const record of records) uploads.set(uploadKey(record.kind, record.localId), record);
    notifySave();
  }).catch(() => {});
  try {
    const name = await store.ensureProfile(next);
    if (next.uid !== user?.uid) return;
    if (!nameInput.value) nameInput.value = name;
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

function sharedLink(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const acceptedOrigins = [location.origin, publishedEditor.origin, alternateEditor];
  if (!acceptedOrigins.includes(url.origin) || !['/', '/index.html'].includes(url.pathname) ||
      url.username || url.password) return null;
  const entries = [...new URLSearchParams(url.hash.slice(1))];
  if (entries.length !== 1) return null;
  const [type, token] = entries[0];
  if (!['convite', 'ficha'].includes(type) || !tokenPattern.test(token)) return null;
  return new URLSearchParams({ [type]: token }).toString();
}

async function followFragment() {
  readFragment();
  invite = null;
  renderJoin();
  if (!store) return;
  status(pendingInvite && !user ? 'Entre na sua conta para aceitar o convite.' : '');
  try {
    if (pendingInvite && user) await resolveInvite();
    if (pendingShare) await openSharedSheet();
  } catch (error) {
    status(message(error), true);
  }
}

function openLinkDialog() {
  linkInput.value = '';
  el('open-link-status').textContent = '';
  if (!linkDialog.open) linkDialog.showModal();
  linkInput.focus();
}

function openSharedLink(value) {
  const fragment = sharedLink(value);
  if (!fragment) return false;
  const url = new URL(location.href);
  url.hash = fragment;
  history.replaceState(history.state, '', url);
  if (linkDialog.open) linkDialog.close();
  void followFragment();
  return true;
}

el('open-link').addEventListener('click', openLinkDialog);
el('open-link-close').addEventListener('click', () => linkDialog.close());
el('open-link-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!openSharedLink(linkInput.value)) {
    el('open-link-status').textContent = 'Cole um link de convite ou de ficha compartilhada do Legend in the Mist.';
    linkInput.select();
  }
});
linkInput.addEventListener('input', () => { el('open-link-status').textContent = ''; });
window.legendDesktop?.onOpenLink?.(value => {
  if (!openSharedLink(value)) openLinkDialog();
});

async function openSharedSheet() {
  const token = pendingShare;
  if (!tokenPattern.test(token)) throw new Error('Link de ficha inválido.');
  const shared = await store.getShare(token);
  if (pendingShare === token) await view(shared, true);
}

el('campaigns-open').addEventListener('click', () => {
  open();
  notifySave();
  if (user) action(async () => {
    await captureDraft();
    await refresh();
  });
});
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
el('cloud-profile-close').addEventListener('click', () => profileDialog.close());
profileDialog.addEventListener('close', () => {
  if (!profileDialog.open) openProfile = null;
});
el('cloud-profile-more').addEventListener('click', () => action(() => showProfileCharacters(openProfile, true)));
el('cloud-my-profile').addEventListener('click', () => action(() => showProfile(user.uid)));
submit('cloud-public-name', async values => {
  const name = values.get('displayName').trim();
  if (!name) throw new Error('Informe um nome público.');
  await store.setPublicName(name);
  el('cloud-public-name').elements.displayName.value = name;
  if (el('cloud-public').children.length) await showPublic(false);
  status('Nome público atualizado.');
});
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

el('cloud-save-close').onclick = () => saveDialog.close();
saveDialog.addEventListener('close', () => { saveTarget = null; });

saveForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !saveTarget || saveTarget.owner !== user?.uid) return;
  const { frame, kind, owner, visibilityOnly } = saveTarget;
  const visibility = saveForm.elements.visibility.value;
  const submit = el('cloud-stage');
  busy = true;
  submit.disabled = true;
  el('cloud-save-status').textContent = '';
  try {
    if (visibilityOnly) {
      if (frame !== el('cloud-editor-frame') || kind !== selectedKind()) throw new Error('A ficha aberta mudou.');
      await captureDraft(visibility);
      saveDialog.close();
      return;
    }
    const library = frame.contentWindow.sheetLibrary;
    const localId = library.currentId();
    if (!localId || library.storageState().changed) throw new Error('Salve as alterações no dispositivo antes de enviar.');
    const values = readSheet(frame, kind);
    if (!values.name || values.name.length > 100) throw new Error('Preencha um nome com até 100 caracteres.');
    if (new TextEncoder().encode(values.sheet).length > 900000) throw new Error('A ficha excede 900 KB. Reduza as imagens antes de enviar.');
    const record = { ...values, id: crypto.randomUUID(), owner, kind };
    if (kind === 'herois') record.visibility = visibility;
    const uploaded = await stageUpload(record, localId);
    uploads.set(uploadKey(kind, localId), uploaded);
    await openAccountSheet(uploaded);
    saveDialog.close();
    if (uploaded.id === record.id && editing?.id === uploaded.id && navigator.onLine) {
      const active = editing;
      const local = await getDraft(uploaded);
      active.syncing = true;
      notifySave();
      // The first upload has no published counterpart. The upload form supplies the confirmation.
      try {
        await resolveDraft(true, { local, cloud: null });
      } catch (error) {
        active.syncError = navigator.onLine ? message(error) : '';
      } finally {
        active.syncing = false;
        if (active === editing) notifySave();
      }
    }
  } catch (error) {
    el('cloud-save-status').textContent = message(error);
  } finally {
    submit.disabled = false;
    busy = false;
  }
});

window.sheetAccount = {
  canSave: () => Boolean(user && store),
  async flushDraft() {
    if (busy || editing?.syncing) throw new Error('Aguarde a operação atual.');
    if (editing) await captureDraft();
  },
  assetOwner: () => user?.uid || '',
  artRecords: owner => owner && owner === user?.uid ? listDrafts(owner).then(records =>
    records.map(record => ({ name: record.name || 'Rascunho da conta', data: JSON.parse(record.sheet) }))) : [],
  openAccount() { el('campaigns-open').click(); },
  hasUploaded(frame) { return uploads.has(uploadKey(frame.id, frame.contentWindow.sheetLibrary?.currentId())); },
  storageState() { return editing && { ...editing, error: editing.error || editing.syncError }; },
  async saveLocal(frame) {
    if (frame !== editorFrame(selectedKind())) return;
    if (!store) throw new Error('A nuvem está indisponível. A ficha continua guardada neste dispositivo.');
    if (!user) { this.openAccount(); return; }
    const linked = uploads.get(uploadKey(frame.id, frame.contentWindow.sheetLibrary.currentId()));
    if (linked) await openAccountSheet(linked);
    else showSaveOptions(frame);
  },
  configureVisibility() {
    const frame = el('cloud-editor-frame');
    if (frame && editing?.kind === 'herois' && user) showSaveOptions(frame, true);
  },
  async saveEditor() {
    if (busy || !editing || selectedKind() !== editing.kind) return;
    await captureDraft();
    const draft = await getDraft(editing);
    if (draft) await compareDraft(draft);
  },
  async closeAccountEditor(kind) {
    if (editing?.kind !== kind) return;
    await captureDraft();
    closeEditor();
  },
  async libraryChoices(kind) {
    const owner = user?.uid;
    if (!owner || !store) return [];
    const pending = (await listDrafts(owner)).filter(record => record.kind === kind);
    let cloud = [];
    let offline = !navigator.onLine;
    if (!offline) {
      try { cloud = await (kind === 'herois' ? store.mine() : store.myAggressors()); }
      catch { offline = true; }
    }
    if (user?.uid !== owner) return [];
    const localById = new Map(pending.map(record => [record.id, record]));
    const cloudById = new Map(cloud.map(record => [record.id, record]));
    const rows = [...pending, ...cloud.filter(record => !localById.has(record.id))].map(record => {
      const draft = localById.get(record.id);
      const published = cloudById.get(record.id);
      return {
        name: record.name || 'Ficha sem nome',
        source: !draft ? 'Na nuvem' : draft.firstUpload ? 'Envio inicial pendente' :
          offline || published ? 'Sincronização pendente' : 'Rascunho · Ficha excluída da nuvem',
        tone: draft ? 'pending' : 'saved',
        readData: () => JSON.parse(record.sheet),
        open: () => openAccountSheet(record, kind),
        remove: published?.owner === owner ? async () => {
          if (busy) return '';
          busy = true;
          try { return await deleteAccountSheet(published, kind); }
          catch (error) { throw new Error(message(error)); }
          finally { busy = false; }
        } : undefined,
      };
    });
    return Object.assign(rows, { offline });
  },
  async gameChoices() {
    const owner = user?.uid;
    if (!owner || !store) return [];
    const pending = await listDrafts(owner);
    const results = await Promise.allSettled([store.mine(), store.myAggressors()]);
    if (owner !== user?.uid) return [];
    const records = new Map(pending.map(record => [record.kind + ':' + record.id, record]));
    for (const [index, result] of results.entries()) {
      if (result.status !== 'fulfilled') continue;
      const kind = index === 0 ? 'herois' : 'agressores';
      for (const record of result.value) {
        const key = kind + ':' + record.id;
        if (!records.has(key)) records.set(key, { ...record, kind });
      }
    }
    const active = editing && selectedKind() === editing.kind ? editing.kind + ':' + editing.id : null;
    return [...records].filter(([key]) => key !== active).map(([key, record]) => ({
      key: 'account:' + key,
      kind: record.kind,
      name: record.name || 'Sem nome',
      source: record.version ? record.firstUpload ? 'Envio inicial pendente' : 'Sincronização pendente' : 'Na nuvem',
      autoSave: true,
      async open() {
        if (user?.uid !== owner) throw new Error('Entre na conta da ficha.');
        const local = await getDraft(record);
        const sheet = local || await store.getSheet(record.kind, record.id);
        if (!sheet) throw new Error('A ficha não está disponível.');
        let previous = local?.version;
        return {
          data: JSON.parse(sheet.sheet),
          async save(data) {
            if (user?.uid !== owner) throw new Error('Entre na conta da ficha.');
            const { id, kind } = record;
            const name = String((kind === 'herois' ? data.fields.nome : data.name) || '').trim();
            const draft = { id, kind, name, owner, sheet: JSON.stringify(data) };
            if (kind === 'herois') draft.visibility = sheet.visibility;
            if (local?.firstUpload) Object.assign(draft, { firstUpload: true, localId: local.localId });
            const next = await writeDraft(draft, previous);
            if (!next) throw new Error('A ficha mudou em outra janela. Reabra a ficha para continuar.');
            previous = next.version;
          },
        };
      },
    }));
  },
};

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
window.addEventListener('hashchange', followFragment);

async function connectAccount() {
  status('Conectando ao Firebase…');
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
  } finally {
    notifyAccount();
  }
}

if (navigator.onLine) void connectAccount();
else {
  status('Sem conexão. O editor local continua disponível.', true);
  notifyAccount();
  window.addEventListener('online', connectAccount, { once: true });
}
