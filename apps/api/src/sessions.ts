import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import type { DeviceTestCode, HealthReport, SafetyCheck } from '@vinexa/shared';
import { z } from 'zod';
import { appendAuditEvent } from './auditChain.js';
import { asyncRoute } from './asyncRoute.js';
import { prisma } from './database.js';
import {
  deviceAdapters,
  makeManualReading,
  validateRawReading,
  type RawDeviceReading,
} from './devices/adapters.js';
import { extractSymptoms } from './symptomExtractor.js';
import { decryptPhoto, encryptPhoto } from './photoCrypto.js';
import {
  createSessionRecord,
  deleteSessionRecord,
  getSessionRecord,
  saveSessionRecord,
  type ConsentRecord,
  type SessionRecord,
} from './sessionStore.js';
import { evaluateTriage, triageCheckDefinitions } from './triage/engine.js';

const reportLinkSecret = randomBytes(32);
const sessionIdSchema = z.string().uuid();
const emptyBodySchema = z.object({}).strict();
const emptyQuerySchema = z.object({}).strict();
const reportPdfQuerySchema = z
  .object({
    expiresAt: z.string().datetime(),
    signature: z.string().regex(/^[a-f0-9]{64}$/i),
  })
  .strict();
const emptyBodyError = 'This endpoint does not accept a request body.';

function acceptEmptyBody(request: Request, response: Response): boolean {
  if (emptyBodySchema.safeParse(request.body ?? {}).success) {
    return true;
  }
  response.status(400).json({ error: emptyBodyError });
  return false;
}

function acceptEmptyQuery(request: Request, response: Response): boolean {
  if (emptyQuerySchema.safeParse(request.query).success) {
    return true;
  }
  response.status(400).json({ error: 'Unexpected query parameters.' });
  return false;
}

const consentSchema = z
  .object({
    clinicalData: z.literal(true),
    rashPhotography: z.literal(true),
    consentVersion: z.literal('v1.0'),
  })
  .strict();
const intakeSchema = z
  .object({
    language: z.enum(['en', 'te', 'hi', 'ta', 'kn']),
    transcript: z.string().min(1).max(10_000),
    turn: z
      .object({
        turnId: z.string().uuid(),
        text: z.string().min(1).max(10_000),
        startedAt: z.string().datetime(),
        endedAt: z.string().datetime(),
        source: z.enum(['SPEECH', 'MANUAL', 'MIXED']),
      })
      .strict(),
  })
  .strict()
  .refine(
    ({ transcript, turn }) =>
      transcript.trim().length > 0 && transcript === turn.text,
    {
      message: 'The confirmed transcript must match its recorded turn.',
      path: ['turn', 'text'],
    },
  )
  .refine(
    ({ turn }) =>
      new Date(turn.endedAt).getTime() >= new Date(turn.startedAt).getTime(),
    {
      message: 'The transcript turn end time must follow its start time.',
      path: ['turn', 'endedAt'],
    },
  );
const symptomReviewSchema = z
  .object({
    symptoms: z
      .array(
        z
          .object({
            id: z.string().min(1).max(100),
            category: z.enum([
              'primarySymptoms',
              'onsetDuration',
              'severity',
              'currentMedications',
              'allergiesRiskFactors',
            ]),
            label: z.string().trim().min(1).max(200),
            status: z.enum(['Confirmed', 'Denied', 'Unknown']),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(
    ({ symptoms }) =>
      new Set(symptoms.map((symptom) => symptom.id)).size === symptoms.length,
    { message: 'Symptom IDs must be unique.' },
  );
const photoSchema = z
  .object({
    imageData: z.string().min(1).max(7_000_000),
  })
  .strict();
const manualReadingsSchema = z
  .object({
    staffId: z.string().trim().min(2).max(80),
    readings: z
      .array(
        z
          .object({
            testCode: z.enum(['HB', 'RBS']),
            value: z.number().finite(),
            unit: z.enum(['g/dL', 'mg/dL']),
          })
          .strict(),
      )
      .min(1)
      .max(2),
  })
  .strict()
  .refine(
    ({ readings }) =>
      new Set(readings.map((reading) => reading.testCode)).size ===
        readings.length &&
      readings.every(
        (reading) =>
          reading.unit === (reading.testCode === 'HB' ? 'g/dL' : 'mg/dL'),
      ),
    { message: 'A manual test can only be entered once per submission.' },
  );
const deviceReadingSchema = z
  .object({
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
  })
  .strict();
const triageChecksSchema = z
  .object({
    checks: z
      .array(
        z
          .object({
            id: z.enum([
              'chestPain',
              'difficultyBreathing',
              'suddenSevereDizziness',
              'confusion',
              'highFeverToxicSigns',
            ]),
            status: z.enum(['Confirmed', 'Denied', 'Unknown']),
          })
          .strict(),
      )
      .length(triageCheckDefinitions.length),
  })
  .strict()
  .refine(
    ({ checks }) =>
      new Set(checks.map((check) => check.id)).size === checks.length &&
      triageCheckDefinitions.every((definition) =>
        checks.some((check) => check.id === definition.id),
      ),
    { message: 'Every triage safety check must be answered exactly once.' },
  );
const bloodTestCodes: DeviceTestCode[] = ['HB', 'LIPID', 'HBA1C', 'RBS'];
const requiredVitalCodes: DeviceTestCode[] = [
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'HR',
  'SPO2',
  'TEMPERATURE',
];

function isReportReady(session: SessionRecord): boolean {
  return (
    session.triageResult?.status === 'PASSED' &&
    requiredVitalCodes.every((testCode) =>
      session.readings.some(
        (reading) =>
          reading.testCode === testCode &&
          reading.validationStatus !== 'INVALID',
      ),
    )
  );
}

export const sessionRouter = Router();

sessionRouter.post(
  '/',
  asyncRoute(async (request, response) => {
    if (!acceptEmptyBody(request, response)) {
      return;
    }
    const id = randomUUID();
    const createdAt = new Date();
    await createSessionRecord(id, createdAt);
    response.status(201).json({ id, createdAt: createdAt.toISOString() });
  }),
);

sessionRouter.post(
  '/:id/consent',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }

    const consentResult = consentSchema.safeParse(request.body);
    if (!consentResult.success) {
      response.status(400).json({
        error: 'Both required consents and consent version v1.0 are required.',
      });
      return;
    }

    if (session.consent) {
      response.json({ consent: session.consent });
      return;
    }

    const consent: ConsentRecord = {
      clinicalData: true,
      rashPhotography: true,
      version: consentResult.data.consentVersion,
      timestamp: new Date().toISOString(),
    };
    session.consent = consent;
    await saveSessionRecord(session);
    await appendAuditEvent({
      timestamp: new Date(consent.timestamp),
      actor: 'PATIENT_KIOSK',
      eventType: 'CONSENT_RECORDED',
      sessionId: session.id,
      payload: consent,
    });

    response.status(201).json({ consent });
  }),
);

sessionRouter.post(
  '/:id/intake/extract',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }

    if (
      !session.consent ||
      !session.consent.clinicalData ||
      !session.consent.rashPhotography
    ) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }

    const intakeResult = intakeSchema.safeParse(request.body);
    if (!intakeResult.success) {
      response.status(400).json({
        error:
          'A confirmed transcript and valid timestamped turn are required.',
      });
      return;
    }

    const { language, transcript, turn } = intakeResult.data;
    const existingTurn = session.transcriptTurns.find(
      (item) => item.turnId === turn.turnId,
    );
    if (
      existingTurn &&
      (existingTurn.text !== turn.text ||
        existingTurn.startedAt !== turn.startedAt ||
        existingTurn.endedAt !== turn.endedAt ||
        existingTurn.source !== turn.source)
    ) {
      response
        .status(409)
        .json({ error: 'Transcript turn ID already exists.' });
      return;
    }

    if (!existingTurn) {
      session.transcriptTurns.push(turn);
    }

    const symptoms = extractSymptoms(transcript, language);
    session.transcript = transcript;
    session.symptoms = symptoms;
    session.safetyChecks = [];
    session.triageResult = null;
    session.report = null;
    await saveSessionRecord(session);
    if (!existingTurn) {
      await appendAuditEvent({
        timestamp: new Date(turn.endedAt),
        actor: 'PATIENT_KIOSK',
        eventType: 'INTAKE_TRANSCRIPT_CONFIRMED',
        sessionId: session.id,
        payload: {
          turnId: turn.turnId,
          startedAt: turn.startedAt,
          endedAt: turn.endedAt,
        },
      });
    }
    response.json({ symptoms });
  }),
);

sessionRouter.post(
  '/:id/intake/symptoms',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!session.transcript) {
      response
        .status(409)
        .json({ error: 'Confirm the transcript before symptoms.' });
      return;
    }
    const review = symptomReviewSchema.safeParse(request.body);
    if (!review.success) {
      response
        .status(400)
        .json({ error: 'The reviewed symptom list is invalid.' });
      return;
    }
    session.symptoms = review.data.symptoms;
    session.safetyChecks = [];
    session.triageResult = null;
    session.report = null;
    await saveSessionRecord(session);
    await appendAuditEvent({
      actor: 'PATIENT_KIOSK',
      eventType: 'SYMPTOMS_REVIEWED',
      sessionId: session.id,
      payload: {
        count: session.symptoms.length,
        statuses: session.symptoms.reduce<Record<string, number>>(
          (counts, symptom) => {
            counts[symptom.status] = (counts[symptom.status] ?? 0) + 1;
            return counts;
          },
          {},
        ),
      },
    });
    response.json({ symptoms: session.symptoms });
  }),
);

sessionRouter.post(
  '/:id/photo',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    const photoResult = photoSchema.safeParse(request.body);
    if (!photoResult.success) {
      response.status(400).json({ error: 'A confirmed image is required.' });
      return;
    }
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      photoResult.data.imageData,
    );
    if (!match) {
      response
        .status(400)
        .json({ error: 'Only PNG and JPEG images are accepted.' });
      return;
    }
    const imageBytes = Buffer.from(match[2], 'base64');
    const isPng =
      match[1] === 'png' &&
      imageBytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg =
      match[1] === 'jpeg' &&
      imageBytes[0] === 0xff &&
      imageBytes[1] === 0xd8 &&
      imageBytes[2] === 0xff;
    if (
      imageBytes.length === 0 ||
      imageBytes.length > 5 * 1024 * 1024 ||
      imageBytes.toString('base64') !== match[2] ||
      (!isPng && !isJpeg)
    ) {
      response.status(400).json({
        error: 'The image is invalid, unsupported, or too large.',
      });
      return;
    }

    const encryptedPhoto = encryptPhoto(imageBytes, `image/${match[1]}`);
    session.photoStatus = 'CONFIRMED';
    session.triageResult = null;
    session.report = null;
    await saveSessionRecord(session, encryptedPhoto);
    await appendAuditEvent({
      actor: 'PATIENT_KIOSK',
      eventType: 'PHOTO_CONFIRMED',
      sessionId: session.id,
      payload: { mimeType: `image/${match[1]}`, byteLength: imageBytes.length },
    });
    response.status(201).json({ status: 'CONFIRMED' });
  }),
);

sessionRouter.post(
  '/:id/photo/defer',
  asyncRoute(async (request, response) => {
    if (!acceptEmptyBody(request, response)) {
      return;
    }
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    session.photoStatus = 'DEFERRED';
    session.triageResult = null;
    session.report = null;
    await saveSessionRecord(session, null);
    await appendAuditEvent({
      actor: 'PATIENT_KIOSK',
      eventType: 'PHOTO_DEFERRED',
      sessionId: session.id,
      payload: { status: 'DEFERRED' },
    });
    response.json({ status: 'DEFERRED' });
  }),
);

sessionRouter.post(
  '/:id/readings/manual',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    const input = manualReadingsSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({
        error: 'Enter a staff ID and valid RBS and/or Hb values.',
      });
      return;
    }

    const readings = input.data.readings.map((reading) =>
      makeManualReading(reading.testCode, reading.value, input.data.staffId),
    );
    if (readings.some((reading) => reading.validationStatus === 'INVALID')) {
      response.status(400).json({
        error: 'A manual value is outside the plausible entry range.',
      });
      return;
    }
    session.readings = [
      ...session.readings.filter(
        (existing) =>
          !readings.some((reading) => reading.testCode === existing.testCode),
      ),
      ...readings,
    ];
    session.deferredBloodTests = false;
    session.report = null;
    await saveSessionRecord(session);
    await appendAuditEvent({
      actor: 'PATIENT_KIOSK',
      eventType: 'MANUAL_READINGS_RECORDED',
      sessionId: session.id,
      payload: {
        staffId: input.data.staffId,
        tests: readings.map(({ testCode, validationStatus }) => ({
          testCode,
          validationStatus,
        })),
      },
    });
    response.status(201).json({ readings });
  }),
);

sessionRouter.post(
  '/:id/readings/defer',
  asyncRoute(async (request, response) => {
    if (!acceptEmptyBody(request, response)) {
      return;
    }
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    session.deferredBloodTests = true;
    session.report = null;
    await saveSessionRecord(session);
    await appendAuditEvent({
      actor: 'PATIENT_KIOSK',
      eventType: 'READINGS_DEFERRED',
      sessionId: session.id,
      payload: { tests: bloodTestCodes },
    });
    response.json({ deferred: true });
  }),
);

sessionRouter.post(
  '/:id/triage',
  asyncRoute(async (request, response) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!session.transcript.trim() || session.symptoms.length === 0) {
      response
        .status(409)
        .json({ error: 'Confirm symptom intake before triage.' });
      return;
    }
    const checksResult = triageChecksSchema.safeParse(request.body);
    if (!checksResult.success) {
      response.status(400).json({
        error:
          'Every listed safety question must have a Confirmed, Denied, or Unknown answer.',
      });
      return;
    }
    const safetyChecks: SafetyCheck[] = triageCheckDefinitions.map(
      (definition) => {
        const answer = checksResult.data.checks.find(
          (check) => check.id === definition.id,
        );
        if (!answer) {
          throw new Error(`Triage ruleset is missing answer ${definition.id}.`);
        }
        return {
          id: definition.id,
          label: definition.label,
          status: answer.status,
        };
      },
    );
    session.safetyChecks = safetyChecks;
    session.triageResult = evaluateTriage({
      symptoms: session.symptoms,
      photoStatus: session.photoStatus,
      safetyChecks,
    });
    session.report = null;
    await saveSessionRecord(session);
    await appendAuditEvent({
      timestamp: new Date(session.triageResult.triagedAt),
      actor: 'PATIENT_KIOSK',
      eventType: 'TRIAGE_COMPLETED',
      sessionId: session.id,
      payload: {
        status: session.triageResult.status,
        rulesetVersion: session.triageResult.rulesetVersion,
        redFlags: session.triageResult.redFlags,
        checks: safetyChecks.map(({ id, status }) => ({ id, status })),
      },
    });
    response.json({ result: session.triageResult });
  }),
);

sessionRouter.post(
  '/:id/readings/device',
  asyncRoute(async (request, response, next) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    const input = deviceReadingSchema.safeParse(request.body);
    if (!input.success) {
      response
        .status(400)
        .json({ error: 'A supported test code is required.' });
      return;
    }
    if (
      session.triageResult?.status !== 'PASSED' ||
      !session.triageResult.permittedTests.includes(input.data.testCode)
    ) {
      response
        .status(403)
        .json({ error: 'This test is not unlocked by triage.' });
      return;
    }

    let rawReadings: RawDeviceReading[];
    try {
      rawReadings = await deviceAdapters[input.data.testCode].read();
    } catch (cause) {
      next(cause);
      return;
    }
    const readings = rawReadings.map((raw) => validateRawReading(raw));
    session.readings = [
      ...session.readings.filter(
        (existing) =>
          !readings.some((reading) => reading.testCode === existing.testCode),
      ),
      ...readings,
    ];
    session.report = null;
    await saveSessionRecord(session);
    for (const reading of readings) {
      await appendAuditEvent({
        timestamp: new Date(reading.timestamp),
        actor: 'PATIENT_KIOSK',
        eventType: 'DEVICE_READING_INGESTED',
        sessionId: session.id,
        payload: {
          testCode: reading.testCode,
          deviceId: reading.deviceId,
          source: reading.source,
          validationStatus: reading.validationStatus,
        },
      });
    }
    response.json({ readings });
  }),
);

function buildHealthReport(session: SessionRecord): HealthReport {
  const generatedAt = new Date().toISOString();
  const report: HealthReport = {
    sessionId: session.id,
    generatedAt,
    photoStatus: session.photoStatus,
    bloodTestsDeferred: session.deferredBloodTests,
    patientReportedFacts: [
      ...session.symptoms,
      ...session.safetyChecks.map((check) => ({
        id: `safety-${check.id}`,
        category: 'primarySymptoms' as const,
        label: check.label,
        status: check.status,
      })),
    ],
    measuredDeviceFindings: session.readings,
    aiInterpretation:
      'No AI image model is configured. No image category or diagnosis was generated. Requires RMP review.',
    clinicianLedNextSteps: [
      'An RMP must review the patient-reported facts and measured findings.',
      'This prototype does not provide a diagnosis, prescription, or treatment plan.',
      'For an emergency, call 108.',
    ],
  };
  session.report = report;
  return report;
}

async function ensureReport(session: SessionRecord): Promise<HealthReport> {
  if (session.report) {
    return session.report;
  }
  const report = buildHealthReport(session);
  await saveSessionRecord(session);
  await appendAuditEvent({
    actor: 'PATIENT_KIOSK',
    eventType: 'REPORT_GENERATED',
    sessionId: session.id,
    payload: { generatedAt: report.generatedAt, format: 'JSON_AND_PDF' },
  });
  return report;
}

function createPdf(
  report: HealthReport,
  photoDataUrl: string | null,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    document.fontSize(20).text('VINEXA Health ATM — Patient Summary');
    document.moveDown();
    document.fontSize(10).text(`Session: ${report.sessionId}`);
    document.text(`Generated: ${report.generatedAt}`);
    document.moveDown();

    const writeSection = (title: string, lines: string[]) => {
      document.fontSize(14).text(title, { underline: true });
      document.moveDown(0.35);
      document.fontSize(10);
      for (const line of lines.length > 0 ? lines : ['No data recorded.']) {
        document.text(line);
      }
      document.moveDown();
    };

    writeSection(
      '1. Patient-Reported Facts',
      report.patientReportedFacts.map(
        (item) => `${item.label}: ${item.status}`,
      ),
    );
    writeSection('2. Measured Device Findings', [
      `Rash photo status: ${report.photoStatus}; no image category is inferred.`,
      `Blood tests deferred: ${report.bloodTestsDeferred ? 'Yes' : 'No'}.`,
      ...report.measuredDeviceFindings.map(
        (reading) =>
          `${reading.testCode}: ${reading.normalizedValue} ${reading.unit} | ${reading.source} | ${reading.validationStatus} | device ${reading.deviceId} | ${reading.timestamp}`,
      ),
    ]);
    document.fontSize(14).text('3. AI Interpretation — Not a Diagnosis', {
      underline: true,
    });
    document.moveDown(0.35);
    if (photoDataUrl) {
      const imageMatch =
        /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
          photoDataUrl,
        );
      if (imageMatch) {
        document.image(Buffer.from(imageMatch[1], 'base64'), {
          fit: [160, 120],
        });
        document.fontSize(9).text('Patient-confirmed photo; not AI analyzed.');
      }
    }
    document.moveDown(0.35);
    document.fontSize(10).text(report.aiInterpretation);
    document.moveDown();
    writeSection('4. Clinician-Led Next Steps', report.clinicianLedNextSteps);
    document.end();
  });
}

function signReportLink(sessionId: string, expiresAt: string): string {
  return createHmac('sha256', reportLinkSecret)
    .update(`${sessionId}.${expiresAt}`)
    .digest('hex');
}

sessionRouter.get(
  '/:id/report',
  asyncRoute(async (request, response) => {
    if (!acceptEmptyQuery(request, response)) {
      return;
    }
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!isReportReady(session)) {
      response.status(409).json({
        error:
          'Complete triage and validated core vitals before creating the report.',
      });
      return;
    }
    const report = await ensureReport(session);
    response.set('Cache-Control', 'no-store, private').json({ report });
  }),
);

sessionRouter.post(
  '/:id/report-link',
  asyncRoute(async (request, response) => {
    if (!acceptEmptyBody(request, response)) {
      return;
    }
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!isReportReady(session)) {
      response.status(409).json({
        error:
          'Complete triage and validated core vitals before creating the report link.',
      });
      return;
    }
    const report = await ensureReport(session);
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const signature = signReportLink(session.id, expiresAt);
    response.set('Cache-Control', 'no-store, private').json({
      path: `/api/sessions/${encodeURIComponent(session.id)}/report.pdf?expiresAt=${encodeURIComponent(expiresAt)}&signature=${signature}`,
      expiresAt,
      generatedAt: report.generatedAt,
    });
  }),
);

sessionRouter.get(
  '/:id/report.pdf',
  asyncRoute(async (request, response, next) => {
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    const queryResult = reportPdfQuerySchema.safeParse(request.query);
    if (
      !sessionIdResult.success ||
      !queryResult.success ||
      Date.parse(queryResult.data.expiresAt) <= Date.now()
    ) {
      response
        .status(403)
        .json({ error: 'The signed report link is invalid or expired.' });
      return;
    }
    const { expiresAt, signature } = queryResult.data;
    const expected = Buffer.from(
      signReportLink(sessionIdResult.data, expiresAt),
    );
    const provided = Buffer.from(signature);
    if (
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    ) {
      response
        .status(403)
        .json({ error: 'The signed report link is invalid or expired.' });
      return;
    }
    const session = await getSessionRecord(sessionIdResult.data);
    if (!session) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (!session.consent?.clinicalData || !session.consent.rashPhotography) {
      response
        .status(403)
        .json({ error: 'Required patient consents are missing.' });
      return;
    }
    if (!isReportReady(session)) {
      response.status(409).json({
        error:
          'Complete triage and validated core vitals before downloading the report.',
      });
      return;
    }
    const report = await ensureReport(session);
    try {
      const storedPhoto = await prisma.photo.findUnique({
        where: { sessionId: session.id },
      });
      const photoDataUrl = storedPhoto
        ? (() => {
            const bytes = decryptPhoto(storedPhoto);
            return `data:${storedPhoto.mimeType};base64,${bytes.toString('base64')}`;
          })()
        : null;
      const pdf = await createPdf(report, photoDataUrl);
      await appendAuditEvent({
        actor: 'PATIENT_KIOSK',
        eventType: 'REPORT_DOWNLOADED',
        sessionId: session.id,
        payload: { generatedAt: report.generatedAt, format: 'PDF' },
      });
      response
        .set('Cache-Control', 'no-store, private')
        .type('application/pdf')
        .attachment(`vinexa-report-${session.id}.pdf`)
        .send(pdf);
    } catch (cause) {
      next(cause);
    }
  }),
);

const deleteSessionHandler = asyncRoute(
  async (request: Request, response: Response) => {
    if (
      !acceptEmptyBody(request, response) ||
      !acceptEmptyQuery(request, response)
    ) {
      return;
    }
    const sessionIdResult = sessionIdSchema.safeParse(request.params.id);
    if (!sessionIdResult.success) {
      response.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const deleted = await deleteSessionRecord(sessionIdResult.data);
    if (!deleted) {
      response.status(404).json({ error: 'Session not found.' });
      return;
    }

    response.status(204).end();
  },
);

sessionRouter.delete('/:id/local-temp', deleteSessionHandler);
sessionRouter.delete('/:id', deleteSessionHandler);
