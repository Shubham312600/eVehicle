# eVehicle API

Fastify/TypeScript service for authorized Indian vehicle registration lookups. It authenticates app users with OIDC, requires explicit consent for each lookup, calls providers from the server, minimizes the response to display fields, and marks every result with source and mock metadata.

## Requirements

- Node.js 22.13 or newer
- PostgreSQL for production provider settings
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

Development uses in-memory settings and the fictional `XX00XX0000` sample. Development authentication is local-only; it is rejected in production. Do not use a real registration number with the development identity mode.

Open the interactive API page at `http://127.0.0.1:8080/docs`; the generated OpenAPI document is at `/docs/json`. A checked-in OpenAPI reference is [docs/openapi.yaml](docs/openapi.yaml).

## Production deployment

1. Create a PostgreSQL database with TLS enabled and a deployment secret store.
2. Build the service: `docker build -t evehicle-api:1.0.0 ./backend` from the repository root.
3. Supply the required environment values to the migration job and service. Never commit `.env` or provider credentials.
4. Run `npm run migrate` in the backend package before starting the service. For a container, run `node --env-file=/run/secrets/evehicle.env scripts/migrate.mjs` from `/app` with the same production database secret.
5. Start the service with `node dist/server.js` (or the Docker image). Configure the load balancer to terminate TLS and set `TRUST_PROXY` to only the exact proxy IPs/CIDRs that connect to the service.
6. Deploy the app with its public HTTPS API URL and OIDC issuer/client ID, and register `evehicle://` as an allowed redirect URI with the identity provider.
7. An administrator first inspects `GET /api/v1/providers/status`, then enables an approved provider using `POST /api/v1/admin/providers/configure`. Provider secrets are supplied through the backend secret environment, never through this endpoint.
8. Run a real authorized lookup in the approved environment and check `GET /api/v1/health`. It reports `liveLookupVerified: true` only after an enabled, configured, non-mock provider has successfully returned a record.

Production rejects development authentication, non-HTTPS OIDC issuer/JWKS URLs, mock provider configuration and StampMitra `sk_test_` keys. `DATABASE_URL` is required and the backend enforces certificate-validated TLS for PostgreSQL in production. Use one backend instance unless you add shared rate-limit/circuit-breaker state; the current provider rate windows, circuits and success counters are in-memory per process.

## Environment variables

Copy `.env.example` and provide:

| Variable | Production requirement |
| --- | --- |
| `NODE_ENV` | `production` |
| `AUTH_MODE` | `oidc` |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_JWKS_URL` | Trusted issuer, API audience and HTTPS JWKS URL |
| `ELIGIBILITY_CLAIM` | Issuer-controlled boolean claim that limits access to eligible, authorized adult accounts |
| `ADMIN_ROLE` | Issuer-controlled role, default `evehicle_admin` |
| `PROVIDER_SETTINGS_STORE` | `postgres` |
| `DATABASE_URL` | TLS PostgreSQL connection string |
| `MOCK_PROVIDER_ENABLED` | `false` |
| `STAMP_MITRA_API_KEY` | Approved production key with `verification.rc.read`; never a sandbox key |
| `HYPERVERGE_APP_ID`, `HYPERVERGE_APP_KEY` | Optional credentials supplied by HyperVerge after onboarding |
| `TRUST_PROXY` | Comma-separated trusted proxy IPs/CIDRs, or empty when no proxy is used |
| `CORS_ORIGINS` | Exact browser origins if a web admin client is deployed; native apps do not need browser CORS |

At least one live provider must be configured before production lookup can be enabled. A configured credential alone does not establish provider approval, lawful purpose, user consent, or successful live operation.

## API and administration

- `POST /api/v1/vehicle/lookup`: requires a valid OIDC token with `vehicle_lookup_eligible: true`, `consent.granted: true`, notice version `vehicle-lookup-v1`, and relationship `owner` or `authorized`.
- `GET /api/v1/health`: reports service health, configured-live-provider status, and whether any live lookup has succeeded since this process started.
- `GET /api/v1/health/live`: process liveness only.
- `GET /api/v1/providers/status`: requires `ADMIN_ROLE`; returns runtime settings and health, never credentials.
- `POST /api/v1/admin/providers/configure`: requires `ADMIN_ROLE`; atomically updates all provider priorities, enablement, timeouts, rate limits and fallback settings in the configured store. This takes effect on the next lookup, without an app update.

Provider timeout fallback is off by default because a timeout can occur after a paid provider completed a lookup. Enable it only after the business accepts possible duplicate charges. Provider API rate-limit fallback is a separate administrator setting. Invalid input, not-found, and provider authentication errors do not fall back.

The backend logs request IDs and error codes, not registration numbers or provider response bodies. It discards owner identity/contact fields and does not persist lookup responses or consent records. The consent event is enforced for that request, not retained as an audit record; production policy/legal review may require adding a separately designed consent ledger before launch.

## Android release build

Configure the app's public `EXPO_PUBLIC_*` values, install packages, then run `npx expo prebuild --platform android` and `npx expo run:android --variant release` (or use Gradle `assembleRelease`). Configure the OIDC redirect scheme and allowlist in the IdP. Android distribution requires an organization-controlled signing key; do not store a private key in GitHub or this repository. A successful compile is not a live-data verification.
