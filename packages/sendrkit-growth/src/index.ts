import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  SendrKitGrowthClient as BaseSendrKitGrowthClient,
  resolveSendrKitApiBase,
  signGrowthWebhookWebCrypto,
  verifyGrowthWebhookWebCrypto,
} from './client.js';
import type { SendrKitGrowthClientOptions } from './types.js';

export type * from './types.js';
export { resolveSendrKitApiBase, signGrowthWebhookWebCrypto, verifyGrowthWebhookWebCrypto };

export function signGrowthWebhook(
  payloadString: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): string {
  const mac = createHmac('sha256', secret)
    .update(`${timestampSec}.${payloadString}`, 'utf8')
    .digest('hex');
  return `t=${timestampSec},v1=${mac}`;
}

export function verifyGrowthWebhook(
  rawPayload: string | Buffer | Uint8Array,
  headerValue: string | null | undefined,
  secret: string,
  toleranceSec = 300,
): boolean {
  if (typeof headerValue !== 'string' || typeof secret !== 'string' || !secret) return false;
  const parts = Object.fromEntries(
    headerValue
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf('=');
        return eq === -1 ? ['', ''] : [part.slice(0, eq).trim(), part.slice(eq + 1).trim()];
      }),
  );
  const ts = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || !sig || !/^[a-f0-9]{64}$/i.test(sig)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSec) return false;
  const payloadStr =
    typeof rawPayload === 'string' ? rawPayload : Buffer.from(rawPayload).toString('utf8');
  const expected = createHmac('sha256', secret).update(`${ts}.${payloadStr}`, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sig, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export class SendrKitGrowthClient extends BaseSendrKitGrowthClient {
  constructor(options: SendrKitGrowthClientOptions = {}) {
    super({
      ...options,
      signRequest: options.signRequest ?? signGrowthWebhook,
    });
  }
}
