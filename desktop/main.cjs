const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell } = require('electron');
const { desktopGoogleSignIn } = require('./google-signin.cjs');

const productName = 'Legend in the Mist';
const home = new URL('https://legend-mist-fichas.web.app/');
const offlinePage = path.join(__dirname, 'offline.html');
const webPreferences = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};
let window;
let googleAttempt;

function trustedEditor(event) {
  if (event.sender !== window?.webContents || !event.senderFrame || event.senderFrame.parent ||
      !editorUrl(event.senderFrame.url)) throw new Error('Acesso restrito ao editor.');
}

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

function editorUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === home.origin && ['/', '/index.html'].includes(url.pathname) &&
        !url.username && !url.password) return url;
  } catch {
    return null;
  }
  return null;
}

function openCopiedLink() {
  const url = editorUrl(clipboard.readText().trim());
  if (!url) {
    void dialog.showMessageBox(window, {
      type: 'info',
      message: 'Copie um link do editor, de uma campanha ou de uma ficha compartilhada.',
    });
    return;
  }
  void window.loadURL(url.href).catch(() => {});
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
    webPreferences: { ...webPreferences, preload: path.join(__dirname, 'preload.cjs') },
  });
  window = appWindow;

  const contents = appWindow.webContents;
  contents.on('will-navigate', event => {
    if (!editorUrl(event.url)) event.preventDefault();
  });
  contents.on('will-redirect', event => {
    if (event.isMainFrame && !editorUrl(event.url)) event.preventDefault();
  });
  contents.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) googleAttempt?.cancel();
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

if (!app.requestSingleInstanceLock()) {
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
