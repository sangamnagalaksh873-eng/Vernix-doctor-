# VINEXA 16-Screen Spec Checklist

Prototype coverage only. "Implemented" means a demo route/flow exists; it
does not imply clinical validation, regulatory clearance, or production
readiness.

| Screen | Spec                                | Status      | Notes                                                                                                 |
| ------ | ----------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| 1      | Welcome and language selection      | Implemented | Language, accessibility controls, site details, and checkup start.                                    |
| 2      | Privacy notice and explicit consent | Implemented | Both required consents are versioned and audited; decline cleans the session.                         |
| 3      | Voice symptom intake                | Implemented | Browser speech plus typing/demo fallback; patient can review statuses.                                |
| 4      | Rash camera capture                 | Implemented | Camera is route-scoped; preview is confirmed before encrypted upload.                                 |
| 5      | Safety triage and test plan         | Implemented | Explicit red-flag answers; demo ruleset is unvalidated and escalations lock tests.                    |
| 6      | Guided tests and validation         | Implemented | Device simulators and manual RBS/Hb entries; ranges are illustrative.                                 |
| 7      | Patient health summary              | Implemented | Four report sections, PDF, and expiring QR link.                                                      |
| 8      | Session closure                     | Implemented | Server/local cleanup and timeout path; notification delivery is not configured.                       |
| 9      | Unusable-photo / analyzer fallback  | Implemented | Defer photo category, defer tests, or record staff-attributed manual values.                          |
| 10     | RMP case review                     | Implemented | Symptoms, readings, triage, photo/AI state, report, and clinician actions.                            |
| 11     | Admin operations dashboard          | Implemented | Metrics, device status, audit exports, integrity, and non-destructive restore-readiness drill.        |
| 12     | RMP login                           | Implemented | Password plus development OTP and development-only mock OIDC.                                         |
| 13     | RMP queue                           | Implemented | Priority sorting, filters, search, pagination, and 30-second refresh.                                 |
| 14     | Source and provenance               | Implemented | Transcript turns, symptom states, raw/normalized readings, and audit evidence; no raw audio retained. |
| 15     | Photo adjudication                  | Implemented | RMP review actions and rationale; there is no AI image model in this prototype.                       |
| 16     | Decision and sign-off               | Implemented | RMP-only decision, optional prescription/referral, signed report hash, PDF, and QR.                   |

## Explicit prototype limitations

- No clinically validated triage rules, medical device integrations, or AI
  image interpretation.
- Demo readings and reference ranges are simulated and illustrative.
- Mock OTP/OIDC, process-local report links, and local SQLite are not production
  identity, persistence, or key-management infrastructure.
- No real RMP notification, prescription transmission, backup provider, or
  tested restore target is configured.
