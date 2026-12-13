import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

let server;
let generation = 1;
let url = process.argv[2];
if (process.env.MIST_CHECK_SESSIONS && !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/.test(url || '')) {
  throw Error('Use o Hosting local do projeto demo-legend-in-the-mist para testar sessões.');
}
if (!url) {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname.slice(1);
    const filename = pathname || 'index.html';
    if (!/^(?:[\w.-]+|icons\/[\w.-]+)$/.test(filename)) {
      response.writeHead(404).end();
      return;
    }
    let file = await readFile('dist/' + filename).catch(() => null);
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    const type = filename.endsWith('.html') ? 'text/html; charset=utf-8' :
      filename.endsWith('.js') ? 'text/javascript; charset=utf-8' :
      filename.endsWith('.css') ? 'text/css' : 'application/octet-stream';
    if (generation > 1 && filename === 'sw.js') {
      file = file.toString().replace(/(cacheName = cachePrefix \+ ')[a-f0-9]+/, '$1parity-' + generation);
    }
    if (generation > 1 && filename === 'index.html') {
      file = file.toString().replace('<head>', `<head><meta name="test-build" content="${generation}">`);
    }
    response.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-cache'}).end(file);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  url = 'http://127.0.0.1:' + server.address().port + '/';
}
const desktop = process.env.MIST_DESKTOP;
const development = desktop && process.env.MIST_DESKTOP_DEV;
const desktopArgs = development ? [resolve('desktop'), '--local-editor-url=' + url] :
  desktop && url.includes('--interface-') ? ['--preview-url=' + url] : [];
const chromium = process.env.MIST_BROWSER || 'chromium';
const runtimeErrors = [];
const cleanups = [];
async function startBrowser(executable, args = [], native = false) {
  const profile = await mkdtemp(join(tmpdir(), 'lim-chromium-'));
  const env = { ...process.env };
  if (native) {
    delete env.ELECTRON_RUN_AS_NODE;
    env.XDG_CONFIG_HOME = profile;
    env.APPDATA = profile;
  }
  const browser = spawn(executable, [
    ...args,
    '--headless', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + profile,
  ], { stdio: ['ignore', 'ignore', 'pipe'], env });
  let socket;
  let debugEndpoint;
  let stderr = '';
  const endTimer = setTimeout(() => browser.kill(), 90000);
  cleanups.push(async () => {
    socket?.close();
    clearTimeout(endTimer);
    if (browser.exitCode === null && !browser.signalCode) {
      const closed = once(browser, 'exit');
      browser.kill();
      await closed;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  });
  browser.stderr.setEncoding('utf8');
  browser.stderr.on('data', chunk => {
    stderr = (stderr + chunk).slice(-4000);
    debugEndpoint ||= stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)\s/)?.[1];
  });
  const address = await until(() => {
    if (browser.exitCode !== null || browser.signalCode) {
      throw Error(`O processo de ${executable} encerrou antes de abrir a janela.`);
    }
    return debugEndpoint;
  }, `A porta de automação de ${executable} não abriu.`, 150).catch(error => {
    throw Error(error.message + '\n' + stderr);
  });
  socket = new WebSocket(address);
  await once(socket, 'open');
  let seq = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data);
    if (response.method === 'Runtime.exceptionThrown') runtimeErrors.push(response.params.exceptionDetails);
    pending.get(response.id)?.(response);
    pending.delete(response.id);
  });
  return function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      const deadline = setTimeout(() => reject(Error('DevTools não respondeu a ' + method)), 7000);
      pending.set(id, response => {
        clearTimeout(deadline);
        if (response.error) reject(Error(method + ': ' + response.error.message));
        else resolve(response.result);
      });
      socket.send(JSON.stringify({id, method, params, sessionId}));
    });
  };
}
async function attach(send, targetId) {
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const call=(method,params)=>send(method,params,sessionId);
  const evaluate=async (task,...args)=>{
    const result=await call('Runtime.evaluate',{
      expression:'('+task.toString()+')(...'+JSON.stringify(args)+')',
      awaitPromise:true, returnByValue:true,
    });
    if(result.exceptionDetails) throw Error(result.result.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await call('Runtime.enable');
  return {call,evaluate};
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(task,label,attempts=60) {
  for(let i=0;i<attempts;i++) {
    const value=await task();
    if(value) return value;
    await wait(100);
  }
  throw Error(label);
}
function desktopTarget(send) {
  const origin = new URL(url).origin;
  return until(async () => {
    const { targetInfos } = await send('Target.getTargets');
    return targetInfos.find(target => target.type === 'page' && target.url.startsWith(origin));
  }, 'A janela desktop não conseguiu carregar o editor de teste.');
}
try {
  const send = await startBrowser(desktop || chromium, desktopArgs, Boolean(desktop));
  const { targetId } = desktop ? await desktopTarget(send) : await send('Target.createTarget',{url:'about:blank'});
  const {call,evaluate}=await attach(send, targetId);



  const size=(width,height,mobile=false)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  const screenshot=async filename=>{
    if(!process.env.MIST_PREVIEWS) return;
    const {data}=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(process.env.MIST_PREVIEWS+'/'+filename,Buffer.from(data,'base64'));
  };
  await size(1440,1000);
  if(!desktop) await call('Page.navigate',{url});
  const ready=()=>until(()=>evaluate(()=>{
    return !window.mistTestReloading && ['herois','agressores'].every(kind=>{
      const frame=document.getElementById(kind);
      return frame?.contentWindow?.sheetLibrary && frame.contentDocument.getElementById('localNew')?.disabled===false;
    })
      && Boolean(document.querySelector('.mist-table'));
  }).catch(error=>{ if(/Inspected target navigated|context/i.test(error.message)) return false; throw error; }),
  'Aplicativo não inicializou: '+JSON.stringify(runtimeErrors));
  await ready();
  assert.equal(await evaluate(() => document.getElementById('tab-library').getAttribute('aria-selected') === 'true' &&
    !document.getElementById('sheet-library').hidden && document.getElementById('editors').hidden), true,
  'O aplicativo não abriu na Biblioteca');
  await until(() => evaluate(() => !document.getElementById('sheet-library-new').disabled), 'A Biblioteca não ficou pronta para criar um herói');
  await evaluate(() => document.getElementById('sheet-library-new').click());
  await until(() => evaluate(() => {
    const library = document.getElementById('herois').contentWindow.sheetLibrary;
    return !document.getElementById('editors').hidden && !library.storageState().busy && !library.currentId();
  }), 'Novo herói da Biblioteca não abriu uma ficha em branco');
  await evaluate(() => document.getElementById('tab-library').click());
  if (process.env.MIST_LAYOUT) {
    await until(() => evaluate(() => Boolean(navigator.serviceWorker.controller && window.sheetAccount)),
      'O editor não preparou o cache offline e os controles da conta');
    await evaluate(() => {
      const doc = document.getElementById('herois').contentDocument;
      doc.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyO', altKey: true, shiftKey: true, bubbles: true }));
      const link = document.getElementById('open-link-dialog');
      if (!link.open || document.activeElement !== link.querySelector('input')) throw Error('Atalho de Abrir link não funcionou');
      link.close();
    });
    await call('Network.enable');
    const network = offline => call('Network.emulateNetworkConditions', {
      offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    await network(true);
    await evaluate(() => { window.mistTestReloading = true; });
    await call('Page.reload');
    await ready();
    assert.equal(await evaluate(() => navigator.onLine), false);
    await network(false);
    console.log('OK reabertura offline');

    if (server) {
      const before = await evaluate(() => document.getElementById('agressores').contentWindow.sheetSnapshot.snapshot());
      generation++;
      await evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
      await until(() => evaluate(() => !document.getElementById('app-update').hidden), 'Nova versão não foi oferecida');
      if (!desktop) {
        const { targetId: secondId } = await send('Target.createTarget', { url });
        const secondTab = await attach(send, secondId);
        await until(() => secondTab.evaluate(() => Boolean(navigator.serviceWorker.controller)),
          'A segunda aba do editor não abriu');
        await evaluate(() => document.getElementById('app-update').click());
        await until(() => evaluate(() => document.getElementById('app-update-status').textContent.includes('outras janelas')),
          'Uma aba ainda aberta perdeu a versão ativa durante a atualização');
        await send('Target.closeTarget', { targetId: secondId });
        await until(async () => !(await send('Target.getTargets')).targetInfos.some(tab => tab.targetId === secondId),
          'A segunda aba do editor não fechou');
      }
      await evaluate(() => {
        const doc = document.getElementById('agressores').contentDocument;
        const field = doc.getElementById('name');
        field.value = 'Rascunho da atualização';
        field.dispatchEvent(new Event('input'));
        document.getElementById('app-update').click();
      });
      await until(async () => {
        const state = await evaluate(() => ({
          updated: document.querySelector('meta[name="test-build"]')?.content === '2',
          error: document.getElementById('app-update-status')?.textContent,
        })).catch(() => null);
        if (state?.error) throw Error(state.error);
        return state?.updated;
      }, 'O editor ainda mostra a versão anterior');
      await ready();
      await evaluate(data => {
        const editor = document.getElementById('agressores').contentWindow;
        if (editor.sheetSnapshot.snapshot().shared.name !== 'Rascunho da atualização') throw Error('A atualização perdeu o rascunho');
        editor.sheetSnapshot.restore(data);
      }, before);
      console.log('OK atualização com rascunho');
    }

    const layout = [];
    const tableOpen = () => until(() => evaluate(() => document.querySelector('.mist-table').open), 'A Mesa não abriu');
    for (const dimensions of [[1440, 1000, false], [390, 844, true]]) {
      await size(...dimensions);
      await evaluate(() => document.getElementById('open-mist-table').click());
      await tableOpen();
      const view = await evaluate(async () => {
        const visibleButtons = (root, selector) => [...root.querySelectorAll(selector)]
          .filter(node => node.getClientRects().length).map(node => node.textContent.trim());
        const measure = (doc, selector) => {
          const node = doc.querySelector(selector);
          const box = node.getBoundingClientRect();
          const style = doc.defaultView.getComputedStyle(node);
          return { size: [box.width, box.height].map(Math.round), color: style.color, background: style.backgroundColor,
            font: style.fontFamily, lineHeight: style.lineHeight };
        };
        const table = measure(document, '.mist-table-header');
        const tableButton = measure(document, '.mist-table-header button');
        document.querySelector('.mist-table').close();
        const panels = {};
        for (const kind of ['herois', 'agressores']) {
          document.getElementById('tab-' + kind).click();
          const frame = document.getElementById(kind);
          const doc = frame.contentDocument;
          await doc.fonts.ready;
          const toolbar = measure(doc, '.editor-toolbar');
          const buttons = visibleButtons(doc, '.editor-toolbar button');
          doc.querySelector('[data-show-pane="controls"]').click();
          const sidebar = measure(doc, '.editor-sidebar');
          const controls = visibleButtons(doc, '.editor-sidebar button');
          doc.querySelector('[data-show-pane="sheet"]').click();
          frame.contentWindow.setPlayMode(true);
          const playing = visibleButtons(doc, '.editor-toolbar button, .editor-sidebar button');
          frame.contentWindow.setPlayMode(false);
          if (playing.length) throw Error('Os controles do editor apareceram no modo de jogo');
          panels[kind] = { toolbar, buttons, sidebar, controls };
        }
        document.getElementById('tab-herois').click();
        return { navigation: visibleButtons(document, '#navigation button'), table, tableButton, panels };
      });
      layout.push(view);
    }
    await size(1440,1000);
    await writeFile(process.env.MIST_LAYOUT, JSON.stringify(layout, null, 2));
  }
  if (process.env.MIST_CHECK_SESSIONS) {
    const { checkSessions } = await import('./check-sessions.mjs');
    const guestBrowser = desktop ? await startBrowser(chromium) : send;
    let nativeGuest = Boolean(desktop);
    const createGuest = async () => {
      if (nativeGuest) {
        nativeGuest = false;
        const electron = await startBrowser(desktop, desktopArgs, true);
        const { targetId } = await desktopTarget(electron);
        return attach(electron, targetId);
      }
      const { browserContextId } = await guestBrowser('Target.createBrowserContext');
      const { targetId: guestTarget } = await guestBrowser('Target.createTarget', { url: 'about:blank', browserContextId });
      const guest = await attach(guestBrowser, guestTarget);
      await guest.call('Page.navigate', { url });
      return guest;
    };
    await checkSessions({ host: { call, evaluate }, createGuest, until, screenshot });
  } else {
  await evaluate(() => {
    document.getElementById('herois').contentWindow.setPlayMode(true);
  });
  await until(() => evaluate(() => !document.getElementById('game-backpack').hidden), 'A Mochila não apareceu no modo de jogo');
  await evaluate(() => document.getElementById('game-backpack').click());
  await until(() => evaluate(() => {
    const dialog = document.getElementById('herois').contentDocument.querySelector('.mist-story-dialog');
    return dialog.open && dialog.textContent.includes('Nenhum rótulo na mochila.');
  }), 'A Mochila vazia não abriu');
  await screenshot('mochila-vazia.png');
  await evaluate(() => {
    const frame = document.getElementById('herois');
    const doc = frame.contentDocument;
    const dialog = doc.querySelector('.mist-story-dialog');
    const find = label => [...dialog.querySelectorAll('button')].find(button => button.textContent === label);
    const baseline = document.createElement('button');
    const reference = document.querySelector('.mist-table-dialog');
    reference.append(baseline);
    const shared = getComputedStyle(baseline).backgroundColor;
    reference.removeChild(baseline);
    if (frame.contentWindow.getComputedStyle(find('Nova ação')).backgroundColor !== shared) {
      throw Error('O painel da Mochila diverge dos controles de diálogo da Mesa');
    }
    find('Adicionar rótulo').click();
    const name = dialog.querySelector('[aria-label="Nome"]');
    if (doc.activeElement !== name || frame.contentWindow.getComputedStyle(name).backgroundColor !== shared) {
      throw Error('O formulário da Mochila não abriu com foco e estilo compartilhado');
    }
  });
  await size(390, 844, true);
  await until(() => evaluate(() => document.getElementById('herois').contentWindow.innerWidth <= 390), 'A ficha não se adaptou à tela estreita');
  await evaluate(() => {
    const doc = document.getElementById('herois').contentDocument;
    const dialog = doc.querySelector('.mist-story-dialog');
    const footer = dialog.querySelector('footer');
    if (dialog.scrollWidth > dialog.clientWidth + 1 || footer.scrollWidth > footer.clientWidth + 1) {
      throw Error('O formulário da Mochila tem rolagem horizontal em tela estreita');
    }
  });
  await screenshot('mochila-formulario-mobile.png');
  await evaluate(() => {
    const frame = document.getElementById('herois');
    const dialog = frame.contentDocument.querySelector('.mist-story-dialog');
    const form = dialog.querySelector('form');
    form.querySelector('[aria-label="Nome"]').value = 'Lanterna de viagem';
    [...form.querySelectorAll('label')].find(label => label.textContent === 'Uso único').querySelector('input').checked = true;
    form.requestSubmit();
    if (!dialog.textContent.includes('Lanterna de viagem') || !dialog.textContent.includes('Uso único')) {
      throw Error('A Mochila perdeu um rótulo ao salvar');
    }
    [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Fechar').click();
    frame.contentWindow.setPlayMode(false);
  });
  await size(1440,1000);
  console.log('OK Mochila');

  const originalHero = await evaluate(() => {
    const editor = document.getElementById('herois').contentWindow;
    const doc = editor.document;
    [...doc.querySelectorAll('#hero-story-themes button')].find(button => button.textContent === 'Adicionar Tema de História').click();
    const dialog = doc.querySelector('.mist-story-dialog');
    const name = dialog.querySelector('[aria-label="Nome do tema"]');
    const form = dialog.querySelector('form');
    const submit = dialog.querySelector('footer [type=submit]');
    if (!dialog.open || doc.activeElement !== name || submit?.form !== form ||
        editor.getComputedStyle(name).backgroundColor !== editor.getComputedStyle(dialog.querySelector('footer [type=button]')).backgroundColor ||
        editor.getComputedStyle(submit).backgroundColor === editor.getComputedStyle(name).backgroundColor) {
      throw Error('O Tema de História não abriu com campos, ação principal e rodapé compartilhados');
    }
    return editor.sheetSnapshot.snapshot();
  });
  await screenshot('novo-tema-de-historia.png');
  await size(390,844,true);
  await until(() => evaluate(() => document.getElementById('herois').contentWindow.innerWidth <= 390), 'A ficha não se adaptou à tela estreita');
  await evaluate(() => {
    const doc = document.getElementById('herois').contentDocument;
    const dialog = doc.querySelector('.mist-story-dialog');
    dialog.querySelector('details').open = true;
    if (dialog.scrollWidth > dialog.clientWidth + 1) throw Error('Os controles da ilustração vazaram do diálogo');
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 72;
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#348f99';
    paint.fillRect(0, 0, 48, 72);
    paint.fillStyle = '#f4d39a';
    paint.fillRect(9, 9, 30, 35);
    const url = dialog.querySelector('[aria-label="URL da ilustração"]');
    url.value = canvas.toDataURL();
    url.dispatchEvent(new Event('change'));
    if (!dialog.querySelector('.mist-theme-art-preview img').src.startsWith('data:image/png')) {
      throw Error('O link não carregou na prévia do Tema');
    }
  });
  await evaluate(async () => {
    const editor = document.getElementById('herois').contentWindow;
    const dialog = editor.document.querySelector('.mist-story-dialog');
    const image = dialog.querySelector('.mist-theme-art-preview img');
    const imageUrl = image.src;
    [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Remover ilustração').click();
    if (!image.hidden || image.hasAttribute('src')) throw Error('Remover não limpou a prévia');
    const blob = await fetch(imageUrl).then(response => response.blob());
    const file = dialog.querySelector('[type=file]');
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'Ilustração do tema de teste.png', { type: 'image/png' }));
    file.files = transfer.files;
    file.dispatchEvent(new Event('change'));
  });
  await until(() => evaluate(() => {
    const image = document.getElementById('herois').contentDocument.querySelector('.mist-theme-art-preview img');
    return !image.hidden && image.complete && image.naturalWidth === 48;
  }), 'O arquivo local não carregou na prévia do Tema');
  const dragPoint = await evaluate(() => {
    const editor = document.getElementById('herois');
    const dialog = editor.contentDocument.querySelector('.mist-story-dialog');
    const frame = dialog.querySelector('.mist-theme-art-preview .mist-story-art');
    const horizontal = dialog.querySelector('[aria-label="Posição horizontal (px)"]');
    horizontal.value = '27';
    horizontal.dispatchEvent(new Event('input'));
    [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Restaurar ajustes').click();
    if (horizontal.value !== '0' || frame.querySelector('img').hidden) throw Error('Restaurar ajustes mudou a imagem ou manteve a posição');
    frame.scrollIntoView({ block: 'center' });
    const rect = frame.getBoundingClientRect();
    const offset = editor.getBoundingClientRect();
    return { x:offset.left + rect.left + rect.width / 2, y:offset.top + rect.top + rect.height / 2 };
  });
  const targetPoint = { x:dragPoint.x + 22, y:dragPoint.y + 14 };
  await call('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[dragPoint] });
  await call('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[targetPoint] });
  await call('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  await evaluate(() => {
    const doc = document.getElementById('herois').contentDocument;
    const dialog = doc.querySelector('.mist-story-dialog');
    const input = label => dialog.querySelector(`[aria-label="${label}"]`);
    if (input('Posição horizontal (px)').value !== '22' || input('Posição vertical (px)').value !== '14') {
      throw Error('Arrastar não atualizou a posição da imagem no Tema');
    }
    for (const [label, value] of [['Encaixe', 'contain'], ['Escala (%)', '125'], ['Rotação (°)', '12'], ['Opacidade (%)', '75']]) {
      const field = input(label);
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    input('Recortar ao quadro').click();
    const image = dialog.querySelector('.mist-theme-art-preview img');
    if (image.style.objectFit !== 'contain' || image.style.opacity !== '0.75' ||
        image.style.transform !== 'translate(22px, 14px) scale(1.25) rotate(12deg)' || image.parentElement.dataset.clip !== 'false') {
      throw Error('Os ajustes não foram aplicados à prévia do Tema');
    }
  });
  await screenshot('tema-de-historia-ilustracao-mobile.png');
  await evaluate(() => {
    const dialog = document.getElementById('herois').contentDocument.querySelector('.mist-story-dialog');
    dialog.querySelector('[aria-label="Nome do tema"]').value = 'Tema de teste';
    dialog.querySelector('footer [type=submit]').click();
  });
  await until(() => evaluate(() => !document.getElementById('herois').contentDocument.querySelector('.mist-story-dialog').open),
    'O Tema com a ilustração ajustada não salvou');
  await evaluate(original => {
    const editor = document.getElementById('herois').contentWindow;
    const dialog = editor.document.querySelector('.mist-story-dialog');
    if (dialog.open || !editor.document.querySelector('#hero-story-themes').textContent.includes('Tema de teste')) {
      throw Error('O botão do rodapé não salvou o Tema');
    }
    const theme = editor.sheetSnapshot.snapshot().story.themes.find(theme => theme.name === 'Tema de teste');
    const image = editor.document.querySelector('#hero-story-themes .mist-story-art img');
    const { artSettings: { x, y, scale, rotation, opacity, clip, fit } } = theme;
    if (x !== 22 || y !== 14 || scale !== 125 || rotation !== 12 || opacity !== 75 || clip || fit !== 'contain' ||
        image.style.objectFit !== 'contain' || !theme.art.startsWith('data:image/png')) {
      throw Error('A carta não conservou a imagem e a composição escolhidas');
    }
    editor.sheetSnapshot.restore(original);
  }, originalHero);
  await size(1440,1000);
  console.log('OK diálogo de Tema de História');

  for (const [kind, name] of [['herois', 'Herói para excluir'], ['agressores', 'Desafio para excluir']]) {
    await evaluate(async (kind, name) => {
      document.getElementById('tab-' + kind).click();
      const frame = document.getElementById(kind);
      const editor = frame.contentWindow;
      const data = editor.sheetSnapshot.snapshot();
      if (kind === 'herois') data.fields.nome = name;
      else data.shared.name = name;
      editor.sheetSnapshot.restore(data);
      await editor.sheetLibrary.saveCurrent();
      window.testLocalDeletion = { editor, name, id: editor.sheetLibrary.currentId(), confirm: editor.confirm };
      editor.confirm = message => {
        testLocalDeletion.message = message;
        return Boolean(testLocalDeletion.accept);
      };
      document.getElementById('sheet-library-source').value = kind === 'herois' ? 'local' : 'all';
      frame.contentDocument.getElementById('open-sheet-library').click();
    }, kind, name);
    const clickRemove = (accountChanged = false) => evaluate(accountChanged => {
      [...document.querySelectorAll('#sheet-library-items button')]
        .find(button => button.textContent === 'Excluir do dispositivo').click();
      if (accountChanged) document.dispatchEvent(new Event('sheetaccountchange'));
    }, accountChanged);
    await until(() => evaluate(() => document.querySelector('.sheet-library-remove')), 'A exclusão do dispositivo não apareceu na Biblioteca');
    await clickRemove();
    assert.equal(await evaluate(async () => testLocalDeletion.message.includes(testLocalDeletion.name) &&
      Boolean(await testLocalDeletion.editor.sheetLibrary.load(testLocalDeletion.id))), true);
    if (kind === 'herois') {
      await evaluate(async () => {
        const { editor, id } = testLocalDeletion;
        const record = await editor.sheetLibrary.load(id);
        await editor.sheetLibrary.saveGame(record, record.data);
        testLocalDeletion.accept = true;
      });
      await clickRemove();
      await until(() => evaluate(() => document.getElementById('sheet-library-status').textContent.includes('mudou em outra janela')),
        'Uma exclusão desatualizada não foi bloqueada');
      await evaluate(() => document.getElementById('sheet-library-source').dispatchEvent(new Event('change')));
      await until(() => evaluate(() => document.querySelector('.sheet-library-remove')), 'A versão atual da ficha não apareceu');
      if (process.env.MIST_PREVIEWS) {
        await size(390,844,true);
        await screenshot('biblioteca-exclusao-local.png');
        await size(1440,1000);
      }
    }
    await evaluate(() => { testLocalDeletion.accept = true; });
    await clickRemove(true);
    await until(() => evaluate(() => document.getElementById('sheet-library-status').textContent.includes('Ficha excluída do dispositivo.')),
      'A exclusão da ficha local perdeu a confirmação após a atualização da conta');
    await evaluate(async () => {
      const { editor, id, name, confirm } = testLocalDeletion;
      const library = editor.sheetLibrary;
      const draft = await library.load('draft');
      if (await library.load(id) || (await library.list()).some(record => record.id === id) ||
          library.currentId() || draft.activeSheet || !document.getElementById('sheet-library-items').textContent.includes('Rascunho aberto') ||
          (draft.data.fields?.nome || draft.data.name) !== name) {
        throw Error('A exclusão não limpou o registro salvo ou não preservou a ficha aberta como rascunho');
      }
      editor.confirm = confirm;
      document.getElementById('tab-' + editor.frameElement.id).click();
    });
  }
  await evaluate(() => {
    delete window.testLocalDeletion;
    document.getElementById('sheet-library-source').value = 'all';
    document.getElementById('tab-herois').click();
  });
  console.log('OK exclusão do dispositivo');

  await evaluate(async () => {
    document.getElementById('tab-agressores').click();
    const editor = document.getElementById('agressores').contentWindow;
    const { snapshot, restore } = editor.sheetSnapshot;
    const library = editor.sheetLibrary;
    const model = snapshot();
    model.label = 'Desafio de teste';
    model.scene = 'Bosque';
    model.shared.name = 'Almiraj Esmeralda';
    const first = model.cards[0];
    first.label = 'Almiraj Esmeralda';
    model.cards.push({ ...structuredClone(first), id:'vigia', label:'Vigia' },
      { ...structuredClone(first), id:'viajante', label:'Viajante', linked:false, own:{ name:'Viajante' } });
    restore(model);
    await library.saveCurrent();
    const id = library.currentId();
    const field = editor.document.getElementById('name');
    field.value = 'Almiraj da Floresta';
    field.dispatchEvent(new Event('input'));
    const remove = label => editor.document.querySelector(`.challenge-organizer [aria-label="Remover carta: ${label}"]`).click();
    const confirm = editor.confirm;
    let message;
    let accept = false;
    editor.confirm = prompt => { message = prompt; return accept; };
    try {
      remove('Viajante');
      if (!message.includes('Viajante') || snapshot().cards.length !== 3) throw Error('O cancelamento da remoção falhou');
      accept = true;
      remove('Viajante');
      const remaining = snapshot();
      if (remaining.cards.length !== 2 || remaining.activeCard !== first.id ||
          remaining.shared.name !== 'Almiraj da Floresta') throw Error('A remoção de outra carta alterou a carta ativa');
      remove('Almiraj Esmeralda');
      if (snapshot().cards.length !== 1 || snapshot().activeCard !== 'vigia' || field.value !== 'Almiraj da Floresta') {
        throw Error('A remoção da carta ativa perdeu a seleção ou a identidade compartilhada');
      }
      remove('Vigia');
      const blank = snapshot();
      if (!message.includes('carta em branco') || blank.cards.length !== 1 || blank.activeCard === 'vigia' ||
          blank.shared.name || field.value || blank.label !== model.label || blank.scene !== model.scene ||
          library.currentId() !== id || !library.storageState().changed || (await library.load(id)).data.cards.length !== 3) {
        throw Error('A remoção da última carta não preservou o Desafio para salvar com uma carta em branco');
      }
      await library.saveCurrent();
      const saved = (await library.load(id)).data;
      if (saved.cards.length !== 1 || saved.activeCard !== blank.activeCard) throw Error('A remoção não foi salva');
      await library.deleteSaved((await library.list()).find(record => record.id === id));
    } finally {
      editor.confirm = confirm;
    }
  });
  await screenshot('desafio-remover-carta.png');
  await evaluate(() => document.getElementById('tab-herois').click());
  console.log('OK remoção de cartas do Desafio');

  await evaluate(()=>{
    const hero=document.getElementById('herois').contentWindow;
    hero.sheetSnapshot.restore({
      version:1,
      fields:{ nome:'Soryan Velmort', titulo:'Estudante da Arcanuum', mochila_1:'Ferramentas de cirurgião',
        tema_1_titulo:'Suturado', tema_1_poder_1:'Suturas resistentes', tema_1_poder_2:'Pulso firme', tema_1_poder_3:'Paciência',
        tema_1_fraqueza_1:'Cicatrizes visíveis', tema_1_fraqueza_2:'Fadiga',
        tema_1_missao:'Manter a comitiva a salvo', tema_2_titulo:'Suturador', tema_3_titulo:'Meticuloso',
        tema_4_titulo:'Estudante da Arcanuum', condicao_1:'Ferido', condicao_2:'Cansado' },
      virtues:['origem','aventura','origem','origem'],
      checks:{ condicao_1_2:true, condicao_1_4:true, promessa_1:true, tema_1_poder_1_burn:true, tema_1_melhoria_1:true },
      extraThemes:[{ id:'coragem-teste', fields:{ titulo:'Coragem renovada' }, checks:{}, virtue:'grandeza' }],
      supplement:{
        relationships:[{ companion:'Elenya', relationship:'Confiança' }],
        quintessences:[{ name:'Recordação', description:'Uma ideia permanece.' }],
      },
    });
    const bad=hero.document.querySelector('.smallpanels .story');
    if(bad||!hero.document.querySelector('.hero-primary-records')?.textContent.includes('Quintessências'))
      throw Error('Estrutura da ficha foi alterada');
    return hero.sheetLibrary.saveCurrent();
  });
  console.log('OK biblioteca');
  await screenshot('ficha-heroi.png');
  await evaluate(() => document.getElementById('herois').contentDocument.querySelector('.editor-hero-card-button').click());
  await evaluate(() => {
    const card = document.querySelector('.mist-hero-card-dialog[open] .mist-hero-card');
    if (card.querySelectorAll('.mist-hero-theme').length !== 4 || card.hasAttribute('data-compact-themes') ||
        card.querySelector('.mist-hero-art-portrait') || !card.textContent.includes('Ferramentas de cirurgião') ||
        card.querySelector('.mist-hero-tag[data-burned=true]')?.textContent !== 'Suturas resistentes') {
      throw Error('A frente da carta não trouxe o resumo da ficha');
    }
  });
  await screenshot('carta-de-heroi-frente.png');
  const heroCardComposition = await evaluate(async () => {
    const dialog = document.querySelector('.mist-hero-card-dialog');
    [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Adicionar recorte').click();
    const editor = document.getElementById('herois').contentWindow;
    const doc = editor.document;
    if (dialog.open || doc.activeElement?.id !== 'cuturl' || doc.getElementById('active').value !== 'cut') {
      throw Error('O atalho da Carta de Herói não abriu os controles de recorte');
    }
    const snapshot = structuredClone(editor.sheetSnapshot.snapshot());
    const image = document.createElement('canvas');
    image.width = 160;
    image.height = 200;
    const paint = image.getContext('2d');
    paint.fillStyle = '#41aeb0';
    paint.beginPath();
    paint.moveTo(32, 177);
    paint.bezierCurveTo(0, 159, 2, 79, 21, 57);
    paint.bezierCurveTo(43, 32, 90, 51, 104, 10);
    paint.quadraticCurveTo(123, -4, 135, 16);
    paint.bezierCurveTo(158, 51, 151, 140, 123, 180);
    paint.quadraticCurveTo(81, 207, 32, 177);
    paint.fill();
    Object.assign(snapshot.layers.cut, { url:image.toDataURL(), fit:'fill', scale:125 });
    editor.sheetSnapshot.restore(snapshot);
    doc.querySelector('[data-show-pane="sheet"]').click();
    doc.querySelector('.editor-hero-card-button').click();

    const toggle = dialog.querySelector('.mist-hero-card-break input');
    const checkFrame = async enabled => {
      const card = dialog.querySelector('.mist-hero-card');
      const cutout = card.querySelector('.mist-hero-art-cut img');
      await cutout.decode();
      cutout.style.pointerEvents = 'auto';
      const transform = cutout.style.transform;
      cutout.style.transform = 'scale(5)';
      const box = card.getBoundingClientRect();
      const middleX = box.left + box.width / 2;
      const middleY = box.top + box.height / 2;
      const covers = (x, y) => document.elementsFromPoint(x, y).includes(cutout);
      for (const [x, y] of [[box.left - 2, middleY], [box.right + 2, middleY], [middleX, box.top - 2], [middleX, box.bottom + 2]]) {
        if (covers(x, y)) throw Error('O recorte vazou para fora da Carta de Herói');
      }
      const limit = box.left + box.width * .47;
      const hasCutoutAbove = (x, y) => document.elementFromPoint(x, y) === cutout;
      const panels = card.querySelectorAll('.mist-hero-card-title, .mist-hero-theme');
      for (const panel of panels) {
        const { top, height } = panel.getBoundingClientRect();
        const y = top + height / 2;
        if (hasCutoutAbove(limit - 3, y) !== enabled || hasCutoutAbove(limit + 3, y)) {
          throw Error('O recorte ultrapassou o limite de sobreposição dos painéis');
        }
      }
      if (enabled) {
        const labels = card.querySelectorAll('.mist-hero-card-title h3, .mist-hero-card-title p, .mist-hero-theme h3, .mist-hero-tag');
        if ([...labels].some(label => label.getBoundingClientRect().left < limit + 3)) {
          throw Error('O nome ou os textos dos Temas entraram na área do recorte');
        }
        const footer = card.querySelector('.mist-hero-card-banner').getBoundingClientRect();
        if (covers(footer.left + 12, footer.top + footer.height / 2)) throw Error('O recorte alcançou a faixa da Mochila');
      }
      cutout.style.transform = transform;
      cutout.style.removeProperty('pointer-events');
    };
    await checkFrame(false);
    toggle.click();
    await checkFrame(true);
    toggle.click();
    await checkFrame(false);
    toggle.click();

    const settings = dialog.querySelector('.mist-hero-card-art-editor');
    settings.open = true;
    const layer = settings.querySelector('select');
    const input = (label, value) => {
      const field = settings.querySelector(`[aria-label="${label}"]`);
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles:true }));
    };
    const art = kind => dialog.querySelector('.mist-hero-art-' + kind).firstElementChild;
    const inherited = art('bg').style.transform;
    input('X (px)', 28);
    if (art('bg').style.transform === inherited) throw Error('O fundo não se moveu na prévia');
    settings.querySelector('button').click();
    if (art('bg').style.transform !== inherited || editor.sheetSnapshot.snapshot().layers.bg.cardTransform) {
      throw Error('A carta não retomou a posição do fundo da ficha');
    }
    input('Escala (%)', 112);
    layer.value = 'cut';
    layer.dispatchEvent(new Event('change'));
    const initialCut = art('cut').style.transform;
    input('X (px)', -20);
    input('Y (px)', -12);
    input('Escala (%)', 133);
    if (art('cut').style.transform === initialCut || art('bg').style.transform === inherited) {
      throw Error('Os ajustes independentes da carta não apareceram na prévia');
    }
    const portraitUrl = new URL('/icons/icon-192.png', location.href).href;
    const address = settings.querySelector('[aria-label="URL do retrato"]');
    const applyLink = [...settings.querySelectorAll('button')].find(button => button.textContent === 'Aplicar link');
    const remove = [...settings.querySelectorAll('button')].find(button => button.textContent === 'Remover retrato');
    const applyPortrait = async value => {
      address.value = value;
      applyLink.click();
      while (applyLink.disabled) await new Promise(resolve => setTimeout(resolve, 20));
    };
    await applyPortrait('data:image/png;base64,AAAA');
    if (dialog.querySelector('.mist-hero-art-portrait') || settings.querySelector('input[type=file]')) {
      throw Error('O retrato aceitou uma imagem incorporada em vez de um link');
    }
    await applyPortrait(portraitUrl);
    await art('portrait').decode();
    if (layer.value !== 'portrait') throw Error('O retrato não foi selecionado para enquadrar');
    await applyPortrait(new URL('/manifest.webmanifest', location.href).href);
    if (art('portrait').src !== portraitUrl) throw Error('Um link inválido substituiu o retrato anterior');
    remove.click();
    if (dialog.querySelector('.mist-hero-art-portrait') || editor.sheetSnapshot.snapshot().layers.portrait) {
      throw Error('O retrato não pôde ser removido');
    }
    await applyPortrait(portraitUrl);
    await art('portrait').decode();
    input('Y (px)', 8);
    input('Escala (%)', 115);
    const portraitBox = art('portrait').parentElement.getBoundingClientRect();
    const themes = dialog.querySelector('.mist-hero-theme-stack').getBoundingClientRect();
    if (portraitBox.left < dialog.querySelector('.mist-hero-card').getBoundingClientRect().left ||
        portraitBox.right >= themes.left || portraitBox.top < themes.top || portraitBox.bottom > themes.bottom) {
      throw Error('O retrato ultrapassou o espaço reservado na carta');
    }
    const compact = dialog.querySelector('.mist-hero-card-compact input');
    const detailedHeight = dialog.querySelector('.mist-hero-theme').getBoundingClientRect().height;
    compact.click();
    const theme = dialog.querySelector('.mist-hero-theme[data-compact]');
    const power = theme.querySelector('.mist-hero-tag-line[data-weak=false]');
    const weak = theme.querySelector('.mist-hero-tag-line[data-weak=true]');
    if (theme.getBoundingClientRect().height >= detailedHeight ||
        theme.querySelector('.mist-hero-theme-heading .mist-hero-sigil').getAttribute('aria-label') !== 'Origem' ||
        theme.querySelector('.mist-hero-theme-heading h3').textContent.toLowerCase() !== 'suturado' ||
        power.textContent !== 'Suturas resistentes; Pulso firme; Paciência' ||
        weak.textContent !== 'Cicatrizes visíveis; Fadiga' ||
        power.querySelector('[data-burned=true]')?.textContent !== 'Suturas resistentes' ||
        power.getBoundingClientRect().bottom > weak.getBoundingClientRect().top + 1) {
      throw Error('Tema compacto incorreto: ' + JSON.stringify({
        power:power.textContent, weak:weak.textContent, name:theme.querySelector('h3').textContent,
        virtue:theme.querySelector('.mist-hero-sigil').getAttribute('aria-label'), burned:power.querySelector('[data-burned=true]')?.textContent,
        height:[theme.getBoundingClientRect().height, detailedHeight], rows:[power.getBoundingClientRect().bottom, weak.getBoundingClientRect().top],
      }));
    }
    compact.click();
    if (dialog.querySelector('[data-compact-themes]')) throw Error('O modo compacto ficou obrigatório');
    compact.click();
    const saveVisual = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Salvar visual da carta');
    saveVisual.click();
    const status = dialog.querySelector('.mist-hero-card-save-status');
    while (saveVisual.disabled) await new Promise(resolve => setTimeout(resolve, 20));
    if (!status.textContent.includes('Visual salvo')) throw Error(status.textContent);
    const saved = await editor.sheetLibrary.load(editor.sheetLibrary.currentId());
    if (saved.data.layers.cut.cardBreak !== true) throw Error('A ficha salva perdeu a quebra de moldura');
    const { bg, cut, portrait: savedPortrait } = saved.data.layers;
    if (bg.scale !== 100 || bg.cardTransform?.scale !== 112 || cut.scale !== 125 || cut.x !== 0 || cut.y !== 0 ||
        cut.cardTransform?.x !== -20 || cut.cardTransform?.y !== -12 || cut.cardTransform?.scale !== 133 ||
        savedPortrait?.url !== portraitUrl || savedPortrait.cardTransform?.y !== 8 || savedPortrait.cardTransform?.scale !== 115 ||
        !saved.data.heroCardCompactThemes) {
      throw Error('Os ajustes da carta não foram salvos separadamente da ilustração da ficha');
    }
    settings.open = false;
    return ['bg', 'cut', 'portrait'].map(kind => art(kind).style.transform);
  });
  await screenshot('carta-de-heroi-quebra-de-moldura.png');
  await size(390,844,true);
  await evaluate(() => {
    const dialog = document.querySelector('.mist-hero-card-dialog');
    const front = dialog.querySelector('.mist-hero-card[data-break-frame]');
    const frame = front.getBoundingClientRect();
    const name = front.querySelector('.mist-hero-card-title h3').getBoundingClientRect();
    if (name.left < frame.left + .485 * frame.width || name.right > frame.right || dialog.scrollWidth > dialog.clientWidth + 1) {
      throw Error('O nome perdeu a área reservada na prévia da carta em tela estreita');
    }
    [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Ver verso').click();
    const card = dialog.querySelector('[data-side=back]');
    if (!card.textContent.includes('Manter a comitiva a salvo') || !card.querySelector('[aria-label="Promessa 1 de 5"]') ||
        !card.querySelector('[aria-label="Melhoria 1 de 3"]') || dialog.scrollWidth > dialog.clientWidth + 1 ||
        card.hasAttribute('data-break-frame') || !dialog.querySelector('.mist-hero-card-options').hidden ||
        !dialog.querySelector('.mist-hero-card-art-editor').hidden || card.querySelector('.mist-hero-art-portrait') ||
        card.hasAttribute('data-compact-themes')) {
      throw Error('O verso da carta não conservou a missão e as trilhas em tela estreita');
    }
  });
  await screenshot('carta-de-heroi-verso.png');
  await size(1440,1000);
  await evaluate(() => {
    const dialog = document.querySelector('.mist-hero-card-dialog');
    const select = dialog.querySelector('select');
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    if (dialog.querySelector('.mist-hero-theme h3').textContent.toLowerCase() !== 'coragem renovada') {
      throw Error('O quinto Tema não ganhou outra carta');
    }
  });
  if (process.env.MIST_PREVIEWS) {
    const point = await evaluate(() => {
      const open = window.open;
      window.open = (...args) => {
        window.open = open;
        const popup = open(...args);
        if (popup) popup.print = () => {};
        return popup;
      };
      const button = [...document.querySelectorAll('.mist-hero-card-dialog button')].find(button => button.textContent === 'Imprimir / PDF');
      button.scrollIntoView({ block:'nearest' });
      const box = button.getBoundingClientRect();
      return { x:box.x + box.width / 2, y:box.y + box.height / 2 };
    });
    await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point });
    await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point });
    const popup = await until(async () => (await send('Target.getTargets')).targetInfos.find(target =>
      target.title === 'Cartas de Herói · Soryan Velmort'), 'A impressão da carta não abriu');
    const print = await attach(send, popup.targetId);
    await until(() => print.evaluate(() => getComputedStyle(document.querySelector('.mist-hero-card-stage')).containerType === 'inline-size'),
      'Estilos da impressão da carta não carregaram');
    await print.call('Emulation.setEmulatedMedia', { media:'print' });
    assert.deepEqual(await print.evaluate(() => Array.from(document.querySelectorAll('.mist-hero-card')).map(card => [
      card.dataset.side, card.hasAttribute('data-break-frame'), card.hasAttribute('data-compact-themes'), getComputedStyle(card.parentElement).overflow,
    ])), [['front', true, true, 'clip'], ['back', false, false, 'clip'], ['front', true, true, 'clip'], ['back', false, false, 'clip']]);
    assert.deepEqual(await print.evaluate(() => Array.from(document.querySelectorAll('.mist-hero-card[data-side=front]')).map(card =>
      ['bg', 'cut', 'portrait'].map(kind => card.querySelector('.mist-hero-art-' + kind).firstElementChild.style.transform)
    )), [heroCardComposition, heroCardComposition]);
    if (!desktop) {
      const { data } = await print.call('Page.printToPDF', { printBackground:true, preferCSSPageSize:true });
      await writeFile(process.env.MIST_PREVIEWS + '/cartas-de-heroi.pdf', Buffer.from(data, 'base64'));
    }
    await send('Target.closeTarget', { targetId:popup.targetId });
  }
  await evaluate(() => document.querySelector('.mist-hero-card-dialog').close());
  await evaluate(async () => {
    const editor = document.getElementById('herois').contentWindow;
    const data = structuredClone(editor.sheetSnapshot.snapshot());
    Object.assign(data.layers.cut, { x:96, y:38, scale:75, rotation:20, fit:'contain', opacity:80 });
    editor.sheetSnapshot.restore(data);
    await editor.sheetLibrary.saveCurrent();
    document.getElementById('tab-library').click();
  });
  await until(() => evaluate(() => [...document.querySelectorAll('#sheet-library-items .mist-hero-card')]
    .find(card => card.textContent.includes('Soryan Velmort'))), 'A Biblioteca não exibiu a Carta de Herói salva');
  assert.deepEqual(await evaluate(() => {
    const hero = [...document.querySelectorAll('#sheet-library-items .mist-hero-card')].find(card => card.textContent.includes('Soryan Velmort'));
    const cut = hero.querySelector('.mist-hero-art-cut img');
    if (!hero.hasAttribute('data-break-frame') || !hero.hasAttribute('data-compact-themes') ||
        cut.style.objectFit !== 'fill' || cut.style.opacity !== '1') {
      throw Error('A Biblioteca não conservou o recorte, o encaixe e a opacidade salvos');
    }
    return ['bg', 'cut', 'portrait'].map(kind => hero.querySelector('.mist-hero-art-' + kind).firstElementChild.style.transform);
  }), heroCardComposition, 'A Biblioteca usou o enquadramento da ficha em vez da carta salva');
  await screenshot('biblioteca-cartas-de-heroi.png');
  await evaluate(() => document.querySelector('#sheet-library-items button[aria-label="Abrir ficha “Soryan Velmort”"]').click());
  await until(() => evaluate(() => !document.getElementById('editors').hidden && document.getElementById('tab-herois').getAttribute('aria-selected') === 'true'),
    'A Biblioteca não abriu a ficha da carta');
  console.log('OK Carta de Herói');
  await evaluate(()=>{
    const frame=document.getElementById('agressores');
    [...frame.contentDocument.querySelectorAll('button')].find(button=>button.textContent==='Moderador').click();
  });
  await until(()=>evaluate(()=>{
    const win=document.getElementById('agressores').contentWindow;
    return !win.sheetLibrary.storageState().busy && win.sheetSnapshot.snapshot().name.toLowerCase()==='moderador';
  }),'Perfil de teste não terminou de abrir');
  await evaluate(()=>{
    const win=document.getElementById('agressores').contentWindow;
    const environment=[...win.document.querySelectorAll('fieldset label')].find(label=>label.textContent==='Ambiente');
    if (!environment) throw Error('O editor não oferece o papel Ambiente');
    environment.querySelector('input').click();
    const model=win.sheetSnapshot.snapshot();
    if (!model.cards[0].visual.roles.includes('Environment') ||
        !win.document.querySelector('.challenge-roles').textContent.includes('Ambiente')) {
      throw Error('O papel Ambiente não apareceu na ficha e na carta');
    }
    const clone=structuredClone(model.cards[0]);
    clone.id='moderador-influencia';
    clone.label='Influência';
    clone.linked=true;
    clone.visual.roles=['Influence'];
    model.cards.push(clone);
    win.sheetSnapshot.restore(model);
  });
  const initialize=()=>evaluate(()=>{
    window.table=document.querySelector('.mist-table');
    window.form=document.querySelector('.mist-table-dialog');
    window.press=(root,text)=>[...root.querySelectorAll('button')].find(button=>button.textContent===text).click();
    window.control=(root,label)=>[...root.querySelectorAll('input, select, textarea')].find(item=>item.getAttribute('aria-label')===label);
    window.set=(root,label,value)=>{
      const item=control(root,label);
      if(!item) throw Error('Campo ausente: '+label);
      item.value=value;
      item.dispatchEvent(new Event('change',{bubbles:true}));
      return item;
    };
    window.openMist=()=>document.getElementById('open-mist-table').click();
    window.section=type=>table.querySelector('[data-section="'+type+'"]');
    window.tag=name=>[...table.querySelectorAll('.mist-tag')].find(card=>card.querySelector('.mist-tag-name')?.textContent===name);
    window.options=name=>tag(name).querySelector('details');
    window.item=(type,n=0)=>section(type)?.querySelectorAll('.mist-module')[n];
    window.newTag=(root,name)=>{
      press(root,'Adicionar rótulo');
      set(form,'Nome',name);
      press(form,'Salvar rótulo');
    };
  });
  await initialize();
  await evaluate(()=>openMist());
  await until(()=>evaluate(()=>table.open),'Mesa de Jogo não abriu');
  await evaluate(()=>{
    press(table,'Nova cena');
    set(form,'Nome da cena','A ponte encoberta');
    press(form,'Criar cena');
  });
  await until(()=>evaluate(()=>!form.open),'Cena não foi criada');
  console.log('OK cena');
  await evaluate(()=>press(table,'Adicionar da biblioteca'));
  await until(()=>evaluate(()=>form.querySelector('.mist-choice-list button')?.textContent.includes('Soryan')),'Herói não apareceu na biblioteca');
  await evaluate(()=>form.querySelector('.mist-choice-list button').click());
  await until(()=>evaluate(()=>item('hero')?.textContent.includes('Soryan')),'Herói não foi adicionado');
  await evaluate(composition => {
    const hero=item('hero');
    press(hero, 'Carta de Herói');
    const card = document.querySelector('.mist-hero-card-dialog[open]');
    if (!card?.querySelector('.mist-hero-card-title').textContent.includes('Soryan Velmort') ||
        !card.querySelector('.mist-hero-card[data-break-frame]') || card.querySelector('.mist-hero-card-break, .mist-hero-card-art-editor') ||
        !['bg', 'cut', 'portrait'].every((kind, index) => card.querySelector('.mist-hero-art-' + kind).firstElementChild.style.transform === composition[index])) {
      throw Error('A Mesa não abriu o resumo do Herói vinculado');
    }
    press(card, 'Fechar');
    newTag(hero,'Ritual necromântico preparado');
    press(table,'Adicionar Desafio aberto');
    press(table,'Adicionar Desafio aberto');
    set(table,'Papel dos Desafios','Watcher');
    if(item('challenge')) throw Error('O filtro exibiu Desafios de outro papel');
    set(table,'Papel dos Desafios','Environment');
    if(!item('challenge',1) || !item('challenge').textContent.includes('Ambiente')) {
      throw Error('O filtro por Ambiente não encontrou os Desafios');
    }
    set(table,'Papel dos Desafios','');
    const first=item('challenge');
    const second=item('challenge',1);
    if(!first||!second) throw Error('Não foi possível criar instâncias independentes');
    const conditions=first.querySelector('.mist-conditions');
    if(first.querySelectorAll('.mist-conditions').length!==1 ||
      conditions.querySelector('[data-tier="6"]')?.querySelector('input')?.value !== 'barreira')
      throw Error('Estado inicial de barreira ou vinculação inválido');
    press(conditions,'Reduzir');
    const linked=item('challenge').querySelector('.mist-challenge-cards').shadowRoot;
    if(getComputedStyle(linked.querySelector('.consequence')).color!=='rgb(47, 32, 22)')
      throw Error('O texto do Desafio perdeu contraste na Mesa');
    if([...linked.querySelectorAll('.challenge-condition')].filter(item=>item.textContent.includes('barreira-5')).length!==2 ||
      !item('challenge',1).querySelector('.mist-conditions [data-tier="6"]'))
      throw Error('Estado não foi atualizado isoladamente nas duas cartas vinculadas');
    newTag(item('challenge'),'Blindagem danificada');
    if(item('challenge',1).textContent.includes('Blindagem danificada')) throw Error('Rótulo vazou para outra instância');
    newTag(section('scene'),'Grimório abandonado');
    const id=tag('Grimório abandonado').dataset.storyTagId;
    press(options('Grimório abandonado'),'Transferir');
    const field=control(form,'Novo proprietário');
    field.value=[...field.options].find(option=>option.textContent.includes('Soryan')).value;
    press(form,'Transferir');
    if(tag('Grimório abandonado').dataset.storyTagId!==id ||
      !item('hero').contains(tag('Grimório abandonado')) ||
      section('scene').contains(tag('Grimório abandonado')))
      throw Error('Transferência perdeu identidade, duplicou o rótulo ou manteve o dono anterior');
    newTag(item('hero'),'Suturado');
    press(options('Suturado'),'Expandir para Tema de História');
    press(form,'Salvar tema');
    if(!item('scene').querySelector('.mist-story-owner')?.textContent.includes('Soryan Velmort')) throw Error('Tema não foi vinculado ao Herói');
    newTag(item('scene'),'Garras monstruosas');
    newTag(section('scene'),'Muralha de gelo');
    press(section('scene'),'Adicionar elemento');
    set(form,'Nome','Ponte de pedra');
    set(form,'Tipo','construction');
    press(form,'Salvar');
    const bridge=()=>[...section('scene').querySelectorAll('.mist-module')]
      .find(item=>item.querySelector('summary').textContent.includes('Ponte de pedra'));
    const drag=new DataTransfer();
    tag('Muralha de gelo').dispatchEvent(new DragEvent('dragstart',{ dataTransfer:drag, bubbles:true }));
    bridge().querySelector('.mist-tag-group').dispatchEvent(new DragEvent('drop',{ dataTransfer:drag, bubbles:true, cancelable:true }));
    if(!bridge().querySelector('.mist-tag-name')?.textContent.includes('Muralha de gelo') ||
      item('hero').textContent.includes('Muralha de gelo')) throw Error('Transferência ao arrastar perdeu proprietário');
    press(bridge(),'Agrupar rótulos');
    if(!bridge().querySelector('.mist-tag-compact')) throw Error('Agrupamento não atualizou a apresentação');
    const conditionsBridge=bridge().querySelector('.mist-conditions');
    set(conditionsBridge,'Nova condição','Deteriorada');
    set(conditionsBridge,'Intensidade da nova condição','4');
    press(conditionsBridge,'Adicionar condição');
    if(!bridge().querySelector('[data-tier="4"]')) throw Error('Construção perdeu seu Cartão de Condições');
    press(bridge(),'Subir');
    if(!item('scene').querySelector('summary').textContent.includes('Ponte de pedra')) throw Error('Reordenação não funcionou');
    newTag(section('scene'),'Solo escorregadio');
    press(options('Solo escorregadio'),'Editar');
    [...form.querySelectorAll('label')].find(label=>label.textContent==='Uso único').querySelector('input').checked=true;
    press(form,'Salvar rótulo');
    const actor=control(table,'Herói da ação');
    actor.value=actor.options[1].value;
    press(table,'Começar ação');
    press(options('Solo escorregadio'),'Invocar −1');
    if(tag('Solo escorregadio').dataset.state!=='scratched'||!table.querySelector('output').textContent.includes('-1'))
      throw Error('Uso único não foi consumido');
    press(table,'Encerrar ação');
    const pad=control(table,'Anotações da cena');
    pad.value='A ponte fica coberta de névoa ao amanhecer.';
    pad.dispatchEvent(new Event('input'));
    press(table,'Salvar cena');
  }, heroCardComposition);
  await until(()=>evaluate(()=>table.querySelector('.mist-table-status').textContent==='Cena salva neste dispositivo.'),'Cena não salvou');
  await evaluate(()=>press(item('hero'),'Abrir ficha completa'));
  await until(()=>evaluate(()=>{
    const win=document.querySelector('.mist-sheet-viewer iframe')?.contentWindow;
    return win?.document.querySelector('.bag')?.textContent.includes('Grimório abandonado');
  }),'Rótulo não apareceu na Mochila');
  await evaluate(()=>{
    const dialog=document.querySelector('.mist-sheet-viewer');
    const sheet=dialog.querySelector('iframe').contentDocument;
    const name=sheet.querySelector('[data-field=nome]');
    if(name.isContentEditable || !sheet.querySelector('[data-field=condicao_1]').isContentEditable ||
      sheet.querySelector('[data-check=condicao_1_4]').getAttribute('aria-pressed')!=='true')
      throw Error('Proteção da ficha em jogo ou Condições existentes regrediram');
    const condition=sheet.querySelector('[data-field=condicao_1]');
    condition.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    const conditionMenu=sheet.querySelector('.mist-story-dialog');
    set(conditionMenu,'Intensidade','2');
    press(conditionMenu,'Aplicar');
    if(sheet.querySelector('[data-check=condicao_1_3]').getAttribute('aria-pressed')!=='true')
      throw Error('Acúmulo não marcou a próxima caixa disponível');
    press(conditionMenu,'Reduzir');
    if(sheet.querySelector('[data-check=condicao_1_2]').getAttribute('aria-pressed')!=='true' ||
        sheet.querySelector('[data-check=condicao_1_4]').getAttribute('aria-pressed')!=='false')
      throw Error('Redução de Herói não deslocou os marcadores');
    press(conditionMenu,'Fechar');
    const relationship=sheet.querySelector('[data-field$="_relationship"]');
    const menu=()=>relationship.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    menu();
    press(conditionMenu,'Registrar uso');
    if(relationship.closest('[data-relationship-used]').dataset.relationshipUsed!=='true')
      throw Error('Não registrou o uso do relacionamento');
    menu();
    set(conditionMenu,'Novo Rótulo de Relacionamento','Lealdade');
    press(conditionMenu,'Renovar no acampamento');
    if(relationship.textContent!=='Lealdade' ||
        relationship.closest('[data-relationship-used]').dataset.relationshipUsed!=='false')
      throw Error('Renovação perdeu o vínculo ou deixou o relacionamento indisponível');
    press(dialog,'Fechar ficha');
  });
  console.log('OK ficha completa');
  await screenshot('mesa-de-jogo.png');
  await evaluate(()=>{
    const conditions=item('challenge').querySelector('.mist-conditions');
    conditions.open=true;
    conditions.scrollIntoView({block:'center'});
  });
  await screenshot('cartoes-de-controle.png');
  await evaluate(()=>table.querySelector('.mist-table-main').scrollTo(0,0));
  await size(390,850,true);
  assert.equal(await evaluate(()=>table.scrollWidth<=window.innerWidth),true);
  await screenshot('mesa-de-jogo-mobile.png');
  await size(1440,1000);
  if(process.env.MIST_PREVIEWS) {
    const point=await evaluate(()=>{
      const open=window.open;
      window.open=(...args)=>{const popup=open(...args);popup.print=()=>{};return popup;};
      press(table,'Imprimir / PDF');
      const submit=[...form.querySelectorAll('button')].find(button=>button.textContent==='Imprimir selecionados');
      const box=submit.getBoundingClientRect();
      return {x:box.x+box.width/2,y:box.y+box.height/2};
    });
    await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    const popup=await until(async()=> (await send('Target.getTargets')).targetInfos.find(target=>target.title.includes('· Mesa de Jogo')),'Impressão da Mesa não abriu');
    const print=await attach(send, popup.targetId);
    await print.evaluate(async()=>{ await document.fonts.ready; });
    assert.equal(await print.evaluate(()=>[...document.querySelectorAll('.mist-challenge-cards')].some(group=>
      [...group.shadowRoot.querySelectorAll('.challenge-roles')].some(label=>label.textContent.includes('Ambiente')))),true);
    if(desktop) {
      assert.equal(await print.evaluate(()=>document.body.textContent.includes('Grimório abandonado') &&
        document.querySelectorAll('.mist-challenge-cards').length===2),true);
      const {data}=await print.call('Page.captureScreenshot',{format:'png'});
      await writeFile(process.env.MIST_PREVIEWS+'/impressao-desktop.png',Buffer.from(data,'base64'));
    } else {
      const {data}=await print.call('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false});
      await writeFile(process.env.MIST_PREVIEWS+'/mesa-de-jogo.pdf',Buffer.from(data,'base64'));
    }
    await send('Target.closeTarget',{targetId:popup.targetId});
    console.log('OK documento de impressão da Mesa');
  }
  await evaluate(()=>{ window.mistTestReloading = true; });
  await call('Page.reload');
  await ready();
  await initialize();
  await evaluate(()=>openMist());
  await until(()=>evaluate(()=>Boolean(item('hero')?.textContent.includes('Grimório abandonado'))),'Transferência não persistiu após recarregar');
  assert.equal(await evaluate(()=>control(table,'Anotações da cena').value.includes('névoa')),true);
  assert.equal(await evaluate(()=>item('challenge').querySelector('.mist-conditions [data-tier="5"]')!==null),true);
  const savedJSON=await evaluate(async()=>{
    window.confirm=()=>true;
    const old=URL.createObjectURL;
    const saved=[];
    URL.createObjectURL=blob=>{ saved.push(blob); return old(blob); };
    press(table,'Exportar cena');
    URL.createObjectURL=old;
    if(!saved.length) throw Error('Exportação de cena vazia');
    const json=JSON.parse(await saved[0].text());
    if(json.tags.filter(item=>item.name==='Grimório abandonado').length!==1 ||
      json.elements.filter(item=>item.type==='hero').length!==1) throw Error('Exportação duplicou instâncias');
    if(!json.elements.some(item=>item.type==='challenge' && item.sheet.cards.some(card=>card.visual.roles.includes('Environment')))) {
      throw Error('A exportação perdeu o papel Ambiente');
    }
    press(table,'Importar cena');
    const file=form.querySelector('input[type=file]');
    const transfer=new DataTransfer();
    transfer.items.add(new File([saved[0]],'cena.json',{type:'application/json'}));
    file.files=transfer.files;
    file.dispatchEvent(new Event('change'));
    return JSON.stringify(json);
  });
  if(process.env.MIST_PREVIEWS) await writeFile(process.env.MIST_PREVIEWS + '/cena.json',savedJSON);
  await until(()=>evaluate(()=>control(table,'Cenas salvas').selectedOptions[0].textContent.endsWith('(importada)') && !form.open),
    'Importação com conflito não criou uma cópia');
  assert.equal(await evaluate(()=>item('hero').textContent.includes('Grimório abandonado')),true);
  if(process.env.MIST_IMPORT_SCENE) {
    const file=await readFile(process.env.MIST_IMPORT_SCENE,'utf8');
    await evaluate(text=>{
      press(table,'Importar cena');
      const field=form.querySelector('input[type=file]');
      const transfer=new DataTransfer();
      transfer.items.add(new File([text],'intercambio.json',{type:'application/json'}));
      field.files=transfer.files;
      field.dispatchEvent(new Event('change'));
    },file);
    await until(()=>evaluate(()=>!form.open && table.querySelector('.mist-table-status').textContent==='Cena salva neste dispositivo.'),
      'Cópia exportada pela outra plataforma não abriu');
    assert.equal(await evaluate(()=> item('hero').textContent.includes('Grimório abandonado') &&
      item('challenge').querySelector('.mist-conditions [data-tier="5"]')!==null),true);
    console.log('JSON intercambiado entre navegador e desktop.');
  }
  await evaluate(()=>{
    table.close();
    document.getElementById('tab-herois').click();
    const hero=document.getElementById('herois').contentWindow;
    hero.setPlayMode(true);
  });
  await until(()=>evaluate(()=>!document.getElementById('game-mist-table').hidden),'Modo de jogo não ofereceu acesso à Mesa');
  await evaluate(()=>document.getElementById('game-mist-table').click());
  assert.equal(await evaluate(()=>table.open),true);

  const previousCutout = await evaluate(async () => {
    table.close();
    const frame = document.getElementById('herois');
    frame.contentWindow.setPlayMode(false);
    const previous = frame.contentWindow.sheetSnapshot.snapshot().layers.cut.url;
    const image = document.createElement('canvas');
    image.width = 2;
    image.height = 1;
    const paint = image.getContext('2d');
    paint.fillStyle = '#91351b';
    paint.fillRect(0, 0, 1, 1);
    const blob = await new Promise(resolve => image.toBlob(resolve, 'image/png'));
    const file = new File([blob], 'Recorte de teste.png', { type: 'image/png' });
    const input = frame.contentDocument.getElementById('cutfile');
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    return previous;
  });
  await until(() => evaluate(previous => {
    const editor = document.getElementById('herois').contentWindow;
    return editor.document.getElementById('cutstatus').textContent === 'Imagem incorporada' &&
      editor.sheetSnapshot.snapshot().layers.cut.url !== previous;
  }, previousCutout), 'Importação de ilustração no quadro não concluiu');
  await evaluate(async () => {
    const hero = document.getElementById('herois').contentWindow;
    await hero.sheetLibrary.saveCurrent();
    const id = hero.sheetLibrary.currentId();
    const saved = await hero.sheetLibrary.load(id);
    const embedded = saved.data.layers.cut.url;
    const records = await hero.sheetLibrary.artRecords();
    const disk = records.find(record => record.name === 'Soryan Velmort').data;
    if (!disk.layers.cut.url.startsWith('mist-asset:sha256:png:')) throw Error('A ficha persistiu a imagem incorporada');
    const migrated = await MistAssets.pack({ legacy: embedded, duplicate: [embedded], link: 'https://example.test/art.png',
      composition: { x: 9, y: -4, opacity: 80, clip: true } });
    if (migrated.legacy !== migrated.duplicate[0] || migrated.link !== 'https://example.test/art.png' ||
        migrated.composition.y !== -4 || migrated.composition.clip !== true) throw Error('Migração mudou a imagem ou sua composição');
    if (JSON.stringify(await MistAssets.pack(migrated)) !== JSON.stringify(migrated)) throw Error('A migração repetida mudou a ficha');
    if ((await MistAssets.unpack(migrated)).legacy !== embedded) throw Error('O JSON portável perdeu os bytes originais');
    const entries = await MistAssets.library([''], records);
    const asset = entries.find(entry => entry.id === migrated.legacy);
    if (!asset || asset.width !== 2 || asset.height !== 1 || !asset.usedIn.includes('Soryan Velmort')) {
      throw Error('Biblioteca não relacionou a imagem às dimensões e à ficha');
    }
    const bitmap = await createImageBitmap(asset.blob);
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (context.getImageData(0, 0, 2, 1).data[7] !== 0) throw Error('PNG perdeu a transparência');
    const challenge = document.getElementById('agressores').contentWindow;
    const picker = [...challenge.document.querySelectorAll('button')].find(button =>
      button.textContent === 'Usar ilustração da biblioteca');
    picker.click();
  });
  await until(()=>evaluate(()=>document.querySelector('.mist-assets-dialog [aria-label="Usar imagem Recorte de teste.png"]')),
    'O seletor de ilustrações do Desafio não carregou a imagem');
  await evaluate(()=>document.querySelector('.mist-assets-dialog [aria-label="Usar imagem Recorte de teste.png"]').click());
  await until(()=>evaluate(()=>document.getElementById('agressores').contentDocument.getElementById('bgstatus').textContent==='Imagem incorporada'),
    'O Desafio não recebeu a imagem selecionada');
  await evaluate(()=>MistAssetLibrary.open());
  await until(()=>evaluate(()=>document.querySelector('.mist-assets-dialog li img')?.complete), 'Miniatura indisponível');
  await screenshot('biblioteca-ilustracoes.png');
  await evaluate(()=>document.getElementById('mist-assets-close').click());
  console.log('OK ilustrações: migração, PNG transparente, deduplicação, referências, JSON portável e reutilização');

  await evaluate(() => document.getElementById('tab-agressores').click());
  await until(() => evaluate(() => document.getElementById('agressores').contentDocument.getElementById('outer').clientWidth > 300),
    'A prévia do Desafio não ficou disponível após abrir o editor');
  const originalArtwork = await evaluate(() => {
    const editor = document.getElementById('agressores').contentWindow;
    const doc = editor.document;
    const original = editor.sheetSnapshot.snapshot();
    const model = structuredClone(original);
    const art = document.createElement('canvas');
    art.width = art.height = 80;
    const paint = art.getContext('2d');
    paint.fillStyle = '#40a9e3';
    paint.beginPath();
    paint.arc(40, 40, 38, 0, 2 * Math.PI);
    paint.fill();
    const { visual } = model.cards.find(card => card.id === model.activeCard);
    Object.assign(visual, { model:'classic', width:520, artHeight:260, roles:['Aggressor'], difficulty:3,
      fade:{ ...visual.fade, enabled:true } });
    Object.assign(visual.layers.cut, { url:art.toDataURL(), x:0, y:0, scale:150, rotation:0, fit:'fill' });
    editor.sheetSnapshot.restore(model);
    doc.getElementById('workspace').scrollTo(0, 0);

    const clip = doc.getElementById('cutclipmode');
    const directions = ['top', 'right', 'bottom', 'left'];
    function checkEdges(mode, expected) {
      const card = doc.querySelector('.challenge-card.classic-card');
      const background = card.querySelector('.art-composition .bg-layer');
      const foreground = card.querySelector('.art-composition .cut-layer');
      if (card.querySelectorAll('.cut-layer').length !== 1) throw Error('A carta duplicou a imagem recortada');
      const fades = image => editor.getComputedStyle(image.closest('.art-composition')).maskImage !== 'none';
      if (!fades(background) || fades(foreground) !== !expected.includes('bottom')) {
        throw Error(`Desvanecimento do Clássico incorreto no modo ${mode}`);
      }
      foreground.style.pointerEvents = 'auto';
      const topAtCenter = selector => {
        const {left, top, width, height} = card.querySelector(selector).getBoundingClientRect();
        return doc.elementFromPoint(left + width / 2, top + height / 2);
      };
      const line = card.querySelector('.head-line');
      if (topAtCenter('.head-line') !== (mode === 'inside' ? line : foreground)) {
        throw Error(`Ordem do separador e do recorte do Clássico incorreta no modo ${mode}`);
      }
      for (const selector of ['.challenge-roles', '.skulls']) {
        if (!topAtCenter(selector)?.closest(selector)) throw Error(`O recorte encobriu ${selector}`);
      }
      const frame = card.querySelector('.challenge-art').getBoundingClientRect();
      const midX = frame.left + frame.width / 2;
      const midY = frame.top + frame.height / 2;
      const above = frame.top - 15;
      const below = frame.bottom + 16;
      const before = frame.left - 15;
      const after = frame.right + 15;
      const points = [
        [midX, above, 'top'], [after, midY, 'right'], [midX, below, 'bottom'], [before, midY, 'left'],
        [before, above, 'top', 'left'], [after, above, 'top', 'right'],
        [before, below, 'bottom', 'left'], [after, below, 'bottom', 'right'],
      ];
      background.style.pointerEvents = 'auto';
      if (doc.elementFromPoint(midX, midY) !== foreground) throw Error('A imagem deixou de aparecer dentro do quadro');
      for (const [x, y, ...sides] of points) {
        const hits = doc.elementsFromPoint(x, y);
        if (hits.includes(background)) throw Error('A quebra de moldura afetou a imagem de fundo');
        if (hits.includes(foreground) !== sides.every(side => expected.includes(side))) {
          throw Error(`Quebra do Clássico (${mode}) incorreta em ${sides.join(' + ')}`);
        }
      }
      if (expected.includes('bottom') && card.querySelector('.body').getBoundingClientRect().top < below) {
        throw Error('O trecho que saiu pela base avançou sobre o texto');
      }
    }
    try {
      for (const [mode, expected] of [['inside', []], ...directions.map(side => ['outside-' + side, [side]]), ['outside-all', directions]]) {
        clip.value = mode;
        clip.dispatchEvent(new Event('change'));
        checkEdges(mode, expected);
      }
      editor.setPlayMode(true);
      checkEdges('modo de jogo', directions);
    } finally {
      editor.setPlayMode(false);
    }
    return original;
  });
  await screenshot('desafio-classico-quebra-de-moldura.png');
  const fadePoints = await evaluate(async () => {
    const frame = document.getElementById('agressores');
    const doc = frame.contentDocument;
    const clip = doc.getElementById('cutclipmode');
    clip.value = 'outside-top';
    clip.dispatchEvent(new Event('change'));
    const art = doc.querySelector('.challenge-card .challenge-art');
    await Promise.all([...art.querySelectorAll('.challenge-layer')].map(image => image.decode()));
    const box = art.getBoundingClientRect();
    const line = art.querySelector('.head-line').getBoundingClientRect();
    const origin = frame.getBoundingClientRect();
    const middle = origin.left + box.left + box.width / 2;
    return [
      [middle, origin.top + box.top - 15],
      [origin.left + line.left + line.width / 2, origin.top + line.top + line.height / 2],
      [middle, origin.top + box.bottom - 3],
    ];
  });
  const { data:fadePreview } = await call('Page.captureScreenshot', { format:'png' });
  const [topPixel, linePixel, footPixel] = await evaluate(async (png, points) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const paint = canvas.getContext('2d');
    paint.drawImage(image, 0, 0);
    return points.map(([x, y]) => [...paint.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3));
  }, fadePreview, fadePoints);
  assert.deepEqual(topPixel, [64, 169, 227], 'O degradê recortou a parte que saiu pelo topo');
  assert.deepEqual(linePixel, [64, 169, 227], 'O separador ficou à frente do recorte no topo');
  assert.ok(footPixel[0] > footPixel[2], 'Os pés continuaram à frente do degradê no modo Topo: ' + footPixel);
  if (process.env.MIST_PREVIEWS) await writeFile(process.env.MIST_PREVIEWS + '/desafio-classico-topo-com-degrade.png', Buffer.from(fadePreview, 'base64'));
  await evaluate(() => {
    const clip = document.getElementById('agressores').contentDocument.getElementById('cutclipmode');
    clip.value = 'outside-all';
    clip.dispatchEvent(new Event('change'));
  });
  await size(390,844,true);
  assert.equal(await evaluate(() => {
    const doc = document.getElementById('agressores').contentDocument;
    doc.querySelector('[data-show-pane="sheet"]').click();
    const preview = doc.getElementById('outer').getBoundingClientRect();
    const box = doc.querySelector('.classic-card').getBoundingClientRect();
    return box.left - preview.left > 20 && preview.right - box.right > 20 && box.top - preview.top > 20;
  }), true, 'A quebra de moldura ficou sem margem na prévia estreita do Clássico');
  await screenshot('desafio-classico-quebra-de-moldura-mobile.png');
  await size(1440,1000);
  if (process.env.MIST_PREVIEWS) {
    const point = await evaluate(() => {
      const frame = document.getElementById('agressores');
      const editor = frame.contentWindow;
      const doc = frame.contentDocument;
      const open = editor.open.bind(editor);
      editor.open = (...args) => {
        const popup = open(...args);
        if (popup) popup.print = () => {};
        return popup;
      };
      doc.getElementById('print').click();
      const submit = [...doc.querySelectorAll('.challenge-dialog[open] button')]
        .find(button => button.textContent === 'Imprimir / PDF');
      const box = submit.getBoundingClientRect();
      const offset = frame.getBoundingClientRect();
      return { x:offset.left + box.left + box.width / 2, y:offset.top + box.top + box.height / 2 };
    });
    await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point });
    await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point });
    const popup = await until(async () => (await send('Target.getTargets')).targetInfos
      .find(target => target.title === 'Cartas de Desafio'), 'Impressão do Desafio não abriu');
    const print = await attach(send, popup.targetId);
    await print.call('Emulation.setEmulatedMedia', { media:'print' });
    assert.equal(await print.evaluate(async () => {
      const card = document.querySelector('.challenge-card.classic-card');
      const cutout = card.querySelector('.art-foreground .cut-layer');
      await cutout.decode();
      return card.dataset.artOverflow === 'outside-all' && getComputedStyle(cutout.closest('.art-foreground')).overflow === 'hidden' &&
        getComputedStyle(card.querySelector('.challenge-art')).overflow === 'visible';
    }), true, 'A impressão compatível perdeu a quebra de moldura do Clássico');
    await send('Target.closeTarget', { targetId:popup.targetId });
  }
  await evaluate(original => {
    document.getElementById('agressores').contentWindow.sheetSnapshot.restore(original);
    document.getElementById('tab-herois').click();
  }, originalArtwork);
  console.log('OK quebra de moldura do Clássico, sobreposição no cabeçalho e degradê no modo Topo');

  await evaluate(() => document.getElementById('open-mist-table').click());
  await until(() => evaluate(() => table.open), 'Mesa indisponível para testar o assistente');
  await evaluate(() => {
    press(table, 'Assistente de ações');
    for (const [label, value] of [['Descrição da ação', 'Analisar as defesas'], ['Primeiro dado físico', '4'],
      ['Segundo dado físico', '3'], ['Relação de Virtude', '6']]) {
      const field = document.querySelector('.mist-action-form [aria-label="' + label + '"]');
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    press(form, 'Revisar ação');
  });
  assert.match(await evaluate(() => form.textContent), /Total 13/);
  await screenshot('revisao-acao.png');
  await evaluate(() => {
    press(form, 'Confirmar ação');
    press(table, 'Histórico');
  });
  assert.match(await evaluate(() => form.textContent), /Analisar as defesas/);
  await evaluate(() => {
    press(form, 'Fechar');
    press(table, 'Preparação de aventuras');
  });
  await until(() => evaluate(() => form.textContent.includes('Importar aventura')), 'Biblioteca narrativa não abriu');
  await evaluate(() => {
    press(form, 'Preparar a partir desta cena');
    control(form,'Nome da preparação').value = 'Treino no Átrio';
    control(form,'Introdução').value = 'O vitral ilumina o átrio.';
    control(form,'Segredos').value = 'Um emblema está oculto no autômato.';
    press(form,'Salvar preparação');
  });
  await until(() => evaluate(() => form.textContent.includes('Treino no Átrio') && form.textContent.includes('Iniciar cena')),
    'Preparação não foi preservada');
  await screenshot('preparacao-aventuras.png');
  await evaluate(() => {
    const original = window.open;
    const doc = document.implementation.createHTMLDocument('');
    let printed = false;
    window.open = () => ({ document: doc, focus() {}, print() { printed = true; } });
    try { press(form, 'Imprimir para jogadores'); }
    finally { window.open = original; }
    if (!printed || !doc.body.textContent.includes('O vitral ilumina o átrio.') || doc.body.textContent.includes('emblema')) {
      throw Error('A impressão para jogadores não separou a introdução dos segredos da preparação');
    }
  });
  await evaluate(() => press(form,'Iniciar cena'));
  await until(() => evaluate(() => !form.open && control(table,'Cenas salvas').selectedOptions[0]?.textContent==='Treino no Átrio'),
    'A instância não foi iniciada a partir da preparação');
  await evaluate(() => {
    table.close();
    const hero = document.getElementById('herois').contentWindow;
    press(hero.document,'Desenvolvimento do Herói');
  });
  await until(() => evaluate(() => document.querySelector('.mist-growth-dialog')?.open), 'Assistente de desenvolvimento indisponível');
  await evaluate(() => {
    const growth = document.querySelector('.mist-growth-dialog');
    const theme = growth.querySelector('select');
    if (document.activeElement !== theme || growth.querySelectorAll('.mist-growth-progress dd').length !== 4 ||
        getComputedStyle(theme).backgroundColor !== getComputedStyle(growth.querySelector('footer button')).backgroundColor) {
      throw Error('O Desenvolvimento do Herói não abriu com estilo compartilhado e foco no Tema');
    }
  });
  await screenshot('desenvolvimento-heroi.png');
  await size(390,844,true);
  await evaluate(() => {
    const growth = document.querySelector('.mist-growth-dialog');
    const lifecycle = [...growth.querySelectorAll('details')].find(panel => panel.querySelector('summary').textContent === 'Evolução e substituição');
    lifecycle.open = true;
    if (growth.scrollWidth > growth.clientWidth + 1) throw Error('Desenvolvimento do Herói tem rolagem horizontal');
  });
  await screenshot('desenvolvimento-heroi-mobile.png');
  await size(1440,1000);
  await evaluate(() => {
    const growth = document.querySelector('.mist-growth-dialog');
    for (let mark = 0; mark < 3; mark++) press(growth,'Marcar Melhoria');
  });
  assert.equal(await evaluate(() => [...document.querySelectorAll('.mist-growth-progress dt')]
    .find(label => label.textContent === 'Progressos disponíveis').nextElementSibling.textContent), '1');
  await evaluate(() => press(document.querySelector('.mist-growth-dialog'),'Fechar'));
  if (process.env.MIST_PREVIEWS) {
    const demo = await evaluate(() => {
      const rules = window.mistRules;
      const scene = rules.newScene('Átrio de treinamento');
      const kael = rules.addHero(scene, { fields: { nome: 'Kael Dravannis', tema_1_titulo: 'Artífice',
        tema_1_poder_1: 'Mecanismos arcanos', tema_1_poder_2: 'Precisão', tema_1_missao: 'Proteger os colegas' },
      checks: {}, virtues: ['aventura', 'origem', 'origem', 'origem'] }, 'Kael Dravannis');
      const soryan = rules.addHero(scene, { fields: { nome: 'Soryan Velmort', tema_1_titulo: 'Cirurgião da Névoa',
        tema_1_fraqueza_1: 'Vulnerável em combate próximo' }, checks: {} }, 'Soryan Velmort');
      rules.addHero(scene, { fields: { nome: 'Elenya Valtheris', tema_1_titulo: 'Criomancia',
        tema_1_poder_1: 'Gelo dirigido' }, checks: {} }, 'Elenya Valtheris');
      const fight = { name: 'Autômato de treinamento', difficulty: 3, roles: ['Aggressor'],
        threats: [{ threat: 'Ergue o braço mecânico.', consequence: 'Golpe mecânico · ferido-3' }] };
      const tutor = { name: 'Lyandor Valtheris', difficulty: 0, roles: ['Watcher', 'Support'],
        threats: [{ threat: 'Observa a falha na defesa da equipe.', consequence: 'Pede uma explicação.' }] };
      for (const profile of [fight, tutor]) {
        rules.addChallenge(scene, window.mistEditors.normalizeChallenge({
          ...profile, version: 1, layers: {}, limits: [], tags: [],
        }), profile.name);
      }
      rules.createStoryTheme(scene, kael.id, { name: 'Torreta Arcana' });
      rules.createStoryTheme(scene, soryan.id, { name: 'Lacaio Suturado' });
      const reward = { type: 'object', id: rules.id(), name: 'Pedestal do átrio', conditions: [] };
      scene.elements.push(reward);
      rules.createStoryTheme(scene, reward.id, { name: 'Espada Glacial de Valtheris' });
      window.mistPlay.editFrame(scene).stakes = 'Concluir o treino antes que o autômato atravesse o átrio.';
      return rules.importScene(scene);
    });
    await writeFile(process.env.MIST_PREVIEWS + '/arcanuum-cena-demo.json', JSON.stringify(demo, null, 2));
  }
  console.log('OK condução: rolagem e histórico, preparação reutilizável e desenvolvimento na ficha');

  const errors=runtimeErrors.filter(error=>error.url==='about:srcdoc'||error.url?.includes('mist-table'));
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('Mesa de Jogo validada em '+(desktop?'Electron':'Chromium')+': biblioteca, instâncias, marcadores, transferências, tema, uso único, ficha protegida e recarga.');
  }
} finally {
  server?.close();
  await Promise.all(cleanups.map(cleanup => cleanup()));
}
