import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('@sendrkit/growth-react clean-room MIT UI package v0.2.1', () => {
  it('emits ESM, CJS, and d.ts exports with primary useSendrKitAskAi hook and zero vendor, iframe, or purple leaks', () => {
    const esm = readFileSync(resolve(root, 'dist/index.mjs'), 'utf8');
    const cjs = readFileSync(resolve(root, 'dist/index.cjs'), 'utf8');
    const dts = readFileSync(resolve(root, 'dist/index.d.ts'), 'utf8');
    const hooksDts = readFileSync(resolve(root, 'dist/hooks.d.ts'), 'utf8');

    for (const bundle of [esm, cjs]) {
      assert.match(bundle, /GeoGridHeatmap/);
      assert.match(bundle, /GrowthSparkline/);
      assert.match(bundle, /WorkDoneHeatmap/);
      assert.match(bundle, /AeoCitationMatrix/);
      assert.match(bundle, /useLocalGrowthBootstrap/);
      assert.match(bundle, /usePresaleScan/);
      assert.match(bundle, /useSendrKitAskAi/);
      assert.match(bundle, /useSeedlyAskAi/);
      assert.match(bundle, /var\(--primary/);
      assert.match(bundle, /tabular-nums/);
      assert.doesNotMatch(bundle, /<iframe/i);
      assertCleanText(bundle, '@sendrkit/growth-react bundle');
      assert.doesNotMatch(bundle, /telnyx/i);
      assert.doesNotMatch(bundle, /\b(?:purple|violet|indigo|fuchsia|magenta)\b/i);
    }
    assert.ok(dts.length > 0);
    assert.match(hooksDts, /useSendrKitAskAi/);
    assert.match(hooksDts, /usePresaleScan/);
  });

  it('enforces Big-6 4px grid spacing and >=13px typography across components.tsx', () => {
    const src = readFileSync(resolve(root, 'src/components.tsx'), 'utf8');
    assert.doesNotMatch(src, /gap:\s*'6px'/);
    assert.doesNotMatch(src, /gap:\s*'10px'/);
    assert.doesNotMatch(src, /fontSize:\s*'11px'/);
    assert.doesNotMatch(src, /fontSize:\s*'12px'/);
    assert.doesNotMatch(src, /height:\s*'28px'/);
    assert.match(src, /minHeight:\s*'36px'/);
    assert.match(src, /fontVariantNumeric:\s*'tabular-nums'/);
  });
});
