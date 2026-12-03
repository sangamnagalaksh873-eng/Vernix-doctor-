import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getCaseSource, type CaseSource } from '../../api/clinician';
import { Badge } from '../../components/ui/Badge';
import { Banner } from '../../components/ui/Banner';
import { Card } from '../../components/ui/Card';

function RmpSourcePage() {
  const { id = '' } = useParams();
  const [source, setSource] = useState<CaseSource | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getCaseSource(id)
      .then((result) => {
        if (active) {
          setSource(result);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Source data could not be loaded.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <main className="clinician-page">
        <Banner tone="warning" title="Source data unavailable">
          {error}
        </Banner>
        <Link to={`/rmp/case/${encodeURIComponent(id)}`}>Return to case</Link>
      </main>
    );
  }
  if (!source) {
    return (
      <main className="clinician-page">
        <p role="status">Loading source and provenance…</p>
      </main>
    );
  }

  return (
    <main className="clinician-page">
      <div className="clinician-breadcrumbs">
        <Link to={`/rmp/case/${encodeURIComponent(id)}`}>← Case review</Link>
        <span>/</span>
        <span>Source & provenance</span>
      </div>
      <header className="clinician-page-heading">
        <div>
          <p className="eyebrow">Screen 14 · Source and provenance</p>
          <h1>Evidence trail</h1>
          <p>Session {source.sessionId}</p>
        </div>
      </header>

      <Banner tone="info" title="Verbatim transcript provenance">
        {source.audioNotice}
      </Banner>

      <Card title="Audio source">
        {source.audioAvailable ? (
          <p>Audio player available for this session.</p>
        ) : (
          <div className="clinician-audio-unavailable">
            <div className="clinician-waveform" aria-hidden="true">
              {Array.from({ length: 32 }, (_, index) => (
                <span
                  key={index}
                  style={{ height: `${18 + ((index * 17) % 46)}px` }}
                />
              ))}
            </div>
            <p>
              Audio playback is unavailable because raw audio is not retained.
              The waveform illustration is not a recording.
            </p>
          </div>
        )}
      </Card>

      <Card title="Verbatim confirmed transcript">
        {source.transcriptTurns.length === 0 ? (
          <p>No confirmed transcript turns were retained.</p>
        ) : (
          <ol className="clinician-transcript-list">
            {source.transcriptTurns.map((turn, index) => (
              <li key={turn.turnId}>
                <div className="clinician-transcript-meta">
                  <strong>
                    Turn {index + 1} · {turn.source}
                  </strong>
                  <time dateTime={turn.startedAt}>
                    {new Date(turn.startedAt).toLocaleString()}
                  </time>
                </div>
                <blockquote>{turn.text}</blockquote>
                <small>
                  Started {new Date(turn.startedAt).toLocaleTimeString()} ·
                  ended {new Date(turn.endedAt).toLocaleTimeString()}
                </small>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title="Symptom statuses and source">
        {source.symptoms.length === 0 ? (
          <p>No symptom items were recorded.</p>
        ) : (
          <div className="clinician-table-wrap">
            <table className="clinician-table clinician-table--compact">
              <thead>
                <tr>
                  <th scope="col">Patient-reported fact</th>
                  <th scope="col">Status</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {source.symptoms.map((symptom) => (
                  <tr key={symptom.id}>
                    <td>{symptom.label}</td>
                    <td>
                      <Badge
                        status={
                          symptom.status === 'Confirmed'
                            ? 'Confirmed'
                            : symptom.status === 'Denied'
                              ? 'Denied'
                              : 'Unknown'
                        }
                      >
                        {symptom.status}
                      </Badge>
                    </td>
                    <td>
                      Patient-confirmed intake transcript
                      {source.transcriptTurns.length === 1
                        ? ' · Turn 1'
                        : ' · See transcript turns'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Raw vs normalized device values">
        {source.readings.length === 0 ? (
          <p>No device readings were retained.</p>
        ) : (
          <div className="clinician-table-wrap">
            <table className="clinician-table clinician-table--compact">
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col">Raw payload</th>
                  <th scope="col">Normalized value</th>
                  <th scope="col">Source / device</th>
                  <th scope="col">Timestamp / validation</th>
                </tr>
              </thead>
              <tbody>
                {source.readings.map((reading) => (
                  <tr key={reading.id}>
                    <td>{reading.testCode}</td>
                    <td>
                      <code className="clinician-raw-value">
                        {JSON.stringify(reading.rawPayload)}
                      </code>
                    </td>
                    <td>
                      {reading.normalizedValue} {reading.unit}
                    </td>
                    <td>
                      {reading.source} · {reading.deviceId}
                    </td>
                    <td>
                      {new Date(reading.timestamp).toLocaleString()}
                      <br />
                      {reading.validationStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Append-only compliance log">
        {source.auditEvents.length === 0 ? (
          <p>No session-specific audit events were found.</p>
        ) : (
          <div className="clinician-table-wrap">
            <table className="clinician-table clinician-table--compact">
              <thead>
                <tr>
                  <th scope="col">Sequence / time</th>
                  <th scope="col">Actor / event</th>
                  <th scope="col">Payload</th>
                  <th scope="col">Verified chain hash</th>
                </tr>
              </thead>
              <tbody>
                {source.auditEvents.map((event) => (
                  <tr key={event.sequence}>
                    <td>
                      #{event.sequence}
                      <br />
                      {new Date(event.timestamp).toLocaleString()}
                    </td>
                    <td>
                      {event.actor}
                      <br />
                      {event.eventType}
                    </td>
                    <td>
                      <code className="clinician-raw-value">
                        {JSON.stringify(event.payload)}
                      </code>
                    </td>
                    <td>
                      <code className="clinician-hash">{event.hash}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  );
}

export default RmpSourcePage;
