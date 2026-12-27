import type {
  ActiveBrowserCall,
  AudioInitOptions,
  BrowserVoiceAdapter,
  ConnectParams,
  IncomingBrowserCall,
  IncomingCallInfo,
  SendrKitAudioConstraints,
  SendrKitCall,
  SendrKitCallControlContext,
  SendrKitCallControlHandler,
  SendrKitCallDirection,
  SendrKitCallEventName,
  SendrKitCallState,
  SendrKitClientEventName,
  SendrKitCodecName,
  SendrKitCustomHeader,
  SendrKitDialOptions,
  SendrKitErrorInfo,
  SendrKitHoldOptions,
  SendrKitQualitySample,
  SendrKitQualityWarning,
  SendrKitQualityWarningName,
  SendrKitRtcConstructor,
  SendrKitRtcInstance,
  SendrKitTransferOptions,
  SendrKitVoiceClientOptions,
  VoiceToken,
} from './types.js';

export type {
  ActiveBrowserCall,
  AudioInitOptions,
  BrowserVoiceAdapter,
  ConnectParams,
  IncomingBrowserCall,
  IncomingCallInfo,
  SendrKitAudioConstraints,
  SendrKitCall,
  SendrKitCallControlContext,
  SendrKitCallControlHandler,
  SendrKitCallDirection,
  SendrKitCallEventName,
  SendrKitCallState,
  SendrKitClientEventName,
  SendrKitCodecName,
  SendrKitCustomHeader,
  SendrKitDialOptions,
  SendrKitErrorInfo,
  SendrKitHoldOptions,
  SendrKitQualitySample,
  SendrKitQualityWarning,
  SendrKitQualityWarningName,
  SendrKitTransferOptions,
  SendrKitVoiceClientOptions,
  VoiceToken,
};

const EMERGENCY_CODES = new Set(['911', '933', '112', '988', '999', '000']);

const WARNING_CODE_MAP: Record<number, { name: SendrKitQualityWarningName; message: string }> = {
  31001: { name: 'high-rtt', message: 'High network latency detected on the call.' },
  31002: { name: 'high-jitter', message: 'Network jitter may affect call audio clarity.' },
  31003: { name: 'high-packet-loss', message: 'Packet loss detected on the voice connection.' },
  31004: { name: 'low-mos', message: 'Call audio quality has dropped due to network conditions.' },
  31005: { name: 'low-audio-level', message: 'Very low microphone audio level detected.' },
  31006: { name: 'low-audio-level', message: 'Very low incoming caller audio level detected.' },
  33001: { name: 'ice-connectivity-lost', message: 'Media path interrupted; attempting recovery.' },
};

const NETWORK_WARNING_NAMES: SendrKitQualityWarningName[] = [
  'high-rtt',
  'high-jitter',
  'high-packet-loss',
  'low-mos',
  'ice-connectivity-lost',
];

export class SendrKitVoiceError extends Error {
  readonly code: string;
  readonly recoverable: boolean;

  constructor(code: string, message: string, recoverable = false) {
    super(message);
    this.name = 'SendrKitVoiceError';
    this.code = code;
    this.recoverable = recoverable;
  }
}

export function isEmergencyNumber(raw: string): boolean {
  const input = String(raw || '').trim();
  if (!input) return false;
  const userPart = input.replace(/^sip:/i, '').split('@')[0] || '';
  const digits = userPart.replace(/\D/g, '');
  if (!digits) return false;
  return EMERGENCY_CODES.has(digits) || (digits.startsWith('1') && EMERGENCY_CODES.has(digits.slice(1)));
}

export function normalizeDialTarget(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^sip:/i.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  return trimmed;
}

function sanitizeCarrierText(raw: string): string {
  return raw.replace(/telnyx/gi, 'SendrKit Voice');
}

export function mapVoiceError(err: unknown): SendrKitErrorInfo {
  const errObj = (err && typeof err === 'object' ? err : {}) as Record<string, any>;
  const nested = (errObj.error && typeof errObj.error === 'object' ? errObj.error : errObj) as Record<
    string,
    any
  >;
  const numericCode = Number(nested.code ?? errObj.code);
  const name = String(nested.name || errObj.name || '');
  const rawMessage = String(nested.message || errObj.message || '');

  if (name === 'NotAllowedError' || numericCode === 42001) {
    return {
      code: 'MICROPHONE_PERMISSION_DENIED',
      message: 'Allow microphone access and try again.',
      recoverable: false,
    };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || numericCode === 42002) {
    return {
      code: 'MICROPHONE_NOT_FOUND',
      message: 'No microphone was found. Check your audio device.',
      recoverable: false,
    };
  }
  if (numericCode === 45001 || numericCode === 45002 || numericCode === 45003 || numericCode === 33004) {
    return {
      code: 'VOICE_NETWORK_INTERRUPTED',
      message: 'Voice network connection interrupted. Check your connection and try again.',
      recoverable: true,
    };
  }
  if (numericCode === 46001 || numericCode === 46002 || numericCode === 46003) {
    return {
      code: 'VOICE_AUTH_FAILED',
      message: 'Voice session authorization failed. Refresh and try again.',
      recoverable: false,
    };
  }

  const sanitized = sanitizeCarrierText(rawMessage).trim();
  return {
    code: Number.isFinite(numericCode) ? String(numericCode) : String(errObj.code || 'VOICE_ERROR'),
    message: sanitized || 'The call could not connect. Check your microphone and Voice settings.',
    recoverable: Boolean(errObj.recoverable),
  };
}

export function resolvePreferredCodecs(codecs?: SendrKitCodecName[]): unknown[] | undefined {
  if (!codecs || codecs.length === 0) return undefined;
  const receiverCtor = (globalThis as Record<string, any>).RTCRtpReceiver;
  const available = receiverCtor?.getCapabilities?.('audio')?.codecs;
  if (!Array.isArray(available) || available.length === 0) return undefined;

  const matched: unknown[] = [];
  for (const desired of codecs) {
    const token = desired.toLowerCase();
    const hit = available.find(
      (entry: any) => typeof entry?.mimeType === 'string' && entry.mimeType.toLowerCase().includes(token),
    );
    if (hit && !matched.includes(hit)) matched.push(hit);
  }
  return matched.length > 0 ? matched : undefined;
}

async function defaultLoadRtcConstructor(): Promise<SendrKitRtcConstructor> {
  const mod = (await import('@telnyx/webrtc')) as Record<string, any>;
  return mod.TelnyxRTC as SendrKitRtcConstructor;
}

export interface WarmUpVoiceOptions {
  /** Set to false in unconnected/demo/review sessions to skip WebRTC pre-warming. */
  enabled?: boolean;
  rtcFactory?: () => Promise<SendrKitRtcConstructor>;
}

export async function warmUpVoiceConnection(
  optionsOrFactory: WarmUpVoiceOptions | (() => Promise<SendrKitRtcConstructor>) = defaultLoadRtcConstructor,
): Promise<void> {
  if (typeof window === 'undefined') return;
  const opts: WarmUpVoiceOptions =
    typeof optionsOrFactory === 'function' ? { rtcFactory: optionsOrFactory } : optionsOrFactory || {};
  if (opts.enabled === false) return;
  const rtcFactory = opts.rtcFactory ?? defaultLoadRtcConstructor;
  try {
    const RtcCtor = await rtcFactory();
    await RtcCtor.prepareConnection?.();
  } catch {
    // Pre-warming is strictly best-effort and must never fail call setup.
  }
}

function buildAudioConstraints(audio?: SendrKitAudioConstraints): boolean | MediaTrackConstraints {
  if (!audio) return true;
  const constraints: MediaTrackConstraints = {};
  let hasSpecific = false;
  if (audio.inputDeviceId) {
    constraints.deviceId = { exact: audio.inputDeviceId };
    hasSpecific = true;
  }
  if (audio.echoCancellation !== undefined) {
    constraints.echoCancellation = audio.echoCancellation;
    hasSpecific = true;
  }
  if (audio.noiseSuppression !== undefined) {
    constraints.noiseSuppression = audio.noiseSuppression;
    hasSpecific = true;
  }
  return hasSpecific ? constraints : true;
}

class ManagedSendrKitCall implements SendrKitCall {
  private raw: any;
  private listeners = new Map<SendrKitCallEventName, Set<(payload?: unknown) => void>>();
  private activeWarnings = new Set<SendrKitQualityWarningName>();
  private _state: SendrKitCallState;
  private _direction: SendrKitCallDirection;
  private _remoteNumber: string;
  private _isMuted = false;
  private _isHeld = false;
  private _isDeaf = false;
  private _serverHoldActive = false;
  private _wasMutedBeforeHold = false;
  private controlHandler?: SendrKitCallControlHandler;
  private getRemoteElement: () => HTMLMediaElement | string | undefined;

  constructor(
    rawCall: any,
    options: {
      direction: SendrKitCallDirection;
      initialState: SendrKitCallState;
      remoteNumber: string;
      controlHandler?: SendrKitCallControlHandler;
      getRemoteElement: () => HTMLMediaElement | string | undefined;
    },
  ) {
    this.raw = rawCall;
    this._direction = options.direction;
    this._state = options.initialState;
    this._remoteNumber = options.remoteNumber;
    this.controlHandler = options.controlHandler;
    this.getRemoteElement = options.getRemoteElement;
  }

  get callId(): string {
    const ids = (this.raw?.telnyxIDs || {}) as Record<string, unknown>;
    return String(ids.telnyxCallControlId || this.raw?.id || '');
  }

  get sessionId(): string {
    const ids = (this.raw?.telnyxIDs || {}) as Record<string, unknown>;
    return String(ids.telnyxSessionId || '');
  }

  get legId(): string {
    const ids = (this.raw?.telnyxIDs || {}) as Record<string, unknown>;
    return String(ids.telnyxLegId || '');
  }

  get state(): SendrKitCallState {
    return this._state;
  }

  get direction(): SendrKitCallDirection {
    return this._direction;
  }

  get remoteNumber(): string {
    return this._remoteNumber || String(this.raw?.options?.remoteCallerNumber || '');
  }

  get isMuted(): boolean {
    return this._isMuted;
  }

  get isHeld(): boolean {
    return this._isHeld;
  }

  get isDeaf(): boolean {
    return this._isDeaf;
  }

  private controlContext(): SendrKitCallControlContext {
    return {
      callId: this.callId,
      sessionId: this.sessionId,
      legId: this.legId,
    };
  }

  emit(event: SendrKitCallEventName, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of [...set]) cb(payload);
  }

  raiseWarning(warning: SendrKitQualityWarning): void {
    this.activeWarnings.add(warning.name);
    this.emit('warning', warning);
  }

  clearNetworkWarningsIfHealthy(sample: SendrKitQualitySample): void {
    const healthyRtt = sample.rtt === null || sample.rtt < 250;
    const healthyJitter = sample.jitter === null || sample.jitter < 30;
    const healthyLoss = sample.packetsLostFraction === null || sample.packetsLostFraction < 0.02;
    const healthyMos = sample.mos === null || sample.mos >= 3.5;
    if (!healthyRtt || !healthyJitter || !healthyLoss || !healthyMos) return;

    for (const warningName of NETWORK_WARNING_NAMES) {
      if (this.activeWarnings.delete(warningName)) {
        this.emit('warning-cleared', { name: warningName });
      }
    }
  }

  attachRawCall(rawCall: any): void {
    this.raw = rawCall;
  }

  matchesRawCall(rawCall: any): boolean {
    if (!rawCall) return false;
    if (this.raw === rawCall) return true;
    const incomingId = rawCall.id || rawCall.telnyxIDs?.telnyxCallControlId;
    return Boolean(incomingId && (incomingId === this.raw?.id || incomingId === this.callId));
  }

  handleRemoteState(rawState: string): void {
    const prev = this._state;
    if (rawState === 'requesting' || rawState === 'trying') {
      this._state = 'connecting';
      this.emit('connecting');
      return;
    }
    if (rawState === 'ringing' || rawState === 'early') {
      this._state = 'ringing';
      this.emit('ringing');
      return;
    }
    if (rawState === 'held') {
      this._isHeld = true;
      this._state = 'held';
      this.emit('held');
      return;
    }
    if (rawState === 'active') {
      const wasHeld = prev === 'held' || this._isHeld;
      this._isHeld = false;
      this._state = 'active';
      if (wasHeld) this.emit('resumed');
      this.emit('accepted');
      return;
    }
    if (rawState === 'hangup' || rawState === 'destroy' || rawState === 'purge') {
      this._state = 'ended';
      this._isHeld = false;
      this._serverHoldActive = false;
      this.activeWarnings.clear();
      if (this._direction === 'inbound' && prev === 'ringing') {
        this.emit('cancelled');
      }
      this.emit('disconnected');
    }
  }

  mute(muted = true): void {
    if (muted) this.raw?.muteAudio?.();
    else this.raw?.unmuteAudio?.();
    this._isMuted = Boolean(muted);
  }

  unmute(): void {
    this.mute(false);
  }

  toggleMute(): boolean {
    this.mute(!this._isMuted);
    return this._isMuted;
  }

  deaf(deafened = true): void {
    if (deafened) this.raw?.deaf?.();
    else this.raw?.undeaf?.();
    this._isDeaf = Boolean(deafened);
  }

  undeaf(): void {
    this.deaf(false);
  }

  toggleDeaf(): boolean {
    this.deaf(!this._isDeaf);
    return this._isDeaf;
  }

  sendDigits(digits: string): void {
    for (const ch of String(digits || '')) {
      this.raw?.dtmf?.(ch);
    }
  }

  async hold(options: SendrKitHoldOptions = {}): Promise<void> {
    if (this._state === 'ended' || this._isHeld) return;
    const useServerHold = options.music !== false && typeof this.controlHandler?.hold === 'function';
    if (useServerHold) {
      this._wasMutedBeforeHold = this._isMuted;
      this.mute(true);
      this.deaf(true);
      try {
        await this.controlHandler!.hold!(this.controlContext());
        this._serverHoldActive = true;
        this._isHeld = true;
        this._state = 'held';
        this.emit('held');
        return;
      } catch (err) {
        this.deaf(false);
        this.mute(this._wasMutedBeforeHold);
        throw err;
      }
    }

    await this.raw?.hold?.();
    this._serverHoldActive = false;
    this._isHeld = true;
    this._state = 'held';
    this.emit('held');
  }

  async unhold(): Promise<void> {
    if (this._state === 'ended' || !this._isHeld) return;
    if (this._serverHoldActive && typeof this.controlHandler?.unhold === 'function') {
      await this.controlHandler.unhold(this.controlContext());
      this._serverHoldActive = false;
      this.deaf(false);
      this.mute(this._wasMutedBeforeHold);
      this._isHeld = false;
      this._state = 'active';
      this.emit('resumed');
      this.emit('accepted');
      return;
    }

    await this.raw?.unhold?.();
    this._isHeld = false;
    this._state = 'active';
    this.emit('resumed');
    this.emit('accepted');
  }

  async toggleHold(options?: SendrKitHoldOptions): Promise<boolean> {
    if (this._isHeld) {
      await this.unhold();
    } else {
      await this.hold(options);
    }
    return this._isHeld;
  }

  async transfer(destination: string, options: SendrKitTransferOptions = {}): Promise<void> {
    const clean = String(destination || '').trim();
    if (!clean) {
      throw new SendrKitVoiceError('INVALID_TRANSFER_TARGET', 'Enter a phone number or SIP URI to transfer.');
    }
    if (isEmergencyNumber(clean)) {
      throw new SendrKitVoiceError(
        'EMERGENCY_NUMBER_BLOCKED',
        'Emergency numbers cannot be dialed or transferred.',
      );
    }
    if (typeof this.controlHandler?.transfer !== 'function') {
      throw new SendrKitVoiceError(
        'TRANSFER_HANDLER_MISSING',
        'Call transfer handler is not configured.',
      );
    }

    await this.controlHandler.transfer({
      ...this.controlContext(),
      destination: normalizeDialTarget(clean),
      mode: options.mode,
      extensionDigits: options.extensionDigits,
    });
    this.hangup();
  }

  accept(): void {
    this.raw?.answer?.();
  }

  reject(): void {
    this.raw?.hangup?.();
  }

  hangup(): void {
    this.raw?.hangup?.();
  }

  disconnect(): void {
    this.hangup();
  }

  async setInputDevice(deviceId: string): Promise<void> {
    if (typeof this.raw?.setAudioInDevice === 'function') {
      await this.raw.setAudioInDevice(deviceId, this._isMuted);
    }
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    if (typeof this.raw?.setAudioOutDevice === 'function') {
      await this.raw.setAudioOutDevice(deviceId);
      return;
    }
    const remoteEl = this.getRemoteElement();
    if (remoteEl && typeof remoteEl !== 'string' && typeof (remoteEl as any).setSinkId === 'function') {
      await (remoteEl as any).setSinkId(deviceId);
    }
  }

  on(event: SendrKitCallEventName, cb: (payload?: unknown) => void): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(cb);
  }

  off(event: SendrKitCallEventName, cb?: (payload?: unknown) => void): void {
    if (!cb) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.get(event)?.delete(cb);
  }
}

export class SendrKitVoiceClient {
  private options: SendrKitVoiceClientOptions;
  private rtc: SendrKitRtcInstance | null = null;
  private listeners = new Map<SendrKitClientEventName, Set<(payload?: unknown) => void>>();
  private activeCall: ManagedSendrKitCall | null = null;
  private boundHandlers: Array<[string, (...args: any[]) => void]> = [];
  private connectPromise: Promise<void> | null = null;

  constructor(options: SendrKitVoiceClientOptions) {
    this.options = options;
  }

  setCallControlHandler(handler: SendrKitCallControlHandler | undefined): void {
    this.options.callControlHandler = handler;
  }

  on(event: SendrKitClientEventName, cb: (payload?: unknown) => void): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(cb);
    return this;
  }

  off(event: SendrKitClientEventName, cb?: (payload?: unknown) => void): this {
    if (!cb) {
      this.listeners.delete(event);
      return this;
    }
    this.listeners.get(event)?.delete(cb);
    return this;
  }

  private emit(event: SendrKitClientEventName, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of [...set]) cb(payload);
  }

  async connect(): Promise<void> {
    if (this.rtc) {
      this.rtc.connect();
      return;
    }
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      const factory = this.options._rtcFactory || defaultLoadRtcConstructor;
      const RtcCtor = await factory();
      const instance = new RtcCtor({
        login_token: this.options.loginToken,
        autoReconnect: this.options.autoReconnect ?? false,
        mediaPermissionsRecovery: {
          enabled: true,
          timeout: 15000,
        },
      });

      if (this.options.remoteElement) {
        instance.remoteElement = this.options.remoteElement;
      }

      const onReady = () => {
        this.emit('ready');
        this.emit('registered');
      };

      const onError = (rawErr: unknown) => {
        const mapped = mapVoiceError(rawErr);
        this.emit('error', new SendrKitVoiceError(mapped.code, mapped.message, mapped.recoverable));
      };

      const onWarning = (rawWarn: unknown) => {
        const obj = (rawWarn && typeof rawWarn === 'object' ? rawWarn : {}) as Record<string, any>;
        const warnData = (obj.warning && typeof obj.warning === 'object' ? obj.warning : obj) as Record<
          string,
          any
        >;
        const code = Number(warnData.code);
        if (code === 34001) {
          this.emit('tokenWillExpire');
          return;
        }
        const mapped = WARNING_CODE_MAP[code];
        if (mapped && this.activeCall) {
          this.activeCall.raiseWarning({
            name: mapped.name,
            message: mapped.message,
            code,
            raisedAt: Date.now(),
          });
        }
      };

      const onStatsFrame = (rawFrame: unknown) => {
        if (!this.activeCall || !rawFrame || typeof rawFrame !== 'object') return;
        const frame = rawFrame as Record<string, any>;
        const rttMs =
          typeof frame.rtt === 'number' && Number.isFinite(frame.rtt)
            ? Math.round(frame.rtt * 1000 * 10) / 10
            : null;
        const jitterMs =
          typeof frame.jitter === 'number' && Number.isFinite(frame.jitter)
            ? Math.round(frame.jitter * 1000 * 10) / 10
            : null;
        const mos =
          typeof frame.mos === 'number' && Number.isFinite(frame.mos)
            ? Math.round(frame.mos * 100) / 100
            : null;
        const inboundAudio = (frame.inboundAudio || {}) as Record<string, any>;
        const lost =
          typeof inboundAudio.packetsLost === 'number' && inboundAudio.packetsLost >= 0
            ? inboundAudio.packetsLost
            : null;
        const received =
          typeof inboundAudio.packetsReceived === 'number' && inboundAudio.packetsReceived >= 0
            ? inboundAudio.packetsReceived
            : null;
        const fraction =
          lost !== null && received !== null && lost + received > 0
            ? Math.round((lost / (lost + received)) * 10000) / 10000
            : null;

        const sample: SendrKitQualitySample = {
          mos,
          jitter: jitterMs,
          rtt: rttMs,
          packetsLost: lost,
          packetsLostFraction: fraction,
        };
        this.activeCall.emit('sample', sample);
        this.activeCall.clearNetworkWarningsIfHealthy(sample);
      };

      const onNotification = (rawNote: unknown) => {
        const note = (rawNote && typeof rawNote === 'object' ? rawNote : {}) as Record<string, any>;
        if (note.type !== 'callUpdate' || !note.call) return;
        const rawCall = note.call;
        const rawState = String(rawCall.state || '');

        if (
          rawState === 'ringing' &&
          rawCall.direction === 'inbound' &&
          (!this.activeCall || !this.activeCall.matchesRawCall(rawCall))
        ) {
          const inboundCall = new ManagedSendrKitCall(rawCall, {
            direction: 'inbound',
            initialState: 'ringing',
            remoteNumber: String(rawCall.options?.remoteCallerNumber || ''),
            controlHandler: this.options.callControlHandler,
            getRemoteElement: () => this.options.remoteElement,
          });
          this.activeCall = inboundCall;
          this.emit('incoming', inboundCall);
          return;
        }

        if (this.activeCall && this.activeCall.matchesRawCall(rawCall)) {
          this.activeCall.attachRawCall(rawCall);
          this.activeCall.handleRemoteState(rawState);
          if (this.activeCall.state === 'ended') {
            this.activeCall = null;
          }
        }
      };

      this.boundHandlers = [
        ['telnyx.ready', onReady],
        ['telnyx.error', onError],
        ['telnyx.warning', onWarning],
        ['telnyx.stats.frame', onStatsFrame],
        ['telnyx.notification', onNotification],
      ];

      for (const [evt, fn] of this.boundHandlers) {
        instance.on(evt, fn);
      }

      this.rtc = instance;
      await instance.connect();
    })();

    try {
      await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  async getIsRegistered(): Promise<boolean> {
    if (!this.rtc || typeof this.rtc.getIsRegistered !== 'function') return false;
    return this.rtc.getIsRegistered();
  }

  dial(options: SendrKitDialOptions): SendrKitCall {
    if (!this.rtc) {
      throw new SendrKitVoiceError('CLIENT_NOT_CONNECTED', 'Voice client is not connected.');
    }
    const rawDest = String(options.to || '').trim();
    if (!rawDest || isEmergencyNumber(rawDest)) {
      throw new SendrKitVoiceError(
        'EMERGENCY_NUMBER_BLOCKED',
        'Emergency numbers (911/933/112/988) cannot be dialed from the browser.',
      );
    }

    const customHeaders: SendrKitCustomHeader[] = [];
    if (options.permitToken) {
      customHeaders.push({ name: 'X-SendrKit-Permit', value: options.permitToken });
    }
    if (Array.isArray(options.customHeaders)) {
      for (const h of options.customHeaders) {
        if (h?.name && h?.value !== undefined) {
          customHeaders.push({ name: String(h.name), value: String(h.value) });
        }
      }
    }

    const preferredCodecs = resolvePreferredCodecs(options.preferredCodecs);
    const destinationNumber = normalizeDialTarget(rawDest);

    const rawCall = this.rtc.newCall({
      destinationNumber,
      ...(options.from ? { callerNumber: options.from } : {}),
      ...(options.callerName ? { callerName: options.callerName } : {}),
      ...(options.remoteElement || this.options.remoteElement
        ? { remoteElement: options.remoteElement || this.options.remoteElement }
        : {}),
      audio: options.audio ?? buildAudioConstraints(this.options.audio),
      video: false,
      debug: true,
      debugOutput: 'socket',
      ...(preferredCodecs ? { preferred_codecs: preferredCodecs } : {}),
      ...(customHeaders.length > 0 ? { customHeaders } : {}),
    });

    const managed = new ManagedSendrKitCall(rawCall, {
      direction: 'outbound',
      initialState: 'connecting',
      remoteNumber: destinationNumber,
      controlHandler: this.options.callControlHandler,
      getRemoteElement: () => options.remoteElement || this.options.remoteElement,
    });
    this.activeCall = managed;
    return managed;
  }

  async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!this.rtc || typeof this.rtc.getAudioInDevices !== 'function') return [];
    return this.rtc.getAudioInDevices();
  }

  async listOutputDevices(): Promise<MediaDeviceInfo[]> {
    if (!this.rtc || typeof this.rtc.getAudioOutDevices !== 'function') return [];
    return this.rtc.getAudioOutDevices();
  }

  async setInputDevice(deviceId: string): Promise<void> {
    this.options.audio = { ...(this.options.audio || {}), inputDeviceId: deviceId };
    if (this.rtc && typeof this.rtc.setAudioSettings === 'function') {
      await this.rtc.setAudioSettings({
        micId: deviceId,
        ...(this.options.audio.echoCancellation !== undefined
          ? { echoCancellation: this.options.audio.echoCancellation }
          : {}),
        ...(this.options.audio.noiseSuppression !== undefined
          ? { noiseSuppression: this.options.audio.noiseSuppression }
          : {}),
      });
    }
    if (this.activeCall) {
      await this.activeCall.setInputDevice(deviceId);
    }
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    this.options.audio = { ...(this.options.audio || {}), outputDeviceId: deviceId };
    if (this.activeCall) {
      await this.activeCall.setOutputDevice(deviceId);
      return;
    }
    const remoteEl = this.options.remoteElement;
    if (remoteEl && typeof remoteEl !== 'string' && typeof (remoteEl as any).setSinkId === 'function') {
      await (remoteEl as any).setSinkId(deviceId);
    }
  }

  disconnect(): void {
    if (this.activeCall) {
      try {
        this.activeCall.hangup();
      } catch {
        // Ignore already-ended call
      }
      this.activeCall = null;
    }
    if (this.rtc) {
      for (const [evt, fn] of this.boundHandlers) {
        this.rtc.off?.(evt, fn);
      }
      this.boundHandlers = [];
      try {
        void this.rtc.disconnect();
      } catch {
        // Ignore already-disconnected socket
      }
      this.rtc = null;
    }
  }

  destroy(): void {
    this.disconnect();
    this.listeners.clear();
  }
}

export class SendrKitBrowserVoiceAdapter implements BrowserVoiceAdapter {
  private client: SendrKitVoiceClient | null = null;
  private activeCall: SendrKitCall | null = null;
  private token: VoiceToken | null = null;
  private listeners: Array<[string, (payload?: unknown) => void]> = [];
  private incomingHandlers: Array<(call: IncomingBrowserCall) => void> = [];
  private callControlHandler?: SendrKitCallControlHandler;
  private _rtcFactory?: () => Promise<SendrKitRtcConstructor>;

  constructor(options?: {
    callControlHandler?: SendrKitCallControlHandler;
    _rtcFactory?: () => Promise<SendrKitRtcConstructor>;
  }) {
    this.callControlHandler = options?.callControlHandler;
    this._rtcFactory = options?._rtcFactory;
  }

  async init(token: VoiceToken, audio?: AudioInitOptions): Promise<void> {
    this.token = token;
    this.client?.destroy();
    this.client = new SendrKitVoiceClient({
      loginToken: token.token,
      audio,
      callControlHandler: this.callControlHandler,
      _rtcFactory: this._rtcFactory,
    });

    this.client.on('registered', () => {
      for (const [evt, cb] of this.listeners) {
        if (evt === 'registered') cb();
      }
    });
    this.client.on('tokenWillExpire', () => {
      for (const [evt, cb] of this.listeners) {
        if (evt === 'tokenWillExpire') cb();
      }
    });
    this.client.on('error', (err) => {
      for (const [evt, cb] of this.listeners) {
        if (evt === 'error') cb(err);
      }
    });
    this.client.on('incoming', (rawIncoming) => {
      const call = rawIncoming as SendrKitCall;
      const wrapped: IncomingBrowserCall = {
        callId: call.callId,
        info: {
          callSid: call.callId,
          fromNumber: call.remoteNumber,
        },
        accept: () => call.accept(),
        reject: () => call.reject(),
        mute: (m) => call.mute(m),
        sendDigits: (d) => call.sendDigits(d),
        disconnect: () => call.hangup(),
        hold: (opts) => call.hold(opts),
        unhold: () => call.unhold(),
        transfer: (dest, opts) => call.transfer(dest, opts),
        on: (evt, cb) => call.on(evt, cb),
      };
      this.activeCall = call;
      for (const handler of this.incomingHandlers) handler(wrapped);
    });

    await this.client.connect();
  }

  async connect(params: ConnectParams): Promise<ActiveBrowserCall> {
    if (!this.client || !this.token) {
      throw new SendrKitVoiceError('CLIENT_NOT_INITIALIZED', 'Voice adapter not initialized.');
    }
    const claim = params.sendrkitClaim ?? params.voiceClaim;
    if (!claim) {
      throw new SendrKitVoiceError('MISSING_PERMIT', 'Missing authorization for the outbound call.');
    }
    const call = this.client.dial({
      to: claim.to,
      from: claim.from,
      permitToken: claim.permit,
      preferredCodecs: this.token.codecPreferences,
      customHeaders: [
        { name: 'X-Crm-Permit', value: claim.permit },
        { name: 'X-CallLogId', value: params.callLogId },
        { name: 'X-SubAccountId', value: params.subAccountId },
      ],
    });
    this.activeCall = call;
    return {
      get callId() {
        return call.callId;
      },
      mute: (m) => call.mute(m),
      sendDigits: (d) => call.sendDigits(d),
      disconnect: () => call.hangup(),
      hold: (opts) => call.hold(opts),
      unhold: () => call.unhold(),
      transfer: (dest, opts) => call.transfer(dest, opts),
      on: (evt, cb) => call.on(evt, cb),
    };
  }

  updateToken(token: string): void {
    if (this.token) {
      this.token = { ...this.token, token };
    }
  }

  async setInputDevice(deviceId: string): Promise<void> {
    await this.client?.setInputDevice(deviceId);
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    await this.client?.setOutputDevice(deviceId);
  }

  destroy(): void {
    this.client?.destroy();
    this.client = null;
    this.activeCall = null;
  }

  async registerForInbound(): Promise<void> {
    await this.client?.connect();
  }

  onIncoming(cb: (call: IncomingBrowserCall) => void): void {
    this.incomingHandlers.push(cb);
  }

  async setNoiseCancellation(): Promise<void> {
    // Carrier-side neural noise suppression is active on the media leg.
  }

  on(event: 'tokenWillExpire' | 'error' | 'registered', cb: (payload?: unknown) => void): void {
    this.listeners.push([event, cb]);
  }
}
