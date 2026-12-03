import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useNavigate } from 'react-router-dom';
import {
  createReportLink,
  downloadReportPdf,
  getHealthReport,
} from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import type { HealthReport } from '../store/useSessionStore';
import { useSessionStore } from '../store/useSessionStore';

function ReportPage() {
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const photo = useSessionStore((state) => state.photo);
  const photoStatus = useSessionStore((state) => state.photoStatus);
  const report = useSessionStore((state) => state.report);
  const [isLoading, setIsLoading] = useState(!report);
  const [isDownloading, setIsDownloading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    let active = true;
    setIsLoading(true);
    void getHealthReport(sessionId)
      .then((healthReport) => {
        if (active) {
          useSessionStore.setState({ report: healthReport });
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The report could not be loaded.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const makeReportLink = async () => {
    if (!sessionId) {
      return null;
    }
    const signedLink = await createReportLink(sessionId);
    return {
      ...signedLink,
      url: new URL(signedLink.path, window.location.origin).toString(),
    };
  };

  const downloadPdf = async () => {
    setError(null);
    setIsDownloading(true);
    try {
      const signedLink = await makeReportLink();
      if (!signedLink) {
        return;
      }
      const pdf = await downloadReportPdf(signedLink.path);
      const objectUrl = URL.createObjectURL(pdf);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `vinexa-report-${sessionId}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The PDF could not be downloaded.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const createQrCode = async () => {
    setError(null);
    try {
      const signedLink = await makeReportLink();
      if (!signedLink) {
        return;
      }
      const dataUrl = await QRCode.toDataURL(signedLink.url, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 240,
      });
      setQrDataUrl(dataUrl);
      setQrExpiresAt(signedLink.expiresAt);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The report QR code could not be created.',
      );
    }
  };

  const formatReading = (
    reading: HealthReport['measuredDeviceFindings'][number],
  ) => (
    <article className="report-reading" key={reading.id}>
      <div>
        <strong>{reading.testCode}</strong>
        <p>
          {reading.normalizedValue} {reading.unit}
        </p>
      </div>
      <div className="report-reading__meta">
        <span>Device: {reading.deviceId}</span>
        <span>Time: {new Date(reading.timestamp).toLocaleString()}</span>
        <span>
          Reference: {reading.referenceRange.min}–{reading.referenceRange.max}{' '}
          {reading.unit}
        </span>
        <span>Source: {reading.source}</span>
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
        {reading.source === 'MANUAL' ? 'MANUAL' : reading.validationStatus}
      </Badge>
    </article>
  );

  return (
    <main className="kiosk-flow-page report-page">
      <Stepper currentStep={6} />
      <header className="flow-heading">
        <p className="eyebrow">Patient health summary</p>
        <h1>Health summary report</h1>
      </header>

      <Banner
        tone="warning"
        title="Prototype decision support — not a diagnosis"
      >
        This report is not a diagnosis or treatment plan. Only an authenticated
        RMP can review and sign it. Reference ranges and simulated readings are
        illustrative only.
      </Banner>
      {error && <Banner tone="warning">{error}</Banner>}
      {isLoading && <p role="status">Preparing report…</p>}
      {report && (
        <div className="report-sections">
          <Card title="1. Patient-Reported Facts">
            {report.patientReportedFacts.length > 0 ? (
              <ul className="report-facts">
                {report.patientReportedFacts.map((fact) => (
                  <li key={fact.id}>
                    <span>{fact.label}</span>
                    <Badge
                      status={
                        fact.status === 'Confirmed'
                          ? 'Confirmed'
                          : fact.status === 'Denied'
                            ? 'Denied'
                            : 'Unknown'
                      }
                    >
                      {fact.status.toUpperCase()}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No patient-reported facts were confirmed.</p>
            )}
          </Card>

          <Card title="2. Measured Device Findings">
            {report.bloodTestsDeferred && (
              <Banner tone="warning">
                Blood tests were deferred and no results are implied.
              </Banner>
            )}
            {report.photoStatus === 'DEFERRED' && (
              <Banner tone="warning">
                Rash photo was deferred. No image category was generated.
              </Banner>
            )}
            {report.measuredDeviceFindings.length > 0 ? (
              <div className="report-reading-list">
                {report.measuredDeviceFindings.map(formatReading)}
              </div>
            ) : (
              <p>No device readings were recorded.</p>
            )}
          </Card>

          <Card title="3. AI Interpretation — Not a Diagnosis — Requires RMP review">
            {photoStatus === 'CONFIRMED' && photo && (
              <figure className="report-photo">
                <img
                  alt="Patient-confirmed rash photo; not analyzed by AI"
                  src={photo}
                />
                <figcaption>
                  Patient-confirmed photo. No AI assessment or category is
                  available.
                </figcaption>
              </figure>
            )}
            <p>{report.aiInterpretation}</p>
            <Badge status="Unknown">No AI category generated</Badge>
          </Card>

          <Card title="4. Clinician-Led Next Steps">
            <ul>
              {report.clinicianLedNextSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      <div className="report-actions">
        <Button
          disabled={isLoading || !report}
          onClick={() => window.print()}
          variant="secondary"
        >
          Print health report
        </Button>
        <Button
          disabled={isLoading || !report || isDownloading}
          onClick={() => void downloadPdf()}
          variant="secondary"
        >
          {isDownloading ? 'Preparing PDF…' : 'Download PDF'}
        </Button>
        <Button
          disabled={isLoading || !report}
          onClick={() => void createQrCode()}
          variant="secondary"
        >
          Get QR code on phone
        </Button>
        <Button
          disabled={isLoading || !report}
          onClick={() => navigate('/closure')}
          size="large"
        >
          Finish & reset kiosk
        </Button>
        <Button onClick={() => navigate('/tests')} variant="secondary">
          Back
        </Button>
      </div>

      {qrDataUrl && (
        <Card className="report-qr-card" title="Secure, expiring report link">
          <img alt="QR code for the signed report download" src={qrDataUrl} />
          <p>
            Link expires at{' '}
            {qrExpiresAt ? new Date(qrExpiresAt).toLocaleTimeString() : '—'}. It
            is signed by the demo API and held in memory.
          </p>
        </Card>
      )}
    </main>
  );
}

export default ReportPage;
