import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ open, title, onClose, children }: ModalProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="ui-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        aria-labelledby="ui-modal-title"
        aria-modal="true"
        className="ui-modal"
        role="dialog"
      >
        <header className="ui-modal__header">
          <h2 id="ui-modal-title">{title}</h2>
          <Button aria-label={t('buttons.close')} onClick={onClose} variant="secondary">
            {t('buttons.close')}
          </Button>
        </header>
        <div>{children}</div>
      </section>
    </div>
  );
}
