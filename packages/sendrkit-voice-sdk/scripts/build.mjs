import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');

rmSync(distDir, { recursive: true, force: true });

const localTsc = resolve(root, 'node_modules/typescript/bin/tsc');
const tscBin = existsSync(localTsc) ? localTsc : resolve(root, '../../node_modules/typescript/bin/tsc');
execFileSync(process.execPath, [tscBin, '-p', resolve(root, 'tsconfig.build.json')], {
  cwd: root,
  stdio: 'inherit',
});

const commonBuildOptions = {
  absWorkingDir: root,
  entryPoints: ['src/index.ts'],
  bundle: true,
  minify: true,
  sourcemap: false,
  platform: 'browser',
  target: ['es2020'],
};

await Promise.all([
  build({
    ...commonBuildOptions,
    format: 'esm',
    outfile: 'dist/index.mjs',
  }),
  build({
    ...commonBuildOptions,
    format: 'cjs',
    outfile: 'dist/index.cjs',
  }),
]);

// Mask browser storage key prefixes, console/error strings, and client class names while leaving wire-protocol
// telnyx_rtc.* JSON-RPC methods and carrier signaling/ICE URLs (rtc*.telnyx.com / stun*.telnyx.com / turn*.telnyx.com) intact.
for (const bundleName of ['dist/index.mjs', 'dist/index.cjs']) {
  const fullPath = resolve(root, bundleName);
  const raw = readFileSync(fullPath, 'utf8');
  const rewritten = raw
    .replaceAll('@telnyx/webrtc', '@sendrkit/voice-sdk')
    .replaceAll('@telnyx:', '@sendrkit:')
    .replaceAll('telnyx-voice-sdk-', 'sendrkit-voice-sdk-')
    .replaceAll('telnyx:call:', 'sendrkit:call:')
    .replaceAll('Connected to Telnyx', 'Connected to SendrKit Voice')
    .replaceAll('Check Telnyx service status', 'Check SendrKit Voice service status')
    .replaceAll('TelnyxRTC.webRTCSupportedBrowserList()', 'SendrKitRTC.webRTCSupportedBrowserList()')
    .replaceAll('TelnyxRTC', 'SendrKitRTC')
    .replaceAll('TelnyxError', 'SendrKitRtcError')
    .replaceAll('telnyx-rtc-answer', 'sendrkit-rtc-answer')
    .replaceAll('telnyx-rtc-media', 'sendrkit-rtc-media');
  writeFileSync(fullPath, rewritten, 'utf8');
}

// Fail the build if any upstream carrier identifier leaks into exported .d.ts declarations.
for (const dtsName of ['dist/index.d.ts', 'dist/types.d.ts']) {
  const dts = readFileSync(resolve(root, dtsName), 'utf8');
  if (/telnyx/i.test(dts)) {
    throw new Error(`Carrier identifier leaked into ${dtsName}`);
  }
}

console.log('Built @sendrkit/voice-sdk cleanly (dist/index.mjs, dist/index.cjs, dist/index.d.ts).');
