export type LatencyService =
  | 'STT'
  | 'Rules'
  | 'Image model'
  | 'Ingestion'
  | 'Report';

export interface LatencySummary {
  name: LatencyService;
  p95Ms: number | null;
  sampleCount: number;
  slaMs: number;
}

interface LatencyServiceDefinition {
  name: LatencyService;
  slaMs: number;
}

const sampleLimit = 1000;
const apiDurations: number[] = [];
const serviceDurations = new Map<LatencyService, number[]>();
const services: LatencyServiceDefinition[] = [
  { name: 'STT', slaMs: 400 },
  { name: 'Rules', slaMs: 50 },
  { name: 'Image model', slaMs: 800 },
  { name: 'Ingestion', slaMs: 100 },
  { name: 'Report', slaMs: 300 },
];

function addSample(samples: number[], durationMs: number): void {
  samples.push(durationMs);
  if (samples.length > sampleLimit) {
    samples.shift();
  }
}

function percentile95(samples: number[]): number | null {
  if (samples.length === 0) {
    return null;
  }
  const sorted = [...samples].sort((left, right) => left - right);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null;
}

export function recordApiRequest(
  method: string,
  path: string,
  durationMs: number,
): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return;
  }

  const normalizedPath = path.split('?')[0] ?? path;
  if (normalizedPath === '/api/admin/metrics') {
    return;
  }
  addSample(apiDurations, durationMs);
  let service: LatencyService | null = null;
  if (/\/sessions\/[^/]+\/triage$/.test(normalizedPath)) {
    service = 'Rules';
  } else if (
    method.toUpperCase() === 'POST' &&
    (/\/api\/sessions$/.test(normalizedPath) ||
      /\/sessions\/[^/]+\/(consent|photo|readings(?:\/[^/]+)?)$/.test(
        normalizedPath,
      ))
  ) {
    service = 'Ingestion';
  } else if (
    /\/sessions\/[^/]+\/report$/.test(normalizedPath) ||
    /\/clinician\/cases\/[^/]+\/sign$/.test(normalizedPath) ||
    /\/clinician\/signed-reports\/[^/]+\.pdf$/.test(normalizedPath)
  ) {
    service = 'Report';
  }

  if (service) {
    const samples = serviceDurations.get(service) ?? [];
    addSample(samples, durationMs);
    serviceDurations.set(service, samples);
  }
}

export function getLatencySummary(): {
  apiP95Ms: number | null;
  apiSampleCount: number;
  services: LatencySummary[];
} {
  return {
    apiP95Ms: percentile95(apiDurations),
    apiSampleCount: apiDurations.length,
    services: services.map((definition) => {
      const samples = serviceDurations.get(definition.name) ?? [];
      return {
        ...definition,
        p95Ms: percentile95(samples),
        sampleCount: samples.length,
      };
    }),
  };
}

export function resetLatencySamplesForTests(): void {
  apiDurations.length = 0;
  serviceDurations.clear();
}
