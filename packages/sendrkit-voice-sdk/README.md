# `@sendrkit/voice-sdk`

Self-contained, SSR-safe browser WebRTC Voice SDK for SendrKit softphones and call-control integrations.

## Installation

```bash
npm install @sendrkit/voice-sdk
```

## Features

- `SendrKitVoiceClient` with automatic microphone permission recovery (`mediaPermissionsRecovery`) and clean listener teardown
- `warmUpVoiceConnection({ enabled })` for low-latency dialer pre-warming (safely skipped in unconnected/demo sessions when `enabled: false`)
- Built-in emergency dial guard (`911`, `933`, `112`, `988`, `999`, `000`) and plain-English error normalization (`mapVoiceError`)
- Live call-quality telemetry (`sample`, `warning`, `warning-cleared`, `tokenWillExpire`)
- Full WebRTC call controls (`mute`, `unmute`, `deaf`, `sendDigits`, `accept`, `reject`, `hangup`, `setInputDevice`, `setOutputDevice`)
- Unified `hold({ music })`, `unhold()`, `toggleHold({ music })`, and `transfer(destination, { mode, extensionDigits })` via configurable server `callControlHandler`
- `SendrKitBrowserVoiceAdapter` implementing the drop-in `BrowserVoiceAdapter` contract

## Quickstart

```ts
import {
  SendrKitVoiceClient,
  warmUpVoiceConnection,
  isEmergencyNumber,
  mapVoiceError,
} from '@sendrkit/voice-sdk';

// Only pre-warm when the workspace has active voice credentials
await warmUpVoiceConnection({ enabled: isVoiceConnected });

const client = new SendrKitVoiceClient({
  token: voiceSessionJwt,
  audioElementId: 'remote-audio',
  callControlHandler: async ({ action, callId, destination, mode }) => {
    const res = await fetch(`/api/voice/calls/${callId}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination, mode }),
    });
    if (!res.ok) throw new Error('Call control failed');
  },
});

client.on('registered', () => console.log('Softphone ready'));
client.on('incoming', (call) => call.accept());
client.on('warning', (warn) => console.warn(warn.name, warn.message));

await client.connect();

if (!isEmergencyNumber(target)) {
  const activeCall = client.dial({ to: target, from: callerId, permitToken });
  activeCall.on('ended', () => console.log('Call ended'));
}
```

## License

MIT (see `THIRD-PARTY-NOTICES.txt` for bundled WebRTC runtime notices).
