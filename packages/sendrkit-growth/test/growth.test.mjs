import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';
import {
  resolveSendrKitApiBase,
  SendrKitGrowthClient,
  signGrowthWebhook,
  signGrowthWebhookWebCrypto,
  verifyGrowthWebhook,
  verifyGrowthWebhookWebCrypto,
} from '../dist/index.mjs';
import {
  SendrKitGrowthClient as EdgeSendrKitGrowthClient,
  signGrowthWebhookWebCrypto as edgeSignWebCrypto,
  verifyGrowthWebhookWebCrypto as edgeVerifyWebCrypto,
} from '../dist/client.mjs';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('@sendrkit/growth clean-room MIT SDK v0.2.1', () => {
  it('resolves prod, staging, env var, and custom SendrKit API origins cleanly', () => {
    const prevEnv = process.env.SENDRKIT_ENV;
    const prevUrl = process.env.SENDRKIT_API_URL;
    try {
      delete process.env.SENDRKIT_ENV;
      delete process.env.SENDRKIT_API_URL;
      assert.equal(resolveSendrKitApiBase({ isStaging: false }), 'https://api.sendrkit.com');
      assert.equal(resolveSendrKitApiBase({ isStaging: true }), 'https://api-dev.sendrkit.com');
      assert.equal(
        resolveSendrKitApiBase({ apiUrl: 'https://custom.sendrkit.com///' }),
        'https://custom.sendrkit.com',
      );
      process.env.SENDRKIT_ENV = 'staging';
      assert.equal(resolveSendrKitApiBase(), 'https://api-dev.sendrkit.com');
    } finally {
      if (prevEnv === undefined) delete process.env.SENDRKIT_ENV;
      else process.env.SENDRKIT_ENV = prevEnv;
      if (prevUrl === undefined) delete process.env.SENDRKIT_API_URL;
      else process.env.SENDRKIT_API_URL = prevUrl;
    }
  });

  it('signs and verifies timestamped HMAC-SHA256 webhooks in constant time (Node + Web Crypto parity)', async () => {
    const payload = JSON.stringify({ event: 'growth.sweep.completed', locationId: 'loc-1' });
    const secret = 'test_webhook_secret_32_bytes_long';
    const ts = Math.floor(Date.now() / 1000);

    const nodeSig = signGrowthWebhook(payload, secret, ts);
    const webSig = await signGrowthWebhookWebCrypto(payload, secret, ts);
    assert.equal(webSig, nodeSig);

    assert.equal(verifyGrowthWebhook(payload, nodeSig, secret), true);
    assert.equal(await verifyGrowthWebhookWebCrypto(payload, nodeSig, secret), true);
    assert.equal(await edgeVerifyWebCrypto(payload, webSig, secret), true);

    assert.equal(verifyGrowthWebhook(payload + 'x', nodeSig, secret), false);
    assert.equal(await verifyGrowthWebhookWebCrypto(payload + 'x', webSig, secret), false);
    assert.equal(verifyGrowthWebhook(payload, nodeSig, 'wrong_secret'), false);

    const expiredSig = signGrowthWebhook(payload, secret, ts - 900);
    assert.equal(verifyGrowthWebhook(payload, expiredSig, secret, 300), false);
    assert.equal(await verifyGrowthWebhookWebCrypto(payload, expiredSig, secret, 300), false);
  });

  it('routes partner-agnostic /api/v1/partner/growth/* and /api/listings/* endpoints with auth & HMAC', async () => {
    const calls = [];
    const client = new SendrKitGrowthClient({
      apiUrl: 'https://api-dev.sendrkit.com',
      auth: { bearerToken: 'tok_123', apiKey: 'cli_1', accountId: 'acc_1', partnerSecret: 'sec_1' },
      fetchFn: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(JSON.stringify({ ok: true, days: [], members: [], reply: 'Done' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    await client.bootstrap('loc-1');
    await client.presale.scan({ businessName: 'Clayton Fitness', website: 'https://clayton.fit' });
    await client.tiers.activate({ tierId: 'total_local_autopilot', locationId: 'loc-1' });
    await client.playbooks.heatmap30d('loc-1');
    await client.aeo.runSweep('loc-1');
    await client.teamRewards.leaderboard('loc-1');
    await client.loyalty.overview('loc-1');
    await client.loyalty.saveConfig('loc-1', {
      programName: 'VIP Perks',
      pointsPerDollar: 10,
      welcomeBonus: 150,
    });
    await client.loyalty.adjustMemberPoints('loc-1', 'mem-1', { deltaPoints: 50, reason: 'Bonus' });
    await client.loyalty.processRedemption('loc-1', 'mem-1', { rewardId: 'rw-1', pointsCost: 100 });
    await client.askAi.send({ locationId: 'loc-1', message: 'Check my map rank' });
    await client.siteDiscovery.fetchByDomain('clayton.fit');

    assert.equal(calls[0].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/bootstrap?locationId=loc-1');
    assert.equal(calls[1].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/presale-scan');
    assert.equal(calls[2].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/activate-tier');
    assert.equal(calls[3].url, 'https://api-dev.sendrkit.com/api/listings/locations/loc-1/work-done-heatmap');
    assert.equal(calls[4].url, 'https://api-dev.sendrkit.com/api/listings/locations/loc-1/aeo/sweep');
    assert.equal(calls[5].url, 'https://api-dev.sendrkit.com/api/listings/locations/loc-1/team-rewards');
    assert.equal(calls[6].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/loyalty?locationId=loc-1');
    assert.equal(calls[7].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/loyalty/config');
    assert.equal(calls[8].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/loyalty/members/mem-1/adjust');
    assert.equal(calls[9].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/loyalty/members/mem-1/redeem');
    assert.equal(calls[10].url, 'https://api-dev.sendrkit.com/api/v1/partner/growth/ask-ai');
    assert.equal(calls[11].url, 'https://api-dev.sendrkit.com/api/public/listings/site-discovery?domain=clayton.fit');

    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok_123');
    assert.equal(calls[0].init.headers['X-SendrKit-Key'], 'cli_1');
    assert.equal(calls[0].init.headers['X-SendrKit-Account'], 'acc_1');
    assert.match(calls[1].init.headers['X-SendrKit-Signature'], /^t=\d+,v1=[0-9a-f]{64}$/);
  });

  it('propagates HTTP status, error code, and details on 401/402/429 responses', async () => {
    for (const [status, code, error] of [
      [401, 'UNAUTHORIZED', 'Invalid token'],
      [402, 'INSUFFICIENT_FUNDS', 'Wallet top-up required'],
      [429, 'RATE_LIMITED', 'Too many requests'],
    ]) {
      const client = new SendrKitGrowthClient({
        apiUrl: 'https://api.sendrkit.com',
        fetchFn: async () =>
          new Response(JSON.stringify({ code, error }), {
            status,
            headers: { 'content-type': 'application/json' },
          }),
      });
      await assert.rejects(
        () => client.aeo.overview('loc-1'),
        (err) => err.status === status && err.code === code && err.message === error,
      );
    }
  });

  it('exposes an Edge-portable ./client bundle with zero node:crypto imports and zero brand/vendor leaks', async () => {
    const clientEsm = readFileSync(resolve(pkgRoot, 'dist/client.mjs'), 'utf8');
    const clientCjs = readFileSync(resolve(pkgRoot, 'dist/client.cjs'), 'utf8');
    assert.doesNotMatch(clientEsm, /node:crypto/);
    assert.doesNotMatch(clientCjs, /node:crypto/);

    const seen = [];
    const edgeClient = new EdgeSendrKitGrowthClient({
      apiUrl: 'https://api.sendrkit.com',
      auth: { bearerToken: 'edge_tok', partnerSecret: 'edge_sec' },
      fetchFn: async (url, init) => {
        seen.push({ url: String(url), init });
        return new Response(JSON.stringify({ foundCount: 5, totalChecked: 20, gapCount: 15, directories: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const scan = await edgeClient.presale.scan({ businessName: 'Edge Gym' });
    assert.equal(scan.foundCount, 5);
    assert.match(seen[0].init.headers['X-SendrKit-Signature'], /^t=\d+,v1=[0-9a-f]{64}$/);
    assert.equal(typeof edgeSignWebCrypto, 'function');

    for (const file of readdirSync(resolve(pkgRoot, 'dist'))) {
      const text = readFileSync(resolve(pkgRoot, 'dist', file), 'utf8');
      assertCleanText(text, `dist/${file}`);
      assert.doesNotMatch(text, /telnyx/i, `Unexpected carrier identifier in dist/${file}`);
    }
  });
});
