import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { SessionTimer } from '../components/ui/SessionTimer';
import { Stepper } from '../components/ui/Stepper';
import { Toast } from '../components/ui/Toast';

const privacyBulletKeys = [
  'minimization',
  'security',
  'review',
  'reset',
  'withdraw',
] as const;

function ComponentShowcase() {
  const { t } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(true);
  const [toastMessage, setToastMessage] = useState('Sample notification');

  return (
    <main className="showcase-page">
      <div className="showcase-heading">
        <p className="eyebrow">VINEXA UI</p>
        <h1>Design system preview</h1>
        <p>Shared controls and translated Welcome / Consent copy.</p>
      </div>

      <Card title="Buttons and status badges">
        <div className="showcase-row">
          <Button size="large">{t('buttons.startCheckup')}</Button>
          <Button variant="secondary">{t('buttons.back')}</Button>
          <Button variant="danger">{t('buttons.declineExit')}</Button>
        </div>
        <div className="showcase-row showcase-row--badges">
          <Badge status="Confirmed" />
          <Badge status="Denied" />
          <Badge status="Unknown" />
          <Badge status="Validated" />
          <Badge status="Urgent" />
          <Badge status="Manual" />
        </div>
      </Card>

      <Card title="Kiosk journey">
        <Stepper currentStep={2} />
      </Card>

      <Card title="Banners and notifications">
        <div className="showcase-stack">
          <Banner tone="info">Your session is ready to continue.</Banner>
          <Banner tone="warning" title="Please review">
            Confirm the information before proceeding.
          </Banner>
          <Banner tone="emergency" title="Emergency assistance">
            If this is an emergency, call 108.
          </Banner>
          {toastVisible && (
            <Toast
              message={toastMessage}
              onDismiss={() => setToastVisible(false)}
              title="Information"
            />
          )}
          {!toastVisible && (
            <Button
              onClick={() => {
                setToastMessage('Sample notification');
                setToastVisible(true);
              }}
              variant="secondary"
            >
              Show notification
            </Button>
          )}
        </div>
      </Card>

      <Card title="Dialog and session timer">
        <div className="showcase-row">
          <Button onClick={() => setModalOpen(true)} variant="secondary">
            Open dialog
          </Button>
          <SessionTimer
            durationSeconds={600}
            onTimeout={() => setToastMessage('Demo timer finished')}
          />
        </div>
      </Card>

      <Card title={t('welcome.title')}>
        <p>{t('welcome.subtitle')}</p>
        <p>{t('welcome.estimate')}</p>
        <p>{t('welcome.privacy')}</p>
        <p className="notice-text">{t('welcome.reviewNotice')}</p>
      </Card>

      <Card title={t('consent.title')}>
        <p>{t('consent.intro')}</p>
        <ul className="privacy-list">
          {privacyBulletKeys.map((key) => (
            <li key={key}>{t(`consent.bullets.${key}`)}</li>
          ))}
        </ul>
        <p>{t('consent.decisionSupport')}</p>
        <label className="consent-preview">
          <input type="checkbox" />
          {t('consent.clinicalConsent')}
        </label>
        <label className="consent-preview">
          <input type="checkbox" />
          {t('consent.photoConsent')}
        </label>
        <div className="showcase-row">
          <Button>{t('buttons.agreeContinue')}</Button>
          <Button variant="danger">{t('buttons.declineExit')}</Button>
        </div>
      </Card>

      <Modal
        onClose={() => setModalOpen(false)}
        open={modalOpen}
        title="Example dialog"
      >
        <p>Dialog content is placed here.</p>
        <Button onClick={() => setModalOpen(false)}>
          {t('buttons.close')}
        </Button>
      </Modal>
    </main>
  );
}

export default ComponentShowcase;
