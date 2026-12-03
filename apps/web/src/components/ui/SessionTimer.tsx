import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface SessionTimerProps {
  durationSeconds?: number;
  onTimeout: () => void;
}

export function SessionTimer({
  durationSeconds = 600,
  onTimeout,
}: SessionTimerProps) {
  const { t } = useTranslation();
  const [secondsRemaining, setSecondsRemaining] = useState(durationSeconds);
  const timeoutCallback = useRef(onTimeout);
  const timeoutTriggered = useRef(false);
  const timerId = useRef<number | null>(null);

  useEffect(() => {
    timeoutCallback.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    timerId.current = window.setInterval(() => {
      setSecondsRemaining((remaining) => Math.max(remaining - 1, 0));
    }, 1000);

    return () => {
      if (timerId.current !== null) {
        window.clearInterval(timerId.current);
      }
    };
  }, []);

  useEffect(() => {
    if (secondsRemaining === 0 && !timeoutTriggered.current) {
      timeoutTriggered.current = true;
      if (timerId.current !== null) {
        window.clearInterval(timerId.current);
      }
      timeoutCallback.current();
    }
  }, [secondsRemaining]);

  const minutes = Math.floor(secondsRemaining / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (secondsRemaining % 60).toString().padStart(2, '0');

  return (
    <span
      aria-live="polite"
      className="ui-session-timer"
      data-warning={secondsRemaining <= 60}
    >
      {t('misc.minutesRemaining', { minutes, seconds })}
    </span>
  );
}
