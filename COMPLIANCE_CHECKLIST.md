# DPDP Act 2023 Feature Mapping (Prototype)

This is an engineering checklist, not legal advice, a compliance attestation,
or a claim that the prototype satisfies the Digital Personal Data Protection
Act, 2023 or its rules. A qualified privacy/legal reviewer must assess the
actual deployment, notices, purposes, lawful basis, roles, retention, vendors,
security controls, and applicable commencement/rules before use with personal
data.

| Topic                         | Prototype feature                                                                                                                                            | Status and remaining work                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notice and purpose            | Plain-language kiosk notice describes the checkup and decision-support purpose.                                                                              | Partial: have counsel review notice wording, purposes, data-fiduciary identity, contact details, retention, recipients, and applicable legal basis.                               |
| Consent                       | Separate clinical-data and rash-photo checkboxes; both are required. Version/time and consent event are recorded.                                            | Partial: verify notice-to-consent mapping, withdrawal after consent, and lawful processing requirements with counsel.                                                             |
| Data minimization             | Kiosk stores transcript, extracted symptoms, optional confirmed photo, readings, consent, triage, and report data needed by this demo.                       | Partial: no formal field-level minimization assessment or production data inventory.                                                                                              |
| Accuracy and provenance       | Patient-confirmed symptom statuses are Confirmed/Denied/Unknown; device records include raw and normalized values, source, timestamp, and validation status. | Partial: seeded/simulated data and rule outputs are not clinical evidence; production source validation is needed.                                                                |
| Access control                | Protected clinician/admin APIs use JWT role checks; only RMP accounts can adjudicate and sign. Login attempts are audited.                                   | Partial: mock OTP/OIDC only in development; no production identity provider, account lifecycle, or independent access-control audit.                                              |
| Safeguards                    | Confirmed photos use AES-256-GCM; API uses Helmet, input validation, rate limiting, and hash-chained audit events.                                           | Partial: SQLite data other than photos is not application-encrypted; key storage/rotation, TLS, backups, monitoring, incident response, and penetration testing are not supplied. |
| Retention and deletion        | Completion, cancellation, consent decline, and timeout call cleanup; server session rows and kiosk-local state are deleted when cleanup succeeds.            | Partial: no configurable retention schedule or deletion verification job. Append-only audit records may retain consent metadata and session references.                           |
| Data-principal rights         | Consent can be declined before intake; privacy notice explains session reset.                                                                                | Missing: authenticated rights request, access/correction/export, post-consent withdrawal, grievance, and contact workflows.                                                       |
| Breach response               | No automated breach-management workflow.                                                                                                                     | Missing: incident detection, assessment, escalation, notification timelines, evidence preservation, and tested response procedures.                                               |
| Children and representatives  | No age/guardian workflow is implemented.                                                                                                                     | Missing: determine applicable obligations and implement age/guardian flows before handling children’s data.                                                                       |
| Processors and transfers      | No hosted external AI service is integrated; browser speech recognition may depend on the browser/vendor configuration.                                      | Partial: assess all hosting, browser speech, telemetry, and other processors and any transfer/access implications for the real deployment.                                        |
| Governance and accountability | Admin dashboard exposes operational metrics and audit verification; restore drill only checks current SQLite/audit integrity.                                | Partial: no designated privacy contact, formal policies, processor agreements, DPIA, retention register, or independent audit.                                                    |

## Release gate

- [ ] Legal/privacy review of notice, purposes, consent, rights, retention, and
      any applicable DPDP rules.
- [ ] Security review of identity, authorization, encryption/key management,
      network/TLS, logging, backups, and deletion.
- [ ] Clinical validation and regulatory assessment of triage, measurements,
      and every decision-support claim.
- [ ] Production identity, notification, monitoring, retention, rights-request,
      incident-response, and backup/restore workflows implemented and tested.
- [ ] Synthetic demo records and credentials removed from the production
      environment.
