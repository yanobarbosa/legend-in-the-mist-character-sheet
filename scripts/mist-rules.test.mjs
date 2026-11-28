import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../web/mist-rules.js';

const rules = globalThis.mistRules;
const addTag = (scene, owner, name, properties = {}) => {
  const record = rules.storyTag({ name, ...properties }, { id: owner.id, type: owner.type, sceneId: scene.id });
  scene.tags.push(record);
  return record;
};

test('condições mantêm marcadores individuais, empilhamento, redução e qualificador', () => {
  assert.deepEqual(rules.marks([6, '2', 2, 9, 0, 4]), [2, 4, 6]);
  assert.deepEqual(rules.apply([], 3), [3]);
  assert.deepEqual(rules.apply([2, 4], 2), [2, 3, 4]);
  assert.deepEqual(rules.apply([2, 3, 4], 2), [2, 3, 4, 5]);
  assert.deepEqual(rules.apply([6], 6), [6]);
  assert.deepEqual(rules.reduce([2, 3, 4, 5], 4), [1]);
  assert.equal(rules.tier([2, 3, 5]), 5);
  assert.equal(rules.tier(rules.reduce([2, 3], 3)), 0);
});

test('rótulos ambientais podem ser usados sem transferir, e uso único expira mecanicamente', () => {
  const scene = rules.newScene('Ponte de pedra');
  const tag = addTag(scene, rules.owner(scene, scene.id), 'Solo escorregadio', { singleUse: true, hindering: true });
  const action = { invoked: [], burned: '' };
  assert.equal(rules.useTag(tag, { use: 'hinder', actorId: 'hero', action }), -1);
  assert.equal(tag.ownerId, scene.id);
  assert.equal(tag.state, 'scratched');
  assert.throws(() => rules.useTag(tag, { use: 'help', actorId: 'hero', action }), /indisponível/);
});

test('queima só para rótulo pessoal de uso repetido e uma vez por ação; consumível aceita uso parcial', () => {
  const scene = rules.newScene();
  const hero = rules.addHero(scene, { fields: {} }, 'Kael');
  const rival = rules.addHero(scene, { fields: {} }, 'Elenya');
  const ammunition = addTag(scene, hero, 'Munição corrosiva', { consumable: true });
  const disposable = addTag(scene, hero, 'Abordagem breve', { singleUse: true });
  const torch = addTag(scene, hero, 'Tocha');
  const action = { invoked: [], burned: '' };
  assert.throws(() => rules.useTag(ammunition, { use: 'burn', actorId: rival.id, action }), /queima/);
  assert.throws(() => rules.useTag(disposable, { use: 'burn', actorId: hero.id, action }), /queima/);
  assert.equal(rules.useTag(ammunition, { use: 'help', actorId: hero.id, action }), 1);
  assert.equal(ammunition.state, 'active');
  assert.throws(() => rules.useTag(ammunition, { use: 'hinder', actorId: hero.id, action }), /já foi invocado/);
  assert.throws(() => rules.useTag(ammunition, { use: 'burn', actorId: hero.id, action }), /queima/);
  const next = { invoked: [], burned: '' };
  assert.equal(rules.useTag(ammunition, { use: 'burn', actorId: hero.id, action: next }), 3);
  assert.equal(ammunition.state, 'scratched');
  assert.throws(() => rules.useTag(torch, { use: 'burn', actorId: hero.id, action: next }), /queima/);
});

test('migração mantém mochila, temas permanentes, vínculos, marcas e propriedade pendente', () => {
  const data = {
    fields: { nome: 'Soryan', mochila_1: 'Ferramentas de cirurgião', mochila_20: 'Conjunto extra',
      historia_8: 'Cadáver preparado', tema_1_titulo: 'Suturado', condicao_1: 'Ferido' },
    checks: { mochila_20_owned: true, historia_8_burn: true, condicao_1_3: true, promessa_1: true },
    supplement: {
      backpack: [{ id: 'e', name: 'Névoa', ownerType: 'scene', description: 'Legado' }],
      relationships: [{ companion: 'A', relationship: 'Confiança' }],
      quintessences: [{ name: 'B', description: 'Efeito' }],
    },
  };
  const tags = rules.readBackpack(data, 'soryan');
  assert.deepEqual(tags.map(tag => [tag.name, tag.state, tag.ownerType]), [
    ['Ferramentas de cirurgião', 'active', 'hero'], ['Conjunto extra', 'active', 'hero'],
    ['Cadáver preparado', 'scratched', 'hero'], ['Névoa', 'active', 'unclassified'],
  ]);
  const result = rules.writeBackpack(structuredClone(data), 'soryan', tags);
  assert.equal(result.fields.tema_1_titulo, 'Suturado');
  assert.equal(result.checks.condicao_1_3, true);
  assert.deepEqual(result.supplement.relationships, data.supplement.relationships);
  assert.deepEqual(result.supplement.quintessences, data.supplement.quintessences);
  assert.equal(result.supplement.backpack.length, 2);
  assert.equal(result.story.tags.find(tag => tag.id === 'e').description, 'Legado');
});

test('transferência mantém uma instância, atualiza Mochila e preserva Tema de História', () => {
  const scene = rules.newScene('Ruínas');
  const soryan = rules.addHero(scene, { fields: { mochila_1: 'Ferramentas de cirurgião' } }, 'Soryan', 'device:soryan');
  assert.equal(rules.addHero(scene, { fields: {} }, 'Soryan', 'device:soryan'), soryan);
  const tag = addTag(scene, rules.owner(scene, scene.id), 'Grimório abandonado', { consumable: true, expiration: 'Ao amanhecer' });
  const theme = { id: 'grimorio', type: 'theme', parentId: scene.id, anchorId: tag.id, name: 'Grimório', conditions: [] };
  scene.elements.push(theme);
  tag.storyThemeId = theme.id;
  assert.throws(() => rules.transfer(scene, tag, theme.id), /próprio tema/);
  rules.transfer(scene, tag, soryan.id);
  assert.equal(theme.parentId, soryan.id);
  const states = rules.heroSheet(scene, soryan);
  assert.equal(states.fields.mochila_2, 'Grimório abandonado');
  assert.equal(states.story.tags[1].id, tag.id);
  assert.equal(states.story.tags[1].expiration, 'Ao amanhecer');
  assert.equal(states.story.themes[0].id, tag.storyThemeId);
  const restored = rules.importScene(JSON.parse(JSON.stringify(scene)));
  assert.equal(restored.tags.filter(record => record.id === tag.id).length, 1);
  assert.equal(rules.ownedTags(restored, scene.id).length, 0);
});

test('Desafios vinculados usam um estado, cartas independentes e novas instâncias preservam seus próprios estados', () => {
  const scene = rules.newScene();
  const baseline = {
    shared: { name: 'Lyandor', tags: [{ id: 'regio', text: 'Poder régio' }],
      conditions: [rules.condition({ name: 'barreira', initial: [6], marks: [3] })] },
    cards: [
      { id: 'vigia', linked: true }, { id: 'influencia', linked: true },
      { id: 'independente', linked: false, own: { name: 'Automato', tags: [], conditions: [] } },
    ],
  };
  const first = rules.addChallenge(scene, baseline, 'Instância 1');
  const other = rules.addChallenge(scene, baseline, 'Instância 2');
  first.conditions[0].marks = rules.reduce(first.conditions[0].marks, 1);
  first.groups[0].conditions.push(rules.condition({ name: 'Corroído', marks: [3], temporary: true }));
  const added = addTag(scene, first, 'Blindagem danificada');
  const current = rules.challengeSheet(scene, first);
  assert.deepEqual(current.shared.conditions[0].marks, [5]);
  assert.deepEqual(current.cards[2].own.conditions[0].marks, [3]);
  assert.equal(current.shared.tags.find(record => record.id === added.id).text, 'Blindagem danificada');
  assert.equal(rules.challengeSheet(scene, other).shared.tags.length, 1);
  assert.deepEqual(rules.challengeSheet(scene, other).shared.conditions[0].marks, [6]);
  assert.equal(rules.challengeSheet(scene, first, true).shared.tags.length, 1);
  assert.deepEqual(rules.challengeSheet(scene, first, true).shared.conditions[0].marks, [6]);
  assert.deepEqual(baseline.shared.conditions[0].marks, [3]);
});

test('importação rejeita rótulos duplicados, referências vazias e ciclos', () => {
  const scene = rules.newScene();
  const tag = addTag(scene, rules.owner(scene, scene.id), 'Névoa');
  assert.throws(() => rules.importScene({ ...scene, tags: [...scene.tags, tag] }), /repetidos/);
  assert.throws(() => rules.importScene({ ...scene, tags: [{ ...tag, ownerId: 'ausente' }] }), /proprietário/);
  assert.throws(() => rules.importScene({
    ...scene, elements: [{ id: 'ritual', type: 'theme', parentId: 'ritual' }],
  }), /ciclo/);
});

test('Heróis da campanha guardam o vínculo uma vez e mantêm somente o estado da cena', () => {
  const scene = rules.newScene();
  const linked = rules.addCampaignHero(scene, 'campanha-1', 'personagem-1');
  assert.equal(rules.addCampaignHero(scene, 'campanha-1', 'personagem-1'), linked);
  linked.conditions.push(rules.condition({ name: 'Atordoado', marks: [2] }));
  const tag = addTag(scene, linked, 'Protegido pela névoa');
  const file = structuredClone(scene);
  file.elements[0].sheet = { fields: { nome: 'Ficha substituída' } };
  file.elements[0].name = 'Nome fornecido pelo arquivo';
  const restored = rules.importScene(file);
  assert.deepEqual(restored.elements[0].campaignHero, { campaignId: 'campanha-1', characterId: 'personagem-1' });
  assert.equal(restored.elements[0].sheet, undefined);
  assert.equal(restored.elements[0].name, '');
  assert.deepEqual(restored.elements[0].conditions[0].marks, [2]);
  assert.equal(restored.tags[0].ownerId, tag.ownerId);
  file.elements.push({ ...linked, id: 'outro-modulo' });
  assert.throws(() => rules.importScene(file), /vínculo de Herói inválido ou repetido/);
});

test('expandir mantém o título único e transferir leva os rótulos, a arte e as condições', () => {
  const scene = rules.newScene();
  const elenya = rules.addHero(scene, { fields: { mochila_1: 'Espada Glacial' } }, 'Elenya');
  const kael = rules.addHero(scene, { fields: {} }, 'Kael');
  const sword = rules.ownedTags(scene, elenya.id)[0];
  const originalId = sword.id;
  const theme = rules.createStoryTheme(scene, elenya.id, { art: 'https://example.test/espada.png', artSettings: { x: 10 } }, sword);
  const difficulty = addTag(scene, theme, 'Difícil de dominar', { hindering: true });
  theme.conditions.push(rules.condition({ name: 'Rachada', marks: [2] }));
  assert.equal(rules.themeTitle(scene, theme).id, originalId);
  assert.equal(scene.tags.filter(tag => tag.name === 'Espada Glacial').length, 1);
  rules.transferTheme(scene, theme, kael.id);
  assert.equal(rules.heroSheet(scene, elenya).story.themes.length, 0);
  const result = rules.heroSheet(scene, kael).story;
  assert.equal(result.tags[0].id, originalId);
  assert.equal(result.themes[0].id, theme.id);
  assert.equal(result.themes[0].tags[0].id, difficulty.id);
  assert.deepEqual(result.themes[0].conditions[0].marks, [2]);
  assert.equal(result.themes[0].artSettings.x, 10);
  const reopened = rules.addHero(rules.newScene(), { fields: {}, story: result }, 'Kael');
  assert.ok(reopened);
});

test('título retirado suspende o tema e cada rótulo remanescente pode ser preservado', () => {
  const scene = rules.newScene();
  const hero = rules.addHero(scene, { fields: {} }, 'Soryan');
  const theme = rules.createStoryTheme(scene, hero.id, { name: 'Lacaio suturado' });
  const tag = addTag(scene, theme, 'Musculatura reforçada');
  const title = rules.themeTitle(scene, theme);
  title.state = 'expired';
  assert.throws(() => rules.useTag(tag, { use: 'help', scene, actorId: hero.id }), /Resolva o destino/);
  rules.retireTheme(scene, theme, { [tag.id]: hero.id });
  assert.equal(rules.owner(scene, theme.id), undefined);
  assert.equal(tag.ownerId, hero.id);
  assert.equal(tag.storyThemeId, '');
  assert.equal(rules.useTag(tag, { use: 'help', scene, actorId: hero.id }), 1);
  assert.equal(title.state, 'expired');
});

test('tema personalizável consulta o cartão de condições do mesmo Desafio', () => {
  const scene = rules.newScene();
  const challenge = { id: 'torreta', type: 'challenge', conditions: [rules.condition({ name: 'Superaquecida', marks: [2] })] };
  scene.elements.push(challenge);
  const hero = rules.addHero(scene, { fields: {} }, 'Kael');
  const theme = rules.createStoryTheme(scene, hero.id, { name: 'Torreta arcana' });
  theme.conditionOwnerId = challenge.id;
  const associated = rules.themeConditions(scene, theme);
  assert.equal(associated, challenge.conditions);
  associated[0].marks = rules.apply(associated[0].marks, 2);
  assert.deepEqual(challenge.conditions[0].marks, [2, 3]);
  assert.deepEqual(rules.heroSheet(scene, hero).story.themes[0].conditions[0].marks, [2, 3]);
  assert.deepEqual(hero.conditions, []);
});
