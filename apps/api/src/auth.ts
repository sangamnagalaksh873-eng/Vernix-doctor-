import bcrypt from 'bcryptjs';
import {
  createHash,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { z } from 'zod';
import { asyncRoute } from './asyncRoute.js';
import { appendAuditEvent } from './auditChain.js';
import { getConfig } from './config.js';
import { prisma } from './database.js';
import { authRateLimiter } from './middleware.js';

export type UserRole = 'RMP' | 'ADMIN';

interface AuthenticatedUser {
  id: string;
  role: UserRole;
}

declare global {
  // Express exposes Request as a global extension point for request-scoped data.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

interface OtpChallenge {
  userId: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

const challenges = new Map<string, OtpChallenge>();
const dummyPasswordHash = bcrypt.hashSync(
  createHash('sha256').update(randomUUID()).digest('hex'),
  10,
);
const emailSchema = z.string().trim().email().max(254);
const loginSchema = z
  .object({
    email: emailSchema.optional(),
    councilRegNo: z.string().trim().min(3).max(80).optional(),
    password: z.string().min(1).max(200),
  })
  .strict()
  .refine(
    (input) => Boolean(input.email) !== Boolean(input.councilRegNo),
    'Provide exactly one email or medical council registration number.',
  );
const otpSchema = z
  .object({
    challengeId: z.string().uuid(),
    otp: z.string().regex(/^\d{6}$/),
  })
  .strict();
const mockOidcSchema = z
  .object({
    email: emailSchema,
    code: z.string().min(1).max(100),
  })
  .strict();

export const authRouter = Router();
authRouter.use(authRateLimiter);

function hashIdentifier(identifier: string): string {
  return createHash('sha256')
    .update(identifier.trim().toLowerCase())
    .digest('hex');
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

async function recordAttempt(input: {
  identifier: string;
  success: boolean;
  method: 'PASSWORD' | 'OTP' | 'MOCK_OIDC';
  reason?: string;
  userId?: string;
  role?: UserRole;
}): Promise<void> {
  await appendAuditEvent({
    actor: input.role ?? 'ANONYMOUS',
    actorUserId: input.userId,
    eventType: 'LOGIN_ATTEMPT',
    payload: {
      identifierHash: hashIdentifier(input.identifier),
      method: input.method,
      success: input.success,
      ...(input.reason ? { reason: input.reason } : {}),
    },
  });
}

function createOtpChallenge(userId: string): {
  challengeId: string;
  code: string;
} {
  const challengeId = randomUUID();
  const code = randomInt(100_000, 1_000_000).toString();
  challenges.set(challengeId, {
    userId,
    codeHash: createHash('sha256').update(code).digest('hex'),
    expiresAt: Date.now() + 5 * 60_000,
    attempts: 0,
  });
  return { challengeId, code };
}

function signAccessToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ role: user.role }, getConfig().jwtSecret, {
    algorithm: 'HS256',
    audience: 'vinexa-api',
    expiresIn: '15m',
    issuer: 'vinexa-health-atm',
    subject: user.id,
  });
}

function authResponse(
  response: Response,
  user: { id: string; email: string; role: UserRole },
): void {
  response.json({
    accessToken: signAccessToken(user),
    tokenType: 'Bearer',
    expiresIn: 900,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
    },
  });
}

function getIdentifier(request: Request): string {
  const body: unknown = request.body;
  if (typeof body !== 'object' || body === null) {
    return 'invalid-request';
  }
  const values = body as Record<string, unknown>;
  const identifier =
    typeof values.email === 'string'
      ? values.email
      : typeof values.councilRegNo === 'string'
        ? values.councilRegNo
        : 'unknown';
  return identifier.slice(0, 254);
}

authRouter.post(
  '/login',
  asyncRoute(async (request, response) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      await recordAttempt({
        identifier: getIdentifier(request),
        method: 'PASSWORD',
        reason: 'INVALID_REQUEST',
        success: false,
      });
      response
        .status(400)
        .json({ error: 'Valid login credentials are required.' });
      return;
    }

    const identifier = parsed.data.email ?? parsed.data.councilRegNo ?? '';
    const user = parsed.data.email
      ? await prisma.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        })
      : await prisma.user.findUnique({
          where: { councilRegNo: parsed.data.councilRegNo },
        });
    const passwordMatches = await bcrypt.compare(
      parsed.data.password,
      user?.passwordHash ?? dummyPasswordHash,
    );
    if (!user || !user.active || !passwordMatches) {
      await recordAttempt({
        identifier,
        method: 'PASSWORD',
        reason:
          user?.active === false ? 'INACTIVE_ACCOUNT' : 'INVALID_CREDENTIALS',
        success: false,
        userId: user?.id,
        role:
          user?.role === 'RMP' || user?.role === 'ADMIN'
            ? user.role
            : undefined,
      });
      response.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    if (user.role !== 'RMP' && user.role !== 'ADMIN') {
      await recordAttempt({
        identifier,
        method: 'PASSWORD',
        reason: 'ROLE_NOT_AUTHORIZED',
        success: false,
        userId: user.id,
      });
      response
        .status(403)
        .json({ error: 'This account cannot access the clinician portal.' });
      return;
    }

    await recordAttempt({
      identifier,
      method: 'PASSWORD',
      success: true,
      userId: user.id,
      role: user.role,
    });
    if (getConfig().nodeEnv === 'production') {
      await recordAttempt({
        identifier,
        method: 'OTP',
        reason: 'OTP_DELIVERY_NOT_CONFIGURED',
        success: false,
        userId: user.id,
        role: user.role,
      });
      response.status(503).json({
        error: 'OTP delivery is not configured for production.',
      });
      return;
    }
    const challenge = createOtpChallenge(user.id);
    response.json({
      challengeId: challenge.challengeId,
      expiresIn: 300,
      ...(getConfig().nodeEnv === 'production'
        ? {}
        : { demoOtp: challenge.code }),
    });
  }),
);

authRouter.post(
  '/otp/verify',
  asyncRoute(async (request, response) => {
    const parsed = otpSchema.safeParse(request.body);
    if (!parsed.success) {
      await recordAttempt({
        identifier: 'invalid-otp-request',
        method: 'OTP',
        reason: 'INVALID_REQUEST',
        success: false,
      });
      response
        .status(400)
        .json({ error: 'A valid OTP challenge and code are required.' });
      return;
    }

    const challenge = challenges.get(parsed.data.challengeId);
    if (
      !challenge ||
      challenge.expiresAt <= Date.now() ||
      challenge.attempts >= 5
    ) {
      challenges.delete(parsed.data.challengeId);
      await recordAttempt({
        identifier: parsed.data.challengeId,
        method: 'OTP',
        reason: 'CHALLENGE_EXPIRED_OR_INVALID',
        success: false,
      });
      response
        .status(401)
        .json({ error: 'The OTP challenge is invalid or expired.' });
      return;
    }

    challenge.attempts += 1;
    const suppliedHash = createHash('sha256')
      .update(parsed.data.otp)
      .digest('hex');
    if (!constantTimeEqual(challenge.codeHash, suppliedHash)) {
      if (challenge.attempts >= 5) {
        challenges.delete(parsed.data.challengeId);
      }
      await recordAttempt({
        identifier: parsed.data.challengeId,
        method: 'OTP',
        reason: 'INVALID_OTP',
        success: false,
      });
      response.status(401).json({ error: 'The OTP is invalid or expired.' });
      return;
    }

    challenges.delete(parsed.data.challengeId);
    const user = await prisma.user.findUnique({
      where: { id: challenge.userId },
    });
    if (!user?.active || (user.role !== 'RMP' && user.role !== 'ADMIN')) {
      await recordAttempt({
        identifier: parsed.data.challengeId,
        method: 'OTP',
        reason: 'ACCOUNT_UNAVAILABLE',
        success: false,
      });
      response
        .status(401)
        .json({ error: 'The account is no longer available.' });
      return;
    }

    await recordAttempt({
      identifier: user.email,
      method: 'OTP',
      success: true,
      userId: user.id,
      role: user.role,
    });
    authResponse(response, {
      id: user.id,
      email: user.email,
      role: user.role,
    });
  }),
);

authRouter.post(
  '/oidc/mock',
  asyncRoute(async (request, response) => {
    const parsed = mockOidcSchema.safeParse(request.body);
    if (!parsed.success) {
      await recordAttempt({
        identifier: getIdentifier(request),
        method: 'MOCK_OIDC',
        reason: 'INVALID_REQUEST',
        success: false,
      });
      response
        .status(400)
        .json({ error: 'A valid mock OIDC code and email are required.' });
      return;
    }

    const config = getConfig();
    if (config.nodeEnv === 'production') {
      await recordAttempt({
        identifier: parsed.data.email,
        method: 'MOCK_OIDC',
        reason: 'MOCK_OIDC_DISABLED',
        success: false,
      });
      response.status(404).json({ error: 'Mock OIDC is disabled.' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    });
    if (
      !constantTimeEqual(parsed.data.code, config.mockOidcCode) ||
      !user?.active ||
      (user.role !== 'RMP' && user.role !== 'ADMIN')
    ) {
      await recordAttempt({
        identifier: parsed.data.email,
        method: 'MOCK_OIDC',
        reason: 'INVALID_MOCK_IDENTITY',
        success: false,
        userId: user?.id,
      });
      response.status(401).json({ error: 'Mock SSO authentication failed.' });
      return;
    }

    await recordAttempt({
      identifier: user.email,
      method: 'MOCK_OIDC',
      success: true,
      userId: user.id,
      role: user.role,
    });
    const challenge = createOtpChallenge(user.id);
    response.json({
      challengeId: challenge.challengeId,
      expiresIn: 300,
      demoOtp: challenge.code,
    });
  }),
);

export const authenticate: RequestHandler = asyncRoute(
  async (request, response, next) => {
    const authorization = request.get('authorization');
    const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) {
      response.status(401).json({ error: 'Authentication is required.' });
      return;
    }

    let claims: JwtPayload;
    try {
      claims = jwt.verify(token, getConfig().jwtSecret, {
        algorithms: ['HS256'],
        audience: 'vinexa-api',
        issuer: 'vinexa-health-atm',
      }) as JwtPayload;
    } catch {
      response
        .status(401)
        .json({ error: 'The access token is invalid or expired.' });
      return;
    }

    if (
      typeof claims.sub !== 'string' ||
      (claims.role !== 'RMP' && claims.role !== 'ADMIN')
    ) {
      response
        .status(401)
        .json({ error: 'The access token is invalid or expired.' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user?.active || user.role !== claims.role) {
      response.status(401).json({ error: 'The account is unavailable.' });
      return;
    }
    request.authUser = { id: user.id, role: claims.role };
    next();
  },
);

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (request, response, next) => {
    if (!request.authUser) {
      response.status(401).json({ error: 'Authentication is required.' });
      return;
    }
    if (!roles.includes(request.authUser.role)) {
      response
        .status(403)
        .json({ error: 'This role cannot access the resource.' });
      return;
    }
    next();
  };
}
