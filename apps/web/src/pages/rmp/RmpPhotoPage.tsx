import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getCasePhoto,
  getClinicianCase,
  submitPhotoReview,
  type ClinicianCase,
  type PhotoReviewInput,
} from '../../api/clinician';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

const featureOptions = [
  'Redness',
  'Scaling',
  'Swelling',
  'Ulceration',
  'Pigment change',
  'Visible discharge',
  'Image quality limitation',
];

type ReviewAction = PhotoReviewInput['action'];

function RmpPhotoPage() {
  const { id = '' } = useParams();
  const imageRef = useRef<HTMLImageElement>(null);
  const [caseData, setCaseData] = useState<ClinicianCase | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<ReviewAction>('MARK_IMAGE_UNUSABLE');
  const [category, setCategory] = useState('');
  const [visibleFeatures, setVisibleFeatures] = useState<string[]>([]);
  const [rationale, setRationale] = useState('');
  const [referralSpecialty, setReferralSpecialty] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [contrast, setContrast] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<
    Array<{ x: number; y: number }>
  >([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const load = async () => {
      try {
        const result = await getClinicianCase(id);
        if (active) {
          setCaseData(result);
        }
        if (result.photoAvailable) {
          objectUrl = URL.createObjectURL(await getCasePhoto(id));
          if (active) {
            setPhotoUrl(objectUrl);
          } else {
            URL.revokeObjectURL(objectUrl);
          }
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The photo review could not load.',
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
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [id]);

  const pixelDistance = useMemo(() => {
    if (measurePoints.length !== 2) {
      return null;
    }
    const [first, second] = measurePoints;
    return Math.sqrt(
      (second.x - first.x) ** 2 + (second.y - first.y) ** 2,
    ).toFixed(1);
  }, [measurePoints]);

  const recordReview = async () => {
    if (!caseData) {
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const review: PhotoReviewInput = {
        action,
        visibleFeatures,
        rationale,
        ...(action === 'CORRECT_OVERRIDE' ? { category: category.trim() } : {}),
        ...(referralSpecialty ? { referralSpecialty } : {}),
      };
      await submitPhotoReview(caseData.sessionId, review);
      setSaved(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The photo review could not be saved.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="clinician-page">
        <p role="status">Loading protected image…</p>
      </main>
    );
  }
  if (error && !caseData) {
    return (
      <main className="clinician-page">
        <Banner tone="warning" title="Photo review unavailable">
          {error}
        </Banner>
        <Link to={`/rmp/case/${encodeURIComponent(id)}`}>Return to case</Link>
      </main>
    );
  }
  if (!caseData || !photoUrl) {
    return (
      <main className="clinician-page">
        <Banner tone="warning" title="No confirmed photo">
          There is no patient-confirmed photo available for adjudication.
        </Banner>
        <Link to={`/rmp/case/${encodeURIComponent(id)}`}>Return to case</Link>
      </main>
    );
  }

  const onImageClick = (event: React.MouseEvent<HTMLImageElement>) => {
    if (!measureMode || !imageRef.current) {
      return;
    }
    const bounds = imageRef.current.getBoundingClientRect();
    const x =
      ((event.clientX - bounds.left) / bounds.width) *
      imageRef.current.naturalWidth;
    const y =
      ((event.clientY - bounds.top) / bounds.height) *
      imageRef.current.naturalHeight;
    setMeasurePoints((current) =>
      current.length === 2 ? [{ x, y }] : [...current, { x, y }],
    );
  };

  return (
    <main className="clinician-page">
      <div className="clinician-breadcrumbs">
        <Link to={`/rmp/case/${caseData.sessionId}`}>← Case review</Link>
        <span>/</span>
        <span>Photo adjudication</span>
      </div>
      <header className="clinician-page-heading">
        <div>
          <p className="eyebrow">Screen 15 · Photo adjudication</p>
          <h1>Review patient-confirmed image</h1>
          <p>
            {caseData.patientId} · Original is never overwritten by these
            controls.
          </p>
        </div>
      </header>

      <Banner
        tone="warning"
        title="Image interpretation requires clinical judgment"
      >
        VINEXA has no image model configured. There is no AI-visible-feature
        checklist or confidence score for this image; the clinician must record
        their own observations and rationale.
      </Banner>
      {error && <Banner tone="warning">{error}</Banner>}
      {saved && (
        <Banner tone="info" title="Adjudication saved">
          The RMP action and rationale were added to the case audit trail.
        </Banner>
      )}

      <div className="clinician-photo-layout">
        <Card title="Protected image tools">
          <div className="clinician-photo-tools">
            <label>
              Zoom · {Math.round(zoom * 100)}%
              <input
                max="3"
                min="0.5"
                onChange={(event) => setZoom(Number(event.target.value))}
                step="0.1"
                type="range"
                value={zoom}
              />
            </label>
            <label>
              Contrast · {contrast}%
              <input
                max="200"
                min="50"
                onChange={(event) => setContrast(Number(event.target.value))}
                step="5"
                type="range"
                value={contrast}
              />
            </label>
            <div className="clinician-tool-buttons">
              <Button
                onClick={() => setRotation((value) => (value + 90) % 360)}
                variant="secondary"
              >
                Rotate 90°
              </Button>
              <Button
                onClick={() =>
                  setPan((value) => ({ ...value, x: value.x - 24 }))
                }
                variant="secondary"
              >
                Pan left
              </Button>
              <Button
                onClick={() =>
                  setPan((value) => ({ ...value, x: value.x + 24 }))
                }
                variant="secondary"
              >
                Pan right
              </Button>
              <Button
                onClick={() =>
                  setPan((value) => ({ ...value, y: value.y - 24 }))
                }
                variant="secondary"
              >
                Pan up
              </Button>
              <Button
                onClick={() =>
                  setPan((value) => ({ ...value, y: value.y + 24 }))
                }
                variant="secondary"
              >
                Pan down
              </Button>
              <Button
                aria-pressed={measureMode}
                onClick={() => {
                  setMeasureMode((value) => !value);
                  setMeasurePoints([]);
                }}
                variant={measureMode ? 'primary' : 'secondary'}
              >
                {measureMode ? 'Stop measure' : 'Measure pixels'}
              </Button>
            </div>
          </div>
          <div className="clinician-image-viewport">
            <img
              alt="Patient-confirmed photo for clinician review, not a diagnosis"
              onClick={onImageClick}
              ref={imageRef}
              src={photoUrl}
              style={{
                filter: `contrast(${contrast}%)`,
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                cursor: measureMode ? 'crosshair' : 'default',
              }}
            />
          </div>
          <p className="clinician-measure-note">
            Pixel distance is a screen-image measurement only; it is not a
            calibrated clinical measurement.
            {pixelDistance !== null &&
              ` Selected distance: ${pixelDistance} px.`}
          </p>
          {measureMode && (
            <p role="status">
              Click two points on the displayed image to measure.
            </p>
          )}
        </Card>

        <Card title="Clinician observations and adjudication">
          <div className="clinician-ai-reference">
            <h3>AI visible-features checklist</h3>
            <p>No AI features were generated for this image.</p>
            <p>
              AI confidence / uncertainty: <strong>Not available</strong>
            </p>
          </div>
          <fieldset className="clinician-radio-group">
            <legend>Adjudication action</legend>
            <label>
              <input
                checked={action === 'AGREE'}
                disabled={!caseData.aiAssessment.category}
                onChange={() => setAction('AGREE')}
                type="radio"
                value="AGREE"
              />
              Agree with AI (disabled: no AI result exists)
            </label>
            <label>
              <input
                checked={action === 'CORRECT_OVERRIDE'}
                onChange={() => setAction('CORRECT_OVERRIDE')}
                type="radio"
                value="CORRECT_OVERRIDE"
              />
              Correct / override
            </label>
            <label>
              <input
                checked={action === 'MARK_IMAGE_UNUSABLE'}
                onChange={() => setAction('MARK_IMAGE_UNUSABLE')}
                type="radio"
                value="MARK_IMAGE_UNUSABLE"
              />
              Mark image unusable
            </label>
          </fieldset>
          {action === 'CORRECT_OVERRIDE' && (
            <label className="clinician-field">
              Clinician-entered category
              <input
                maxLength={120}
                onChange={(event) => setCategory(event.target.value)}
                required
                value={category}
              />
            </label>
          )}
          <fieldset className="clinician-feature-list">
            <legend>Clinician-observed visible features</legend>
            {featureOptions.map((feature) => (
              <label key={feature}>
                <input
                  checked={visibleFeatures.includes(feature)}
                  onChange={(event) =>
                    setVisibleFeatures((current) =>
                      event.target.checked
                        ? [...current, feature]
                        : current.filter((item) => item !== feature),
                    )
                  }
                  type="checkbox"
                />
                {feature}
              </label>
            ))}
          </fieldset>
          <label className="clinician-field">
            Required rationale
            <textarea
              maxLength={2000}
              minLength={10}
              onChange={(event) => setRationale(event.target.value)}
              required
              rows={5}
              value={rationale}
            />
          </label>
          <label className="clinician-field">
            Referral consideration
            <select
              onChange={(event) => setReferralSpecialty(event.target.value)}
              value={referralSpecialty}
            >
              <option value="">No referral selected</option>
              <option>Dermatology</option>
              <option>General Medicine</option>
              <option>Endocrinology</option>
              <option>Emergency Medicine</option>
              <option>Other</option>
            </select>
          </label>
          <div className="clinician-actions">
            <Button
              disabled={
                saving ||
                saved ||
                rationale.trim().length < 10 ||
                (action === 'CORRECT_OVERRIDE' && category.trim().length < 2)
              }
              onClick={() => void recordReview()}
              size="large"
            >
              {saving ? 'Saving adjudication…' : 'Save adjudication'}
            </Button>
            <Link to={`/rmp/case/${caseData.sessionId}`}>
              Return to case review
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}

export default RmpPhotoPage;
