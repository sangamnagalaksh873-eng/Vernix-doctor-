import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { adminRouter } from './admin.js';
import { auditRouter } from './audit.js';
import { authRouter } from './auth.js';
import { initializeAuditChain } from './auditChain.js';
import { clinicianRouter } from './clinician.js';
import { getConfig } from './config.js';
import { prisma } from './database.js';
import {
  apiErrorHandler,
  apiRateLimiter,
  requestIdMiddleware,
  requestLogger,
} from './middleware.js';
import { openApiDocument } from './openapi.js';
import { sessionRouter } from './sessions.js';

const config = getConfig();
const app = express();
app.disable('x-powered-by');
app.use(requestIdMiddleware);
app.use(requestLogger);
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || config.corsOrigins.includes(origin));
    },
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID'],
  }),
);
app.use(express.json({ limit: '7mb' }));
app.use('/api', apiRateLimiter);

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'vinexa-api' });
});
app.get('/api/openapi.json', (_request, response) => {
  response.json(openApiDocument);
});
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
app.use('/api/auth', authRouter);
app.use('/api/sessions', sessionRouter);
app.use('/api/clinician', clinicianRouter);
app.use('/api/audit', auditRouter);
app.use('/api/admin', adminRouter);
app.use(apiErrorHandler);

async function start(): Promise<void> {
  await prisma.$connect();
  await initializeAuditChain();
  const server = app.listen(config.port, () => {
    console.log(
      JSON.stringify({
        event: 'api_listening',
        port: config.port,
        environment: config.nodeEnv,
      }),
    );
  });

  const shutdown = (signal: string) => {
    console.log(JSON.stringify({ event: 'api_shutdown', signal }));
    server.close((error) => {
      if (error) {
        console.error(
          JSON.stringify({
            event: 'api_shutdown_error',
            errorName: error.name,
          }),
        );
        process.exitCode = 1;
      }
      void prisma.$disconnect().catch((cause: unknown) => {
        console.error(
          JSON.stringify({
            event: 'database_disconnect_error',
            errorName: cause instanceof Error ? cause.name : 'UnknownError',
          }),
        );
        process.exitCode = 1;
      });
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

void start().catch(async (cause: unknown) => {
  console.error(
    JSON.stringify({
      event: 'api_startup_error',
      errorName: cause instanceof Error ? cause.name : 'UnknownError',
    }),
  );
  await prisma.$disconnect();
  process.exitCode = 1;
});
