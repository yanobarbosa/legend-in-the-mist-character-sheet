const path = require('node:path');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell } = require('electron');
const { desktopGoogleSignIn } = require('./google-signin.cjs');

const productName = 'Legend in the Mist';
const stableHome = new URL('https://legend-mist-fichas.web.app/');
const hasPreview = app.commandLine.hasSwitch('preview-url');
const localEditor = !app.isPackaged && app.commandLine.hasSwitch('local-editor-url');
const home = localEditor ? localHome(app.commandLine.getSwitchValue('local-editor-url')) :
  hasPreview ? previewHome(app.commandLine.getSwitchValue('preview-url')) : stableHome;
const offlinePage = path.join(__dirname, 'offline.html');
const offlineUrl = pathToFileURL(offlinePage).href;
const webPreferences = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};
let window;
let googleAttempt;
const linkReady = new WeakSet();

function previewHome(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && /^legend-mist-fichas--interface-[a-z0-9]+\.web\.app$/.test(url.hostname) &&
        url.pathname === '/' && !url.port && !url.username && !url.password && !url.search && !url.hash) return url;
  } catch {}
  return null;
}

function localHome(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port &&
        url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash) return url;
  } catch {}
  return null;
}

function isTrustedEditor(event) {
  return event.sender === window?.webContents && event.senderFrame && !event.senderFrame.parent &&
    Boolean(editorUrl(event.senderFrame.url));
}

function trustedEditor(event) {
  if (!isTrustedEditor(event)) throw new Error('Acesso restrito ao editor.');
}

ipcMain.on('editor-links-ready', event => {
  if (isTrustedEditor(event)) linkReady.add(event.sender);
});

ipcMain.handle('google-sign-in', async event => {
  trustedEditor(event);
  if (googleAttempt) throw new Error('Já existe um login em andamento.');
  const activeWindow = window;
  const attempt = desktopGoogleSignIn(home.origin, url => shell.openExternal(url));
  googleAttempt = attempt;
  try {
    const credential = await attempt.result;
    if (!activeWindow.isDestroyed()) {
      if (activeWindow.isMinimized()) activeWindow.restore();
      activeWindow.focus();
    }
    return { credential };
  } catch (error) {
    return { error: error.message };
  } finally {
    if (googleAttempt === attempt) googleAttempt = undefined;
  }
});

ipcMain.handle('cancel-google-sign-in', event => {
  trustedEditor(event);
  googleAttempt?.cancel();
});

function editorPermission(permission, requestingUrl) {
  return permission === 'clipboard-sanitized-write' && Boolean(editorUrl(requestingUrl));
}

function editorUrl(value, origin = home?.origin) {
  try {
    const url = new URL(value);
    if (url.origin === origin && ['/', '/index.html'].includes(url.pathname) &&
        !url.username && !url.password) return url;
  } catch {
    return null;
  }
  return null;
}

async function openCopiedLink() {
  const target = window;
  const contents = target?.webContents;
  if (!contents) return;
  let value = '';
  try {
    value = (await clipboard.readText()).trim();
  } catch {}
  if (target !== window || contents.isDestroyed()) return;
  const url = editorUrl(value) || editorUrl(value, stableHome.origin) ||
    editorUrl(value, 'https://legend-mist-fichas.firebaseapp.com');
  if (editorUrl(contents.getURL()) && linkReady.has(contents)) {
    contents.send('open-editor-link', url?.href || '');
    return;
  }
  if (!url && contents.getURL() !== offlineUrl) {
    void dialog.showMessageBox(target, {
      type: 'info',
      message: 'Copie um link do editor, de uma campanha ou de uma ficha compartilhada.',
    });
    return;
  }
  const destination = new URL(home);
  if (url) destination.hash = url.hash;
  void target.loadURL(destination.href).catch(() => {});
}

function createMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Arquivo',
      submenu: [
        { label: 'Abrir link copiado', accelerator: 'CmdOrCtrl+Shift+O', click: openCopiedLink },
        { type: 'separator' },
        { label: 'Sair', role: 'quit' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Desfazer', role: 'undo' },
        { label: 'Refazer', role: 'redo' },
        { type: 'separator' },
        { label: 'Recortar', role: 'cut' },
        { label: 'Copiar', role: 'copy' },
        { label: 'Colar', role: 'paste' },
        { label: 'Selecionar tudo', role: 'selectAll' },
      ],
    },
    {
      label: 'Exibir',
      submenu: [
        { label: 'Recarregar', role: 'reload' },
        { label: 'Zoom normal', role: 'resetZoom' },
        { label: 'Ampliar', role: 'zoomIn' },
        { label: 'Reduzir', role: 'zoomOut' },
        { label: 'Tela cheia', role: 'togglefullscreen' },
      ],
    },
  ]));
}

function createWindow() {
  const icon = app.isPackaged ? path.join(process.resourcesPath, 'icon.png') :
    path.join(__dirname, '..', 'web', 'icons', 'icon-512.png');
  const appWindow = new BrowserWindow({
    title: productName,
    icon,
    width: 1360,
    height: 940,
    minWidth: 420,
    minHeight: 520,
    backgroundColor: '#191815',
    autoHideMenuBar: true,
    webPreferences: { ...webPreferences, preload: path.join(__dirname, 'preload.cjs') },
  });
  window = appWindow;

  const contents = appWindow.webContents;
  contents.on('will-navigate', event => {
    if (contents.getURL() === offlineUrl && event.url === stableHome.href && (hasPreview || localEditor)) {
      event.preventDefault();
      void appWindow.loadURL(home.href).catch(() => {});
      return;
    }
    if (!editorUrl(event.url)) event.preventDefault();
  });
  contents.on('will-redirect', event => {
    if (event.isMainFrame && !editorUrl(event.url)) event.preventDefault();
  });
  contents.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) {
      linkReady.delete(contents);
      googleAttempt?.cancel();
    }
  });
  contents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(appWindow, {
      type: 'question',
      title: productName,
      message: 'Há alterações por guardar. Deseja sair mesmo assim?',
      buttons: ['Continuar no app', 'Sair'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });

  // The sheet editors create their print document in an empty child window.
  contents.setWindowOpenHandler(({ url }) => url === 'about:blank'
    ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences } }
    : { action: 'deny' });
  contents.on('did-create-window', child => {
    child.removeMenu();
    child.webContents.on('will-navigate', event => event.preventDefault());
    child.webContents.on('will-redirect', event => event.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  contents.on('did-fail-load', (_event, errorCode, _description, url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && editorUrl(url)) {
      void appWindow.loadFile(offlinePage).catch(() => {});
    }
  });

  appWindow.on('closed', () => {
    if (window === appWindow) {
      googleAttempt?.cancel();
      window = undefined;
    }
  });
  void appWindow.loadURL(home.href).catch(() => {});
}

app.setName(productName);
app.setAppUserModelId('app.web.legend-mist-fichas');
app.enableSandbox();
if (home && (hasPreview || localEditor)) {
  const previewProfile = path.join(app.getPath('userData'), 'previews', localEditor ? 'emuladores' : home.hostname);
  mkdirSync(previewProfile, { recursive: true });
  app.setPath('userData', previewProfile);
}

if (!home) {
  dialog.showErrorBox(productName, localEditor ? 'Use um endereço HTTP de teste em 127.0.0.1 com porta.' :
    'Use a URL HTTPS do canal interface do Firebase em --preview-url.');
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, permission, respond, details) => {
      respond(editorPermission(permission, details.requestingUrl));
    });
    session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) =>
      editorPermission(permission, origin));
    createMenu();
    createWindow();
    app.on('activate', () => { if (!window) createWindow(); });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
