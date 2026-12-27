import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');

if (!existsSync(resolve(distDir, 'index.mjs')) || !existsSync(resolve(distDir, 'index.cjs'))) {
  throw new Error('dist/ not built. Run `npm run build` before packing.');
}

// Parse optional --out <dir> destination argument (defaults to package root).
let outDir = root;
const outIdx = process.argv.indexOf('--out');
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  outDir = resolve(process.argv[outIdx + 1]);
}
mkdirSync(outDir, { recursive: true });

const stageDir = mkdtempSync(join(tmpdir(), 'sendrkit-voice-sdk-pack-'));

try {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  delete pkg.devDependencies;
  delete pkg.scripts;

  writeFileSync(resolve(stageDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  for (const file of ['README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.txt']) {
    const src = resolve(root, file);
    if (existsSync(src)) {
      cpSync(src, resolve(stageDir, file));
    }
  }
  cpSync(distDir, resolve(stageDir, 'dist'), { recursive: true });

  for (const rel of ['package.json', 'README.md', 'LICENSE', 'dist/index.d.ts', 'dist/types.d.ts']) {
    const full = resolve(stageDir, rel);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, 'utf8');
    assertCleanText(text, rel);
    if (/telnyx/i.test(text)) {
      throw new Error(`Clean-room pack check failed: forbidden carrier identifier in ${rel}`);
    }
  }
  for (const bundle of ['dist/index.mjs', 'dist/index.cjs']) {
    const text = readFileSync(resolve(stageDir, bundle), 'utf8');
    assertCleanText(text, bundle);
  }

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packedName = execFileSync(
    npmCmd,
    ['pack', '--pack-destination', outDir],
    { cwd: stageDir, encoding: 'utf8', shell: process.platform === 'win32' },
  )
    .trim()
    .split(/\r?\n/)
    .pop();

  console.log(`Packed clean tarball: ${resolve(outDir, packedName || '')}`);
} finally {
  rmSync(stageDir, { recursive: true, force: true });
}
