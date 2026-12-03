import { create } from 'zustand';
import type {
  DeviceReading,
  HealthReport,
  LanguageCode,
  PhotoQuality,
  PhotoStatus,
  SafetyCheck,
  SymptomItem,
  TranscriptTurn,
  TriageResult,
} from '@vinexa/shared';

export type {
  DeviceReading,
  DeviceTestCode,
  HealthReport,
  LanguageCode,
  PhotoQuality,
  PhotoStatus,
  SafetyCheck,
  SafetyCheckId,
  ReadingSource,
  ReadingValidationStatus,
  SymptomCategory,
  SymptomItem,
  SymptomStatus,
  TranscriptTurn,
  TriageResult,
  TriageStatus,
} from '@vinexa/shared';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
] as const satisfies readonly { code: LanguageCode; label: string }[];

interface SessionData {
  sessionId: string | null;
  language: LanguageCode;
  consents: {
    clinicalData: boolean;
    rashPhotography: boolean;
  };
  transcript: string;
  transcriptTurns: TranscriptTurn[];
  symptoms: SymptomItem[];
  safetyChecks: SafetyCheck[];
  photo: string | null;
  photoStatus: PhotoStatus;
  photoQuality: PhotoQuality;
  photoQualityReasons: string[];
  deferredBloodTests: boolean;
  readings: DeviceReading[];
  triageResult: TriageResult | null;
  report: HealthReport | null;
}

export function hasRequiredConsents(consents: SessionData['consents']): boolean {
  return consents.clinicalData && consents.rashPhotography;
}

interface SessionStore extends SessionData {
  wipe: () => void;
}

const initialSessionData = (): SessionData => ({
  sessionId: null,
  language: 'en',
  consents: {
    clinicalData: false,
    rashPhotography: false,
  },
  transcript: '',
  transcriptTurns: [],
  symptoms: [],
  safetyChecks: [],
  photo: null,
  photoStatus: 'NOT_CAPTURED',
  photoQuality: 'UNASSESSED',
  photoQualityReasons: [],
  deferredBloodTests: false,
  readings: [],
  triageResult: null,
  report: null,
});

export const useSessionStore = create<SessionStore>((set) => ({
  ...initialSessionData(),
  wipe: () =>
    set((state) => {
      if (state.photo?.startsWith('blob:')) {
        URL.revokeObjectURL(state.photo);
      }
      return {
        ...initialSessionData(),
        language: state.language,
      };
    }),
}));
