import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Link, useParams } from 'react-router-dom';
import {
  downloadSignedPdf,
  getClinicianCase,
  getSignedPdfLink,
  signCase,
  type ClinicianCase,
  type DecisionInput,
  type SignedPdfLink,
} from '../../api/clinician';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

type Prescription = DecisionInput['prescriptions'][number] & {
  draftId: string;
};

function isDisposition(value: string): value is DecisionInput['disposition'] {
  return (
    value === 'SELF_CARE' ||
    value === 'FOLLOW_UP' ||
    value === 'REFERRED' ||
    value === 'EMERGENCY' ||
    value === 'ADMIT'
  );
}

function RmpSignPage() {
  const { id = '' } = useParams();
  const [caseData, setCaseData] = useState<ClinicianCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [rationale, setRationale] = useState('');
  const [disposition, setDisposition] =
    useState<DecisionInput['disposition']>('FOLLOW_UP');
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [specialty, setSpecialty] = useState('');
  const [referralRationale, setReferralRationale] = useState('');
  const [signedPdfLink, setSignedPdfLink] = useState<SignedPdfLink | null>(
    null,
  );
  const [qrCode, setQrCode] = useState<string | null>(null);

  const createQr = async (pdfPath: string) => {
    const url = new URL(pdfPath, window.location.origin).toString();
    setQrCode(
      await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 240,
      }),
    );
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await getClinicianCase(id);
        if (!active) {
          return;
        }
        setCaseData(result);
        if (result.signedDecision) {
          setNotes(result.signedDecision.notes);
          setRationale(result.signedDecision.rationale);
          if (isDisposition(result.signedDecision.disposition)) {
            setDisposition(result.signedDecision.disposition);
          }
          setPrescriptions(
            result.signedDecision.prescriptions.map((prescription) => ({
              ...prescription,
              draftId: crypto.randomUUID(),
            })),
          );
          const referral = result.signedDecision.referrals[0];
          if (referral) {
            setSpecialty(referral.specialty);
            setReferralRationale(referral.rationale);
          }
          const link = await getSignedPdfLink(id);
          if (active) {
            setSignedPdfLink(link);
            await createQr(link.pdfPath);
          }
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The sign-off case failed to load.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  const updatePrescription = (
    draftId: string,
    field: keyof DecisionInput['prescriptions'][number],
    value: string,
  ) => {
    setPrescriptions((current) =>
      current.map((item) =>
        item.draftId === draftId ? { ...item, [field]: value } : item,
      ),
    );
  };

  const submitDecision = async () => {
    if (!caseData) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const decision: DecisionInput = {
        notes: notes.trim(),
        rationale: rationale.trim(),
        disposition,
        prescriptions: prescriptions.map((prescription) => ({
          medication: prescription.medication,
          form: prescription.form,
          dosage: prescription.dosage,
          frequency: prescription.frequency,
          duration: prescription.duration,
          quantity: prescription.quantity,
        })),
        ...(disposition === 'REFERRED'
          ? {
              referral: {
                specialty: specialty.trim(),
                rationale: referralRationale.trim(),
              },
            }
          : {}),
      };
      const signed = await signCase(caseData.sessionId, decision);
      const link = {
        pdfPath: signed.pdfPath,
        expiresAt: signed.expiresAt,
      };
      setSignedPdfLink(link);
      setCaseData((current) =>
        current
          ? {
              ...current,
              signedDecision: {
                id: signed.decisionId,
                notes: decision.notes,
                rationale: decision.rationale,
                disposition: decision.disposition,
                reportHash: signed.reportHash,
                reportSignature: signed.signature,
                signedAt: signed.signedAt,
                clinicianEmail: signed.clinicianEmail,
                prescriptions: decision.prescriptions,
                referrals: decision.referral ? [decision.referral] : [],
              },
            }
          : current,
      );
      await createQr(link.pdfPath);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The clinician decision could not be signed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async () => {
    if (!signedPdfLink) {
      return;
    }
    try {
      const pdf = await downloadSignedPdf(signedPdfLink.pdfPath);
      const objectUrl = URL.createObjectURL(pdf);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `vinexa-signed-report-${caseData?.sessionId}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The signed report could not be downloaded.',
      );
    }
  };

  if (loading) {
    return (
      <main className="clinician-page">
        <p role="status">Loading decision review…</p>
      </main>
    );
  }
  if (error && !caseData) {
    return (
      <main className="clinician-page">
        <Banner tone="warning" title="Case unavailable">
          {error}
        </Banner>
        <Link to="/rmp/queue">Return to queue</Link>
      </main>
    );
  }
  if (!caseData) {
    return null;
  }

  const isSigned = Boolean(caseData.signedDecision);

  return (
    <main className="clinician-page">
      <div className="clinician-breadcrumbs">
        <Link to={`/rmp/case/${caseData.sessionId}`}>← Case review</Link>
        <span>/</span>
        <span>Decision & sign-off</span>
      </div>
      <header className="clinician-page-heading">
        <div>
          <p className="eyebrow">Screen 16 · Decision and sign-off</p>
          <h1>Clinician-led next steps</h1>
          <p>{caseData.patientId} · AI reference remains read-only.</p>
        </div>
      </header>

      {error && (
        <Banner tone="warning" title="Sign-off issue">
          {error}
        </Banner>
      )}
      {isSigned && (
        <Banner tone="info" title="Decision signed">
          Signed by {caseData.signedDecision?.clinicianEmail} at{' '}
          {caseData.signedDecision?.signedAt
            ? new Date(caseData.signedDecision.signedAt).toLocaleString()
            : 'unknown time'}
          . The signed report link expires after ten minutes.
        </Banner>
      )}

      <div className="clinician-sign-grid">
        <Card title="Locked AI reference — not a diagnosis">
          <div className="clinician-ai-reference">
            <strong>{caseData.aiAssessment.status}</strong>
            <p>{caseData.aiAssessment.rationale}</p>
            {caseData.aiAssessment.category && (
              <p>
                Category: {caseData.aiAssessment.category}
                {caseData.aiAssessment.confidence !== null &&
                  ` · Confidence ${Math.round(caseData.aiAssessment.confidence * 100)}%`}
              </p>
            )}
            <p>
              This reference is read-only. It has not been copied into clinician
              notes or prescription fields.
            </p>
          </div>
        </Card>

        <Card title="Clinician notes">
          <label className="clinician-field">
            Notes for the final report
            <textarea
              disabled={isSigned}
              maxLength={5000}
              onChange={(event) => setNotes(event.target.value)}
              required
              rows={5}
              value={isSigned ? (caseData.signedDecision?.notes ?? '') : notes}
            />
          </label>
          <label className="clinician-field">
            Clinical rationale
            <textarea
              disabled={isSigned}
              maxLength={2000}
              minLength={10}
              onChange={(event) => setRationale(event.target.value)}
              required
              rows={4}
              value={
                isSigned
                  ? (caseData.signedDecision?.rationale ?? '')
                  : rationale
              }
            />
          </label>
          <label className="clinician-field">
            Disposition
            <select
              disabled={isSigned}
              onChange={(event) => {
                if (isDisposition(event.target.value)) {
                  setDisposition(event.target.value);
                }
              }}
              value={
                isSigned &&
                caseData.signedDecision &&
                isDisposition(caseData.signedDecision.disposition)
                  ? caseData.signedDecision.disposition
                  : disposition
              }
            >
              <option value="SELF_CARE">General care / self-care</option>
              <option value="FOLLOW_UP">Follow-up</option>
              <option value="REFERRED">Specialist referral</option>
              <option value="EMERGENCY">Emergency guidance</option>
              <option value="ADMIT">Admit / hospital assessment</option>
            </select>
          </label>
          {(isSigned
            ? caseData.signedDecision?.disposition === 'REFERRED'
            : disposition === 'REFERRED') && (
            <div className="clinician-referral-fields">
              <label className="clinician-field">
                Referral specialty
                <select
                  disabled={isSigned}
                  onChange={(event) => setSpecialty(event.target.value)}
                  required
                  value={
                    isSigned
                      ? (caseData.signedDecision?.referrals[0]?.specialty ?? '')
                      : specialty
                  }
                >
                  <option value="">Select a specialty</option>
                  <option>Dermatology</option>
                  <option>General Medicine</option>
                  <option>Endocrinology</option>
                  <option>Emergency Medicine</option>
                  <option>Other</option>
                </select>
              </label>
              <label className="clinician-field">
                Referral rationale
                <textarea
                  disabled={isSigned}
                  minLength={10}
                  onChange={(event) => setReferralRationale(event.target.value)}
                  required
                  rows={3}
                  value={
                    isSigned
                      ? (caseData.signedDecision?.referrals[0]?.rationale ?? '')
                      : referralRationale
                  }
                />
              </label>
            </div>
          )}
        </Card>
      </div>

      <Card title="E-prescription">
        {isSigned && caseData.signedDecision?.prescriptions.length === 0 && (
          <p>No prescriptions were issued.</p>
        )}
        {prescriptions.map((prescription) => (
          <div
            className="clinician-prescription-row"
            key={prescription.draftId}
          >
            {(
              [
                ['medication', 'Medication'],
                ['form', 'Form'],
                ['dosage', 'Dosage'],
                ['frequency', 'Frequency'],
                ['duration', 'Duration'],
                ['quantity', 'Quantity'],
              ] as const
            ).map(([field, label]) => (
              <label className="clinician-field" key={field}>
                {label}
                <input
                  disabled={isSigned}
                  onChange={(event) =>
                    updatePrescription(
                      prescription.draftId,
                      field,
                      event.target.value,
                    )
                  }
                  required
                  value={prescription[field]}
                />
              </label>
            ))}
            {!isSigned && (
              <Button
                onClick={() =>
                  setPrescriptions((current) =>
                    current.filter(
                      (item) => item.draftId !== prescription.draftId,
                    ),
                  )
                }
                variant="danger"
              >
                Remove
              </Button>
            )}
          </div>
        ))}
        {!isSigned && (
          <Button
            onClick={() =>
              setPrescriptions((current) => [
                ...current,
                {
                  draftId: crypto.randomUUID(),
                  medication: '',
                  form: '',
                  dosage: '',
                  frequency: '',
                  duration: '',
                  quantity: '',
                },
              ])
            }
            variant="secondary"
          >
            Add prescription
          </Button>
        )}
      </Card>

      {isSigned && caseData.signedDecision && (
        <Card title="Digital signature and final report">
          <p>
            SHA-256 report hash:{' '}
            <code className="clinician-hash">
              {caseData.signedDecision.reportHash}
            </code>
          </p>
          <p>
            HMAC-SHA256 signature:{' '}
            <code className="clinician-hash">
              {caseData.signedDecision.reportSignature}
            </code>
          </p>
          {qrCode && (
            <figure className="clinician-signed-qr">
              <img
                alt="QR code for the expiring clinician-signed report"
                src={qrCode}
              />
              <figcaption>
                Signed report QR · expires{' '}
                {signedPdfLink
                  ? new Date(signedPdfLink.expiresAt).toLocaleTimeString()
                  : 'soon'}
              </figcaption>
            </figure>
          )}
          <Button onClick={() => void downloadPdf()} variant="secondary">
            Download signed PDF
          </Button>
        </Card>
      )}

      <div className="clinician-actions">
        {!isSigned && (
          <Button
            disabled={
              busy ||
              notes.trim().length === 0 ||
              rationale.trim().length < 10 ||
              (disposition === 'REFERRED' &&
                (!specialty || referralRationale.trim().length < 10)) ||
              prescriptions.some((item) =>
                Object.entries(item).some(
                  ([key, value]) => key !== 'draftId' && !value.trim(),
                ),
              )
            }
            onClick={() => void submitDecision()}
            size="large"
          >
            {busy ? 'Signing report…' : 'Sign & issue final report'}
          </Button>
        )}
        <Link to={`/rmp/source/${caseData.sessionId}`}>
          Source & provenance
        </Link>
        <Link to={`/rmp/case/${caseData.sessionId}`}>Return to case</Link>
      </div>
    </main>
  );
}

export default RmpSignPage;
