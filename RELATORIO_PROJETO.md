# Estado do projeto Legend in the Mist

Relatório de referência para continuar o desenvolvimento com o ChatGPT. Retrata a versão **1.6.0**, de **13 de dezembro de 2026**. O aplicativo é um editor de fichas de RPG em português do Brasil, com Biblioteca, campanhas e Mesa de Jogo. Navegador, Electron e PWA compartilham a mesma interface. A edição de fichas e a Mesa local funcionam com armazenamento no dispositivo. A Mesa compartilhada, as contas e as fichas publicadas usam Firebase.

## Builds e publicações

| Onde | Estado verificado |
| --- | --- |
| [Produção no Firebase](https://legend-mist-fichas.web.app/) | A versão **1.6.0** abre na Biblioteca e permite salvar o enquadramento e o retrato opcional das Cartas de Herói. Os 33 arquivos publicados conferem com o build validado. |
| Build local com Firebase emulado | O projeto fictício `demo-legend-in-the-mist` contém a mesma configuração de regras e serve aos testes com contas isoladas. |
| [Canal de testes do Firebase](https://legend-mist-fichas--interface-s9z151gk.web.app/) | Recebeu a galeria da Biblioteca e o retrato opcional antes da publicação em produção. |
| [Release no GitHub](https://github.com/yanobarbosa/legend-in-the-mist-character-sheet/releases/tag/v1.6.0) | A tag `v1.6.0` identifica a revisão dos instaladores para Windows, Arch, CachyOS, Debian e Ubuntu. |

O desktop é um aplicativo Electron instalável, com janela e ícone próprios. O executável abre a produção por padrão e aceita o argumento `--preview-url=...` para o canal de testes autorizado. O canal usa um perfil desktop separado. Os instaladores x64 da revisão `1.6.0` ficam em `desktop/release/`.

- Windows usa `Legend-in-the-Mist-Setup-1.6.0-x64.exe`, distribuído sem assinatura digital.
- Arch e CachyOS usam `legend-in-the-mist-1.6.0-x86_64.pkg.tar.zst`. O pacote atualiza a versão anterior ao instalar com `pacman -U`.
- Debian e Ubuntu usam `legend-in-the-mist-1.6.0-amd64.deb`.

O navegador e o Electron usam a mesma tipografia na navegação, nos editores, na Mesa e nos diálogos da Mochila, de Tema de História e de Desenvolvimento do Herói. Os diálogos usam campos escuros, botões padronizados e ações no rodapé. O Desenvolvimento do Herói apresenta os quatro contadores em uma grade. **Alt+Shift+O** abre a caixa **Abrir link** nos dois. O botão **Atualizar app** aparece quando o cache já preparou uma revisão nova. A atualização aguarda a gravação de rascunhos locais, pendências da conta e alterações da Mesa. Se houver outras abas abertas no mesmo perfil, o app pede para fechá-las antes de trocar a versão. Ao voltar à conexão depois de abrir o app offline, o módulo de campanhas inicializa o Firebase.

No celular, o aplicativo é uma PWA instalável pelo navegador. O manifesto e o ícone também servem à instalação web no desktop. O repositório atual não tem um alvo de build de APK, iOS nativo ou instalador Electron para macOS.

## Consolidação de gerenciamento e condução

| Etapa | Entregas na versão 1.3.0 | Limitações e trabalho restante |
| --- | --- | --- |
| 1. Ilustrações | Biblioteca com miniatura, nome, dimensões, bytes e vínculos de uso; reaproveitamento em Heróis, Desafios e Temas de História; deduplicação por SHA-256. | Recursos incorporados continuam no JSON publicado, com limite de 900 KB por ficha. Endereços externos dependem da origem. |
| 2. Sessões | Sessões por campanha, permissões no Firestore, revisões transacionais, arquivo temporário da cena no dispositivo, revogação por saída ou remoção do jogador e comparação de propostas na ficha pessoal. | A cena privada compartilha um documento de até 900 KB. A revisão cobre Condições, rótulos independentes e alterações de desenvolvimento. Projetar todas as transferências de Temas de História de uma campanha exige um passo adicional. |
| 3. Narradora e jogadores | Áreas Heróis, Cena e Desafios, ganchos narrativos, filtro por papel, informações reveladas e vista do jogador com ficha, propostas e estado enviado para revisão. | A densidade e a largura dos painéis seguem o layout responsivo. A Narradora seleciona manualmente o conteúdo que os jogadores recebem. |
| 4. Ameaças | Fases do ciclo narrativo, holofote livre, Ameaças improvisadas ou provenientes de uma carta, alvos, prévia de Efeitos, resolução e Reação opcional. | O anúncio público exige a revelação explícita. |
| 5. Ações | Cálculo compartilhado de Poder, quatro modalidades, seleção de rótulos e Condições, Virtudes, dados digitais e físicos, dupla de uns e de seis. | As propostas do jogador não alteram o estado da Narradora antes de revisão. Forçar a Sorte e as exceções específicas de Progressos ou Quintessências permanecem manuais. |
| 6. Efeitos e Reações | Orçamento separado do total da rolagem, validação e confirmação de gastos, aplicação/redução de Condições, aviso de Limite associado e redução de Efeitos iminentes. | A Narradora associa a Condição ao Limite aplicável e define o desfecho. |
| 7. Desenvolvimento | Assistente opcional, Melhoria e Progresso pendente, opções de Progresso, Temas nascentes, evolução, substituição, Promessa e Realizações. | Progressos Especiais são cadastrados manualmente. Expansão por substituição de outro Tema e renovação de Progressos Especiais ainda exigem edição manual e validação. |
| 8. Comitiva e descanso | Tema da Comitiva reutilizável por campanha ou grupo local, publicação escolhida pela Narradora, poder de uso único, Fraquezas, recuperação do grupo, atividades de Acampamento e Estadia. | A Estadia concede Progresso ao Refletir. As demais regras específicas de Estadia continuam manuais. |
| 9. Histórico | Linha do tempo da cena, filtros por texto e tipo, anotações, revelação explícita por evento, resumo editável em JSON e impressão e reversão condicionada aos registros atuais para Efeitos compatíveis. | A cobertura do histórico se concentra nas operações dos novos assistentes. Declarações compartilhadas têm lista própria. |
| 10. Preparação | Modelos locais por aventura e capítulo, campos narrativos e segredos, importação e exportação em pacote JSON, criação de instâncias e impressão pública da introdução e do que está em jogo. | A biblioteca de preparação fica no dispositivo da Narradora. A impressão dessa biblioteca cobre a introdução por cena. |

### Migração, permissões e infraestrutura

- **Ilustrações.** Ao salvar, as imagens PNG, JPEG, WebP e GIF incorporadas são convertidas em referências do IndexedDB. Abrir e exportar recompõe o JSON portável. Registros antigos continuam legíveis e são convertidos ao serem gravados. A migração é idempotente e mantém as configurações das camadas. Os Blobs gravados são preservados mesmo se deixarem de aparecer em uma ficha.
- **Mesa.** O formato de cena existente continua na versão 1. A extensão `narrative` guarda fase, holofote, Ameaças, histórico e dados complementares. Cenas preparadas possuem identificador novo ao serem iniciadas. Fichas de Herói mantêm a composição e recebem uma extensão opcional `development`.
- **Sessões.** Metadados, cena privada, revelações públicas, revelações por destinatário, declarações e revisões de ficha têm documentos separados. As regras verificam campanha, papel e propriedade. A Narradora pode propor uma alteração ao estado permanente, e somente o dono pode publicar sua ficha.
- **Custos.** A solução usa Authentication, Firestore e Hosting existentes. O Cloud Storage exige faturamento Blaze e ficou fora deste build. As sessões acrescentam leituras e gravações de Firestore, inclusive pelas assinaturas de atualização. [Requisitos do Cloud Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

### Arquivos desta entrega

| Módulos | Responsabilidade |
| --- | --- |
| `mist-assets.js`, `mist-assets-ui.js`, `sheet-drafts.js`, `mist-controls.js` e o HTML unificado | Recursos binários, seletor de imagens, conversão de registros locais e integração nos editores. |
| `mist-session-store.js`, `mist-sessions-ui.js`, `mist-review.js`, `campaigns.js`, `campaign-store.js`, `firestore.rules` e `firestore.indexes.json` | Sessões, concorrência e retomada, participantes, revelações, declarações e propostas para o proprietário. |
| `mist-table.js`, `mist-play.js`, `mist-play-ui.js`, `mist-rules.js`, `mist-growth.js`, `mist-growth-ui.js` | Integração com a Mesa, cálculo, rolagens, Efeitos, ameaças e desenvolvimento. |
| `mist-expedition.js`, `mist-preparation.js` e `mist-campaign-tools.js` | Acampamentos e Estadias, Comitiva e preparação de aventuras. |
| `mist-table.css`, `campaigns.css`, `web/sw.js` e `scripts/build.mjs` | Estilos, compartilhamento entre plataformas e novo conjunto de arquivos no cache offline. |
| `scripts/check-rules.mjs`, `scripts/check-table.mjs`, `scripts/check-sessions.mjs`, `scripts/check-parity.mjs` e `scripts/mist-play.test.mjs` | Testes de permissões, dois clientes, cenários mecânicos e paridade do navegador e do Electron. |

### Referências das regras

O resumo oficial e as matérias da editora confirmam as mecânicas básicas de rótulos, Condições, Ações, Reações, desenvolvimento e Acampamento. A especificação desta entrega define os detalhes implementados. As páginas integrais das regras de Estadia, expansão de Tema, Forçar a Sorte e os catálogos de Progressos Especiais e Quintessências ainda precisam de validação antes de automatizar exceções. [Resumo oficial](https://cdn.shopify.com/s/files/1/2508/6356/files/Legend_in_the_Mist_RPG_-_How_to_Play_in_a_Nutshell.pdf?v=1753234735) · [Desenvolvimento](https://sonofoak.com/en-gb/blogs/news/how-to-play-legend-in-the-mist-episode-7-character-advancement) · [Acampamento](https://sonofoak.com/blogs/news/how-to-play-legend-in-the-mist-episode-8-camping)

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

### Cartas de Herói

**Carta de Herói** fica na barra da prévia, ao lado do zoom, e nas ações dos Heróis disponíveis na Mesa. A carta usa os dados da ficha. A frente traz nome, epíteto, ilustração, Temas, rótulos principais e resumo da Mochila. O verso mostra as Missões, as trilhas de Abandono, Melhoria e Marco e a Promessa.

Cada carta comporta até quatro Temas permanentes. Os Temas extras aparecem em cartas adicionais, selecionáveis na prévia. **Imprimir / PDF** organiza as frentes e os versos em páginas de 63 × 88 mm, na ordem de cada carta.

Na frente, **Ajustar imagens** oferece posição horizontal, posição vertical e escala independentes para a imagem de fundo e o recorte transparente. Os ajustes ficam salvos por camada na ficha e valem para as cartas do Herói na prévia, na Mesa e na impressão. **Usar ajustes da ficha** restaura a composição herdada da camada selecionada. Com **Quebra de moldura**, a sobreposição do recorte fica limitada a 47% da largura, dentro da carta e acima da Mochila. O nome, o epíteto e os textos dos Temas começam à direita desse limite.

A frente da carta aceita um retrato opcional à esquerda dos Temas. O jogador aplica o link direto da imagem em **URL do retrato**. O retrato tem enquadramento independente e pode ser removido. A opção **Temas compactos** reúne o nome do Tema, a cor e o símbolo da Virtude em um cabeçalho. Os rótulos de poder compartilham uma linha e as fraquezas ocupam uma linha separada, com ponto e vírgula entre os itens. **Salvar visual da carta** guarda a configuração usada na galeria da Biblioteca, na Mesa e no PDF.

### Cartas de Tema de História

As cartas aparecem na seção complementar abaixo da ficha principal. O usuário pode criá-las ali ou expandir um Rótulo de História da Mochila. O título referencia o rótulo original, preservando seu identificador e estado. O losango na Mochila abre a carta. Os demais rótulos ficam na própria carta.

Cada carta pode conter rótulos comuns e prejudiciais, descrição, proprietário, ilustração, Limites e um Cartão de Condições opcional. A arte pode vir de arquivo, URL ou da Biblioteca de ilustrações. Em **Editar tema → Ilustração**, a prévia permite arrastar por mouse ou toque e reflete os ajustes de posição, escala, rotação, opacidade, encaixe e recorte. **Restaurar ajustes** repõe a composição padrão e conserva a imagem selecionada. O tema salva a composição e a usa na ficha e na Mesa. As cartas usam pergaminho e tons de bronze e ocre, com altura variável e grade responsiva. Elas podem ser recolhidas, reordenadas, editadas e transferidas. O modo de jogo mantém as ações sobre rótulos e Condições e protege a edição estrutural pela ficha.

A Mesa mostra a carta completa e um resumo junto ao Herói. Uma ficha local vinculada à cena reflete as alterações do tema durante a sessão. **Salvar no dispositivo** incorpora os dados à biblioteca. **Exportar ficha da cena** gera um JSON com a projeção do Herói naquela cena. A Narradora também pode consultar os Temas publicados dos jogadores em leitura.

Transferir a carta inteira preserva seu título, os rótulos, a arte, as Condições e os identificadores. Se o título for riscado, queimado ou expirar, os rótulos associados ficam indisponíveis até que o usuário decida o que remover, preservar ou transferir. Características prejudiciais podem ser reintroduzidas enquanto o Tema existir. Os Temas de História não recebem as mecânicas de desenvolvimento dos Temas permanentes.

### Rótulos de História e Condições

O mesmo modelo de Rótulo de História serve à Mochila, à Mesa e aos demais proprietários da cena. Os registros podem guardar origem, descrição, expiração, uso único, natureza prejudicial, estado e vínculo com um tema. Eles podem ser agrupados, arrastados ou transferidos mantendo o identificador. A Mesa conserva registros riscados ou expirados em histórico visual quando aplicável.

A invocação útil vale **+1**, a prejudicial vale **−1** e a queima válida vale **+3**. A relevância é decidida por quem joga. Um rótulo de uso único fica fora da opção de queima. O Assistente de ações faz a rolagem, calcula o Poder e pede confirmação antes de aplicar os Efeitos.

Os Cartões de Condições reutilizam a regra dos seis marcadores. A aplicação começa na intensidade recebida e avança até a próxima casa livre se necessário. A redução desloca as marcas para a esquerda. O qualificador efetivo é a marca mais alta. Uma carta de Tema de História pode ter Condições próprias ou consultar o mesmo cartão de um Desafio correspondente na Mesa.

### Cartas de Desafio

- Modelos **Clássico** e **Ornamentado**, com identidades visuais distintas e composição em pergaminho. Há exemplos para carregar no editor.
- Uma ficha pode reunir várias cartas. Cartas vinculadas compartilham identidade, rótulos, Condições, Limites e progresso. Cartas independentes têm estado próprio. Cada carta conserva seus papéis, modelo, ilustração, características e ameaças. **Ver todas as cartas** mostra o conjunto. A linha de cada carta oferece **Remover**, com confirmação. Ao remover a última, o editor deixa uma carta em branco.
- Papéis disponíveis incluem Agressor, Ambiente, Protegido, Contagem Regressiva, Influência, Mistério, Obstáculo, Perseguidor, Presa, Sabotador, Suporte e Vigia. O editor permite ajustar dificuldade, epíteto, descrição, aspectos, Limites, progresso, ameaças, consequências e anotações.
- A arte tem camada de fundo e camada recortada, com posição, escala, rotação, opacidade e encaixe. No Clássico, uma única camada recortada atravessa apenas as bordas selecionadas em **Modo do recorte**. As opções são Topo, Esquerda, Direita, Base, Todos os lados e Nenhuma. A saída pela base termina antes das seções de texto. Com a quebra ativa, o recorte fica à frente da linha e do losango que separam o papel do Desafio das caveiras. O papel e as caveiras ficam à frente do recorte. O desvanecimento ativo também se aplica à parte inferior do recorte quando a base está fechada. A parte que atravessa o topo mantém a opacidade configurada.
- O modo de jogo oferece estados de sessão, Condições, progresso e recursos associados às características. Cada instância adicionada à Mesa começa do perfil inicial. Alterações de uma instância ficam nela e são compartilhadas pelas cartas vinculadas dessa instância.
- O campo **Cena, encontro ou aventura** ajuda a classificar e filtrar a biblioteca. É possível exportar ou imprimir grupos de cartas a partir do Desafio aberto, da cena ou dos resultados da biblioteca. JSONs de Agressores antigos são normalizados para o esquema de Desafio v2.

## Biblioteca, conta e publicação de fichas

A **Biblioteca** é a tela inicial do build atual. Ela reúne fichas deste dispositivo, fichas da conta e pendências, com seleção entre Heróis e Desafios. Heróis aparecem com a frente da Carta de Herói e a ação **Abrir ficha**. **Salvar visual da carta** guarda a composição do fundo e do recorte separadamente dos ajustes da ficha. A barra da ficha informa o estado e mostra a ação correspondente. **Excluir do dispositivo** pede confirmação para retirar uma ficha local. Se a ficha excluída estiver aberta, o editor a mantém como rascunho.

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

Na campanha, **Abrir Mesa** oferece à Narradora a modalidade local. Ela pode adicionar Heróis vinculados, ver a ficha publicada em leitura e manter Condições, rótulos e anotações. **Sessões compartilhadas** acrescenta a sala acessível aos integrantes da campanha. O resumo de cada Herói apresenta as cartas de Tema da ficha e permite consultar a ficha completa.

As cenas locais ficam em IndexedDB. Cenas locais de campanha são organizadas pela campanha e pela conta da Narradora. O JSON da cena leva as referências dos Heróis vinculados e o estado de sessão. Nas novas sessões compartilhadas, a projeção privada pode guardar alterações de desenvolvimento do Herói para revisão pelo dono. Importe cenas com vínculos pela Mesa da campanha correspondente.

## Impressão e PDFs

A impressão usa HTML e CSS para preservar texto selecionável. **Compatível** é o acabamento padrão e reduz a complexidade de efeitos decorativos para leitores de PDF. **Com texturas** preserva o acabamento decorado.

A ficha principal do Herói mantém suas proporções. As continuações e os Temas de História entram em páginas complementares. O painel **Temas de História no PDF** permite imprimir a ficha, incluir todas ou só algumas cartas, imprimir somente as cartas selecionadas e incluir seus Cartões de Condições. Desafios podem sair individualmente ou em grupo. A impressão da Mesa permite selecionar módulos e escolher entre o estado atual do Desafio e o perfil inicial.

## Arquitetura e arquivos

| Arquivo ou pasta | Responsabilidade |
| --- | --- |
| `Editor_Legend_in_the_Mist_Unificado.html` | Entrada e orquestração da interface. Contém os editores de Heróis e Desafios embutidos, montados em iframes, e a integração de prévia, Biblioteca, modo de jogo e impressão. |
| `web/mist-rules.js` | Modelo compartilhado de rótulos, Condições, Temas de História, cenas, proprietários e transferências. |
| `web/mist-controls.js` e `web/mist-table.css` | Cartas, formulários, Cartões de Condições e estilos usados nas várias vistas. |
| `web/mist-hero-card.js` e `web/mist-hero-card.css` | Projeção da ficha em Cartas de Herói, visualização das faces e impressão. |
| `web/mist-table.js` | Mesa, cenas, persistência local e projeções de Heróis e Desafios. |
| `web/campaigns.js`, `web/campaigns.html` e `web/campaign-store.js` | Conta, perfis, campanhas, convites, fichas publicadas, consultas e gravações no Firebase. |
| `web/sheet-drafts.js` e `web/sheet-diff.js` | IndexedDB para pendências por conta, associação de primeiro envio e comparação por campo entre versões. |
| `scripts/build.mjs` e `web/sw.js` | Geram `dist/`, montam a página do Firebase e versionam o cache da PWA. |
| `firebase.json`, `firestore.rules` e `firestore.indexes.json` | Hosting, regras de acesso e índices do Firestore. |
| `desktop/` | Processo Electron, integração do login Google e dos links, tela offline e geração de instaladores. |

O build web roda com Node.js e a CLI do Firebase. O npm é usado para as dependências e o empacotamento do Electron. O app local pode ser aberto com o HTML de entrada acompanhado da pasta `web/`. A conta e as campanhas entram no build hospedado. O navegador, o desktop e cada domínio de hospedagem têm armazenamento local próprio. Depois do primeiro carregamento, o cache permite reabrir as funções locais. Ilustrações por URL dependem da disponibilidade da origem.

Os JSONs de Herói preservam campos e marcadores e guardam a extensão `story` v1 para rótulos e Temas de História. Desafios usam o esquema v2. Cenas usam `legend-in-the-mist/scene` v1. Identificadores estáveis ligam os dados. Mochila, carta, resumo e exportação são vistas desses registros.

## Validação e reprodução

Na consolidação de 29 de novembro, foram executados o build, `git diff --check`, **19 testes unitários**, o teste da Mesa e o teste de sessões compartilhadas no Chromium, além das regras do Firestore no emulador. A campanha fictícia do Arcanuum usa quatro contas isoladas para Narradora, Kael, Soryan e Elenya. O fluxo valida convites, revelação seletiva, reconexão, rolagem física, cena privada e revisão da ficha. Os demais exemplos mecânicos do cenário estão nos testes de regras da Mesa. O teste de ilustrações e a regressão das fichas da primeira etapa passaram também no Electron para Linux, pelo canal de testes. As demais mudanças foram avaliadas no Chromium, inclusive a interface de jogador no viewport de 390 px.

A publicação de 1.3.0 repetiu a validação no Chromium e no Electron empacotado para Linux usando a URL de produção e dados fictícios locais. A conferência dos três instaladores x64 confirmou a versão e os arquivos internos do aplicativo. O pacote do Windows foi inspecionado como arquivo NSIS.

Na revisão 1.3.1, o roteiro de paridade passou no Chromium e no Electron para Linux. Ele verificou edição de fichas, Biblioteca, Mochila, Desafios, Mesa, preparação do documento de impressão, reabertura offline e atualização com rascunho. A validação inclui exclusão local, remoção de cartas, quebra de moldura do Clássico, diálogos de Tema de História e Desenvolvimento do Herói, e a prévia com arraste por toque e salvamento da composição dos Temas. As medidas e os estilos amostrados coincidiram em 1440 e 390 px. Os testes de campanhas e sessões passaram no Firebase emulado com navegador e Electron em papéis de Narradora e jogador. O instalador do Windows desta revisão foi gerado e inspecionado.

Na revisão 1.4.0, o roteiro de paridade cobre as duas faces da Carta de Herói, a abertura na Mesa, o verso em tela estreita e a composição com um quinto Tema. O documento de impressão foi conferido com duas cartas e quatro faces no formato de 63 × 88 mm.

Na revisão 1.4.1, o roteiro de paridade passou no Chromium e no Electron para Linux. A regressão do Clássico confere a quebra nas quatro direções e a ordem de sobreposição entre o recorte, o separador, o papel e as caveiras no editor e no modo de jogo. A impressão compatível também foi conferida.

Na revisão 1.5.0, o roteiro de paridade verifica as seis opções de recorte do Desafio Clássico, incluindo os cantos e a prévia em tela estreita. Uma captura do modo Topo verifica a cor do recorte acima da moldura, à frente do separador e no desvanecimento junto à base. Nas Cartas de Herói, a regressão confere a ordem das camadas, os ajustes independentes do fundo e do recorte, o salvamento, a restauração da composição herdada e a aplicação dos ajustes na Mesa e no PDF de 63 × 88 mm.

Os 19 testes unitários passaram na versão 1.5.0. O Electron empacotado para Linux passou no roteiro contra o Hosting de produção. A versão e o conteúdo dos três instaladores x64 foram conferidos, incluindo a integridade do arquivo NSIS do Windows.

Na revisão 1.6.0, a paridade no Chromium e no Electron cobre a Biblioteca como tela inicial, a criação e a abertura de fichas, os limites de sobreposição da carta e o enquadramento salvo mesmo após alterações na arte da ficha. A validação do retrato inclui importação, remoção, reutilização pela Biblioteca de ilustrações, persistência e exibição na galeria, na Mesa e no PDF. A abertura de uma carta da conta também passou no Firebase emulado.

A revisão 1.6.0 passou nos 19 testes unitários e no roteiro contra o Hosting de produção no Chromium e no Electron empacotado para Linux. A versão, a URL de produção e os arquivos internos dos três instaladores x64 foram conferidos.

A composição da ficha de Herói foi comparada com o build anterior. Foram conferidas as dimensões e as posições relativas dos painéis. A ficha PDF de Soryan Velmort e o conteúdo integral das páginas do livro citadas na especificação não estavam disponíveis no workspace para comparação direta. A referência de regras usada na implementação inclui o material público da editora. [Recursos da Son of Oak](https://sonofoak.com/pages/legend-in-the-mist) · [Rótulos e Condições](https://sonofoak.com/blogs/news/how-to-play-legend-in-the-mist-episode-3-tags-statuses)

```bash
node scripts/build.mjs
node --test scripts/mist-rules.test.mjs scripts/mist-play.test.mjs desktop/google-signin.test.cjs
node scripts/check-parity.mjs
firebase emulators:exec --only auth,firestore --project demo-legend-in-the-mist 'node scripts/check-rules.mjs'
MIST_CHECK_SESSIONS=1 firebase emulators:exec --only auth,firestore,hosting \
  --project demo-legend-in-the-mist 'node scripts/check-parity.mjs http://127.0.0.1:5000/'
```

Para abrir o build com login e Firestore emulados, use `firebase emulators:start --only auth,firestore,hosting --project demo-legend-in-the-mist` e abra `http://127.0.0.1:5000/`. Os emuladores requerem Java e a CLI do Firebase. A validação conjunta requer Chromium e as dependências do Electron. Ela compara controles, medidas, cores e tipografia em 1440 e 390 px. A variável `MIST_PREVIEWS` define a pasta para as capturas dos dois aplicativos. Os comandos de empacotamento desktop estão documentados no [README](README.md).

Para gerar os instaladores, use `npm --prefix desktop ci` e depois `npm --prefix desktop run pack:linux` ou `npm --prefix desktop run pack:windows`. O script do Windows prepara a distribuição Electron e a transforma em instalador NSIS.

O projeto Firebase chama-se `legend-mist-fichas`. Para um build de teste, use `firebase hosting:channel:deploy interface --project legend-mist-fichas --expires 14d`. Para promover apenas a interface para produção, use `firebase deploy --only hosting --project legend-mist-fichas`. Publique as regras e os índices do Firestore quando houver mudanças nessas configurações.

## Pontos para continuidade

- A publicação de fichas é manual e pertence ao autor. A Mesa local usa o dispositivo e a Mesa compartilhada guarda suas revisões no Firestore. A tabela de consolidação registra os fluxos que ainda precisam de desenvolvimento.
- O fluxo desktop confirmado usou Electron no Linux. Os artefatos Windows e Linux existem localmente. Android e iOS são atendidos pela PWA.
- Mudanças na interface e nas funções devem ser verificadas juntas no navegador e no Electron com `node scripts/check-parity.mjs`. Preserve a composição da ficha principal e a leitura de fichas, pendências e cenas antigas. Verifique mudanças nas permissões nos emuladores antes de publicar Firestore.
