import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { QueueCase } from '../../api/clinician';
import { getQueue } from '../../api/clinician';
import { Badge } from '../../components/ui/Badge';
import { Banner } from '../../components/ui/Banner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

type QueueFilter = 'ALL' | QueueCase['urgency'];

const filters: QueueFilter[] = [
  'ALL',
  'CRITICAL',
  'PRIORITY',
  'HIGH',
  'AWAITING',
  'REFERRED',
];
const urgencyOrder: QueueCase['urgency'][] = [
  'CRITICAL',
  'PRIORITY',
  'HIGH',
  'AWAITING',
  'REFERRED',
];

function badgeStatus(urgency: QueueCase['urgency']) {
  return urgency === 'CRITICAL' || urgency === 'PRIORITY'
    ? 'Urgent'
    : urgency === 'HIGH'
      ? 'Warning'
      : urgency === 'REFERRED'
        ? 'Validated'
        : 'Unknown';
}

function RmpQueuePage() {
  const [cases, setCases] = useState<QueueCase[]>([]);
  const [activeFilter, setActiveFilter] = useState<QueueFilter>('ALL');
  const [search, setSearch] = useState('');
  const [site, setSite] = useState('ALL');
  const [sortBy, setSortBy] = useState<'priority' | 'wait'>('priority');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 10;

  useEffect(() => {
    let active = true;
    const refresh = async (initial: boolean) => {
      if (initial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      try {
        const result = await getQueue();
        if (active) {
          setCases(result);
          setError(null);
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'The case queue failed to load.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };
    void refresh(true);
    const intervalId = window.setInterval(() => void refresh(false), 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const filteredCases = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = cases.filter((item) => {
      const matchesFilter =
        activeFilter === 'ALL' || item.urgency === activeFilter;
      const matchesSite = site === 'ALL' || item.site === site;
      const matchesSearch =
        !query ||
        item.patientId.toLowerCase().includes(query) ||
        item.patientLabel?.toLowerCase().includes(query) ||
        item.chiefComplaint.toLowerCase().includes(query) ||
        item.status.toLowerCase().includes(query);
      return matchesFilter && matchesSite && matchesSearch;
    });
    return filtered.sort((left, right) =>
      sortBy === 'wait'
        ? right.waitMinutes - left.waitMinutes
        : urgencyOrder.indexOf(left.urgency) -
            urgencyOrder.indexOf(right.urgency) ||
          right.waitMinutes - left.waitMinutes,
    );
  }, [activeFilter, cases, search, site, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filteredCases.length / pageSize));
  const visibleCases = filteredCases.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  return (
    <main className="clinician-page">
      <header className="clinician-page-heading">
        <div>
          <p className="eyebrow">Screen 13 · RMP case queue</p>
          <h1>Patient review queue</h1>
          <p>
            Critical safety escalations are surfaced first. Queue refreshes
            every 30 seconds.
          </p>
        </div>
        <div className="clinician-queue-refresh" role="status">
          {refreshing ? 'Refreshing…' : `${cases.length} cases`}
        </div>
      </header>

      {error && (
        <Banner tone="warning" title="Queue could not be refreshed">
          {error}
        </Banner>
      )}

      <Card className="clinician-queue-card">
        <div className="clinician-queue-controls">
          <label>
            Search cases
            <input
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Patient ID, complaint, or status"
              type="search"
              value={search}
            />
          </label>
          <label>
            Kiosk site
            <select
              onChange={(event) => setSite(event.target.value)}
              value={site}
            >
              <option value="ALL">All sites</option>
              <option value="Hyderabad - Oxygen Homes">
                Hyderabad - Oxygen Homes
              </option>
            </select>
          </label>
          <label>
            Sort
            <select
              onChange={(event) => {
                if (
                  event.target.value === 'priority' ||
                  event.target.value === 'wait'
                ) {
                  setSortBy(event.target.value);
                }
              }}
              value={sortBy}
            >
              <option value="priority">Criticality first</option>
              <option value="wait">Longest wait first</option>
            </select>
          </label>
        </div>

        <div className="clinician-queue-tabs" aria-label="Filter by urgency">
          {filters.map((filter) => (
            <Button
              aria-pressed={activeFilter === filter}
              key={filter}
              onClick={() => {
                setActiveFilter(filter);
                setPage(1);
              }}
              variant={activeFilter === filter ? 'primary' : 'secondary'}
            >
              {filter === 'ALL' ? 'All cases' : filter}
            </Button>
          ))}
        </div>

        {loading ? (
          <p role="status">Loading clinician queue…</p>
        ) : visibleCases.length === 0 ? (
          <p className="clinician-empty-state">No cases match these filters.</p>
        ) : (
          <div className="clinician-table-wrap">
            <table className="clinician-table">
              <thead>
                <tr>
                  <th scope="col">Patient ID</th>
                  <th scope="col">Chief complaint</th>
                  <th scope="col">POC blood flags</th>
                  <th scope="col">Vitals</th>
                  <th scope="col">Urgency</th>
                  <th scope="col">Wait</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleCases.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.patientId}</strong>
                      {item.patientLabel && (
                        <span className="clinician-table-subtext">
                          {item.patientLabel}
                          {item.patientIsSynthetic &&
                            ' · synthetic demo patient'}
                        </span>
                      )}
                      <span className="clinician-table-subtext">
                        {item.site}
                      </span>
                    </td>
                    <td>{item.chiefComplaint}</td>
                    <td>
                      {item.bloodPanelFlags.length > 0 ? (
                        <div className="clinician-chip-list">
                          {item.bloodPanelFlags.map((flag) => (
                            <span className="clinician-chip" key={flag}>
                              {flag}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="muted-text">No POC flags</span>
                      )}
                    </td>
                    <td>
                      {item.vitals.length > 0 ? (
                        item.vitals.map((reading) => (
                          <span
                            className="clinician-vital-line"
                            key={reading.testCode}
                          >
                            {reading.testCode}: {reading.normalizedValue}{' '}
                            {reading.unit}
                          </span>
                        ))
                      ) : (
                        <span className="muted-text">Pending</span>
                      )}
                    </td>
                    <td>
                      <Badge status={badgeStatus(item.urgency)}>
                        {item.urgency}
                      </Badge>
                    </td>
                    <td>{item.waitMinutes} min</td>
                    <td>{item.status.replace(/_/g, ' ')}</td>
                    <td>
                      <Link
                        className="clinician-table-action"
                        to={`/rmp/case/${encodeURIComponent(item.id)}`}
                      >
                        Review case
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="clinician-pagination">
          <span>
            Page {page} of {pageCount} · {filteredCases.length} matching cases
          </span>
          <div>
            <Button
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
              variant="secondary"
            >
              Previous
            </Button>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage((value) => value + 1)}
              variant="secondary"
            >
              Next
            </Button>
          </div>
        </div>
      </Card>
    </main>
  );
}

export default RmpQueuePage;
