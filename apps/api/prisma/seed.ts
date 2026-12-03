import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SafetyCheck, SymptomItem } from '@vinexa/shared';
import { appendAuditEvent, initializeAuditChain } from '../src/auditChain.js';
import { prisma } from '../src/database.js';
import {
  evaluateTriage,
  triageCheckDefinitions,
} from '../src/triage/engine.js';

const demoPatientId = 'c2c681e0-17b9-4cbd-830b-1e31446a34d1';
const demoSessionId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const demoTranscript =
  'I have a headache for two days. The pain is mild. I take paracetamol. I have no known allergies.';
const demoSymptoms: SymptomItem[] = [
  {
    id: 'primarySymptoms-headache',
    category: 'primarySymptoms',
    label: 'Headache',
    status: 'Confirmed',
  },
  {
    id: 'onsetDuration-headache-duration',
    category: 'onsetDuration',
    label: 'Two days',
    status: 'Confirmed',
  },
  {
    id: 'severity-overall',
    category: 'severity',
    label: 'Mild',
    status: 'Confirmed',
  },
  {
    id: 'currentMedications-paracetamol',
    category: 'currentMedications',
    label: 'Paracetamol',
    status: 'Confirmed',
  },
  {
    id: 'allergiesRiskFactors-allergies',
    category: 'allergiesRiskFactors',
    label: 'Known allergies',
    status: 'Denied',
  },
];

const seedEnvironmentSchema = z.object({
  DEMO_RMP_PASSWORD: z
    .string()
    .min(16)
    .refine((value) => !value.toLowerCase().startsWith('replace-')),
  DEMO_ADMIN_PASSWORD: z
    .string()
    .min(16)
    .refine((value) => !value.toLowerCase().startsWith('replace-')),
});

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The synthetic demo seed is disabled in production.');
  }

  const parsed = seedEnvironmentSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      'DEMO_RMP_PASSWORD and DEMO_ADMIN_PASSWORD must each contain at least 16 characters.',
    );
  }

  const [rmpPasswordHash, adminPasswordHash] = await Promise.all([
    bcrypt.hash(parsed.data.DEMO_RMP_PASSWORD, 12),
    bcrypt.hash(parsed.data.DEMO_ADMIN_PASSWORD, 12),
  ]);
  await initializeAuditChain();
  await prisma.user.upsert({
    where: { email: 'dr.vinod.kumar@example.test' },
    create: {
      councilRegNo: 'VINEXA-DEMO-RMP-001',
      email: 'dr.vinod.kumar@example.test',
      displayName: 'Dr. Vinod Kumar Pentakota',
      passwordHash: rmpPasswordHash,
      role: 'RMP',
      active: true,
    },
    update: {
      councilRegNo: 'VINEXA-DEMO-RMP-001',
      displayName: 'Dr. Vinod Kumar Pentakota',
      passwordHash: rmpPasswordHash,
      role: 'RMP',
      active: true,
    },
  });
  await prisma.user.upsert({
    where: { email: 'vinexa.admin@example.test' },
    create: {
      email: 'vinexa.admin@example.test',
      displayName: 'VINEXA Administrator',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      active: true,
    },
    update: {
      displayName: 'VINEXA Administrator',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      active: true,
    },
  });
  const patient = await prisma.patient.upsert({
    where: { id: demoPatientId },
    create: {
      id: demoPatientId,
      displayName: 'Karthik R.',
      age: 32,
      sex: 'M',
      isSynthetic: true,
    },
    update: {
      displayName: 'Karthik R.',
      age: 32,
      sex: 'M',
      isSynthetic: true,
    },
  });

  const existingDemoSession = await prisma.session.findUnique({
    where: { id: demoSessionId },
    include: { consent: true },
  });
  if (!existingDemoSession) {
    const now = new Date();
    const safetyChecks: SafetyCheck[] = triageCheckDefinitions.map((check) => ({
      ...check,
      status: 'Denied',
    }));
    const triageResult = evaluateTriage({
      symptoms: demoSymptoms,
      photoStatus: 'DEFERRED',
      safetyChecks,
    });
    const readings = [
      {
        testCode: 'BP_SYSTOLIC',
        value: 120,
        unit: 'mmHg',
        deviceId: 'SIM-BP-01',
        min: 90,
        max: 140,
      },
      {
        testCode: 'BP_DIASTOLIC',
        value: 80,
        unit: 'mmHg',
        deviceId: 'SIM-BP-01',
        min: 60,
        max: 90,
      },
      {
        testCode: 'HR',
        value: 76,
        unit: 'bpm',
        deviceId: 'SIM-BP-01',
        min: 60,
        max: 100,
      },
      {
        testCode: 'SPO2',
        value: 98,
        unit: '%',
        deviceId: 'SIM-SPO2-01',
        min: 95,
        max: 100,
      },
      {
        testCode: 'TEMPERATURE',
        value: 36.8,
        unit: '°C',
        deviceId: 'SIM-IR-01',
        min: 36,
        max: 37.5,
      },
      {
        testCode: 'HB',
        value: 13.4,
        unit: 'g/dL',
        deviceId: 'SIM-HB-01',
        min: 12,
        max: 17,
      },
      {
        testCode: 'RBS',
        value: 108,
        unit: 'mg/dL',
        deviceId: 'SIM-RBS-01',
        min: 70,
        max: 140,
      },
    ] as const;
    await prisma.session.create({
      data: {
        id: demoSessionId,
        patientId: patient.id,
        createdAt: now,
        transcript: demoTranscript,
        photoStatus: 'DEFERRED',
        deferredBloodTests: false,
        consent: {
          create: {
            clinicalData: true,
            rashPhotography: true,
            version: 'v1.0',
            timestamp: now,
          },
        },
        transcripts: {
          create: {
            turnId: randomUUID(),
            text: demoTranscript,
            startedAt: now,
            endedAt: now,
            source: 'MANUAL',
          },
        },
        symptoms: {
          create: demoSymptoms.map((symptom) => ({
            itemKey: symptom.id,
            category: symptom.category,
            label: symptom.label,
            status: symptom.status,
          })),
        },
        deviceReadings: {
          create: readings.map((reading) => ({
            id: `${demoSessionId}-${reading.testCode}`,
            testCode: reading.testCode,
            rawPayload: JSON.stringify({
              simulator: 'VINEXA-DEMO',
              testCode: reading.testCode,
              value: reading.value,
              unit: reading.unit,
            }),
            normalizedValue: reading.value,
            unit: reading.unit,
            deviceId: reading.deviceId,
            timestamp: now,
            source: 'AUTO',
            referenceRangeMin: reading.min,
            referenceRangeMax: reading.max,
            validationStatus: 'VALIDATED',
          })),
        },
        triageResults: {
          create: {
            status: triageResult.status,
            redFlags: JSON.stringify(triageResult.redFlags),
            safetyChecks: JSON.stringify(safetyChecks),
            approvedPathway: triageResult.approvedPathway,
            permittedTests: JSON.stringify(triageResult.permittedTests),
            rulesetVersion: triageResult.rulesetVersion,
            triagedAt: now,
          },
        },
        aiAssessment: {
          create: {
            status: 'UNAVAILABLE',
            category: null,
            confidence: null,
            rationale: 'No photo was captured; no AI category is generated.',
          },
        },
      },
    });
  }

  const demoSession = await prisma.session.findUnique({
    where: { id: demoSessionId },
    include: { consent: true },
  });
  if (!demoSession?.consent) {
    throw new Error('The seeded demo patient session has no consent record.');
  }
  const consentAudit = await prisma.auditEvent.findFirst({
    where: {
      sessionId: demoSessionId,
      eventType: 'CONSENT_RECORDED',
    },
  });
  if (!consentAudit) {
    await appendAuditEvent({
      timestamp: demoSession.consent.timestamp,
      actor: 'PATIENT_KIOSK',
      eventType: 'CONSENT_RECORDED',
      sessionId: demoSessionId,
      payload: {
        clinicalData: demoSession.consent.clinicalData,
        rashPhotography: demoSession.consent.rashPhotography,
        version: demoSession.consent.version,
        timestamp: demoSession.consent.timestamp.toISOString(),
      },
    });
  }
  console.log(
    'Seeded RMP Dr. Vinod Kumar Pentakota, ADMIN vinexa.admin@example.test, and synthetic patient Karthik R. (32M).',
  );
}

seed()
  .catch((cause: unknown) => {
    console.error(
      'Failed to seed demo users:',
      cause instanceof Error ? cause.message : 'Unknown error',
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
