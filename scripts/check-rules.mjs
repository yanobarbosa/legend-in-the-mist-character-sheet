import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const project = 'demo-legend-in-the-mist';
const database = `projects/${project}/databases/(default)/documents`;
const firestore = `http://127.0.0.1:8080/v1/${database}`;
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
const token = () => randomUUID().replaceAll('-', '');
const sheet = JSON.stringify({ fields: { nome: 'Herói' }, checks: {} });

async function request(url, user, body, method = body ? 'POST' : 'GET') {
  const headers = { 'Content-Type': 'application/json' };
  if (user) headers.Authorization = 'Bearer ' + user.idToken;
  const response = await fetch(url, { method, headers, body: body && JSON.stringify(body) });
  return { code: response.status, body: await response.json() };
}

async function account() {
  const result = await request(auth, null, {
    email: token() + '@example.test', password: token(), returnSecureToken: true,
  });
  assert.equal(result.code, 200, JSON.stringify(result.body));
  return result.body;
}

function write(path, data) {
  return { update: {
    name: database + '/' + path,
    fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, { stringValue: value }])),
  } };
}

function remove(path) {
  return { delete: database + '/' + path };
}

function commit(user, ...writes) {
  return request(firestore + ':commit', user, { writes });
}

async function expect(operation, code, label) {
  const result = await operation;
  assert.equal(result.code, code, label + ' ' + JSON.stringify(result.body));
  return result.body;
}

const [narrator, owner, player, outsider] = await Promise.all(Array.from({ length: 4 }, account));
const campaign = token();
const character = 'characters/' + token();
const aggressor = 'owners/' + owner.localId + '/aggressors/' + token();
const member = 'campaigns/' + campaign + '/members/';
const profile = who => 'profiles/' + who.localId;
const credit = who => profile(who) + '/campaigns/' + campaign;
const campaignCredit = (who, role) => write(credit(who), { name: 'Campanha', role });
const base = { owner: owner.localId, name: 'Herói', sheet, campaign: '', token: '', visibility: 'private' };
const read = (path, user) => request(firestore + '/' + path, user);
const campaignSheets = user => request(firestore + ':runQuery', user, { structuredQuery: {
  from: [{ collectionId: 'characters' }],
  where: { compositeFilter: { op: 'AND', filters: [
    { fieldFilter: { field: { fieldPath: 'campaign' }, op: 'EQUAL', value: { stringValue: campaign } } },
    { fieldFilter: { field: { fieldPath: 'visibility' }, op: 'EQUAL', value: { stringValue: 'campaign' } } },
  ] } },
} });
const makeInvite = async () => {
  const path = 'invites/' + token();
  const invitation = write(path, { campaign, name: 'Campanha' });
  invitation.updateTransforms = [{ fieldPath: 'created', setToServerValue: 'REQUEST_TIME' }];
  await expect(commit(narrator, invitation), 200, 'Narrador cria convite');
  return path;
};
const membership = (who, hero, path) =>
  write(member + who.localId, { character: hero.split('/')[1], invite: path.split('/')[1] });

await expect(read(character, owner), 404, 'Comparação permite consultar uma ficha ainda inexistente');
await expect(commit(owner, write(aggressor, { owner: owner.localId, name: 'Agressor', sheet })),
  200, 'Dono sincroniza agressor');
await expect(read(aggressor, owner), 200, 'Dono lê agressor');
await expect(read(aggressor, narrator), 403, 'Outro usuário não lê agressor');
await expect(commit(narrator, write(aggressor, { owner: owner.localId, name: 'Alterado', sheet })),
  403, 'Outro usuário não altera agressor');

await expect(commit(owner, write(profile(owner), { displayName: 'Guardião da Névoa' })), 200, 'Dono salva nome público');
await expect(read(profile(owner), outsider), 200, 'Usuário conectado vê nome público');
await expect(read(profile(owner)), 403, 'Perfil exige conta');
await expect(commit(outsider, write(profile(owner), { displayName: 'Outro nome' })), 403, 'Outro usuário não altera perfil');
await expect(commit(owner, write(profile(owner), { displayName: 'Guardião', email: 'teste@example.test' })),
  403, 'Perfil aceita apenas nome público');
const newCampaign = write('campaigns/' + campaign, { name: 'Campanha', narrator: narrator.localId });
await expect(commit(narrator, newCampaign), 403, 'Criação de campanha exige o vínculo no perfil');
await expect(commit(narrator, newCampaign, campaignCredit(narrator, 'narrator')), 200, 'Conta cria campanha');
await expect(commit(outsider, campaignCredit(outsider, 'narrator')), 403, 'Usuário externo não se atribui narração');
await expect(commit(owner, write(character, base)), 200, 'Dono cria personagem');
await expect(commit(owner, write(character, { ...base, campaign })), 403, 'Vínculo sem convite rejeitado');
const firstInvite = await makeInvite();
await expect(read(firstInvite), 403, 'Convite exige login');
await expect(read(firstInvite, owner), 200, 'Jogador pode abrir convite');
const linked = { ...base, campaign };
await expect(commit(owner, write(character, linked), membership(owner, character, firstInvite), remove(firstInvite),
  campaignCredit(owner, 'narrator')), 403, 'Convite não permite atribuir papel de narrador');
await expect(commit(owner, write(character, linked), membership(owner, character, firstInvite), remove(firstInvite),
  campaignCredit(owner, 'player')),
  200, 'Jogador entra com ficha existente');
await expect(read(firstInvite, outsider), 403, 'Convite consumido');

const secondInvite = await makeInvite();
const anotherCharacter = 'characters/' + token();
await expect(commit(player,
  write(anotherCharacter, { ...linked, owner: player.localId }),
  membership(player, anotherCharacter, secondInvite), remove(secondInvite),
  campaignCredit(player, 'player')), 200, 'Jogador entra criando ficha');
const publicCampaigns = await expect(read(profile(owner) + '/campaigns', outsider), 200, 'Usuário externo lista papéis do perfil');
assert.deepEqual(publicCampaigns.documents.map(item => item.fields), [
  { name: { stringValue: 'Campanha' }, role: { stringValue: 'player' } },
]);
await expect(read(credit(narrator), outsider), 200, 'Perfil mostra a campanha do narrador');
await expect(read(credit(narrator)), 403, 'Campanhas do perfil exigem conta');
await expect(read('campaigns/' + campaign, outsider), 403, 'Perfil não abre a campanha para usuário externo');
await expect(commit(owner, remove(credit(owner))), 403, 'Jogador não remove o papel enquanto participa');
await expect(read(character, owner), 200, 'Dono vê ficha privada');
await expect(read(character, narrator), 200, 'Narrador vê ficha privada');
await expect(read(character, player), 403, 'Outro jogador não lê ficha privada');
await expect(read(character, outsider), 403, 'Usuário externo não lê ficha privada');
await expect(read(member.slice(0, -1), player), 403, 'Jogador não lista o vínculo de fichas privadas');
await expect(commit(narrator, write(character, { ...linked, name: 'Alterada' })), 403, 'Narrador não edita');

await expect(commit(owner, write(character, { ...linked, visibility: 'campaign' })), 200, 'Visibilidade da campanha');
await expect(read(character, player), 200, 'Outro jogador lê ficha da campanha');
await expect(read(character, outsider), 403, 'Usuário externo não lê ficha da campanha');
const visible = await expect(campaignSheets(player), 200, 'Jogador lista fichas compartilhadas');
assert.deepEqual(visible.map(result => result.document.name), [database + '/' + character]);
await expect(campaignSheets(outsider), 403, 'Usuário externo não lista fichas da campanha');

await expect(commit(owner, write(character, { ...linked, visibility: 'public' })), 200, 'Visibilidade pública');
await expect(read(character, outsider), 200, 'Usuário externo lê ficha pública');
await expect(read(character), 403, 'Ficha pública exige conta');
const privateCharacter = 'characters/' + token();
await expect(commit(owner, write(privateCharacter, base)), 200, 'Autor também tem ficha privada');
const publicSheets = await expect(request(firestore + ':runQuery', outsider, { structuredQuery: {
  from: [{ collectionId: 'characters' }],
  where: { compositeFilter: { op: 'AND', filters: [
    { fieldFilter: { field: { fieldPath: 'owner' }, op: 'EQUAL', value: { stringValue: owner.localId } } },
    { fieldFilter: { field: { fieldPath: 'visibility' }, op: 'EQUAL', value: { stringValue: 'public' } } },
  ] } },
} }), 200, 'Perfil inclui apenas fichas públicas do autor');
assert.deepEqual(publicSheets.map(item => item.document.name), [database + '/' + character]);

const capability = token();
const share = 'shares/' + capability;
await expect(commit(owner, write(character, { ...linked, visibility: 'link', token: capability }),
  write(share, { character: character.split('/')[1], name: base.name, owner: owner.localId, sheet })),
200, 'Dono publica link');
await expect(read(share), 200, 'Visitante com link lê ficha');
await expect(read(character, outsider), 403, 'Documento principal protegido');
await expect(request(firestore + '/shares'), 403, 'Visitante não lista links');
await expect(commit(owner, write(character, linked), remove(share)), 200, 'Dono revoga link');
await expect(read(share), 403, 'Link revogado perde acesso');

await expect(commit(owner, write(character, base), remove(member + owner.localId)), 403, 'Saída não deixa vínculo público antigo');
await expect(commit(owner, write(character, base), remove(member + owner.localId), remove(credit(owner))),
  200, 'Dono desvincula ficha');
await expect(read(credit(owner), outsider), 404, 'Campanha sai do perfil ao deixar a campanha');
await expect(read(character, narrator), 403, 'Narrador perde acesso após saída');
console.log('Perfis públicos, campanhas, convites, propriedade e quatro modos de visibilidade verificados.');
