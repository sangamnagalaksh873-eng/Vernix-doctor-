# Deployment and Operations

## Prototype warning

This repository is a local/demo prototype, not a clinically validated or
production-ready healthcare service. Do not enter real patient information.
The triage rules and device values are illustrative; OTP and OIDC are mocked in
development. A clinical, privacy, security, and regulatory review is required
before any real-world use.

## Local development

Requirements: Node.js 20.10+, pnpm 9, and Chromium for browser tests.

1. Copy `.env.example` to `apps/api/.env`.
2. Replace every placeholder with unique, high-entropy values. Generate
   32-byte hexadecimal keys for `JWT_SECRET`, `PHOTO_ENCRYPTION_KEY`, and
   `REPORT_SIGNING_KEY`:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Install and initialize the workspace:

   ```powershell
   pnpm install
   pnpm --filter @vinexa/api db:push
   pnpm --filter @vinexa/api db:seed
   pnpm dev
   ```

4. Open <http://localhost:5173>. API health is available at
   <http://localhost:3000/api/health>.

The local seed creates a synthetic patient, Karthik R. (32M), and the demo RMP,
Dr. Vinod Kumar Pentakota. Use the configured `DEMO_RMP_PASSWORD` and OTP shown
by the development login page. The seed refuses to run when `NODE_ENV` is
`production`; do not use its test accounts or demo credentials in production.

## Docker Compose demo

Docker Compose is configured to run the web app, API, and a `db` volume
initializer:

```powershell
Copy-Item .env.example .env
# Replace all secret/password placeholders and confirm CORS_ORIGINS includes
# http://localhost:8080 and http://127.0.0.1:8080.
docker compose up --build -d
docker compose exec api pnpm --filter @vinexa/api db:seed
```

Open <http://localhost:8080>. The API health check is proxied at
<http://localhost:8080/api/health>. `db` is not a database server: SQLite is an
embedded database, and its database file lives at `/data/vinexa.db` in the
named `sqlite_data` volume mounted by the API. The initializer grants the
container's non-root API user access to that volume. No separate database port
is exposed.

The Compose file defaults to `NODE_ENV=development` so demo OTP works. This is
for isolated demonstrations only. Production mode deliberately disables mock
OIDC and refuses login while a real OTP delivery provider is not configured.
Do not expose this Compose stack to the public internet. Place a properly
configured TLS-terminating reverse proxy in front of it for controlled demos.

The API container applies the current Prisma schema with `prisma db push` at
startup. Back up the SQLite volume before updates. The prototype does not
implement automated backups, point-in-time recovery, encryption of the SQLite
database file, or a tested restore workflow. Confirm application and audit-chain
integrity after any manual restore.

## Configuration and secrets

- Keep `.env`, `apps/api/.env`, generated databases, and signing/encryption
  keys out of source control.
- Use distinct, randomly generated secrets per environment and rotate them
  through an approved operational process.
- Photo encryption uses AES-256-GCM. This does not encrypt other SQLite fields
  or replace disk/volume encryption and key management.
- Report links and signatures use process/configured HMAC material; outstanding
  expiring links are not durable across API restarts.
- Configure `CORS_ORIGINS` with exact trusted origins only.
- Do not seed demo identities or synthetic clinical examples in a production
  environment.

## Verification commands

```powershell
pnpm build
pnpm test
pnpm lint
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright recreates and seeds an isolated `apps/api/e2e.db` SQLite database
for every run. The browser tests clean up their generated sessions. Stop local
development servers before running the suite; the e2e web server requires
ports 3000 and 5173 to be available.

Docker image and Compose validation should be run on the deployment host with
`docker compose config` and `docker compose up --build`. This Windows
development workspace does not assume Docker is installed.
