import { execFileSync } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import unzipper from 'unzipper';

const NODE_VERSION = '26.13.1';
const NODE_ZIP = `node-v${NODE_VERSION}-win-x64.zip`;
const NODE_URL = `https://nodejs.org/dist/v${NODE_VERSION}/${NODE_ZIP}`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = path.join(ROOT, 'release');
const CACHE = path.join(RELEASE, '.cache');
const STAGE = path.join(RELEASE, 'DoctorFinder');
const OUTPUT = path.join(RELEASE, 'DoctorFinder-Windows.zip');
// Node runs these modules directly; the browser gets only the built dist assets.
const SERVER_FILES = [
  'server.ts',
  'server/kvs.ts',
  'src/data/doctorId.ts',
  'src/data/mergeDoctors.ts',
  'src/data/parseDetail.ts',
  'src/data/parseList.ts',
  'src/domain/umkreis.ts',
];

const launcher = `@echo off
setlocal
cd /d "%~dp0"
title DoctorFinder

if "%PORT%"=="" set "PORT=3000"
set "URL=http://localhost:%PORT%"
set "NODE_ENV=production"
set "NODE_NO_WARNINGS=1"

if not exist "runtime\\node.exe" goto NODE

echo.
echo DoctorFinder
echo ============
echo.
echo Starting. The browser will open automatically.
echo Keep this window open while using DoctorFinder.
echo.

start "" /min cmd /c "timeout /t 4 >nul && start "" %URL%"
"runtime\\node.exe" server.ts

echo.
echo DoctorFinder stopped.
pause
exit /b 0

:NODE
echo ERROR: The bundled Windows runtime is missing.
echo Please unpack the complete zip again.
goto FAIL

:FAIL
echo.
echo DoctorFinder could not start. Please take a screenshot of this window and send it to the maintainer.
pause
exit /b 1
`.replaceAll('\n', '\r\n');

const readme = `DoctorFinder für Windows

========================

1. Die Datei DoctorFinder-Windows.zip entpacken.
2. start-doctorfinder.bat mit einem Doppelklick starten.
3. Der Browser öffnet sich automatisch unter http://localhost:3000.
4. DoctorFinder wird beendet, indem das schwarze Fenster geschlossen wird.

Eine Internetverbindung wird für die KVS-Suche benötigt. Notizen, Zeiten und Profile bleiben lokal im Browser gespeichert.
`.replaceAll('\n', '\r\n');

function run(command, args, options = {}) {
  execFileSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...options,
  });
}

async function downloadNodeRuntime() {
  const zipPath = path.join(CACHE, NODE_ZIP);
  if (existsSync(zipPath)) return zipPath;

  console.log(`Downloading Windows Node runtime ${NODE_VERSION} ...`);
  const response = await fetch(NODE_URL);
  if (!response.ok) {
    throw new Error(`Node download failed: ${response.status} ${response.statusText}`);
  }
  await writeFile(zipPath, Buffer.from(await response.arrayBuffer()));
  return zipPath;
}

async function extractNodeRuntime(zipPath) {
  const extractDir = path.join(CACHE, `node-${NODE_VERSION}`);
  await rm(extractDir, { recursive: true, force: true });
  await mkdir(extractDir, { recursive: true });
  const extract = unzipper.Extract({ path: extractDir });
  const source = createReadStream(zipPath);
  source.on('error', (error) => extract.emit('error', error));
  source.pipe(extract);
  await extract.promise();

  const entries = await readdir(extractDir, { withFileTypes: true });
  const nodeDir = entries.find(
    (entry) => entry.isDirectory() && entry.name.startsWith(`node-v${NODE_VERSION}-win-`),
  );
  if (!nodeDir) throw new Error('Node runtime folder not found in downloaded zip');

  await rm(path.join(STAGE, 'runtime'), { recursive: true, force: true });
  await rename(path.join(extractDir, nodeDir.name), path.join(STAGE, 'runtime'));
  await rm(extractDir, { recursive: true, force: true });
}

async function createZip() {
  await rm(OUTPUT, { force: true });
  const output = createWriteStream(OUTPUT);
  const archive = new ZipArchive({ zlib: { level: 9 } });

  const finished = new Promise((resolve, reject) => {
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
  });
  archive.pipe(output);
  archive.directory(STAGE, false);
  await archive.finalize();
  await finished;
}

async function main() {
  console.log('Building production page ...');
  run('npm', ['run', 'build']);

  await mkdir(CACHE, { recursive: true });
  await rm(STAGE, { recursive: true, force: true });
  await mkdir(STAGE, { recursive: true });

  const runtimeZip = await downloadNodeRuntime();
  await extractNodeRuntime(runtimeZip);

  await cp(path.join(ROOT, 'dist'), path.join(STAGE, 'dist'), { recursive: true });
  for (const file of SERVER_FILES) {
    await cp(path.join(ROOT, file), path.join(STAGE, file));
  }
  await cp(path.join(ROOT, 'package.json'), path.join(STAGE, 'package.json'));
  await cp(path.join(ROOT, 'package-lock.json'), path.join(STAGE, 'package-lock.json'));

  console.log('Installing production dependencies ...');
  run('npm', ['ci', '--omit=dev', '--ignore-scripts'], { cwd: STAGE });

  await writeFile(path.join(STAGE, 'start-doctorfinder.bat'), launcher);
  await writeFile(path.join(STAGE, 'LIES-MICH.txt'), readme);

  console.log('Creating Windows zip ...');
  await createZip();
  const size = (await stat(OUTPUT)).size / 1024 / 1024;
  console.log(`Created ${path.relative(ROOT, OUTPUT)} (${size.toFixed(1)} MB)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
