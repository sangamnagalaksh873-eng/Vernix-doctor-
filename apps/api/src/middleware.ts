import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { recordApiRequest } from './requestMetrics.js';

declare global {
  // Express exposes Request as a global extension point for request-scoped data.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export const requestIdMiddleware: RequestHandler = (
  request,
  response,
  next,
) => {
  const suppliedId = request.get('x-request-id');
  request.requestId =
    suppliedId && /^[a-zA-Z0-9._-]{8,128}$/.test(suppliedId)
      ? suppliedId
      : randomUUID();
  response.setHeader('X-Request-ID', request.requestId);
  next();
};

export const requestLogger: RequestHandler = (request, response, next) => {
  const startedAt = performance.now();
  response.once('finish', () => {
    const durationMs = Math.round(performance.now() - startedAt);
    recordApiRequest(
      request.method,
      request.originalUrl.split('?')[0] ?? request.originalUrl,
      durationMs,
    );
    console.log(
      JSON.stringify({
        event: 'http_request',
        requestId: request.requestId,
        method: request.method,
        path: request.originalUrl.split('?')[0],
        statusCode: response.statusCode,
        durationMs,
      }),
    );
  });
  next();
};

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
});

export const apiErrorHandler: ErrorRequestHandler = (
  cause: unknown,
  request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(cause);
    return;
  }
  const error = cause as { status?: unknown; type?: unknown };
  const isPayloadTooLarge =
    error.status === 413 || error.type === 'entity.too.large';
  const statusCode = isPayloadTooLarge ? 413 : 500;
  const message = isPayloadTooLarge
    ? 'Request body is too large.'
    : 'An unexpected server error occurred.';
  console.error(
    JSON.stringify({
      event: 'http_error',
      requestId: request.requestId,
      method: request.method,
      path: request.originalUrl.split('?')[0],
      statusCode,
      errorName: cause instanceof Error ? cause.name : 'UnknownError',
    }),
  );
  response
    .status(statusCode)
    .json({ error: message, requestId: request.requestId });
};
