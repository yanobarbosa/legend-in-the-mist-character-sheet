# Legend in the Mist · Editor de Fichas

Editor em português para fichas de Heróis e Agressores. Cada aba mantém seu editor aberto, preservando a ficha e a posição de rolagem ao alternar entre elas.

Os dois editores têm modos de edição e de jogo, biblioteca local em IndexedDB, importação e exportação JSON e impressão ou PDF pelo navegador. A biblioteca é vinculada à origem e ao armazenamento do navegador. Para levar uma ficha do HTML local para o site, exporte pelo botão **Salvar JSON** e importe pelo botão **Abrir JSON**.

Em telas estreitas, alterne entre **Ficha** e **Controles** durante a edição. No modo de jogo, a ficha ocupa a área disponível e as barras e painéis ficam ocultos. Use **Esc** ou **Sair do jogo** para voltar à edição.

## Sincronização de fichas

Abra um Herói ou Agressor da biblioteca local, acesse **Campanhas e personagens** e use **Adicionar ficha atual à sincronização**. A conta mantém a ficha como JSON no Firestore depois do primeiro envio. Ao abrir uma ficha da conta e editá-la, o app guarda as mudanças no dispositivo como pendências. O navegador guarda pendências por conta em IndexedDB.

Em **Sincronização pendente**, use **Comparar versões** para ver os campos diferentes entre a nuvem e o dispositivo. **Manter versão local** publica as mudanças. **Manter versão da nuvem** descarta a pendência e restaura a ficha publicada. Se a versão remota mudar durante a revisão, o app atualiza a comparação. Para uma ficha inédita, a comparação indica que ela ainda não existe na nuvem.

O narrador, os jogadores e os visitantes com link veem a última versão publicada que têm permissão para ler. Agressor sincronizado é visível apenas para seu dono. Comparar e confirmar uma sincronização exige conexão.

## Campanhas e personagens

Use **Campanhas e personagens** para entrar com Google ou com e-mail e senha, salvar Heróis na nuvem e criar uma campanha. Quem cria a campanha é seu narrador e pode gerar um link de convite por jogador. Cada convite dura sete dias e pode ser aceito uma vez. O convidado entra na conta e escolhe um personagem salvo na nuvem ou cria um Herói para a campanha.

Cada jogador vincula um Herói por campanha e cada Herói pode participar de uma campanha por vez. Use **Sair da campanha** para liberar o personagem. O dono edita a ficha. O narrador pode visualizar todas as fichas vinculadas à sua campanha, inclusive as privadas.

| Visibilidade | Quem pode ler além do dono |
| --- | --- |
| Privada | O narrador da campanha à qual o personagem está vinculado |
| Pública | Qualquer usuário conectado ao app |
| Jogadores da mesma campanha | Narrador e jogadores da campanha |
| Qualquer pessoa com o link | Quem possui o link, inclusive visitantes sem conta, e o narrador da campanha |

Sincronizar a mudança de **Qualquer pessoa com o link** para outro modo revoga o link. Para salvar na nuvem, o nome da ficha deve ter até 100 caracteres e os dados, incluindo imagens incorporadas, devem ocupar até 900 KB.

## Arquivos

- `Editor_Legend_in_the_Mist_Unificado.html` é a fonte e também funciona como HTML autônomo. Os dois editores e seus recursos visuais embutidos são carregados em iframes.
- `scripts/build.mjs` gera `dist/index.html` a partir do original, acrescentando apenas a configuração externa da PWA. Os documentos embutidos são copiados integralmente.
- `web/` contém o manifesto, o ícone de instalação e o service worker. O cache versionado guarda o app para reabertura offline depois do primeiro acesso. Imagens vinculadas por URL externa dependem da disponibilidade da origem.
- `firebase.json` configura Hosting, login por e-mail e Firestore. `firestore.rules` aplica as permissões das fichas e campanhas, inclusive a restrição de escrita ao dono.

## Rodar localmente

Com Node.js, Java e a CLI do Firebase:

```bash
node scripts/build.mjs
firebase emulators:start --only auth,firestore,hosting --project demo-legend-in-the-mist
```

Abra [http://127.0.0.1:5000](http://127.0.0.1:5000).

Com os emuladores ativos, rode `node scripts/check-rules.mjs` para verificar as permissões usando quatro contas fictícias.

## Publicar

O destino configurado é o projeto Firebase `legend-mist-fichas`, com o Firestore padrão na região `nam5`. O login por e-mail e o provedor Google estão ativos no Firebase Authentication. O editor está disponível em [legend-mist-fichas.web.app](https://legend-mist-fichas.web.app).

```bash
firebase deploy --only firestore,hosting --project legend-mist-fichas
```

O Firebase executa o build antes de publicar e informa a URL HTTPS ao concluir.

## Aplicativo desktop

O aplicativo desktop abre em janela própria e usa a mesma versão do editor publicada no Firebase. O primeiro acesso exige conexão. Depois de carregar o editor, as funções locais podem ser usadas offline com o cache do aplicativo. Os dados locais do desktop ficam em um perfil próprio. Use a sincronização da conta ou transfira fichas locais por JSON para levá-las entre o navegador e o desktop.

Os instaladores de 64 bits são gerados em `desktop/release/`.

- **Windows:** abra `Legend-in-the-Mist-Setup-1.1.0-x64.exe` e siga o instalador. O executável é distribuído sem assinatura digital.
- **Arch e CachyOS:** instale com `sudo pacman -U desktop/release/legend-in-the-mist-1.1.0-x86_64.pkg.tar.zst`.
- **Debian e Ubuntu:** instale com `sudo apt install ./desktop/release/legend-in-the-mist-1.1.0-amd64.deb`.

O botão **Entrar com Google** exige o desktop 1.1.0 ou mais recente. A autenticação abre no navegador padrão e retorna ao aplicativo após o login.

Para abrir um convite ou uma ficha compartilhada no aplicativo, copie o link e use **Arquivo → Abrir link copiado**.

Para reproduzir os instaladores com Node.js 22.12 ou superior:

```bash
npm --prefix desktop ci
npm --prefix desktop run pack:linux
npm --prefix desktop run pack:windows
```

Em desenvolvimento, execute `npm --prefix desktop start` após instalar as dependências.

## Instalação pelo navegador

No Android, abra a URL publicada no Chrome e use **Instalar**. No iPhone ou iPad, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. A versão de navegador também pode ser instalada como PWA pelo Chrome ou Edge no desktop.
