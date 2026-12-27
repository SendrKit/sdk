import { createHash } from 'node:crypto';

/**
 * Opaque SHA-256 token denylist for clean-room distribution hygiene.
 * Prevents accidental leakage of internal or third-party identifiers into
 * published artifacts without hardcoding sensitive names in public source.
 */
const RESTRICTED_SHA256 = new Set([
  'c3ec1f3a1f14495df7c87b70b22a9f6fb866e059edb9a43238933e112e3682cf',
  '5eabcd03caa999f2fd207273238dad7b4fe333272a98eda0f50a3d16644bb4b1',
  '48e56efd9546bea1ec46d777fddb262f37b16a5a68f4af5e3003e751ec5f1074',
  '1ee11af4ed5d63caf142a30a96ba124b1dde039d93b15b69858251295d4a92a6',
  'b7e93a0a47378b4cc5a2e315567b700514322fe11f96c5a439055eb566061268',
  '8a54254651c2bb026115394454c6d2c7d71e0feaf23aeecca7450b555501b2bc',
  '5bc50d2ff73ad29a9903d114cb490ddb4d989dd663b7b92fd76915b6379c81ad',
  '4968d0cf3b24d26d1d37f6f9a34aa0aa8ce76a5ca80fe9b63d7e7ca51c884417',
  '5e2d82cbc971f731d22f59e8993f63865f0dd4b85c27a052a0709bc07e8ac009',
  '1af6c9cd4f8bbfa3551855221f095a2ad109b567eae132d6b39128336a94349d',
  '85555b7bc5e611ce1cd23b510a665dd5aa58b0370e5f9a192dfd7460786918e1',
  'c1ee7ea245659e6ddcb989d3b38d4506ca54e75318c2e8bafe6c4ca585960926',
  '0c24c9e033a228fd49d5314edf864f38360844feb679b75844ba76175ea4311a',
]);

const OPTIONAL_SLUG_HASH = '0c24c9e033a228fd49d5314edf864f38360844feb679b75844ba76175ea4311a';

function sha256(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function hasRestrictedToken(text, { allowHyphenSeedlyOne = false } = {}) {
  const lower = String(text || '').toLowerCase();
  const seen = new Set();
  for (const sep of [/[^a-z0-9_]+/, /[^a-z0-9.]+/, /[^a-z0-9-]+/, /[^a-z0-9]+/]) {
    for (const token of lower.split(sep)) {
      if (token.length < 3 || seen.has(token)) continue;
      seen.add(token);
      const digest = sha256(token);
      if (allowHyphenSeedlyOne && digest === OPTIONAL_SLUG_HASH) continue;
      if (RESTRICTED_SHA256.has(digest)) return true;
    }
  }
  return false;
}

export function assertCleanText(text, label, opts) {
  if (hasRestrictedToken(text, opts)) {
    throw new Error(`Clean-room hygiene check failed: restricted identifier detected in ${label}`);
  }
}
