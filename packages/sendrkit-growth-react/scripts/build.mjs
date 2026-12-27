import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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
    minify: false,
    sourcemap: false,
    platform: 'neutral',
    target: ['es2020'],
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    format: 'esm',
    outfile: 'dist/index.mjs',
  }),
  build({
    absWorkingDir: root,
    entryPoints: ['src/index.ts'],
    bundle: true,
    minify: false,
    sourcemap: false,
    platform: 'neutral',
    target: ['es2020'],
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    format: 'cjs',
    outfile: 'dist/index.cjs',
  }),
]);

const FORBIDDEN = /telnyx|<iframe|\b(?:purple|violet|indigo|fuchsia|magenta)\b/i;
for (const file of readdirSync(distDir)) {
  const full = resolve(distDir, file);
  const contents = readFileSync(full, 'utf8');
  assertCleanText(contents, `dist/${file}`);
  if (FORBIDDEN.test(contents)) {
    throw new Error(`Forbidden carrier, iframe, or purple/indigo token leaked into dist/${file}`);
  }
}

console.log('Built @sendrkit/growth-react cleanly (0 vendor leaks, 0 iframes, 0 purple tokens).');
