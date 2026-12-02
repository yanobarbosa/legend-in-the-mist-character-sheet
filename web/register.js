async function registerEditor() {
  const workers = navigator.serviceWorker;
  const registration = await workers.register('./sw.js');
  const button = document.getElementById('app-update');
  const status = document.getElementById('app-update-status');
  let updating = false;

  function showUpdate() {
    button.hidden = !(workers.controller && registration.waiting);
  }
  function watchInstall() {
    registration.installing?.addEventListener('statechange', showUpdate);
  }
  function checkUpdate() {
    if (!document.hidden && navigator.onLine && !registration.waiting) registration.update().catch(() => {});
  }

  showUpdate();
  watchInstall();
  registration.addEventListener('updatefound', watchInstall);
  document.addEventListener('visibilitychange', checkUpdate);
  workers.addEventListener('controllerchange', () => {
    if (updating) location.reload();
    else showUpdate();
  });

  button.addEventListener('click', async () => {
    const waiting = registration.waiting;
    if (!waiting) { showUpdate(); return; }
    const editors = document.getElementById('editors');
    button.disabled = true;
    editors.inert = true;
    status.textContent = '';
    let channel;
    let timeout;
    function release(message) {
      clearTimeout(timeout);
      channel?.port1.close();
      updating = false;
      button.disabled = false;
      editors.inert = false;
      status.textContent = message;
    }
    try {
      await Promise.all([
        window.mistEditors.flushDrafts(),
        window.sheetAccount?.flushDraft(),
        window.mistTable?.flushScene(),
      ]);
      updating = true;
      if (!registration.waiting) { location.reload(); return; }
      channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => release(data);
      timeout = setTimeout(() => release('Não foi possível aplicar a atualização. Tente novamente.'), 10000);
      registration.waiting.postMessage('apply-editor-update', [channel.port2]);
    } catch (error) {
      release(error.message || 'Não foi possível preparar a atualização.');
    }
  });
}

if ('serviceWorker' in navigator) registerEditor().catch(error => {
  console.warn('Não foi possível ativar o acesso offline.', error);
});
