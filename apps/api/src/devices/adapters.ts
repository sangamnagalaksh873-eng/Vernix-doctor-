import { randomUUID } from 'node:crypto';
import type {
  DeviceReading,
  DeviceTestCode,
  ReadingValidationStatus,
} from '@vinexa/shared';

export interface RawDeviceReading {
  testCode: DeviceTestCode;
  value: number;
  unit: string;
  deviceId: string;
  timestamp: string;
  rawPayload: unknown;
}

export interface DeviceAdapter {
  readonly testCode: DeviceTestCode;
  read(): Promise<RawDeviceReading[]>;
}

interface TestDefinition {
  unit: string;
  referenceRange: { min: number; max: number };
  plausibleRange: { min: number; max: number };
  simulatorValue: number;
}

const testDefinitions: Record<DeviceTestCode, TestDefinition> = {
  BP_SYSTOLIC: {
    unit: 'mmHg',
    referenceRange: { min: 90, max: 139 },
    plausibleRange: { min: 40, max: 300 },
    simulatorValue: 122,
  },
  BP_DIASTOLIC: {
    unit: 'mmHg',
    referenceRange: { min: 60, max: 89 },
    plausibleRange: { min: 20, max: 200 },
    simulatorValue: 80,
  },
  HR: {
    unit: 'bpm',
    referenceRange: { min: 50, max: 100 },
    plausibleRange: { min: 20, max: 250 },
    simulatorValue: 76,
  },
  SPO2: {
    unit: '%',
    referenceRange: { min: 95, max: 100 },
    plausibleRange: { min: 0, max: 100 },
    simulatorValue: 98,
  },
  TEMPERATURE: {
    unit: '°C',
    referenceRange: { min: 36.1, max: 37.8 },
    plausibleRange: { min: 25, max: 45 },
    simulatorValue: 36.8,
  },
  HB: {
    unit: 'g/dL',
    referenceRange: { min: 12, max: 17 },
    plausibleRange: { min: 0, max: 30 },
    simulatorValue: 14.2,
  },
  LIPID: {
    unit: 'mg/dL',
    referenceRange: { min: 0, max: 200 },
    plausibleRange: { min: 0, max: 1000 },
    simulatorValue: 180,
  },
  HBA1C: {
    unit: '%',
    referenceRange: { min: 0, max: 5.6 },
    plausibleRange: { min: 0, max: 30 },
    simulatorValue: 5.4,
  },
  RBS: {
    unit: 'mg/dL',
    referenceRange: { min: 70, max: 140 },
    plausibleRange: { min: 0, max: 2000 },
    simulatorValue: 104,
  },
};

export function getTestDefinition(testCode: DeviceTestCode): TestDefinition {
  return testDefinitions[testCode];
}

export function validateRawReading(
  raw: RawDeviceReading,
  now = new Date(),
): DeviceReading {
  const definition = testDefinitions[raw.testCode];
  const parsedTimestamp = Date.parse(raw.timestamp);
  const ageMs = now.getTime() - parsedTimestamp;
  const fresh = Number.isFinite(parsedTimestamp) && ageMs >= -30_000 && ageMs <= 300_000;
  const plausible =
    Number.isFinite(raw.value) &&
    raw.value >= definition.plausibleRange.min &&
    raw.value <= definition.plausibleRange.max;
  const correctUnit = raw.unit === definition.unit;
  const validationStatus: ReadingValidationStatus =
    !fresh || !plausible || !correctUnit
      ? 'INVALID'
      : raw.value < definition.referenceRange.min ||
          raw.value > definition.referenceRange.max
        ? 'WARNING'
        : 'VALIDATED';

  return {
    id: randomUUID(),
    testCode: raw.testCode,
    rawPayload: raw.rawPayload,
    normalizedValue: raw.value,
    unit: raw.unit,
    deviceId: raw.deviceId,
    timestamp: raw.timestamp,
    source: 'AUTO',
    referenceRange: definition.referenceRange,
    validationStatus,
  };
}

class SimulatorAdapter implements DeviceAdapter {
  constructor(
    readonly testCode: DeviceTestCode,
    private readonly value = testDefinitions[testCode].simulatorValue,
  ) {}

  async read(): Promise<RawDeviceReading[]> {
    const definition = testDefinitions[this.testCode];
    const timestamp = new Date().toISOString();
    return [
      {
        testCode: this.testCode,
        value: this.value,
        unit: definition.unit,
        deviceId: `SIM-${this.testCode}`,
        timestamp,
        rawPayload: {
          simulator: 'VINEXA-DEMO',
          testCode: this.testCode,
          value: this.value,
          unit: definition.unit,
          timestamp,
        },
      },
    ];
  }
}

export const deviceAdapters: Record<DeviceTestCode, DeviceAdapter> = {
  BP_SYSTOLIC: new SimulatorAdapter('BP_SYSTOLIC'),
  BP_DIASTOLIC: new SimulatorAdapter('BP_DIASTOLIC'),
  HR: new SimulatorAdapter('HR'),
  SPO2: new SimulatorAdapter('SPO2'),
  TEMPERATURE: new SimulatorAdapter('TEMPERATURE'),
  HB: new SimulatorAdapter('HB'),
  LIPID: new SimulatorAdapter('LIPID'),
  HBA1C: new SimulatorAdapter('HBA1C'),
  RBS: new SimulatorAdapter('RBS'),
};

export function makeManualReading(
  testCode: 'HB' | 'RBS',
  value: number,
  staffId: string,
  now = new Date(),
): DeviceReading {
  const definition = testDefinitions[testCode];
  const timestamp = now.toISOString();
  const plausible =
    Number.isFinite(value) &&
    value >= definition.plausibleRange.min &&
    value <= definition.plausibleRange.max;
  const validationStatus: ReadingValidationStatus = !plausible
    ? 'INVALID'
    : value < definition.referenceRange.min ||
        value > definition.referenceRange.max
      ? 'WARNING'
      : 'VALIDATED';

  return {
    id: randomUUID(),
    testCode,
    rawPayload: {
      source: 'MANUAL',
      staffId,
      enteredValue: value,
      unit: definition.unit,
    },
    normalizedValue: value,
    unit: definition.unit,
    deviceId: `MANUAL-${staffId}`,
    timestamp,
    source: 'MANUAL',
    referenceRange: definition.referenceRange,
    validationStatus,
  };
}
