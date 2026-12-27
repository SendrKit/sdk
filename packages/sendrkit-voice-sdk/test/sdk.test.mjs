import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanText } from '../../../scripts/clean-room-guard.mjs';
import {
  SendrKitBrowserVoiceAdapter,
  SendrKitVoiceClient,
  SendrKitVoiceError,
  isEmergencyNumber,
  mapVoiceError,
  normalizeDialTarget,
  warmUpVoiceConnection,
} from '../dist/index.mjs';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createFakeRtcHarness() {
  const state = {
    createdOpts: null,
    connected: false,
    disconnected: false,
    handlers: new Map(),
    offCalls: [],
    audioSettings: [],
    calls: [],
  };

  class FakeRtc {
    constructor(opts) {
      state.createdOpts = opts;
    }
    on(event, cb) {
      let arr = state.handlers.get(event);
      if (!arr) {
        arr = [];
        state.handlers.set(event, arr);
      }
      arr.push(cb);
    }
    off(event, cb) {
      state.offCalls.push(event);
      const arr = state.handlers.get(event);
      if (!arr) return;
      state.handlers.set(
        event,
        arr.filter((item) => item !== cb),
      );
    }
    connect() {
      state.connected = true;
    }
    disconnect() {
      state.disconnected = true;
    }
    async getIsRegistered() {
      return state.connected && !state.disconnected;
    }
    async setAudioSettings(settings) {
      state.audioSettings.push(settings);
      return settings;
    }
    async getAudioInDevices() {
      return [{ deviceId: 'mic-1', kind: 'audioinput', label: 'Desk Mic' }];
    }
    async getAudioOutDevices() {
      return [{ deviceId: 'spk-1', kind: 'audiooutput', label: 'Headset' }];
    }
    newCall(opts) {
      const raw = {
        id: 'call_local_1',
        telnyxIDs: {
          telnyxCallControlId: 'v3:ctrl_leg_a',
          telnyxSessionId: 'sess_123',
          telnyxLegId: 'leg_a_1',
        },
        state: 'trying',
        direction: 'outbound',
        options: opts,
        muted: false,
        deafened: false,
        dtmfSent: [],
        hungUp: false,
        inDevices: [],
        outDevices: [],
        muteAudio() {
          this.muted = true;
        },
        unmuteAudio() {
          this.muted = false;
        },
        deaf() {
          this.deafened = true;
        },
        undeaf() {
          this.deafened = false;
        },
        dtmf(digit) {
          this.dtmfSent.push(digit);
        },
        hangup() {
          this.hungUp = true;
        },
        async setAudioInDevice(id) {
          this.inDevices.push(id);
        },
        async setAudioOutDevice(id) {
          this.outDevices.push(id);
          return true;
        },
      };
      state.calls.push(raw);
      return raw;
    }
  }

  return {
    state,
    factory: async () => FakeRtc,
    emit(event, payload) {
      for (const cb of state.handlers.get(event) || []) cb(payload);
    },
  };
}

test('built bundle has zero leaked carrier storage prefixes, console/class strings, or d.ts identifiers', () => {
  const mjs = readFileSync(resolve(pkgRoot, 'dist/index.mjs'), 'utf8');
  const cjs = readFileSync(resolve(pkgRoot, 'dist/index.cjs'), 'utf8');
  const dts = readFileSync(resolve(pkgRoot, 'dist/index.d.ts'), 'utf8');
  const typesDts = readFileSync(resolve(pkgRoot, 'dist/types.d.ts'), 'utf8');

  for (const [name, bundle] of [
    ['dist/index.mjs', mjs],
    ['dist/index.cjs', cjs],
  ]) {
    assert.equal(bundle.includes('@telnyx:'), false, `${name} leaked @telnyx:`);
    assert.equal(bundle.includes('@telnyx/webrtc'), false, `${name} leaked @telnyx/webrtc`);
    assert.equal(bundle.includes('telnyx-voice-sdk-'), false, `${name} leaked telnyx-voice-sdk-`);
    assert.equal(bundle.includes('telnyx:call:'), false, `${name} leaked telnyx:call:`);
    assert.equal(bundle.includes('TelnyxRTC'), false, `${name} leaked TelnyxRTC`);
    assert.equal(bundle.includes('TelnyxError'), false, `${name} leaked TelnyxError`);
    assert.equal(bundle.includes('Connected to Telnyx'), false, `${name} leaked Connected to Telnyx`);
    assert.equal(bundle.includes('Check Telnyx'), false, `${name} leaked Check Telnyx`);
    assert.equal(bundle.includes('telnyx-rtc-answer'), false, `${name} leaked telnyx-rtc-answer`);
    assert.equal(bundle.includes('telnyx-rtc-media'), false, `${name} leaked telnyx-rtc-media`);
    assert.equal(bundle.includes('sendrkit-voice-sdk-'), true, `${name} missing sendrkit-voice-sdk-`);
    assert.equal(bundle.includes('sendrkit:call:'), true, `${name} missing sendrkit:call:`);
    assertCleanText(bundle, name);
  }

  assert.equal(/telnyx/i.test(dts), false);
  assert.equal(/telnyx/i.test(typesDts), false);
  assertCleanText(dts, 'dist/index.d.ts');
  assertCleanText(typesDts, 'dist/types.d.ts');
});

test('emergency numbers and error sanitization enforce safety', () => {
  assert.equal(isEmergencyNumber('911'), true);
  assert.equal(isEmergencyNumber('1-911'), true);
  assert.equal(isEmergencyNumber('+1 (933) 000'), false);
  assert.equal(isEmergencyNumber('933'), true);
  assert.equal(isEmergencyNumber('988'), true);
  assert.equal(isEmergencyNumber('sip:911@pbx.local'), true);
  assert.equal(normalizeDialTarget('(202) 555-0144'), '+12025550144');

  const micDenied = mapVoiceError({ name: 'NotAllowedError', message: 'Permission denied' });
  assert.equal(micDenied.code, 'MICROPHONE_PERMISSION_DENIED');
  const sanitized = mapVoiceError({ message: 'Telnyx socket timeout' });
  assert.equal(/telnyx/i.test(sanitized.message), false);
  assert.match(sanitized.message, /SendrKit Voice/);
});

test('SendrKitVoiceClient dials with debug:true, relays stats/warnings, handles hold + transfer, and tears down listeners', async () => {
  const harness = createFakeRtcHarness();
  const controlCalls = [];
  const client = new SendrKitVoiceClient({
    loginToken: 'jwt_tok_1',
    callControlHandler: {
      async hold(ctx) {
        controlCalls.push({ op: 'hold', ctx });
      },
      async unhold(ctx) {
        controlCalls.push({ op: 'unhold', ctx });
      },
      async transfer(ctx) {
        controlCalls.push({ op: 'transfer', ctx });
      },
    },
    _rtcFactory: harness.factory,
  });

  let readyCount = 0;
  let expireCount = 0;
  client.on('ready', () => readyCount++);
  client.on('tokenWillExpire', () => expireCount++);

  await client.connect();
  assert.equal(harness.state.createdOpts.login_token, 'jwt_tok_1');
  assert.deepEqual(harness.state.createdOpts.mediaPermissionsRecovery, {
    enabled: true,
    timeout: 15000,
  });

  harness.emit('telnyx.ready');
  assert.equal(readyCount, 1);
  assert.equal(await client.getIsRegistered(), true);

  assert.throws(
    () => client.dial({ to: '911', permitToken: 'sovp_1' }),
    (err) => err instanceof SendrKitVoiceError && err.code === 'EMERGENCY_NUMBER_BLOCKED',
  );

  const call = client.dial({
    to: '(202) 555-0102',
    from: '+12025550155',
    callerName: 'Clayton Health',
    permitToken: 'sovp_permit_123',
    debugOutput: 'file',
    customHeaders: [{ name: 'X-Seedly-Ticket', value: 'tick_1' }],
  });

  const raw = harness.state.calls[0];
  assert.equal(raw.options.debug, true);
  assert.equal(raw.options.debugOutput, 'socket');
  assert.equal(raw.options.callerName, 'Clayton Health');
  assert.equal(raw.options.destinationNumber, '+12025550102');
  assert.equal(raw.options.customHeaders.length, 2);
  assert.equal(raw.options.customHeaders[0].name, 'X-SendrKit-Permit');
  assert.equal(raw.options.customHeaders[1].name, 'X-Seedly-Ticket');

  const events = [];
  const samples = [];
  const warnings = [];
  const cleared = [];
  call.on('ringing', () => events.push('ringing'));
  call.on('accepted', () => events.push('accepted'));
  call.on('held', () => events.push('held'));
  call.on('resumed', () => events.push('resumed'));
  call.on('sample', (s) => samples.push(s));
  call.on('warning', (w) => warnings.push(w));
  call.on('warning-cleared', (w) => cleared.push(w));

  raw.state = 'ringing';
  harness.emit('telnyx.notification', { type: 'callUpdate', call: raw });
  raw.state = 'active';
  harness.emit('telnyx.notification', { type: 'callUpdate', call: raw });
  assert.deepEqual(events, ['ringing', 'accepted']);

  // Quality warning -> Token expiring -> Healthy stats frame clears warning
  harness.emit('telnyx.warning', { warning: { code: 31001 } });
  harness.emit('telnyx.warning', { warning: { code: 34001 } });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].name, 'high-rtt');
  assert.equal(expireCount, 1);

  harness.emit('telnyx.stats.frame', {
    jitter: 0.012,
    rtt: 0.085,
    mos: 4.3,
    inboundAudio: { packetsLost: 1, packetsReceived: 200 },
  });
  assert.equal(samples.length, 1);
  assert.equal(samples[0].rtt, 85);
  assert.equal(samples[0].jitter, 12);
  assert.equal(samples[0].mos, 4.3);
  assert.equal(cleared[0].name, 'high-rtt');

  // Device switching uses setAudioSettings + setAudioInDevice + setAudioOutDevice
  await client.setInputDevice('mic-1');
  await client.setOutputDevice('spk-1');
  assert.equal(harness.state.audioSettings[0].micId, 'mic-1');
  assert.deepEqual(raw.inDevices, ['mic-1']);
  assert.deepEqual(raw.outDevices, ['spk-1']);

  // Hold with server hold music + resume preserves mute state
  await call.hold({ music: true });
  assert.equal(call.isHeld, true);
  assert.equal(raw.muted, true);
  assert.equal(raw.deafened, true);
  assert.equal(controlCalls[0].op, 'hold');
  assert.equal(controlCalls[0].ctx.callId, 'v3:ctrl_leg_a');

  await call.unhold();
  assert.equal(call.isHeld, false);
  assert.equal(raw.muted, false);
  assert.equal(raw.deafened, false);
  assert.equal(controlCalls[1].op, 'unhold');

  // Transfer blocks emergency numbers and passes extensionDigits cleanly
  await assert.rejects(() => call.transfer('911'), { code: 'EMERGENCY_NUMBER_BLOCKED' });
  await call.transfer('(202) 555-0188', { mode: 'cold', extensionDigits: 'ww200' });
  assert.equal(controlCalls[2].op, 'transfer');
  assert.equal(controlCalls[2].ctx.destination, '+12025550188');
  assert.equal(controlCalls[2].ctx.extensionDigits, 'ww200');
  assert.equal(raw.hungUp, true);

  client.destroy();
  assert.equal(harness.state.disconnected, true);
  assert.equal(harness.state.offCalls.length, 5);
});

test('SendrKitBrowserVoiceAdapter supports Paid Seedly inbound and outbound lifecycle', async () => {
  const harness = createFakeRtcHarness();
  const adapter = new SendrKitBrowserVoiceAdapter({ _rtcFactory: harness.factory });
  const incomingCalls = [];
  adapter.onIncoming((c) => incomingCalls.push(c));

  await adapter.init({
    provider: 'sendrkit',
    token: 'jwt_paid_1',
    expiresAt: Date.now() + 60000,
    identity: 'rep_1',
    callerIdNumber: '+12025550155',
    codecPreferences: ['opus', 'pcmu'],
    recordByDefault: true,
    noiseCancellationEnabled: true,
  });

  harness.emit('telnyx.notification', {
    type: 'callUpdate',
    call: {
      id: 'in_1',
      telnyxIDs: { telnyxCallControlId: 'v3:in_ctrl_1' },
      state: 'ringing',
      direction: 'inbound',
      options: { remoteCallerNumber: '+12025550199' },
      hangup() {},
      answer() {},
    },
  });
  assert.equal(incomingCalls.length, 1);
  assert.equal(incomingCalls[0].info.callSid, 'v3:in_ctrl_1');
  assert.equal(incomingCalls[0].info.fromNumber, '+12025550199');

  const outCall = await adapter.connect({
    sendrkitClaim: {
      permit: 'srk_permit_alias_1',
      from: '+12025550155',
      to: '+12025550177',
    },
    to: '+12025550177',
    callLogId: 'cl_1',
    subAccountId: 'sub_1',
  });
  assert.ok(outCall);
  assert.equal(harness.state.calls[0].options.debugOutput, 'socket');
  assert.equal(harness.state.calls[0].options.customHeaders[0].value, 'srk_permit_alias_1');

  adapter.destroy();
});

test('warmUpVoiceConnection is a no-op when enabled is false', async () => {
  let factoryCalls = 0;
  const prevWindow = globalThis.window;
  try {
    globalThis.window = {};
    await warmUpVoiceConnection({
      enabled: false,
      rtcFactory: async () => {
        factoryCalls++;
        return {
          async prepareConnection() {
            factoryCalls++;
          },
        };
      },
    });
    assert.equal(factoryCalls, 0);

    await warmUpVoiceConnection({
      enabled: true,
      rtcFactory: async () => {
        factoryCalls++;
        return {
          async prepareConnection() {
            factoryCalls++;
          },
        };
      },
    });
    assert.equal(factoryCalls, 2);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
