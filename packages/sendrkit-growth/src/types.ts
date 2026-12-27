export interface SendrKitGrowthAuth {
  bearerToken?: string;
  apiKey?: string;
  accountId?: string;
  locationId?: string;
  partnerSecret?: string;
}

export type GrowthRequestSigner = (payloadString: string, secret: string) => string | Promise<string>;

export interface SendrKitGrowthClientOptions {
  apiUrl?: string;
  isStaging?: boolean;
  apiPrefix?: string;
  partnerPrefix?: string;
  auth?: SendrKitGrowthAuth;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  signRequest?: GrowthRequestSigner;
}

export interface SendrKitGrowthError extends Error {
  status: number;
  code?: string;
  details?: unknown;
}

export interface GrowthLocationSummary {
  id: string;
  name: string;
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  status?: string;
  [key: string]: unknown;
}

export interface GrowthLocationBundle {
  location: GrowthLocationSummary;
  directories?: DirectorySyncOverview;
  reviews?: ReviewsBootstrapPayload;
  aeo?: AeoVisibilitySummary;
  geogrid?: GeoGridScanSummary[];
  [key: string]: unknown;
}

export interface DirectorySyncEntry {
  directory: string;
  status: string;
  url?: string | null;
  driftDetected?: boolean;
  lastSyncedAt?: string | null;
}

export interface DirectorySyncOverview {
  syncedCount: number;
  totalCount: number;
  healthScore?: number | null;
  driftCount?: number;
  directories: DirectorySyncEntry[];
  [key: string]: unknown;
}

export interface ReviewItem {
  id: string;
  source: string;
  authorName: string;
  rating: number;
  comment?: string | null;
  replyText?: string | null;
  draftReply?: string | null;
  status?: string;
  createdAt?: string;
  [key: string]: unknown;
}

export interface ReviewsBootstrapPayload {
  averageRating: number | null;
  totalReviews: number;
  unansweredCount?: number;
  reviews: ReviewItem[];
  [key: string]: unknown;
}

export interface GeoGridNode {
  row: number;
  col: number;
  lat: number;
  lng: number;
  rank: number | null;
  competitorTop?: string | null;
}

export interface GeoGridScanSummary {
  id?: string;
  keyword: string;
  gridSize: string;
  arp: number | null;
  atrp?: number | null;
  solvPct: number | null;
  scannedAt?: string;
  nodes: GeoGridNode[];
}

export interface AeoEngineScore {
  engine: string;
  label: string;
  score: number | null;
  citedCount?: number;
  totalPrompts?: number;
  delta?: number | null;
}

export interface AeoVisibilitySummary {
  overallScore: number | null;
  saivPct?: number | null;
  splitBrainDetected?: boolean;
  stagingLeakDetected?: boolean;
  engines: AeoEngineScore[];
  sweptAt?: string | null;
}

export interface DniPoolSummary {
  enabled: boolean;
  poolSize?: number;
  numbers?: Array<{
    phoneNumber: string;
    channel?: string;
    active?: boolean;
  }>;
  [key: string]: unknown;
}

export interface PlaybookSummary {
  id: string;
  name: string;
  status: string;
  cadence?: string | null;
  lastRunAt?: string | null;
  [key: string]: unknown;
}

export interface ApprovalItem {
  runId: string;
  title: string;
  status: string;
  versionPin: number;
  summary?: string | null;
  createdAt?: string;
  [key: string]: unknown;
}

export interface WorkDoneHeatmapDay {
  date: string;
  totalActions: number;
  byCategory: Record<string, number>;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface WorkDoneHeatmapSummary {
  days: WorkDoneHeatmapDay[];
  totalActions30d: number;
  activeDays30d: number;
}

export interface GrowthSkillRecord {
  id?: string;
  name: string;
  enabled: boolean;
  instructions?: string;
  [key: string]: unknown;
}

export interface ContentCheckRule {
  id?: string;
  name: string;
  severity?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

export interface WorldContextSnapshot {
  weather?: Record<string, unknown> | null;
  demographics?: Record<string, unknown> | null;
  events?: Array<Record<string, unknown>>;
  refreshedAt?: string | null;
  [key: string]: unknown;
}

export interface ConciergeIdentity {
  id: string;
  channel: string;
  handle: string;
  verified?: boolean;
  [key: string]: unknown;
}

export interface TeamRewardMember {
  id?: string;
  name: string;
  mentionsCount: number;
  averageRating?: number | null;
  points?: number;
  [key: string]: unknown;
}

export interface TeamRewardsOverview {
  leaderboard: TeamRewardMember[];
  totalMentions30d?: number;
  [key: string]: unknown;
}

export interface LoyaltyMemberRecord {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  pointsBalance: number;
  lifetimePoints: number;
  tierName: string;
  visitCount: number;
  lastActivityAt?: string | null;
  walletPassActive?: boolean;
  activities?: Array<{
    id: string;
    kind: 'earn' | 'redeem' | 'adjust' | 'referral';
    pointsDelta: number;
    description: string;
    createdAt: string;
  }>;
}

export interface LoyaltyProgramConfig {
  programName: string;
  pointsPerDollar: number;
  welcomeBonus: number;
  passColorHex?: string;
  headlinePerk?: string;
}

export interface LoyaltyOverviewPayload {
  activated: boolean;
  configured: boolean;
  config?: LoyaltyProgramConfig | null;
  stats: {
    activeMembers: number;
    pointsIssued30d: number;
    redemptions30d: number;
    estimatedLoyaltyRevenueCents: number;
    repeatVisitLiftPct: number;
  };
  members: LoyaltyMemberRecord[];
}

export interface PresaleScanRequest {
  businessName: string;
  website?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  keyword?: string;
}

export interface PresaleScanResult {
  foundCount: number;
  totalChecked: number;
  gapCount: number;
  rating?: number | null;
  reviewCount?: number | null;
  directories: Array<{
    name: string;
    status: string;
    detail?: string;
  }>;
  sampleReview?: {
    author: string;
    rating: number;
    text: string;
    draftReplies?: Record<string, string>;
  } | null;
  mapPins?: Array<{
    label: string;
    rank: number | null;
  }>;
  [key: string]: unknown;
}

export interface ActivateGrowthTierRequest {
  tierId: string;
  locationId?: string;
  billingCycle?: 'monthly' | 'annual';
  [key: string]: unknown;
}

export interface ActivateGrowthTierResult {
  ok?: boolean;
  activated?: boolean;
  tierId?: string;
  checkoutUrl?: string | null;
  status?: string;
  [key: string]: unknown;
}

export interface GrowthBootstrapPayload {
  connected?: boolean;
  activeTier?: string | null;
  locationId?: string | null;
  activePillars?: string[];
  bundleUnlocked?: boolean;
  [key: string]: unknown;
}

export interface PartnerSettlementLedger {
  billingMonth: string;
  totalPayoutCents?: number;
  entries?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface AskAiMessageResult {
  reply: string;
  requiresConfirmation?: boolean;
  pendingAction?: {
    actionId: string;
    toolName: string;
    summary: string;
    payload: Record<string, unknown>;
  } | null;
  cards?: Array<{
    id: string;
    title: string;
    detail: string;
    actionLabel?: string;
  }>;
}

export interface SiteDiscoveryPayload {
  domain: string;
  verified: boolean;
  isStaging: boolean;
  llmsTxt: string;
  llmsFullTxt: string;
  indexNowKey?: string | null;
  sameAsJsonLd?: Record<string, unknown> | null;
}

export interface GrowthActionResult {
  ok: boolean;
  [key: string]: unknown;
}
