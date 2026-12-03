import { useState } from 'react';
import type {
  SafetyCheck,
  SafetyCheckId,
  SymptomItem,
  SymptomStatus,
} from '../store/useSessionStore';
import { useNavigate } from 'react-router-dom';
import { runTriage } from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { useSessionStore } from '../store/useSessionStore';

const checkPrompts: {
  id: SafetyCheckId;
  label: string;
  symptomId?: string;
}[] = [
  {
    id: 'chestPain',
    label: 'Are you experiencing chest pain?',
    symptomId: 'primarySymptoms-chest-pain',
  },
  {
    id: 'difficultyBreathing',
    label: 'Are you having difficulty breathing?',
    symptomId: 'primarySymptoms-shortness-of-breath',
  },
  {
    id: 'suddenSevereDizziness',
    label: 'Have you had sudden, severe dizziness?',
    symptomId: 'primarySymptoms-dizziness',
  },
  {
    id: 'confusion',
    label: 'Are you feeling confused?',
    symptomId: 'primarySymptoms-confusion',
  },
  {
    id: 'highFeverToxicSigns',
    label:
      'Do you have high fever together with confusion, severe weakness, or unusual drowsiness?',
    symptomId: 'primarySymptoms-fever',
  },
];

const answerStatuses: SymptomStatus[] = ['Confirmed', 'Denied', 'Unknown'];

function isSymptomStatus(value: string): value is SymptomStatus {
  return value === 'Confirmed' || value === 'Denied' || value === 'Unknown';
}

function createInitialChecks(
  symptoms: SymptomItem[],
  savedChecks: SafetyCheck[],
): SafetyCheck[] {
  return checkPrompts.map((prompt) => {
    const saved = savedChecks.find((check) => check.id === prompt.id);
    if (saved) {
      return { ...saved, label: prompt.label };
    }

    const extracted = prompt.symptomId
      ? symptoms.find((item) => item.id === prompt.symptomId)
      : undefined;
    const status: SymptomStatus =
      prompt.id !== 'suddenSevereDizziness' &&
      prompt.id !== 'highFeverToxicSigns' &&
      extracted &&
      extracted.status !== 'Unknown'
        ? extracted.status
        : 'Unknown';
    return { id: prompt.id, label: prompt.label, status };
  });
}

function TriagePage() {
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const symptoms = useSessionStore((state) => state.symptoms);
  const photoStatus = useSessionStore((state) => state.photoStatus);
  const triageResult = useSessionStore((state) => state.triageResult);
  const storedSafetyChecks = useSessionStore((state) => state.safetyChecks);
  const [safetyChecks, setSafetyChecks] = useState(() =>
    createInitialChecks(symptoms, storedSafetyChecks),
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateCheck = (id: SafetyCheckId, status: SymptomStatus) => {
    const nextChecks = safetyChecks.map((check) =>
      check.id === id ? { ...check, status } : check,
    );
    setSafetyChecks(nextChecks);
    useSessionStore.setState({
      safetyChecks: nextChecks,
      triageResult: null,
    });
  };

  const runSafetyChecks = async () => {
    if (!sessionId) {
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const result = await runTriage(sessionId, safetyChecks);
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState({
        safetyChecks,
        triageResult: result,
      });
    } catch (cause) {
      if (useSessionStore.getState().sessionId === sessionId) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Safety checks could not be completed.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const status = triageResult?.status;
  const isEscalated = status === 'ESCALATE';
  const requiresReview = status === 'REVIEW_REQUIRED';

  return (
    <main className="kiosk-flow-page">
      <Stepper currentStep={5} />
      <header className="flow-heading">
        <p className="eyebrow">Safety triage</p>
        <h1>Safety check and test plan</h1>
      </header>

      <Banner
        tone="warning"
        title="Prototype rules — not clinician-approved"
      >
        Ruleset v1.2 is a demo configuration only. It is not validated for
        clinical use and cannot establish that a patient is safe.
      </Banner>

      <Card title="Safety questions">
        <p>
          Answer each question from the patient’s report. Choose Unknown when
          unsure; unknown answers require human review and do not unlock tests.
        </p>
        <div className="triage-check-list">
          {safetyChecks.map((check) => {
            const prompt = checkPrompts.find((item) => item.id === check.id);
            return (
              <label className="triage-check" key={check.id}>
                <span>{prompt?.label ?? check.label}</span>
                <select
                  aria-label={prompt?.label ?? check.label}
                  disabled={isLoading}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (isSymptomStatus(value)) {
                      updateCheck(check.id, value);
                    }
                  }}
                  value={check.status}
                >
                  {answerStatuses.map((answer) => (
                    <option key={answer} value={answer}>
                      {answer}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
        <Button
          disabled={isLoading}
          onClick={() => void runSafetyChecks()}
          size="large"
        >
          {isLoading ? 'Checking…' : 'Run safety checks'}
        </Button>
      </Card>

      {error && (
        <Banner tone="warning" title="Unable to complete triage">
          {error}
          <div className="flow-actions">
            <Button
              onClick={() => navigate('/intake')}
              variant="secondary"
            >
              Review symptom intake
            </Button>
          </div>
        </Banner>
      )}
      {isEscalated && (
        <Banner tone="emergency" title="Stop guided tests and seek urgent help">
          {triageResult?.redFlags.join('; ')}. Call 108 or contact local
          emergency services now.
          <div className="flow-actions">
            <a
              className="ui-button ui-button--danger ui-button--large"
              href="tel:108"
            >
              Call 108
            </a>
          </div>
        </Banner>
      )}
      {requiresReview && (
        <Banner tone="warning" title="RMP review required">
          The kiosk cannot clear this case with the information available.
          Guided tests remain locked.
        </Banner>
      )}
      {status === 'PASSED' && (
        <Banner
          tone="info"
          title="Demo rules did not detect a configured red flag"
        >
          This is not a medical clearance. Continue only as a prototype
          demonstration and seek RMP review.
        </Banner>
      )}
      {photoStatus === 'CONFIRMED' && (
        <Banner tone="warning" title="Image cues are not analyzed">
          The prototype has no image-analysis model. A confirmed photo cannot
          be used to rule out urgent image cues; RMP review is required.
        </Banner>
      )}

      {triageResult && (
        <Card title="Configured safety check result">
          <div className="triage-result">
            <Badge
              status={
                isEscalated
                  ? 'Urgent'
                  : requiresReview
                    ? 'Unknown'
                    : 'Validated'
              }
            >
              {triageResult.status.replace('_', ' ')}
            </Badge>
            <p>{triageResult.approvedPathway}</p>
            <p>Ruleset: {triageResult.rulesetVersion}</p>
          </div>
        </Card>
      )}

      <div className="flow-actions">
        <Button
          onClick={() => navigate('/fallback')}
          variant="secondary"
        >
          POC analyzer offline / manual entry
        </Button>
        <Button
          disabled={isLoading || status !== 'PASSED'}
          onClick={() => navigate('/tests')}
          size="large"
        >
          Start guided tests
        </Button>
      </div>
    </main>
  );
}

export default TriagePage;
