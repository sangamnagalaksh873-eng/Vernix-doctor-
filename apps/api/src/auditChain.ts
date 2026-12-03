import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './database.js';

export interface AuditInput {
  actor: string;
  actorUserId?: string;
  eventType: string;
  payload: unknown;
  sessionId?: string;
  timestamp?: Date;
}

export interface AuditVerification {
  verified: boolean;
  eventCount: number;
  firstInvalidSequence: number | null;
}

export function canonicalJson(value: unknown): string {
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (value === null || typeof value !== 'object') {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      throw new Error('Audit payload contains an unsupported value.');
    }
    return serialized;
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries
    .map(
      ([key, entryValue]) =>
        `${JSON.stringify(key)}:${canonicalJson(entryValue)}`,
    )
    .join(',')}}`;
}

export function calculateAuditHash(
  previousHash: string,
  event: unknown,
): string {
  return createHash('sha256')
    .update(previousHash)
    .update(canonicalJson(event))
    .digest('hex');
}

class AuditChainConflict extends Error {}

function isRetryableTransactionError(cause: unknown): boolean {
  return (
    cause instanceof AuditChainConflict ||
    (cause instanceof Prisma.PrismaClientKnownRequestError &&
      (cause.code === 'P2034' || cause.code === 'P2002'))
  );
}

export async function initializeAuditChain(): Promise<void> {
  await prisma.auditChainState.upsert({
    where: { id: 1 },
    create: { id: 1, sequence: 0, latestHash: '' },
    update: {},
  });
}

export async function appendAuditEvent(input: AuditInput): Promise<void> {
  const timestamp = input.timestamp ?? new Date();
  const payload = canonicalJson(input.payload);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await prisma.$transaction(async (transaction) => {
        const state = await transaction.auditChainState.findUnique({
          where: { id: 1 },
        });
        if (!state) {
          throw new Error('Audit chain state has not been initialized.');
        }

        const sequence = state.sequence + 1;
        const event = {
          sequence,
          timestamp: timestamp.toISOString(),
          actor: input.actor,
          actorUserId: input.actorUserId ?? null,
          eventType: input.eventType,
          sessionId: input.sessionId ?? null,
          payload: JSON.parse(payload) as unknown,
        };
        const hash = calculateAuditHash(state.latestHash, event);
        const updated = await transaction.auditChainState.updateMany({
          where: {
            id: 1,
            sequence: state.sequence,
            latestHash: state.latestHash,
          },
          data: { sequence, latestHash: hash },
        });
        if (updated.count !== 1) {
          throw new AuditChainConflict(
            'Audit chain head changed concurrently.',
          );
        }

        await transaction.auditEvent.create({
          data: {
            sequence,
            timestamp,
            actor: input.actor,
            actorUserId: input.actorUserId,
            eventType: input.eventType,
            sessionId: input.sessionId,
            payload,
            prevHash: state.latestHash,
            hash,
          },
        });
      });
      return;
    } catch (cause) {
      if (!isRetryableTransactionError(cause) || attempt === 4) {
        throw cause;
      }
      await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}

export async function verifyAuditChain(): Promise<AuditVerification> {
  const [events, chainState] = await prisma.$transaction([
    prisma.auditEvent.findMany({ orderBy: { sequence: 'asc' } }),
    prisma.auditChainState.findUnique({ where: { id: 1 } }),
  ]);
  let previousHash = '';
  let expectedSequence = 1;

  for (const event of events) {
    let payload: unknown;
    try {
      payload = JSON.parse(event.payload) as unknown;
    } catch {
      return {
        verified: false,
        eventCount: events.length,
        firstInvalidSequence: event.sequence,
      };
    }

    const chainEvent = {
      sequence: event.sequence,
      timestamp: event.timestamp.toISOString(),
      actor: event.actor,
      actorUserId: event.actorUserId ?? null,
      eventType: event.eventType,
      sessionId: event.sessionId ?? null,
      payload,
    };
    const expectedHash = calculateAuditHash(previousHash, chainEvent);
    if (
      event.sequence !== expectedSequence ||
      event.prevHash !== previousHash ||
      event.hash !== expectedHash
    ) {
      return {
        verified: false,
        eventCount: events.length,
        firstInvalidSequence: event.sequence,
      };
    }
    previousHash = event.hash;
    expectedSequence += 1;
  }

  const expectedTailSequence = events.length;
  const verified =
    chainState?.sequence === expectedTailSequence &&
    chainState.latestHash === previousHash;
  return {
    verified,
    eventCount: events.length,
    firstInvalidSequence: verified ? null : expectedTailSequence || 1,
  };
}
