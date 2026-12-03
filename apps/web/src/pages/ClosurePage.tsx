import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { deleteSession } from '../api/sessions';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { clearKioskPersistence } from '../sessionCleanup';
import { useSessionStore } from '../store/useSessionStore';

function ClosurePage() {
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const report = useSessionStore((state) => state.report);
  const readings = useSessionStore((state) => state.readings);
  const wipe = useSessionStore((state) => state.wipe);
  const sessionIdRef = useRef(sessionId);
  const reportGeneratedRef = useRef(report !== null);
  const readingCountRef = useRef(readings.length);
  const cleanupPromiseRef = useRef<Promise<string[]> | null>(null);
  const mountedRef = useRef(false);
  const [cleanupComplete, setCleanupComplete] = useState(false);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(15);

  const finishSession = useCallback(async () => {
    setCleanupComplete(false);
    setCleanupError(null);
    setIsCleaning(true);
    if (!cleanupPromiseRef.current) {
      cleanupPromiseRef.current = (async () => {
        const errors: string[] = [];
        if (sessionIdRef.current) {
          try {
            await deleteSession(sessionIdRef.current);
          } catch (cause) {
            errors.push(
              cause instanceof Error
                ? `Server session cleanup failed: ${cause.message}`
                : 'Server session cleanup could not be confirmed.',
            );
          }
        }

        try {
          errors.push(...(await clearKioskPersistence()));
        } catch {
          errors.push('Kiosk-local data cleanup could not be completed.');
        }
        try {
          wipe();
        } catch {
          errors.push('In-memory session data could not be cleared.');
        }
        return errors;
      })();
    }

    const cleanupTask = cleanupPromiseRef.current;
    try {
      const errors = await cleanupTask;
      if (mountedRef.current) {
        setCleanupError(errors.length > 0 ? errors.join(' ') : null);
        setCleanupComplete(true);
      }
    } catch (cause) {
      if (mountedRef.current) {
        setCleanupError(
          cause instanceof Error
            ? cause.message
            : 'Session cleanup could not be completed.',
        );
        setCleanupComplete(true);
      }
    } finally {
      if (cleanupPromiseRef.current === cleanupTask) {
        cleanupPromiseRef.current = null;
      }
      if (mountedRef.current) {
        setIsCleaning(false);
      }
    }
  }, [wipe]);

  useEffect(() => {
    mountedRef.current = true;
    void finishSession();
    return () => {
      mountedRef.current = false;
    };
  }, [finishSession]);

  useEffect(() => {
    if (!cleanupComplete || cleanupError) {
      return;
    }
    if (secondsRemaining <= 0) {
      navigate('/kiosk/welcome', { replace: true });
      return;
    }
    const timer = window.setTimeout(
      () => setSecondsRemaining((remaining) => remaining - 1),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [cleanupComplete, cleanupError, navigate, secondsRemaining]);

  return (
    <main className="kiosk-flow-page closure-page">
      <header className="flow-heading">
        <p className="eyebrow">Session closure</p>
        <h1>Thank you for using VINEXA Health ATM</h1>
      </header>
      {cleanupError ? (
        <Banner tone="warning" title="Cleanup incomplete — retry before leaving">
          The kiosk remains on this screen until cleanup succeeds. {cleanupError}
        </Banner>
      ) : (
        <Banner tone="info" title="Session ended & personal data cleared">
          {cleanupComplete
            ? 'The session record and kiosk-local data have been cleared.'
            : 'Clearing the session and kiosk-local data…'}
        </Banner>
      )}

      <div className="closure-status-grid">
        <Card title="Report">
          <strong>
            {reportGeneratedRef.current
              ? 'Generated for this session'
              : 'No report generated'}
          </strong>
          <p>
            {reportGeneratedRef.current
              ? 'Download links expire and are no longer available after reset.'
              : 'A report was not created before this session ended.'}
          </p>
        </Card>
        <Card title="Vitals">
          <strong>
            {readingCountRef.current > 0
              ? 'Readings recorded for this session'
              : 'No readings recorded'}
          </strong>
          <p>
            {readingCountRef.current > 0
              ? `${readingCountRef.current} reading(s) were deleted during cleanup.`
              : 'There were no session readings to clear.'}
          </p>
        </Card>
        <Card title="RMP notification">
          <strong>Not configured in this prototype</strong>
          <p>No clinician notification is sent by this build.</p>
        </Card>
      </div>

      {cleanupComplete && !cleanupError && (
        <p className="closure-countdown" role="status">
          Returning to home in {secondsRemaining} seconds.
        </p>
      )}
      {cleanupError && (
        <Button
          disabled={isCleaning}
          onClick={() => void finishSession()}
          variant="secondary"
        >
          {isCleaning ? 'Retrying cleanup…' : 'Retry cleanup'}
        </Button>
      )}
      <Button
        disabled={!cleanupComplete || Boolean(cleanupError) || isCleaning}
        onClick={() => navigate('/kiosk/welcome', { replace: true })}
        size="large"
      >
        {isCleaning ? 'Clearing session…' : 'Return to home'}
      </Button>
    </main>
  );
}

export default ClosurePage;
