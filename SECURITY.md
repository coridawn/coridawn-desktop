# Security Policy

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately to **security@coridawn.com** (or to the repository maintainers via private advisory on GitHub) rather than opening a public issue.

- Do not commit secrets, database connection strings, OAuth client secrets, or statutory API credentials.
- Statutory live transmission flags (`PROD_ENABLED`, `EINVOICE_LIVE`, `EWAYBILL_LIVE`, `GST_FILING_LIVE`) remain disabled (`false` / `OFF`) until formal CA/CMA sign-off.
