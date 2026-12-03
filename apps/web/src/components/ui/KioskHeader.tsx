import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  SUPPORTED_LANGUAGES,
  useSessionStore,
  type LanguageCode,
} from '../../store/useSessionStore';
import { Button } from './Button';
import { Modal } from './Modal';
import { SessionTimer } from './SessionTimer';

export function KioskHeader() {
  const { i18n, t } = useTranslation();
  const navigate = useNavigate();
  const language = useSessionStore((state) => state.language);
  const sessionId = useSessionStore((state) => state.sessionId);
  const [largeText, setLargeText] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (i18n.language !== language) {
      void i18n.changeLanguage(language);
    }
  }, [i18n, language]);

  const updateTextSize = (enabled: boolean) => {
    setLargeText(enabled);
    document.documentElement.classList.toggle('font-scale-large', enabled);
  };

  const changeLanguage = (code: LanguageCode) => {
    useSessionStore.setState({ language: code });
    void i18n.changeLanguage(code);
  };

  return (
    <>
      <header className="kiosk-header">
        <Link aria-label="VINEXA home" className="kiosk-header__brand" to="/">
          <span className="kiosk-header__mark" aria-hidden="true">V</span>
          <span>VINEXA</span>
        </Link>
        <div className="kiosk-header__site">
          <strong>{t('header.site')}</strong>
          <span>
            {t('header.session')}: {sessionId ?? '—'}
          </span>
        </div>
        <div className="kiosk-header__controls">
          <label className="language-control">
            <span>{t('header.language')}</span>
            <select
              aria-label={t('header.language')}
              onChange={(event) =>
                changeLanguage(event.currentTarget.value as LanguageCode)
              }
              value={language}
            >
              {SUPPORTED_LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            aria-label={
              largeText ? t('header.normalText') : t('header.increaseText')
            }
            onClick={() => updateTextSize(!largeText)}
            variant="secondary"
          >
            A / A
          </Button>
          <Button
            aria-pressed={audioEnabled}
            aria-label={t(
              audioEnabled ? 'header.audioOn' : 'header.audioOff',
            )}
            onClick={() => setAudioEnabled((enabled) => !enabled)}
            variant="secondary"
          >
            {t(audioEnabled ? 'header.audioEnabled' : 'header.audioDisabled')}
          </Button>
          <Button onClick={() => setHelpOpen(true)} variant="secondary">
            {t('buttons.operatorHelp')}
          </Button>
          {sessionId && (
            <SessionTimer
              onTimeout={() => navigate('/closure', { replace: true })}
            />
          )}
        </div>
      </header>
      <Modal
        onClose={() => setHelpOpen(false)}
        open={helpOpen}
        title={t('header.helpTitle')}
      >
        <p>{t('header.helpText')}</p>
      </Modal>
    </>
  );
}
