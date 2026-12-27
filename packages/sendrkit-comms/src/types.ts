export type SendrKitHeaders = Record<string, string | string[] | undefined>;

export interface SendrKitAuthConfig {
  accountId: string;
  clientId: string;
  clientSecret: string;
  subAccountId?: string;
}

export interface SendrKitClientOptions {
  apiBase?: string;
  isStaging?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface SendrKitError extends Error {
  status: number;
  providerStatus?: number;
  details?: unknown;
}

export interface EmailPreflightResult {
  rootDomain: string;
  recommendedDomain: string;
  onboardingMode: 'ns_delegation' | 'manual_fallback';
  registrarProvider: string;
  supportsSubdomainNs: boolean;
  supportsDomainConnect: boolean;
  domainConnectProvider?: string | null;
  existingMxProvider?: string | null;
  hasRootDmarc: boolean;
}

export interface EmailDnsFallbackRecord {
  purpose: string;
  recordType: string;
  host: string;
  value: string;
  priority?: number | null;
  required: boolean;
  status: string;
}

export interface EmailDomainResponse {
  domainId: string;
  domain: string;
  rootDomain: string;
  fromEmail: string;
  fromName?: string | null;
  replyToEmail: string;
  onboardingMode: 'ns_delegation' | 'manual_fallback';
  registrarProvider: string;
  supportsSubdomainNs: boolean;
  nameservers?: string[];
  fallbackRecords?: EmailDnsFallbackRecord[];
  existingMxProvider?: string | null;
  hasRootDmarc: boolean;
  status: string;
  usableForSending: boolean;
  usableForInbound: boolean;
  dmarcSummary?: {
    reports30d: number;
    totalMessages30d: number;
    dkimPassCount30d: number;
    spfPassCount30d: number;
    spoofFailCount30d: number;
  };
}

export interface EmailAttachmentInput {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface EmailSendRequest {
  from: string;
  fromName?: string;
  to: string;
  replyTo?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  attachments?: EmailAttachmentInput[];
  rfcMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  externalMessageId?: string;
  /** @deprecated Use `externalMessageId` instead. */
  seedlyMessageId?: string;
  sandbox?: boolean;
}

export interface EmailSendResponse {
  messageId: string;
  status: string;
  rfcMessageId?: string | null;
  billedAmountUsd?: number;
  uploadedAttachments?: Array<{
    url: string;
    contentType: string;
    filename: string;
    sizeBytes: number;
  }>;
}

export type ComplianceStatus =
  | 'not_started'
  | 'otp_required'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'suspended';

export interface SmsPreScanCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface SmsPreScanAutoFill {
  dbaName?: string;
  industry?: string;
  privacyUrl?: string;
  termsUrl?: string;
  contactUrl?: string;
  purpose?: string;
  consentFlow?: string;
  sampleOne?: string;
  sampleTwo?: string;
  sampleThree?: string;
  subUsecases?: string[];
}

export interface SmsPreScanResult {
  passed: boolean;
  score: number;
  checks: SmsPreScanCheck[];
  discoveredUrls?: {
    websiteUrl: string;
    contactUrl?: string | null;
    privacyPolicyUrl?: string | null;
    termsUrl?: string | null;
    formUrl?: string | null;
  };
  autoFill?: SmsPreScanAutoFill;
  stagedVoiceAgent?: {
    triggered: boolean;
    agentId?: string | null;
    mode: 'fastboot_staged';
  };
  suggestedOptInDisclosure?: string;
  suggestedTransactionalDisclosure?: string;
  suggestedMarketingDisclosure?: string;
  suggestedPrivacyClause?: string;
}

export interface SmsComplianceStage {
  id: string;
  label: string;
  status: 'completed' | 'in_progress' | 'action_required' | 'failed' | 'not_started';
  detail: string;
}

export interface SmsComplianceStatusResult {
  type: 'none' | '10dlc' | 'toll_free';
  complianceStatus: ComplianceStatus;
  phoneNumber?: string | null;
  rejectionReason?: string | null;
  fixSuggestions?: string[];
  brandStatus?: string | null;
  campaignStatus?: string | null;
  vettingStatus?: string | null;
  subUsecases?: string[];
  stages?: SmsComplianceStage[];
  lastCheckedAt?: string;
  verificationId?: string | null;
  updatedAt?: string;
}

export interface SmsSendRequest {
  from: string;
  to: string;
  text: string;
  mediaUrls?: string[];
  externalMessageId?: string;
  /** @deprecated Use `externalMessageId` instead. */
  seedlyMessageId?: string;
}

export interface SmsSendResponse {
  messageId: string;
  status: string;
  segments: number;
  encoding?: 'GSM-7' | 'UCS-2';
  billedAmountUsd?: number;
}

export type DirectCalendarProvider = 'google' | 'microsoft' | 'calendly' | 'apple_icloud';

export interface CalendarConnectionSummary {
  provider: DirectCalendarProvider;
  connected: boolean;
  configuredOnServer: boolean;
  status: 'active' | 'expired' | 'revoked' | 'error' | 'not_connected';
  email: string | null;
  calendarId: string | null;
  calendarName: string | null;
  webhookActive: boolean;
  webhookExpiresAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

export interface ProviderCalendarOption {
  id: string;
  name: string;
  primary?: boolean;
  accessRole?: string;
  timezone?: string | null;
  durationMinutes?: number | null;
  schedulingUrl?: string | null;
}

export interface CalendarBusyWindow {
  start: string;
  end: string;
  provider: DirectCalendarProvider;
  calendarId?: string;
}

export interface CalendarEventInput {
  provider?: DirectCalendarProvider;
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  timezone?: string;
  location?: string;
  attendeeEmail?: string;
  attendeeName?: string;
  attendeePhone?: string;
  tentative?: boolean;
  createOnlineMeeting?: boolean;
  calendarId?: string;
  externalAppointmentId?: string;
}

export interface CalendarEventRecord {
  provider: DirectCalendarProvider;
  eventId: string;
  calendarId: string;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  timezone?: string | null;
  location?: string | null;
  meetingUrl?: string | null;
  status: 'scheduled' | 'confirmed' | 'cancelled' | 'tentative';
  attendeeEmail?: string | null;
  attendeeName?: string | null;
  attendeePhone?: string | null;
  htmlLink?: string | null;
}

export interface VoiceCallerIdConfig {
  provider: string;
  phone_number: string;
  caller_id_name: string | null;
  suggested_caller_id_name?: string | null;
  max_length: number;
  cnam_listing_enabled: boolean;
  cnam_status: 'active' | 'pending' | 'not_configured' | string;
  caller_id_lookup_enabled?: boolean;
  stir_shaken_status: string;
  spam_screening?: string;
  hd_voice_enabled?: boolean;
  updated_at?: string | null;
  propagation_note?: string;
}
