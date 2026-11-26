const { spawnSync } = require('node:child_process');
const { copyFile, mkdtemp, readdir, rename, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { getMakeNsisPath } = require('app-builder-lib/out/toolsets/windows');
const { version } = require('./package.json');

const release = path.join(__dirname, 'release');
const directory = path.join(release, 'win-unpacked');

async function uninstallCommands(relative = '') {
  const entries = await readdir(path.join(directory, relative), { withFileTypes: true });
  const commands = [];
  for (const entry of entries) {
    const filename = path.join(relative, entry.name);
    const nativeName = filename.split(path.sep).join('\\').replaceAll('$', '$$$$').replaceAll('"', '$\\"');
    if (entry.isDirectory()) {
      commands.push(...await uninstallCommands(filename), 'RMDir "$INSTDIR\\' + nativeName + '"');
    } else {
      commands.push('Delete "$INSTDIR\\' + nativeName + '"');
    }
  }
  return commands;
}

async function build() {
  const nsis = await getMakeNsisPath();
  const work = await mkdtemp(path.join(tmpdir(), 'legend-mist-installer-'));
  const filename = 'Legend-in-the-Mist-Setup-' + version + '-x64.exe';
  const staging = path.join(release, filename + '.tmp');
  try {
    const uninstallList = path.join(work, 'uninstall-files.nsh');
    const output = path.join(work, filename);
    await writeFile(uninstallList, (await uninstallCommands()).join('\n') + '\n');
    const definitions = {
      APP_DIRECTORY: directory,
      APP_VERSION: version,
      OUTPUT_FILE: output,
      UNINSTALL_FILES: uninstallList,
    };
    const args = Object.entries(definitions).map(([key, value]) => '-D' + key + '=' + value);
    const result = spawnSync(nsis.path, [...args, path.join(__dirname, 'installer.nsi')], {
      cwd: __dirname,
      env: { ...process.env, ...nsis.env },
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('NSIS falhou com código ' + result.status);
    await copyFile(output, staging);
    await rename(staging, path.join(release, filename));
  } finally {
    await rm(work, { recursive: true, force: true });
    await rm(staging, { force: true });
  }
}

build().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
