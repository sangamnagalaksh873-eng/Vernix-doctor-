import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { deferBloodTests, saveManualReadings } from '../api/sessions';
import type { ManualReadingInput } from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { useSessionStore } from '../store/useSessionStore';

const qualityReasonLabels: Record<string, string> = {
  'insufficient-light': 'Insufficient lighting',
  overexposed: 'Overexposure',
  'motion-blur': 'Motion blur or poor focus',
};

function FallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const sessionId = useSessionStore((state) => state.sessionId);
  const photoQualityReasons = useSessionStore(
    (state) => state.photoQualityReasons,
  );
  const readings = useSessionStore((state) => state.readings);
  const [staffId, setStaffId] = useState('');
  const [rbsValue, setRbsValue] = useState('');
  const [hbValue, setHbValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const routeState: unknown = location.state;
  const routeReasons =
    typeof routeState === 'object' &&
    routeState !== null &&
    'reasons' in routeState &&
    Array.isArray(routeState.reasons)
      ? routeState.reasons.filter(
          (reason): reason is string => typeof reason === 'string',
        )
      : [];
  const reasons = routeReasons.length > 0 ? routeReasons : photoQualityReasons;

  const addManualReadings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sessionId) {
      return;
    }

    const values: ManualReadingInput[] = [];
    if (rbsValue !== '') {
      values.push({ testCode: 'RBS', value: Number(rbsValue), unit: 'mg/dL' });
    }
    if (hbValue !== '') {
      values.push({ testCode: 'HB', value: Number(hbValue), unit: 'g/dL' });
    }
    if (!staffId.trim() || values.length === 0) {
      setError('Enter a staff ID and at least one manual reading.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const savedReadings = await saveManualReadings(
        sessionId,
        staffId.trim(),
        values,
      );
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState((state) => ({
        readings: [
          ...state.readings.filter(
            (existing) =>
              !savedReadings.some(
                (saved) => saved.testCode === existing.testCode,
              ),
          ),
          ...savedReadings,
        ],
        deferredBloodTests: false,
      }));
      navigate('/triage');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Manual readings could not be saved.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const deferTests = async () => {
    if (!sessionId) {
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await deferBloodTests(sessionId);
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState({ deferredBloodTests: true });
      navigate('/triage');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Deferred tests could not be saved.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="kiosk-flow-page">
      <Stepper currentStep={4} />
      <header className="flow-heading">
        <p className="eyebrow">Fallback and manual entry</p>
        <h1>Continue without an image category or analyzer</h1>
        <p>
          No image category is inferred when a photo is unusable or unavailable.
          Device-free blood entries are explicitly marked MANUAL.
        </p>
      </header>

      <div className="fallback-layout">
        <Card title="Photo quality fallback">
          {reasons.length > 0 ? (
            <ul className="reason-list">
              {reasons.map((reason) => (
                <li key={reason}>
                  {qualityReasonLabels[reason] ?? 'Image quality could not be confirmed'}
                </li>
              ))}
            </ul>
          ) : (
            <p>No image quality category is available.</p>
          )}
          <div className="flow-actions">
            <Button
              disabled={isSaving}
              onClick={() => navigate('/camera')}
              variant="secondary"
            >
              Retake photo
            </Button>
            <Badge status="Unknown">AI image category: Unknown</Badge>
          </div>
        </Card>

        <Card title="POC analyzer offline — staff manual entry">
          <Banner tone="warning">
            Manual values do not come from an analyzer. Enter them only when
            authorized; staff ID and source are recorded with every entry. This
            prototype records a staff ID but does not authenticate staff.
          </Banner>
          {error && <Banner tone="warning">{error}</Banner>}
          <form className="manual-reading-form" onSubmit={addManualReadings}>
            <label>
              Staff ID
              <input
                autoComplete="off"
                onChange={(event) => setStaffId(event.currentTarget.value)}
                required
                value={staffId}
              />
            </label>
            <label>
              RBS (mg/dL)
              <input
                inputMode="decimal"
                max="2000"
                min="0"
                onChange={(event) => setRbsValue(event.currentTarget.value)}
                step="any"
                type="number"
                value={rbsValue}
              />
            </label>
            <label>
              Hb (g/dL)
              <input
                inputMode="decimal"
                max="30"
                min="0"
                onChange={(event) => setHbValue(event.currentTarget.value)}
                step="any"
                type="number"
                value={hbValue}
              />
            </label>
            <Button
              disabled={isSaving || (rbsValue === '' && hbValue === '')}
              size="large"
              type="submit"
            >
              {isSaving ? 'Saving…' : 'Save MANUAL readings'}
            </Button>
          </form>

          {readings.filter((reading) => reading.source === 'MANUAL').length >
            0 && (
            <ul className="manual-reading-list">
              {readings
                .filter((reading) => reading.source === 'MANUAL')
                .map((reading) => (
                  <li key={reading.id}>
                    {reading.testCode}: {reading.normalizedValue} {reading.unit}{' '}
                    <Badge status="Manual">MANUAL</Badge>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>
      <div className="flow-actions flow-actions--center">
        <Button
          disabled={isSaving}
          onClick={() => void deferTests()}
          size="large"
          variant="secondary"
        >
          Defer blood tests and proceed with vitals
        </Button>
      </div>
    </main>
  );
}

export default FallbackPage;
