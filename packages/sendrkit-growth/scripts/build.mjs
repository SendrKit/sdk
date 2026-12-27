import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const dashNm = resolve(root, '../../node_modules');
const require = createRequire(import.meta.url);

const esbuildPath = existsSync(resolve(root, 'node_modules/esbuild'))
  ? resolve(root, 'node_modules/esbuild')
  : resolve(dashNm, 'esbuild');
const { build } = require(esbuildPath);

const tscBin = existsSync(resolve(root, 'node_modules/typescript/bin/tsc'))
  ? resolve(root, 'node_modules/typescript/bin/tsc')
  : resolve(dashNm, 'typescript/bin/tsc');

rmSync(distDir, { recursive: true, force: true });

execFileSync(process.execPath, [tscBin, '-p', resolve(root, 'tsconfig.build.json')], {
  cwd: root,
  stdio: 'inherit',
});

await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ['src/index.ts'],
    bundle: true,
    minify: true,
    sourcemap: false,
    platform: 'node',
    target: ['node20'],
    format: 'esm',
    outfile: 'dist/index.mjs',
  }),
  build({
    absWorkingDir: root,
    entryPoints: ['src/index.ts'],
    bundle: true,
    minify: true,
    sourcemap: false,
    platform: 'node',
    target: ['node20'],
    format: 'cjs',
    outfile: 'dist/index.cjs',
  }),
  build({
    absWorkingDir: root,
    entryPoints: ['src/client.ts'],
    bundle: true,
    minify: true,
    sourcemap: false,
    platform: 'neutral',
    target: ['es2020'],
    format: 'esm',
    outfile: 'dist/client.mjs',
  }),
  build({
    absWorkingDir: root,
    entryPoints: ['src/client.ts'],
    bundle: true,
    minify: true,
    sourcemap: false,
    platform: 'neutral',
    target: ['es2020'],
    format: 'cjs',
    outfile: 'dist/client.cjs',
  }),
]);

for (const file of readdirSync(distDir)) {
  const full = resolve(distDir, file);
  const contents = readFileSync(full, 'utf8');
  assertCleanText(contents, `dist/${file}`);
  if (/telnyx/i.test(contents)) {
    throw new Error(`Forbidden carrier identifier leaked into dist/${file}`);
  }
}

for (const edgeFile of ['client.mjs', 'client.cjs']) {
  const contents = readFileSync(resolve(distDir, edgeFile), 'utf8');
  if (/node:crypto/.test(contents)) {
    throw new Error(`Edge-portable dist/${edgeFile} must not import node:crypto`);
  }
}

const mjsBytes = statSync(resolve(distDir, 'index.mjs')).size;
if (mjsBytes > 32768) {
  throw new Error(`@sendrkit/growth bundle too large (${mjsBytes} bytes > 32 KB)`);
}

console.log(`Built @sendrkit/growth cleanly (${mjsBytes} bytes ESM + neutral ./client, 0 leaks).`);
