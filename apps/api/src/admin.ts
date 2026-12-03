import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from './asyncRoute.js';
import { appendAuditEvent, verifyAuditChain } from './auditChain.js';
import { authenticate, requireRole } from './auth.js';
import { getConfig } from './config.js';
import { prisma } from './database.js';
import { getLatencySummary } from './requestMetrics.js';

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10_000).default(100),
  format: z.enum(['json', 'csv']).default('json'),
});

const deviceTestCodes = [
  'HB',
  'LIPID',
  'HBA1C',
  'RBS',
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'SPO2',
] as const;

const deviceDefinitions = [
  { id: 'hb', name: 'Hb', testCodes: ['HB'] },
  { id: 'lipid', name: 'Lipid', testCodes: ['LIPID'] },
  { id: 'hba1c', name: 'HbA1c', testCodes: ['HBA1C'] },
  { id: 'rbs', name: 'RBS', testCodes: ['RBS'] },
  {
    id: 'bp',
    name: 'Blood pressure',
    testCodes: ['BP_SYSTOLIC', 'BP_DIASTOLIC'],
  },
  { id: 'spo2', name: 'SpO2', testCodes: ['SPO2'] },
] as const;

interface AuditRow {
  sequence: number;
  timestamp: string;
  actor: string;
  eventType: string;
  sessionId: string | null;
  prevHash: string;
  hash: string;
  hashStatus: 'VERIFIED HASH' | 'UNVERIFIED HASH';
}

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get(
  '/metrics',
  asyncRoute(async (_request, response) => {
    const [
      auditedSessionRows,
      auditEventCount,
      chainState,
      latestReads,
      latestPhoto,
      latestDrill,
    ] = await Promise.all([
      prisma.$queryRaw<Array<{ sessionCount: bigint | number }>>(
        Prisma.sql`SELECT COUNT(DISTINCT "sessionId") AS "sessionCount" FROM "AuditEvent" WHERE "sessionId" IS NOT NULL`,
      ),
      prisma.auditEvent.count(),
      prisma.auditChainState.findUnique({ where: { id: 1 } }),
      Promise.all(
        deviceTestCodes.map((testCode) =>
          prisma.deviceReading.findFirst({
            where: { testCode, source: 'AUTO' },
            orderBy: { timestamp: 'desc' },
            select: {
              testCode: true,
              timestamp: true,
              deviceId: true,
            },
          }),
        ),
      ),
      prisma.photo.findFirst({
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      prisma.auditEvent.findFirst({
        where: { eventType: 'ADMIN_RESTORE_DRILL' },
        orderBy: { sequence: 'desc' },
        select: { timestamp: true, payload: true },
      }),
    ]);

    const latestByTest = new Map(
      latestReads
        .filter((reading) => reading !== null)
        .map((reading) => [reading.testCode, reading]),
    );
    const devices = [
      ...deviceDefinitions.map((definition) => {
        const readings = definition.testCodes
          .map((testCode) => latestByTest.get(testCode))
          .filter((reading) => reading !== undefined);
        const latest = readings.reduce<
          (typeof readings)[number] | undefined
        >(
          (current, reading) =>
            !current || reading.timestamp > current.timestamp
              ? reading
              : current,
          undefined,
        );
        return {
          ...definition,
          status: 'SIMULATOR',
          source: 'VINEXA demo simulator',
          lastTestAt: latest?.timestamp.toISOString() ?? null,
          deviceId: latest?.deviceId ?? null,
          calibrationStatus: 'NOT_TRACKED',
          lastCalibratedAt: null,
        };
      }),
      {
        id: 'kiosk-camera',
        name: 'Kiosk camera',
        testCodes: [],
        status: 'TELEMETRY_UNAVAILABLE',
        source: 'Browser-managed camera; server telemetry is not configured',
        lastTestAt: latestPhoto?.createdAt.toISOString() ?? null,
        deviceId: null,
        calibrationStatus: 'NOT_TRACKED',
        lastCalibratedAt: null,
      },
    ];

    const latency = getLatencySummary();
    const backupStatus = latestDrill
      ? (() => {
          try {
            const payload: unknown = JSON.parse(latestDrill.payload);
            return typeof payload === 'object' && payload !== null &&
              'status' in payload &&
              typeof payload.status === 'string'
              ? payload.status
              : 'UNVERIFIABLE';
          } catch {
            return 'UNVERIFIABLE';
          }
        })()
      : 'NOT_RUN';

    response.set('Cache-Control', 'no-store, private');
    response.json({
      generatedAt: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      auditedSessionCount: Number(auditedSessionRows[0]?.sessionCount ?? 0),
      auditEventCount,
      auditChainHeadSequence: chainState?.sequence ?? 0,
      apiP95LatencyMs: latency.apiP95Ms,
      apiLatencySampleCount: latency.apiSampleCount,
      latencyServices: latency.services,
      devices,
      backup: {
        providerStatus: 'NOT_CONFIGURED',
        lastDrillAt: latestDrill?.timestamp.toISOString() ?? null,
        lastDrillStatus: backupStatus,
      },
    });
  }),
);

adminRouter.get(
  '/audit',
  asyncRoute(async (request, response) => {
    const parsed = auditQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      response.status(400).json({ error: 'Invalid audit export options.' });
      return;
    }

    const [verification, events] = await Promise.all([
      verifyAuditChain(),
      prisma.auditEvent.findMany({
        orderBy: { sequence: 'desc' },
        take: parsed.data.limit,
        select: {
          sequence: true,
          timestamp: true,
          actor: true,
          eventType: true,
          sessionId: true,
          prevHash: true,
          hash: true,
        },
      }),
    ]);
    const rows: AuditRow[] = events.map((event) => ({
      ...event,
      timestamp: event.timestamp.toISOString(),
      hashStatus:
        verification.firstInvalidSequence === null ||
        event.sequence < verification.firstInvalidSequence
          ? 'VERIFIED HASH'
          : 'UNVERIFIED HASH',
    }));

    response.set('Cache-Control', 'no-store, private');
    if (parsed.data.format === 'csv') {
      const columns: Array<keyof AuditRow> = [
        'sequence',
        'timestamp',
        'actor',
        'eventType',
        'sessionId',
        'prevHash',
        'hash',
        'hashStatus',
      ];
      const csv = [
        columns.join(','),
        ...rows.map((row) =>
          columns.map((column) => csvCell(row[column])).join(','),
        ),
      ].join('\r\n');
      response
        .type('text/csv')
        .set(
          'Content-Disposition',
          'attachment; filename="vinexa-audit-log.csv"',
        )
        .send(csv);
      return;
    }

    response.json({
      checkedAt: new Date().toISOString(),
      verification,
      events: rows,
    });
  }),
);

adminRouter.get(
  '/system-config',
  asyncRoute(async (_request, response) => {
    const config = getConfig();
    response.set('Cache-Control', 'no-store, private');
    response.json({
      environment: config.nodeEnv,
      databaseProvider: 'SQLite',
      authentication: {
        accessTokenLifetimeMinutes: 15,
        otpDelivery: 'Development mock; production delivery is not configured',
        mockOidcEnabled: config.nodeEnv !== 'production',
      },
      security: {
        photoAtRestEncryption: 'AES-256-GCM',
        reportSignature: 'HMAC-SHA256',
        triageRulesetVersion: '1.2',
      },
      integrations: {
        deviceAdapters: 'Simulators',
        imageModel: 'Not configured',
        backupProvider: 'Not configured',
      },
    });
  }),
);

adminRouter.post(
  '/restore-drill',
  asyncRoute(async (request, response) => {
    const [integrityRows, auditVerification] = await Promise.all([
      prisma.$queryRaw<Array<{ integrity_check: string }>>(
        Prisma.sql`PRAGMA integrity_check`,
      ),
      verifyAuditChain(),
    ]);
    const databaseIntegrity =
      integrityRows.length > 0 &&
      integrityRows.every((row) => row.integrity_check === 'ok')
        ? 'PASSED'
        : 'FAILED';
    const status =
      databaseIntegrity === 'PASSED' && auditVerification.verified
        ? 'BLOCKED'
        : 'FAILED';
    const result = {
      status,
      requestedAt: new Date().toISOString(),
      actualRestorePerformed: false,
      restoreProviderConfigured: false,
      databaseIntegrity,
      auditChainVerified: auditVerification.verified,
      auditEventCount: auditVerification.eventCount,
      firstInvalidAuditSequence: auditVerification.firstInvalidSequence,
      message:
        status === 'BLOCKED'
          ? 'Database and audit checks passed, but no backup provider or restore target is configured. No data was changed.'
          : 'The integrity checks failed. No restore was attempted and no data was changed.',
    } as const;

    await appendAuditEvent({
      actor: 'ADMIN',
      actorUserId: request.authUser?.id,
      eventType: 'ADMIN_RESTORE_DRILL',
      payload: {
        status: result.status,
        actualRestorePerformed: result.actualRestorePerformed,
        restoreProviderConfigured: result.restoreProviderConfigured,
        databaseIntegrity: result.databaseIntegrity,
        auditChainVerified: result.auditChainVerified,
        auditEventCount: result.auditEventCount,
        firstInvalidAuditSequence: result.firstInvalidAuditSequence,
      },
    });

    response.set('Cache-Control', 'no-store, private');
    response.status(status === 'BLOCKED' ? 200 : 503).json(result);
  }),
);

function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value);
  if (/^[\t\r ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}
