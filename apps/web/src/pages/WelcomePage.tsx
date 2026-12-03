import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { createSession } from '../api/sessions';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import {
  SUPPORTED_LANGUAGES,
  useSessionStore,
  type LanguageCode,
} from '../store/useSessionStore';

function WelcomePage() {
  const { i18n, t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const language = useSessionStore((state) => state.language);
  const sessionId = useSessionStore((state) => state.sessionId);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const state: unknown = location.state;
    if (
      typeof state === 'object' &&
      state !== null &&
      'cleanupError' in state &&
      typeof state.cleanupError === 'string'
    ) {
      return state.cleanupError;
    }
    return null;
  });
  const [errorType, setErrorType] = useState<'start' | 'cleanup'>(() =>
    error ? 'cleanup' : 'start',
  );

  const selectLanguage = (code: LanguageCode) => {
    useSessionStore.setState({ language: code });
    void i18n.changeLanguage(code);
  };

  const startCheckup = async () => {
    setError(null);
    if (sessionId) {
      navigate('/consent');
      return;
    }

    setIsStarting(true);
    try {
      const session = await createSession();
      useSessionStore.setState({ sessionId: session.id });
      navigate('/consent');
    } catch (cause) {
      setErrorType('start');
      setError(
        cause instanceof Error ? cause.message : t('welcome.startError'),
      );
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <main className="welcome-page">
      <Stepper currentStep={1} />
      {error && (
        <Banner
          tone="warning"
          title={t(
            errorType === 'cleanup'
              ? 'consent.errorTitle'
              : 'welcome.startErrorTitle',
          )}
        >
          {error}
        </Banner>
      )}
      <div className="welcome-layout">
        <section className="welcome-hero" aria-labelledby="welcome-title">
          <div className="doctor-panel">
            <div className="doctor-avatar" aria-hidden="true">
              <span>👩🏽‍⚕️</span>
              <i className="doctor-avatar__pulse" />
            </div>
            <div className="doctor-speech">
              <span className="doctor-speech__label">VINEXA assistant</span>
              <p>{t('welcome.subtitle')}</p>
            </div>
          </div>
          <p className="eyebrow">{t('welcome.siteId')}</p>
          <h1 id="welcome-title">{t('welcome.title')}</h1>
          <p className="welcome-estimate">{t('welcome.estimate')}</p>
          <p className="welcome-privacy">{t('welcome.privacy')}</p>

          <h2 className="language-heading">{t('welcome.chooseLanguage')}</h2>
          <div
            aria-label={t('header.language')}
            className="language-chips"
            role="group"
          >
            {SUPPORTED_LANGUAGES.map((item) => (
              <button
                aria-pressed={language === item.code}
                className="language-chip"
                key={item.code}
                onClick={() => selectLanguage(item.code)}
                type="button"
              >
                {item.label}
              </button>
            ))}
          </div>
          <Button
            className="welcome-start"
            disabled={isStarting}
            onClick={() => void startCheckup()}
            size="large"
          >
            {isStarting ? t('welcome.starting') : t('buttons.startCheckup')}
          </Button>
        </section>

        <Card className="welcome-site-card" title={t('welcome.kioskDetails')}>
          <p>
            <span>{t('welcome.siteLabel')}</span>
            <strong>{t('header.site')}</strong>
          </p>
          <p>
            <span>{t('welcome.kioskId')}</span>
            <strong>HAT-HYD-001</strong>
          </p>
          <div className="welcome-assurance">
            <span aria-hidden="true">✓</span>
            {t('welcome.reviewNotice')}
          </div>
        </Card>
      </div>
      <footer className="welcome-footer">
        <span>{t('welcome.privacy')}</span>
        <span>{t('welcome.reviewNotice')}</span>
      </footer>
    </main>
  );
}

export default WelcomePage;
