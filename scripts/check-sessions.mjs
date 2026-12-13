import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

export async function checkSessions({ host, createGuest, until, screenshot }) {
  const initialize = async client => {
    await until(() => client.evaluate(() => window.sheetAccount && document.getElementById('cloud-status').textContent === ''),
      'Firebase não inicializou no cliente');
    await client.evaluate(() => {
      window.get = id => document.getElementById(id);
      window.press = (root, label) => [...root.querySelectorAll('button')].find(b => b.textContent.trim() === label).click();
      window.confirm = () => true;
      get('campaigns-open').click();
      const form = get('cloud-auth-form');
      form.elements.email.value = crypto.randomUUID() + '@example.test';
      form.elements.password.value = 'mist-test-password';
      form.querySelector('[value=signup]').click();
    });
    await until(() => client.evaluate(() => window.sheetAccount.canSave() && get('cloud-public-name').elements.displayName.value),
      'A conta fictícia não ficou pronta');
  };
  const clients = await Promise.all([createGuest(), createGuest(), createGuest()]);
  const [guest] = clients;
  await Promise.all([initialize(host), ...clients.map(initialize)]);
  await host.evaluate(() => {
    const form = get('cloud-create');
    form.elements.name.value = 'Arcanuum — Academia Arcana de Eryndor';
    form.requestSubmit();
  });
  await until(() => host.evaluate(() => get('cloud-status').textContent === 'Campanha criada.'), 'Campanha de teste não foi criada');
  let lastInvite = '';
  for (const [index, name] of ['Kael Dravannis', 'Soryan Velmort', 'Elenya Valtheris'].entries()) {
    const client = clients[index];
    await host.evaluate(() => press(get('cloud-campaigns'), 'Gerar convite'));
    lastInvite = await until(() => host.evaluate(previous => {
      const link = get('cloud-link-value').value;
      return link && link !== previous ? link : '';
    }, lastInvite), 'O convite não ficou disponível');
    await client.evaluate(value => { location.hash = new URL(value).hash; }, lastInvite);
    await until(() => client.evaluate(() => !get('cloud-join').hidden && get('cloud-join').getBoundingClientRect().height),
      'Convite indisponível para ' + name);
    await client.evaluate(heroName => {
      const form = get('cloud-join');
      form.elements.name.value = heroName;
      form.requestSubmit();
    }, name);
    await until(() => client.evaluate(() => get('cloud-editor-frame')?.contentDocument.getElementById('sheet-save-bar') &&
      get('cloud-campaigns').textContent.includes('Arcanuum')), name + ' não entrou na campanha');
  }
  await guest.evaluate(() => {
    get('tab-library').click();
    const source = get('sheet-library-source');
    source.value = 'cloud';
    source.dispatchEvent(new Event('change'));
  });
  await until(() => guest.evaluate(() => [...get('sheet-library-items').querySelectorAll('.mist-hero-card')]
    .some(card => card.textContent.includes('Kael Dravannis'))), 'A Biblioteca não exibiu a carta da conta');
  await guest.evaluate(() => get('sheet-library-items').querySelector('[aria-label="Abrir ficha “Kael Dravannis”"]').click());
  await until(() => guest.evaluate(() => !get('editors').hidden && get('tab-herois').getAttribute('aria-selected') === 'true' &&
    get('cloud-editor-frame')?.contentWindow.sheetSnapshot.snapshot().fields.nome === 'Kael Dravannis'),
  'A carta da conta não reabriu o editor de Heróis');
  await host.evaluate(() => press(get('cloud-campaigns'), 'Sessões compartilhadas'));
  await until(() => host.evaluate(() => document.querySelector('.mist-session-dialog input[name=title]')),
    'Criação da sessão indisponível');
  await host.evaluate(() => {
    const title = document.querySelector('.mist-session-dialog input[name=title]');
    title.value = 'Átrio de treinamento';
    title.form.requestSubmit();
  });
  await until(() => host.evaluate(() => document.querySelector('.mist-session-dialog [name=spotlight]')), 'Sala indisponível');
  await host.evaluate(() => {
    const node = document.querySelector('.mist-session-dialog [name=spotlight]');
    node.value = 'Kael Dravannis';
    node.form.elements.scene.value = 'Um autômato patrulha o átrio.';
    node.form.requestSubmit();
  });
  await until(() => host.evaluate(() => document.querySelector('.mist-session-info')?.textContent.includes('autômato')),
    'A descrição compartilhada não foi publicada pela Narradora');
  await guest.evaluate(() => get('campaigns-open').click());
  await until(() => guest.evaluate(() => !get('campaigns-dialog').hasAttribute('aria-busy') &&
    get('cloud-campaigns').textContent.includes('Sessões compartilhadas')),
    'Conta de jogador não recebeu o acesso às sessões');
  await guest.evaluate(() => press(get('cloud-campaigns'), 'Sessões compartilhadas'));
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-dialog .mist-session-list')?.textContent.includes('Átrio de treinamento')),
    'O jogador não encontrou a sessão existente');
  await guest.evaluate(() => press(document.querySelector('.mist-session-dialog'), 'Abrir sessão'));
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-info')?.textContent.includes('autômato')), 'Cena pública indisponível');
  assert.equal(await guest.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Encerrar sessão')), false);

  await until(() => host.evaluate(() => document.querySelector('.mist-session-dialog [name=audience]')), 'Audiência indisponível à Narradora');
  await host.evaluate(() => {
    const form = document.querySelector('.mist-session-dialog [name=audience]').form;
    form.elements.name.value = 'Insígnia do autômato';
    form.elements.text.value = 'Kael reconhece o brasão.';
    form.elements.kind.value = 'pista';
    const targets = form.elements.audience;
    targets.value = [...targets.options].find(option => option.textContent === 'Kael Dravannis').value;
    form.requestSubmit();
  });
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Kael reconhece o brasão.')),
    'A revelação seletiva não chegou ao jogador');
  await guest.call('Network.enable');
  const network = offline => guest.call('Network.emulateNetworkConditions', {
    offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await network(true);
  await until(() => guest.evaluate(() => !navigator.onLine), 'Cliente de teste não entrou no modo offline');
  await guest.evaluate(() => {
    const form = document.querySelector('.mist-session-dialog [name=resolution]').form;
    form.elements.resolution.value = 'detalhada';
    form.elements.text.value = 'Reconfigurar a torreta.';
    form.elements.objective.value = 'Atingir o autômato.';
    form.requestSubmit();
  });
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-status').textContent.includes('pendente neste dispositivo')),
    'O cliente não guardou a ação pendente');
  await network(false);
  await until(() => host.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Reconfigurar a torreta.')),
    'A declaração do jogador não chegou ao narrador');
  assert.equal(await host.evaluate(() => [...document.querySelectorAll('.mist-session-dialog li')]
    .filter(item => item.textContent.includes('Reconfigurar a torreta.')).length), 1);
  await host.evaluate(() => press(document.querySelector('.mist-session-dialog'), 'Aceitar'));
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Aceita')),
    'O jogador não recebeu a decisão confirmada');
  await guest.evaluate(() => press(document.querySelector('.mist-session-dialog'), 'Assistente de ações e rolagens'));
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-action')?.open), 'Assistente de jogador não abriu');
  await guest.evaluate(() => {
    const form = document.querySelector('.mist-session-action');
    for (const [label, value] of [['Descrição da ação', 'Calibrar o disparo'], ['Primeiro dado físico', '4'],
      ['Segundo dado físico', '3'], ['Relação de Virtude', '6']]) {
      form.querySelector('[aria-label="' + label + '"]').value = value;
    }
    press(form, 'Revisar ação');
    press(form, 'Confirmar ação');
  });
  await until(() => host.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Poder 6 · Total 13 · dados físicos')),
    'A rolagem física não chegou à Narradora com Poder e total separados');
  await screenshot('sessao-narradora.png');
  await host.evaluate(() => press(document.querySelector('.mist-session-dialog'), 'Abrir Mesa compartilhada'));
  await until(() => host.evaluate(() => document.querySelector('.mist-table').open), 'A Mesa compartilhada não abriu');
  await host.evaluate(() => {
    const table = document.querySelector('.mist-table');
    const pad = table.querySelector('[aria-label="Anotações da cena"]');
    pad.value = 'Pista particular da Narradora.';
    pad.dispatchEvent(new Event('input'));
  });
  await until(() => host.evaluate(() => document.querySelector('.mist-table-status').textContent === 'Cena sincronizada.'),
    'A revisão privada da Mesa não foi sincronizada');
  assert.equal(await guest.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Pista particular')), false);
  await host.evaluate(() => press(document.querySelector('.mist-table'), 'Adicionar Heróis da campanha'));
  await until(() => host.evaluate(() => document.querySelector('.mist-table-dialog').textContent.includes('Kael Dravannis')),
    'Herói publicado indisponível na Mesa');
  await host.evaluate(() => press(document.querySelector('.mist-table-dialog'), 'Adicionar Kael Dravannis'));
  await host.evaluate(() => {
    const table = document.querySelector('.mist-table');
    press(table, 'Assistente de ações');
    const form = document.querySelector('.mist-action-form');
    const control = label => form.querySelector('[aria-label="' + label + '"]');
    const resolution = control('Maneira de resolução');
    resolution.value = 'simples';
    resolution.dispatchEvent(new Event('change'));
    control('Descrição da ação').value = 'Consequência preparada para teste';
    control('Poder concedido pela Narradora').value = '2';
    const effect = control('Tipo de Efeito');
    effect.value = 'apply';
    effect.dispatchEvent(new Event('change'));
    const target = control('Alvo do Efeito');
    target.value = [...target.options].find(option => option.textContent === 'Kael Dravannis').value;
    control('Nome do Efeito').value = 'Cansado';
    control('Qualificador').value = '2';
    press(form, 'Adicionar Efeito');
    press(form, 'Revisar ação');
    press(document.querySelector('.mist-table-dialog'), 'Confirmar ação');
    press(table, 'Enviar revisão ao jogador');
  });
  await until(() => guest.evaluate(() => document.querySelector('.mist-session-dialog').textContent.includes('Cansado-2')),
    'O jogador não recebeu o estado escolhido pela Narradora');
  await guest.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  if (process.env.MIST_PREVIEWS) {
    const screenshot = await guest.call('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.MIST_PREVIEWS + '/sessao-jogador-390.png', Buffer.from(screenshot.data, 'base64'));
  }
  await guest.evaluate(() => press(document.querySelector('.mist-session-dialog'), 'Revisar alterações da ficha'));
  await until(() => guest.evaluate(() => document.getElementById('cloud-comparison').open &&
    document.getElementById('cloud-comparison').textContent.includes('Cansado')), 'O rascunho revisado não entrou na comparação');
  console.log('Arcanuum validado com quatro contas: três Heróis, revelação seletiva, reconexão, rolagem e revisão da ficha.');
}
