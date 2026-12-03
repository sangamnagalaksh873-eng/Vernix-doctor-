import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  beginMockSso,
  beginPasswordLogin,
  getAccessToken,
  getAccessTokenRole,
  verifyOtp,
  type OtpChallenge,
} from '../../api/clinician';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

type LoginMode = 'password' | 'sso';

function RmpLoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<LoginMode>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [ssoEmail, setSsoEmail] = useState('');
  const [ssoCode, setSsoCode] = useState('');
  const [otp, setOtp] = useState('');
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (getAccessToken()) {
    return (
      <Navigate
        replace
        to={getAccessTokenRole() === 'ADMIN' ? '/admin' : '/rmp/queue'}
      />
    );
  }

  const startOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const nextChallenge =
        mode === 'password'
          ? await beginPasswordLogin(identifier, password)
          : await beginMockSso(ssoEmail, ssoCode);
      setChallenge(nextChallenge);
      setOtp(nextChallenge.demoOtp ?? '');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Sign-in could not be started.',
      );
    } finally {
      setBusy(false);
    }
  };

  const completeOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const user = await verifyOtp(challenge.challengeId, otp);
      navigate(user.role === 'ADMIN' ? '/admin' : '/rmp/queue', {
        replace: true,
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'OTP verification failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="clinician-login-page">
      <section className="clinician-login-aside">
        <p className="eyebrow">VINEXA · Clinical workspace</p>
        <h1>Review with context. Decide with care.</h1>
        <p>
          Patient-reported facts, measured findings, and AI references stay
          visibly separate. Only an authenticated RMP can record and sign a
          clinical decision.
        </p>
        <ul>
          <li>Role-checked access and audited sign-in attempts</li>
          <li>Source and provenance for each patient-submitted finding</li>
          <li>AI content is read-only and never fills in a prescription</li>
        </ul>
      </section>

      <Card className="clinician-login-card">
        <p className="eyebrow">Secure clinician access</p>
        <h2>{challenge ? 'Verify your OTP' : 'Sign in to VINEXA'}</h2>
        {error && (
          <Banner tone="warning" title="Sign-in problem">
            {error}
          </Banner>
        )}

        {!challenge ? (
          <>
            <div
              className="clinician-login-modes"
              role="group"
              aria-label="Sign-in method"
            >
              <Button
                aria-pressed={mode === 'password'}
                onClick={() => setMode('password')}
                variant={mode === 'password' ? 'primary' : 'secondary'}
              >
                Registration / email
              </Button>
              <Button
                aria-pressed={mode === 'sso'}
                onClick={() => setMode('sso')}
                variant={mode === 'sso' ? 'primary' : 'secondary'}
              >
                Hospital SSO (demo)
              </Button>
            </div>
            <form
              className="clinician-form"
              onSubmit={(event) => void startOtp(event)}
            >
              {mode === 'password' ? (
                <>
                  <label>
                    Medical Council registration number or email
                    <input
                      autoComplete="username"
                      maxLength={254}
                      onChange={(event) => setIdentifier(event.target.value)}
                      required
                      value={identifier}
                    />
                  </label>
                  <label>
                    Password
                    <input
                      autoComplete="current-password"
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      type="password"
                      value={password}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Hospital account email
                    <input
                      autoComplete="username"
                      onChange={(event) => setSsoEmail(event.target.value)}
                      required
                      type="email"
                      value={ssoEmail}
                    />
                  </label>
                  <label>
                    Mock OIDC code
                    <input
                      autoComplete="one-time-code"
                      onChange={(event) => setSsoCode(event.target.value)}
                      required
                      type="password"
                      value={ssoCode}
                    />
                  </label>
                </>
              )}
              <Button disabled={busy} size="large" type="submit">
                {busy ? 'Checking credentials…' : 'Continue to OTP'}
              </Button>
            </form>
          </>
        ) : (
          <form
            className="clinician-form"
            onSubmit={(event) => void completeOtp(event)}
          >
            <p className="clinician-login-hint">
              Enter the six-digit one-time code. The challenge expires in five
              minutes and is limited to five attempts.
            </p>
            {challenge.demoOtp && (
              <Banner tone="info" title="Development demo OTP">
                {challenge.demoOtp} — visible only in this non-production demo.
              </Banner>
            )}
            <label>
              One-time password
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) =>
                  setOtp(event.target.value.replace(/\D/g, ''))
                }
                pattern="[0-9]{6}"
                required
                value={otp}
              />
            </label>
            <Button
              disabled={busy || otp.length !== 6}
              size="large"
              type="submit"
            >
              {busy ? 'Verifying…' : 'Verify and sign in'}
            </Button>
            <Button
              onClick={() => {
                setChallenge(null);
                setOtp('');
                setError(null);
              }}
              type="button"
              variant="secondary"
            >
              Back to sign in
            </Button>
          </form>
        )}

        <p className="clinician-login-security">
          This prototype uses mock OTP and development-only OIDC. Production
          access requires configured identity and OTP delivery services.
        </p>
      </Card>
    </main>
  );
}

export default RmpLoginPage;
