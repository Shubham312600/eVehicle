# eVehicle API

Fastify/TypeScript service for authorized Indian vehicle registration lookups. It authenticates app users with OIDC, requires explicit consent for each lookup, calls providers from the server, minimizes the response to display fields, and marks every result with source and mock metadata.

## Requirements

- Node.js 22.13 or newer
- PostgreSQL for production provider settings, consent audit, provider health, circuit-breaker state, and per-provider rate windows
- A trusted OIDC issuer for production users and administrators
- An authorized production account and credentials for at least one vehicle provider before enabling live lookups

## Local development

```powershell
Copy-Item .env.example .env
npm install
npm test
npm run build
npm run dev
```

Development uses in-memory settings and the fictional `XX00XX0000` sample. The example binds to loopback and development authentication is rejected in production. Do not use a real registration number with the development identity mode.

Open the interactive API page at `http://127.0.0.1:8080/docs`; the generated OpenAPI document is at `/docs/json`. A checked-in OpenAPI reference is [docs/openapi.yaml](docs/openapi.yaml).

## Production deployment

1. Create a PostgreSQL database with TLS enabled and a deployment secret store.
2. Build the service: `docker build -t evehicle-api:1.0.0 ./backend` from the repository root.
3. Supply the required environment values to the migration job and service. Never commit `.env` or provider credentials. Use a random `CONSENT_AUDIT_HMAC_KEY` with at least 32 bytes and keep it stable while its audit records are retained.
4. Run `npm run migrate` in the backend package before starting the service. The migration runner serializes concurrent migration jobs and records applied versions. For a container, run `node --env-file=/run/secrets/evehicle.env scripts/migrate.mjs` from `/app` with the same production database secret.
5. Start the service with `node dist/server.js` (or the Docker image). Production defaults to listening on `0.0.0.0` for container networking; development defaults to `127.0.0.1`. Configure the load balancer to terminate TLS and set `TRUST_PROXY` to only the exact proxy IPs/CIDRs that connect to the service.
6. Deploy the app with its public HTTPS API URL and OIDC issuer/client ID, and register `evehicle://` as an allowed redirect URI with the identity provider.
7. An administrator first inspects `GET /api/v1/providers/status`, then enables an approved provider using `POST /api/v1/admin/providers/configure`. Provider secrets are supplied through the backend secret environment, never through this endpoint.
8. Schedule `npm run prune` (for example, daily) using the same production database secret. It deletes expired consent events and old provider rate windows.
9. Run a real authorized lookup in the approved environment and check `GET /api/v1/health`. It reports `liveLookupVerified: true` only after an enabled, configured, non-mock provider has returned a matching vehicle record. A successful no-record response does not count as a verified record lookup.

Production rejects development authentication, non-HTTPS OIDC issuer/JWKS URLs, mock provider configuration and StampMitra `sk_test_` keys. It requires `DATABASE_URL`, a consent HMAC key of at least 32 bytes, and certificate-validated TLS for PostgreSQL. Provider configuration, rate windows, circuits, response counts, and records-found counts are stored in PostgreSQL so instances share runtime state. The API-wide Fastify request limit is process-local; set the per-instance limit with the expected instance count in mind or place a shared rate limiter at the gateway. Production defaults to binding `0.0.0.0` for container networking; local development defaults to `127.0.0.1`.

## Environment variables

Copy `.env.example` and provide:

| Variable | Production requirement |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | Defaults to `0.0.0.0` in production and `127.0.0.1` otherwise; set explicitly if needed |
| `AUTH_MODE` | `oidc` |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_JWKS_URL` | Trusted issuer, API audience and HTTPS JWKS URL |
| `ELIGIBILITY_CLAIM` | Issuer-controlled boolean claim that limits access to eligible, authorized adult accounts |
| `ADMIN_ROLE` | Issuer-controlled role, default `evehicle_admin` |
| `PROVIDER_SETTINGS_STORE` | `postgres` |
| `DATABASE_URL` | TLS PostgreSQL connection string |
| `CONSENT_AUDIT_HMAC_KEY` | Random secret of at least 32 bytes; stable for retained audit records, rotate only with a planned migration |
| `CONSENT_AUDIT_RETENTION_DAYS` | Audit retention, default 365 days; production range 30–3650 days |
| `MOCK_PROVIDER_ENABLED` | `false` |
| `STAMP_MITRA_API_KEY` | Approved production key with `verification.rc.read`; never a sandbox key |
| `HYPERVERGE_APP_ID`, `HYPERVERGE_APP_KEY` | Optional credentials supplied by HyperVerge after onboarding |
| `TRUST_PROXY` | Comma-separated trusted proxy IPs/CIDRs, or empty when no proxy is used |
| `CORS_ORIGINS` | Exact browser origins if a web admin client is deployed; native apps do not need browser CORS |

At least one live provider must be configured before production lookup can be enabled. A configured credential alone does not establish provider approval, lawful purpose, user consent, or successful live operation.

## API and administration

- `POST /api/v1/vehicle/lookup`: requires a valid OIDC token with `vehicle_lookup_eligible: true`, `consent.granted: true`, notice version `vehicle-lookup-v1`, and relationship `owner` or `authorized`.
- `POST /api/v1/consent/withdraw`: records a withdrawal event for the signed-in identity.
- `DELETE /api/v1/consent-audit/me`: hard-deletes consent audit events belonging to the signed-in identity; caller-supplied user references are not accepted.
- `GET /api/v1/health`: reports service health, configured-live-provider status, and whether a non-mock provider has ever returned a matching record in the shared runtime store.
- `GET /api/v1/health/live`: process liveness only.
- `GET /api/v1/providers/status`: requires `ADMIN_ROLE`; returns runtime settings and health, never credentials.
- `POST /api/v1/admin/providers/configure`: requires `ADMIN_ROLE`; atomically updates all provider priorities, enablement, timeouts, rate limits and fallback settings in the configured store. This takes effect on the next lookup, without an app update.

Provider timeout fallback is off by default because a timeout can occur after a paid provider completed a lookup. Enable it only after the business accepts possible duplicate charges. Provider API rate-limit fallback is a separate administrator setting. Invalid input, not-found, and provider authentication errors do not fall back.

The backend logs request IDs and error codes, not registration numbers or provider response bodies. It discards owner identity/contact fields and does not persist lookup responses. Consent audit records contain only a keyed HMAC user reference, notice version, status, server timestamp, and expiry; they never contain a registration number or provider payload. The default retention is 365 days, configurable from 30 to 3650 days in production. The pruning job deletes expired rows, and an authenticated user can delete their own rows earlier. Keep the HMAC key stable through the retention period or plan a controlled re-key migration; do not put it in app configuration.

## Android release build

Configure the app's public `EXPO_PUBLIC_*` values, install packages, then run `npx expo prebuild --platform android` and `npx expo run:android --variant release` (or use Gradle `assembleRelease`). Configure the OIDC redirect scheme and allowlist in the IdP. Android distribution requires an organization-controlled signing key; do not store a private key in GitHub or this repository. A successful compile is not a live-data verification.
