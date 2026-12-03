import { describe, expect, it } from 'vitest';
import { calculateAuditHash, canonicalJson } from './auditChain.js';

describe('canonicalJson', () => {
  it('sorts object keys and preserves array order', () => {
    expect(canonicalJson({ z: 1, a: { y: true, x: null }, list: [2, 1] })).toBe(
      '{"a":{"x":null,"y":true},"list":[2,1],"z":1}',
    );
  });

  it('produces the same hash for objects with different key order', () => {
    expect(calculateAuditHash('previous', { b: 2, a: 1 })).toBe(
      calculateAuditHash('previous', { a: 1, b: 2 }),
    );
  });

  it('orders keys independently of the host locale', () => {
    expect(canonicalJson({ é: 1, a: 2, A: 3 })).toBe('{"A":3,"a":2,"é":1}');
  });

  it('changes the hash when the audited actor changes', () => {
    expect(
      calculateAuditHash('previous', {
        actorUserId: 'user-1',
        eventType: 'LOGIN',
      }),
    ).not.toBe(
      calculateAuditHash('previous', {
        actorUserId: 'user-2',
        eventType: 'LOGIN',
      }),
    );
  });
});
