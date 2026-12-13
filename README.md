# Legend in the Mist · Editor de Fichas

Editor em português para fichas de Heróis e Cartas de Desafio. Cada aba mantém seu editor aberto, preservando a ficha e a posição de rolagem ao alternar entre elas.

Os dois editores têm modos de edição e de jogo, biblioteca local em IndexedDB, importação e exportação JSON e impressão ou PDF pelo navegador. A barra da ficha mostra o estado do salvamento e a ação disponível. Para levar uma ficha do HTML local para o site, use **Exportar JSON** e **Importar JSON**.

**Nova ficha** abre um rascunho local separado. Alterações ainda não salvas de uma ficha local ficam na biblioteca com o sufixo **(rascunho)**. Alterações de uma ficha da conta ficam nas pendências de sincronização da ficha anterior.

Use **Ctrl+S** para salvar e **Ctrl+P** para imprimir no modo de edição, tanto no navegador quanto no desktop. No macOS, use **⌘** no lugar de **Ctrl**. Use **Abrir link** na barra do editor para colar um convite ou uma ficha compartilhada sem recarregar a ficha aberta.

A impressão de Heróis e Desafios usa o acabamento **Compatível** por padrão, com menos efeitos decorativos. Para manter as texturas, selecione **Com texturas** em **Acabamento do PDF**.

Em telas estreitas, alterne entre **Ficha** e **Controles** durante a edição. No modo de jogo, use **Abrir ficha** para adicionar fichas salvas do dispositivo ou da conta à mesa. As fichas ficam lado a lado em telas largas e empilhadas no celular. Use **Esc** ou **Sair do jogo** para voltar à edição.

Em **Heróis**, abra **Virtude dos Temas** nos controles da barra lateral. Use **Adicionar tema** para incluir temas além dos quatro espaços da ficha principal. Cada página extra comporta até oito cartas e entra no salvamento, no JSON e na impressão da ficha. Nesse mesmo painel, você pode mudar a virtude ou remover uma carta adicional.

Abra **Comitiva e mochila** nos controles de Heróis para adicionar itens, relacionamentos e quintessências. Na ficha principal, a Mochila tem 10 espaços à esquerda e os relacionamentos e quintessências ficam à direita. Os registros que excedem o espaço da primeira página continuam nas páginas adicionais. Os Rótulos de História antigos e os itens que ocupavam os espaços 11 a 20 da Mochila migram para a continuação com seus marcadores originais.

### Cartas de Tema de História

Use **Adicionar Tema de História** abaixo da ficha principal ou **Expandir para Tema de História** no menu de um rótulo da Mochila. O losango ao lado do rótulo abre a carta. O título usa o identificador do rótulo original. Rótulos adicionais, ilustração, Limites e Cartão de Condições ficam na carta.

Na Mesa, os resumos dos Heróis e as cartas completas consultam o estado da cena. Para transferir uma carta, adicione o novo portador à cena e use **Transferir tema**. A ficha local aberta recebe as alterações da cena. Use **Salvar no dispositivo** para incorporá-las à biblioteca ou **Exportar ficha da cena** para guardá-las em JSON. A Narradora pode consultar os Temas dos jogadores nas fichas publicadas, em leitura.

Ao riscar, queimar ou expirar o título, escolha o destino dos rótulos restantes. Em **Impressão**, use **Temas de História no PDF** para incluir as cartas complementares, escolher cartas individuais e incluir seus Cartões de Condições.

## Mesa de Jogo

Abra **Mesa de Jogo** para criar uma cena e adicionar Heróis e Desafios da biblioteca ou dos editores. Cada inclusão de um Desafio cria uma instância. Cartas vinculadas dentro dela consultam os mesmos registros. Em **Cena**, adicione ambientes, objetos, aliados, PNJs e outros elementos com seus próprios cartões de rótulos e condições.

Em **Campanhas e personagens**, o narrador encontra **Abrir Mesa** em cada campanha que narra. Use **Adicionar Heróis da campanha** para vincular participantes à cena. **Ver ficha do jogador** consulta a versão publicada em modo de leitura. O narrador acompanha as Condições e os Rótulos da sessão na própria Mesa.

Em **Abrir Mesa**, as cenas de campanha são guardadas neste dispositivo, por campanha e conta da Narradora. O JSON da cena inclui vínculos aos personagens. Importe esse arquivo pela Mesa da campanha correspondente. A consulta às fichas publicadas exige conexão e acesso à campanha.

Use **Ações do rótulo** para editar, transferir, expirar ou expandir um rótulo para um Tema de História. O tema também pode ser aberto pela Mochila. O contador rápido registra o Poder dos Rótulos de História invocados. O **Assistente de ações** calcula Poder com rótulos, Condições e Virtude, aceita dados físicos e digitais e apresenta os Efeitos para confirmação. A Narradora conduz as fases e o holofote em **Condução da cena** e controla o desfecho das Ameaças, inclusive as que oferecem Reação.

Na Mesa local, a cena salva automaticamente no dispositivo. **Exportar cena** gera um JSON com os elementos e seus vínculos. **Importar cena** permite manter uma cópia quando o identificador já existe. Para levar o estado de um Herói local à Biblioteca, use **Exportar ficha da cena** e importe o JSON no editor. **Imprimir / PDF** inclui módulos escolhidos e Cartões de Condições e alterna entre o estado atual e o perfil inicial de um Desafio.

**Histórico** registra as operações do assistente e aceita anotações. Gere um resumo editável ou reverta um Efeito quando os registros afetados ainda correspondem à revisão aplicada. **Preparação de aventuras** guarda modelos no dispositivo, aceita agrupamento por aventura e capítulo e permite abrir uma instância da cena sem alterar o modelo.

**Comitiva** guarda seu Tema e os recursos comuns para reutilização por campanha ou grupo local. Pela Mesa compartilhada, a Narradora pode publicar essa ficha para os integrantes. **Acampamento e Estadia** registram as atividades e recuperações escolhidas. No editor de Herói, **Desenvolvimento do Herói** auxilia nas Melhorias, nos Progressos e na transformação de Temas, preservando a edição manual da carta.

Na própria ficha de Herói, **Rótulos da mochila** abre a edição dos detalhes. Rótulos legados com propriedade ambígua ficam em **Propriedade a classificar** até serem atribuídos.

## Cartas de Herói

Na prévia da ficha, abra **Carta de Herói**. A frente resume a arte, os Temas, os rótulos e a Mochila. O verso mostra as Missões, as trilhas dos Temas e a Promessa. Heróis com mais de quatro Temas ganham cartas adicionais. A Mesa de Jogo também abre a carta dos Heróis disponíveis. **Imprimir / PDF** gera uma página de 63 × 88 mm por face.

Na frente da carta, **Adicionar recorte** abre os controles de ilustração da ficha para carregar um PNG ou WebP transparente. **Quebra de moldura** permite que o recorte se sobreponha aos painéis até 47% da largura, dentro da carta e acima da Mochila. O nome e os textos dos Temas ficam na área reservada à direita. A opção é salva com a ficha e vale na Mesa e na impressão de 63 × 88 mm.

Em **Ajustar imagens**, selecione o fundo ou o recorte e mude a posição **X**, **Y** e a **Escala (%)**. Clique em **Salvar visual da carta** para guardar o enquadramento usado na Biblioteca, na Mesa e na impressão. **Usar ajustes da ficha** restaura a composição herdada da camada selecionada.

Em **Ajustar imagens**, cole o link direto da foto ou do busto em **URL do retrato** e clique em **Aplicar link**. Selecione **Retrato** em **Camada** para ajustar o enquadramento, ou use **Remover retrato** para retirar a foto da composição.

Na frente da carta, **Temas compactos** usa o símbolo e a cor da Virtude no cabeçalho. Os rótulos ficam em uma linha e as fraquezas em outra, com ponto e vírgula entre os itens. Passe o cursor sobre uma linha abreviada para ler o conteúdo completo. Use **Salvar visual da carta** para guardar a configuração.

## Cartas de Desafio

Use a aba **Desafios** e o painel **Cartas do Desafio** para criar cartas vinculadas à mesma identidade ou cartas independentes. Cartas vinculadas compartilham Limites, rótulos, condições e progresso. Cada carta tem seus próprios papéis, modelo, arte, características e ameaças. Use **Ver todas as cartas** para visualizar o conjunto.

No Clássico, em **Arte e quebra de moldura**, use **Modo do recorte** para escolher **Topo**, **Esquerda**, **Direita**, **Base**, **Todos os lados** ou **Nenhuma**. Apenas o trecho do recorte transparente que cruzar as bordas escolhidas aparece fora do quadro. A imagem de fundo continua dentro da ilustração. Com o desvanecimento ativo, o recorte também se dissolve junto à base quando essa borda está fechada.

Use **Remover** na linha da carta e confirme. Ao remover a última, o editor deixa uma carta em branco no Desafio. Salve a ficha para guardar a alteração.

Preencha **Cena, encontro ou aventura** para localizar fichas da mesma sessão na biblioteca. **Exportar grupo em JSON** e **Imprimir / PDF** permitem escolher cartas da ficha aberta, da cena ou dos resultados da biblioteca. A impressão usa as dimensões configuradas em **Impressão e layout** e pode distribuir o conteúdo por várias páginas.

A importação abre automaticamente os JSONs anteriores de Agressores como Desafios no esquema v2. Salve a ficha para gravar o formato novo na biblioteca. Os campos de estado de jogo anteriores são mantidos.

## Biblioteca de ilustrações

Abra **Biblioteca → Biblioteca de ilustrações** para importar, pesquisar e consultar miniaturas, dimensões e fichas locais relacionadas. Nos controles de arte de um Herói, Desafio ou Tema de História, use **Usar ilustração da biblioteca** para reaproveitar uma imagem.

Em **Editar tema → Ilustração**, arraste a imagem na prévia para reposicioná-la. Os controles também ajustam escala, rotação, opacidade, encaixe e recorte. **Restaurar ajustes** repõe a composição inicial da imagem.

O armazenamento local usa Blobs e deduplica os arquivos pelo conteúdo. Fichas, rascunhos da conta e cenas usam referências internas quando gravados. A exportação JSON inclui os bytes das ilustrações incorporadas e os ajustes de composição. Links de imagem continuam dependendo da origem. Para publicar, o app recompõe o JSON com a arte e continua sujeito ao limite de 900 KB do app para fichas da conta.

## Sincronização de fichas

A **Biblioteca** é a tela inicial. A coleção de Heróis mostra a frente da Carta de Herói para cada ficha. Use **Abrir ficha** para editar ou selecione **Desafios** para ver a outra coleção. Os filtros permitem consultar fichas deste dispositivo, fichas da conta e pendências. Use **Salvar no dispositivo** para incluir um rascunho na Biblioteca ou atualizar uma ficha local que tenha **Alterações por salvar**.

Nas fichas salvas localmente, use **Excluir do dispositivo** e confirme pelo nome. Se a ficha estiver aberta, ela fica como rascunho. Uma eventual cópia na conta continua disponível.

Use **Enviar à nuvem** em uma ficha salva no dispositivo para criar a versão da conta. O primeiro envio pede uma confirmação. Depois, **Abrir versão da conta** recupera a ficha da conta a partir da cópia local. A biblioteca conserva a cópia deste dispositivo.

Ao editar uma ficha da conta, o app guarda as mudanças como **Sincronização pendente**. Use **Revisar e sincronizar** para comparar os campos que mudaram. **Enviar minhas alterações** publica a versão deste dispositivo. **Usar versão da nuvem** restaura a versão publicada após confirmação. Se a versão remota mudar durante a revisão, o app atualiza a comparação.

Para remover uma ficha publicada, abra **Biblioteca** e use **Excluir da nuvem** na ficha da sua conta. A exclusão revoga o link compartilhado e retira o personagem da campanha, se houver vínculo. As cópias e os rascunhos deste dispositivo continuam disponíveis. Você pode exportar o rascunho em JSON para reaproveitá-lo.

O narrador, os jogadores e os visitantes com link veem a última versão publicada que têm permissão para ler. Cada Desafio sincronizado é visível apenas para seu dono. Comparar e confirmar uma sincronização exige conexão.

## Campanhas e personagens

Use **Campanhas e personagens** para criar uma conta por e-mail, salvar Heróis na nuvem e criar uma campanha. Quem cria a campanha é seu narrador e pode gerar um link de convite por jogador. Cada convite dura sete dias e pode ser aceito uma vez. O convidado entra na conta e escolhe um personagem salvo na nuvem ou cria um Herói para a campanha.

Cada jogador vincula um Herói por campanha e cada Herói pode participar de uma campanha por vez. Use **Sair da campanha** para liberar o personagem. O dono edita a ficha. O narrador pode visualizar todas as fichas vinculadas à sua campanha, inclusive as privadas.

| Visibilidade | Quem pode ler além do dono |
| --- | --- |
| Privada | O narrador da campanha à qual o personagem está vinculado |
| Pública | Qualquer usuário conectado ao app |
| Jogadores da mesma campanha | Narrador e jogadores da campanha |
| Qualquer pessoa com o link | Quem possui o link, inclusive visitantes sem conta, e o narrador da campanha |

Sincronizar a mudança de **Qualquer pessoa com o link** para outro modo revoga o link. Para salvar na nuvem, o nome da ficha deve ter até 100 caracteres e os dados, incluindo imagens incorporadas, devem ocupar até 900 KB.

## Sessões compartilhadas

Em **Campanhas e personagens → Sessões compartilhadas**, a Narradora cria e encerra sessões, abre a Mesa da sessão e publica somente as informações escolhidas. Cada revelação pode ser para toda a campanha ou para um jogador específico. Os jogadores podem consultar a própria ficha, declarar ações e propor rolagens e gastos. Rolagens digitais são geradas no cliente, com a origem do resultado registrada.

Na Mesa compartilhada, **Enviar revisão ao jogador** disponibiliza para o proprietário uma proposta com Condições, rótulos independentes e mudanças de desenvolvimento. A revisão entra no fluxo normal de comparação da ficha. Publicar a ficha continua sendo uma ação do proprietário.

O estado privado da Narradora, as revelações e as declarações têm documentos e permissões próprios. Cenas compartilhadas usam revisões no Firestore e conservam uma cópia pendente no dispositivo se o envio falhar. Em conflito, exporte a revisão que deseja guardar ou use **Carregar versão compartilhada** para voltar à versão confirmada.

## Arquivos

- `Editor_Legend_in_the_Mist_Unificado.html` é a entrada do projeto. Os dois editores e seus recursos visuais embutidos são carregados em iframes. Mantenha a pasta `web/` junto do HTML para uso local.
- `scripts/build.mjs` gera `dist/index.html` a partir do original, acrescentando apenas a configuração externa da PWA. Os documentos embutidos são copiados integralmente.
- `web/` contém o manifesto, o ícone de instalação e o service worker. O cache versionado guarda o app para reabertura offline depois do primeiro acesso. Imagens vinculadas por URL externa dependem da disponibilidade da origem.
- `firebase.json` configura Hosting, login por e-mail e Firestore. `firestore.rules` aplica as permissões das fichas, campanhas e sessões. `firestore.indexes.json` inclui o índice de consultas de declarações por jogador.

## Rodar localmente

Com Node.js, Java e a CLI do Firebase:

```bash
node scripts/build.mjs
firebase emulators:start --only auth,firestore,hosting --project demo-legend-in-the-mist
```

Abra [http://127.0.0.1:5000](http://127.0.0.1:5000).

Com os emuladores ativos, rode `node scripts/check-rules.mjs` para verificar as permissões usando quatro contas fictícias.

Rode `node --test scripts/mist-rules.test.mjs scripts/mist-play.test.mjs desktop/google-signin.test.cjs` para testar as regras da Mesa, o desenvolvimento e o retorno do login Google no desktop.

### Validação conjunta do navegador e do desktop

As duas versões carregam a mesma interface. Antes de concluir uma mudança, rode `node scripts/check-parity.mjs` com Chromium e as dependências de `desktop/` instalados. O comando gera um build, executa os mesmos fluxos em perfis descartáveis e compara os controles e as medidas do layout em 1440 e 390 px. Também testa a reabertura offline e a atualização com edições em rascunho. Defina `MIST_PREVIEWS` para gravar as capturas de cada versão em pastas separadas.

Para testar campanhas e sessões, rode a mesma verificação com contas fictícias no projeto emulado.

```bash
node scripts/build.mjs
MIST_CHECK_SESSIONS=1 firebase emulators:exec --only auth,firestore,hosting \
  --project demo-legend-in-the-mist 'node scripts/check-parity.mjs http://127.0.0.1:5000/'
```

## Publicar

O destino configurado é o projeto Firebase `legend-mist-fichas`, com o Firestore padrão na região `nam5` e login por e-mail. O editor está disponível em [legend-mist-fichas.web.app](https://legend-mist-fichas.web.app).

```bash
firebase deploy --only firestore,hosting --project legend-mist-fichas
```

O Firebase executa o build antes de publicar e informa a URL HTTPS ao concluir.

Para validar a mesma interface no navegador e no desktop antes da publicação, use o canal `interface`.

```bash
firebase hosting:channel:deploy interface --project legend-mist-fichas --expires 14d
npm --prefix desktop start -- --preview-url=https://ENDERECO-RETORNADO.web.app/
```

No aplicativo instalado, passe o mesmo argumento `--preview-url=...` ao executável. Abra o mesmo endereço no navegador para conferir a mesma versão. O canal usa um perfil desktop separado. O Firestore e as contas pertencem ao mesmo projeto Firebase.

## Aplicativo desktop

O aplicativo desktop abre em janela própria e usa o mesmo editor, layout e fluxos do navegador. O primeiro acesso exige conexão. Depois de carregar o editor, as funções locais podem ser usadas offline com o cache do aplicativo. Em ambos, **Atualizar app** aparece quando há um build novo disponível e guarda os rascunhos antes de recarregar. Os dados locais do desktop ficam em um perfil próprio. Use a sincronização da conta ou transfira fichas locais por JSON para levá-las entre o navegador e o desktop.

Os instaladores de 64 bits são gerados em `desktop/release/`. Os exemplos abaixo usam a versão 1.6.0. As versões publicadas ficam na seção [Releases](https://github.com/yanobarbosa/legend-in-the-mist-character-sheet/releases).

- No **Windows**, abra `Legend-in-the-Mist-Setup-1.6.0-x64.exe` e siga o instalador. O executável é distribuído sem assinatura digital.
- No **Arch** e no **CachyOS**, instale com `sudo pacman -U desktop/release/legend-in-the-mist-1.6.0-x86_64.pkg.tar.zst`.
- No **Debian** e no **Ubuntu**, instale com `sudo apt install ./desktop/release/legend-in-the-mist-1.6.0-amd64.deb`.

O atalho **Alt+Shift+O** abre a caixa **Abrir link** no navegador e no desktop. No desktop, **Ctrl+Shift+O** também abre o link já copiado. Pressione **Alt** para exibir o menu nativo no Linux ou no Windows.

Para reproduzir os instaladores com Node.js 22.12 ou superior:

```bash
npm --prefix desktop ci
npm --prefix desktop run pack:linux
npm --prefix desktop run pack:windows
```

Em desenvolvimento, execute `npm --prefix desktop start` após instalar as dependências. Para abrir o Hosting emulado no Electron de desenvolvimento, use `npm --prefix desktop start -- --local-editor-url=http://127.0.0.1:5000/`.

## Instalação pelo navegador

No Android, abra a URL publicada no Chrome e use **Instalar**. No iPhone ou iPad, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. A versão de navegador também pode ser instalada como PWA pelo Chrome ou Edge no desktop.
