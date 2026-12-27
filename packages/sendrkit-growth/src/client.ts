/**
 * Runtime-neutral (Node, Edge, Cloudflare Workers, Browser) SendrKit Growth client
 * and Web Crypto HMAC helpers. Contains zero `node:*` built-in imports.
 */
import type {
  ActivateGrowthTierRequest,
  ActivateGrowthTierResult,
  AeoVisibilitySummary,
  ApprovalItem,
  AskAiMessageResult,
  ConciergeIdentity,
  ContentCheckRule,
  DirectorySyncOverview,
  DniPoolSummary,
  GeoGridScanSummary,
  GrowthActionResult,
  GrowthBootstrapPayload,
  GrowthLocationBundle,
  GrowthLocationSummary,
  GrowthRequestSigner,
  GrowthSkillRecord,
  LoyaltyOverviewPayload,
  LoyaltyProgramConfig,
  PartnerSettlementLedger,
  PlaybookSummary,
  PresaleScanRequest,
  PresaleScanResult,
  ReviewItem,
  ReviewsBootstrapPayload,
  SendrKitGrowthAuth,
  SendrKitGrowthClientOptions,
  SendrKitGrowthError,
  SiteDiscoveryPayload,
  TeamRewardsOverview,
  WorkDoneHeatmapSummary,
  WorldContextSnapshot,
} from './types.js';

export type * from './types.js';

export function resolveSendrKitApiBase(options?: { apiUrl?: string; isStaging?: boolean }): string {
  const configured =
    options?.apiUrl?.trim() ||
    (typeof process !== 'undefined' ? process.env?.SENDRKIT_API_URL?.trim() : '');
  const isStaging =
    options?.isStaging ??
    (typeof process !== 'undefined' &&
      (process.env?.SENDRKIT_ENV === 'staging' || process.env?.SENDRKIT_STAGING === '1'));
  const base = configured || (isStaging ? 'https://api-dev.sendrkit.com' : 'https://api.sendrkit.com');
  return base.replace(/\/+$/, '');
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = aHex.toLowerCase();
  const b = bHex.toLowerCase();
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomNonce(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}`;
}

/**
 * Runtime-neutral async HMAC-SHA256 signer using Web Crypto (`crypto.subtle`).
 * Works in Cloudflare Workers, Next.js Edge, browsers, and Node 20+.
 */
export async function signGrowthWebhookWebCrypto(
  payloadString: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto subtle API is unavailable in this runtime.');
  }
  const enc = new TextEncoder();
  const key = await subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await subtle.sign('HMAC', key, enc.encode(`${timestampSec}.${payloadString}`));
  return `t=${timestampSec},v1=${toHex(new Uint8Array(sigBuf))}`;
}

/**
 * Runtime-neutral async HMAC-SHA256 webhook verifier using Web Crypto (`crypto.subtle`).
 */
export async function verifyGrowthWebhookWebCrypto(
  rawPayload: string | Uint8Array,
  headerValue: string | null | undefined,
  secret: string,
  toleranceSec = 300,
): Promise<boolean> {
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
    typeof rawPayload === 'string' ? rawPayload : new TextDecoder().decode(rawPayload);
  const expectedHeader = await signGrowthWebhookWebCrypto(payloadStr, secret, ts);
  const expectedSig = expectedHeader.split('v1=')[1] || '';
  return timingSafeHexEqual(expectedSig, sig);
}

function buildQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) return '';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export class SendrKitGrowthClient {
  private readonly baseUrl: string;
  private readonly apiPrefix: string;
  private readonly partnerPrefix: string;
  private readonly auth: SendrKitGrowthAuth;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly signRequestFn: GrowthRequestSigner;

  constructor(options: SendrKitGrowthClientOptions = {}) {
    this.baseUrl = resolveSendrKitApiBase(options);
    this.apiPrefix = (options.apiPrefix || '/api/listings').replace(/\/+$/, '');
    this.partnerPrefix = (options.partnerPrefix || '/api/v1/partner/growth').replace(/\/+$/, '');
    this.auth = options.auth || {};
    this.fetchFn = options.fetchFn || globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.signRequestFn = options.signRequest ?? signGrowthWebhookWebCrypto;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    absolutePath = false,
  ): Promise<T> {
    const requestPath = absolutePath ? path : `${this.apiPrefix}${path}`;
    const url = `${this.baseUrl}${requestPath}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (this.auth.bearerToken) headers.Authorization = `Bearer ${this.auth.bearerToken}`;
    if (this.auth.apiKey) {
      headers['X-SendrKit-Key'] = this.auth.apiKey;
      headers['X-SendrKit-Client-Id'] = this.auth.apiKey;
    }
    if (this.auth.accountId) {
      headers['X-SendrKit-Account'] = this.auth.accountId;
      headers['X-SendrKit-Subaccount-Id'] = this.auth.accountId;
    }

    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.auth.partnerSecret) {
      headers['X-SendrKit-Nonce'] = randomNonce();
      const signTarget = method === 'GET' ? requestPath : payload ?? '';
      headers['X-SendrKit-Signature'] = await this.signRequestFn(signTarget, this.auth.partnerSecret);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        data = { raw: text };
      }
      if (!res.ok) {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : `SendrKit request failed (${res.status})`;
        const err = new Error(errMsg) as SendrKitGrowthError;
        err.status = res.status;
        err.code = typeof data?.code === 'string' ? data.code : undefined;
        err.details = data;
        throw err;
      }
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }

  bootstrap(locationId?: string): Promise<GrowthBootstrapPayload> {
    return this.request<GrowthBootstrapPayload>(
      'GET',
      `${this.partnerPrefix}/bootstrap${buildQuery({ locationId })}`,
      undefined,
      true,
    );
  }

  readonly presale = {
    scan: (payload: PresaleScanRequest) =>
      this.request<PresaleScanResult>('POST', `${this.partnerPrefix}/presale-scan`, payload, true),
  };

  readonly tiers = {
    activate: (payload: ActivateGrowthTierRequest) =>
      this.request<ActivateGrowthTierResult>(
        'POST',
        `${this.partnerPrefix}/activate-tier`,
        payload,
        true,
      ),
  };

  readonly locations = {
    list: () => this.request<{ locations: GrowthLocationSummary[] }>('GET', '/locations'),
    getBundle: (locationId: string) =>
      this.request<GrowthLocationBundle>('GET', `/locations/${encodeURIComponent(locationId)}`),
    sync: (locationId: string) =>
      this.request<GrowthActionResult>('POST', `/locations/${encodeURIComponent(locationId)}/sync`, {}),
  };

  readonly directories = {
    overview: (locationId: string) =>
      this.request<DirectorySyncOverview>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/directories`,
      ),
    autoHeal: (locationId: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/directories/auto-heal`,
        {},
      ),
  };

  readonly reviews = {
    bootstrap: (locationId: string) =>
      this.request<ReviewsBootstrapPayload>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/reputation/bootstrap`,
      ),
    list: (locationId: string, params?: { status?: string; sort?: string; limit?: number }) =>
      this.request<{ reviews: ReviewItem[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/reputation/reviews${buildQuery(params)}`,
      ),
    approveReply: (locationId: string, reviewId: string, replyText: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/reputation/reviews/${encodeURIComponent(reviewId)}/approve`,
        { replyText },
      ),
  };

  readonly teamRewards = {
    leaderboard: (locationId: string) =>
      this.request<TeamRewardsOverview>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/team-rewards`,
      ),
  };

  readonly aeo = {
    overview: (locationId: string) =>
      this.request<AeoVisibilitySummary>('GET', `/locations/${encodeURIComponent(locationId)}/aeo`),
    runSweep: (locationId: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/aeo/sweep`,
        {},
      ),
    remediate: (locationId: string, payload: Record<string, unknown>) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/aeo/remediate`,
        payload,
      ),
  };

  readonly geogrid = {
    list: (locationId: string) =>
      this.request<{ scans: GeoGridScanSummary[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/geogrid`,
      ),
    runScan: (
      locationId: string,
      payload: { keyword: string; gridSize?: string; radiusMiles?: number },
    ) =>
      this.request<GeoGridScanSummary>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/geogrid/scan`,
        payload,
      ),
  };

  readonly websiteDni = {
    getPool: (locationId: string) =>
      this.request<DniPoolSummary>('GET', `/locations/${encodeURIComponent(locationId)}/dni-pool`),
    updatePool: (locationId: string, payload: Record<string, unknown>) =>
      this.request<DniPoolSummary>(
        'PUT',
        `/locations/${encodeURIComponent(locationId)}/dni-pool`,
        payload,
      ),
    mintWebPersonMagicLink: (
      locationId: string,
      payload: { recipientEmail?: string; expectedDomain?: string },
    ) =>
      this.request<{ ok?: boolean; magicLinkUrl?: string; expiresAt?: string }>(
        'POST',
        `/api/sites/locations/${encodeURIComponent(locationId)}/web-person-magic-link`,
        payload,
        true,
      ),
  };

  readonly playbooks = {
    list: (locationId: string) =>
      this.request<{ playbooks: PlaybookSummary[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/playbooks`,
      ),
    create: (locationId: string, payload: Record<string, unknown>) =>
      this.request<PlaybookSummary>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/playbooks`,
        payload,
      ),
    rehearse: (locationId: string, playbookId: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/playbooks/${encodeURIComponent(playbookId)}/rehearse`,
        {},
      ),
    run: (locationId: string, playbookId: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/playbooks/${encodeURIComponent(playbookId)}/run`,
        {},
      ),
    heatmap30d: (locationId: string) =>
      this.request<WorkDoneHeatmapSummary>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/work-done-heatmap`,
      ),
  };

  readonly approvals = {
    list: (locationId: string, queue?: string) =>
      this.request<{ approvals: ApprovalItem[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/approvals${buildQuery({ queue })}`,
      ),
    decide: (
      locationId: string,
      runId: string,
      payload: {
        expectedVersionPin: number;
        decision: 'approve' | 'return' | 'reject';
        revisionFeedback?: string;
      },
    ) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/approvals/${encodeURIComponent(runId)}/decide`,
        payload,
      ),
    mintMagicLink: (locationId: string, runId: string) =>
      this.request<{ ok?: boolean; url?: string; expiresAt?: string }>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/approvals/${encodeURIComponent(runId)}/magic-link`,
        {},
      ),
    rollback: (locationId: string, runId: string, reason?: string) =>
      this.request<GrowthActionResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/approvals/${encodeURIComponent(runId)}/rollback`,
        { reason },
      ),
  };

  readonly skills = {
    list: (locationId: string) =>
      this.request<{ skills: GrowthSkillRecord[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/skills`,
      ),
    save: (locationId: string, payload: Record<string, unknown>) =>
      this.request<GrowthSkillRecord>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/skills`,
        payload,
      ),
  };

  readonly contentChecks = {
    list: (locationId: string) =>
      this.request<{ rules: ContentCheckRule[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/content-checks`,
      ),
    save: (locationId: string, payload: Record<string, unknown>) =>
      this.request<ContentCheckRule>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/content-checks`,
        payload,
      ),
  };

  readonly worldContext = {
    get: (locationId: string) =>
      this.request<WorldContextSnapshot>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/world-context`,
      ),
    refresh: (locationId: string) =>
      this.request<WorldContextSnapshot>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/world-context/refresh`,
        {},
      ),
  };

  readonly concierge = {
    listIdentities: (locationId: string) =>
      this.request<{ identities: ConciergeIdentity[] }>(
        'GET',
        `/locations/${encodeURIComponent(locationId)}/concierge`,
      ),
    registerIdentity: (locationId: string, payload: Record<string, unknown>) =>
      this.request<ConciergeIdentity>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/concierge/identities`,
        payload,
      ),
    simulate: (
      locationId: string,
      payload: { message: string; channel?: string; confirmAction?: boolean },
    ) =>
      this.request<AskAiMessageResult>(
        'POST',
        `/locations/${encodeURIComponent(locationId)}/concierge/simulate`,
        payload,
      ),
  };

  readonly loyalty = {
    overview: (locationId: string) =>
      this.request<LoyaltyOverviewPayload>(
        'GET',
        `${this.partnerPrefix}/loyalty${buildQuery({ locationId })}`,
        undefined,
        true,
      ),
    saveConfig: (locationId: string, payload: LoyaltyProgramConfig) =>
      this.request<GrowthActionResult>(
        'POST',
        `${this.partnerPrefix}/loyalty/config`,
        { locationId, ...payload },
        true,
      ),
    adjustMemberPoints: (
      locationId: string,
      memberId: string,
      payload: { deltaPoints: number; reason: string },
    ) =>
      this.request<GrowthActionResult>(
        'POST',
        `${this.partnerPrefix}/loyalty/members/${encodeURIComponent(memberId)}/adjust`,
        { locationId, ...payload },
        true,
      ),
    processRedemption: (
      locationId: string,
      memberId: string,
      payload: { rewardId: string; pointsCost: number },
    ) =>
      this.request<GrowthActionResult>(
        'POST',
        `${this.partnerPrefix}/loyalty/members/${encodeURIComponent(memberId)}/redeem`,
        { locationId, ...payload },
        true,
      ),
  };

  readonly askAi = {
    send: (payload: {
      locationId: string;
      message: string;
      confirmedActionId?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    }) =>
      this.request<AskAiMessageResult>('POST', `${this.partnerPrefix}/ask-ai`, payload, true),
  };

  readonly settlement = {
    getMonthlyLedger: (billingMonth: string) =>
      this.request<PartnerSettlementLedger>(
        'GET',
        `/api/partner-settlement/ledger${buildQuery({ billingMonth })}`,
        undefined,
        true,
      ),
  };

  readonly siteDiscovery = {
    fetchByDomain: (domain: string) =>
      this.request<SiteDiscoveryPayload>(
        'GET',
        `/api/public/listings/site-discovery${buildQuery({ domain })}`,
        undefined,
        true,
      ),
    reportBotHit: (payload: {
      domain: string;
      userAgent: string;
      path: string;
      statusCode: number;
      bytesSent?: number;
    }) =>
      this.request<GrowthActionResult>(
        'POST',
        '/api/public/listings/site-discovery/bot-telemetry',
        payload,
        true,
      ),
  };
}
