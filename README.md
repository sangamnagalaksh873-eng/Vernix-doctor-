# VINEXA Health ATM

Monorepo scaffold for the VINEXA multilingual patient kiosk, clinician portal,
and operations dashboard.

## Requirements

- Node.js 20.10+
- pnpm 9+

## Setup

On Windows, install Node.js 20 with:

```powershell
winget install --id OpenJS.NodeJS.20 --exact
npm install --global pnpm@9.15.0
```

Then install workspace dependencies and start the apps:

```powershell
Copy-Item .env.example apps/api/.env
# Replace all placeholder secrets and demo passwords in apps/api/.env.
pnpm install
pnpm --filter @vinexa/api db:push
pnpm --filter @vinexa/api db:seed
pnpm dev
```

Generate separate 32-byte hexadecimal values for `JWT_SECRET`,
`PHOTO_ENCRYPTION_KEY`, and `REPORT_SIGNING_KEY` with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The web app is available at <http://localhost:5173>. The API health check is at
<http://localhost:3000/api/health>.

## Scripts

- `pnpm dev` — run the web app and API in watch mode
- `pnpm build` — build all workspace packages
- `pnpm test` — run workspace tests
- `pnpm lint` — lint the workspace

## Routes

The web app has route coverage for all 16 screens. The implemented kiosk
journey includes Welcome, Consent, Symptom Intake, Rash Camera, Safety Triage,
Guided Tests, Health Summary, and Session Closure:

- Kiosk: `/kiosk/welcome`, `/consent`, `/intake`, `/camera`, `/triage`,
  `/tests`, `/report`, `/closure`, `/fallback`
- Clinician: `/rmp/login`, `/rmp/queue`, `/rmp/case/:id`, `/rmp/source/:id`,
  `/rmp/photo/:id`, `/rmp/sign/:id`
- Admin: `/admin`

The shared UI components and English, Telugu, Hindi, Tamil, and Kannada Welcome
and Consent translations can be previewed at `/dev/components`.

The clinician portal has protected password/OTP and development mock-SSO
sign-in, a priority-sorted queue with search/filter/pagination and 30-second
refresh, case review, source/provenance, photo adjudication, and decision
sign-off. Only RMP accounts can adjudicate photos or sign cases. Final reports
are SHA-256 hashed, HMAC-signed with `REPORT_SIGNING_KEY`, and offered through
ten-minute expiring PDF links and QR codes. The prototype does not retain raw
audio, so provenance includes confirmed transcript text and timestamps rather
than audio playback.

The Welcome screen creates a demo session through `POST /api/sessions`. Consent
is submitted to `POST /api/sessions/:id/consent`; patient routes are blocked
until both consent flags are confirmed. Session data, including confirmed
photos, is persisted in SQLite. Confirmed photos are encrypted at rest with
AES-256-GCM. Consent, intake, photo, triage, device, report, and login events are
recorded in a hash-chained audit log. The audit verification endpoint requires
an ADMIN access token.

Symptom Intake uses the browser Web Speech API when available, with a typing
and demo-transcript fallback. Confirmed timestamped turns are sent to
`POST /api/sessions/:id/intake/extract`; its deterministic keyword extractor
has starter keyword coverage for English, Telugu, Hindi, Tamil, and Kannada. It
keeps unmentioned facts as `Unknown`.

The rash camera requests permission only while its route is mounted, stops
media tracks on exit, and uploads an image only after confirmation. Client-side
brightness and blur checks are quality checks only, not medical image analysis.
An unusable or unavailable image can be deferred; no AI category is fabricated.

The versioned `rules-v1.2.json` ruleset is explicitly marked
`UNVALIDATED_DEMO`. Patients must answer five red-flag questions explicitly;
unknown answers and conflicts with reported symptoms require review, while
red-flag matches stop guided tests and direct users to emergency help. A
"passed" result is only a demo keyword result, not a medical clearance.
Simulated readings and reference ranges are illustrative, not clinical
thresholds. Manual RBS/Hb entries retain their MANUAL source and staff ID.

The patient report has four sections and is generated as a server PDF. Its QR
link is HMAC-signed and expires after five minutes; the signing key is
process-memory-only, so links stop working after an API restart. Session closure
clears browser storage, IndexedDB databases (where browser enumeration is
supported), caches, media tracks, the in-memory store, and the API session.
A ten-minute session timer routes to the same cleanup flow; inactivity-based
timer resets are not implemented.

The development seed creates synthetic patient Karthik R. (32M), demo RMP
Dr. Vinod Kumar Pentakota (`dr.vinod.kumar@example.test`, council registration
`VINEXA-DEMO-RMP-001`), and an ADMIN account
(`vinexa.admin@example.test`). Set distinct, non-placeholder
`DEMO_RMP_PASSWORD` and `DEMO_ADMIN_PASSWORD` values of at least 16 characters
before running `db:seed`. The seed refuses to run in production. Development
password login returns a mock OTP; production OTP delivery and external OIDC
integration are not configured.
The seeded RMP can sign in with either its registration number or email and
the configured `DEMO_RMP_PASSWORD`. Sign in to `/rmp/login` with the seeded
ADMIN account to open the role-protected `/admin` operations dashboard.

The admin dashboard polls `/api/admin/metrics` every 10 seconds. API latency
samples are process-local, bounded, and reset when the API restarts; STT and
image-model integrations without measurements are shown as not measured.
Device cards report simulator use or missing browser-camera telemetry, and do
not claim hardware readiness or calibration. Audit exports include event
metadata and hash-chain verification status, not event payloads. The manual
restore drill is ADMIN-only and non-destructive: it checks SQLite integrity and
the audit chain, records the drill in the audit log, and explicitly reports
that a backup provider/restore target is not configured. It does not create or
restore a backup.

## Validation

- `pnpm test` runs focused symptom, triage, device validation, photo-quality,
  photo-encryption, audit-chain, and admin latency-metric tests.
- `pnpm test:e2e` runs Playwright Chromium coverage for the kiosk-to-RMP sign-off
  journey, red-flag escalation, unavailable-photo fallback, manual readings,
  consent decline, session timeout, session cleanup, and welcome accessibility.
  Install the browser once with `pnpm exec playwright install chromium`.

## Folder tree

```text
apps/
  api/                 Express API
  web/                 React + Vite web app
packages/
  shared/              Shared workspace exports
package.json
pnpm-workspace.yaml
tsconfig.base.json
```

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the Docker Compose demo and operating
limitations, [COMPLIANCE_CHECKLIST.md](./COMPLIANCE_CHECKLIST.md) for a
non-legal DPDP Act 2023 feature mapping, and
[SCREEN_CHECKLIST.md](./SCREEN_CHECKLIST.md) for the 16-screen comparison.
