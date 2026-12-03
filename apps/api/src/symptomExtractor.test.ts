import { describe, expect, it } from 'vitest';
import { extractSymptoms } from './symptomExtractor.js';

describe('extractSymptoms', () => {
  it('uses Unknown for categories with no mention', () => {
    const symptoms = extractSymptoms('');

    expect(symptoms.length).toBeGreaterThan(0);
    expect(symptoms.every((symptom) => symptom.status === 'Unknown')).toBe(
      true,
    );
    expect(symptoms.some((symptom) => symptom.status === 'Denied')).toBe(
      false,
    );
  });

  it('marks a symptom Confirmed only when mentioned without explicit negation', () => {
    const symptoms = extractSymptoms('I have a headache.');

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-headache')
        ?.status,
    ).toBe('Confirmed');
  });

  it('extracts confusion for the versioned demo triage rule', () => {
    const symptoms = extractSymptoms('I feel confused.');

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-confusion')
        ?.status,
    ).toBe('Confirmed');
  });

  it('preserves explicit denials separately from unknown symptoms', () => {
    const symptoms = extractSymptoms('I have no fever.');

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-fever')
        ?.status,
    ).toBe('Denied');
    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-headache')
        ?.status,
    ).toBe('Unknown');
  });

  it('marks conflicting mentions Unknown rather than choosing a status', () => {
    const symptoms = extractSymptoms(
      'I have a fever, but I do not have a fever now.',
    );

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-fever')
        ?.status,
    ).toBe('Unknown');
  });

  it('recognizes Telugu patient wording without treating absence as Unknown', () => {
    const symptoms = extractSymptoms('నాకు జ్వరం లేదు.', 'te');

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-fever')
        ?.status,
    ).toBe('Denied');
    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-headache')
        ?.status,
    ).toBe('Unknown');
  });

  it('does not carry a denial across a contrast in the same sentence', () => {
    const symptoms = extractSymptoms(
      'Without fever, I have a headache.',
    );

    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-fever')
        ?.status,
    ).toBe('Denied');
    expect(
      symptoms.find((symptom) => symptom.id === 'primarySymptoms-headache')
        ?.status,
    ).toBe('Confirmed');
  });
});
