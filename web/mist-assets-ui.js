(() => {
  const assets = window.MistAssets;
  const dialog = document.createElement('dialog');
  dialog.className = 'mist-story-dialog mist-assets-dialog';
  dialog.setAttribute('aria-labelledby', 'mist-assets-title');
  dialog.innerHTML = `
    <header>
      <h2 id="mist-assets-title">Biblioteca de ilustrações</h2>
      <button type="button" id="mist-assets-close">Fechar</button>
    </header>
    <div class="mist-assets-tools">
      <label>Importar imagem <input type="file" accept="image/*"></label>
      <label>Pesquisar <input type="search" placeholder="Nome ou ficha"></label>
    </div>
    <p role="status"></p>
    <ul></ul>`;
  document.body.append(dialog);
  const upload = dialog.querySelector('[type=file]');
  const search = dialog.querySelector('[type=search]');
  const status = dialog.querySelector('[role=status]');
  const gallery = dialog.querySelector('ul');
  let entries = [];
  let previews = [];
  let session;
  let revision = 0;

  function releasePreviews() {
    for (const preview of previews) URL.revokeObjectURL(preview);
    previews = [];
  }

  function render() {
    releasePreviews();
    gallery.replaceChildren();
    const term = search.value.trim().toLocaleLowerCase('pt-BR');
    for (const asset of entries) {
      if (![asset.name, ...asset.usedIn].some(name => name.toLocaleLowerCase('pt-BR').includes(term))) continue;
      const row = document.createElement('li');
      const preview = document.createElement('img');
      preview.alt = '';
      preview.loading = 'lazy';
      preview.src = URL.createObjectURL(asset.blob);
      previews.push(preview.src);
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = asset.name;
      const metadata = document.createElement('p');
      const bytes = new Intl.NumberFormat('pt-BR', { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 1 })
        .format(asset.bytes / 1000);
      metadata.textContent = [asset.width && asset.height ? asset.width + ' × ' + asset.height + ' px' : '', bytes]
        .filter(Boolean).join(' · ');
      const uses = document.createElement('p');
      uses.textContent = asset.usedIn.length ? 'Usada em ' + asset.usedIn.join(', ') : 'Disponível para reutilizar';
      details.append(name, metadata, uses);
      row.append(preview, details);
      if (session?.select) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Usar imagem';
        button.setAttribute('aria-label', 'Usar imagem ' + asset.name);
        button.onclick = async () => {
          const current = session;
          button.disabled = true;
          try {
            const image = await assets.toDataUrl(asset.blob);
            if (current === session && dialog.open) {
              current.resolve(image);
              dialog.close();
            }
          } catch {
            status.textContent = 'Não foi possível abrir a imagem.';
          } finally { button.disabled = false; }
        };
        row.append(button);
      }
      gallery.append(row);
    }
    status.textContent = gallery.children.length ? '' : 'Nenhuma ilustração encontrada.';
  }

  async function refresh() {
    const version = ++revision;
    const owner = window.sheetAccount?.assetOwner() || '';
    status.textContent = 'Carregando ilustrações…';
    try {
      const records = await Promise.all([
        ...['herois', 'agressores'].map(kind =>
          document.getElementById(kind)?.contentWindow.sheetLibrary?.artRecords() ?? []),
        window.mistTable?.artRecords(owner) ?? [],
        window.sheetAccount?.artRecords(owner) ?? [],
      ]);
      const results = await assets.library(owner ? ['', owner] : [''], records.flat());
      if (version !== revision || !dialog.open) return;
      entries = results;
      render();
    } catch {
      if (version === revision && dialog.open) status.textContent = 'Não foi possível acessar as ilustrações deste dispositivo.';
    }
  }

  function open(owner = window.sheetAccount?.assetOwner() || '', select = false, resolve = () => {}) {
    if (dialog.open) { resolve(null); return; }
    session = { owner, select, resolve };
    search.value = '';
    upload.value = '';
    dialog.showModal();
    void refresh();
  }

  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    session?.resolve(null);
    session = null;
    entries = [];
    releasePreviews();
    gallery.replaceChildren();
  });
  document.addEventListener('game-accountchange', () => { if (dialog.open) dialog.close(); });
  search.oninput = render;
  upload.onchange = async () => {
    const file = upload.files[0];
    if (!file) return;
    const current = session;
    upload.disabled = true;
    try {
      await assets.importFile(file, current.owner);
      if (current === session) await refresh();
    } catch (error) {
      if (current === session) status.textContent = error.message;
    } finally {
      upload.value = '';
      upload.disabled = false;
    }
  };

  window.MistAssetLibrary = Object.freeze({
    open: () => open(),
    choose: owner => new Promise(resolve => open(owner, true, resolve)),
  });
})();
