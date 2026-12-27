import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type {
  CalendarBusyWindow,
  CalendarConnectionSummary,
  CalendarEventInput,
  CalendarEventRecord,
  DirectCalendarProvider,
  EmailDomainResponse,
  EmailPreflightResult,
  EmailSendRequest,
  EmailSendResponse,
  ProviderCalendarOption,
  SendrKitAuthConfig,
  SendrKitClientOptions,
  SendrKitError,
  SendrKitHeaders,
  SmsComplianceStatusResult,
  SmsPreScanResult,
  SmsSendRequest,
  SmsSendResponse,
  VoiceCallerIdConfig,
} from './types.js';

export * from './utils.js';
export type * from './types.js';

/**
 * Resolves the SendrKit API base URL from explicit options or environment variables.
 */
export function resolveSendrKitApiBase(options?: { apiUrl?: string; isStaging?: boolean }): string {
  const configured =
    options?.apiUrl?.trim() ||
    (typeof process !== 'undefined'
      ? process.env?.SENDRKIT_API_URL?.trim()
      : '');
  const isStaging =
    options?.isStaging ??
    (typeof process !== 'undefined' &&
      (process.env?.SENDRKIT_ENV === 'staging' || process.env?.SENDRKIT_STAGING === '1'));
  const base = configured || (isStaging ? 'https://api-dev.sendrkit.com' : 'https://api.sendrkit.com');
  return base.replace(/\/+$/, '');
}

/**
 * Produces a timestamped HMAC-SHA256 webhook/request signature header value (`t=...,v1=...`).
 */
export function signWebhook(
  payloadString: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): string {
  const mac = createHmac('sha256', secret)
    .update(`${timestampSec}.${payloadString}`)
    .digest('hex');
  return `t=${timestampSec},v1=${mac}`;
}

/**
 * Verifies a timestamped HMAC-SHA256 `X-SendrKit-Signature` in constant time.
 */
export function verifyWebhook(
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
  const timestamp = parts.t;
  const sig = parts.v1;
  if (
    typeof timestamp !== 'string' ||
    !/^\d{1,15}$/.test(timestamp) ||
    typeof sig !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(sig)
  ) {
    return false;
  }
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSec) return false;

  const payload =
    typeof rawPayload === 'string'
      ? rawPayload
      : Buffer.from(rawPayload).toString('utf8');
  const expectedHex = createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');

  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(sig.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Extracts `x-sendrkit-signature` from incoming webhook headers.
 */
export function extractWebhookSignature(headers: SendrKitHeaders | undefined): string | undefined {
  if (!headers) return undefined;
  for (const key of ['x-sendrkit-signature', 'X-SendrKit-Signature']) {
    const raw = headers[key];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim()) return raw[0].trim();
  }
  return undefined;
}

function makeSendrKitError(
  message: string,
  status: number,
  providerStatus?: number,
  details?: unknown,
): SendrKitError {
  const err = new Error(message) as SendrKitError;
  err.status = status;
  if (providerStatus !== undefined) err.providerStatus = providerStatus;
  if (details !== undefined) err.details = details;
  return err;
}

/**
 * Typed zero-dependency client for SendrKit Email, SMS, and Voice S2S endpoints.
 */
export class SendrKitClient {
  private readonly apiBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: SendrKitClientOptions = {}) {
    this.apiBase = resolveSendrKitApiBase({
      apiUrl: options.apiBase,
      isStaging: options.isStaging,
    });
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 25000;
  }

  get baseUrl(): string {
    return this.apiBase;
  }

  connectAuthorizeUrl(params: {
    workspaceUrl: string;
    nonce: string;
    codeChallenge: string;
    businessName?: string;
  }): string {
    const url = new URL(`${this.apiBase}/api/v1/partner/connect/authorize`);
    url.searchParams.set('workspace_url', params.workspaceUrl);
    url.searchParams.set('nonce', params.nonce);
    url.searchParams.set('code_challenge', params.codeChallenge);
    if (params.businessName) url.searchParams.set('business_name', params.businessName);
    return url.toString();
  }

  async exchangeConnectCode<T = Record<string, unknown>>(params: {
    code: string;
    codeVerifier: string;
    workspaceUrl: string;
  }): Promise<T> {
    return this.rawJsonRequest<T>('POST', '/api/v1/partner/connect/token', {
      body: {
        code: params.code,
        codeVerifier: params.codeVerifier,
        workspaceUrl: params.workspaceUrl,
      },
      label: 'SendrKit connection',
    });
  }

  async signedRequest<T = Record<string, unknown>>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: {
      config?: SendrKitAuthConfig;
      query?: Record<string, string | number | boolean | undefined>;
      body?: Record<string, unknown>;
      idempotencyKey?: string;
      label?: string;
    } = {},
  ): Promise<T> {
    const url = new URL(`${this.apiBase}${path}`);
    if (options.query) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && v !== null && String(v) !== '') {
          url.searchParams.set(k, String(v));
        }
      }
    }
    if (options.config?.accountId && method === 'GET' && !url.searchParams.has('accountId')) {
      url.searchParams.set('accountId', options.config.accountId);
    }

    let bodyString: string | undefined;
    if (method !== 'GET') {
      const payloadBody =
        options.config?.accountId && !options.body?.accountId
          ? { accountId: options.config.accountId, ...(options.body || {}) }
          : (options.body || {});
      bodyString = JSON.stringify(payloadBody);
    }

    const headers: Record<string, string> = {};
    if (bodyString !== undefined) headers['Content-Type'] = 'application/json';
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    if (options.config) {
      const canonical = method === 'GET' ? `${url.pathname}${url.search}` : (bodyString || '{}');
      const signature = signWebhook(canonical, options.config.clientSecret);
      const nonce = randomBytes(16).toString('hex');
      headers['X-SendrKit-Signature'] = signature;
      headers['X-SendrKit-Nonce'] = nonce;
      headers['X-Seedly-Client-Id'] = options.config.clientId;
      if (options.config.subAccountId) {
        headers['X-Seedly-Subaccount-Id'] = options.config.subAccountId;
      }
    }

    try {
      return await this.executeFetch<T>(url.toString(), {
        method,
        headers,
        body: bodyString,
      }, options.label || 'SendrKit API');
    } catch (err) {
      const e = err as SendrKitError;
      if (e.providerStatus === 400 || e.providerStatus === 402 || e.providerStatus === 409) {
        e.status = e.providerStatus;
      }
      throw e;
    }
  }

  private async rawJsonRequest<T>(
    method: string,
    path: string,
    options: { body?: Record<string, unknown>; label?: string },
  ): Promise<T> {
    const headers: Record<string, string> = {};
    let body: string | undefined;
    if (options.body) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    return this.executeFetch<T>(`${this.apiBase}${path}`, { method, headers, body }, options.label || 'SendrKit API');
  }

  private async executeFetch<T>(url: string, init: RequestInit, label: string): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw makeSendrKitError(`${label} did not respond. Check the provider before retrying.`, 502);
    }

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const errMsg =
        (typeof obj?.error === 'string' && obj.error) ||
        (typeof obj?.message === 'string' && obj.message) ||
        `${label} rejected the request.`;
      throw makeSendrKitError(errMsg, 502, response.status, obj ?? rawText);
    }

    return parsed as T;
  }

  readonly workspace = {
    status: <T = Record<string, unknown>>(config: SendrKitAuthConfig) =>
      this.signedRequest<T>('GET', '/api/v1/partner/status', {
        config,
        label: 'SendrKit status',
      }),
    disconnect: <T = Record<string, unknown>>(config: SendrKitAuthConfig) =>
      this.signedRequest<T>('POST', '/api/v1/partner/disconnect', {
        config,
        label: 'SendrKit disconnect',
      }),
  };

  readonly voice = {
    searchNumbers: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { country?: string; type?: string; areaCode?: string } = {},
    ) =>
      this.signedRequest<T>('GET', '/api/v1/voice-provider/numbers/search', {
        config,
        query: {
          country: params.country || 'US',
          type: params.type || 'local',
          areaCode: params.areaCode || '',
        },
        label: 'Voice number search',
      }),
    purchaseNumber: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { phoneNumber: string; numberType?: string },
    ) =>
      this.signedRequest<T>('POST', '/api/v1/voice-provider/numbers/purchase', {
        config,
        body: {
          phoneNumber: params.phoneNumber,
          numberType: params.numberType || 'local',
        },
        label: 'Voice number purchase',
      }),
    updateInboundRouting: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { inboundMode: string; forwardNumber?: string },
    ) =>
      this.signedRequest<T>('POST', '/api/v1/voice-provider/inbound-routing', {
        config,
        body: {
          inboundMode: params.inboundMode,
          forwardNumber: params.forwardNumber || '',
        },
        label: 'Voice inbound routing',
      }),
    issueToken: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { externalUserId: string; provider?: string },
    ) =>
      this.signedRequest<T>('POST', '/api/v1/voice-provider/token', {
        config,
        body: { externalUserId: params.externalUserId, provider: params.provider || 'sendrkit' },
        label: 'Voice dialer token',
      }),
    issueOutboundPermit: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { callerIdNumber: string; destinationNumber: string },
    ) =>
      this.signedRequest<T>('POST', '/api/v1/voice-provider/outbound-permit', {
        config,
        body: {
          callerIdNumber: params.callerIdNumber,
          destinationNumber: params.destinationNumber,
        },
        label: 'Outbound call authorization',
      }),
    holdCall: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { callId: string; callerLeg?: string },
    ) =>
      this.signedRequest<T>('POST', `/api/v1/voice-provider/calls/${encodeURIComponent(params.callId)}/hold`, {
        config,
        body: params.callerLeg ? { callerLeg: params.callerLeg } : {},
        label: 'Call hold',
      }),
    unholdCall: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: { callId: string },
    ) =>
      this.signedRequest<T>('POST', `/api/v1/voice-provider/calls/${encodeURIComponent(params.callId)}/unhold`, {
        config,
        body: {},
        label: 'Call resume',
      }),
    transferCall: <T = Record<string, unknown>>(
      config: SendrKitAuthConfig,
      params: {
        callId: string;
        destination: string;
        mode?: string;
        extensionDigits?: string;
        callerLeg?: string;
      },
    ) =>
      this.signedRequest<T>('POST', `/api/v1/voice-provider/calls/${encodeURIComponent(params.callId)}/transfer`, {
        config,
        body: {
          destination: params.destination,
          mode: params.mode || 'cold',
          extensionDigits: params.extensionDigits || undefined,
          callerLeg: params.callerLeg || undefined,
        },
        label: 'Call transfer',
      }),
    callLogs: <T = { calls?: unknown[] }>(
      config: SendrKitAuthConfig,
      afterIsoDate: string,
    ) =>
      this.signedRequest<T>('GET', '/api/v1/voice-provider/call-logs', {
        config,
        query: { after: afterIsoDate },
        label: 'Voice call log',
      }),
    getCallerId: <T = VoiceCallerIdConfig>(
      config: SendrKitAuthConfig,
      params: { phoneNumber?: string } = {},
    ) =>
      this.signedRequest<T>('GET', '/api/v1/voice-provider/caller-id', {
        config,
        query: params.phoneNumber ? { phoneNumber: params.phoneNumber } : undefined,
        label: 'Voice caller ID',
      }),
    updateCallerId: <T = VoiceCallerIdConfig>(
      config: SendrKitAuthConfig,
      params: { callerIdName?: string; phoneNumber?: string; enabled?: boolean },
    ) =>
      this.signedRequest<T>('POST', '/api/v1/voice-provider/caller-id', {
        config,
        body: {
          ...(params.callerIdName !== undefined ? { callerIdName: params.callerIdName } : {}),
          ...(params.phoneNumber ? { phoneNumber: params.phoneNumber } : {}),
          ...(params.enabled !== undefined ? { enabled: params.enabled } : {}),
        },
        label: 'Voice caller ID update',
      }),
  };

  readonly email = {
    preflightDomain: (config: SendrKitAuthConfig, domain: string) =>
      this.signedRequest<EmailPreflightResult>('POST', '/api/v1/email/domains/preflight', {
        config,
        body: { domain },
        label: 'Email DNS preflight',
      }),
    createDomain: (
      config: SendrKitAuthConfig,
      params: { domain: string; fromEmail?: string; fromName?: string; replyToEmail?: string },
    ) =>
      this.signedRequest<EmailDomainResponse>('POST', '/api/v1/email/domains', {
        config,
        body: params,
        label: 'Email domain setup',
      }),
    verifyDomain: (config: SendrKitAuthConfig, domainId: string) =>
      this.signedRequest<EmailDomainResponse>('POST', `/api/v1/email/domains/${encodeURIComponent(domainId)}/verify`, {
        config,
        body: {},
        label: 'Email DNS verification',
      }),
    getDomainHealth: (config: SendrKitAuthConfig, domainId: string) =>
      this.signedRequest<EmailDomainResponse>('GET', `/api/v1/email/domains/${encodeURIComponent(domainId)}/health`, {
        config,
        label: 'Email domain health',
      }),
    send: (
      config: SendrKitAuthConfig,
      params: EmailSendRequest,
      options?: { idempotencyKey?: string },
    ) => {
      const correlationId = params.externalMessageId ?? params.seedlyMessageId;
      return this.signedRequest<EmailSendResponse>('POST', '/api/v1/email/send', {
        config,
        body: {
          ...params,
          ...(correlationId ? { externalMessageId: correlationId } : {}),
        } as unknown as Record<string, unknown>,
        idempotencyKey: options?.idempotencyKey,
        label: 'SendrKit Email',
      });
    },
    listSuppressions: <T = { suppressions: Array<{ email: string; reason: string }> }>(config: SendrKitAuthConfig) =>
      this.signedRequest<T>('GET', '/api/v1/email/suppressions', {
        config,
        label: 'Email suppressions',
      }),
    addSuppression: (config: SendrKitAuthConfig, params: { email: string; domainId?: string }) =>
      this.signedRequest<{ suppressed: boolean }>('POST', '/api/v1/email/suppressions', {
        config,
        body: params,
        label: 'Email suppression create',
      }),
    removeSuppression: (config: SendrKitAuthConfig, email: string) =>
      this.signedRequest<{ removed: boolean }>('DELETE', `/api/v1/email/suppressions/${encodeURIComponent(email)}`, {
        config,
        label: 'Email suppression remove',
      }),
  };

  readonly sms = {
    send: (
      config: SendrKitAuthConfig,
      params: SmsSendRequest,
      options?: { idempotencyKey?: string },
    ) => {
      const correlationId = params.externalMessageId ?? params.seedlyMessageId;
      return this.signedRequest<SmsSendResponse>('POST', '/api/v1/messaging-provider/send', {
        config,
        body: {
          ...params,
          ...(correlationId ? { externalMessageId: correlationId } : {}),
        } as unknown as Record<string, unknown>,
        idempotencyKey: options?.idempotencyKey,
        label: 'SendrKit SMS',
      });
    },
    preScanWebsite: (
      config: SendrKitAuthConfig,
      params: { websiteUrl: string; privacyPolicyUrl?: string; termsUrl?: string; brandName?: string },
    ) =>
      this.signedRequest<SmsPreScanResult>('POST', '/api/v1/messaging-provider/pre-scan', {
        config,
        body: params,
        label: 'SMS website compliance scan',
      }),
    submit10Dlc: (config: SendrKitAuthConfig, params: Record<string, unknown>) =>
      this.signedRequest<SmsComplianceStatusResult>('POST', '/api/v1/messaging-provider/10dlc', {
        config,
        body: params,
        label: '10DLC compliance submission',
      }),
    submitTollFree: (config: SendrKitAuthConfig, params: Record<string, unknown>) =>
      this.signedRequest<SmsComplianceStatusResult>('POST', '/api/v1/messaging-provider/toll-free', {
        config,
        body: params,
        label: 'Toll-Free verification submission',
      }),
    getComplianceStatus: (config: SendrKitAuthConfig, phoneNumber?: string) =>
      this.signedRequest<SmsComplianceStatusResult>('GET', '/api/v1/messaging-provider/compliance-status', {
        config,
        query: phoneNumber ? { phoneNumber } : undefined,
        label: 'SMS compliance status',
      }),
  };

  readonly calendar = {
    listConnections: (config: SendrKitAuthConfig) =>
      this.signedRequest<{ connections: CalendarConnectionSummary[] }>('GET', '/api/v1/calendar-provider/connections', {
        config,
        label: 'Calendar connections',
      }),
    getAuthorizeUrl: (
      config: SendrKitAuthConfig,
      params: { provider: DirectCalendarProvider; returnUrl: string; calendarId?: string; loginHint?: string },
    ) =>
      this.signedRequest<{ provider: DirectCalendarProvider; authorizeUrl: string; adminConsentUrl?: string }>(
        'POST',
        '/api/v1/calendar-provider/oauth/authorize',
        {
          config,
          body: params as unknown as Record<string, unknown>,
          label: 'Calendar authorization',
        },
      ),
    connectAppleIcloud: (
      config: SendrKitAuthConfig,
      params: { appleId: string; appPassword: string; calendarId?: string },
    ) =>
      this.signedRequest<{
        connected: boolean;
        provider: 'apple_icloud';
        calendars: ProviderCalendarOption[];
        connections: CalendarConnectionSummary[];
      }>('POST', '/api/v1/calendar-provider/apple-icloud/connect', {
        config,
        body: params as unknown as Record<string, unknown>,
        label: 'Apple iCloud Calendar connection',
      }),
    listProviderCalendars: (config: SendrKitAuthConfig, provider: DirectCalendarProvider) =>
      this.signedRequest<{ provider: DirectCalendarProvider; calendars: ProviderCalendarOption[] }>(
        'GET',
        '/api/v1/calendar-provider/calendars',
        {
          config,
          query: { provider },
          label: 'Provider calendars',
        },
      ),
    updateConnection: (
      config: SendrKitAuthConfig,
      provider: DirectCalendarProvider,
      params: { calendarId: string; calendarName?: string },
    ) =>
      this.signedRequest<{ updated: boolean; connections: CalendarConnectionSummary[] }>(
        'PUT',
        `/api/v1/calendar-provider/connections/${encodeURIComponent(provider)}`,
        {
          config,
          body: params as unknown as Record<string, unknown>,
          label: 'Calendar selection update',
        },
      ),
    disconnect: (config: SendrKitAuthConfig, provider: DirectCalendarProvider) =>
      this.signedRequest<{ disconnected: boolean }>(
        'DELETE',
        `/api/v1/calendar-provider/connections/${encodeURIComponent(provider)}`,
        {
          config,
          label: 'Calendar disconnect',
        },
      ),
    getFreeBusy: (
      config: SendrKitAuthConfig,
      params: { timeMin: string; timeMax: string; providers?: DirectCalendarProvider[] },
    ) =>
      this.signedRequest<{
        busy: CalendarBusyWindow[];
        errors?: Array<{ provider: DirectCalendarProvider; message: string }>;
      }>('POST', '/api/v1/calendar-provider/free-busy', {
        config,
        body: params as unknown as Record<string, unknown>,
        label: 'Calendar availability',
      }),
    listEvents: (
      config: SendrKitAuthConfig,
      params: { timeMin: string; timeMax: string; provider?: DirectCalendarProvider },
    ) =>
      this.signedRequest<{ events: CalendarEventRecord[] }>('GET', '/api/v1/calendar-provider/events', {
        config,
        query: params,
        label: 'Calendar events',
      }),
    createEvent: (config: SendrKitAuthConfig, params: CalendarEventInput) =>
      this.signedRequest<{ event: CalendarEventRecord | null; events: CalendarEventRecord[] }>(
        'POST',
        '/api/v1/calendar-provider/events',
        {
          config,
          body: params as unknown as Record<string, unknown>,
          label: 'Calendar event creation',
        },
      ),
    updateEvent: (
      config: SendrKitAuthConfig,
      eventId: string,
      params: Partial<CalendarEventInput> & { provider: DirectCalendarProvider },
    ) =>
      this.signedRequest<{ event: CalendarEventRecord }>(
        'PATCH',
        `/api/v1/calendar-provider/events/${encodeURIComponent(eventId)}`,
        {
          config,
          body: params as unknown as Record<string, unknown>,
          label: 'Calendar event update',
        },
      ),
    cancelEvent: (
      config: SendrKitAuthConfig,
      eventId: string,
      params: { provider: DirectCalendarProvider; reason?: string },
    ) =>
      this.signedRequest<{ deleted: boolean }>(
        'DELETE',
        `/api/v1/calendar-provider/events/${encodeURIComponent(eventId)}`,
        {
          config,
          body: params as unknown as Record<string, unknown>,
          label: 'Calendar event cancellation',
        },
      ),
  };
}
