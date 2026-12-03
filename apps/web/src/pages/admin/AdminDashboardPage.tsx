import { useEffect, useState } from 'react';
import type {
  AdminAuditResponse,
  AdminMetrics,
  AdminSystemConfig,
  RestoreDrillResult,
} from '../../api/admin';
import {
  exportAdminAudit,
  getAdminAudit,
  getAdminMetrics,
  getAdminSystemConfig,
  runRestoreDrill,
} from '../../api/admin';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

type AdminTab =
  | 'Overview'
  | 'Device Status'
  | 'Audit Trail'
  | 'Performance & Latency'
  | 'Backup & Recovery'
  | 'System Config';

const tabs: AdminTab[] = [
  'Overview',
  'Device Status',
  'Audit Trail',
  'Performance & Latency',
  'Backup & Recovery',
  'System Config',
];

function formatDuration(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return days > 0
    ? `${days}d ${hours}h ${minutes}m`
    : `${hours}h ${minutes}m ${seconds}s`;
}

function formatTimestamp(value: string | null): string {
  if (!value) {
    return 'Not recorded';
  }
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime())
    ? 'Invalid timestamp'
    : timestamp.toLocaleString();
}

function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('Overview');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AdminAuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [systemConfig, setSystemConfig] = useState<AdminSystemConfig | null>(
    null,
  );
  const [systemConfigError, setSystemConfigError] = useState<string | null>(
    null,
  );
  const [drill, setDrill] = useState<RestoreDrillResult | null>(null);
  const [drillBusy, setDrillBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<'csv' | 'json' | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async (initial: boolean) => {
      if (initial) {
        setMetricsLoading(true);
      }
      try {
        const nextMetrics = await getAdminMetrics();
        if (active) {
          setMetrics(nextMetrics);
          setMetricsError(null);
        }
      } catch (cause) {
        if (active) {
          setMetricsError(
            cause instanceof Error
              ? cause.message
              : 'Operational metrics could not be loaded.',
          );
        }
      } finally {
        if (active && initial) {
          setMetricsLoading(false);
        }
      }
    };

    void refresh(true);
    const intervalId = window.setInterval(() => void refresh(false), 10_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'Audit Trail') {
      return;
    }
    let active = true;
    setAuditLoading(true);
    void getAdminAudit()
      .then((result) => {
        if (active) {
          setAudit(result);
          setActionError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setActionError(
            cause instanceof Error
              ? cause.message
              : 'The audit log could not be loaded.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setAuditLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [activeTab, auditRefresh]);

  useEffect(() => {
    if (activeTab !== 'System Config' || systemConfig) {
      return;
    }
    let active = true;
    void getAdminSystemConfig()
      .then((result) => {
        if (active) {
          setSystemConfig(result);
          setSystemConfigError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setSystemConfigError(
            cause instanceof Error
              ? cause.message
              : 'System configuration could not be loaded.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [activeTab, systemConfig]);

  const downloadAudit = async (format: 'csv' | 'json') => {
    setActionError(null);
    setExportBusy(format);
    try {
      const file = await exportAdminAudit(format);
      const objectUrl = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `vinexa-audit-log.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : 'Audit export failed.',
      );
    } finally {
      setExportBusy(null);
    }
  };

  const triggerRestoreDrill = async () => {
    setActionError(null);
    setDrillBusy(true);
    try {
      const result = await runRestoreDrill();
      setDrill(result);
      try {
        setMetrics(await getAdminMetrics());
        setMetricsError(null);
      } catch (cause) {
        setMetricsError(
          cause instanceof Error
            ? cause.message
            : 'Operational metrics could not be refreshed.',
        );
      }
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'The restore-readiness drill failed.',
      );
    } finally {
      setDrillBusy(false);
    }
  };

  const latency = metrics?.latencyServices ?? [];

  return (
    <main className="admin-dashboard">
      <header className="admin-heading">
        <div>
          <p className="eyebrow">Screen 11 · Admin operations</p>
          <h1>Operations &amp; Security Dashboard</h1>
          <p>
            Service telemetry, device simulator status, and append-only audit
            visibility.
          </p>
        </div>
        <span className="admin-live-indicator">
          <span aria-hidden="true" />
          Metrics refresh every 10 seconds
        </span>
      </header>

      <nav className="admin-tabs" aria-label="Admin dashboard sections">
        {tabs.map((tab) => (
          <Button
            aria-pressed={activeTab === tab}
            key={tab}
            onClick={() => setActiveTab(tab)}
            variant={activeTab === tab ? 'primary' : 'secondary'}
          >
            {tab}
          </Button>
        ))}
      </nav>

      {metricsError && (
        <Banner tone="warning" title="Metrics are unavailable">
          {metricsError}
        </Banner>
      )}
      {actionError && (
        <Banner tone="warning" title="Admin action could not be completed">
          {actionError}
        </Banner>
      )}
      {metricsLoading && !metrics && (
        <p className="admin-loading" role="status">
          Loading operational metrics…
        </p>
      )}

      {activeTab === 'Overview' && metrics && (
        <section className="admin-panel" aria-labelledby="admin-overview-title">
          <h2 id="admin-overview-title">System overview</h2>
          <div className="admin-metric-grid">
            <Card className="admin-metric-card">
              <span>API uptime</span>
              <strong>{formatDuration(metrics.uptimeSeconds)}</strong>
              <small>Since this API process started</small>
            </Card>
            <Card className="admin-metric-card">
              <span>API p95 latency</span>
              <strong>
                {metrics.apiP95LatencyMs === null
                  ? 'Not measured'
                  : `${metrics.apiP95LatencyMs} ms`}
              </strong>
              <small>
                {metrics.apiLatencySampleCount} recent requests; resets on
                restart
              </small>
            </Card>
            <Card className="admin-metric-card">
              <span>Audited sessions</span>
              <strong>{metrics.auditedSessionCount}</strong>
              <small>{metrics.auditEventCount} audit events in the chain</small>
            </Card>
            <Card className="admin-metric-card">
              <span>Backup / restore</span>
              <strong>Not configured</strong>
              <small>
                Last drill: {metrics.backup.lastDrillStatus.replaceAll('_', ' ')}
              </small>
            </Card>
          </div>
          <div className="admin-overview-grid">
            <Card>
              <h3>Device telemetry</h3>
              <p>
                Reading adapters are demo simulators. Calibration and physical
                device health are not connected to this dashboard.
              </p>
              <Button
                onClick={() => setActiveTab('Device Status')}
                variant="secondary"
              >
                View device status
              </Button>
            </Card>
            <Card>
              <h3>Audit chain</h3>
              <p>
                {metrics.auditEventCount} append-only events; chain head
                sequence {metrics.auditChainHeadSequence}. Verify hashes from
                the Audit Trail tab.
              </p>
              <Button
                onClick={() => setActiveTab('Audit Trail')}
                variant="secondary"
              >
                Review audit trail
              </Button>
            </Card>
          </div>
          <p className="admin-updated">
            Last metrics response: {formatTimestamp(metrics.generatedAt)}
          </p>
        </section>
      )}

      {activeTab === 'Device Status' && metrics && (
        <section className="admin-panel" aria-labelledby="admin-devices-title">
          <h2 id="admin-devices-title">Device status</h2>
          <Banner tone="warning" title="Hardware telemetry is not connected">
            Green device readiness and calibration cannot be asserted by this
            prototype. Simulator readings and last observed use are shown
            separately from calibration status.
          </Banner>
          <div className="admin-device-grid">
            {metrics.devices.map((device) => (
              <Card className="admin-device-card" key={device.id}>
                <div className="admin-device-card__heading">
                  <h3>{device.name}</h3>
                  <span
                    className={
                      device.status === 'SIMULATOR'
                        ? 'admin-status admin-status--simulated'
                        : 'admin-status admin-status--unknown'
                    }
                  >
                    {device.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p>{device.source}</p>
                <dl>
                  <div>
                    <dt>Last test / use</dt>
                    <dd>{formatTimestamp(device.lastTestAt)}</dd>
                  </div>
                  <div>
                    <dt>Device ID</dt>
                    <dd>{device.deviceId ?? 'Not recorded'}</dd>
                  </div>
                  <div>
                    <dt>Calibration</dt>
                    <dd>
                      {device.calibrationStatus.replaceAll('_', ' ')}
                      {device.lastCalibratedAt
                        ? ` · ${formatTimestamp(device.lastCalibratedAt)}`
                        : ''}
                    </dd>
                  </div>
                </dl>
              </Card>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'Audit Trail' && (
        <section className="admin-panel" aria-labelledby="admin-audit-title">
          <div className="admin-panel-heading">
            <div>
              <h2 id="admin-audit-title">Append-only audit trail</h2>
              <p>
                {audit
                  ? `Chain verification ${
                      audit.verification.verified ? 'passed' : 'failed'
                    }; ${audit.verification.eventCount} total events. Showing the latest ${
                      audit.events.length
                    }.`
                  : 'Verifying the complete hash chain before displaying events.'}
              </p>
            </div>
            <div className="admin-actions">
              <Button
                disabled={auditLoading}
                onClick={() => setAuditRefresh((value) => value + 1)}
                variant="secondary"
              >
                {auditLoading ? 'Refreshing…' : 'Refresh'}
              </Button>
              <Button
                disabled={exportBusy !== null}
                onClick={() => void downloadAudit('csv')}
                variant="secondary"
              >
                {exportBusy === 'csv' ? 'Exporting…' : 'Export CSV'}
              </Button>
              <Button
                disabled={exportBusy !== null}
                onClick={() => void downloadAudit('json')}
                variant="secondary"
              >
                {exportBusy === 'json' ? 'Exporting…' : 'Export JSON'}
              </Button>
            </div>
          </div>
          {audit && (
            <div className="admin-chain-state">
              <span
                className={
                  audit.verification.verified
                    ? 'admin-status admin-status--verified'
                    : 'admin-status admin-status--failed'
                }
              >
                {audit.verification.verified
                  ? 'HASH CHAIN VERIFIED'
                  : `CHAIN ISSUE AT SEQUENCE ${audit.verification.firstInvalidSequence ?? 'UNKNOWN'}`}
              </span>
              <span>Checked {formatTimestamp(audit.checkedAt)}</span>
            </div>
          )}
          {auditLoading && <p role="status">Loading and verifying audit log…</p>}
          {audit && audit.events.length === 0 && (
            <p className="admin-empty">No audit events have been recorded.</p>
          )}
          {audit && audit.events.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <caption className="sr-only">
                  Hash-chained audit events
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Sequence</th>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Event</th>
                    <th scope="col">Session</th>
                    <th scope="col">Previous hash</th>
                    <th scope="col">Hash</th>
                    <th scope="col">Verification</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.events.map((event) => (
                    <tr key={event.sequence}>
                      <td>{event.sequence}</td>
                      <td>{formatTimestamp(event.timestamp)}</td>
                      <td>{event.actor}</td>
                      <td>{event.eventType}</td>
                      <td>{event.sessionId ?? '—'}</td>
                      <td>
                        <code title={event.prevHash}>
                          {event.prevHash || '(genesis)'}
                        </code>
                      </td>
                      <td>
                        <code title={event.hash}>{event.hash}</code>
                      </td>
                      <td>
                        <span
                          className={
                            event.hashStatus === 'VERIFIED HASH'
                              ? 'admin-status admin-status--verified'
                              : 'admin-status admin-status--failed'
                          }
                        >
                          {event.hashStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'Performance & Latency' && metrics && (
        <section className="admin-panel" aria-labelledby="admin-latency-title">
          <h2 id="admin-latency-title">Performance &amp; latency</h2>
          <p className="admin-note">
            Service p95 values use observed API request durations held in
            process memory (up to 1,000 samples per category). Unimplemented
            integrations remain “Not measured”; they are not reported as zero.
          </p>
          <div className="admin-latency-list">
            {latency.map((service) => {
              const withinSla =
                service.p95Ms !== null && service.p95Ms < service.slaMs;
              const fill =
                service.p95Ms === null
                  ? 0
                  : Math.min(100, (service.p95Ms / service.slaMs) * 100);
              return (
                <Card className="admin-latency-card" key={service.name}>
                  <div className="admin-latency-card__heading">
                    <h3>{service.name}</h3>
                    <strong>
                      {service.p95Ms === null
                        ? 'Not measured'
                        : `${service.p95Ms} ms p95`}
                    </strong>
                  </div>
                  <div
                    aria-label={`${service.name} latency versus ${service.slaMs} millisecond SLA`}
                    className="admin-latency-track"
                    role="img"
                  >
                    <span
                      className={
                        withinSla
                          ? 'admin-latency-fill admin-latency-fill--good'
                          : 'admin-latency-fill admin-latency-fill--warn'
                      }
                      style={{ width: `${fill}%` }}
                    />
                  </div>
                  <div className="admin-latency-meta">
                    <span>SLA &lt; {service.slaMs} ms</span>
                    <span>{service.sampleCount} samples</span>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === 'Backup & Recovery' && metrics && (
        <section className="admin-panel" aria-labelledby="admin-backup-title">
          <h2 id="admin-backup-title">Backup &amp; recovery</h2>
          <Banner tone="warning" title="Backup provider not configured">
            The current drill checks SQLite integrity and the audit chain only.
            It does not create, restore, or modify a backup. Configure and
            rehearse a protected backup target before production use.
          </Banner>
          <div className="admin-backup-grid">
            <Card>
              <h3>Backup status</h3>
              <p>
                Provider: <strong>{metrics.backup.providerStatus.replaceAll('_', ' ')}</strong>
              </p>
              <p>
                Last drill: {formatTimestamp(metrics.backup.lastDrillAt)}
              </p>
              <p>
                Last result: {metrics.backup.lastDrillStatus.replaceAll('_', ' ')}
              </p>
            </Card>
            <Card>
              <h3>Non-destructive readiness check</h3>
              <p>
                Runs a database integrity check and verifies the current
                hash-chain. No patient data is restored or overwritten.
              </p>
              <Button
                disabled={drillBusy}
                onClick={() => void triggerRestoreDrill()}
              >
                {drillBusy ? 'Running checks…' : 'Trigger Manual Restore Drill'}
              </Button>
            </Card>
          </div>
          {drill && (
            <div className="admin-drill-result" role="status">
              <h3>Drill result: {drill.status}</h3>
              <p>{drill.message}</p>
              <ul>
                <li>Database integrity: {drill.databaseIntegrity}</li>
                <li>
                  Audit chain: {drill.auditChainVerified ? 'Verified' : 'Failed'}
                </li>
                <li>Actual restore performed: No</li>
                <li>Requested: {formatTimestamp(drill.requestedAt)}</li>
              </ul>
            </div>
          )}
        </section>
      )}

      {activeTab === 'System Config' && (
        <section className="admin-panel" aria-labelledby="admin-config-title">
          <h2 id="admin-config-title">System configuration</h2>
          {systemConfigError && (
            <Banner tone="warning" title="Configuration could not be loaded">
              {systemConfigError}
            </Banner>
          )}
          {!systemConfig && !systemConfigError && (
            <p role="status">Loading non-secret configuration…</p>
          )}
          {systemConfig && (
            <div className="admin-config-grid">
              <ConfigCard
                title="Runtime"
                values={[
                  ['Environment', systemConfig.environment],
                  ['Database', systemConfig.databaseProvider],
                ]}
              />
              <ConfigCard
                title="Authentication"
                values={[
                  [
                    'Access token lifetime',
                    `${systemConfig.authentication.accessTokenLifetimeMinutes} minutes`,
                  ],
                  ['OTP delivery', systemConfig.authentication.otpDelivery],
                  [
                    'Mock OIDC',
                    systemConfig.authentication.mockOidcEnabled
                      ? 'Enabled'
                      : 'Disabled',
                  ],
                ]}
              />
              <ConfigCard
                title="Security controls"
                values={[
                  [
                    'Photo encryption',
                    systemConfig.security.photoAtRestEncryption,
                  ],
                  ['Report signature', systemConfig.security.reportSignature],
                  [
                    'Triage ruleset',
                    systemConfig.security.triageRulesetVersion,
                  ],
                ]}
              />
              <ConfigCard
                title="Integrations"
                values={[
                  ['Device adapters', systemConfig.integrations.deviceAdapters],
                  ['Image model', systemConfig.integrations.imageModel],
                  ['Backup provider', systemConfig.integrations.backupProvider],
                ]}
              />
            </div>
          )}
          <p className="admin-note">
            Secret values and database connection strings are intentionally not
            exposed in this dashboard.
          </p>
        </section>
      )}
    </main>
  );
}

function ConfigCard({
  title,
  values,
}: {
  title: string;
  values: Array<[string, string]>;
}) {
  return (
    <Card>
      <h3>{title}</h3>
      <dl>
        {values.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export default AdminDashboardPage;
