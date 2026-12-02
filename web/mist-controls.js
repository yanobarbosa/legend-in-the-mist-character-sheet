(() => {
  'use strict';

  const rules = globalThis.mistRules;
  function node(doc, tag, text, className) {
    const item = doc.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  function button(doc, text, run) {
    const item = node(doc, 'button', text);
    item.type = 'button';
    item.onclick = run;
    return item;
  }
  function input(doc, name, value = '', multiline = false) {
    const item = node(doc, multiline ? 'textarea' : 'input');
    item.value = value;
    item.setAttribute('aria-label', name);
    return item;
  }
  function select(doc, name, options, selected) {
    const item = node(doc, 'select');
    item.setAttribute('aria-label', name);
    for (const [value, title] of options) {
      const option = node(doc, 'option', title);
      option.value = value;
      item.append(option);
    }
    if (selected != null) item.value = selected;
    return item;
  }
  const amount = doc => select(doc, 'Intensidade', rules.tiers.map(value => [value, String(value)]));
  const field = (doc, name, control) => {
    const label = node(doc, 'label', name);
    label.append(control);
    return label;
  };
  function dialogFooter(doc, ...actions) {
    const footer = node(doc, 'footer', '', 'mist-controls mist-story-footer');
    footer.append(...actions);
    return footer;
  }

  function trackingCard(doc, name, records, { change, print = false, initial = false, expanded = true } = {}) {
    const card = node(doc, print ? 'section' : 'details', '', 'mist-card mist-conditions');
    if (!print) card.open = expanded;
    card.append(node(doc, print ? 'h3' : 'summary', 'Condições'));
    if (name) card.append(node(doc, 'p', name, 'mist-card-owner'));
    const table = node(doc, 'table');
    const heading = table.createTHead().insertRow();
    heading.append(node(doc, 'th', 'Condição'));
    for (const value of rules.tiers) heading.append(node(doc, 'th', String(value)));
    const body = table.createTBody();
    const toolbar = node(doc, 'div', '', 'mist-controls');
    const actions = node(doc, 'div', '', 'mist-condition-actions');
    const canEdit = !print && typeof change === 'function';
    const command = task => {
      task();
      if (change(card.open) !== false && card.isConnected) draw();
    };
    const draw = () => {
      body.replaceChildren();
      actions.replaceChildren();
      for (const record of records.filter(record => !record.removed)) {
        const marks = initial ? record.initial : record.marks;
        if (print && !rules.tier(marks)) continue;
        const row = body.insertRow();
        const currentTier = rules.tier(marks);
        row.dataset.tier = currentTier;
        const nameCell = row.insertCell();
        const caption = currentTier ? record.name + '-' + currentTier : record.name;
        if (canEdit) {
          const title = input(doc, 'Nome da condição', record.name);
          title.required = true;
          title.onchange = () => {
            const next = title.value.trim();
            if (next) {
              record.name = next;
              change(card.open);
            } else title.value = record.name;
          };
          nameCell.append(title);
        } else nameCell.textContent = caption;
        for (const value of rules.tiers) {
          const marked = marks.includes(value);
          const box = canEdit ? button(doc, '', () => command(() => {
            record.marks = marked ? rules.marks(record.marks.filter(mark => mark !== value)) : rules.marks([...record.marks, value]);
          })) : node(doc, 'span');
          box.className = 'mist-mark';
          box.dataset.marked = marked;
          box.title = value + ' · ' + caption;
          box.setAttribute('aria-label', box.title);
          if (canEdit) box.setAttribute('aria-pressed', String(marked));
          row.insertCell().append(box);
        }
        if (canEdit) {
          const strip = node(doc, 'div', '', 'mist-controls');
          const value = amount(doc);
          value.setAttribute('aria-label', 'Intensidade de ' + record.name);
          strip.append(node(doc, 'span', caption), value,
            button(doc, 'Aplicar', () => command(() => { record.marks = rules.apply(record.marks, value.value); })),
            button(doc, 'Reduzir', () => command(() => { record.marks = rules.reduce(record.marks, value.value); })),
            button(doc, 'Remover', () => command(() => {
              if (record.initial.length) {
                record.marks = [];
                record.removed = true;
              } else records.splice(records.indexOf(record), 1);
            })));
          if (record.initial.length) strip.append(button(doc, 'Restaurar', () => command(() => { record.marks = [...record.initial]; })));
          actions.append(strip);
        }
      }
      if (canEdit && records.some(record => record.removed && record.initial.length)) {
        actions.append(button(doc, 'Restaurar condições iniciais', () => command(() => {
          for (const record of records.filter(record => record.initial.length)) {
            record.removed = false;
            record.marks = [...record.initial];
          }
        })));
      }
      table.hidden = body.rows.length === 0;
    };
    card.append(table, actions);
    if (canEdit) {
      const title = input(doc, 'Nova condição');
      title.placeholder = 'Nova condição';
      const value = amount(doc);
      value.setAttribute('aria-label', 'Intensidade da nova condição');
      const add = () => {
        const name = title.value.trim();
        if (!name) { title.focus(); return; }
        title.value = '';
        command(() => {
          const existing = records.find(record => !record.removed &&
            record.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
          if (existing) existing.marks = rules.apply(existing.marks, value.value);
          else records.push(rules.condition({ name, marks: [Number(value.value)], temporary: true }));
        });
      };
      title.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); add(); } };
      toolbar.append(title, value, button(doc, 'Adicionar condição', add));
      card.append(toolbar);
    }
    draw();
    return card;
  }

  function storyForm(doc, record, save) {
    const form = node(doc, 'form', '', 'mist-form');
    const fields = {};
    for (const [key, label] of Object.entries({
      name: 'Nome', description: 'Descrição', source: 'Origem narrativa', expiration: 'Quando expira',
    })) {
      fields[key] = input(doc, label, record[key], key === 'description');
      form.append(field(doc, label, fields[key]));
    }
    fields.name.required = true;
    fields.name.autofocus = true;
    const flags = {};
    const checks = node(doc, 'div', '', 'mist-controls');
    for (const [key, label] of Object.entries({
      singleUse: 'Uso único', consumable: 'Consumível', hindering: 'Predominantemente prejudicial',
    })) {
      const checkbox = node(doc, 'input');
      checkbox.type = 'checkbox';
      checkbox.checked = record[key];
      flags[key] = checkbox;
      const option = node(doc, 'label');
      option.append(checkbox, label);
      checks.append(option);
    }
    const submit = node(doc, 'button', 'Salvar rótulo');
    submit.type = 'submit';
    submit.dataset.variant = 'primary';
    form.append(checks, submit);
    form.onsubmit = event => {
      event.preventDefault();
      if (!fields.name.value.trim()) { fields.name.focus(); return; }
      save({ ...record,
        ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.value.trim()])),
        ...Object.fromEntries(Object.entries(flags).map(([key, value]) => [key, value.checked])),
      });
    };
    return form;
  }

  function tagCard(doc, tag, ownerName, actions, compact = false) {
    const card = node(doc, 'article', '', 'mist-tag' + (compact ? ' mist-tag-compact' : ' mist-card'));
    card.dataset.hindering = tag.hindering;
    card.dataset.state = tag.state;
    const title = node(doc, 'strong', tag.name || 'Rótulo sem nome', 'mist-tag-name');
    card.append(title);
    const markers = [tag.singleUse && 'Uso único', tag.consumable && 'Consumível',
      tag.state === 'scratched' && 'Riscado', tag.state === 'expired' && 'Expirado'].filter(Boolean).join(' · ');
    if (markers) card.append(node(doc, 'small', markers, 'mist-tag-flags'));
    if (ownerName) card.append(node(doc, 'small', ownerName, 'mist-card-owner'));
    if (tag.description) card.append(node(doc, 'p', tag.description));
    if (tag.expiration) card.append(node(doc, 'p', 'Expiração · ' + tag.expiration));
    if (tag.source) card.append(node(doc, 'p', 'Origem · ' + tag.source));
    if (actions) card.append(actions);
    return card;
  }

  const artUrl = value => /^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(value || '');
  const artFits = { cover:'Preencher', contain:'Ajustar inteira', fill:'Esticar' };
  const artDefaults = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, clip: true, fit: 'cover' };
  const artSettings = settings => ({
    x: Number(settings?.x) || 0, y: Number(settings?.y) || 0,
    scale: Math.max(1, Math.min(500, Number(settings?.scale) || 100)),
    rotation: Number(settings?.rotation) || 0,
    opacity: Number.isFinite(Number(settings?.opacity)) ? Math.max(0, Math.min(100, Number(settings.opacity))) : 100,
    clip: settings?.clip !== false,
    fit: Object.hasOwn(artFits, settings?.fit) ? settings.fit : artDefaults.fit,
  });
  function applyThemeArt(frame, image, settings) {
    frame.dataset.clip = String(settings.clip);
    image.style.objectFit = settings.fit;
    image.style.transform = 'translate(' + settings.x + 'px, ' + settings.y + 'px) scale(' +
      settings.scale / 100 + ') rotate(' + settings.rotation + 'deg)';
    image.style.opacity = settings.opacity / 100;
  }

  function fitStoryTitles(root) {
    for (const title of root.querySelectorAll('.mist-story-title')) {
      title.style.fontSize = '';
      const win = title.ownerDocument.defaultView;
      if (!win || !title.clientWidth) continue;
      let size = parseFloat(win.getComputedStyle(title).fontSize);
      title.classList.add('mist-story-measuring');
      while (size > 13 && title.scrollWidth > title.clientWidth) {
        title.style.fontSize = --size + 'px';
      }
      title.classList.remove('mist-story-measuring');
    }
  }

  function storyThemeCard(doc, scene, theme, options = {}) {
    const title = rules.themeTitle(scene, theme);
    const card = node(doc, 'article', '', 'mist-card mist-story-theme');
    card.dataset.themeId = theme.id;
    const name = title?.name || theme.name || 'Tema de História';
    const available = title && rules.active(title);
    const header = node(doc, 'h3', 'Tema de História');
    const icon = node(doc, 'span', '◇', 'mist-story-icon');
    icon.setAttribute('aria-hidden', 'true');
    header.prepend(icon);
    card.append(header);
    if (!options.compact && artUrl(theme.art)) {
      const art = node(doc, 'div', '', 'mist-story-art');
      const image = node(doc, 'img');
      image.src = theme.art;
      image.alt = '';
      applyThemeArt(art, image, artSettings(theme.artSettings));
      art.append(image);
      card.append(art);
    }
    const caption = node(doc, 'div', '', 'mist-story-caption');
    caption.append(node(doc, 'strong', name, 'mist-story-title'));
    if (!available) caption.dataset.inactive = 'true';
    if (title && options.tagActions) caption.append(options.tagActions(rules.owner(scene, title.ownerId), title, true));
    card.append(caption);
    if (!available) card.append(node(doc, 'small', 'Rótulo principal indisponível', 'mist-story-inactive'));
    const group = (label, tags) => {
      if (!tags.length) return;
      card.append(node(doc, 'h4', label));
      for (const tag of tags) {
        const line = node(doc, 'div', '', 'mist-story-tag');
        line.dataset.storyTagId = tag.id;
        line.dataset.state = tag.state;
        line.dataset.hindering = tag.hindering;
        const mark = node(doc, 'span', '◇', 'mist-story-diamond');
        mark.setAttribute('aria-hidden', 'true');
        const status = [tag.singleUse && 'Uso único', tag.consumable && 'Consumível',
          tag.state === 'scratched' && 'Riscado', tag.state === 'expired' && 'Expirado'].filter(Boolean).join(' · ');
        line.append(mark, node(doc, 'strong', tag.name, 'mist-story-pigment'));
        if (status) line.append(node(doc, 'small', status, 'mist-story-tag-status'));
        if (options.tagActions) line.append(options.tagActions(theme, tag, false));
        card.append(line);
      }
    };
    const tags = rules.ownedTags(scene, theme.id).filter(tag => tag.id !== title?.id &&
      (!options.printedTags || options.printedTags.has(tag.id)) &&
      (!options.print && !options.compact || rules.active(tag)));
    group('Rótulos de História', tags.filter(tag => !tag.hindering));
    group('Rótulos prejudiciais', tags.filter(tag => tag.hindering));
    if (options.ownerName) card.append(node(doc, 'p', options.ownerName, 'mist-story-owner'));
    if (theme.description && !options.compact) card.append(node(doc, 'p', theme.description, 'mist-story-description'));
    for (const limit of theme.limits || []) {
      const row = node(doc, 'p', limit.name + ' · ' + limit.value + (limit.description ? ' · ' + limit.description : ''), 'mist-story-description');
      card.append(row);
    }
    const conditions = rules.themeConditions(scene, theme) || [];
    if (options.compact && conditions.length) {
      const names = conditions.filter(item => !item.removed && rules.tier(item.marks))
        .map(item => item.name + '-' + rules.tier(item.marks));
      if (names.length) card.append(node(doc, 'p', names.join(' · '), 'mist-story-condition-summary'));
    } else if (options.conditions !== false &&
      (!options.print && (theme.trackConditions || options.conditionChange && conditions.length) ||
      conditions.some(item => !item.removed && rules.tier(item.marks)))) {
      card.append(trackingCard(doc, '', conditions, { print: options.print, change: options.conditionChange }));
    }
    if (options.actions) card.append(options.actions);
    return card;
  }

  function storyThemeForm(doc, values, save) {
    const form = node(doc, 'form', '', 'mist-form mist-story-theme-form');
    const name = input(doc, 'Nome do tema', values.name || '');
    name.required = true;
    name.autofocus = true;
    const description = input(doc, 'Descrição', values.description || '', true);
    const source = typeof values.art === 'string' ? values.art : '';
    const art = input(doc, 'URL da ilustração', source.startsWith('data:') ? '' : source);
    const file = input(doc, 'Arquivo de ilustração');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp,image/gif';
    const artFields = node(doc, 'details', '', 'mist-form-section');
    artFields.append(node(doc, 'summary', 'Ilustração'), field(doc, 'URL da ilustração', art), field(doc, 'Arquivo de ilustração', file));
    const config = artSettings(values.artSettings);
    const geometry = {};
    const grid = node(doc, 'div', '', 'mist-theme-art-settings');
    for (const [key, label, limits] of [['x','Posição horizontal (px)'], ['y','Posição vertical (px)'],
      ['scale','Escala (%)',[1, 500]], ['rotation','Rotação (°)'], ['opacity','Opacidade (%)',[0, 100]]]) {
      const control = input(doc, label, config[key]);
      control.type = 'number';
      control.step = 'any';
      if (limits) [control.min, control.max] = limits;
      geometry[key] = control;
      grid.append(field(doc, label, control));
    }
    geometry.fit = select(doc, 'Encaixe', Object.entries(artFits), config.fit);
    geometry.clip = input(doc, 'Recortar ao quadro');
    geometry.clip.type = 'checkbox';
    geometry.clip.checked = config.clip;
    grid.append(field(doc, 'Encaixe', geometry.fit));

    const preview = node(doc, 'div', '', 'mist-theme-art-preview');
    const frame = node(doc, 'div', '', 'mist-story-art');
    const image = node(doc, 'img');
    image.alt = '';
    image.draggable = false;
    const placeholder = node(doc, 'span', 'Prévia da ilustração', 'mist-theme-art-placeholder');
    frame.append(image, placeholder);
    const area = node(doc, 'div', '', 'mist-theme-art-area');
    area.append(frame);
    const hint = node(doc, 'p', 'Arraste a imagem para reposicionar.');
    preview.append(area, hint);

    const settingsFromControls = () => artSettings(Object.fromEntries(Object.entries(geometry).map(([key, control]) =>
      [key, key === 'clip' ? control.checked : control.value])));
    const draw = () => applyThemeArt(frame, image, settingsFromControls());
    for (const control of Object.values(geometry)) control.addEventListener('input', draw);

    let drag;
    frame.onpointerdown = event => {
      if (event.button !== 0 || image.hidden || drag) return;
      frame.setPointerCapture(event.pointerId);
      const { x, y } = settingsFromControls();
      drag = { id:event.pointerId, x, y, startX:event.clientX, startY:event.clientY };
    };
    frame.onpointermove = event => {
      if (event.pointerId !== drag?.id) return;
      geometry.x.value = Math.round(drag.x + event.clientX - drag.startX);
      geometry.y.value = Math.round(drag.y + event.clientY - drag.startY);
      draw();
    };
    frame.onlostpointercapture = () => { drag = undefined; };

    let keep = source.startsWith('data:') ? source : '';
    const owner = doc.defaultView.mistAssetOwner || (doc.defaultView === window ? window.mistTable?.assetOwner() : '') || '';
    const status = node(doc, 'p', '', 'mist-story-feedback');
    status.setAttribute('role', 'status');
    function showImage(url) {
      image.hidden = !url;
      placeholder.hidden = Boolean(url);
      hint.hidden = !url;
      placeholder.textContent = 'Prévia da ilustração';
      if (url) image.src = url;
      else image.removeAttribute('src');
    }
    image.onerror = () => {
      if (!image.hasAttribute('src')) return;
      image.hidden = true;
      hint.hidden = true;
      placeholder.hidden = false;
      placeholder.textContent = 'Não foi possível carregar a imagem.';
    };
    const urlFromField = () => art.value.trim() || keep;
    function updateUrl() {
      status.textContent = '';
      if (art.value.trim()) file.value = '';
      const url = urlFromField();
      showImage(artUrl(url) ? url : '');
      if (url && !artUrl(url)) status.textContent = 'Use um link direto para a imagem.';
    }
    art.addEventListener('change', updateUrl);
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) { updateUrl(); return; }
      status.textContent = '';
      showImage('');
      try {
        const url = await window.MistAssets.toDataUrl(selected);
        if (file.files[0] === selected && form.isConnected) showImage(url);
      } catch (error) {
        if (file.files[0] === selected) status.textContent = error.message || 'Não foi possível abrir a imagem.';
      }
    });

    const actions = node(doc, 'div', '', 'mist-controls');
    actions.append(button(doc, 'Usar ilustração da biblioteca', async () => {
      const image = await window.MistAssetLibrary.choose(owner);
      if (!image || !form.isConnected) return;
      keep = image;
      art.value = '';
      file.value = '';
      updateUrl();
    }), button(doc, 'Remover ilustração', () => {
      keep = '';
      art.value = '';
      file.value = '';
      updateUrl();
    }));
    artFields.append(actions, preview, grid, field(doc, 'Recortar ao quadro', geometry.clip),
      button(doc, 'Restaurar ajustes', () => {
        for (const [key, control] of Object.entries(geometry)) {
          if (key === 'clip') control.checked = artDefaults.clip;
          else control.value = artDefaults[key];
        }
        draw();
      }));
    artFields.open = Boolean(source);
    updateUrl();
    draw();

    const submit = node(doc, 'button', 'Salvar tema');
    submit.type = 'submit';
    submit.dataset.variant = 'primary';
    form.append(field(doc, 'Nome do tema', name), field(doc, 'Descrição', description), artFields, status, submit);
    form.onsubmit = async event => {
      event.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const selected = file.files[0];
        const settings = settingsFromControls();
        const image = selected ? await window.MistAssets.importFile(selected, owner) : urlFromField();
        if (image && !artUrl(image)) throw new Error('Use uma URL de imagem ou um arquivo PNG, JPEG, WebP ou GIF.');
        save({ name:name.value.trim(), description:description.value.trim(), art:image,
          artSettings:settings });
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    };
    return form;
  }

  function retireThemeForm(doc, scene, theme, owners, save) {
    const form = node(doc, 'form', '', 'mist-form');
    const tags = rules.ownedTags(scene, theme.id).filter(rules.active);
    if (tags.length) form.append(node(doc, 'p', 'Escolha um destino para cada rótulo restante.'));
    const targets = tags.map(tag => {
      const destination = select(doc, 'Destino de ' + tag.name, [['', 'Remover com o tema'], ...owners]);
      form.append(field(doc, tag.name, destination));
      return [tag.id, destination];
    });
    form.append(node(doc, 'button', 'Confirmar remoção'));
    form.onsubmit = event => {
      event.preventDefault();
      save(Object.fromEntries(targets.map(([id, target]) => [id, target.value])));
    };
    return form;
  }

  globalThis.mistControls = Object.freeze({ node, button, input, select, field, dialogFooter, trackingCard, storyForm, tagCard,
    storyThemeCard, storyThemeForm, retireThemeForm, fitStoryTitles });
})();
