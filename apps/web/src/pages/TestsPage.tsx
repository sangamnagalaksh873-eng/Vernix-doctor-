import { useState } from 'react';
import type { DeviceReading, DeviceTestCode } from '@vinexa/shared';
import { Navigate, useNavigate } from 'react-router-dom';
import { runDeviceTest } from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { useSessionStore } from '../store/useSessionStore';

interface TestDefinition {
  code: DeviceTestCode;
  label: string;
}

const groups: { title: string; tests: TestDefinition[] }[] = [
  {
    title: 'Blood pressure and heart rate',
    tests: [
      { code: 'BP_SYSTOLIC', label: 'Systolic blood pressure' },
      { code: 'BP_DIASTOLIC', label: 'Diastolic blood pressure' },
      { code: 'HR', label: 'Heart rate' },
    ],
  },
  {
    title: 'Vitals',
    tests: [
      { code: 'SPO2', label: 'Oxygen saturation' },
      { code: 'TEMPERATURE', label: 'Temperature' },
    ],
  },
  {
    title: 'POC blood panel (simulated)',
    tests: [
      { code: 'HB', label: 'Hemoglobin' },
      { code: 'LIPID', label: 'Total cholesterol' },
      { code: 'HBA1C', label: 'HbA1c' },
      { code: 'RBS', label: 'Random blood sugar' },
    ],
  },
];

const requiredVitals: DeviceTestCode[] = [
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'HR',
  'SPO2',
  'TEMPERATURE',
];

function readingLabel(reading: DeviceReading) {
  return `${reading.normalizedValue} ${reading.unit}`;
}

function TestsPage() {
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const triageResult = useSessionStore((state) => state.triageResult);
  const readings = useSessionStore((state) => state.readings);
  const deferredBloodTests = useSessionStore(
    (state) => state.deferredBloodTests,
  );
  const [busyCode, setBusyCode] = useState<DeviceTestCode | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (triageResult?.status !== 'PASSED') {
    return <Navigate replace to="/triage" />;
  }

  const requiredVitalsReady = requiredVitals.every((code) =>
    readings.some(
      (reading) =>
        reading.testCode === code &&
        reading.validationStatus !== 'INVALID',
    ),
  );

  const measure = async (testCode: DeviceTestCode) => {
    if (!sessionId) {
      return;
    }
    setBusyCode(testCode);
    setError(null);
    try {
      const newReadings = await runDeviceTest(sessionId, testCode);
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState((state) => ({
        readings: [
          ...state.readings.filter(
            (existing) =>
              !newReadings.some(
                (newReading) => newReading.testCode === existing.testCode,
              ),
          ),
          ...newReadings,
        ],
      }));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The simulated test did not return a valid reading.',
      );
    } finally {
      setBusyCode(null);
    }
  };

  const readingFor = (testCode: DeviceTestCode) =>
    readings.find((reading) => reading.testCode === testCode);

  return (
    <main className="kiosk-flow-page">
      <Stepper currentStep={5} />
      <header className="flow-heading">
        <p className="eyebrow">Guided tests</p>
        <h1>Device readings and validation</h1>
        <p>
          Device adapters are simulators. Reference ranges and sample values
          are illustrative only, not clinical thresholds.
        </p>
      </header>

      {error && <Banner tone="warning">{error}</Banner>}
      {deferredBloodTests && (
        <Banner tone="warning">
          Blood tests were deferred. Vitals may still be collected; any saved
          manual values remain clearly marked.
        </Banner>
      )}

      <div className="test-groups">
        {groups.map((group) => (
          <Card className="test-group" key={group.title} title={group.title}>
            <div className="test-cards">
              {group.tests.map((test) => {
                const reading = readingFor(test.code);
                const isBloodTest = ['HB', 'LIPID', 'HBA1C', 'RBS'].includes(
                  test.code,
                );
                const isUnlocked =
                  triageResult.permittedTests.includes(test.code) &&
                  (!deferredBloodTests || !isBloodTest);
                return (
                  <article className="test-card" key={test.code}>
                    <div className="test-card__heading">
                      <h3>{test.label}</h3>
                      <Badge status={isUnlocked ? 'Validated' : 'Unknown'}>
                        {isUnlocked ? 'READY' : 'DEFERRED'}
                      </Badge>
                    </div>
                    {reading ? (
                      <div className="reading-result">
                        <strong>{readingLabel(reading)}</strong>
                        <span>
                          Device: {reading.deviceId} ·{' '}
                          {new Date(reading.timestamp).toLocaleString()}
                        </span>
                        <span>
                          Reference: {reading.referenceRange.min}–{reading.referenceRange.max}{' '}
                          {reading.unit}
                        </span>
                        <span>Source: {reading.source}</span>
                        <Badge
                          status={
                            reading.validationStatus === 'VALIDATED'
                              ? 'Validated'
                              : reading.validationStatus === 'WARNING'
                                ? 'Warning'
                                : 'Invalid'
                          }
                        >
                          {reading.validationStatus}
                        </Badge>
                      </div>
                    ) : (
                      <p>No reading recorded.</p>
                    )}
                    <Button
                      disabled={!isUnlocked || busyCode !== null}
                      onClick={() => void measure(test.code)}
                      variant={reading ? 'secondary' : 'primary'}
                    >
                      {busyCode === test.code
                        ? 'Measuring…'
                        : reading
                          ? 'Repeat test'
                          : 'Start test'}
                    </Button>
                  </article>
                );
              })}
            </div>
          </Card>
        ))}
      </div>

      <Banner tone="info">
        Raw simulator payload, normalized value, unit, device ID, timestamp,
        reference range, source, and validation status are retained for the
        report.
      </Banner>
      <div className="flow-actions">
        <Button
          onClick={() => navigate('/fallback')}
          variant="secondary"
        >
          Add manual RBS / Hb
        </Button>
        <Button
          disabled={!requiredVitalsReady}
          onClick={() => navigate('/report')}
          size="large"
        >
          Validate & proceed to summary
        </Button>
      </div>
      {!requiredVitalsReady && (
        <p className="form-hint">
          Collect a non-invalid reading for each core vital to continue. Blood
          tests may be deferred.
        </p>
      )}
    </main>
  );
}

export default TestsPage;
