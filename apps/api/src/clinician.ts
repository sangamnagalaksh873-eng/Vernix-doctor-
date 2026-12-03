import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import PDFDocument from 'pdfkit';
import { Router } from 'express';
import type {
  DeviceReading,
  HealthReport,
  SafetyCheck,
  SymptomItem,
  TriageResult,
} from '@vinexa/shared';
import { z } from 'zod';
import { appendAuditEvent, canonicalJson } from './auditChain.js';
import { asyncRoute } from './asyncRoute.js';
import { authenticate, requireRole } from './auth.js';
import { getConfig } from './config.js';
import { prisma } from './database.js';
import { decryptPhoto } from './photoCrypto.js';

const sessionIdSchema = z.string().uuid();
const emptyQuerySchema = z.object({}).strict();
const signedReportQuerySchema = z
  .object({
    expiresAt: z.string().datetime(),
    signature: z.string().regex(/^[a-f0-9]{64}$/i),
  })
  .strict();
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
  rawPayload: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(z.unknown()),
    z.record(z.unknown()),
  ]),
  normalizedValue: z.number(),
  unit: z.string(),
  deviceId: z.string(),
  timestamp: z.string().datetime(),
  source: z.enum(['AUTO', 'MANUAL']),
  referenceRange: z.object({ min: z.number(), max: z.number() }),
  validationStatus: z.enum(['VALIDATED', 'WARNING', 'INVALID']),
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
const triageSchema = z.object({
  status: z.enum(['PASSED', 'ESCALATE', 'REVIEW_REQUIRED']),
  redFlags: z.array(z.string()),
  approvedPathway: z.string(),
  permittedTests: z.array(deviceReadingSchema.shape.testCode),
  rulesetVersion: z.string(),
  triagedAt: z.string().datetime(),
});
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
const photoReviewSchema = z
  .object({
    action: z.enum(['AGREE', 'CORRECT_OVERRIDE', 'MARK_IMAGE_UNUSABLE']),
    category: z.string().trim().min(2).max(120).optional(),
    visibleFeatures: z.array(z.string().trim().min(1).max(120)).max(30),
    rationale: z.string().trim().min(10).max(2000),
    referralSpecialty: z
      .enum([
        'Dermatology',
        'General Medicine',
        'Endocrinology',
        'Emergency Medicine',
        'Other',
      ])
      .optional(),
  })
  .strict()
  .superRefine((review, context) => {
    if (review.action === 'CORRECT_OVERRIDE' && !review.category) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['category'],
        message: 'A corrected category is required for an override.',
      });
    }
    if (review.action === 'AGREE' && review.category) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['category'],
        message: 'An agreed AI category must not be changed.',
      });
    }
    if (review.action === 'MARK_IMAGE_UNUSABLE' && review.category) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['category'],
        message: 'An unusable photo must not be assigned a category.',
      });
    }
    if (
      review.visibleFeatures.some(
        (feature, index) => review.visibleFeatures.indexOf(feature) !== index,
      )
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visibleFeatures'],
        message: 'Visible features must be unique.',
      });
    }
  });
const decisionSchema = z
  .object({
    notes: z.string().trim().min(1).max(5000),
    rationale: z.string().trim().min(10).max(2000),
    disposition: z.enum([
      'SELF_CARE',
      'FOLLOW_UP',
      'REFERRED',
      'EMERGENCY',
      'ADMIT',
    ]),
    prescriptions: z
      .array(
        z
          .object({
            medication: z.string().trim().min(1).max(160),
            form: z.string().trim().min(1).max(80),
            dosage: z.string().trim().min(1).max(120),
            frequency: z.string().trim().min(1).max(120),
            duration: z.string().trim().min(1).max(120),
            quantity: z.string().trim().min(1).max(80),
          })
          .strict(),
      )
      .max(30),
    referral: z
      .object({
        specialty: z.string().trim().min(2).max(100),
        rationale: z.string().trim().min(10).max(2000),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (decision) =>
      decision.disposition !== 'REFERRED' || Boolean(decision.referral),
    {
      message: 'A referral is required for the referred disposition.',
      path: ['referral'],
    },
  );

type SignedDecisionData = {
  notes: string;
  rationale: string;
  disposition: string;
  prescriptions: Array<{
    medication: string;
    form: string;
    dosage: string;
    frequency: string;
    duration: string;
    quantity: string;
  }>;
  referral: { specialty: string; rationale: string } | null;
};

function parseStoredJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new Error('Stored clinician case data is not valid JSON.');
  }
}

function toSymptom(item: {
  itemKey: string;
  category: string;
  label: string;
  status: string;
}): SymptomItem {
  return symptomSchema.parse({
    id: item.itemKey,
    category: item.category,
    label: item.label,
    status: item.status,
  });
}

function toReading(item: {
  id: string;
  testCode: string;
  rawPayload: string;
  normalizedValue: number;
  unit: string;
  deviceId: string;
  timestamp: Date;
  source: string;
  referenceRangeMin: number;
  referenceRangeMax: number;
  validationStatus: string;
}): DeviceReading {
  return deviceReadingSchema.parse({
    id: item.id,
    testCode: item.testCode,
    rawPayload: parseStoredJson(item.rawPayload),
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
  });
}

function toReport(row: {
  sessionId: string;
  generatedAt: Date;
  photoStatus: string;
  bloodTestsDeferred: boolean;
  patientReportedFacts: string;
  measuredDeviceFindings: string;
  aiInterpretation: string;
  clinicianLedNextSteps: string;
}): HealthReport {
  return healthReportSchema.parse({
    sessionId: row.sessionId,
    generatedAt: row.generatedAt.toISOString(),
    photoStatus: row.photoStatus,
    bloodTestsDeferred: row.bloodTestsDeferred,
    patientReportedFacts: parseStoredJson(row.patientReportedFacts),
    measuredDeviceFindings: parseStoredJson(row.measuredDeviceFindings),
    aiInterpretation: row.aiInterpretation,
    clinicianLedNextSteps: parseStoredJson(row.clinicianLedNextSteps),
  });
}

function toTriage(row: {
  status: string;
  redFlags: string;
  approvedPathway: string;
  permittedTests: string;
  rulesetVersion: string;
  triagedAt: Date;
  safetyChecks: string;
}): { result: TriageResult; safetyChecks: SafetyCheck[] } {
  return {
    result: triageSchema.parse({
      status: row.status,
      redFlags: parseStoredJson(row.redFlags),
      approvedPathway: row.approvedPathway,
      permittedTests: parseStoredJson(row.permittedTests),
      rulesetVersion: row.rulesetVersion,
      triagedAt: row.triagedAt.toISOString(),
    }),
    safetyChecks: z
      .array(safetyCheckSchema)
      .parse(parseStoredJson(row.safetyChecks)),
  };
}

function urgencyFor(input: {
  triage: { status: string; redFlags: string } | null;
  readings: Array<{ validationStatus: string }>;
  referralCount: number;
}): 'CRITICAL' | 'PRIORITY' | 'HIGH' | 'AWAITING' | 'REFERRED' {
  if (input.triage?.status === 'ESCALATE') {
    return 'CRITICAL';
  }
  if (input.referralCount > 0) {
    return 'REFERRED';
  }
  if (input.triage?.status === 'REVIEW_REQUIRED') {
    return 'PRIORITY';
  }
  if (
    input.readings.some((reading) => reading.validationStatus !== 'VALIDATED')
  ) {
    return 'HIGH';
  }
  return 'AWAITING';
}

function waitMinutes(createdAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - createdAt.getTime()) / 60_000));
}

function formatPatientLabel(
  patient: { displayName: string; age: number; sex: string } | null,
): string | null {
  return patient
    ? `${patient.displayName}, ${patient.age}${patient.sex}`
    : null;
}

function reportHash(
  report: HealthReport,
  decision: SignedDecisionData,
  clinicianId: string,
  signedAt: string,
): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        report,
        decision,
        clinicianId,
        signedAt,
      }),
    )
    .digest('hex');
}

function signReportHash(hash: string): string {
  return createHmac('sha256', getConfig().reportSigningKey)
    .update('vinexa-final-report:')
    .update(hash)
    .digest('hex');
}

function signReportLink(decisionId: string, expiresAt: string): string {
  return createHmac('sha256', getConfig().reportSigningKey)
    .update('vinexa-final-report-link:')
    .update(`${decisionId}.${expiresAt}`)
    .digest('hex');
}

function verifySignature(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected, 'hex');
  const providedBuffer = Buffer.from(provided, 'hex');
  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function createSignedPdf(
  report: HealthReport,
  decision: SignedDecisionData,
  input: {
    sessionId: string;
    clinicianEmail: string;
    signedAt: string;
    reportHash: string;
    signature: string;
  },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    document.fontSize(20).text('VINEXA Health ATM — Clinician-Signed Report');
    document.moveDown();
    document.fontSize(10).text(`Session: ${input.sessionId}`);
    document.text(`Clinician: ${input.clinicianEmail}`);
    document.text(`Signed: ${input.signedAt}`);
    document.moveDown();
    document
      .fontSize(14)
      .text('1. Patient-Reported Facts', { underline: true });
    report.patientReportedFacts.forEach((fact) =>
      document.fontSize(10).text(`${fact.status}: ${fact.label}`),
    );
    document.moveDown();
    document
      .fontSize(14)
      .text('2. Measured Device Findings', { underline: true });
    report.measuredDeviceFindings.forEach((reading) =>
      document
        .fontSize(10)
        .text(
          `${reading.testCode}: ${reading.normalizedValue} ${reading.unit} | ${reading.source} | ${reading.validationStatus}`,
        ),
    );
    document.moveDown();
    document.fontSize(14).text('3. AI Interpretation — Not a Diagnosis', {
      underline: true,
    });
    document.fontSize(10).text(report.aiInterpretation);
    document.moveDown();
    document
      .fontSize(14)
      .text('4. Clinician-Led Next Steps', { underline: true });
    document.fontSize(10).text(`Disposition: ${decision.disposition}`);
    document.text(`Notes: ${decision.notes}`);
    document.text(`Rationale: ${decision.rationale}`);
    if (decision.referral) {
      document.text(
        `Referral: ${decision.referral.specialty} — ${decision.referral.rationale}`,
      );
    }
    if (decision.prescriptions.length > 0) {
      document.moveDown();
      document.fontSize(12).text('Prescriptions', { underline: true });
      decision.prescriptions.forEach((item) =>
        document
          .fontSize(9)
          .text(
            `${item.medication} (${item.form}), ${item.dosage}, ${item.frequency}, ${item.duration}, quantity ${item.quantity}`,
          ),
      );
    }
    document.moveDown();
    document.fontSize(8).text(`Report SHA-256: ${input.reportHash}`);
    document.text(`Clinician HMAC-SHA256: ${input.signature}`);
    document.end();
  });
}

export const clinicianRouter = Router();

clinicianRouter.get(
  '/signed-reports/:decisionId.pdf',
  asyncRoute(async (request, response) => {
    const idResult = sessionIdSchema.safeParse(request.params.decisionId);
    const queryResult = signedReportQuerySchema.safeParse(request.query);
    if (
      !idResult.success ||
      !queryResult.success ||
      Date.parse(queryResult.data.expiresAt) <= Date.now()
    ) {
      response
        .status(403)
        .json({ error: 'The signed report link is invalid or expired.' });
      return;
    }
    const { expiresAt, signature: linkSignature } = queryResult.data;
    if (
      !verifySignature(signReportLink(idResult.data, expiresAt), linkSignature)
    ) {
      response
        .status(403)
        .json({ error: 'The signed report link is invalid or expired.' });
      return;
    }
    const decision = await prisma.clinicianDecision.findUnique({
      where: { id: idResult.data },
      include: {
        clinician: { select: { email: true } },
        prescriptions: { orderBy: { position: 'asc' } },
        referrals: true,
        session: { include: { report: true } },
      },
    });
    if (
      !decision ||
      !decision.signedAt ||
      !decision.reportHash ||
      !decision.reportSignature ||
      !decision.session.report
    ) {
      response.status(404).json({ error: 'Signed report not found.' });
      return;
    }
    const report = toReport(decision.session.report);
    const decisionData: SignedDecisionData = {
      notes: decision.notes,
      rationale: decision.rationale,
      disposition: decision.disposition,
      prescriptions: decision.prescriptions.map(
        ({ medication, form, dosage, frequency, duration, quantity }) => ({
          medication,
          form,
          dosage,
          frequency,
          duration,
          quantity,
        }),
      ),
      referral: decision.referrals[0]
        ? {
            specialty: decision.referrals[0].specialty,
            rationale: decision.referrals[0].rationale,
          }
        : null,
    };
    const signedAt = decision.signedAt.toISOString();
    const expectedHash = reportHash(
      report,
      decisionData,
      decision.clinicianId,
      signedAt,
    );
    if (
      !verifySignature(expectedHash, decision.reportHash) ||
      !verifySignature(signReportHash(expectedHash), decision.reportSignature)
    ) {
      response
        .status(409)
        .json({ error: 'The signed report integrity check failed.' });
      return;
    }
    const pdf = await createSignedPdf(report, decisionData, {
      sessionId: decision.sessionId,
      clinicianEmail: decision.clinician.email,
      signedAt,
      reportHash: expectedHash,
      signature: decision.reportSignature,
    });
    response
      .set('Cache-Control', 'no-store, private')
      .type('application/pdf')
      .attachment(`vinexa-signed-report-${decision.sessionId}.pdf`)
      .send(pdf);
  }),
);

clinicianRouter.use(authenticate, requireRole('RMP', 'ADMIN'));

clinicianRouter.get(
  '/queue',
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response
        .status(400)
        .json({ error: 'Unexpected queue query parameters.' });
      return;
    }
    const sessions = await prisma.session.findMany({
      where: {
        consent: { is: { clinicalData: true, rashPhotography: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        patient: {
          select: {
            displayName: true,
            age: true,
            sex: true,
            isSynthetic: true,
          },
        },
        symptoms: true,
        deviceReadings: true,
        triageResults: {
          orderBy: { triagedAt: 'desc' },
          take: 1,
        },
        clinicianDecisions: {
          where: { signedAt: { not: null } },
          orderBy: { signedAt: 'desc' },
          take: 1,
          include: { referrals: true },
        },
      },
    });
    const cases = sessions.map((session) => {
      const latestTriage = session.triageResults[0];
      const latestDecision = session.clinicianDecisions[0];
      const complaint =
        session.symptoms.find((item) => item.category === 'primarySymptoms')
          ?.label ??
        session.symptoms[0]?.label ??
        'Awaiting symptom intake';
      const readings = session.deviceReadings.map((item) => ({
        testCode: item.testCode,
        normalizedValue: item.normalizedValue,
        unit: item.unit,
        validationStatus: item.validationStatus,
      }));
      const urgency = urgencyFor({
        triage: latestTriage
          ? {
              status: latestTriage.status,
              redFlags: latestTriage.redFlags,
            }
          : null,
        readings: session.deviceReadings,
        referralCount: latestDecision?.referrals.length ?? 0,
      });
      return {
        id: session.id,
        patientId: `VIN-${session.id.slice(0, 8).toUpperCase()}`,
        patientLabel: formatPatientLabel(session.patient),
        patientIsSynthetic: session.patient?.isSynthetic ?? false,
        chiefComplaint: complaint,
        bloodPanelFlags: session.deviceReadings
          .filter((reading) =>
            ['HB', 'LIPID', 'HBA1C', 'RBS'].includes(reading.testCode),
          )
          .map((reading) => reading.testCode),
        vitals: readings.filter((reading) =>
          ['BP_SYSTOLIC', 'BP_DIASTOLIC', 'HR', 'SPO2', 'TEMPERATURE'].includes(
            reading.testCode,
          ),
        ),
        urgency,
        status: latestDecision
          ? latestDecision.referrals.length > 0
            ? 'REFERRED'
            : 'SIGNED'
          : latestTriage
            ? latestTriage.status
            : 'AWAITING_RMP',
        waitMinutes: waitMinutes(session.createdAt),
        site: 'Hyderabad - Oxygen Homes',
        createdAt: session.createdAt.toISOString(),
      };
    });
    const urgencyOrder = [
      'CRITICAL',
      'PRIORITY',
      'HIGH',
      'AWAITING',
      'REFERRED',
    ];
    cases.sort(
      (left, right) =>
        urgencyOrder.indexOf(left.urgency) -
          urgencyOrder.indexOf(right.urgency) ||
        right.waitMinutes - left.waitMinutes,
    );
    response.set('Cache-Control', 'no-store, private').json({ cases });
  }),
);

clinicianRouter.get(
  '/cases/:id',
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const session = await prisma.session.findUnique({
      where: { id: idResult.data },
      include: {
        patient: {
          select: {
            displayName: true,
            age: true,
            sex: true,
            isSynthetic: true,
          },
        },
        consent: true,
        transcripts: { orderBy: { startedAt: 'asc' } },
        symptoms: true,
        deviceReadings: { orderBy: { timestamp: 'asc' } },
        triageResults: { orderBy: { triagedAt: 'desc' }, take: 1 },
        photo: { select: { mimeType: true } },
        aiAssessment: true,
        photoAdjudications: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { clinician: { select: { email: true } } },
        },
        report: true,
        clinicianDecisions: {
          orderBy: { signedAt: 'desc' },
          take: 1,
          include: {
            clinician: { select: { email: true } },
            prescriptions: true,
            referrals: true,
          },
        },
      },
    });
    if (!session) {
      response.status(404).json({ error: 'Case not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    const latestTriage = session.triageResults[0];
    const triage = latestTriage ? toTriage(latestTriage) : null;
    const latestReview = session.photoAdjudications[0];
    const latestDecision = session.clinicianDecisions[0];
    const readings = session.deviceReadings.map(toReading);
    response.set('Cache-Control', 'no-store, private').json({
      sessionId: session.id,
      patientId: `VIN-${session.id.slice(0, 8).toUpperCase()}`,
      patientLabel: formatPatientLabel(session.patient),
      patientIsSynthetic: session.patient?.isSynthetic ?? false,
      createdAt: session.createdAt.toISOString(),
      consent: {
        version: session.consent.version,
        timestamp: session.consent.timestamp.toISOString(),
      },
      transcript: session.transcript,
      transcriptTurns: session.transcripts.map((turn) => ({
        turnId: turn.turnId,
        text: turn.text,
        startedAt: turn.startedAt.toISOString(),
        endedAt: turn.endedAt.toISOString(),
        source: turn.source,
      })),
      symptoms: session.symptoms.map(toSymptom),
      safetyChecks: triage?.safetyChecks ?? [],
      triageResult: triage?.result ?? null,
      readings,
      photoAvailable: Boolean(session.photo),
      photoMimeType: session.photo?.mimeType ?? null,
      aiAssessment: session.aiAssessment
        ? {
            status: session.aiAssessment.status,
            category: session.aiAssessment.category,
            confidence: session.aiAssessment.confidence,
            rationale: session.aiAssessment.rationale,
          }
        : {
            status: 'NOT_CONFIGURED',
            category: null,
            confidence: null,
            rationale: 'No AI image model is configured for this prototype.',
          },
      photoAdjudication: latestReview
        ? {
            action: latestReview.action,
            category: latestReview.category,
            visibleFeatures: parseStoredJson(latestReview.visibleFeatures),
            rationale: latestReview.rationale,
            referralSpecialty: latestReview.referralSpecialty,
            reviewer: latestReview.clinician.email,
            createdAt: latestReview.createdAt.toISOString(),
          }
        : null,
      report: session.report ? toReport(session.report) : null,
      signedDecision: latestDecision
        ? {
            id: latestDecision.id,
            notes: latestDecision.notes,
            rationale: latestDecision.rationale,
            disposition: latestDecision.disposition,
            reportHash: latestDecision.reportHash,
            reportSignature: latestDecision.reportSignature,
            signedAt: latestDecision.signedAt?.toISOString() ?? null,
            clinicianEmail: latestDecision.clinician.email,
            prescriptions: latestDecision.prescriptions,
            referrals: latestDecision.referrals,
          }
        : null,
    });
  }),
);

clinicianRouter.get(
  '/cases/:id/source',
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const session = await prisma.session.findUnique({
      where: { id: idResult.data },
      include: {
        consent: true,
        transcripts: { orderBy: { startedAt: 'asc' } },
        symptoms: true,
        deviceReadings: { orderBy: { timestamp: 'asc' } },
      },
    });
    if (!session) {
      response.status(404).json({ error: 'Case not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    const events = await prisma.auditEvent.findMany({
      where: { sessionId: session.id },
      orderBy: { sequence: 'asc' },
      take: 100,
      select: {
        sequence: true,
        timestamp: true,
        actor: true,
        eventType: true,
        payload: true,
        prevHash: true,
        hash: true,
      },
    });
    response.set('Cache-Control', 'no-store, private').json({
      sessionId: session.id,
      audioAvailable: false,
      audioNotice:
        'Raw audio is not retained by this prototype; the confirmed verbatim transcript and turn timestamps are available.',
      transcriptTurns: session.transcripts.map((turn) => ({
        turnId: turn.turnId,
        text: turn.text,
        startedAt: turn.startedAt.toISOString(),
        endedAt: turn.endedAt.toISOString(),
        source: turn.source,
      })),
      symptoms: session.symptoms.map(toSymptom),
      readings: session.deviceReadings.map((reading) => ({
        ...toReading(reading),
        rawPayload: parseStoredJson(reading.rawPayload),
      })),
      auditEvents: events.map((event) => ({
        sequence: event.sequence,
        timestamp: event.timestamp.toISOString(),
        actor: event.actor,
        eventType: event.eventType,
        payload: parseStoredJson(event.payload),
        prevHash: event.prevHash,
        hash: event.hash,
      })),
    });
  }),
);

clinicianRouter.get(
  '/cases/:id/photo',
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const photo = await prisma.photo.findUnique({
      where: { sessionId: idResult.data },
      include: { session: { select: { consent: true } } },
    });
    if (!photo) {
      response
        .status(404)
        .json({ error: 'No patient-confirmed photo is available.' });
      return;
    }
    if (
      !photo.session.consent?.clinicalData ||
      !photo.session.consent.rashPhotography
    ) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    const bytes = decryptPhoto(photo);
    response
      .set('Cache-Control', 'no-store, private')
      .type(photo.mimeType)
      .send(bytes);
  }),
);

clinicianRouter.get(
  '/cases/:id/signed-report-link',
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const decision = await prisma.clinicianDecision.findFirst({
      where: { sessionId: idResult.data, signedAt: { not: null } },
      orderBy: { signedAt: 'desc' },
      select: { id: true },
    });
    if (!decision) {
      response.status(404).json({ error: 'No signed report is available.' });
      return;
    }
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    const signature = signReportLink(decision.id, expiresAt);
    response.set('Cache-Control', 'no-store, private').json({
      pdfPath: `/api/clinician/signed-reports/${decision.id}.pdf?expiresAt=${encodeURIComponent(expiresAt)}&signature=${signature}`,
      expiresAt,
    });
  }),
);

clinicianRouter.post(
  '/cases/:id/photo-adjudication',
  requireRole('RMP'),
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const clinicianId = request.authUser?.id;
    if (!clinicianId) {
      response.status(401).json({ error: 'Authentication is required.' });
      return;
    }
    const input = photoReviewSchema.safeParse(request.body);
    if (!input.success) {
      response
        .status(400)
        .json({ error: 'The photo adjudication is invalid.' });
      return;
    }
    const session = await prisma.session.findUnique({
      where: { id: idResult.data },
      include: { consent: true, photo: true, aiAssessment: true },
    });
    if (!session) {
      response.status(404).json({ error: 'Case not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!session.photo) {
      response
        .status(409)
        .json({ error: 'No confirmed photo is available to review.' });
      return;
    }
    if (
      input.data.action === 'AGREE' &&
      (!session.aiAssessment?.category || !session.aiAssessment.status)
    ) {
      response
        .status(409)
        .json({ error: 'There is no AI assessment to agree with.' });
      return;
    }
    const adjudication = await prisma.photoAdjudication.create({
      data: {
        sessionId: session.id,
        clinicianId,
        action: input.data.action,
        category:
          input.data.action === 'AGREE'
            ? (session.aiAssessment?.category ?? null)
            : input.data.action === 'CORRECT_OVERRIDE'
              ? input.data.category
              : null,
        visibleFeatures: JSON.stringify(input.data.visibleFeatures),
        rationale: input.data.rationale,
        referralSpecialty: input.data.referralSpecialty,
      },
    });
    await appendAuditEvent({
      actor: 'RMP',
      actorUserId: clinicianId,
      eventType: 'PHOTO_ADJUDICATED',
      sessionId: session.id,
      payload: {
        action: input.data.action,
        category: adjudication.category,
        visibleFeatures: input.data.visibleFeatures,
        rationale: input.data.rationale,
        referralSpecialty: input.data.referralSpecialty ?? null,
      },
    });
    response.status(201).json({
      id: adjudication.id,
      action: adjudication.action,
      category: adjudication.category,
      createdAt: adjudication.createdAt.toISOString(),
    });
  }),
);

clinicianRouter.post(
  '/cases/:id/sign',
  requireRole('RMP'),
  asyncRoute(async (request, response) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      response.status(400).json({ error: 'Unexpected query parameters.' });
      return;
    }
    const idResult = sessionIdSchema.safeParse(request.params.id);
    if (!idResult.success) {
      response.status(400).json({ error: 'Invalid case ID.' });
      return;
    }
    const input = decisionSchema.safeParse(request.body);
    if (!input.success) {
      response
        .status(400)
        .json({ error: 'The clinician decision is invalid.' });
      return;
    }
    const clinicianId = request.authUser?.id;
    if (!clinicianId) {
      response.status(401).json({ error: 'Authentication is required.' });
      return;
    }
    const session = await prisma.session.findUnique({
      where: { id: idResult.data },
      include: {
        consent: true,
        report: true,
        clinicianDecisions: {
          where: { signedAt: { not: null } },
          select: { id: true },
        },
      },
    });
    if (!session) {
      response.status(404).json({ error: 'Case not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!session.report) {
      response
        .status(409)
        .json({ error: 'The patient report must be created before sign-off.' });
      return;
    }
    if (session.clinicianDecisions.length > 0) {
      response
        .status(409)
        .json({ error: 'This case already has a signed clinician decision.' });
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: clinicianId },
      select: { email: true },
    });
    if (!user) {
      response
        .status(401)
        .json({ error: 'The clinician account is unavailable.' });
      return;
    }
    const report = toReport(session.report);
    const signedAt = new Date();
    const decisionData: SignedDecisionData = {
      ...input.data,
      referral: input.data.referral ?? null,
    };
    const hash = reportHash(
      report,
      decisionData,
      clinicianId,
      signedAt.toISOString(),
    );
    const signature = signReportHash(hash);
    const decisionId = randomUUID();
    await prisma.$transaction(async (transaction) => {
      await transaction.clinicianDecision.create({
        data: {
          id: decisionId,
          sessionId: session.id,
          clinicianId,
          notes: decisionData.notes,
          rationale: decisionData.rationale,
          disposition: decisionData.disposition,
          reportHash: hash,
          reportSignature: signature,
          signedAt,
          prescriptions: {
            create: decisionData.prescriptions.map(
              (prescription, position) => ({
                sessionId: session.id,
                position,
                ...prescription,
              }),
            ),
          },
          referrals: decisionData.referral
            ? {
                create: {
                  sessionId: session.id,
                  specialty: decisionData.referral.specialty,
                  rationale: decisionData.referral.rationale,
                },
              }
            : undefined,
        },
      });
    });
    await appendAuditEvent({
      actor: 'RMP',
      actorUserId: clinicianId,
      eventType: 'CLINICIAN_DECISION_SIGNED',
      sessionId: session.id,
      payload: {
        decisionId,
        disposition: decisionData.disposition,
        reportHash: hash,
        reportSignature: signature,
        signedAt: signedAt.toISOString(),
      },
    });
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    const linkSignature = signReportLink(decisionId, expiresAt);
    response.status(201).json({
      decisionId,
      reportHash: hash,
      signature,
      signedAt: signedAt.toISOString(),
      clinicianEmail: user.email,
      pdfPath: `/api/clinician/signed-reports/${decisionId}.pdf?expiresAt=${encodeURIComponent(expiresAt)}&signature=${linkSignature}`,
      expiresAt,
    });
  }),
);
