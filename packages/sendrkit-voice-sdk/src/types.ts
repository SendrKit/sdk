export type SendrKitCodecName = 'opus' | 'pcmu' | 'pcma';

export type SendrKitCallState = 'connecting' | 'ringing' | 'active' | 'held' | 'ended';

export type SendrKitCallDirection = 'outbound' | 'inbound';

export type SendrKitQualityWarningName =
  | 'high-rtt'
  | 'high-jitter'
  | 'high-packet-loss'
  | 'low-mos'
  | 'low-audio-level'
  | 'ice-connectivity-lost';

export interface SendrKitQualityWarning {
  name: SendrKitQualityWarningName;
  message: string;
  code?: number;
  raisedAt: number;
}

export interface SendrKitQualitySample {
  mos: number | null;
  jitter: number | null;
  rtt: number | null;
  packetsLost: number | null;
  packetsLostFraction: number | null;
}

export interface SendrKitAudioConstraints {
  inputDeviceId?: string;
  outputDeviceId?: string;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
}

export interface SendrKitCustomHeader {
  name: string;
  value: string;
}

export interface SendrKitCallControlContext {
  callId: string;
  sessionId: string;
  legId: string;
}

export interface SendrKitTransferOptions {
  mode?: 'cold' | 'refer';
  extensionDigits?: string;
}

export interface SendrKitHoldOptions {
  music?: boolean;
}

export interface SendrKitCallControlHandler {
  hold?(context: SendrKitCallControlContext): Promise<void>;
  unhold?(context: SendrKitCallControlContext): Promise<void>;
  transfer?(
    context: SendrKitCallControlContext & { destination: string } & SendrKitTransferOptions,
  ): Promise<void>;
}

export interface SendrKitDialOptions {
  to: string;
  from?: string;
  /** Optional Caller ID display name (CNAM, up to 15 alphanumeric/space characters). */
  callerName?: string;
  permitToken?: string;
  remoteElement?: HTMLMediaElement | string;
  preferredCodecs?: SendrKitCodecName[];
  audio?: boolean | MediaTrackConstraints;
  customHeaders?: SendrKitCustomHeader[];
  /** WebRTC debug stats output mode. Locked to `'socket'` so hangup never triggers a browser JSON download. */
  debugOutput?: 'socket';
}

export interface SendrKitErrorInfo {
  code: string;
  message: string;
  recoverable: boolean;
}

export type SendrKitCallEventName =
  | 'connecting'
  | 'ringing'
  | 'accepted'
  | 'held'
  | 'resumed'
  | 'cancelled'
  | 'disconnected'
  | 'warning'
  | 'warning-cleared'
  | 'sample';

export type SendrKitClientEventName =
  | 'ready'
  | 'registered'
  | 'tokenWillExpire'
  | 'error'
  | 'incoming';

export interface SendrKitVoiceClientOptions {
  loginToken: string;
  remoteElement?: HTMLMediaElement | string;
  autoReconnect?: boolean;
  audio?: SendrKitAudioConstraints;
  callControlHandler?: SendrKitCallControlHandler;
  /** Internal dependency-injection hook for automated tests. */
  _rtcFactory?: () => Promise<SendrKitRtcConstructor>;
}

export interface SendrKitCall {
  readonly callId: string;
  readonly sessionId: string;
  readonly legId: string;
  readonly state: SendrKitCallState;
  readonly direction: SendrKitCallDirection;
  readonly remoteNumber: string;
  readonly isMuted: boolean;
  readonly isHeld: boolean;
  readonly isDeaf: boolean;
  mute(muted?: boolean): void;
  unmute(): void;
  toggleMute(): boolean;
  deaf(deafened?: boolean): void;
  undeaf(): void;
  toggleDeaf(): boolean;
  sendDigits(digits: string): void;
  hold(options?: SendrKitHoldOptions): Promise<void>;
  unhold(): Promise<void>;
  toggleHold(options?: SendrKitHoldOptions): Promise<boolean>;
  transfer(destination: string, options?: SendrKitTransferOptions): Promise<void>;
  accept(): void;
  reject(): void;
  hangup(): void;
  disconnect(): void;
  setInputDevice(deviceId: string): Promise<void>;
  setOutputDevice(deviceId: string): Promise<void>;
  on(event: SendrKitCallEventName, cb: (payload?: unknown) => void): void;
  off(event: SendrKitCallEventName, cb?: (payload?: unknown) => void): void;
}

// Paid Seedly drop-in adapter compatibility interfaces
export interface VoiceToken {
  provider: string;
  token: string;
  expiresAt: number;
  identity: string;
  callerIdNumber: string;
  edge?: string;
  codecPreferences: Array<'opus' | 'pcmu' | 'pcma'>;
  recordByDefault: boolean;
  noiseCancellationEnabled: boolean;
}

export type AudioInitOptions = SendrKitAudioConstraints;

export interface ConnectParams {
  voiceClaim?: { permit: string; from: string; to: string };
  sendrkitClaim?: { permit: string; from: string; to: string };
  to: string;
  callLogId: string;
  subAccountId: string;
}

export interface ActiveBrowserCall {
  readonly callId?: string;
  mute(muted: boolean): void;
  sendDigits(digits: string): void;
  disconnect(): void;
  hold?(options?: SendrKitHoldOptions): Promise<void>;
  unhold?(): Promise<void>;
  transfer?(destination: string, options?: SendrKitTransferOptions): Promise<void>;
  on(
    event:
      | 'ringing'
      | 'accepted'
      | 'held'
      | 'resumed'
      | 'cancelled'
      | 'disconnected'
      | 'warning'
      | 'warning-cleared'
      | 'sample',
    cb: (payload?: unknown) => void,
  ): void;
}

export interface IncomingCallInfo {
  callSid: string;
  fromNumber: string;
}

export interface IncomingBrowserCall extends ActiveBrowserCall {
  info: IncomingCallInfo;
  accept(): void;
  reject(): void;
}

export interface BrowserVoiceAdapter {
  init(token: VoiceToken, audio?: AudioInitOptions): Promise<void>;
  connect(params: ConnectParams): Promise<ActiveBrowserCall>;
  updateToken(token: string): void;
  setInputDevice(deviceId: string): Promise<void>;
  setOutputDevice(deviceId: string): Promise<void>;
  destroy(): void;
  on(event: 'tokenWillExpire' | 'error' | 'registered', cb: (payload?: unknown) => void): void;
  registerForInbound(): Promise<void>;
  onIncoming(cb: (call: IncomingBrowserCall) => void): void;
  setNoiseCancellation(enabled: boolean): Promise<void>;
}

/** Internal opaque constructor surface matching underlying RTC implementation without leaking vendor names. */
export interface SendrKitRtcInstance {
  remoteElement?: HTMLMediaElement | string;
  connect(): void | Promise<void>;
  disconnect(): void | Promise<void>;
  on(event: string, cb: (...args: any[]) => void): unknown;
  off?(event: string, cb?: (...args: any[]) => void): unknown;
  newCall(options: Record<string, unknown>): any;
  getIsRegistered?(): Promise<boolean>;
  getAudioInDevices?(): Promise<MediaDeviceInfo[]>;
  getAudioOutDevices?(): Promise<MediaDeviceInfo[]>;
  setAudioSettings?(settings: Record<string, unknown>): Promise<unknown>;
}

export interface SendrKitRtcConstructor {
  new (options: Record<string, unknown>): SendrKitRtcInstance;
  prepareConnection?(options?: Record<string, unknown>): Promise<unknown>;
}
