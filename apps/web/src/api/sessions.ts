import type {
  DeviceReading,
  DeviceTestCode,
  HealthReport,
  LanguageCode,
  ReadingSource,
  ReadingValidationStatus,
  SafetyCheck,
  SymptomCategory,
  SymptomItem,
  SymptomStatus,
  TranscriptTurn,
  TriageResult,
  TriageStatus,
} from '@vinexa/shared';

interface CreatedSession {
  id: string;
  createdAt: string;
}

interface SavedConsent {
  clinicalData: true;
  rashPhotography: true;
  version: 'v1.0';
  timestamp: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSymptomCategory(value: unknown): value is SymptomCategory {
  return (
    value === 'primarySymptoms' ||
    value === 'onsetDuration' ||
    value === 'severity' ||
    value === 'currentMedications' ||
    value === 'allergiesRiskFactors'
  );
}

function isSymptomStatus(value: unknown): value is SymptomStatus {
  return value === 'Confirmed' || value === 'Denied' || value === 'Unknown';
}

function isSymptomItem(value: unknown): value is SymptomItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isSymptomCategory(value.category) &&
    typeof value.label === 'string' &&
    isSymptomStatus(value.status)
  );
}

function isDeviceTestCode(value: unknown): value is DeviceTestCode {
  return (
    value === 'BP_SYSTOLIC' ||
    value === 'BP_DIASTOLIC' ||
    value === 'HR' ||
    value === 'SPO2' ||
    value === 'TEMPERATURE' ||
    value === 'HB' ||
    value === 'LIPID' ||
    value === 'HBA1C' ||
    value === 'RBS'
  );
}

function isDeviceReading(value: unknown): value is DeviceReading {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isDeviceTestCode(value.testCode) &&
    typeof value.normalizedValue === 'number' &&
    typeof value.unit === 'string' &&
    typeof value.deviceId === 'string' &&
    typeof value.timestamp === 'string' &&
    (value.source === 'AUTO' || value.source === 'MANUAL') &&
    (value.validationStatus === 'VALIDATED' ||
      value.validationStatus === 'WARNING' ||
      value.validationStatus === 'INVALID') &&
    isRecord(value.referenceRange) &&
    typeof value.referenceRange.min === 'number' &&
    typeof value.referenceRange.max === 'number'
  );
}

function isTriageResult(value: unknown): value is TriageResult {
  return (
    isRecord(value) &&
    (value.status === 'PASSED' ||
      value.status === 'ESCALATE' ||
      value.status === 'REVIEW_REQUIRED') &&
    Array.isArray(value.redFlags) &&
    value.redFlags.every((flag) => typeof flag === 'string') &&
    typeof value.approvedPathway === 'string' &&
    Array.isArray(value.permittedTests) &&
    value.permittedTests.every(isDeviceTestCode) &&
    typeof value.rulesetVersion === 'string' &&
    typeof value.triagedAt === 'string'
  );
}

function isHealthReport(value: unknown): value is HealthReport {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    typeof value.generatedAt === 'string' &&
    (value.photoStatus === 'CONFIRMED' || value.photoStatus === 'DEFERRED') &&
    typeof value.bloodTestsDeferred === 'boolean' &&
    Array.isArray(value.patientReportedFacts) &&
    value.patientReportedFacts.every(isSymptomItem) &&
    Array.isArray(value.measuredDeviceFindings) &&
    value.measuredDeviceFindings.every(isDeviceReading) &&
    typeof value.aiInterpretation === 'string' &&
    Array.isArray(value.clinicianLedNextSteps) &&
    value.clinicianLedNextSteps.every(
      (step) => typeof step === 'string',
    )
  );
}

async function readResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  let body: unknown = null;

  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new Error('The server returned an invalid response.');
    }
  }

  if (!response.ok) {
    const message =
      isRecord(body) && typeof body.error === 'string'
        ? body.error
        : `The request failed (${response.status}).`;
    throw new Error(message);
  }

  return body;
}

export async function createSession(): Promise<CreatedSession> {
  const response = await fetch('/api/sessions', { method: 'POST' });
  const body = await readResponse(response);

  if (
    !isRecord(body) ||
    typeof body.id !== 'string' ||
    typeof body.createdAt !== 'string'
  ) {
    throw new Error('The server returned an invalid session.');
  }

  return { id: body.id, createdAt: body.createdAt };
}

export async function saveConsent(sessionId: string): Promise<SavedConsent> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/consent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clinicalData: true,
        rashPhotography: true,
        consentVersion: 'v1.0',
      }),
    },
  );
  const body = await readResponse(response);

  if (!isRecord(body) || !isRecord(body.consent)) {
    throw new Error('The server returned an invalid consent record.');
  }

  const consent = body.consent;
  if (
    consent.clinicalData !== true ||
    consent.rashPhotography !== true ||
    consent.version !== 'v1.0' ||
    typeof consent.timestamp !== 'string'
  ) {
    throw new Error('The server returned an incomplete consent record.');
  }

  return {
    clinicalData: true,
    rashPhotography: true,
    version: 'v1.0',
    timestamp: consent.timestamp,
  };
}

export async function extractSymptoms(
  sessionId: string,
  turn: TranscriptTurn,
  language: LanguageCode,
): Promise<SymptomItem[]> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/intake/extract`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, transcript: turn.text, turn }),
    },
  );
  const body = await readResponse(response);

  if (
    !isRecord(body) ||
    !Array.isArray(body.symptoms) ||
    !body.symptoms.every(isSymptomItem)
  ) {
    throw new Error('The server returned an invalid symptom summary.');
  }

  return body.symptoms;
}

export async function saveReviewedSymptoms(
  sessionId: string,
  symptoms: SymptomItem[],
): Promise<SymptomItem[]> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/intake/symptoms`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symptoms }),
    },
  );
  const body = await readResponse(response);
  if (
    !isRecord(body) ||
    !Array.isArray(body.symptoms) ||
    !body.symptoms.every(isSymptomItem)
  ) {
    throw new Error('The server returned an invalid reviewed symptom list.');
  }
  return body.symptoms;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/local-temp`,
    { method: 'DELETE' },
  );

  if (response.status === 404) {
    return;
  }

  await readResponse(response);
}

export async function uploadConfirmedPhoto(
  sessionId: string,
  imageData: string,
): Promise<void> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/photo`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageData }),
    },
  );
  const body = await readResponse(response);
  if (!isRecord(body) || body.status !== 'CONFIRMED') {
    throw new Error('The server did not confirm the photo upload.');
  }
}

export async function deferPhoto(sessionId: string): Promise<void> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/photo/defer`,
    { method: 'POST' },
  );
  const body = await readResponse(response);
  if (!isRecord(body) || body.status !== 'DEFERRED') {
    throw new Error('The server did not confirm photo deferral.');
  }
}

export interface ManualReadingInput {
  testCode: DeviceTestCode;
  value: number;
  unit: string;
}

export async function saveManualReadings(
  sessionId: string,
  staffId: string,
  readings: ManualReadingInput[],
): Promise<DeviceReading[]> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/readings/manual`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId, readings }),
    },
  );
  const body = await readResponse(response);
  if (
    !isRecord(body) ||
    !Array.isArray(body.readings) ||
    !body.readings.every(isDeviceReading)
  ) {
    throw new Error('The server returned invalid manual readings.');
  }
  return body.readings;
}

export async function deferBloodTests(sessionId: string): Promise<void> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/readings/defer`,
    { method: 'POST' },
  );
  const body = await readResponse(response);
  if (!isRecord(body) || body.deferred !== true) {
    throw new Error('The server did not confirm deferred blood tests.');
  }
}

export async function runTriage(
  sessionId: string,
  checks: SafetyCheck[],
): Promise<TriageResult> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/triage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checks: checks.map(({ id, status }) => ({ id, status })),
      }),
    },
  );
  const body = await readResponse(response);
  if (!isRecord(body) || !isTriageResult(body.result)) {
    throw new Error('The server returned an invalid triage result.');
  }
  return body.result;
}

export async function runDeviceTest(
  sessionId: string,
  testCode: DeviceTestCode,
): Promise<DeviceReading[]> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/readings/device`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ testCode }),
    },
  );
  const body = await readResponse(response);
  if (
    !isRecord(body) ||
    !Array.isArray(body.readings) ||
    !body.readings.every(isDeviceReading)
  ) {
    throw new Error('The server returned invalid device readings.');
  }
  return body.readings;
}

export async function createReportLink(
  sessionId: string,
): Promise<{ path: string; expiresAt: string }> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/report-link`,
    { method: 'POST' },
  );
  const body = await readResponse(response);
  if (
    !isRecord(body) ||
    typeof body.path !== 'string' ||
    typeof body.expiresAt !== 'string'
  ) {
    throw new Error('The server returned an invalid report link.');
  }
  return { path: body.path, expiresAt: body.expiresAt };
}

export async function getHealthReport(
  sessionId: string,
): Promise<HealthReport> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(sessionId)}/report`,
  );
  const body = await readResponse(response);
  if (!isRecord(body) || !isHealthReport(body.report)) {
    throw new Error('The server returned an invalid health report.');
  }
  return body.report;
}

export async function downloadReportPdf(path: string): Promise<Blob> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`The PDF download failed (${response.status}).`);
  }
  const contentType = response.headers.get('content-type');
  if (!contentType?.includes('application/pdf')) {
    throw new Error('The server returned an invalid PDF.');
  }
  return response.blob();
}

export type { ReadingSource, ReadingValidationStatus, TriageStatus };
