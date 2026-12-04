import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const original = await readFile(new URL('Editor_Legend_in_the_Mist_Unificado.html', root), 'utf8');
const worker = await readFile(new URL('web/sw.js', root), 'utf8');
const campaigns = await readFile(new URL('web/campaigns.html', root), 'utf8');
const navigationButtonsEnd = campaigns.indexOf('<dialog');

const entry = original.replace('href="./web/favicon.ico"', 'href="./favicon.ico"')
  .replaceAll('./web/mist-', './mist-').replace('</head>', `
<link rel="manifest" href="./manifest.webmanifest">
<meta name="theme-color" content="#211d1a">
<link rel="apple-touch-icon" href="./icons/icon-192.png">
<script defer src="./register.js"></script>
<link rel="stylesheet" href="./campaigns.css">
<script type="module" src="./campaigns.js"></script>
</head>`).replace('<div id="navigation-actions"></div>',
  '<div id="navigation-actions">' + campaigns.slice(0, navigationButtonsEnd) + '</div>')
  .replace('</body></html>', campaigns.slice(navigationButtonsEnd) + '</body></html>');

const assets = ['manifest.webmanifest', 'favicon.ico', 'register.js', 'campaigns.css', 'campaigns.js',
  'campaign-store.js', 'mist-session-store.js', 'mist-sessions-ui.js', 'sheet-drafts.js', 'sheet-diff.js',
  'desktop-signin.html', 'desktop-signin.js',
  'desktop-signin.css', 'icons/icon-192.png', 'icons/icon-512.png',
  'mist-rules.js', 'mist-controls.js', 'mist-growth.js', 'mist-growth-ui.js', 'mist-hero-card.js', 'mist-hero-card.css',
  'mist-play.js', 'mist-play-ui.js', 'mist-review.js', 'mist-assets.js', 'mist-assets-ui.js',
  'mist-expedition.js', 'mist-preparation.js', 'mist-campaign-tools.js',
  'mist-table.css', 'mist-table.js'];
const hash = createHash('sha256').update(entry).update(worker);
await mkdir(new URL('icons/', output), { recursive: true });

for (const asset of assets) {
  const source = new URL(`web/${asset}`, root);
  hash.update(await readFile(source));
  await cp(source, new URL(asset, output));
}

await writeFile(new URL('index.html', output), entry);
await writeFile(new URL('sw.js', output), worker.replace('__BUILD_VERSION__', hash.digest('hex')));
console.log('App gerado em dist/.');
