import ruleset from './rules-v1.2.json' with { type: 'json' };
import type {
  DeviceTestCode,
  PhotoStatus,
  SafetyCheck,
  SymptomItem,
  TriageResult,
} from '@vinexa/shared';

interface TriageInput {
  symptoms: SymptomItem[];
  photoStatus: PhotoStatus;
  safetyChecks: SafetyCheck[];
}

interface RuleDefinition {
  id: string;
  label: string;
  checkId: SafetyCheck['id'];
  symptomId?: string;
}

const permittedTests: DeviceTestCode[] = [
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'HR',
  'SPO2',
  'TEMPERATURE',
  'HB',
  'LIPID',
  'HBA1C',
  'RBS',
];

const definitions = ruleset.rules as RuleDefinition[];
export const triageCheckDefinitions: Pick<SafetyCheck, 'id' | 'label'>[] =
  definitions.map(({ checkId, label }) => ({ id: checkId, label }));

export function evaluateTriage(
  input: TriageInput,
  now = new Date(),
): TriageResult {
  const redFlags = definitions
    .filter((rule) => {
      const check = input.safetyChecks.find((item) => item.id === rule.checkId);
      return check?.status === 'Confirmed';
    })
    .map((rule) => rule.label);
  const hasIntakeFacts = input.symptoms.some(
    (symptom) => symptom.status !== 'Unknown',
  );
  const checksComplete = definitions.every((rule) =>
    input.safetyChecks.some(
      (check) => check.id === rule.checkId && check.status !== 'Unknown',
    ),
  );
  const hasConflictingAnswers = definitions.some((rule) => {
    if (!rule.symptomId) {
      return false;
    }
    const symptomReported = input.symptoms.some(
      (symptom) =>
        symptom.id === rule.symptomId && symptom.status === 'Confirmed',
    );
    const safetyCheckDenied = input.safetyChecks.some(
      (check) => check.id === rule.checkId && check.status === 'Denied',
    );
    return symptomReported && safetyCheckDenied;
  });
  const hasPhotoDecision = input.photoStatus === 'CONFIRMED' ||
    input.photoStatus === 'DEFERRED';
  const status =
    redFlags.length > 0
      ? 'ESCALATE'
      : !hasIntakeFacts ||
          !checksComplete ||
          hasConflictingAnswers ||
          !hasPhotoDecision ||
          input.photoStatus === 'CONFIRMED'
        ? 'REVIEW_REQUIRED'
        : 'PASSED';

  return {
    status,
    redFlags,
    approvedPathway:
      status === 'PASSED'
        ? 'Demo vitals and guided test pathway; rules are not clinically approved.'
        : status === 'ESCALATE'
          ? 'Stop kiosk testing and seek urgent human assessment.'
          : 'Automated checks cannot clear this case; seek RMP review.',
    permittedTests: status === 'PASSED' ? permittedTests : [],
    rulesetVersion: ruleset.version,
    triagedAt: now.toISOString(),
  };
}
