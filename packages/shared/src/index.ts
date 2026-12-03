export const APP_NAME = 'VINEXA Health ATM';

export type LanguageCode = 'en' | 'te' | 'hi' | 'ta' | 'kn';

export const APP_ROUTES = {
  kiosk: [
    '/kiosk/welcome',
    '/consent',
    '/intake',
    '/camera',
    '/triage',
    '/tests',
    '/report',
    '/closure',
    '/fallback',
  ],
  clinician: [
    '/rmp/login',
    '/rmp/queue',
    '/rmp/case/:id',
    '/rmp/source/:id',
    '/rmp/photo/:id',
    '/rmp/sign/:id',
  ],
  admin: ['/admin'],
} as const;

export type SymptomCategory =
  | 'primarySymptoms'
  | 'onsetDuration'
  | 'severity'
  | 'currentMedications'
  | 'allergiesRiskFactors';

export type SymptomStatus = 'Confirmed' | 'Denied' | 'Unknown';

export interface SymptomItem {
  id: string;
  category: SymptomCategory;
  label: string;
  status: SymptomStatus;
}

export interface TranscriptTurn {
  turnId: string;
  text: string;
  startedAt: string;
  endedAt: string;
  source: 'SPEECH' | 'MANUAL' | 'MIXED';
}

export type DeviceTestCode =
  | 'BP_SYSTOLIC'
  | 'BP_DIASTOLIC'
  | 'HR'
  | 'SPO2'
  | 'TEMPERATURE'
  | 'HB'
  | 'LIPID'
  | 'HBA1C'
  | 'RBS';

export type ReadingSource = 'AUTO' | 'MANUAL';
export type ReadingValidationStatus = 'VALIDATED' | 'WARNING' | 'INVALID';

export interface DeviceReading {
  id: string;
  testCode: DeviceTestCode;
  rawPayload: unknown;
  normalizedValue: number;
  unit: string;
  deviceId: string;
  timestamp: string;
  source: ReadingSource;
  referenceRange: {
    min: number;
    max: number;
  };
  validationStatus: ReadingValidationStatus;
}

export type TriageStatus = 'PASSED' | 'ESCALATE' | 'REVIEW_REQUIRED';
export type SafetyCheckId =
  | 'chestPain'
  | 'difficultyBreathing'
  | 'suddenSevereDizziness'
  | 'confusion'
  | 'highFeverToxicSigns';

export interface SafetyCheck {
  id: SafetyCheckId;
  label: string;
  status: SymptomStatus;
}

export interface TriageResult {
  status: TriageStatus;
  redFlags: string[];
  approvedPathway: string;
  permittedTests: DeviceTestCode[];
  rulesetVersion: string;
  triagedAt: string;
}

export interface HealthReport {
  sessionId: string;
  generatedAt: string;
  photoStatus: PhotoStatus;
  bloodTestsDeferred: boolean;
  patientReportedFacts: SymptomItem[];
  measuredDeviceFindings: DeviceReading[];
  aiInterpretation: string;
  clinicianLedNextSteps: string[];
}

export type PhotoStatus = 'NOT_CAPTURED' | 'CONFIRMED' | 'DEFERRED';
export type PhotoQuality = 'GOOD' | 'POOR' | 'UNASSESSED';
