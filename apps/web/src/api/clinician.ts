import type {
  DeviceReading,
  HealthReport,
  SafetyCheck,
  SymptomItem,
  TriageResult,
} from '@vinexa/shared';

const accessTokenKey = 'vinexa.rmp.access-token';
const accessTokenRoleKey = 'vinexa.rmp.access-role';

export interface OtpChallenge {
  challengeId: string;
  expiresIn: number;
  demoOtp?: string;
}

export interface AuthenticatedClinician {
  id: string;
  email: string;
  role: 'RMP' | 'ADMIN';
}

export interface QueueCase {
  id: string;
  patientId: string;
  patientLabel: string | null;
  patientIsSynthetic: boolean;
  chiefComplaint: string;
  bloodPanelFlags: string[];
  vitals: Array<{
    testCode: string;
    normalizedValue: number;
    unit: string;
    validationStatus: string;
  }>;
  urgency: 'CRITICAL' | 'PRIORITY' | 'HIGH' | 'AWAITING' | 'REFERRED';
  status: string;
  waitMinutes: number;
  site: string;
  createdAt: string;
}

export interface ClinicianCase {
  sessionId: string;
  patientId: string;
  patientLabel: string | null;
  patientIsSynthetic: boolean;
  createdAt: string;
  consent: { version: string; timestamp: string };
  transcript: string;
  transcriptTurns: Array<{
    turnId: string;
    text: string;
    startedAt: string;
    endedAt: string;
    source: string;
  }>;
  symptoms: SymptomItem[];
  safetyChecks: SafetyCheck[];
  triageResult: TriageResult | null;
  readings: DeviceReading[];
  photoAvailable: boolean;
  photoMimeType: string | null;
  aiAssessment: {
    status: string;
    category: string | null;
    confidence: number | null;
    rationale: string;
  };
  photoAdjudication: {
    action: string;
    category: string | null;
    visibleFeatures: string[];
    rationale: string;
    referralSpecialty: string | null;
    reviewer: string;
    createdAt: string;
  } | null;
  report: HealthReport | null;
  signedDecision: {
    id: string;
    notes: string;
    rationale: string;
    disposition: string;
    reportHash: string | null;
    reportSignature: string | null;
    signedAt: string | null;
    clinicianEmail: string;
    prescriptions: Array<{
      medication: string;
      form: string;
      dosage: string;
      frequency: string;
      duration: string;
      quantity: string;
    }>;
    referrals: Array<{ specialty: string; rationale: string }>;
  } | null;
}

export interface CaseSource {
  sessionId: string;
  audioAvailable: boolean;
  audioNotice: string;
  transcriptTurns: ClinicianCase['transcriptTurns'];
  symptoms: SymptomItem[];
  readings: DeviceReading[];
  auditEvents: Array<{
    sequence: number;
    timestamp: string;
    actor: string;
    eventType: string;
    payload: unknown;
    prevHash: string;
    hash: string;
  }>;
}

export interface PhotoReviewInput {
  action: 'AGREE' | 'CORRECT_OVERRIDE' | 'MARK_IMAGE_UNUSABLE';
  category?: string;
  visibleFeatures: string[];
  rationale: string;
  referralSpecialty?: string;
}

export interface DecisionInput {
  notes: string;
  rationale: string;
  disposition: 'SELF_CARE' | 'FOLLOW_UP' | 'REFERRED' | 'EMERGENCY' | 'ADMIT';
  prescriptions: Array<{
    medication: string;
    form: string;
    dosage: string;
    frequency: string;
    duration: string;
    quantity: string;
  }>;
  referral?: { specialty: string; rationale: string };
}

export interface SignedReport {
  decisionId: string;
  reportHash: string;
  signature: string;
  signedAt: string;
  clinicianEmail: string;
  pdfPath: string;
  expiresAt: string;
}

export interface SignedPdfLink {
  pdfPath: string;
  expiresAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSymptom(value: unknown): value is SymptomItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    (value.category === 'primarySymptoms' ||
      value.category === 'onsetDuration' ||
      value.category === 'severity' ||
      value.category === 'currentMedications' ||
      value.category === 'allergiesRiskFactors') &&
    (value.status === 'Confirmed' ||
      value.status === 'Denied' ||
      value.status === 'Unknown')
  );
}

function isDeviceTestCode(value: unknown): value is DeviceReading['testCode'] {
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
    Object.prototype.hasOwnProperty.call(value, 'rawPayload') &&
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

function isQueueCase(value: unknown): value is QueueCase {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.patientId === 'string' &&
    (typeof value.patientLabel === 'string' || value.patientLabel === null) &&
    typeof value.patientIsSynthetic === 'boolean' &&
    typeof value.chiefComplaint === 'string' &&
    Array.isArray(value.bloodPanelFlags) &&
    value.bloodPanelFlags.every((flag) => typeof flag === 'string') &&
    Array.isArray(value.vitals) &&
    value.vitals.every(
      (vital) =>
        isRecord(vital) &&
        isDeviceTestCode(vital.testCode) &&
        typeof vital.normalizedValue === 'number' &&
        typeof vital.unit === 'string' &&
        typeof vital.validationStatus === 'string',
    ) &&
    (value.urgency === 'CRITICAL' ||
      value.urgency === 'PRIORITY' ||
      value.urgency === 'HIGH' ||
      value.urgency === 'AWAITING' ||
      value.urgency === 'REFERRED') &&
    typeof value.status === 'string' &&
    typeof value.waitMinutes === 'number' &&
    typeof value.site === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isClinicianCase(value: unknown): value is ClinicianCase {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    typeof value.patientId === 'string' &&
    (typeof value.patientLabel === 'string' || value.patientLabel === null) &&
    typeof value.patientIsSynthetic === 'boolean' &&
    typeof value.createdAt === 'string' &&
    isRecord(value.consent) &&
    typeof value.consent.version === 'string' &&
    typeof value.consent.timestamp === 'string' &&
    typeof value.transcript === 'string' &&
    Array.isArray(value.transcriptTurns) &&
    value.transcriptTurns.every(
      (turn) =>
        isRecord(turn) &&
        typeof turn.turnId === 'string' &&
        typeof turn.text === 'string' &&
        typeof turn.startedAt === 'string' &&
        typeof turn.endedAt === 'string' &&
        typeof turn.source === 'string',
    ) &&
    Array.isArray(value.symptoms) &&
    value.symptoms.every(isSymptom) &&
    Array.isArray(value.safetyChecks) &&
    value.safetyChecks.every(isSafetyCheck) &&
    Array.isArray(value.readings) &&
    value.readings.every(isDeviceReading) &&
    typeof value.photoAvailable === 'boolean' &&
    (typeof value.photoMimeType === 'string' || value.photoMimeType === null) &&
    isRecord(value.aiAssessment) &&
    typeof value.aiAssessment.status === 'string' &&
    (typeof value.aiAssessment.category === 'string' ||
      value.aiAssessment.category === null) &&
    (typeof value.aiAssessment.confidence === 'number' ||
      value.aiAssessment.confidence === null) &&
    typeof value.aiAssessment.rationale === 'string' &&
    (value.photoAdjudication === null ||
      isPhotoAdjudication(value.photoAdjudication)) &&
    (value.report === null || isHealthReport(value.report)) &&
    (value.triageResult === null || isTriageResult(value.triageResult)) &&
    (value.signedDecision === null || isSignedDecision(value.signedDecision))
  );
}

function isSafetyCheck(value: unknown): value is SafetyCheck {
  return (
    isRecord(value) &&
    (value.id === 'chestPain' ||
      value.id === 'difficultyBreathing' ||
      value.id === 'suddenSevereDizziness' ||
      value.id === 'confusion' ||
      value.id === 'highFeverToxicSigns') &&
    typeof value.label === 'string' &&
    (value.status === 'Confirmed' ||
      value.status === 'Denied' ||
      value.status === 'Unknown')
  );
}

function isPhotoAdjudication(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.action === 'AGREE' ||
      value.action === 'CORRECT_OVERRIDE' ||
      value.action === 'MARK_IMAGE_UNUSABLE') &&
    (typeof value.category === 'string' || value.category === null) &&
    Array.isArray(value.visibleFeatures) &&
    value.visibleFeatures.every((feature) => typeof feature === 'string') &&
    typeof value.rationale === 'string' &&
    (typeof value.referralSpecialty === 'string' ||
      value.referralSpecialty === null) &&
    typeof value.reviewer === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isSignedDecision(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.notes === 'string' &&
    typeof value.rationale === 'string' &&
    (value.disposition === 'SELF_CARE' ||
      value.disposition === 'FOLLOW_UP' ||
      value.disposition === 'REFERRED' ||
      value.disposition === 'EMERGENCY' ||
      value.disposition === 'ADMIT') &&
    (typeof value.reportHash === 'string' || value.reportHash === null) &&
    (typeof value.reportSignature === 'string' ||
      value.reportSignature === null) &&
    (typeof value.signedAt === 'string' || value.signedAt === null) &&
    typeof value.clinicianEmail === 'string' &&
    Array.isArray(value.prescriptions) &&
    value.prescriptions.every(
      (item) =>
        isRecord(item) &&
        typeof item.medication === 'string' &&
        typeof item.form === 'string' &&
        typeof item.dosage === 'string' &&
        typeof item.frequency === 'string' &&
        typeof item.duration === 'string' &&
        typeof item.quantity === 'string',
    ) &&
    Array.isArray(value.referrals) &&
    value.referrals.every(
      (item) =>
        isRecord(item) &&
        typeof item.specialty === 'string' &&
        typeof item.rationale === 'string',
    )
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
    value.patientReportedFacts.every(isSymptom) &&
    Array.isArray(value.measuredDeviceFindings) &&
    value.measuredDeviceFindings.every(isDeviceReading) &&
    typeof value.aiInterpretation === 'string' &&
    Array.isArray(value.clinicianLedNextSteps) &&
    value.clinicianLedNextSteps.every((step) => typeof step === 'string')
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

function isCaseSource(value: unknown): value is CaseSource {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    typeof value.audioAvailable === 'boolean' &&
    typeof value.audioNotice === 'string' &&
    Array.isArray(value.transcriptTurns) &&
    value.transcriptTurns.every(
      (turn) =>
        isRecord(turn) &&
        typeof turn.turnId === 'string' &&
        typeof turn.text === 'string' &&
        typeof turn.startedAt === 'string' &&
        typeof turn.endedAt === 'string',
    ) &&
    Array.isArray(value.symptoms) &&
    value.symptoms.every(isSymptom) &&
    Array.isArray(value.readings) &&
    value.readings.every(isDeviceReading) &&
    Array.isArray(value.auditEvents) &&
    value.auditEvents.every(
      (event) =>
        isRecord(event) &&
        typeof event.sequence === 'number' &&
        typeof event.timestamp === 'string' &&
        typeof event.actor === 'string' &&
        typeof event.eventType === 'string' &&
        typeof event.prevHash === 'string' &&
        typeof event.hash === 'string',
    )
  );
}

async function readJson(response: Response): Promise<unknown> {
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
    if (response.status === 401) {
      clearAccessToken();
    }
    throw new Error(message);
  }
  return body;
}

async function requestJson(
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(init.headers);
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return readJson(
    await fetch(path, {
      ...init,
      headers,
    }),
  );
}

export function getAccessToken(): string | null {
  return window.sessionStorage.getItem(accessTokenKey);
}

export function getAccessTokenRole(): AuthenticatedClinician['role'] | null {
  const role = window.sessionStorage.getItem(accessTokenRoleKey);
  return role === 'RMP' || role === 'ADMIN' ? role : null;
}

function saveAccessToken(token: string): void {
  window.sessionStorage.setItem(accessTokenKey, token);
}

function saveAccessTokenRole(role: AuthenticatedClinician['role']): void {
  window.sessionStorage.setItem(accessTokenRoleKey, role);
}

export function clearAccessToken(): void {
  window.sessionStorage.removeItem(accessTokenKey);
  window.sessionStorage.removeItem(accessTokenRoleKey);
}

export async function beginPasswordLogin(
  identifier: string,
  password: string,
): Promise<OtpChallenge> {
  const isEmail = identifier.includes('@');
  const body = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(
      isEmail
        ? { email: identifier.trim(), password }
        : { councilRegNo: identifier.trim(), password },
    ),
  });
  if (
    !isRecord(body) ||
    typeof body.challengeId !== 'string' ||
    typeof body.expiresIn !== 'number'
  ) {
    throw new Error('The server returned an invalid OTP challenge.');
  }
  return {
    challengeId: body.challengeId,
    expiresIn: body.expiresIn,
    ...(typeof body.demoOtp === 'string' ? { demoOtp: body.demoOtp } : {}),
  };
}

export async function beginMockSso(
  email: string,
  code: string,
): Promise<OtpChallenge> {
  const body = await requestJson('/api/auth/oidc/mock', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), code }),
  });
  if (
    !isRecord(body) ||
    typeof body.challengeId !== 'string' ||
    typeof body.expiresIn !== 'number'
  ) {
    throw new Error('The server returned an invalid SSO challenge.');
  }
  return {
    challengeId: body.challengeId,
    expiresIn: body.expiresIn,
    ...(typeof body.demoOtp === 'string' ? { demoOtp: body.demoOtp } : {}),
  };
}

export async function verifyOtp(
  challengeId: string,
  otp: string,
): Promise<AuthenticatedClinician> {
  const body = await requestJson('/api/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, otp }),
  });
  if (
    !isRecord(body) ||
    typeof body.accessToken !== 'string' ||
    !isRecord(body.user) ||
    typeof body.user.id !== 'string' ||
    typeof body.user.email !== 'string' ||
    (body.user.role !== 'RMP' && body.user.role !== 'ADMIN')
  ) {
    throw new Error('The server returned an invalid authentication response.');
  }
  saveAccessToken(body.accessToken);
  saveAccessTokenRole(body.user.role);
  return {
    id: body.user.id,
    email: body.user.email,
    role: body.user.role,
  };
}

export async function getQueue(): Promise<QueueCase[]> {
  const body = await requestJson('/api/clinician/queue');
  if (
    !isRecord(body) ||
    !Array.isArray(body.cases) ||
    !body.cases.every(isQueueCase)
  ) {
    throw new Error('The server returned an invalid case queue.');
  }
  return body.cases;
}

export async function getClinicianCase(id: string): Promise<ClinicianCase> {
  const body = await requestJson(
    `/api/clinician/cases/${encodeURIComponent(id)}`,
  );
  if (!isClinicianCase(body)) {
    throw new Error('The server returned an invalid clinician case.');
  }
  return body;
}

export async function getCaseSource(id: string): Promise<CaseSource> {
  const body = await requestJson(
    `/api/clinician/cases/${encodeURIComponent(id)}/source`,
  );
  if (!isRecord(body) || !isCaseSource(body)) {
    throw new Error('The server returned invalid source data.');
  }
  return body;
}

export async function getCasePhoto(id: string): Promise<Blob> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(
    `/api/clinician/cases/${encodeURIComponent(id)}/photo`,
    { headers },
  );
  if (!response.ok) {
    const body = await readJson(response);
    throw new Error(
      isRecord(body) && typeof body.error === 'string'
        ? body.error
        : 'The patient photo could not be loaded.',
    );
  }
  if (!response.headers.get('content-type')?.startsWith('image/')) {
    throw new Error('The server returned an invalid patient photo.');
  }
  return response.blob();
}

export async function submitPhotoReview(
  id: string,
  review: PhotoReviewInput,
): Promise<void> {
  await requestJson(
    `/api/clinician/cases/${encodeURIComponent(id)}/photo-adjudication`,
    { method: 'POST', body: JSON.stringify(review) },
  );
}

export async function signCase(
  id: string,
  decision: DecisionInput,
): Promise<SignedReport> {
  const body = await requestJson(
    `/api/clinician/cases/${encodeURIComponent(id)}/sign`,
    { method: 'POST', body: JSON.stringify(decision) },
  );
  if (
    !isRecord(body) ||
    typeof body.decisionId !== 'string' ||
    typeof body.reportHash !== 'string' ||
    typeof body.signature !== 'string' ||
    typeof body.pdfPath !== 'string' ||
    typeof body.expiresAt !== 'string' ||
    typeof body.signedAt !== 'string' ||
    typeof body.clinicianEmail !== 'string'
  ) {
    throw new Error('The server returned an invalid signed report.');
  }
  return {
    decisionId: body.decisionId,
    reportHash: body.reportHash,
    signature: body.signature,
    signedAt: body.signedAt,
    clinicianEmail: body.clinicianEmail,
    pdfPath: body.pdfPath,
    expiresAt: body.expiresAt,
  };
}

export async function getSignedPdfLink(id: string): Promise<SignedPdfLink> {
  const body = await requestJson(
    `/api/clinician/cases/${encodeURIComponent(id)}/signed-report-link`,
  );
  if (
    !isRecord(body) ||
    typeof body.pdfPath !== 'string' ||
    typeof body.expiresAt !== 'string'
  ) {
    throw new Error('The server returned an invalid signed report link.');
  }
  return { pdfPath: body.pdfPath, expiresAt: body.expiresAt };
}

export async function downloadSignedPdf(path: string): Promise<Blob> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`The signed PDF download failed (${response.status}).`);
  }
  if (!response.headers.get('content-type')?.includes('application/pdf')) {
    throw new Error('The server returned an invalid signed PDF.');
  }
  return response.blob();
}
