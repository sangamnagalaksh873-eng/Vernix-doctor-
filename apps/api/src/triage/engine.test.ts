import { describe, expect, it } from 'vitest';
import type { SafetyCheck, SafetyCheckId, SymptomItem } from '@vinexa/shared';
import { evaluateTriage } from './engine.js';

const checkIds: SafetyCheckId[] = [
  'chestPain',
  'difficultyBreathing',
  'suddenSevereDizziness',
  'confusion',
  'highFeverToxicSigns',
];

const checks = (
  confirmedId?: SafetyCheckId,
): SafetyCheck[] =>
  checkIds.map((id) => {
    const status: SafetyCheck['status'] =
      id === confirmedId ? 'Confirmed' : 'Denied';
    return { id, label: id, status };
  });

const symptom = (
  id: string,
  label: string,
  status: SymptomItem['status'],
): SymptomItem => ({
  id,
  category: 'primarySymptoms',
  label,
  status,
});

describe('evaluateTriage', () => {
  it.each([
    ['chest-pain', 'chestPain'],
    ['difficulty breathing', 'difficultyBreathing'],
    ['sudden severe dizziness', 'suddenSevereDizziness'],
    ['confusion', 'confusion'],
    ['high fever with toxic signs', 'highFeverToxicSigns'],
  ] as const)(
    'escalates on the %s rule',
    (_rule, checkId) => {
    const result = evaluateTriage({
      symptoms: [symptom('primarySymptoms-headache', 'Headache', 'Confirmed')],
      photoStatus: 'DEFERRED',
      safetyChecks: checks(checkId),
    });

    expect(result.status).toBe('ESCALATE');
    expect(result.redFlags).toHaveLength(1);
    expect(result.permittedTests).toEqual([]);
    },
  );

  it('passes only when every required safety check is explicitly denied', () => {
    const result = evaluateTriage({
      symptoms: [symptom('primarySymptoms-headache', 'Headache', 'Confirmed')],
      photoStatus: 'DEFERRED',
      safetyChecks: checks(),
    });

    expect(result.status).toBe('PASSED');
  });

  it('requires review when checks are unknown or an image has no assessment', () => {
    const unknownChecks = checks().map((check) =>
      check.id === 'confusion' ? { ...check, status: 'Unknown' as const } : check,
    );
    const result = evaluateTriage({
      symptoms: [symptom('primarySymptoms-headache', 'Headache', 'Confirmed')],
      photoStatus: 'NOT_CAPTURED',
      safetyChecks: unknownChecks,
    });

    expect(result.status).toBe('REVIEW_REQUIRED');
    expect(result.permittedTests).toEqual([]);

    const unassessedPhoto = evaluateTriage({
      symptoms: [symptom('primarySymptoms-headache', 'Headache', 'Confirmed')],
      photoStatus: 'CONFIRMED',
      safetyChecks: checks(),
    });
    expect(unassessedPhoto.status).toBe('REVIEW_REQUIRED');
  });

  it('requires review when a red-flag symptom conflicts with a denied safety answer', () => {
    const result = evaluateTriage({
      symptoms: [
        symptom('primarySymptoms-chest-pain', 'Chest pain', 'Confirmed'),
        symptom('primarySymptoms-headache', 'Headache', 'Confirmed'),
      ],
      photoStatus: 'DEFERRED',
      safetyChecks: checks(),
    });

    expect(result.status).toBe('REVIEW_REQUIRED');
    expect(result.permittedTests).toEqual([]);
  });
});
