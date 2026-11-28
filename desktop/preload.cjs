const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('legendDesktop', {
  googleSignIn: () => ipcRenderer.invoke('google-sign-in'),
  cancelGoogleSignIn: () => ipcRenderer.invoke('cancel-google-sign-in'),
  onOpenLink: callback => {
    ipcRenderer.on('open-editor-link', (_event, value) => callback(value));
    ipcRenderer.send('editor-links-ready');
  },
});
