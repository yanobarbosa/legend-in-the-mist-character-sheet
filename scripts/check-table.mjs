import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';

let server;
let url = process.argv[2];
if (!url) {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname.slice(1);
    const filename = pathname || 'index.html';
    if (!/^(?:[\w.-]+|icons\/[\w.-]+)$/.test(filename)) {
      response.writeHead(404).end();
      return;
    }
    const file = await readFile('dist/' + filename).catch(() => null);
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    const type = filename.endsWith('.html') ? 'text/html; charset=utf-8' :
      filename.endsWith('.js') ? 'text/javascript; charset=utf-8' :
      filename.endsWith('.css') ? 'text/css' : 'application/octet-stream';
    response.writeHead(200, {'Content-Type':type}).end(file);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  url = 'http://127.0.0.1:' + server.address().port + '/';
}
const profile = await mkdtemp('/tmp/lim-chromium-');
const desktop = process.env.MIST_DESKTOP;
const browser = spawn(desktop || process.env.MIST_BROWSER || 'chromium', [
  '--headless', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + profile,
  ...(desktop ? ['--preview-url=' + url] : []),
], { stdio: ['ignore', 'ignore', 'pipe'] });
let debugEndpoint;
browser.stderr.setEncoding('utf8');
browser.stderr.on('data', chunk => {
  const endpoint = chunk.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)/)?.[1];
  if (endpoint) debugEndpoint = endpoint;
});
let seq = 0;
let socket;
const pending = new Map();
const runtimeErrors = [];
const endTimer = setTimeout(() => browser.kill(), 55000);
async function connect() {
  const address = await until(() => debugEndpoint, 'A porta local de automação não abriu.');
  socket = new WebSocket(address);
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data);
    if (response.method === 'Runtime.exceptionThrown') runtimeErrors.push(response.params.exceptionDetails);
    pending.get(response.id)?.(response);
    pending.delete(response.id);
  });
  await once(socket, 'open');
}
function send(method, params = {}, sessionId) {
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
}
async function attach(targetId) {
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
async function until(task,label) {
  for(let i=0;i<60;i++) {
    const value=await task();
    if(value) return value;
    await wait(100);
  }
  throw Error(label);
}
try {
  await connect();
  const origin = new URL(url).origin;
  const {targetId}=desktop ? await until(async()=>{
    const {targetInfos}=await send('Target.getTargets');
    return targetInfos.find(target=>target.type==='page' && target.url.startsWith(origin));
  },'A janela desktop não conseguiu carregar o canal de teste.')
    : await send('Target.createTarget',{url:'about:blank'});
  const {call,evaluate}=await attach(targetId);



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
  if (process.env.MIST_CHECK_SESSIONS) {
    const { checkSessions } = await import('./check-sessions.mjs');
    const createGuest = async () => {
      const { browserContextId } = await send('Target.createBrowserContext');
      const { targetId: guestTarget } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const guest = await attach(guestTarget);
      await guest.call('Page.navigate', { url });
      return guest;
    };
    await checkSessions({ host: { call, evaluate }, createGuest, until, screenshot });
  } else {
  await evaluate(()=>{
    const hero=document.getElementById('herois').contentWindow;
    hero.sheetSnapshot.restore({
      version:1,
      fields:{ nome:'Soryan Velmort', titulo:'Estudante da Arcanuum', mochila_1:'Ferramentas de cirurgião',
        tema_1_titulo:'Suturado', tema_2_titulo:'Suturador', tema_3_titulo:'Meticuloso',
        tema_4_titulo:'Estudante da Arcanuum', condicao_1:'Ferido', condicao_2:'Cansado' },
      virtues:['origem','aventura','origem','origem'],
      checks:{ condicao_1_2:true, condicao_1_4:true, promessa_1:true },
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
    const model=win.sheetSnapshot.snapshot();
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
  await evaluate(()=>{
    const hero=item('hero');
    newTag(hero,'Ritual necromântico preparado');
    press(table,'Adicionar Desafio aberto');
    press(table,'Adicionar Desafio aberto');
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
  });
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
    const print=await attach(popup.targetId);
    await print.evaluate(async()=>{ await document.fonts.ready; });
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
  }
  console.log('OK PDF');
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
    const hero=document.getElementById('herois').contentWindow;
    hero.setPlayMode(true);
  });
  await until(()=>evaluate(()=>!document.getElementById('game-mist-table').hidden),'Modo de jogo não ofereceu acesso à Mesa');
  await evaluate(()=>document.getElementById('game-mist-table').click());
  assert.equal(await evaluate(()=>table.open),true);

  await evaluate(async () => {
    table.close();
    const frame = document.getElementById('herois');
    frame.contentWindow.setPlayMode(false);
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
  });
  await until(()=>evaluate(()=>document.getElementById('herois').contentDocument
    .getElementById('cutstatus').textContent==='Imagem incorporada'), 'Importação de ilustração no quadro não concluiu');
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
    for (let mark = 0; mark < 3; mark++) press(growth,'Marcar Melhoria');
  });
  assert.match(await evaluate(() => document.querySelector('.mist-growth-dialog').textContent), /Progressos disponíveis 1/);
  await screenshot('desenvolvimento-heroi.png');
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
  socket?.close();
  server?.close();
  clearTimeout(endTimer);
  if(browser.exitCode===null&&!browser.signalCode) {
    const closed=once(browser,'exit');
    browser.kill();
    await closed;
  }
  await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:100});
}
