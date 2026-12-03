import { describe, expect, it, vi } from 'vitest';
import { hasRequiredConsents, useSessionStore } from './useSessionStore';

describe('hasRequiredConsents', () => {
  it.each([
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [true, true, true],
  ])(
    'requires both consents (clinical=%s, photography=%s)',
    (clinicalData, rashPhotography, expected) => {
      expect(
        hasRequiredConsents({ clinicalData, rashPhotography }),
      ).toBe(expected);
    },
  );
});

describe('session wipe', () => {
  it('clears session data while retaining the language preference', () => {
    const revokeObjectUrl = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined);
    useSessionStore.setState({
      sessionId: 'demo-session',
      language: 'te',
      consents: { clinicalData: true, rashPhotography: true },
      transcript: 'temporary transcript',
      transcriptTurns: [
        {
          turnId: 'temporary-turn',
          text: 'temporary transcript',
          startedAt: '2026-01-01T10:00:00.000Z',
          endedAt: '2026-01-01T10:01:00.000Z',
          source: 'MANUAL',
        },
      ],
      symptoms: [
        {
          id: '1',
          category: 'primarySymptoms',
          label: 'headache',
          status: 'Confirmed',
        },
      ],
      photo: 'blob:temporary-photo',
      photoStatus: 'CONFIRMED',
      photoQuality: 'GOOD',
      photoQualityReasons: [],
      deferredBloodTests: true,
      readings: [],
      triageResult: null,
      report: {
        sessionId: 'demo-session',
        generatedAt: '2026-01-01T10:01:00.000Z',
        photoStatus: 'CONFIRMED',
        bloodTestsDeferred: true,
        patientReportedFacts: [],
        measuredDeviceFindings: [],
        aiInterpretation: 'No model configured.',
        clinicianLedNextSteps: [],
      },
    });

    useSessionStore.getState().wipe();

    const state = useSessionStore.getState();
    expect(state.sessionId).toBeNull();
    expect(state.language).toBe('te');
    expect(state.consents).toEqual({
      clinicalData: false,
      rashPhotography: false,
    });
    expect(state.transcript).toBe('');
    expect(state.transcriptTurns).toEqual([]);
    expect(state.symptoms).toEqual([]);
    expect(state.photo).toBeNull();
    expect(state.photoStatus).toBe('NOT_CAPTURED');
    expect(state.photoQuality).toBe('UNASSESSED');
    expect(state.photoQualityReasons).toEqual([]);
    expect(state.deferredBloodTests).toBe(false);
    expect(state.report).toBeNull();
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:temporary-photo');
    revokeObjectUrl.mockRestore();
  });
});
