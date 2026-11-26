const assert = require('node:assert/strict');
const { test } = require('node:test');
const { desktopGoogleSignIn } = require('./google-signin.cjs');

const origin = 'https://legend-mist-fichas.web.app';

test('receives Google credential once and validates the browser origin and state', async () => {
  const launch = Promise.withResolvers();
  const attempt = desktopGoogleSignIn(origin, launch.resolve);
  try {
    const url = new URL(await launch.promise);
    assert.equal(url.origin + url.pathname, origin + '/desktop-signin.html');
    const parameters = new URLSearchParams(url.hash.slice(1));
    const state = parameters.get('state');
    const callback = 'http://127.0.0.1:' + parameters.get('port') + '/complete';
    const post = (source, providedState) => fetch(callback, {
      method: 'POST',
      headers: { Origin: source },
      body: new URLSearchParams({ state: providedState, idToken: 'test.fake.token' }),
    });
    assert.equal((await post('https://example.com', state)).status, 403);
    assert.equal((await post(origin, 'other')).status, 400);
    assert.equal((await post(origin, state)).status, 200);
    assert.deepEqual(await attempt.result, { idToken: 'test.fake.token', accessToken: null });
    await assert.rejects(post(origin, state));
  } finally {
    attempt.cancel();
    await attempt.result.catch(() => {});
  }
});

test('cancels an attempt before the browser is opened', async () => {
  const attempt = desktopGoogleSignIn(origin, () => assert.fail('browser was opened'));
  attempt.cancel();
  await assert.rejects(attempt.result, /cancelado/);
});
