(() => {
  const ui = window.mistControls;
  const growth = window.mistGrowth;
  const virtues = { origem:['Origem', '❧'], aventura:['Aventura', '⚔'], grandeza:['Grandeza', '✦'] };
  const text = value => typeof value === 'string' ? value.trim() : '';
  const artFields = { x:['X (px)', -1500, 1500, 0], y:['Y (px)', -1500, 1500, 0], scale:['Escala (%)', 1, 500, 100] };
  const artSource = layer => {
    const source = text(layer?.url);
    return /^https?:\/\/|^data:image\/[a-z0-9.+-]+;base64,/i.test(source) ? source : '';
  };
  const dialog = ui.node(document, 'dialog', '', 'mist-story-dialog mist-hero-card-dialog');
  dialog.setAttribute('aria-labelledby', 'mist-hero-card-heading');

  function project(data, fallbackName, fallbackArt) {
    const fields = data.fields || {};
    const checks = data.checks || {};
    const themes = growth.themes(data).filter(theme => Object.values(theme.fields || {}).some(text) ||
      Object.values(theme.checks || {}).some(Boolean) || growth.tags(theme).length);
    const pages = [];
    for (let index = 0; index < themes.length; index += 4) pages.push(themes.slice(index, index + 4));
    const backpack = Object.keys(fields).filter(key => /^mochila_\d+$/.test(key) && !checks[key + '_burn'])
      .sort((a, b) => +a.slice(8) - +b.slice(8)).map(key => text(fields[key]));
    const extraItems = data.supplement?.backpack;
    if (Array.isArray(extraItems)) {
      for (const item of extraItems) if (item && !item.burned) backpack.push(text(item.name));
    }
    return {
      name:text(fields.nome) || text(fallbackName) || 'Herói sem nome',
      epithet:text(fields.titulo), layers:{ bg:{ ...data.layers?.bg }, cut:{ ...data.layers?.cut }, portrait:{ ...data.layers?.portrait } },
      fallbackArt, backpack:backpack.filter(Boolean),
      hasCutout:Boolean(artSource(data.layers?.cut)), breakFrame:data.layers?.cut?.cardBreak === true,
      promise:[1,2,3,4,5].filter(index => checks['promessa_' + index]).length, pages:pages.length ? pages : [[]],
    };
  }

  function artPosition(layer) {
    const hasSource = Boolean(artSource(layer));
    return Object.fromEntries(Object.entries(artFields).map(([key, [, min, max, initial]]) => {
      const override = layer.cardTransform?.[key];
      const inherited = hasSource ? Number(layer[key]) : initial;
      if (Number.isFinite(override)) return [key, Math.max(min, Math.min(max, override))];
      return [key, Number.isFinite(inherited) && (key !== 'scale' || inherited !== 0) ? inherited : initial];
    }));
  }

  function artAppearance(layer, kind) {
    const transform = layer.cardTransform || {};
    const fit = transform.fit ?? layer.fit;
    const opacity = Number(transform.opacity ?? layer.opacity ?? 100);
    return {
      fit: ['cover', 'contain', 'fill'].includes(fit) ? fit : kind === 'cut' ? 'contain' : 'cover',
      opacity: Number.isFinite(opacity) ? Math.max(0, Math.min(100, opacity)) : 100,
      rotation: Number(transform.rotation ?? layer.rotation) || 0,
    };
  }

  function positionArt(image, layer, kind) {
    const { x, y, scale } = artPosition(layer);
    let rotation = 0;
    if (image.tagName === 'IMG') {
      const look = artAppearance(layer, kind);
      image.style.objectFit = look.fit;
      image.style.opacity = look.opacity / 100;
      rotation = look.rotation;
    }
    image.style.transform = `translate(${x / 7.92}cqw, ${y / 7.92}cqw) scale(${Math.max(.01, scale / 100)}) rotate(${rotation}deg)`;
  }

  function illustration(doc, hero, kind) {
    const layer = hero.layers[kind];
    const source = artSource(layer);
    const art = ui.node(doc, 'div', '', 'mist-hero-art mist-hero-art-' + kind);
    if (source) {
      const image = ui.node(doc, 'img');
      image.src = source;
      image.alt = '';
      positionArt(image, layer, kind);
      image.onerror = () => { image.hidden = true; };
      art.append(image);
    } else if (kind === 'bg' && hero.fallbackArt) {
      const image = ui.node(doc, 'div', '', 'mist-hero-art-default');
      image.style.backgroundImage = hero.fallbackArt;
      positionArt(image, layer, kind);
      art.append(image);
    }
    return art;
  }

  function artControls(hero, preview, { setArtTransform, setPortrait, assetOwner, draw, report }) {
    const panel = ui.node(document, 'details', '', 'mist-form-section mist-hero-card-art-editor');
    const select = ui.select(document, 'Camada da imagem', []);
    const layerField = ui.field(document, 'Camada', select);
    const fields = ui.node(document, 'div', '', 'mist-hero-card-art-values');
    const inputs = {};
    const apply = transform => {
      const kind = select.value;
      const layer = hero.layers[kind];
      if (transform) layer.cardTransform = transform;
      else delete layer.cardTransform;
      setArtTransform(kind, transform);
      const image = preview.querySelector('.mist-hero-art-' + kind)?.firstElementChild;
      if (image) positionArt(image, layer, kind);
      reset.disabled = !layer.cardTransform;
      report('');
    };
    const reset = ui.button(document, 'Usar ajustes da ficha', () => {
      apply(null);
      sync();
    });
    const sync = () => {
      const layer = hero.layers[select.value];
      layerField.hidden = fields.hidden = reset.hidden = !layer;
      if (!layer) return;
      const values = artPosition(layer);
      for (const [key, input] of Object.entries(inputs)) input.value = values[key];
      reset.disabled = !layer.cardTransform;
      reset.textContent = select.value === 'portrait' ? 'Restaurar enquadramento' : 'Usar ajustes da ficha';
    };
    function updateLayers(selected) {
      const choices = [];
      if (hero.fallbackArt || artSource(hero.layers.bg)) choices.push(['bg', 'Imagem de fundo']);
      if (hero.hasCutout) choices.push(['cut', 'Recorte transparente']);
      if (artSource(hero.layers.portrait)) choices.push(['portrait', 'Retrato']);
      select.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
      if (choices.some(([value]) => value === selected)) select.value = selected;
      sync();
    }
    for (const [key, [label, min, max]] of Object.entries(artFields)) {
      const input = ui.input(document, label);
      input.type = 'number';
      input.min = min;
      input.max = max;
      input.step = 'any';
      input.oninput = () => {
        if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
          apply({ ...hero.layers[select.value].cardTransform, [key]: input.valueAsNumber });
        }
      };
      input.onchange = sync;
      inputs[key] = input;
      fields.append(ui.field(document, label, input));
    }
    select.onchange = sync;
    panel.append(ui.node(document, 'summary', 'Ajustar imagens'), layerField, fields, reset);
    if (setPortrait) {
      const actions = ui.node(document, 'div', '', 'mist-controls mist-hero-card-portrait-tools');
      const file = ui.node(document, 'input');
      file.type = 'file';
      file.accept = 'image/*';
      file.hidden = true;
      file.setAttribute('aria-label', 'Arquivo do retrato');
      const upload = ui.button(document, '', () => file.click());
      const choose = ui.button(document, 'Retrato da biblioteca', () => change(() => window.MistAssetLibrary.choose(assetOwner)));
      const remove = ui.button(document, 'Remover retrato', () => updatePortrait(''));
      const updateButtons = () => {
        const hasPortrait = Boolean(artSource(hero.layers.portrait));
        upload.textContent = hasPortrait ? 'Trocar retrato' : 'Adicionar retrato';
        remove.hidden = !hasPortrait;
      };
      function updatePortrait(source) {
        hero.layers.portrait = source ? { ...hero.layers.portrait, url:source } : {};
        setPortrait(source ? hero.layers.portrait : null);
        updateButtons();
        updateLayers(source ? 'portrait' : select.value);
        draw();
        report(source ? 'Retrato pronto para salvar.' : 'Retrato removido da prévia.');
      }
      async function change(load) {
        for (const button of [upload, choose, remove]) button.disabled = true;
        report('');
        try {
          const source = await load();
          if (source && dialog.open && panel.isConnected) updatePortrait(source);
        } catch (error) {
          report(error.message || 'Não foi possível abrir o retrato.');
        } finally {
          for (const button of [upload, choose, remove]) button.disabled = false;
        }
      }
      file.onchange = () => {
        const selected = file.files[0];
        file.value = '';
        if (selected) void change(() => window.MistAssets.importFile(selected, assetOwner));
      };
      updateButtons();
      actions.append(upload, choose, remove, file);
      panel.append(actions);
    }
    updateLayers(hero.breakFrame && hero.hasCutout ? 'cut' : undefined);
    return panel;
  }

  function track(doc, name, count, max) {
    const row = ui.node(doc, 'span', '', 'mist-hero-track');
    row.setAttribute('aria-label', `${name} ${count} de ${max}`);
    row.append(ui.node(doc, 'span', name));
    const marks = ui.node(doc, 'span', '', 'mist-hero-marks');
    marks.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < max; index++) {
      const mark = ui.node(doc, 'i');
      mark.dataset.marked = String(index < count);
      marks.append(mark);
    }
    row.append(marks);
    return row;
  }

  function themePanel(doc, theme, back) {
    const panel = ui.node(doc, 'section', '', 'mist-hero-theme');
    panel.dataset.virtue = Object.hasOwn(virtues, theme.virtue) ? theme.virtue : 'origem';
    const [virtue, symbol] = virtues[panel.dataset.virtue];
    const sigil = ui.node(doc, 'span', symbol, 'mist-hero-sigil');
    sigil.title = virtue;
    sigil.setAttribute('aria-label', virtue);
    const tags = growth.tags(theme);
    const name = text(theme.fields?.titulo) || 'Tema sem nome';
    const title = ui.node(doc, 'h3', name);
    title.title = name;
    if (!back && tags.some(tag => tag.key === 'titulo' && tag.burned)) title.dataset.burned = 'true';
    panel.append(title, sigil);
    if (back) {
      const mission = ui.node(doc, 'p', text(theme.fields?.missao), 'mist-hero-mission');
      mission.title = mission.textContent;
      panel.append(mission);
      const tracks = ui.node(doc, 'div', '', 'mist-hero-tracks');
      for (const [key, label] of [['abandono','Abandono'], ['melhoria','Melhoria'], ['marco','Marco']]) {
        tracks.append(track(doc, label, growth.count({ checks:theme.checks || {} }, key), 3));
      }
      panel.append(tracks);
    } else {
      const powers = tags.filter(tag => !tag.weak && tag.key !== 'titulo');
      const weaknesses = tags.filter(tag => tag.weak);
      for (const tag of [...powers.slice(0, 2), ...weaknesses.slice(0, 1)]) {
        const label = ui.node(doc, 'p', tag.name, 'mist-hero-tag');
        label.dataset.weak = String(Boolean(tag.weak));
        label.dataset.burned = String(Boolean(tag.burned));
        label.title = tag.name;
        panel.append(label);
      }
      const remaining = powers.length + weaknesses.length - Math.min(powers.length, 2) - Math.min(weaknesses.length, 1);
      if (remaining) panel.append(ui.node(doc, 'small', `+${remaining} na ficha`, 'mist-hero-more'));
    }
    return panel;
  }

  function face(doc, hero, page, back) {
    const stage = ui.node(doc, 'div', '', 'mist-hero-card-stage');
    const card = ui.node(doc, 'article', '', 'mist-hero-card');
    const breakFrame = !back && hero.hasCutout && hero.breakFrame;
    card.dataset.side = back ? 'back' : 'front';
    card.toggleAttribute('data-break-frame', breakFrame);
    card.setAttribute('aria-label', `${hero.name}, ${back ? 'verso' : 'frente'}`);
    if (!back) {
      const cutout = illustration(doc, hero, 'cut');
      card.append(illustration(doc, hero, 'bg'));
      if (breakFrame) {
        const frame = ui.node(doc, 'div', '', 'mist-hero-art mist-hero-art-break');
        frame.append(cutout);
        card.append(frame);
      } else card.append(cutout);
      if (artSource(hero.layers.portrait)) card.append(illustration(doc, hero, 'portrait'));
    }
    const head = ui.node(doc, 'header', '', 'mist-hero-card-title');
    const name = ui.node(doc, 'h3', hero.name);
    name.title = hero.name;
    const subtitle = ui.node(doc, 'p', back ? 'Missões e evolução' : hero.epithet);
    subtitle.title = subtitle.textContent;
    head.append(name, subtitle);
    const stack = ui.node(doc, 'div', '', 'mist-hero-theme-stack');
    for (const theme of hero.pages[page]) stack.append(themePanel(doc, theme, back));
    const footer = ui.node(doc, 'footer', '', 'mist-hero-card-banner');
    if (back) footer.append(track(doc, 'Promessa', hero.promise, 5));
    else {
      const items = hero.backpack.slice(0, 2).join(' · ') || '—';
      const more = hero.backpack.length > 2 ? ` · +${hero.backpack.length - 2}` : '';
      const label = ui.node(doc, 'span', items + more);
      label.title = hero.backpack.join(' · ');
      footer.append(ui.node(doc, 'strong', 'Mochila'), label);
    }
    card.append(head, stack, footer);
    stage.append(card);
    return stage;
  }

  async function print(hero) {
    const popup = window.open('', '_blank', 'popup,width=520,height=720');
    if (!popup) { alert('Permita pop-ups para imprimir as cartas.'); return; }
    const doc = popup.document;
    doc.documentElement.lang = 'pt-BR';
    doc.title = `Cartas de Herói · ${hero.name}`;
    doc.body.className = 'mist-hero-print';
    const css = ui.node(doc, 'link');
    css.rel = 'stylesheet';
    css.href = document.getElementById('mist-hero-card-styles').href;
    const styles = new Promise(resolve => { css.onload = css.onerror = resolve; });
    doc.head.append(css);
    for (const [index] of hero.pages.entries()) doc.body.append(face(doc, hero, index, false), face(doc, hero, index, true));
    const loaded = Promise.allSettled([styles, ...Array.from(doc.images, image => image.decode())]);
    let timeout;
    await Promise.race([loaded, new Promise(resolve => { timeout = setTimeout(resolve, 6000); })]);
    clearTimeout(timeout);
    if (popup.closed) return;
    popup.focus();
    popup.print();
  }

  function open(data, { name, background, setBreakFrame, editCutout, setArtTransform, saveArtView, setPortrait, assetOwner } = {}) {
    const hero = project(data, name, background);
    let page = 0;
    let back = false;
    const title = ui.node(document, 'h2', 'Carta de Herói');
    title.id = 'mist-hero-card-heading';
    const stage = ui.node(document, 'div', '', 'mist-hero-card-preview');
    const status = ui.node(document, 'p', '', 'mist-hero-card-save-status');
    status.setAttribute('role', 'status');
    const report = message => { status.textContent = message; };
    const flip = ui.button(document, 'Ver verso', () => { back = !back; draw(); });
    const pages = ui.select(document, 'Carta de Herói', hero.pages.map((_, index) => [index, `Carta ${index + 1} de ${hero.pages.length}`]));
    pages.onchange = () => { page = +pages.value; draw(); };
    const controls = ui.node(document, 'div', '', 'mist-controls mist-hero-card-toolbar');
    if (hero.pages.length > 1) controls.append(pages);
    let frontControl;
    if (hero.hasCutout && setBreakFrame) {
      const toggle = ui.node(document, 'input');
      toggle.type = 'checkbox';
      toggle.checked = hero.breakFrame;
      toggle.onchange = () => {
        hero.breakFrame = toggle.checked;
        setBreakFrame(hero.breakFrame);
        report('');
        draw();
      };
      frontControl = ui.field(document, 'Quebra de moldura', toggle);
      frontControl.className = 'mist-hero-card-break';
    } else if (!hero.hasCutout && editCutout) {
      frontControl = ui.button(document, 'Adicionar recorte', () => {
        dialog.close();
        editCutout();
      });
    }
    if (frontControl) controls.append(frontControl);
    controls.append(flip);
    const composition = setArtTransform ? artControls(hero, stage, { setArtTransform, setPortrait, assetOwner, draw, report }) : null;
    function draw() {
      flip.textContent = back ? 'Ver frente' : 'Ver verso';
      if (frontControl) frontControl.hidden = back;
      if (composition) composition.hidden = back;
      stage.replaceChildren(face(document, hero, page, back));
    }
    const printButton = ui.button(document, 'Imprimir / PDF', () => void print(hero));
    printButton.dataset.variant = 'primary';
    const footer = ui.dialogFooter(document, ui.button(document, 'Fechar', () => dialog.close()), printButton);
    if (saveArtView && setArtTransform) {
      const save = ui.button(document, 'Salvar visual da carta', async () => {
        save.disabled = true;
        report('Salvando visual…');
        try {
          for (const [kind, layer] of Object.entries(hero.layers)) {
            if (!artSource(layer) && !(kind === 'bg' && hero.fallbackArt)) continue;
            layer.cardTransform = { ...artPosition(layer), ...artAppearance(layer, kind) };
            setArtTransform(kind, layer.cardTransform);
          }
          report(await saveArtView());
        } catch (error) {
          report(error.message || 'Não foi possível salvar o visual.');
        } finally {
          save.disabled = false;
        }
      });
      save.dataset.variant = 'primary';
      printButton.removeAttribute('data-variant');
      footer.insertBefore(save, printButton);
    }
    dialog.replaceChildren(title, controls, ...(composition ? [composition] : []), stage, status, footer);
    draw();
    if (!dialog.isConnected) document.body.append(dialog);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  window.MistHeroCard = Object.freeze({
    open,
    preview: (data, { name, background } = {}) => face(document, project(data, name, background), 0, false),
  });
  document.addEventListener('game-accountchange', () => { if (dialog.open) dialog.close(); });
})();
