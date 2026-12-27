# `@sendrkit/comms`

Zero-dependency TypeScript/JavaScript SDK for SendrKit Email, SMS/MMS, 10DLC & Toll-Free Verification, Voice S2S APIs, Calendar Sync, HMAC webhook verification (`X-SendrKit-Signature`), and browser-safe SMS composer utilities.

## Installation

```bash
npm install @sendrkit/comms
```

Requires Node.js `>= 20` for server-to-server APIs. The `@sendrkit/comms/utils` subpath is runtime-neutral (Browser, Edge, Cloudflare Workers, Node) with zero Node built-ins.

## Quickstart

```ts
import { SendrKitClient, resolveSendrKitApiBase } from '@sendrkit/comms';

const client = new SendrKitClient({
  apiBase: resolveSendrKitApiBase(), // defaults to https://api.sendrkit.com (or api-dev.sendrkit.com when SENDRKIT_ENV=staging)
});

const auth = {
  accountId: process.env.SENDRKIT_ACCOUNT_ID!,
  clientId: process.env.SENDRKIT_CLIENT_ID!,
  clientSecret: process.env.SENDRKIT_CLIENT_SECRET!,
};

// Send transactional email
await client.email.send(auth, {
  from: 'hello@yourdomain.com',
  to: 'customer@example.com',
  subject: 'Appointment Confirmed',
  textBody: 'See you tomorrow at 10:00 AM.',
  externalMessageId: 'msg_12345',
});

// Send SMS
await client.sms.send(auth, {
  from: '+15125550100',
  to: '+15125550199',
  text: 'Your appointment is confirmed for 10:00 AM.',
  externalMessageId: 'sms_12345',
});
```

## Webhook Verification (`X-SendrKit-Signature`)

```ts
import { extractWebhookSignature, verifyWebhook } from '@sendrkit/comms';

const header = extractWebhookSignature(req.headers);
const isValid = verifyWebhook(rawBodyString, header, process.env.SENDRKIT_WEBHOOK_SECRET!, 300);
if (!isValid) {
  return res.status(401).json({ error: 'Invalid signature' });
}
```

## Browser-Safe Composer Utilities (`@sendrkit/comms/utils`)

```ts
import {
  calculateSmsSegments,
  sanitizeSmartQuotes,
  isValidEmailAddress,
  isUsE164Number,
} from '@sendrkit/comms/utils';

const { sanitized } = sanitizeSmartQuotes('We’re ready — see you soon…');
const { encoding, segments, remainingInSegment } = calculateSmsSegments(sanitized);
```

## License

MIT
