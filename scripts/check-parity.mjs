import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('../desktop/node_modules/electron');
const work = await mkdtemp(join(tmpdir(), 'mist-paridade-'));
const url = process.argv[2];

async function run(script, args = [], env = process.env) {
  const child = spawn(process.execPath, [script, ...args], { env, stdio: 'inherit' });
  const [code, signal] = await once(child, 'exit');
  if (code !== 0) throw new Error(`${script} falhou (${signal || code}).`);
}

async function testEnvironment(platform) {
  const base = process.env.MIST_PREVIEWS;
  if (!base) return { ...process.env, MIST_LAYOUT: join(work, platform + '.json') };
  const previews = join(base, platform);
  await mkdir(previews, { recursive: true });
  return { ...process.env, MIST_PREVIEWS: previews, MIST_LAYOUT: join(work, platform + '.json') };
}

try {
  await run('scripts/build.mjs');
  const web = join(work, 'navegador.json');
  const desktop = join(work, 'desktop.json');
  const args = url ? [url] : [];
  console.log('Verificando no Chromium');
  await run('scripts/check-table.mjs', args, { ...await testEnvironment('navegador'), MIST_DESKTOP: '' });
  console.log('Verificando no Electron');
  await run('scripts/check-table.mjs', args, { ...await testEnvironment('desktop'), MIST_DESKTOP: electron, MIST_DESKTOP_DEV: '1' });
  const [webLayout, desktopLayout] = await Promise.all([web, desktop].map(async file => JSON.parse(await readFile(file, 'utf8'))));
  assert.deepEqual(desktopLayout, webLayout, 'A interface medida divergiu entre Chromium e Electron.');
  console.log('Paridade confirmada nos fluxos testados e nas duas larguras verificadas.');
} finally {
  await rm(work, { recursive: true, force: true });
}
