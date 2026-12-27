import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';
import {
  SendrKitClient,
  calculateSmsSegments,
  extractWebhookSignature,
  isUsE164Number,
  isUsLocalNumber,
  isUsTollFreeNumber,
  isValidEmailAddress,
  resolveSendrKitApiBase,
  sanitizeSmartQuotes,
  signWebhook,
  verifyWebhook,
} from '../dist/index.mjs';
import {
  calculateSmsSegments as utilSegments,
  sanitizeSmartQuotes as utilSanitize,
} from '../dist/utils.mjs';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('dist artifacts contain zero upstream carrier or legacy brand references and browser utils import cleanly', () => {
  const distFiles = readdirSync(resolve(pkgRoot, 'dist'));
  assert.ok(distFiles.includes('index.mjs'));
  assert.ok(distFiles.includes('utils.mjs'));
  for (const file of distFiles) {
    const content = readFileSync(resolve(pkgRoot, 'dist', file), 'utf8');
    assert.doesNotMatch(content, /telnyx/i, `Unexpected carrier string in ${file}`);
    assertCleanText(content, file);
    assert.equal(content.includes('TelnyxRTC'), false, `Unexpected TelnyxRTC in ${file}`);
    assert.equal(content.includes('Connected to Telnyx'), false, `Unexpected Connected to Telnyx in ${file}`);
    assert.equal(content.includes('Check Telnyx'), false, `Unexpected Check Telnyx in ${file}`);
  }
  const indexContents = readFileSync(resolve(pkgRoot, 'dist/index.mjs'), 'utf8');
  assert.ok(indexContents.split('\n').length > 40, 'index.mjs bundle should be unminified and human-readable');
  const utilsContents = readFileSync(resolve(pkgRoot, 'dist/utils.mjs'), 'utf8');
  assert.ok(utilsContents.split('\n').length > 20, 'utils.mjs bundle should be unminified and human-readable');
  assert.doesNotMatch(utilsContents, /node:crypto/, 'utils bundle must remain browser-safe');
  assert.equal(typeof utilSegments, 'function');
  assert.equal(typeof utilSanitize, 'function');
});

test('GSM-7 vs UCS-2 SMS segmentation & smart-quote sanitizer', () => {
  const empty = calculateSmsSegments('');
  assert.deepEqual(empty, {
    encoding: 'GSM-7',
    charCount: 0,
    unitCount: 0,
    segments: 0,
    remainingInSegment: 160,
    nonGsmChars: [],
  });

  // Extended GSM-7 characters consume 2 septets each without forcing UCS-2.
  const withEuro = calculateSmsSegments('Total: €100 [promo]');
  assert.equal(withEuro.encoding, 'GSM-7');
  assert.equal(withEuro.unitCount, 22);
  assert.equal(withEuro.segments, 1);

  // Curly apostrophe triggers UCS-2 70-char limit until sanitized.
  const curly = 'We’re confirmed for tomorrow — see you at 10…';
  const before = calculateSmsSegments(curly);
  assert.equal(before.encoding, 'UCS-2');
  assert.deepEqual(before.nonGsmChars, ['’', '—', '…']);

  const { sanitized, replacedCount } = sanitizeSmartQuotes(curly);
  assert.equal(replacedCount, 3);
  assert.equal(sanitized, "We're confirmed for tomorrow - see you at 10...");
  assert.equal(calculateSmsSegments(sanitized).encoding, 'GSM-7');

  // Emojis remain UCS-2 and count UTF-16 units properly.
  const emoji = calculateSmsSegments('Hello 👋');
  assert.equal(emoji.encoding, 'UCS-2');
  assert.equal(emoji.charCount, 7);
  assert.equal(emoji.unitCount, 8);
});

test('email and US phone number validators', () => {
  assert.equal(isValidEmailAddress('owner@acmeplumbing.com'), true);
  assert.equal(isValidEmailAddress('bad..dot@acme.com'), false);
  assert.equal(isUsLocalNumber('+14155550199'), true);
  assert.equal(isUsLocalNumber('+18005550199'), false);
  assert.equal(isUsTollFreeNumber('+18005550199'), true);
  assert.equal(isUsE164Number('+18005550199'), true);
  assert.equal(isUsE164Number('+442079460000'), false);
});

test('signWebhook, verifyWebhook, and extractWebhookSignature enforce timing & replay tolerance', () => {
  const secret = 'test-webhook-key';
  const payload = JSON.stringify({ eventId: 'evt_1', status: 'delivered' });
  const nowSec = Math.floor(Date.now() / 1000);
  const sig = signWebhook(payload, secret, nowSec);

  assert.equal(verifyWebhook(payload, sig, secret), true);
  assert.equal(verifyWebhook(Buffer.from(payload, 'utf8'), sig, secret), true);
  assert.equal(verifyWebhook(`${payload} `, sig, secret), false);
  assert.equal(verifyWebhook(payload, signWebhook(payload, secret, nowSec - 601), secret), false);

  assert.equal(extractWebhookSignature({ 'X-SendrKit-Signature': sig }), sig);
  assert.equal(extractWebhookSignature({ 'x-sendrkit-signature': sig }), sig);
  assert.equal(extractWebhookSignature({ 'x-legacy-provider-signature': 't=1,v1=abc' }), undefined);
});

test('SendrKitClient signs S2S requests and preserves 402/409 vs 502 timeout semantics', async () => {
  const seen = [];
  const client = new SendrKitClient({
    apiBase: 'https://api.sendrkit.com',
    fetchImpl: async (url, init) => {
      seen.push({ url: String(url), init });
      if (String(url).endsWith('/api/v1/email/send')) {
        return new Response(JSON.stringify({ messageId: 'sk_eml_1', status: 'sent' }), { status: 200 });
      }
      if (String(url).endsWith('/api/v1/messaging-provider/send')) {
        return new Response(JSON.stringify({ error: 'Insufficient SendrKit wallet balance' }), { status: 402 });
      }
      throw new Error('network timeout');
    },
  });

  const config = {
    accountId: 'acc_123',
    clientId: 'so1_client',
    clientSecret: 'so1_sec_abc',
    subAccountId: 'sub_123',
  };

  const emailRes = await client.email.send(
    config,
    {
      from: 'hello@mail.acme.com',
      to: 'lead@example.com',
      subject: 'Estimate',
      textBody: 'Attached is your quote.',
    },
    { idempotencyKey: 'seedly_msg_1' },
  );
  assert.equal(emailRes.messageId, 'sk_eml_1');
  assert.equal(seen[0].init.headers['Idempotency-Key'], 'seedly_msg_1');
  assert.equal(seen[0].init.headers['X-Seedly-Client-Id'], 'so1_client');
  assert.equal(seen[0].init.headers['X-Seedly-Subaccount-Id'], 'sub_123');
  assert.ok(seen[0].init.headers['X-SendrKit-Signature']);
  assert.ok(seen[0].init.headers['X-SendrKit-Nonce']);
  assert.equal(seen[0].init.headers['X-Legacy-Signature'], undefined);
  assert.equal(seen[0].init.headers['X-Legacy-Nonce'], undefined);
  assert.equal(seen[0].init.headers['X-SendrKit-Client-Id'], undefined);
  assert.equal(seen[0].init.headers['X-SendrKit-Subaccount-Id'], undefined);

  await assert.rejects(
    () => client.sms.send(config, { from: '+14155550100', to: '+14155550199', text: 'Hi' }),
    (err) => err.status === 402 && err.providerStatus === 402,
  );

  await assert.rejects(
    () => client.workspace.status(config),
    (err) => err.status === 502 && err.providerStatus === undefined,
  );
  assert.equal(seen[2].url, 'https://api.sendrkit.com/api/v1/partner/status?accountId=acc_123');

  // Verify externalMessageId is forwarded cleanly alongside deprecated seedlyMessageId
  await client.email.send(config, {
    from: 'hello@mail.acme.com',
    to: 'lead@example.com',
    subject: 'Follow-up',
    textBody: 'Checking in.',
    externalMessageId: 'ext_msg_42',
  });
  const followUpBody = JSON.parse(String(seen[3].init.body));
  assert.equal(followUpBody.externalMessageId, 'ext_msg_42');

  assert.equal(resolveSendrKitApiBase({ isStaging: false }), 'https://api.sendrkit.com');
  assert.equal(resolveSendrKitApiBase({ isStaging: true }), 'https://api-dev.sendrkit.com');

  const prevEnv = process.env.SENDRKIT_ENV;
  const prevStaging = process.env.SENDRKIT_STAGING;
  try {
    process.env.SENDRKIT_ENV = 'staging';
    delete process.env.SENDRKIT_STAGING;
    assert.equal(resolveSendrKitApiBase(), 'https://api-dev.sendrkit.com');

    delete process.env.SENDRKIT_ENV;
    process.env.SENDRKIT_STAGING = '1';
    assert.equal(resolveSendrKitApiBase(), 'https://api-dev.sendrkit.com');

    delete process.env.SENDRKIT_STAGING;
    assert.equal(resolveSendrKitApiBase(), 'https://api.sendrkit.com');
  } finally {
    if (prevEnv === undefined) delete process.env.SENDRKIT_ENV;
    else process.env.SENDRKIT_ENV = prevEnv;
    if (prevStaging === undefined) delete process.env.SENDRKIT_STAGING;
    else process.env.SENDRKIT_STAGING = prevStaging;
  }
});
