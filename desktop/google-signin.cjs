const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');

const loopback = '127.0.0.1';
const attemptDuration = 5 * 60 * 1000;
const maxBody = 16384;

function desktopGoogleSignIn(origin, openBrowser) {
  const state = randomBytes(32).toString('hex');
  let finish;
  let timer;

  const result = new Promise((resolve, reject) => {
    const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, async (request, response) => {
      const contentType = request.headers['content-type']?.split(';', 1)[0].trim();
      if (request.method !== 'POST' || request.url !== '/complete' || request.headers.origin !== origin ||
          request.headers.host !== loopback + ':' + server.address()?.port ||
          contentType !== 'application/x-www-form-urlencoded') {
        response.writeHead(403, { Connection: 'close' }).end();
        return;
      }

      const chunks = [];
      let size = 0;
      try {
        for await (const chunk of request) {
          size += chunk.length;
          if (size > maxBody) {
            response.writeHead(413, { Connection: 'close' }).end();
            return;
          }
          chunks.push(chunk);
        }
      } catch {
        return;
      }

      const data = new URLSearchParams(Buffer.concat(chunks).toString());
      const idToken = data.get('idToken');
      const accessToken = data.get('accessToken');
      if (!finish || data.get('state') !== state ||
          !(idToken ? /^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken) : /^[\w.\/-]+$/.test(accessToken || ''))) {
        response.writeHead(400, { Connection: 'close' }).end('Solicitação inválida ou expirada.');
        return;
      }

      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'",
        'Cache-Control': 'no-store',
        Connection: 'close',
      }).end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Legend in the Mist</title>' +
        '<h1>Volte ao Legend in the Mist</h1><p>Você já pode fechar esta aba.</p></html>');
      finish(null, { idToken, accessToken });
    });

    finish = (error, credential) => {
      finish = null;
      clearTimeout(timer);
      server.close();
      if (error) reject(error);
      else resolve(credential);
    };
    server.on('error', () => finish?.(new Error('Não foi possível receber o login neste computador.')));
    timer = setTimeout(() => finish?.(new Error('O login com Google expirou. Tente novamente.')), attemptDuration);
    server.listen(0, loopback, () => {
      if (!finish) {
        server.close();
        return;
      }
      const url = new URL('/desktop-signin.html', origin);
      url.hash = new URLSearchParams({ port: String(server.address().port), state }).toString();
      Promise.resolve().then(() => openBrowser(url.href)).catch(() =>
        finish?.(new Error('Não foi possível abrir o navegador do sistema.')));
    });
  });

  return {
    result,
    cancel: () => finish?.(new Error('Login com Google cancelado.')),
  };
}

module.exports = { desktopGoogleSignIn };
