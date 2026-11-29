import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../web/mist-rules.js';
import '../web/mist-growth.js';
import '../web/mist-play.js';
import '../web/mist-expedition.js';

globalThis.window = globalThis;
await import('../web/mist-review.js');

const rules = globalThis.mistRules;
const play = globalThis.mistPlay;
const growth = globalThis.mistGrowth;
const expedition = globalThis.mistExpedition;
const request = (overrides = {}) => ({ id: rules.id(), mode: 'detalhada', actor: '',
  description: 'Uma ação da sessão', dice: [4, 3], virtue: 0, ...overrides });
const marks = record => rules.tier(record.marks);

test('2d6, duplos, Poder negativo e orçamento de Efeitos são calculados separadamente', () => {
  assert.equal(play.resolveRoll([1, 1], 12).outcome, 'failure');
  assert.equal(play.resolveRoll([6, 6], -11).outcome, 'clean');
  assert.equal(play.resolveRoll([5, 3], -2).outcome, 'failure');
  assert.equal(play.resolveRoll([5, 3], -1).outcome, 'cost');
  assert.equal(play.budget('detalhada', 'cost', -1), 1);
  assert.equal(play.budget('detalhada', 'failure', 12), 0);
  assert.equal(play.budget('reacao', 'clean', -4), 2);
  assert.equal(play.budget('reacao', 'cost', 2), 2);
  assert.equal(play.budget('simples', null, -3, 2), 2);
  assert.throws(() => play.resolveRoll([7, 2], 9), /dados válidos/);
  const conditions = [{ id: 1, tier: 2, use: 'help' }, { id: 2, tier: 3, use: 'help' },
    { id: 3, tier: 2, use: 'hinder' }, { id: 4, tier: 1, use: 'hinder' }];
  assert.equal(play.calculate([], conditions).power, 1);
  assert.equal(play.calculate([], conditions, -6).power, -5);
  assert.throws(() => play.calculate([], conditions, 2), /Modificador inválido/);
  assert.throws(() => play.calculate([{ id: 1, use: 'help' }, { id: 1, use: 'hinder' }]), /mesmo rótulo/);
  assert.equal(play.calculate([{ id: 1, use: 'burn', canBurn: true }]).power, 3);
  assert.throws(() => play.calculate([{ id: 1, use: 'burn', canBurn: false }]), /único rótulo/);
});

test('Arcanuum: Kael gasta seis pontos na Torreta, Elenya congela e a Reação reduz o golpe', () => {
  let scene = rules.newScene('Átrio de treinamento');
  const kael = rules.addHero(scene, { fields: { nome: 'Kael Dravannis', tema_1_titulo: 'Artífice',
    tema_1_poder_1: 'Engrenagens', tema_1_poder_2: 'Precisão' }, checks: {} }, 'Kael Dravannis');
  const elenya = rules.addHero(scene, { fields: { nome: 'Elenya Valtheris', tema_1_titulo: 'Criomancia' }, checks: {} }, 'Elenya Valtheris');
  const soryan = rules.addHero(scene, { fields: { nome: 'Soryan Velmort' }, checks: {} }, 'Soryan Velmort');
  const challenge = rules.addChallenge(scene, { shared: { name: 'Autômato de treinamento', conditions: [], tags: [],
    limits: [{ id: 'estancar', name: 'Estancar', value: 4 }] },
    cards: [{ id: 'automato', linked: true, visual: { roles: ['Aggressor'] } }] }, 'Autômato de treinamento');
  rules.addChallenge(scene, { shared: { name: 'Lyandor Valtheris', conditions: [], tags: [] },
    cards: [{ id: 'lyandor', linked: true, visual: { roles: ['Support'] } }] }, 'Lyandor Valtheris');
  const turret = rules.createStoryTheme(scene, kael.id, { name: 'Torreta Arcana' });
  rules.createStoryTheme(scene, soryan.id, { name: 'Lacaio Suturado' });
  const names = ['Emissor de alta precisão', 'Munição corrosiva', 'Reservatório adicional'];
  const turn = request({ actor: kael.id, description: 'Kael reconfigura sua torreta.', virtue: 3,
    tags: play.permanentTags(scene, kael.id).map(tag => ({ id: tag.id, use: 'help' })),
    effects: names.map(name => ({ type: 'tag', owner: turret.id, name, main: true })) });
  assert.equal(rules.ownedTags(scene, turret.id).length, 0);
  scene = play.confirmAction(scene, turn);
  const first = play.events(scene).at(-1);
  assert.deepEqual([first.modifier.power, first.result.total, first.spent, first.remaining], [6, 13, 6, 0]);
  assert.deepEqual(rules.ownedTags(scene, turret.id).map(tag => tag.name), names);
  assert.equal(play.confirmAction(scene, turn), scene);

  scene = play.confirmAction(scene, request({ actor: elenya.id, virtue: 3, dice: [4, 4],
    tags: play.permanentTags(scene, elenya.id).map(tag => ({ id: tag.id, use: 'help' })),
    effects: [{ type: 'apply', owner: challenge.id, name: 'Congelado', tier: 4, main: true, limit: 'estancar' }] }));
  assert.deepEqual(rules.owner(scene, challenge.id).conditions[0].marks, [4]);
  assert.equal(play.events(scene).at(-1).limitsReached[0].name, 'Estancar');

  const threat = { id: rules.id(), description: 'Golpe mecânico', consequence: 'ferido-3',
    reaction: true, status: 'anunciada', targets: [elenya.id], sourceId: challenge.id,
    effects: [{ id: 'golpe', type: 'apply', owner: elenya.id, name: 'Ferido', tier: 3 }] };
  scene = play.saveThreat(scene, threat);
  assert.throws(() => play.concretize(scene, threat.id), /Reação pendente/);
  const reduce = request({ actor: elenya.id, mode: 'reacao', threat: threat.id, dice: [4, 4],
    effects: [{ type: 'avoidCondition', imminent: 'golpe', tier: 1, name: 'Ferido' }] });
  scene = play.confirmAction(scene, reduce);
  assert.equal(rules.owner(scene, elenya.id).conditions.length, 0);
  assert.equal(play.threats(scene)[0].effects[0].tier, 2);
  assert.equal(play.confirmAction(scene, reduce), scene);
  scene = play.concretize(scene, threat.id);
  assert.deepEqual(rules.owner(scene, elenya.id).conditions.map(marks), [2]);
  assert.throws(() => play.concretize(scene, threat.id), /pendente/);
  assert.equal(rules.tiers.length, 6);

  const sword = rules.storyTag({ id: 'espada-glacial', name: 'Espada Glacial de Valtheris' },
    { id: scene.id, type: 'scene', sceneId: scene.id });
  scene.tags.push(sword);
  rules.transfer(scene, sword, elenya.id);
  const item = rules.createStoryTheme(scene, elenya.id, { art: 'https://example.test/espada.png' }, sword);
  const original = item.anchorId;
  rules.transferTheme(scene, item, kael.id);
  assert.equal(item.anchorId, original);
  assert.equal(item.art, 'https://example.test/espada.png');
  assert.equal(scene.tags.filter(tag => tag.id === original).length, 1);
  assert.equal(rules.ownedTags(scene, kael.id).some(tag => tag.id === original), true);
});

test('Fraqueza permanente gera Melhoria uma vez; queima e uso único só alteram a ação confirmada', () => {
  let scene = rules.newScene();
  const hero = rules.addHero(scene, { fields: { nome: 'Soryan', tema_1_titulo: 'Cirurgião', tema_1_fraqueza_1: 'Vulnerável' } }, 'Soryan Velmort');
  const weakness = play.permanentTags(scene, hero.id).find(tag => tag.weak).id;
  const active = rules.storyTag({ name: 'Alça improvisada', singleUse: true }, { id: hero.id, type: 'hero', sceneId: scene.id });
  scene.tags.push(active);
  const throwaway = request({ actor: hero.id, mode: 'simples', tags: [{ id: active.id, use: 'burn' }] });
  assert.throws(() => play.confirmAction(scene, throwaway), /queima/);
  assert.equal(active.state, 'active');
  for (let index = 0; index < 3; index++) {
    const action = request({ actor: hero.id, mode: 'rapida', tags: [{ id: weakness, use: 'hinder' }] });
    scene = play.confirmAction(scene, action);
    assert.equal(play.confirmAction(scene, action), scene);
  }
  const sheet = rules.owner(scene, hero.id).sheet;
  assert.equal(growth.themes(sheet)[0].growth.progress, 1);
  growth.spend(sheet, '1', 'poder', { name: 'Agulha impecável' });
  assert.equal(sheet.fields.tema_1_poder_1, 'Agulha impecável');
  growth.grantProgress(sheet, '1');
  growth.spend(sheet, '1', 'promessa');
  assert.equal(sheet.checks.promessa_1, true);
  const spent = request({ actor: hero.id, mode: 'simples', tags: [{ id: active.id, use: 'help' }] });
  let next = play.confirmAction(scene, spent);
  assert.equal(next.tags[0].state, 'scratched');
  next = play.compensate(next, spent.id);
  assert.equal(next.tags[0].state, 'active');
  assert.throws(() => play.compensate(next, spent.id), /reversão/);
});

test('Efeitos preservam orçamento, propósito, redução e reversão condicionada à revisão atual', () => {
  assert.throws(() => play.costs([{ type: 'feat' }], 2), /propósito principal/);
  assert.throws(() => play.costs([{ type: 'single' }], 2), /último ponto/);
  assert.throws(() => play.costs([{ type: 'tag' }], 2, true), /Reação/);
  assert.deepEqual(play.costs([{ type: 'discover', main: true }, { type: 'feat' }, { type: 'single' }], 3),
    { spent: 3, remaining: 0 });
  let scene = rules.newScene();
  const seed = request({ mode: 'simples', granted: 2, effects: [{ type: 'apply', owner: scene.id, name: 'Confusão', tier: 2 }] });
  scene = play.confirmAction(scene, seed);
  assert.deepEqual(scene.conditions.map(marks), [2]);
  const next = play.confirmAction(scene, request({ mode: 'simples', granted: 1,
    effects: [{ type: 'reduce', owner: scene.id, name: 'Confusão', tier: 1 }] }));
  assert.deepEqual(next.conditions.map(marks), [1]);
  assert.throws(() => play.compensate(next, seed.id), /posteriores/);
});

test('Evolução e substituição preservam histórico, Temas nascentes e excedente de Promessa', () => {
  const sheet = { fields: { tema_1_titulo: 'Antigo', tema_1_poder_1: 'A', tema_1_poder_2: 'B',
    tema_1_poder_3: 'C', tema_1_fraqueza_1: 'V', tema_1_fraqueza_2: 'W' }, checks: {} };
  growth.promise(sheet, 4);
  growth.transform(sheet, '1', { type: 'substituir', name: 'Novo', mission: 'Cuidar das brasas', weakness: 'Ansioso', virtue: 'origem' });
  const progress = growth.existing(sheet);
  assert.equal(progress.realizations.length, 1);
  assert.equal(sheet.checks.promessa_2, true);
  assert.equal(sheet.checks.promessa_3, false);
  assert.equal(progress.history.find(event => event.operation === 'substituir').previous.fields.titulo, 'Antigo');
  growth.improve(sheet, '1', 'Primeiro');
  growth.improve(sheet, '1', 'Segundo');
  growth.improve(sheet, '1');
  assert.equal(growth.count(growth.themes(sheet)[0], 'melhoria'), 1);
  assert.equal(growth.themes(sheet)[0].growth.newborn, false);
  growth.transform(sheet, '1', { type: 'evoluir', name: 'Sentinela', mission: 'Defender', virtue: 'origem' });
  assert.equal(sheet.virtues[0], 'origem');
  growth.realize(sheet, progress.realizations[0].id, 'Ganhar uma Quintessência', { name: 'Brasa antiga', effect: 'Luz', limits: 'Uma vez' });
  assert.equal(sheet.supplement.quintessences[0].limits, 'Uma vez');
});

test('Comitiva, Acampamento, Estadia e revisão do jogador preservam os contextos', () => {
  const data = { fields: { nome: 'Kael', tema_1_titulo: 'Guardião' }, checks: {} };
  growth.grantProgress(data, '1');
  assert.throws(() => growth.spend(data, '1', 'promessa', { fellowship: true }), /Comitiva/);
  const scene = rules.newScene();
  const hero = rules.addHero(scene, data, 'Kael');
  expedition.setup(scene, 'acampamento', 'Ponte');
  const rested = expedition.activity(scene, { hero: hero.id, type: 'descansar', notes: 'Cuidou do equipamento' });
  assert.throws(() => expedition.activity(rested, { hero: hero.id, type: 'descansar' }), /uma vez/);
  const another = expedition.activity(rested, { hero: hero.id, type: 'agir', safe: true, power: 5 });
  assert.equal(play.frame(another).expedition.activities[1].budget, 3);
  assert.throws(() => expedition.activity(another, { hero: hero.id, type: 'refletir', theme: '1' }), /terceira/);
  const more = expedition.activity(another, { hero: hero.id, type: 'refletir', theme: '1', consequence: 'O vigia percebe a fumaça.' });
  assert.equal(play.events(more).length, 3);
  play.editFrame(more).fellowship = { name: 'Travessia', sheet: {
    fields: { tema_1_poder_1: 'Sempre juntos' }, checks: { tema_1_poder_1_burn: true },
  } };
  const renewed = expedition.renew(more, { hero: hero.id, fellowshipTag: 'poder_1' });
  assert.equal(play.frame(renewed).fellowship.sheet.checks.tema_1_poder_1_burn, false);
  assert.throws(() => expedition.renew(renewed, { hero: hero.id, fellowshipTag: 'poder_1' }), /já escolheu/);
  const stay = rules.newScene('Estadia');
  const guest = rules.addHero(stay, data, 'Kael');
  expedition.setup(stay, 'estadia', 'Colégio');
  const reflection = expedition.activity(stay, { hero: guest.id, type: 'refletir', theme: '1' });
  assert.equal(growth.themes(rules.owner(reflection, guest.id).sheet)[0].growth.progress, 2);

  const state = rules.newScene();
  const member = rules.addCampaignHero(state, 'campanha', 'personagem');
  member.conditions.push(rules.condition({ name: 'Ferido', marks: [2] }));
  member.sessionHeroBase = { fields: {} };
  member.sessionHero = { fields: { tema_1_poder_1: 'Escudo' } };
  const proposed = MistReview.build(state, member);
  const copy = MistReview.apply(data, proposed);
  assert.equal(copy.fields.tema_1_poder_1, 'Escudo');
  assert.equal(copy.fields.condicao_1, 'Ferido');
  assert.equal(data.fields.condicao_1, undefined);
  assert.throws(() => MistReview.apply({ ...data, fields: { ...data.fields, tema_1_poder_1: 'Outro' } }, proposed), /já mudou/);
});
