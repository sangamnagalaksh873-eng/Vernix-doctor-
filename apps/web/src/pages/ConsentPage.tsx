import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { deleteSession, saveConsent } from '../api/sessions';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { clearKioskPersistence } from '../sessionCleanup';
import { useSessionStore } from '../store/useSessionStore';

const privacyBulletKeys = [
  'minimization',
  'security',
  'review',
  'reset',
  'withdraw',
] as const;

function ConsentPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const savedConsents = useSessionStore((state) => state.consents);
  const wipe = useSessionStore((state) => state.wipe);
  const originalSessionId = useRef(sessionId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clinicalChecked, setClinicalChecked] = useState(
    savedConsents.clinicalData,
  );
  const [photoChecked, setPhotoChecked] = useState(
    savedConsents.rashPhotography,
  );

  if (!sessionId) {
    return <Navigate to="/kiosk/welcome" replace />;
  }

  const agreeAndContinue = async () => {
    if (!clinicalChecked || !photoChecked) {
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const savedConsent = await saveConsent(sessionId);
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState({
        consents: {
          clinicalData: savedConsent.clinicalData,
          rashPhotography: savedConsent.rashPhotography,
        },
      });
      navigate('/intake');
    } catch (cause) {
      const reason =
        cause instanceof Error ? cause.message : t('consent.saveError');
      setError(`${t('consent.saveError')} ${reason}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const declineAndExit = async () => {
    setError(null);
    setIsDeclining(true);
    let cleanupError: string | null = null;
    try {
      if (originalSessionId.current) {
        await deleteSession(originalSessionId.current);
      }
    } catch (cause) {
      const reason =
        cause instanceof Error ? cause.message : t('consent.deleteError');
      cleanupError = `${t('consent.deleteError')} ${reason}`;
    }
    const cleanupErrors = await clearKioskPersistence();
    wipe();
    setClinicalChecked(false);
    setPhotoChecked(false);
    if (cleanupErrors.length > 0) {
      cleanupError = [cleanupError, ...cleanupErrors].filter(Boolean).join(' ');
    }
    navigate(
      '/kiosk/welcome',
      cleanupError
        ? {
            replace: true,
            state: { cleanupError },
          }
        : { replace: true },
    );
  };

  return (
    <main className="consent-page">
      <Stepper currentStep={2} />
      {error && (
        <Banner tone="warning" title={t('consent.errorTitle')}>
          {error}
        </Banner>
      )}
      <Card className="consent-card" title={t('consent.title')}>
        <p className="eyebrow">{t('consent.dpdpNotice')}</p>
        <p>{t('consent.intro')}</p>
        <ul className="privacy-list">
          {privacyBulletKeys.map((key) => (
            <li key={key}>{t(`consent.bullets.${key}`)}</li>
          ))}
        </ul>

        <fieldset className="consent-options">
          <legend>{t('consent.requiredLabel')}</legend>
          <label className="consent-option" htmlFor="clinical-data-consent">
            <input
              checked={clinicalChecked}
              id="clinical-data-consent"
              onChange={(event) =>
                setClinicalChecked(event.currentTarget.checked)
              }
              type="checkbox"
            />
            <span>{t('consent.clinicalConsent')}</span>
          </label>
          <label className="consent-option" htmlFor="rash-photo-consent">
            <input
              checked={photoChecked}
              id="rash-photo-consent"
              onChange={(event) =>
                setPhotoChecked(event.currentTarget.checked)
              }
              type="checkbox"
            />
            <span>{t('consent.photoConsent')}</span>
          </label>
        </fieldset>

        <Banner tone="info">{t('consent.decisionSupport')}</Banner>
        <div className="consent-actions">
          <Button
            disabled={
              !clinicalChecked ||
              !photoChecked ||
              isSubmitting ||
              isDeclining
            }
            onClick={() => void agreeAndContinue()}
            size="large"
          >
            {isSubmitting ? t('consent.saving') : t('buttons.agreeContinue')}
          </Button>
          <Button
            disabled={isSubmitting || isDeclining}
            onClick={() => void declineAndExit()}
            variant="danger"
          >
            {isDeclining ? t('consent.exiting') : t('buttons.declineExit')}
          </Button>
        </div>
      </Card>
    </main>
  );
}

export default ConsentPage;
