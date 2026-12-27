#!/usr/bin/env node
/**
 * Unified SendrKit SDK builder, typechecker, test runner, clean-room tarball
 * auditor, and optional npm publisher (`--publish`).
 *
 * Usage:
 *   node scripts/verify-sendrkit-sdks.mjs [--out <dir>] [--publish]
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from './clean-room-guard.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const shouldPublish = process.argv.includes('--publish');

let outDir = resolve(repoRoot, '.sdk-dist');
const outIdx = process.argv.indexOf('--out');
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  outDir = resolve(process.argv[outIdx + 1]);
}
mkdirSync(outDir, { recursive: true });

const PACKAGES = [
  { dir: 'packages/sendrkit-comms', needsNpmCi: false, checkTelnyxInDist: true },
  { dir: 'packages/sendrkit-growth', needsNpmCi: false, checkTelnyxInDist: true },
  { dir: 'packages/sendrkit-growth-react', needsNpmCi: false, checkTelnyxInDist: true },
  { dir: 'packages/sendrkit-voice-sdk', needsNpmCi: false, checkTelnyxInDist: false },
];

function run(cmd, args, cwd) {
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && cmd.endsWith('.cmd'),
  });
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

if (shouldPublish) {
  try {
    const user = execFileSync(npmCmd, ['whoami'], {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }).trim();
    console.log(`Authenticated to npm as: ${user}`);
  } catch {
    console.error(
      'Not logged into npm. Run `npm login` first (with 2FA enabled for the @sendrkit org), then re-run with --publish.',
    );
    process.exit(1);
  }
}

const packedTarballs = [];

for (const spec of PACKAGES) {
  const pkgDir = resolve(repoRoot, spec.dir);
  const pkgJson = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8'));
  console.log(`\n=== Verifying ${pkgJson.name}@${pkgJson.version} (${spec.dir}) ===`);

  if (spec.needsNpmCi && !existsSync(resolve(pkgDir, 'node_modules'))) {
    console.log(`Installing dependencies for ${pkgJson.name}...`);
    run(npmCmd, ['ci'], pkgDir);
  }

  run(npmCmd, ['run', 'build'], pkgDir);

  // Typecheck (comms & voice-sdk run tsc via local or workspace root node_modules)
  const localTsc = resolve(pkgDir, 'node_modules/typescript/bin/tsc');
  const fallbackTsc = resolve(repoRoot, 'node_modules/typescript/bin/tsc');
  if (existsSync(resolve(pkgDir, 'scripts/typecheck.mjs'))) {
    run(process.execPath, [resolve(pkgDir, 'scripts/typecheck.mjs')], pkgDir);
  } else {
    const tscBin = existsSync(localTsc) ? localTsc : fallbackTsc;
    run(process.execPath, [tscBin, '-p', resolve(pkgDir, 'tsconfig.json')], pkgDir);
  }

  run(npmCmd, ['test'], pkgDir);
  run(process.execPath, [resolve(pkgDir, 'scripts/pack-clean.mjs'), '--out', outDir], pkgDir);

  const tarballName = `${pkgJson.name.replace(/^@/, '').replace('/', '-')}-${pkgJson.version}.tgz`;
  const tarballPath = resolve(outDir, tarballName);
  if (!existsSync(tarballPath)) {
    throw new Error(`Expected packed tarball not found: ${tarballPath}`);
  }

  // Clean-room unpack & IP/metadata audit
  const inspectDir = mkdtempSync(join(tmpdir(), 'sendrkit-sdk-audit-'));
  try {
    execFileSync('tar', ['-xzf', tarballPath, '-C', inspectDir], { stdio: 'inherit' });
    const unpackedPkgRoot = join(inspectDir, 'package');
    const unpackedPkg = JSON.parse(readFileSync(join(unpackedPkgRoot, 'package.json'), 'utf8'));

    if (unpackedPkg.version !== pkgJson.version) {
      throw new Error(`Tarball version mismatch for ${pkgJson.name}`);
    }
    if (unpackedPkg.publishConfig?.access !== 'public') {
      throw new Error(`Missing publishConfig.access="public" in ${tarballName}`);
    }
    if (unpackedPkg.devDependencies || unpackedPkg.scripts) {
      throw new Error(`devDependencies/scripts leaked into clean tarball ${tarballName}`);
    }
    for (const reqFile of ['dist/index.mjs', 'dist/index.cjs', 'dist/index.d.ts', 'README.md', 'LICENSE']) {
      if (!existsSync(join(unpackedPkgRoot, reqFile))) {
        throw new Error(`Missing ${reqFile} in clean tarball ${tarballName}`);
      }
    }

    const files = walkFiles(unpackedPkgRoot);
    for (const full of files) {
      const rel = full.slice(unpackedPkgRoot.length + 1).replaceAll('\\', '/');
      const text = readFileSync(full, 'utf8');
      assertCleanText(text, `${tarballName} -> ${rel}`);
      if (spec.checkTelnyxInDist && /telnyx/i.test(text)) {
        throw new Error(`Unexpected carrier string in ${tarballName} -> ${rel}`);
      }
      if (!spec.checkTelnyxInDist && (rel.endsWith('.d.ts') || rel === 'package.json' || rel === 'README.md') && /telnyx/i.test(text)) {
        throw new Error(`Carrier string leaked into public surface of ${tarballName} -> ${rel}`);
      }
    }

    const sizeBytes = statSync(tarballPath).size;
    console.log(`PASS clean-room audit: ${tarballName} (${sizeBytes} bytes, ${files.length} files, 0 leaks)`);
    packedTarballs.push({ name: pkgJson.name, version: pkgJson.version, tarballPath, sizeBytes });

    if (shouldPublish) {
      console.log(`Publishing ${tarballName} to npm (--access public)...`);
      run(npmCmd, ['publish', tarballPath, '--access', 'public'], repoRoot);
    }
  } finally {
    rmSync(inspectDir, { recursive: true, force: true });
  }
}

console.log('\nAll 4 SendrKit SDKs verified cleanly:');
for (const t of packedTarballs) {
  console.log(`  - ${t.name}@${t.version} -> ${t.tarballPath} (${t.sizeBytes} bytes)`);
}
