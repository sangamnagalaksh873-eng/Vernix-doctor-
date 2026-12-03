import { useTranslation } from 'react-i18next';

export function EmergencyBar() {
  const { t } = useTranslation();

  return (
    <a className="emergency-bar" href="tel:108">
      <span aria-hidden="true">!</span>
      {t('buttons.emergency')}
    </a>
  );
}
