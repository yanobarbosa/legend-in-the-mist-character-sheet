# Estado do projeto Legend in the Mist

Relatório de referência para continuar o desenvolvimento com o ChatGPT. Retrata o código disponível em **28 de novembro de 2026**. O aplicativo é um editor de fichas de RPG em português do Brasil, com biblioteca, campanhas e uma Mesa de Jogo. Navegador e desktop usam a mesma interface e as mesmas regras de dados. A maior parte da edição funciona localmente. O Firebase cuida da conta, das fichas publicadas e dos vínculos de campanha.

## Builds e publicações

| Onde | Estado verificado |
| --- | --- |
| [Canal de testes do Firebase](https://legend-mist-fichas--interface-s9z151gk.web.app/) | Corresponde ao build local verificado. Inclui a Biblioteca unificada, a Mesa geral e por campanha e as Cartas de Tema de História. É um canal temporário. |
| [Produção no Firebase](https://legend-mist-fichas.web.app/) | Serve um build anterior. Já tem a impressão compatível e os editores de Heróis e Desafios. Os módulos atuais da Mesa, a Biblioteca unificada e a nova Carta de Tema de História estão no canal de testes. |
| [Repositório público no GitHub](https://github.com/yanobarbosa/legend-in-the-mist-character-sheet) | A branch padrão é `main`. Na verificação deste relatório, o GitHub servia um estado anterior ao da branch local. A branch local e o canal de testes são as referências para os recursos descritos. |

O desktop é um aplicativo Electron instalável, com janela e ícone próprios. O executável abre a produção por padrão e aceita o argumento `--preview-url=...` para o canal de testes autorizado. O canal usa um perfil desktop separado. O código e os pacotes desktop locais estão na versão `1.2.0`. Os instaladores x64 gerados ficam em `desktop/release/`.

- Windows usa `Legend-in-the-Mist-Setup-1.2.0-x64.exe`. O instalador local foi gerado sem assinatura digital.
- Arch e CachyOS usam `legend-in-the-mist-1.2.0-x86_64.pkg.tar.zst`.
- Debian e Ubuntu usam `legend-in-the-mist-1.2.0-amd64.deb`.

No celular, o aplicativo é uma PWA instalável pelo navegador. O manifesto e o ícone também servem à instalação web no desktop. O repositório atual não tem um alvo de build de APK, iOS nativo ou instalador Electron para macOS.

## Editores e modos de uso

Há abas separadas para **Heróis** e **Desafios**, com prévia em tempo real e controle de zoom. Cada editor permanece aberto ao alternar de aba. Em telas estreitas, **Ficha** e **Controles** alternam entre a prévia e a barra lateral. O modo de jogo recolhe os controles de edição e mantém acessíveis os comandos de acompanhamento da sessão.

Em modo de jogo, **Abrir ficha** permite mostrar mais de uma ficha, a partir da biblioteca do dispositivo ou da conta. As fichas aparecem lado a lado em telas largas e empilhadas em telas estreitas. **Esc** ou **Sair do jogo** retorna ao editor. A Mesa de Jogo tem seu próprio gerenciamento de cenas, além dessa abertura rápida de fichas.

A barra inclui importação e exportação JSON e **Imprimir / PDF**. **Ctrl+S** e **Ctrl+P** acionam salvamento e impressão durante a edição, com **⌘** no macOS. **Abrir link** aceita links de convite ou de ficha compartilhada. No desktop, **Ctrl+Shift+O** também abre um link copiado.

### Ficha de Herói

- Identificação com jogador, nome, epíteto, conceito e ilustração. A arte pode ser importada ou apontar para um endereço de imagem, com ajustes de composição.
- Ficha principal com Promessa, Mochila, Relacionamentos da Comitiva, Quintessências, Condições e Anotações.
- Quatro Cartas de Tema permanentes, com tipo, nome, virtude, Rótulos de Poder e Fraqueza, novos rótulos, Missão, Abandono, Melhoria, Marco e Progresso Especial. As virtudes disponíveis são Origem, Aventura e Grandeza.
- Temas permanentes adicionais em páginas de até oito cartas. O botão **Adicionar tema** fica com os controles de virtude na barra lateral. As páginas entram na ficha salva, no JSON e na impressão.
- A Mochila tem dez espaços na página principal. Os registros excedentes continuam em páginas complementares, junto às continuações de Relacionamentos e Quintessências quando necessário. Os itens antigos das posições 11 a 20 e os antigos Rótulos de História são migrados para a continuação, com seus marcadores. Registros legados ambíguos ficam disponíveis para classificação.
- Relacionamentos da Comitiva podem marcar uso único e renovação manual no acampamento pelo menu de contexto. O painel de Condições tem seis marcadores por linha e ações de aplicação e redução no menu de contexto.

### Cartas de Tema de História

As cartas aparecem na seção complementar abaixo da ficha principal. O usuário pode criá-las ali ou expandir um Rótulo de História da Mochila. O título referencia o rótulo original, preservando seu identificador e estado. O losango na Mochila abre a carta. Os demais rótulos ficam na própria carta.

Cada carta pode conter rótulos comuns e prejudiciais, descrição, proprietário, ilustração, Limites e um Cartão de Condições opcional. A arte pode vir de arquivo ou URL e aceita ajustes de posição, escala, rotação, opacidade e recorte. As cartas usam pergaminho e tons de bronze e ocre, com altura variável e grade responsiva. Elas podem ser recolhidas, reordenadas, editadas e transferidas. O modo de jogo mantém as ações sobre rótulos e Condições e protege a edição estrutural pela ficha.

A Mesa mostra a carta completa e um resumo junto ao Herói. Uma ficha local vinculada à cena reflete as alterações do tema durante a sessão. **Salvar no dispositivo** incorpora os dados à biblioteca. **Exportar ficha da cena** gera um JSON com a projeção do Herói naquela cena. A Narradora também pode consultar os Temas publicados dos jogadores em leitura.

Transferir a carta inteira preserva seu título, os rótulos, a arte, as Condições e os identificadores. Se o título for riscado, queimado ou expirar, os rótulos associados ficam indisponíveis até que o usuário decida o que remover, preservar ou transferir. Características prejudiciais podem ser reintroduzidas enquanto o Tema existir. Os Temas de História não recebem as mecânicas de desenvolvimento dos Temas permanentes.

### Rótulos de História e Condições

O mesmo modelo de Rótulo de História serve à Mochila, à Mesa e aos demais proprietários da cena. Os registros podem guardar origem, descrição, expiração, uso único, natureza prejudicial, estado e vínculo com um tema. Eles podem ser agrupados, arrastados ou transferidos mantendo o identificador. A Mesa conserva registros riscados ou expirados em histórico visual quando aplicável.

A ação na Mesa conta os rótulos escolhidos. A invocação útil vale **+1**, a prejudicial vale **−1** e a queima válida vale **+3**. A relevância é decidida por quem joga. Um rótulo de uso único é consumido na invocação e fica fora da opção de queima. Consumíveis aceitam uso parcial. A queima fica limitada a um rótulo pessoal por ação. O app registra o Poder dos rótulos selecionados, e a rolagem e a resolução narrativa acontecem fora dele.

Os Cartões de Condições reutilizam a regra dos seis marcadores. A aplicação começa na intensidade recebida e avança até a próxima casa livre se necessário. A redução desloca as marcas para a esquerda. O qualificador efetivo é a marca mais alta. Uma carta de Tema de História pode ter Condições próprias ou consultar o mesmo cartão de um Desafio correspondente na Mesa.

### Cartas de Desafio

- Modelos **Clássico** e **Ornamentado**, com identidades visuais distintas e composição em pergaminho. Há exemplos para carregar no editor.
- Uma ficha pode reunir várias cartas. Cartas vinculadas compartilham identidade, rótulos, Condições, Limites e progresso. Cartas independentes têm estado próprio. Cada carta conserva seus papéis, modelo, ilustração, características e ameaças. **Ver todas as cartas** mostra o conjunto.
- Papéis disponíveis incluem Agressor, Protegido, Contagem Regressiva, Influência, Mistério, Obstáculo, Perseguidor, Presa, Sabotador, Suporte e Vigia. O editor permite ajustar dificuldade, epíteto, descrição, aspectos, Limites, progresso, ameaças, consequências e anotações.
- A arte tem camada de fundo e camada recortada, com posição, escala, rotação, opacidade e encaixe. O modelo Clássico oferece desvanecimento. A camada recortada pode ultrapassar o quadro em direções escolhidas.
- O modo de jogo oferece estados de sessão, Condições, progresso e recursos associados às características. Cada instância adicionada à Mesa começa do perfil inicial. Alterações de uma instância ficam nela e são compartilhadas pelas cartas vinculadas dessa instância.
- O campo **Cena, encontro ou aventura** ajuda a classificar e filtrar a biblioteca. É possível exportar ou imprimir grupos de cartas a partir do Desafio aberto, da cena ou dos resultados da biblioteca. JSONs de Agressores antigos são normalizados para o esquema de Desafio v2.

## Biblioteca, conta e publicação de fichas

A **Biblioteca** reúne, para o tipo de ficha aberto, os registros deste dispositivo, os registros da conta e as pendências. A barra da ficha informa o estado e mostra a ação correspondente.

| Estado | Comportamento |
| --- | --- |
| Rascunho local | O editor guarda a recuperação no dispositivo. **Salvar no dispositivo** cria o registro na Biblioteca. |
| Alterações por salvar | A ficha local tem alterações em relação à cópia nomeada. **Salvar no dispositivo** atualiza essa cópia. |
| Salva neste dispositivo | A ficha está na biblioteca local. **Enviar à nuvem** cria a versão da conta após confirmação. A cópia local continua disponível. |
| Envio inicial pendente | O primeiro envio foi preparado neste dispositivo. Pode ser retomado quando houver conexão. |
| Sincronização pendente | A edição criou uma versão local da ficha da conta. **Revisar e sincronizar** abre a comparação. |
| Sincronizada na nuvem | O app concluiu a publicação da versão escolhida. |

**Enviar minhas alterações** publica a versão local revisada. **Usar versão da nuvem** restaura a cópia publicada após confirmação. Se uma revisão remota mudar durante a comparação, o app pede nova revisão. A associação entre o registro local e o primeiro envio evita criar duas fichas ao repetir a operação. **Nova ficha** abre um rascunho separado e preserva alterações da ficha anterior como rascunho ou pendência, conforme a origem.

Firebase Authentication oferece conta por e-mail e senha, redefinição de senha e Google. No navegador, o Google usa a janela de login. No Electron, a autenticação Google abre o navegador padrão e volta ao app por uma conexão local que valida a origem e o estado da tentativa. O Firebase guarda o JSON das fichas da conta no Firestore. O limite de publicação implementado é 100 caracteres no nome e até 900 KB no JSON da ficha, incluindo a arte incorporada.

## Campanhas, perfis e permissões

Quem cria uma campanha torna-se seu narrador. Um convite tem uso único e vale sete dias. O convidado entra na conta e vincula um Herói já publicado ou cria um durante a entrada. Cada jogador vincula um Herói por campanha. Cada Herói pode estar em uma campanha por vez. Sair da campanha libera o vínculo.

| Visibilidade do Herói | Quem lê além do dono |
| --- | --- |
| Privada | Narrador da campanha à qual o Herói está vinculado |
| Pública | Usuários autenticados do app |
| Jogadores da mesma campanha | Narrador e integrantes daquela campanha |
| Qualquer pessoa com o link | Pessoas com o link, inclusive sem conta, e o narrador da campanha |

O dono edita a ficha. O narrador consulta a última versão publicada das fichas vinculadas, inclusive privadas, em leitura. Desafios da conta são privados do dono. Mudar a visibilidade por link para outro modo e sincronizar a ficha revoga o link. As regras do Firestore aplicam as permissões de leitura, escrita e associação.

A lista de fichas públicas mostra o autor. O nome é clicável e abre um perfil com os Heróis públicos do usuário e as campanhas em que ele é jogador ou narrador. O usuário pode editar seu nome público em **Campanhas e personagens**.

## Mesa de Jogo e Visão da Narradora

A Mesa permite criar, nomear, guardar, recuperar, importar, exportar e imprimir cenas. Uma cena pode conter Heróis, Desafios, aliados, PNJs, objetos, construções, rituais, criaturas, ambientes, Temas de História, Cartões de Controle e anotações. Os módulos podem ser recolhidos, reordenados, arrastados ou removidos da cena. Retirar um módulo da cena preserva o registro da biblioteca.

Na campanha, somente o narrador recebe **Abrir Mesa**. Ele pode adicionar um ou todos os Heróis vinculados, ver a ficha publicada em leitura e manter Condições, rótulos e anotações da sessão. O resumo de cada Herói apresenta os Temas de História publicados com rótulos ativos, características prejudiciais e Condições, com acesso à carta completa.

As cenas ficam em IndexedDB neste dispositivo. Cenas de campanha são organizadas pela campanha e pela conta do narrador. O JSON da cena leva as referências aos Heróis vinculados e o estado da sessão, sem incorporar a ficha privada da conta. Importe uma cena com essas referências pela Mesa da mesma campanha. A consulta à ficha publicada depende de conexão e acesso vigente. Conflitos com um identificador de cena existente podem ser resolvidos importando uma cópia com outro identificador.

## Impressão e PDFs

A impressão usa HTML e CSS para preservar texto selecionável. **Compatível** é o acabamento padrão e reduz a complexidade de efeitos decorativos para leitores de PDF. **Com texturas** preserva o acabamento decorado.

A ficha principal do Herói mantém suas proporções. As continuações e os Temas de História entram em páginas complementares. O painel **Temas de História no PDF** permite imprimir a ficha, incluir todas ou só algumas cartas, imprimir somente as cartas selecionadas e incluir seus Cartões de Condições. Desafios podem sair individualmente ou em grupo. A impressão da Mesa permite selecionar módulos e escolher entre o estado atual do Desafio e o perfil inicial.

## Arquitetura e arquivos

| Arquivo ou pasta | Responsabilidade |
| --- | --- |
| `Editor_Legend_in_the_Mist_Unificado.html` | Entrada e orquestração da interface. Contém os editores de Heróis e Desafios embutidos, montados em iframes, e a integração de prévia, Biblioteca, modo de jogo e impressão. |
| `web/mist-rules.js` | Modelo compartilhado de rótulos, Condições, Temas de História, cenas, proprietários e transferências. |
| `web/mist-controls.js` e `web/mist-table.css` | Cartas, formulários, Cartões de Condições e estilos usados nas várias vistas. |
| `web/mist-table.js` | Mesa, cenas, persistência local e projeções de Heróis e Desafios. |
| `web/campaigns.js`, `web/campaigns.html` e `web/campaign-store.js` | Conta, perfis, campanhas, convites, fichas publicadas, consultas e gravações no Firebase. |
| `web/sheet-drafts.js` e `web/sheet-diff.js` | IndexedDB para pendências por conta, associação de primeiro envio e comparação por campo entre versões. |
| `scripts/build.mjs` e `web/sw.js` | Geram `dist/`, montam a página do Firebase e versionam o cache da PWA. |
| `firebase.json`, `firestore.rules` e `firestore.indexes.json` | Hosting, regras de acesso e índices do Firestore. |
| `desktop/` | Processo Electron, integração do login Google e dos links, tela offline e geração de instaladores. |

O build web roda com Node.js e a CLI do Firebase. O npm é usado para as dependências e o empacotamento do Electron. O app local pode ser aberto com o HTML de entrada acompanhado da pasta `web/`. A conta e as campanhas entram no build hospedado. O navegador, o desktop e cada domínio de hospedagem têm armazenamento local próprio. Depois do primeiro carregamento, o cache permite reabrir as funções locais. Ilustrações por URL dependem da disponibilidade da origem.

Os JSONs de Herói preservam campos e marcadores e guardam a extensão `story` v1 para rótulos e Temas de História. Desafios usam o esquema v2. Cenas usam `legend-in-the-mist/scene` v1. Identificadores estáveis ligam os dados. Mochila, carta, resumo e exportação são vistas desses registros.

## Validação e reprodução

Na revisão de 28 de novembro, passaram o build, `git diff --check`, os **13 testes unitários**, o teste da Mesa no Chromium e o teste de permissões do Firestore em emuladores com contas fictícias. As rodadas de implementação também validaram os fluxos da Narradora, primeiro envio e comparação de versões, troca de arquivos JSON entre Chromium e Electron no Linux e a geração de PDFs selecionáveis no Chromium. Os PDFs de teste foram conferidos no Ghostscript. A prévia de impressão no Electron foi verificada, e o fluxo de gravação pelo diálogo nativo ficou fora da validação automatizada.

A composição da ficha de Herói foi comparada com o build anterior. Foram conferidas as dimensões e as posições relativas dos painéis. A ficha PDF de Soryan Velmort e o conteúdo integral das páginas do livro citadas na especificação não estavam disponíveis no workspace para comparação direta. A referência de regras usada na implementação inclui o material público da editora. [Recursos da Son of Oak](https://sonofoak.com/pages/legend-in-the-mist) · [Rótulos e Condições](https://sonofoak.com/blogs/news/how-to-play-legend-in-the-mist-episode-3-tags-statuses)

```bash
node scripts/build.mjs
node --test scripts/mist-rules.test.mjs desktop/google-signin.test.cjs
node scripts/check-table.mjs
firebase emulators:exec --only auth,firestore --project demo-legend-in-the-mist 'node scripts/check-rules.mjs'
```

Para abrir o build com login e Firestore emulados, use `firebase emulators:start --only auth,firestore,hosting --project demo-legend-in-the-mist` e abra `http://127.0.0.1:5000/`. Os emuladores requerem Java e a CLI do Firebase. O teste visual requer Chromium. A variável `MIST_PREVIEWS` pode apontar para uma pasta existente onde o teste grava prévias. Os comandos de empacotamento desktop estão documentados no [README](README.md).

Para gerar os instaladores, use `npm --prefix desktop ci` e depois `npm --prefix desktop run pack:linux` ou `npm --prefix desktop run pack:windows`. O script do Windows prepara a distribuição Electron e a transforma em instalador NSIS.

O projeto Firebase chama-se `legend-mist-fichas`. Para um build de teste, use `firebase hosting:channel:deploy interface --project legend-mist-fichas --expires 14d`. Para promover apenas a interface para produção, use `firebase deploy --only hosting --project legend-mist-fichas`. Publique as regras e os índices do Firestore quando houver mudanças nessas configurações.

## Pontos para continuidade

- O build com a Mesa e as Cartas de Tema de História está publicado para teste. A produção e o GitHub têm conteúdo anterior. A promoção para produção e a atualização do repositório são operações distintas.
- A sincronização existente é a publicação manual de fichas. As cenas e suas alterações de sessão permanecem no dispositivo. A Narradora consulta fichas publicadas de outros jogadores em leitura.
- O fluxo desktop confirmado usou Electron no Linux. Os artefatos Windows e Linux existem localmente. Android e iOS são atendidos pela PWA.
- Mudanças na interface devem manter a composição da ficha principal e preservar a leitura de fichas, pendências e cenas antigas. Alterações nas permissões devem ser verificadas nos emuladores antes de publicar Firestore.
