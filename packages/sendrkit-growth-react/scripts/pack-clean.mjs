import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const requiredDist = ['index.mjs', 'index.cjs', 'index.d.ts'];

for (const file of requiredDist) {
  if (!existsSync(resolve(distDir, file))) {
    throw new Error(`Missing dist/${file}. Run \`npm run build\` before packing.`);
  }
}

let outDir = root;
const outIdx = process.argv.indexOf('--out');
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  outDir = resolve(process.argv[outIdx + 1]);
}
mkdirSync(outDir, { recursive: true });

const FORBIDDEN = /telnyx|<iframe|\b(?:purple|violet|indigo|fuchsia|magenta)\b/i;
const stageDir = mkdtempSync(join(tmpdir(), 'sendrkit-growth-react-pack-'));

try {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  delete pkg.devDependencies;
  delete pkg.scripts;
  writeFileSync(resolve(stageDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  for (const file of ['README.md', 'LICENSE']) {
    const src = resolve(root, file);
    if (existsSync(src)) cpSync(src, resolve(stageDir, file));
  }
  cpSync(distDir, resolve(stageDir, 'dist'), { recursive: true });

  for (const file of [...readdirSync(resolve(stageDir, 'dist')).map((f) => join('dist', f)), 'README.md', 'LICENSE', 'package.json']) {
    const full = resolve(stageDir, file);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, 'utf8');
    assertCleanText(text, file);
    if (FORBIDDEN.test(text)) {
      throw new Error(`Clean-room pack check failed: forbidden string in ${file}`);
    }
  }

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packedName = execFileSync(npmCmd, ['pack', '--pack-destination', outDir], {
    cwd: stageDir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
    .trim()
    .split(/\r?\n/)
    .pop();

  console.log(`Packed clean tarball: ${resolve(outDir, packedName || '')}`);
} finally {
  rmSync(stageDir, { recursive: true, force: true });
}
