import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js';
import {
  browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, inMemoryPersistence, signInWithPopup,
} from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js';

const button = document.getElementById('google-signin');
const status = document.getElementById('signin-status');
const parameters = new URLSearchParams(location.hash.slice(1));
const port = Number(parameters.get('port'));
const state = parameters.get('state') || '';

function returnCredential(credential) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'http://127.0.0.1:' + port + '/complete';
  const values = credential.idToken ? { state, idToken: credential.idToken } :
    { state, accessToken: credential.accessToken };
  for (const [name, value] of Object.entries(values)) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    form.append(field);
  }
  document.body.append(form);
  form.submit();
}

try {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !/^[a-f0-9]{64}$/.test(state)) {
    throw new Error('Inicie o login com Google pelo aplicativo desktop.');
  }
  history.replaceState(null, '', location.pathname);

  const response = await fetch('/__/firebase/init.json');
  if (!response.ok) throw new Error('Não foi possível carregar o login.');
  const auth = initializeAuth(initializeApp(await response.json()), {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  button.disabled = false;
  status.textContent = '';

  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Aguardando o Google…';
    try {
      const credential = GoogleAuthProvider.credentialFromResult(await signInWithPopup(auth, provider));
      if (!credential?.idToken && !credential?.accessToken) throw new Error('Credencial ausente.');
      status.textContent = 'Voltando ao aplicativo…';
      returnCredential(credential);
    } catch (error) {
      button.disabled = false;
      status.textContent = error.code === 'auth/popup-blocked' ? 'Permita pop-ups para entrar com Google.' :
        error.code === 'auth/popup-closed-by-user' ? 'O login foi fechado. Tente novamente.' :
          'Não foi possível entrar com Google. Tente novamente.';
    }
  });
} catch (error) {
  status.textContent = error.message;
}
