# `@sendrkit/growth`

Clean-room, zero-dependency MIT headless HTTP & webhook SDK for SendrKit Local Growth, AEO (AI Search Visibility), Native Maps Geo-Grid, Reviews & Team Rewards, Customer Loyalty, Autonomous Playbooks, World Context, Pre-Sale Footprint Scanning, and Ask AI.

## Installation

```bash
npm install @sendrkit/growth
```

- **Default export (`@sendrkit/growth`):** Full Node.js 20+ S2S client + synchronous `signGrowthWebhook` / `verifyGrowthWebhook`.
- **Edge/Browser export (`@sendrkit/growth/client`):** Zero `node:*` imports, built with Web Crypto (`crypto.subtle`) for Cloudflare Workers, Next.js Edge middleware, and browsers.

## Quickstart (Node S2S)

```ts
import { SendrKitGrowthClient, verifyGrowthWebhook } from '@sendrkit/growth';

const growth = new SendrKitGrowthClient({
  // Defaults to https://api.sendrkit.com (or api-dev.sendrkit.com when SENDRKIT_ENV=staging)
  auth: {
    apiKey: process.env.SENDRKIT_CLIENT_ID,
    accountId: process.env.SENDRKIT_ACCOUNT_ID,
    partnerSecret: process.env.SENDRKIT_CLIENT_SECRET,
  },
});

// 1. Run a Pre-Sale Footprint Scan before activation
const preview = await growth.presale.scan({
  businessName: 'Clayton Health & Fitness',
  website: 'https://claytonhealthandfitness.com',
});

// 2. Fetch 30-day work-done heatmap & AEO visibility
const heatmap = await growth.playbooks.heatmap30d('loc_123');
const aeo = await growth.aeo.overview('loc_123');

// 3. Manage Loyalty & Ask AI
const loyalty = await growth.loyalty.overview('loc_123');
const answer = await growth.askAi.send({
  locationId: 'loc_123',
  message: 'Which neighborhood pins dropped out of the top 3 this week?',
});
```

## Edge / Cloudflare Workers (`@sendrkit/growth/client`)

```ts
import {
  SendrKitGrowthClient,
  verifyGrowthWebhookWebCrypto,
} from '@sendrkit/growth/client';

const growth = new SendrKitGrowthClient({
  auth: { bearerToken: env.SENDRKIT_TOKEN },
});
const discovery = await growth.siteDiscovery.fetchByDomain('example.com');
```

## License

MIT
