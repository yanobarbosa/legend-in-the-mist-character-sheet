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
  const valueOf = value => typeof value === 'boolean' ? { booleanValue: value } :
    typeof value === 'number' ? { integerValue: String(value) } :
    value && typeof value === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(value)
      .map(([key, item]) => [key, valueOf(item)])) } } : { stringValue: value };
  return { update: {
    name: database + '/' + path,
    fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, valueOf(value)])),
  } };
}

function stamped(path, data, field) {
  return { ...write(path, data), updateTransforms: [{ fieldPath: field, setToServerValue: 'REQUEST_TIME' }] };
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
await expect(commit(narrator, remove(aggressor)), 403, 'Outro usuário não exclui agressor');
await expect(commit(owner, remove(aggressor)), 200, 'Dono exclui agressor');
await expect(read(aggressor, owner), 404, 'Agressor excluído desaparece da conta');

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
await expect(commit(outsider, remove(character)), 403, 'Quem lê uma ficha pública não pode excluí-la');
await expect(commit(narrator, remove(character)), 403, 'Narrador não exclui ficha de jogador');
await expect(commit(owner, remove(character)), 403, 'Exclusão deve remover o vínculo de campanha');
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
await expect(commit(owner, remove(character)), 200, 'Dono exclui personagem sem campanha');
await expect(read(character, owner), 404, 'Personagem excluído desaparece da conta');

const playerToken = token();
const playerShare = 'shares/' + playerToken;
await expect(commit(player, write(anotherCharacter, { ...linked, owner: player.localId, visibility: 'link', token: playerToken }),
  write(playerShare, { character: anotherCharacter.split('/')[1], name: base.name, owner: player.localId, sheet })),
200, 'Jogador publica link de personagem vinculado');
await expect(commit(owner, remove(playerShare)), 403, 'Outro usuário não exclui link');
const dropMember = remove(member + player.localId);
await expect(commit(player, remove(anotherCharacter), dropMember, remove(playerShare)), 403, 'Exclusão exige remover campanha do perfil');
await expect(commit(player, remove(anotherCharacter), dropMember, remove(credit(player))), 403, 'Exclusão exige remover o compartilhamento');
await expect(commit(player, remove(anotherCharacter), dropMember, remove(credit(player)), remove(playerShare)),
  200, 'Dono exclui personagem vinculado e seu compartilhamento');
await expect(read(anotherCharacter, player), 404, 'Ficha vinculada excluída');
await expect(read(member + player.localId, narrator), 404, 'Ficha removida da campanha');
await expect(read(credit(player), outsider), 404, 'Vínculo removido do perfil do jogador');
await expect(read(playerShare), 403, 'Link da ficha excluída deixa de funcionar');

const narratorInvite = await makeInvite();
const narratorCharacter = 'characters/' + token();
const absentShare = token();
await expect(commit(narrator, write(narratorCharacter, { ...linked, owner: narrator.localId, visibility: 'link', token: absentShare }),
  membership(narrator, narratorCharacter, narratorInvite), remove(narratorInvite)), 200, 'Narrador vincula personagem próprio');
await expect(commit(narrator, remove(narratorCharacter), remove(member + narrator.localId), remove('shares/' + absentShare)),
  200, 'Narrador exclui ficha própria com link ausente');
await expect(read(credit(narrator), outsider), 200, 'Narrador mantém seu papel após excluir personagem');
console.log('Perfis públicos, campanhas, convites, propriedade, visibilidade e exclusão verificados.');

const joinAgain = async who => {
  const invitation = await makeInvite();
  const hero = 'characters/' + token();
  await expect(commit(who, write(hero, { ...linked, owner: who.localId }), membership(who, hero, invitation),
    remove(invitation), campaignCredit(who, 'player')), 200, 'Jogador de teste entra para a sessão');
  return hero;
};
const ownerHero = await joinAgain(owner);
const playerHero = await joinAgain(player);
const otherCampaign = token();
await expect(commit(outsider, write('campaigns/' + otherCampaign, { name: 'Outra campanha', narrator: outsider.localId }),
  write(profile(outsider) + '/campaigns/' + otherCampaign, { name: 'Outra campanha', role: 'narrator' })),
200, 'Outra conta narra sua própria campanha');

const session = 'campaigns/' + campaign + '/sessions/' + token();
const info = { title: 'Átrio de treinamento', scene: '', stakes: '', spotlight: '', phase: 'estabelecer', revision: 0, closed: false };
await expect(commit(player, stamped(session, info, 'updated')), 403, 'Jogador não cria sessão');
await expect(commit(narrator, stamped(session, { ...info, secret: 'Pista oculta' }, 'updated')), 403, 'Documento público rejeita campos privados');
await expect(commit(narrator, stamped(session, info, 'updated')), 200, 'Narrador cria sessão');
await expect(read(session, owner), 200, 'Jogador abre sessão da campanha');
await expect(read(session, outsider), 403, 'Narrador de outra campanha não vê a sessão');
await expect(read(session), 403, 'Sessão exige conta');
const party = 'campaigns/' + campaign + '/party/fellowship';
const fellowship = { name: 'Aprendizes da Névoa', description: '', members: '', resources: '',
  theme: 'Sempre juntos', mission: 'Proteger os viajantes', power: 'Unidos', weakness: 'Atrasos', revision: 1 };
await expect(commit(owner, stamped(party, fellowship, 'updated')), 403, 'Jogador não publica ficha da Comitiva');
await expect(commit(narrator, stamped(party, { ...fellowship, notes: 'Segredo' }, 'updated')), 403, 'Ficha compartilhada exclui campos privados');
await expect(commit(narrator, stamped(party, fellowship, 'updated')), 200, 'Narradora publica a Comitiva');
await expect(read(party, player), 200, 'Integrante lê a Comitiva');
await expect(read(party, outsider), 403, 'Outra campanha não lê a Comitiva');

const privateState = session + '/private/state';
const first = { scene: JSON.stringify({ notes: 'Pista oculta' }), revision: 1, operation: token() };
await expect(commit(narrator, stamped(privateState, first, 'updated')), 200, 'Narrador salva cena privada');
await expect(read(privateState, narrator), 200, 'Narrador lê a cena privada');
await expect(read(privateState, player), 403, 'Jogador não recebe a cena privada');
const second = { ...first, scene: JSON.stringify({ notes: 'Revisada' }), revision: 2, operation: token() };
await expect(commit(player, stamped(privateState, second, 'updated')), 403, 'Jogador não muda a cena');
await expect(commit(narrator, stamped(privateState, { ...second, operation: first.operation }, 'updated')),
  403, 'Operação repetida não grava nova revisão');
await expect(commit(narrator, stamped(privateState, second, 'updated')), 200, 'Narrador aplica revisão esperada');
await expect(commit(narrator, stamped(privateState, { ...second, operation: token() }, 'updated')),
  403, 'Revisão concorrente rejeitada');

const publicDetail = session + '/reveals/' + token();
const secretDetail = session + '/audiences/' + owner.localId + '/details/' + token();
const reveal = { kind: 'pista', name: 'Pista', text: 'Insígnia encontrada' };
await expect(commit(narrator, stamped(publicDetail, reveal, 'created'), stamped(secretDetail, reveal, 'created')),
  200, 'Narrador revela uma pista pública e outra seletiva');
await expect(read(publicDetail, player), 200, 'Jogador vê informação revelada');
await expect(read(secretDetail, owner), 200, 'Destinatário recebe a informação seletiva');
await expect(read(secretDetail, player), 403, 'Outro jogador não recebe informação seletiva');

const operation = session + '/declarations/' + token();
const action = { author: owner.localId, hero: ownerHero.split('/')[1],
  text: 'Examinar o autômato', objective: 'Descobrir sua origem', resolution: 'detalhada', status: 'pendente' };
await expect(read(operation, owner), 404, 'Jogador verifica se a declaração já foi enviada');
await expect(commit(owner, stamped(operation, { ...action, hero: playerHero.split('/')[1] }, 'created')),
  403, 'Jogador não declara ação como outro Herói');
await expect(commit(owner, stamped(operation, action, 'created')), 200, 'Jogador declara uma ação como seu Herói');
await expect(read(operation, player), 403, 'Jogador não lê a declaração de outra conta');
await expect(commit(owner, stamped(operation, action, 'created')), 403, 'Reenvio não duplica declaração');
const rollPath = session + '/declarations/' + token();
const rollData = { first: 4, second: 3, power: 6, total: 13, source: 'dados físicos' };
await expect(commit(owner, stamped(rollPath, { ...action, roll: { ...rollData, total: 99 } }, 'created')),
  403, 'Totais de rolagem inconsistentes são rejeitados');
await expect(commit(owner, stamped(rollPath, { ...action, roll: rollData }, 'created')),
  200, 'Jogador registra os dados e o Poder da própria ação');
const decision = status => ({ ...write(operation, { status }), updateMask: { fieldPaths: ['status'] } });
await expect(commit(owner, decision('aceita')), 403, 'Jogador não aprova sua própria declaração');
await expect(commit(narrator, decision('aceita')), 200, 'Narrador pode aceitar a declaração');
await expect(commit(narrator, decision('recusada')), 403, 'Decisão confirmada é protegida contra reaplicação');
const review = session + '/reviews/' + owner.localId;
const proposed = { revision: 1, hero: ownerHero.split('/')[1], patch: JSON.stringify({ conditions: [{ name: 'Cansado', marks: [2] }] }) };
await expect(commit(owner, stamped(review, proposed, 'updated')), 403, 'Jogador não altera a proposta da Narradora');
await expect(commit(narrator, stamped(review, { ...proposed, hero: playerHero.split('/')[1] }, 'updated')), 403, 'Revisão exige o Herói do destinatário');
await expect(commit(narrator, stamped(review, proposed, 'updated')), 200, 'Narradora propõe revisão da ficha');
await expect(read(review, owner), 200, 'Dono da ficha vê a revisão');
await expect(read(review, player), 403, 'Outro jogador não vê a revisão');

const unlink = (path, change = { campaign: '' }) => ({
  ...write(path, change), updateMask: { fieldPaths: Object.keys(change) },
});
await expect(commit(narrator, unlink(ownerHero, { campaign: '', name: 'Editado' }),
  remove(member + owner.localId), remove(credit(owner))), 403, 'Expulsão não autoriza edição da ficha');
await expect(commit(narrator, unlink(ownerHero), remove(member + owner.localId), remove(credit(owner))),
  200, 'Narrador remove jogador e vínculos em uma operação');
await expect(read(session, owner), 403, 'Expulsão revoga leitura da sessão');
await expect(read(secretDetail, owner), 403, 'Expulsão revoga leitura seletiva');
await expect(read(operation, owner), 403, 'Expulsão revoga leitura das declarações');
await expect(read(review, owner), 403, 'Expulsão revoga leitura da revisão da sessão');
await expect(commit(player, unlink(playerHero), remove(member + player.localId), remove(credit(player))),
  200, 'Jogador pode sair voluntariamente');
await expect(read(session, player), 403, 'Saída revoga a sessão para o jogador');
await expect(commit(narrator, stamped(session, { ...info, closed: true, revision: 1 }, 'updated')), 200, 'Narrador encerra sessão');
await expect(commit(narrator, stamped(privateState, { ...second, revision: 3, operation: token() }, 'updated')),
  403, 'Cena encerrada não aceita alterações');
console.log('Sessões verificadas: campanhas isoladas, cena privada, revelação seletiva, revisões, ações e revogação de acesso.');
