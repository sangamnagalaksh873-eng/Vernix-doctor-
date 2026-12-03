import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getCasePhoto,
  getClinicianCase,
  type ClinicianCase,
} from '../../api/clinician';
import { Badge } from '../../components/ui/Badge';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

function RmpCasePage() {
  const { id = '' } = useParams();
  const [caseData, setCaseData] = useState<ClinicianCase | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let imageUrl: string | null = null;
    const loadCase = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await getClinicianCase(id);
        if (!active) {
          return;
        }
        setCaseData(result);
        if (result.photoAvailable) {
          const image = await getCasePhoto(id);
          imageUrl = URL.createObjectURL(image);
          if (active) {
            setPhotoUrl(imageUrl);
          } else {
            URL.revokeObjectURL(imageUrl);
          }
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The case could not be loaded.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void loadCase();
    return () => {
      active = false;
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [id]);

  if (loading) {
    return (
      <main className="clinician-page">
        <p role="status">Loading case review…</p>
      </main>
    );
  }
  if (error || !caseData) {
    return (
      <main className="clinician-page">
        <Banner tone="warning" title="Case unavailable">
          {error ?? 'The requested case was not found.'}
        </Banner>
        <Link to="/rmp/queue">Return to queue</Link>
      </main>
    );
  }

  const readings = caseData.readings;
  const vitals = readings.filter((reading) =>
    ['BP_SYSTOLIC', 'BP_DIASTOLIC', 'HR', 'SPO2', 'TEMPERATURE'].includes(
      reading.testCode,
    ),
  );
  const bloodReadings = readings.filter((reading) =>
    ['HB', 'LIPID', 'HBA1C', 'RBS'].includes(reading.testCode),
  );
  const triage = caseData.triageResult;

  return (
    <main className="clinician-page clinician-case-page">
      <div className="clinician-breadcrumbs">
        <Link to="/rmp/queue">← Queue</Link>
        <span>/</span>
        <span>{caseData.patientId}</span>
      </div>
      <header className="clinician-page-heading">
        <div>
          <p className="eyebrow">Screen 10 · Case review</p>
          <h1>Patient case {caseData.patientId}</h1>
          <p>
            {caseData.patientLabel &&
              `${caseData.patientLabel}${
                caseData.patientIsSynthetic ? ' · synthetic demo patient' : ''
              } · `}
            Created {new Date(caseData.createdAt).toLocaleString()} · Consent{' '}
            {caseData.consent.version} recorded{' '}
            {new Date(caseData.consent.timestamp).toLocaleString()}
          </p>
        </div>
        {triage && (
          <Badge status={triage.status === 'ESCALATE' ? 'Urgent' : 'Warning'}>
            TRIAGE {triage.status}
          </Badge>
        )}
      </header>

      {triage?.status === 'ESCALATE' && (
        <Banner tone="emergency" title="Emergency escalation recorded">
          Red flags: {triage.redFlags.join(', ')}. Follow the approved emergency
          pathway; this prototype does not replace clinical assessment.
        </Banner>
      )}
      {triage?.status === 'REVIEW_REQUIRED' && (
        <Banner tone="warning" title="Automated triage did not clear this case">
          Review the explicit safety checks and source evidence before making a
          clinical decision.
        </Banner>
      )}

      <div className="clinician-case-grid">
        <Card title="Patient-reported symptoms">
          {caseData.symptoms.length === 0 ? (
            <p>No symptom items were recorded.</p>
          ) : (
            <ul className="clinician-fact-list">
              {caseData.symptoms.map((symptom) => (
                <li key={symptom.id}>
                  <span>{symptom.label}</span>
                  <Badge
                    status={
                      symptom.status === 'Confirmed'
                        ? 'Confirmed'
                        : symptom.status === 'Denied'
                          ? 'Denied'
                          : 'Unknown'
                    }
                  >
                    {symptom.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {caseData.safetyChecks.length > 0 && (
            <>
              <h3>Safety checks</h3>
              <ul className="clinician-fact-list">
                {caseData.safetyChecks.map((check) => (
                  <li key={check.id}>
                    <span>{check.label}</span>
                    <Badge
                      status={
                        check.status === 'Confirmed'
                          ? 'Urgent'
                          : check.status === 'Denied'
                            ? 'Denied'
                            : 'Unknown'
                      }
                    >
                      {check.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link
            className="clinician-inline-link"
            to={`/rmp/source/${caseData.sessionId}`}
          >
            View source and provenance
          </Link>
        </Card>

        <Card title="Measured vitals">
          {vitals.length === 0 ? (
            <p>No vital readings were recorded.</p>
          ) : (
            <div className="clinician-reading-list">
              {vitals.map((reading) => (
                <article className="clinician-reading" key={reading.id}>
                  <div>
                    <strong>{reading.testCode}</strong>
                    <span>
                      {reading.normalizedValue} {reading.unit}
                    </span>
                    <small>
                      {reading.deviceId} ·{' '}
                      {new Date(reading.timestamp).toLocaleString()}
                    </small>
                  </div>
                  <Badge
                    status={
                      reading.source === 'MANUAL'
                        ? 'Manual'
                        : reading.validationStatus === 'VALIDATED'
                          ? 'Validated'
                          : reading.validationStatus === 'WARNING'
                            ? 'Warning'
                            : 'Invalid'
                    }
                  >
                    {reading.source === 'MANUAL'
                      ? 'MANUAL'
                      : reading.validationStatus}
                  </Badge>
                </article>
              ))}
            </div>
          )}
        </Card>

        <Card title="Point-of-care blood panel">
          {bloodReadings.length === 0 ? (
            <p>No POC blood results were recorded or implied.</p>
          ) : (
            <div className="clinician-reading-list">
              {bloodReadings.map((reading) => (
                <article className="clinician-reading" key={reading.id}>
                  <div>
                    <strong>{reading.testCode}</strong>
                    <span>
                      {reading.normalizedValue} {reading.unit}
                    </span>
                    <small>
                      Reference {reading.referenceRange.min}–
                      {reading.referenceRange.max} {reading.unit}
                    </small>
                    {reading.source === 'MANUAL' && (
                      <small>
                        Manually entered by staff{' '}
                        {typeof reading.rawPayload === 'object' &&
                        reading.rawPayload !== null &&
                        'staffId' in reading.rawPayload
                          ? String(reading.rawPayload.staffId)
                          : 'ID unavailable'}
                      </small>
                    )}
                  </div>
                  <Badge
                    status={
                      reading.source === 'MANUAL'
                        ? 'Manual'
                        : reading.validationStatus === 'VALIDATED'
                          ? 'Validated'
                          : reading.validationStatus === 'WARNING'
                            ? 'Warning'
                            : 'Invalid'
                    }
                  >
                    {reading.source}
                  </Badge>
                </article>
              ))}
            </div>
          )}
        </Card>

        <Card title="Original photo and AI reference">
          <div className="clinician-photo-ai-grid">
            <div>
              <h3>Patient-confirmed photo</h3>
              {photoUrl ? (
                <img
                  alt="Original patient-confirmed photo; not a diagnosis"
                  className="clinician-case-photo"
                  src={photoUrl}
                />
              ) : (
                <p>No photo was retained for this case.</p>
              )}
              {caseData.photoAdjudication && (
                <p className="clinician-review-summary">
                  Latest RMP action:{' '}
                  {caseData.photoAdjudication.action.replace(/_/g, ' ')}
                  {caseData.photoAdjudication.category
                    ? ` · ${caseData.photoAdjudication.category}`
                    : ''}
                </p>
              )}
            </div>
            <div className="clinician-ai-reference">
              <h3>AI Interpretation — Not a Diagnosis</h3>
              <Badge status="Unknown">{caseData.aiAssessment.status}</Badge>
              <p>{caseData.aiAssessment.rationale}</p>
              {caseData.aiAssessment.category && (
                <p>
                  Model category:{' '}
                  <strong>{caseData.aiAssessment.category}</strong>
                </p>
              )}
              {caseData.aiAssessment.confidence !== null && (
                <p>
                  Model confidence:{' '}
                  {Math.round(caseData.aiAssessment.confidence * 100)}%
                </p>
              )}
              <p className="muted-text">
                AI content is read-only and has not been copied into clinician
                notes or prescriptions.
              </p>
            </div>
          </div>
          {caseData.photoAvailable && (
            <Link
              className="clinician-action-link"
              to={`/rmp/photo/${caseData.sessionId}`}
            >
              Open photo adjudication
            </Link>
          )}
        </Card>
      </div>

      <Card title="Clinician-led next steps">
        {caseData.signedDecision ? (
          <div className="clinician-signed-summary">
            <Badge status="Validated">
              Signed{' '}
              {new Date(
                caseData.signedDecision.signedAt ?? '',
              ).toLocaleString()}
            </Badge>
            <p>Disposition: {caseData.signedDecision.disposition}</p>
            <p>{caseData.signedDecision.notes}</p>
            <Link to={`/rmp/sign/${caseData.sessionId}`}>
              View signed decision
            </Link>
          </div>
        ) : (
          <p>
            No clinician decision has been recorded. AI suggestions are not
            copied into decision fields.
          </p>
        )}
        <div className="clinician-actions">
          <Link to={`/rmp/sign/${caseData.sessionId}`}>
            <Button size="large">
              {caseData.signedDecision
                ? 'Signed decision details'
                : 'Decision & sign-off'}
            </Button>
          </Link>
          <Link to={`/rmp/source/${caseData.sessionId}`}>
            <Button variant="secondary">Compliance and provenance log</Button>
          </Link>
        </div>
      </Card>
    </main>
  );
}

export default RmpCasePage;
