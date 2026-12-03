import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  deleteSession,
  extractSymptoms,
  saveReviewedSymptoms,
} from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { clearKioskPersistence } from '../sessionCleanup';
import type { VinexaSpeechRecognition } from '../types/speech-recognition';
import {
  SUPPORTED_LANGUAGES,
  useSessionStore,
  type LanguageCode,
  type SymptomCategory,
  type SymptomItem,
  type SymptomStatus,
  type TranscriptTurn,
} from '../store/useSessionStore';

const speechLanguageCodes: Record<LanguageCode, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
};

const categoryOrder: SymptomCategory[] = [
  'primarySymptoms',
  'onsetDuration',
  'severity',
  'currentMedications',
  'allergiesRiskFactors',
];

const statuses: SymptomStatus[] = ['Confirmed', 'Denied', 'Unknown'];

const demoTranscript =
  'I have a headache for two days. The pain is mild. I take paracetamol. I have no known allergies.';

function isSymptomCategory(value: string): value is SymptomCategory {
  return categoryOrder.some((category) => category === value);
}

function isSymptomStatus(value: string): value is SymptomStatus {
  return statuses.some((status) => status === value);
}

function IntakePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const language = useSessionStore((state) => state.language);
  const transcript = useSessionStore((state) => state.transcript);
  const transcriptTurns = useSessionStore((state) => state.transcriptTurns);
  const symptoms = useSessionStore((state) => state.symptoms);
  const wipe = useSessionStore((state) => state.wipe);
  const [draftTranscript, setDraftTranscript] = useState(transcript);
  const [transcriptSource, setTranscriptSource] =
    useState<TranscriptTurn['source']>('MANUAL');
  const [isEditing, setIsEditing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isTranscriptConfirmed, setIsTranscriptConfirmed] = useState(
    symptoms.length > 0,
  );
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newCategory, setNewCategory] =
    useState<SymptomCategory>('primarySymptoms');
  const [newLabel, setNewLabel] = useState('');
  const [newStatus, setNewStatus] = useState<SymptomStatus>('Unknown');
  const [isCanceling, setIsCanceling] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);
  const recognitionRef = useRef<VinexaSpeechRecognition | null>(null);
  const recognitionBaseRef = useRef('');
  const startedAtRef = useRef(new Date().toISOString());
  const turnStartedRef = useRef(false);
  const pendingTurnRef = useRef<TranscriptTurn | null>(null);

  const updateDraftTranscript = useCallback(
    (value: string, source: TranscriptTurn['source']) => {
      setDraftTranscript(value);
      setTranscriptSource(source);
      pendingTurnRef.current = null;
      setRequestError(null);
      if (value !== transcript) {
        if (!turnStartedRef.current) {
          startedAtRef.current = new Date().toISOString();
          turnStartedRef.current = true;
        }
        setIsTranscriptConfirmed(false);
        useSessionStore.setState({ symptoms: [] });
      }
    },
    [transcript],
  );

  useEffect(() => {
    setIsListening(false);
    const SpeechRecognitionConstructor =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;

    if (!SpeechRecognitionConstructor) {
      setIsSpeechSupported(false);
      setIsEditing(true);
      return;
    }

    const recognition = new SpeechRecognitionConstructor();
    recognition.lang = speechLanguageCodes[language];
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const recognizedText = Array.from(
        { length: event.results.length },
        (_unused, index) => event.results[index][0]?.transcript ?? '',
      )
        .filter(Boolean)
        .join(' ')
        .trim();

      if (recognizedText) {
        const baseTranscript = recognitionBaseRef.current;
        const combinedTranscript = baseTranscript
          ? `${baseTranscript}${/\s$/.test(baseTranscript) ? '' : ' '}${recognizedText}`
          : recognizedText;
        updateDraftTranscript(
          combinedTranscript,
          baseTranscript ? 'MIXED' : 'SPEECH',
        );
        setSpeechError(null);
      }
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      setSpeechError(`${t('intake.speechError')} (${event.error})`);
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    setIsSpeechSupported(true);

    return () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      recognition.abort();
    };
  }, [language, t, updateDraftTranscript]);

  const toggleListening = () => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      setSpeechError(t('intake.speechUnavailable'));
      return;
    }

    setSpeechError(null);
    if (isListening) {
      recognition.stop();
      return;
    }

    recognitionBaseRef.current = draftTranscript;
    if (!turnStartedRef.current) {
      startedAtRef.current = new Date().toISOString();
      turnStartedRef.current = true;
    }
    setIsEditing(false);
    setIsListening(true);
    try {
      recognition.start();
    } catch (cause) {
      setIsListening(false);
      setSpeechError(
        cause instanceof Error ? cause.message : t('intake.speechError'),
      );
    }
  };

  const confirmTranscript = async () => {
    if (!sessionId || !draftTranscript.trim() || isListening) {
      return;
    }

    setRequestError(null);
    setIsExtracting(true);
    try {
      const priorTurn = [...transcriptTurns]
        .reverse()
        .find((turn) => turn.text === draftTranscript);
      const pendingTurn = pendingTurnRef.current;
      const turn =
        pendingTurn?.text === draftTranscript
          ? pendingTurn
          : priorTurn ?? {
              turnId: crypto.randomUUID(),
              text: draftTranscript,
              startedAt: startedAtRef.current,
              endedAt: new Date().toISOString(),
              source: transcriptSource,
            };
      pendingTurnRef.current = turn;
      useSessionStore.setState((state) => ({
        transcript: turn.text,
        transcriptTurns: state.transcriptTurns.some(
          (existingTurn) => existingTurn.turnId === turn.turnId,
        )
          ? state.transcriptTurns
          : [...state.transcriptTurns, turn],
        symptoms: [],
      }));

      const extractedSymptoms = await extractSymptoms(
        sessionId,
        turn,
        language,
      );
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState({ symptoms: extractedSymptoms });
      pendingTurnRef.current = null;
      setIsTranscriptConfirmed(true);
      setIsEditing(false);
      setTranscriptSource('MANUAL');
      startedAtRef.current = new Date().toISOString();
      turnStartedRef.current = false;
    } catch (cause) {
      setRequestError(
        cause instanceof Error ? cause.message : t('intake.extractError'),
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const updateSymptom = (
    symptomId: string,
    changes: Partial<Pick<SymptomItem, 'label' | 'status'>>,
  ) => {
    useSessionStore.setState((state) => ({
      symptoms: state.symptoms.map((symptom) =>
        symptom.id === symptomId ? { ...symptom, ...changes } : symptom,
      ),
    }));
  };

  const addSymptom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = newLabel.trim();
    if (!label || !isSymptomCategory(newCategory)) {
      return;
    }

    const item: SymptomItem = {
      id: crypto.randomUUID(),
      category: newCategory,
      label,
      status: newStatus,
    };
    useSessionStore.setState((state) => ({
      symptoms: [...state.symptoms, item],
    }));
    setNewLabel('');
    setNewStatus('Unknown');
    setIsAddingItem(false);
  };

  const cancelCheckup = async () => {
    setIsCanceling(true);
    recognitionRef.current?.abort();
    let cleanupError: string | null = null;
    try {
      if (sessionId) {
        await deleteSession(sessionId);
      }
    } catch (cause) {
      const reason =
        cause instanceof Error ? cause.message : t('consent.deleteError');
      cleanupError = `${t('consent.deleteError')} ${reason}`;
    }
    const cleanupErrors = await clearKioskPersistence();
    wipe();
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

  const continueToCamera = async () => {
    if (!sessionId || !isTranscriptConfirmed || symptoms.length === 0) {
      return;
    }
    setRequestError(null);
    setIsContinuing(true);
    try {
      const savedSymptoms = await saveReviewedSymptoms(sessionId, symptoms);
      if (useSessionStore.getState().sessionId !== sessionId) {
        return;
      }
      useSessionStore.setState({ symptoms: savedSymptoms });
      navigate('/camera');
    } catch (cause) {
      setRequestError(
        cause instanceof Error
          ? cause.message
          : 'Reviewed symptoms could not be saved.',
      );
    } finally {
      setIsContinuing(false);
    }
  };

  const languageLabel =
    SUPPORTED_LANGUAGES.find((item) => item.code === language)?.label ??
    language;

  return (
    <main className="intake-page">
      <Stepper currentStep={3} />
      <Banner tone="emergency" title={t('intake.emergencyTitle')}>
        {t('intake.emergency')}
      </Banner>
      <header className="intake-heading">
        <p className="eyebrow">{t('intake.title')}</p>
        <h1>{t('intake.subtitle')}</h1>
      </header>

      <div className="intake-layout">
        <Card className="intake-capture-card" title={t('intake.transcriptLabel')}>
          <div className="mic-controls">
            <Button
              aria-pressed={isListening}
              className="mic-button"
              disabled={
                !isSpeechSupported || isExtracting || isCanceling
              }
              onClick={toggleListening}
              size="large"
              variant={isListening ? 'danger' : 'primary'}
            >
              <span aria-hidden="true">{isListening ? '■' : '●'}</span>
              {isListening
                ? t('intake.stopListening')
                : t('intake.startListening')}
            </Button>
            <span
              className={`mic-state mic-state--${isListening ? 'active' : 'standby'}`}
              role="status"
            >
              {isListening ? t('intake.micActive') : t('intake.micStandby')}
            </span>
          </div>

          <div
            aria-hidden="true"
            className={`voice-waveform${isListening ? ' voice-waveform--active' : ''}`}
          >
            {Array.from({ length: 17 }, (_unused, index) => (
              <span key={index} />
            ))}
          </div>
          <p className="speech-language">
            {isSpeechSupported
              ? t('intake.speechAvailable', { language: languageLabel })
              : t('intake.speechUnavailable')}
          </p>

          {!isSpeechSupported && (
            <Banner tone="warning">{t('intake.typingFallback')}</Banner>
          )}
          {speechError && <Banner tone="warning">{speechError}</Banner>}
          {requestError && (
            <Banner tone="warning" title={t('intake.extractError')}>
              {requestError}
            </Banner>
          )}

          <label className="transcript-label" htmlFor="patient-transcript">
            {t('intake.transcriptLabel')}
          </label>
          <textarea
            id="patient-transcript"
            onChange={(event) =>
              updateDraftTranscript(event.currentTarget.value, 'MANUAL')
            }
            placeholder={t('intake.transcriptPlaceholder')}
            readOnly={
              (!isEditing && !isListening) || isExtracting || isCanceling
            }
            rows={7}
            value={draftTranscript}
          />

          <div className="transcript-actions">
            {isSpeechSupported && (
              <Button
                disabled={isExtracting || isCanceling}
                onClick={() => {
                  if (isListening) {
                    recognitionRef.current?.stop();
                  }
                  setIsEditing((editing) => !editing);
                }}
                variant="secondary"
              >
                {isEditing ? t('intake.doneEditing') : t('intake.editText')}
              </Button>
            )}
            {!isSpeechSupported && (
              <Button
                disabled={isExtracting || isCanceling}
                onClick={() => {
                  setIsEditing(true);
                  updateDraftTranscript(demoTranscript, 'MANUAL');
                }}
                variant="secondary"
              >
                {t('intake.mockTranscript')}
              </Button>
            )}
            <Button
              disabled={
                !draftTranscript.trim() || isListening || isExtracting
              }
              onClick={() => void confirmTranscript()}
              size="large"
            >
              {isExtracting
                ? t('intake.extracting')
                : t('intake.confirmTranscript')}
            </Button>
          </div>
          {isTranscriptConfirmed && (
            <p className="confirmed-transcript" role="status">
              <span aria-hidden="true">✓</span>
              {t('intake.transcriptConfirmed')}
            </p>
          )}
        </Card>

        <Card className="symptom-summary-card" title={t('intake.symptomsTitle')}>
          <p className="symptom-summary-help">{t('intake.symptomsHelp')}</p>
          {isTranscriptConfirmed && symptoms.length > 0 ? (
            <div className="symptom-groups">
              {categoryOrder.map((category) => {
                const groupedSymptoms = symptoms.filter(
                  (symptom) => symptom.category === category,
                );
                if (groupedSymptoms.length === 0) {
                  return null;
                }

                return (
                  <section className="symptom-group" key={category}>
                    <h2>{t(`intake.groups.${category}`)}</h2>
                    <div className="symptom-list">
                      {groupedSymptoms.map((symptom) => (
                        <div className="symptom-row" key={symptom.id}>
                          <label className="symptom-label">
                            <span className="visually-hidden">
                              {t('intake.editSymptom')}: {symptom.label}
                            </span>
                            <input
                              aria-label={`${t('intake.editSymptom')}: ${symptom.label}`}
                              onChange={(event) =>
                                updateSymptom(symptom.id, {
                                  label: event.currentTarget.value,
                                })
                              }
                              value={symptom.label}
                            />
                          </label>
                          <select
                            aria-label={t('intake.symptomStatus', {
                              label: symptom.label,
                            })}
                            onChange={(event) => {
                              if (isSymptomStatus(event.currentTarget.value)) {
                                updateSymptom(symptom.id, {
                                  status: event.currentTarget.value,
                                });
                              }
                            }}
                            value={symptom.status}
                          >
                            {statuses.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          <Badge status={symptom.status} />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="summary-empty">{t('intake.transcriptPlaceholder')}</p>
          )}

          {isTranscriptConfirmed && (
            <>
              <Button
                onClick={() => setIsAddingItem((visible) => !visible)}
                variant="secondary"
              >
                {t('intake.addMissing')}
              </Button>
              {isAddingItem && (
                <form className="add-symptom-form" onSubmit={addSymptom}>
                  <label>
                    {t('intake.category')}
                    <select
                      onChange={(event) => {
                        if (isSymptomCategory(event.currentTarget.value)) {
                          setNewCategory(event.currentTarget.value);
                        }
                      }}
                      value={newCategory}
                    >
                      {categoryOrder.map((category) => (
                        <option key={category} value={category}>
                          {t(`intake.groups.${category}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('intake.itemLabel')}
                    <input
                      onChange={(event) => setNewLabel(event.currentTarget.value)}
                      placeholder={t('intake.itemPlaceholder')}
                      required
                      value={newLabel}
                    />
                  </label>
                  <label>
                    {t('intake.status')}
                    <select
                      onChange={(event) => {
                        if (isSymptomStatus(event.currentTarget.value)) {
                          setNewStatus(event.currentTarget.value);
                        }
                      }}
                      value={newStatus}
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="showcase-row">
                    <Button type="submit">{t('intake.addItem')}</Button>
                    <Button
                      onClick={() => setIsAddingItem(false)}
                      type="button"
                      variant="secondary"
                    >
                      {t('intake.cancelAdd')}
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="intake-navigation">
        <Button
          disabled={isExtracting || isCanceling || isContinuing}
          onClick={() => {
            recognitionRef.current?.stop();
            navigate('/consent');
          }}
          variant="secondary"
        >
          {t('intake.backToConsent')}
        </Button>
        <Button
          disabled={isExtracting || isCanceling || isContinuing}
          onClick={() => void cancelCheckup()}
          variant="danger"
        >
          {isCanceling ? t('intake.canceling') : t('intake.cancelCheckup')}
        </Button>
        <Button
          disabled={
            !isTranscriptConfirmed ||
            symptoms.length === 0 ||
            isExtracting ||
            isCanceling ||
            isContinuing
          }
          onClick={() => void continueToCamera()}
          size="large"
        >
          {isContinuing ? 'Saving symptoms…' : 'Continue to rash camera'}
        </Button>
      </div>
    </main>
  );
}

export default IntakePage;
