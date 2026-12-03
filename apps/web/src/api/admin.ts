import { clearAccessToken, getAccessToken } from './clinician';

export interface AdminMetrics {
  generatedAt: string;
  uptimeSeconds: number;
  auditedSessionCount: number;
  auditEventCount: number;
  auditChainHeadSequence: number;
  apiP95LatencyMs: number | null;
  apiLatencySampleCount: number;
  latencyServices: Array<{
    name: string;
    p95Ms: number | null;
    sampleCount: number;
    slaMs: number;
  }>;
  devices: Array<{
    id: string;
    name: string;
    testCodes: string[];
    status: string;
    source: string;
    lastTestAt: string | null;
    deviceId: string | null;
    calibrationStatus: string;
    lastCalibratedAt: string | null;
  }>;
  backup: {
    providerStatus: string;
    lastDrillAt: string | null;
    lastDrillStatus: string;
  };
}

export interface AdminAuditResponse {
  checkedAt: string;
  verification: {
    verified: boolean;
    eventCount: number;
    firstInvalidSequence: number | null;
  };
  events: Array<{
    sequence: number;
    timestamp: string;
    actor: string;
    eventType: string;
    sessionId: string | null;
    prevHash: string;
    hash: string;
    hashStatus: 'VERIFIED HASH' | 'UNVERIFIED HASH';
  }>;
}

export interface AdminSystemConfig {
  environment: string;
  databaseProvider: string;
  authentication: {
    accessTokenLifetimeMinutes: number;
    otpDelivery: string;
    mockOidcEnabled: boolean;
  };
  security: {
    photoAtRestEncryption: string;
    reportSignature: string;
    triageRulesetVersion: string;
  };
  integrations: {
    deviceAdapters: string;
    imageModel: string;
    backupProvider: string;
  };
}

export interface RestoreDrillResult {
  status: 'BLOCKED' | 'FAILED';
  requestedAt: string;
  actualRestorePerformed: false;
  restoreProviderConfigured: false;
  databaseIntegrity: 'PASSED' | 'FAILED';
  auditChainVerified: boolean;
  auditEventCount: number;
  firstInvalidAuditSequence: number | null;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function readJson(response: Response): Promise<unknown> {
  let body: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new Error('The admin API returned an invalid response.');
    }
  }
  if (!response.ok) {
    if (response.status === 401) {
      clearAccessToken();
    }
    const message =
      isRecord(body) && typeof body.error === 'string'
        ? body.error
        : isRecord(body) && typeof body.message === 'string'
          ? body.message
          : `The admin request failed (${response.status}).`;
    throw new Error(message);
  }
  return body;
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const headers = new Headers(init?.headers);
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return readJson(
    await fetch(path, {
      ...init,
      headers,
    }),
  );
}

function isLatencyService(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    (typeof value.p95Ms === 'number' || value.p95Ms === null) &&
    typeof value.sampleCount === 'number' &&
    typeof value.slaMs === 'number'
  );
}

function isDevice(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    Array.isArray(value.testCodes) &&
    value.testCodes.every((code) => typeof code === 'string') &&
    typeof value.status === 'string' &&
    typeof value.source === 'string' &&
    (typeof value.lastTestAt === 'string' || value.lastTestAt === null) &&
    (typeof value.deviceId === 'string' || value.deviceId === null) &&
    typeof value.calibrationStatus === 'string' &&
    (typeof value.lastCalibratedAt === 'string' ||
      value.lastCalibratedAt === null)
  );
}

export async function getAdminMetrics(): Promise<AdminMetrics> {
  const body = await requestJson('/api/admin/metrics');
  if (
    !isRecord(body) ||
    typeof body.generatedAt !== 'string' ||
    typeof body.uptimeSeconds !== 'number' ||
    typeof body.auditedSessionCount !== 'number' ||
    typeof body.auditEventCount !== 'number' ||
    typeof body.auditChainHeadSequence !== 'number' ||
    (typeof body.apiP95LatencyMs !== 'number' &&
      body.apiP95LatencyMs !== null) ||
    typeof body.apiLatencySampleCount !== 'number' ||
    !Array.isArray(body.latencyServices) ||
    !body.latencyServices.every(isLatencyService) ||
    !Array.isArray(body.devices) ||
    !body.devices.every(isDevice) ||
    !isRecord(body.backup) ||
    typeof body.backup.providerStatus !== 'string' ||
    (typeof body.backup.lastDrillAt !== 'string' &&
      body.backup.lastDrillAt !== null) ||
    typeof body.backup.lastDrillStatus !== 'string'
  ) {
    throw new Error('The admin API returned invalid operational metrics.');
  }
  return body as unknown as AdminMetrics;
}

export async function getAdminAudit(
  limit = 100,
): Promise<AdminAuditResponse> {
  const body = await requestJson(
    `/api/admin/audit?limit=${encodeURIComponent(String(limit))}`,
  );
  if (
    !isRecord(body) ||
    typeof body.checkedAt !== 'string' ||
    !isRecord(body.verification) ||
    typeof body.verification.verified !== 'boolean' ||
    typeof body.verification.eventCount !== 'number' ||
    (typeof body.verification.firstInvalidSequence !== 'number' &&
      body.verification.firstInvalidSequence !== null) ||
    !Array.isArray(body.events) ||
    !body.events.every(
      (event) =>
        isRecord(event) &&
        typeof event.sequence === 'number' &&
        typeof event.timestamp === 'string' &&
        typeof event.actor === 'string' &&
        typeof event.eventType === 'string' &&
        (typeof event.sessionId === 'string' || event.sessionId === null) &&
        typeof event.prevHash === 'string' &&
        typeof event.hash === 'string' &&
        (event.hashStatus === 'VERIFIED HASH' ||
          event.hashStatus === 'UNVERIFIED HASH'),
    )
  ) {
    throw new Error('The admin API returned invalid audit data.');
  }
  return body as unknown as AdminAuditResponse;
}

export async function exportAdminAudit(
  format: 'json' | 'csv',
): Promise<Blob> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(
    `/api/admin/audit?format=${format}&limit=10000`,
    { headers },
  );
  if (!response.ok) {
    const body = await readJson(response);
    throw new Error(
      isRecord(body) && typeof body.error === 'string'
        ? body.error
        : isRecord(body) && typeof body.message === 'string'
          ? body.message
          : `The audit export failed (${response.status}).`,
    );
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (
    format === 'csv'
      ? !contentType.includes('text/csv')
      : !contentType.includes('application/json')
  ) {
    throw new Error('The admin API returned an invalid audit export.');
  }
  return response.blob();
}

export async function getAdminSystemConfig(): Promise<AdminSystemConfig> {
  const body = await requestJson('/api/admin/system-config');
  if (
    !isRecord(body) ||
    typeof body.environment !== 'string' ||
    typeof body.databaseProvider !== 'string' ||
    !isRecord(body.authentication) ||
    typeof body.authentication.accessTokenLifetimeMinutes !== 'number' ||
    typeof body.authentication.otpDelivery !== 'string' ||
    typeof body.authentication.mockOidcEnabled !== 'boolean' ||
    !isRecord(body.security) ||
    typeof body.security.photoAtRestEncryption !== 'string' ||
    typeof body.security.reportSignature !== 'string' ||
    typeof body.security.triageRulesetVersion !== 'string' ||
    !isRecord(body.integrations) ||
    typeof body.integrations.deviceAdapters !== 'string' ||
    typeof body.integrations.imageModel !== 'string' ||
    typeof body.integrations.backupProvider !== 'string'
  ) {
    throw new Error('The admin API returned invalid system configuration.');
  }
  return body as unknown as AdminSystemConfig;
}

export async function runRestoreDrill(): Promise<RestoreDrillResult> {
  const body = await requestJson('/api/admin/restore-drill', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (
    !isRecord(body) ||
    (body.status !== 'BLOCKED' && body.status !== 'FAILED') ||
    typeof body.requestedAt !== 'string' ||
    body.actualRestorePerformed !== false ||
    body.restoreProviderConfigured !== false ||
    (body.databaseIntegrity !== 'PASSED' &&
      body.databaseIntegrity !== 'FAILED') ||
    typeof body.auditChainVerified !== 'boolean' ||
    typeof body.auditEventCount !== 'number' ||
    (typeof body.firstInvalidAuditSequence !== 'number' &&
      body.firstInvalidAuditSequence !== null) ||
    typeof body.message !== 'string'
  ) {
    throw new Error('The admin API returned an invalid restore drill result.');
  }
  return body as unknown as RestoreDrillResult;
}
