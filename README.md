# SendrKit SDKs

Official MIT-licensed TypeScript/JavaScript SDK monorepo for SendrKit:

| Package | Purpose | npm |
| --- | --- | --- |
| `@sendrkit/comms` | Zero-dependency server-to-server Email, SMS/10DLC, Voice, Calendar, and HMAC webhook SDK | https://www.npmjs.com/package/@sendrkit/comms |
| `@sendrkit/growth` | Local Growth, Directories, Reviews, AEO, Geo-Grid, Loyalty, Playbooks & Ask AI SDK (Node + Edge `./client`) | https://www.npmjs.com/package/@sendrkit/growth |
| `@sendrkit/growth-react` | Native React hooks (`useSendrKitAskAi`, `usePresaleScan`) and zero-iframe Local Growth visualization components | https://www.npmjs.com/package/@sendrkit/growth-react |
| `@sendrkit/voice-sdk` | Browser WebRTC softphone SDK with call controls, quality telemetry, and emergency-number safety guards | https://www.npmjs.com/package/@sendrkit/voice-sdk |

## Development

```bash
npm ci
npm run verify
```

## Releases (OIDC Trusted Publishing)

Pushing a version tag (`v0.2.1`, etc.) or manually triggering the **Publish SendrKit SDKs** GitHub Actions workflow builds, tests, clean-room audits, and publishes all packages to npm using GitHub OIDC Trusted Publishing with zero static `NPM_TOKEN` secrets.
