import { describe, expect, it } from 'vitest';
import {
  getTestDefinition,
  makeManualReading,
  validateRawReading,
  type RawDeviceReading,
} from './adapters.js';

const createRawReading = (
  overrides: Partial<RawDeviceReading> = {},
): RawDeviceReading => ({
  testCode: 'RBS',
  value: 104,
  unit: 'mg/dL',
  deviceId: 'SIM-RBS',
  timestamp: new Date().toISOString(),
  rawPayload: { raw: 104 },
  ...overrides,
});

describe('device reading validation', () => {
  it('validates a fresh reading with the expected unit and range', () => {
    const reading = validateRawReading(createRawReading());

    expect(reading.validationStatus).toBe('VALIDATED');
    expect(reading.rawPayload).toEqual({ raw: 104 });
    expect(reading.source).toBe('AUTO');
  });

  it('rejects stale timestamps, incorrect units, and implausible values', () => {
    const stale = validateRawReading(
      createRawReading({
        timestamp: new Date(Date.now() - 6 * 60_000).toISOString(),
      }),
    );
    const wrongUnit = validateRawReading(
      createRawReading({ unit: 'mmol/L' }),
    );
    const implausible = validateRawReading(
      createRawReading({ value: 3000 }),
    );

    expect(stale.validationStatus).toBe('INVALID');
    expect(wrongUnit.validationStatus).toBe('INVALID');
    expect(implausible.validationStatus).toBe('INVALID');
  });

  it('marks out-of-reference values as warnings and manual readings as manual', () => {
    const definition = getTestDefinition('RBS');
    const warning = validateRawReading(
      createRawReading({ value: definition.referenceRange.max + 1 }),
    );
    const manual = makeManualReading('HB', 14, 'STAFF-7');

    expect(warning.validationStatus).toBe('WARNING');
    expect(manual.source).toBe('MANUAL');
    expect(manual.rawPayload).toMatchObject({ staffId: 'STAFF-7' });
  });
});
