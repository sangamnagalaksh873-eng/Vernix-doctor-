import 'dotenv/config';
import { z } from 'zod';

const configurationSchema = z.object({
  nodeEnv: z.enum(['development', 'test', 'production']),
  port: z.number().int().min(1).max(65_535),
  databaseUrl: z.string().min(1),
  jwtSecret: z.string().regex(/^[a-f0-9]{64}$/i),
  photoEncryptionKey: z.string().regex(/^[a-f0-9]{64}$/i),
  reportSigningKey: z.string().regex(/^[a-f0-9]{64}$/i),
  corsOrigins: z.array(z.string().url()).min(1),
  mockOidcCode: z.string().min(16),
});

export interface RuntimeConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  photoEncryptionKey: Buffer;
  reportSigningKey: Buffer;
  corsOrigins: string[];
  mockOidcCode: string;
}

let cachedConfig: RuntimeConfig | null = null;

export function getConfig(): RuntimeConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const parsed = configurationSchema.safeParse({
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    databaseUrl: process.env.DATABASE_URL,
    jwtSecret: process.env.JWT_SECRET,
    photoEncryptionKey: process.env.PHOTO_ENCRYPTION_KEY,
    reportSigningKey: process.env.REPORT_SIGNING_KEY,
    corsOrigins: (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    mockOidcCode: process.env.MOCK_OIDC_CODE,
  });
  if (!parsed.success) {
    const invalidFields = parsed.error.issues
      .map((issue) => issue.path.join('.'))
      .filter((field, index, fields) => fields.indexOf(field) === index);
    throw new Error(
      `Invalid API configuration for: ${invalidFields.join(', ')}. Check the API environment file.`,
    );
  }

  if (
    parsed.data.jwtSecret.startsWith('replace-') ||
    parsed.data.photoEncryptionKey.startsWith('replace-') ||
    parsed.data.reportSigningKey.startsWith('replace-') ||
    parsed.data.mockOidcCode.startsWith('replace-')
  ) {
    throw new Error(
      'Replace placeholder secrets in the API environment file before starting the API.',
    );
  }

  cachedConfig = {
    nodeEnv: parsed.data.nodeEnv,
    port: parsed.data.port,
    databaseUrl: parsed.data.databaseUrl,
    jwtSecret: parsed.data.jwtSecret,
    photoEncryptionKey: Buffer.from(parsed.data.photoEncryptionKey, 'hex'),
    reportSigningKey: Buffer.from(parsed.data.reportSigningKey, 'hex'),
    corsOrigins: parsed.data.corsOrigins,
    mockOidcCode: parsed.data.mockOidcCode,
  };
  return cachedConfig;
}
