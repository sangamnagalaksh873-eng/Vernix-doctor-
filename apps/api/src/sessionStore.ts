import type {
  DeviceReading,
  HealthReport,
  PhotoStatus,
  SafetyCheck,
  SymptomItem,
  TranscriptTurn,
  TriageResult,
} from '@vinexa/shared';
import { z } from 'zod';
import { prisma } from './database.js';
import type { EncryptedPhoto } from './photoCrypto.js';

export interface ConsentRecord {
  clinicalData: true;
  rashPhotography: true;
  version: 'v1.0';
  timestamp: string;
}

export interface SessionRecord {
  id: string;
  createdAt: string;
  consent?: ConsentRecord;
  transcript: string;
  transcriptTurns: TranscriptTurn[];
  symptoms: SymptomItem[];
  safetyChecks: SafetyCheck[];
  photoStatus: PhotoStatus;
  readings: DeviceReading[];
  triageResult: TriageResult | null;
  deferredBloodTests: boolean;
  report: HealthReport | null;
}

const symptomSchema = z.object({
  id: z.string(),
  category: z.enum([
    'primarySymptoms',
    'onsetDuration',
    'severity',
    'currentMedications',
    'allergiesRiskFactors',
  ]),
  label: z.string(),
  status: z.enum(['Confirmed', 'Denied', 'Unknown']),
});
const transcriptTurnSchema = z.object({
  turnId: z.string().uuid(),
  text: z.string(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  source: z.enum(['SPEECH', 'MANUAL', 'MIXED']),
});
const rawPayloadSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.unknown()),
  z.record(z.unknown()),
]);
const safetyCheckSchema = z.object({
  id: z.enum([
    'chestPain',
    'difficultyBreathing',
    'suddenSevereDizziness',
    'confusion',
    'highFeverToxicSigns',
  ]),
  label: z.string(),
  status: z.enum(['Confirmed', 'Denied', 'Unknown']),
});
const deviceReadingSchema = z.object({
  id: z.string(),
  testCode: z.enum([
    'BP_SYSTOLIC',
    'BP_DIASTOLIC',
    'HR',
    'SPO2',
    'TEMPERATURE',
    'HB',
    'LIPID',
    'HBA1C',
    'RBS',
  ]),
  rawPayload: rawPayloadSchema,
  normalizedValue: z.number(),
  unit: z.string(),
  deviceId: z.string(),
  timestamp: z.string().datetime(),
  source: z.enum(['AUTO', 'MANUAL']),
  referenceRange: z.object({ min: z.number(), max: z.number() }),
  validationStatus: z.enum(['VALIDATED', 'WARNING', 'INVALID']),
});
const triageResultSchema = z.object({
  status: z.enum(['PASSED', 'ESCALATE', 'REVIEW_REQUIRED']),
  redFlags: z.array(z.string()),
  approvedPathway: z.string(),
  permittedTests: z.array(deviceReadingSchema.shape.testCode),
  rulesetVersion: z.string(),
  triagedAt: z.string().datetime(),
});
const healthReportSchema = z.object({
  sessionId: z.string().uuid(),
  generatedAt: z.string().datetime(),
  photoStatus: z.enum(['CONFIRMED', 'DEFERRED']),
  bloodTestsDeferred: z.boolean(),
  patientReportedFacts: z.array(symptomSchema),
  measuredDeviceFindings: z.array(deviceReadingSchema),
  aiInterpretation: z.string(),
  clinicianLedNextSteps: z.array(z.string()),
});

function parseJson<T>(value: string, schema: z.ZodType<T>): T {
  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(value) as unknown;
  } catch {
    throw new Error('Stored session data is not valid JSON.');
  }
  const parsed = schema.safeParse(parsedValue);
  if (!parsed.success) {
    throw new Error('Stored session data does not match the session schema.');
  }
  return parsed.data;
}

export async function createSessionRecord(
  id: string,
  createdAt: Date,
): Promise<void> {
  await prisma.session.create({
    data: {
      id,
      createdAt,
      transcript: '',
      photoStatus: 'NOT_CAPTURED',
      deferredBloodTests: false,
    },
  });
}

export async function getSessionRecord(
  id: string,
): Promise<SessionRecord | null> {
  const stored = await prisma.session.findUnique({
    where: { id },
    include: {
      consent: true,
      transcripts: { orderBy: { startedAt: 'asc' } },
      symptoms: true,
      deviceReadings: true,
      triageResults: { orderBy: { triagedAt: 'desc' }, take: 1 },
      report: true,
    },
  });
  if (!stored) {
    return null;
  }

  const consent: ConsentRecord | undefined = stored.consent
    ? {
        clinicalData: stored.consent.clinicalData as true,
        rashPhotography: stored.consent.rashPhotography as true,
        version: stored.consent.version as 'v1.0',
        timestamp: stored.consent.timestamp.toISOString(),
      }
    : undefined;
  const symptoms = stored.symptoms.map((item) =>
    symptomSchema.parse({
      id: item.itemKey,
      category: item.category,
      label: item.label,
      status: item.status,
    }),
  );
  const readings = stored.deviceReadings.map((item) =>
    deviceReadingSchema.parse({
      id: item.id,
      testCode: item.testCode,
      rawPayload: JSON.parse(item.rawPayload) as unknown,
      normalizedValue: item.normalizedValue,
      unit: item.unit,
      deviceId: item.deviceId,
      timestamp: item.timestamp.toISOString(),
      source: item.source,
      referenceRange: {
        min: item.referenceRangeMin,
        max: item.referenceRangeMax,
      },
      validationStatus: item.validationStatus,
    }),
  );
  const latestTriage = stored.triageResults[0];
  const triageResult = latestTriage
    ? triageResultSchema.parse({
        status: latestTriage.status,
        redFlags: parseJson(latestTriage.redFlags, z.array(z.string())),
        approvedPathway: latestTriage.approvedPathway,
        permittedTests: parseJson(
          latestTriage.permittedTests,
          z.array(deviceReadingSchema.shape.testCode),
        ),
        rulesetVersion: latestTriage.rulesetVersion,
        triagedAt: latestTriage.triagedAt.toISOString(),
      })
    : null;
  const safetyChecks = latestTriage
    ? parseJson(latestTriage.safetyChecks, z.array(safetyCheckSchema))
    : [];
  const report: HealthReport | null = stored.report
    ? healthReportSchema.parse({
        sessionId: stored.id,
        generatedAt: stored.report.generatedAt.toISOString(),
        photoStatus: stored.report.photoStatus,
        bloodTestsDeferred: stored.report.bloodTestsDeferred,
        patientReportedFacts: parseJson(
          stored.report.patientReportedFacts,
          z.array(symptomSchema),
        ),
        measuredDeviceFindings: parseJson(
          stored.report.measuredDeviceFindings,
          z.array(deviceReadingSchema),
        ),
        aiInterpretation: stored.report.aiInterpretation,
        clinicianLedNextSteps: parseJson(
          stored.report.clinicianLedNextSteps,
          z.array(z.string()),
        ),
      })
    : null;

  return {
    id: stored.id,
    createdAt: stored.createdAt.toISOString(),
    consent,
    transcript: stored.transcript,
    transcriptTurns: stored.transcripts.map((turn) =>
      transcriptTurnSchema.parse({
        turnId: turn.turnId,
        text: turn.text,
        startedAt: turn.startedAt.toISOString(),
        endedAt: turn.endedAt.toISOString(),
        source: turn.source,
      }),
    ),
    symptoms,
    safetyChecks,
    photoStatus: stored.photoStatus as PhotoStatus,
    readings,
    triageResult,
    deferredBloodTests: stored.deferredBloodTests,
    report,
  };
}

export async function saveSessionRecord(
  session: SessionRecord,
  photo?: EncryptedPhoto | null,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await transaction.session.update({
      where: { id: session.id },
      data: {
        transcript: session.transcript,
        photoStatus: session.photoStatus,
        deferredBloodTests: session.deferredBloodTests,
      },
    });
    if (photo === null) {
      await transaction.photo.deleteMany({
        where: { sessionId: session.id },
      });
    } else if (photo) {
      await transaction.photo.upsert({
        where: { sessionId: session.id },
        create: {
          sessionId: session.id,
          ciphertext: Uint8Array.from(photo.ciphertext),
          iv: Uint8Array.from(photo.iv),
          authTag: Uint8Array.from(photo.authTag),
          mimeType: photo.mimeType,
        },
        update: {
          ciphertext: Uint8Array.from(photo.ciphertext),
          iv: Uint8Array.from(photo.iv),
          authTag: Uint8Array.from(photo.authTag),
          mimeType: photo.mimeType,
        },
      });
    }

    if (session.consent) {
      const consentData = {
        clinicalData: session.consent.clinicalData,
        rashPhotography: session.consent.rashPhotography,
        version: session.consent.version,
        timestamp: new Date(session.consent.timestamp),
      };
      await transaction.consent.upsert({
        where: { sessionId: session.id },
        create: { sessionId: session.id, ...consentData },
        update: consentData,
      });
    }

    await transaction.transcript.deleteMany({
      where: { sessionId: session.id },
    });
    if (session.transcriptTurns.length > 0) {
      await transaction.transcript.createMany({
        data: session.transcriptTurns.map((turn) => ({
          sessionId: session.id,
          turnId: turn.turnId,
          text: turn.text,
          startedAt: new Date(turn.startedAt),
          endedAt: new Date(turn.endedAt),
          source: turn.source,
        })),
      });
    }

    await transaction.symptomItem.deleteMany({
      where: { sessionId: session.id },
    });
    if (session.symptoms.length > 0) {
      await transaction.symptomItem.createMany({
        data: session.symptoms.map((symptom) => ({
          sessionId: session.id,
          itemKey: symptom.id,
          category: symptom.category,
          label: symptom.label,
          status: symptom.status,
        })),
      });
    }

    await transaction.deviceReading.deleteMany({
      where: { sessionId: session.id },
    });
    if (session.readings.length > 0) {
      await transaction.deviceReading.createMany({
        data: session.readings.map((reading) => ({
          id: reading.id,
          sessionId: session.id,
          testCode: reading.testCode,
          rawPayload: JSON.stringify(reading.rawPayload),
          normalizedValue: reading.normalizedValue,
          unit: reading.unit,
          deviceId: reading.deviceId,
          timestamp: new Date(reading.timestamp),
          source: reading.source,
          staffId:
            reading.source === 'MANUAL' &&
            typeof reading.rawPayload === 'object' &&
            reading.rawPayload !== null &&
            'staffId' in reading.rawPayload &&
            typeof reading.rawPayload.staffId === 'string'
              ? reading.rawPayload.staffId
              : null,
          referenceRangeMin: reading.referenceRange.min,
          referenceRangeMax: reading.referenceRange.max,
          validationStatus: reading.validationStatus,
        })),
      });
    }

    await transaction.triageResult.deleteMany({
      where: { sessionId: session.id },
    });
    if (session.triageResult) {
      await transaction.triageResult.create({
        data: {
          sessionId: session.id,
          status: session.triageResult.status,
          redFlags: JSON.stringify(session.triageResult.redFlags),
          safetyChecks: JSON.stringify(session.safetyChecks),
          approvedPathway: session.triageResult.approvedPathway,
          permittedTests: JSON.stringify(session.triageResult.permittedTests),
          rulesetVersion: session.triageResult.rulesetVersion,
          triagedAt: new Date(session.triageResult.triagedAt),
        },
      });
    }

    if (session.report) {
      const reportData = {
        generatedAt: new Date(session.report.generatedAt),
        patientReportedFacts: JSON.stringify(
          session.report.patientReportedFacts,
        ),
        measuredDeviceFindings: JSON.stringify(
          session.report.measuredDeviceFindings,
        ),
        aiInterpretation: session.report.aiInterpretation,
        clinicianLedNextSteps: JSON.stringify(
          session.report.clinicianLedNextSteps,
        ),
        photoStatus: session.report.photoStatus,
        bloodTestsDeferred: session.report.bloodTestsDeferred,
      };
      await transaction.report.upsert({
        where: { sessionId: session.id },
        create: { sessionId: session.id, ...reportData },
        update: reportData,
      });
    } else {
      await transaction.report.deleteMany({
        where: { sessionId: session.id },
      });
    }
  });
}

export async function deleteSessionRecord(id: string): Promise<boolean> {
  try {
    await prisma.session.delete({ where: { id } });
    return true;
  } catch (cause) {
    if (
      typeof cause === 'object' &&
      cause !== null &&
      'code' in cause &&
      cause.code === 'P2025'
    ) {
      return false;
    }
    throw cause;
  }
}
