export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VINEXA Health ATM API',
    version: '0.1.0',
    description:
      'Prototype API. Demo triage is unvalidated and is not medical advice.',
  },
  paths: {
    '/api/health': {
      get: {
        summary: 'Check API health',
        responses: { '200': { description: 'API is available.' } },
      },
    },
    '/api/sessions': {
      post: {
        summary: 'Create a kiosk session',
        responses: { '201': { description: 'Session created.' } },
      },
    },
    '/api/sessions/{id}/consent': {
      post: {
        summary: 'Record required patient consents',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '201': { description: 'Consent recorded.' },
          '400': { description: 'Invalid consent.' },
        },
      },
    },
    '/api/sessions/{id}/intake/extract': {
      post: {
        summary: 'Extract symptoms from a confirmed transcript',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Extracted patient-reported facts.' },
          '403': { description: 'Required consent is missing.' },
        },
      },
    },
    '/api/sessions/{id}/photo': {
      post: {
        summary: 'Store a confirmed, encrypted rash photo',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '201': { description: 'Photo encrypted and stored.' },
          '400': { description: 'Invalid image.' },
        },
      },
    },
    '/api/sessions/{id}/triage': {
      post: {
        summary: 'Evaluate explicit safety-check answers',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Demo triage result.' },
          '403': { description: 'Consent is missing.' },
        },
      },
    },
    '/api/sessions/{id}/readings/device': {
      post: {
        summary: 'Request a permitted simulated device reading',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Validated device readings.' },
          '403': { description: 'Test is not unlocked.' },
        },
      },
    },
    '/api/sessions/{id}/report': {
      get: {
        summary: 'Retrieve a session report',
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Four-section report.' },
          '409': { description: 'Session is not report-ready.' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        summary: 'Authenticate with council registration number or email',
        responses: {
          '200': { description: 'OTP challenge created.' },
          '401': { description: 'Credentials are invalid.' },
        },
      },
    },
    '/api/auth/otp/verify': {
      post: {
        summary: 'Verify a mock OTP and issue a role-bearing JWT',
        responses: {
          '200': { description: 'Bearer access token issued.' },
          '401': { description: 'OTP is invalid or expired.' },
        },
      },
    },
    '/api/auth/oidc/mock': {
      post: {
        summary: 'Run the development-only mock OIDC flow',
        responses: {
          '200': { description: 'Mock OIDC OTP challenge created.' },
          '404': { description: 'Mock OIDC is disabled in production.' },
        },
      },
    },
    '/api/audit/verify': {
      get: {
        summary: 'Verify the append-only audit hash chain',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Chain verification result.' },
          '403': { description: 'ADMIN role required.' },
        },
      },
      '/api/admin/metrics': {
        get: {
          summary: 'Read operational metrics and device simulator status',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Live operational metrics.' },
            '403': { description: 'ADMIN role required.' },
          },
        },
      },
      '/api/admin/audit': {
        get: {
          summary: 'Read or export the append-only audit log',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 10000 },
            },
            {
              name: 'format',
              in: 'query',
              schema: { type: 'string', enum: ['json', 'csv'] },
            },
          ],
          responses: {
            '200': { description: 'Audit events with hash-chain status.' },
            '403': { description: 'ADMIN role required.' },
          },
        },
      },
      '/api/admin/system-config': {
        get: {
          summary: 'Read non-secret system configuration',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Non-secret system configuration.' },
            '403': { description: 'ADMIN role required.' },
          },
        },
      },
      '/api/admin/restore-drill': {
        post: {
          summary: 'Run a non-destructive restore-readiness drill',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': {
              description:
                'Integrity checks completed; actual restore is unavailable until a backup provider is configured.',
            },
            '403': { description: 'ADMIN role required.' },
            '503': { description: 'Database or audit integrity check failed.' },
          },
        },
      },
    },
    '/api/clinician/queue': {
      get: {
        summary: 'List patient cases for the authenticated clinician',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Priority-sorted RMP case queue.' },
          '401': { description: 'Authentication is required.' },
        },
      },
    },
    '/api/clinician/cases/{id}': {
      get: {
        summary:
          'Review patient facts, findings, AI status, and prior decisions',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Clinician case review data.' },
          '403': { description: 'Required patient consents are missing.' },
        },
      },
    },
    '/api/clinician/cases/{id}/source': {
      get: {
        summary: 'Review transcript, readings, and audit provenance',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': { description: 'Verbatim transcript and provenance data.' },
        },
      },
    },
    '/api/clinician/cases/{id}/photo': {
      get: {
        summary: 'Retrieve a confirmed photo for authenticated review',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '200': {
            description: 'Decrypted image with private no-store caching.',
          },
          '404': { description: 'No confirmed photo is available.' },
        },
      },
      '/api/clinician/cases/{id}/signed-report-link': {
        get: {
          summary: 'Create a fresh short-lived link to the signed case report',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/SessionId' }],
          responses: {
            '200': { description: 'Expiring signed PDF link.' },
            '404': { description: 'No signed report is available.' },
          },
        },
      },
    },
    '/api/clinician/cases/{id}/photo-adjudication': {
      post: {
        summary: 'Record an RMP photo adjudication with required rationale',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '201': { description: 'Photo adjudication recorded and audited.' },
          '403': { description: 'RMP role is required.' },
        },
      },
    },
    '/api/clinician/cases/{id}/sign': {
      post: {
        summary: 'Sign the final clinician decision and issue a signed report',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/SessionId' }],
        responses: {
          '201': { description: 'Signed decision and expiring PDF link.' },
          '409': { description: 'Case is not ready or already signed.' },
        },
      },
    },
    '/api/clinician/signed-reports/{decisionId}.pdf': {
      get: {
        summary: 'Download the final report via a short-lived signed link',
        parameters: [
          {
            name: 'decisionId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'expiresAt',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'date-time' },
          },
          {
            name: 'signature',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
          },
        ],
        responses: {
          '200': { description: 'Clinician-signed PDF.' },
          '403': { description: 'The signed link is invalid or expired.' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    parameters: {
      SessionId: {
        name: 'id',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
    },
  },
} as const;
