import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';

interface ToastProps {
  title: string;
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  onDismiss?: () => void;
  action?: ReactNode;
}

export function Toast({
  title,
  message,
  tone = 'info',
  onDismiss,
  action,
}: ToastProps) {
  const { t } = useTranslation();

  return (
    <div className={`ui-toast ui-toast--${tone}`} role="status">
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
        {action}
      </div>
      {onDismiss && (
        <Button
          aria-label={t('buttons.dismissNotification')}
          className="ui-toast__dismiss"
          onClick={onDismiss}
          variant="secondary"
        >
          ×
        </Button>
      )}
    </div>
  );
}
