import { afterEach, describe, expect, it } from 'vitest';
import {
  getLatencySummary,
  recordApiRequest,
  resetLatencySamplesForTests,
} from './requestMetrics.js';

describe('admin latency metrics', () => {
  afterEach(() => {
    resetLatencySamplesForTests();
  });

  it('records p95 latency for observed API and service requests', () => {
    for (let duration = 1; duration <= 20; duration += 1) {
      recordApiRequest(
        'POST',
        '/api/sessions/session-1/triage',
        duration,
      );
    }

    const summary = getLatencySummary();
    const rules = summary.services.find((service) => service.name === 'Rules');

    expect(summary.apiSampleCount).toBe(20);
    expect(summary.apiP95Ms).toBe(19);
    expect(rules).toMatchObject({
      name: 'Rules',
      p95Ms: 19,
      sampleCount: 20,
      slaMs: 50,
    });
  });

  it('reports absent telemetry instead of inventing latency values', () => {
    const summary = getLatencySummary();

    expect(summary.apiP95Ms).toBeNull();
    expect(
      summary.services.find((service) => service.name === 'Image model'),
    ).toMatchObject({ p95Ms: null, sampleCount: 0, slaMs: 800 });
  });

  it('classifies ingestion and report requests without counting metrics polling', () => {
    recordApiRequest('POST', '/api/sessions/session-1/photo', 42);
    recordApiRequest('GET', '/api/sessions/session-1/report', 81);
    recordApiRequest('GET', '/api/admin/metrics', 500);

    const summary = getLatencySummary();
    expect(summary.apiSampleCount).toBe(2);
    expect(
      summary.services.find((service) => service.name === 'Ingestion'),
    ).toMatchObject({ p95Ms: 42, sampleCount: 1 });
    expect(
      summary.services.find((service) => service.name === 'Report'),
    ).toMatchObject({ p95Ms: 81, sampleCount: 1 });
  });

  it('keeps bounded samples and ignores invalid durations', () => {
    recordApiRequest('GET', '/api/health', Number.NaN);
    for (let duration = 0; duration < 1100; duration += 1) {
      recordApiRequest('GET', '/api/health', duration);
    }

    expect(getLatencySummary()).toMatchObject({
      apiSampleCount: 1000,
      apiP95Ms: 1049,
    });
  });
});
