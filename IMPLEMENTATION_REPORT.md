# eVehicle Backend Implementation Report

## Scope and project structure

The supplied project is an Expo-managed React Native application written in TypeScript, not a checked-in native Android/Gradle project. `App.tsx` owns the current screen flow, and the Home and Lookup screens call the existing `VehicleProvider` interface. The app uses a separate Fastify/TypeScript backend under `backend/`. The existing screens, navigation, mock preview, and app-level provider interface have been retained.

The repository describes the app as an independent reconstruction based on static review of a supplied VehicleInfo Android package. It does not contain the original APK or an REA analysis report, so this source tree cannot establish which reverse-engineering tool produced that review.

## Architecture

- **Mobile client:** OIDC authorization-code sign-in with PKCE; access and refresh tokens are stored using Expo SecureStore. Registration lookups go to the configured HTTPS backend. Provider credentials are not included in the app.
- **Authentication and authorization:** the backend verifies OIDC JWTs against the configured issuer, audience, and JWKS. An issuer-controlled eligibility claim gates vehicle lookup. Provider status and configuration routes require the configured administrator role.
- **Consent and validation:** lookup requests require consent, a versioned notice, and an `owner_or_authorized` relationship. Fastify JSON schemas reject unexpected fields; registration numbers are normalized and validated before provider calls.
- **Provider boundary:** each adapter owns its endpoint, credentials, request format, response parsing, source metadata, and provider error mapping. Adapters return a common nullable vehicle model and discard provider fields the app does not need.
- **Provider manager:** providers run sequentially in configured priority order. Timeout and rate-limit fallback are separate administrator settings and default off. Invalid input, definitive not-found results, and provider authentication failures do not fall back. Completed provider responses and records found are separate metrics; only a matching record from an enabled, configured, non-mock provider contributes to live lookup verification.
- **Consent audit:** each lookup grant and explicit withdrawal records only an HMAC-derived user reference, notice version, status, server timestamp, and expiry. No registration number, provider payload, IP address, or user-agent enters the ledger. Production requires a 32-byte-or-longer secret; the default retention is 365 days. Users can delete their own audit events, and expired events are removed by a scheduled prune command.
- **Persistence:** PostgreSQL stores administrator-managed provider configuration, consent audit events, provider circuit state, provider response and records-found counters, and atomic per-provider rate windows in production. Provider runtime state is shared across backend instances. Development uses in-memory stores. Lookup results are not persisted.
- **Operational safeguards:** structured errors include request IDs; request logs omit bodies and redact authorization headers. API and per-provider rate limits, timeouts, shared circuit breakers, health endpoints, Docker packaging, versioned migrations, a retention-prune command, and an OpenAPI document are included.

## API surface

- `POST /api/v1/vehicle/lookup` — authenticated, consented vehicle lookup.
- `POST /api/v1/consent/withdraw` — records consent withdrawal for the signed-in identity.
- `DELETE /api/v1/consent-audit/me` — deletes audit events belonging to the signed-in identity.
- `GET /api/v1/providers/status` — administrator-only provider settings and health; never returns credentials.
- `POST /api/v1/admin/providers/configure` — administrator-only provider enablement, priority, timeout, rate limit, and fallback settings.
- `GET /api/v1/health` — configured provider state and whether a non-mock provider has returned a matching vehicle record; counters are shared and persistent.
- `GET /api/v1/health/live` — process liveness.

`liveLookupVerified` uses a separate `recordsFound` statistic. A successful provider response that reports no vehicle is still a completed response, but it does not claim that a live vehicle record was returned. Production counters only advance for configured live adapters; mock and sandbox responses are excluded.

## Provider research and onboarding

Research was checked against the linked provider and government documentation on 9 December 2026. These sources describe possible integrations; they do not establish approval for this application or its use case.

| Provider or route | Integration information | Price and access status |
| --- | --- | --- |
| **StampMitra Vehicle RC** | `POST https://api-b2b.stampmitra.in/v1/verify/rc`; bearer or `x-api-key` authentication; JSON `vehicleNumber`; key scope `verification.rc.read`. The adapter keeps an allowlist of display fields and marks `sk_test_` responses as mock. | The public pay-as-you-go RC rate is ₹9 per successful check, excluding 18% GST. The public plan lists 60 requests/minute and 100 RC calls/day; Business lists ₹999/month, 300 requests/minute, and 500 calls/API/day. Sandbox uses synthetic data and is free. Production requires an approved application and production key. Confirm the account’s current limits and contract before enabling it. [RC guide](https://developer.stampmitra.in/guides/vehicle-rc-verification-api) · [pricing](https://developer.stampmitra.in/pricing) |
| **HyperVerge RC Advanced** | `POST https://ind-engine.thomas.hyperverge.co/v1/verifyRCAdvance`; `appId`, `appKey`, and unique `transactionId` headers; JSON `reg_no`. The adapter maps only the fields needed by the app. | No public RC price was found in the reviewed API material. Credentials and product access require vendor onboarding; obtain written pricing, limits, environment details, and approved-use terms before enabling. [RC Advanced API docs](https://docs.internal.hyperverge.co/modules-and-apis/india/apis/RC%20APIs/rc_advanced_api/) |
| **MoRTH National Transport Repository** | The 2025 policy covers VAHAN, SARATHI, eChallan, eDAR, and FASTag data. | Private-sector access is subject to MoRTH approval and data-principal consent. The policy describes Aadhaar-authenticated OTP consent for PII and limits access by data recipient and purpose. This is not an open anonymous plate-lookup API. [MoRTH policy](https://www.morth.gov.in/sites/default/files/circulars_document/Data-Sharing-policy-20082025-merged.pdf) |
| **API Setu / DigiLocker transport collection** | The official collection lists “Registration of Vehicles” and identifies DigiLocker as the provider. | The listing does not by itself establish an arbitrary third-party plate lookup. Obtain the API-specific subscription, user authorization flow, scope, and production terms. No adapter is enabled without those details. [Transport collection](https://directory.apisetu.gov.in/api-collection/transport) |

StampMitra and HyperVerge adapters are implemented. MoRTH and API Setu are documented onboarding routes, not active adapters; their access contracts and production credentials have not been established. No provider URL, credential, price, or response fixture is fabricated for those routes.

## Deployment and provider onboarding

1. A legally eligible adult or organization administrator establishes the OIDC issuer/client, issuer-controlled eligibility claim, administrator role, and backend audience/JWKS.
2. Deploy the backend behind TLS, configure exact trusted proxy addresses, and provide secrets through the deployment secret store. Set `NODE_ENV=production`, `AUTH_MODE=oidc`, `PROVIDER_SETTINGS_STORE=postgres`, `DATABASE_URL`, and `MOCK_PROVIDER_ENABLED=false`. Production binds to `0.0.0.0` by default for container networking; development binds to loopback.
3. Run the database migration. PostgreSQL uses certificate-validated TLS in production.
4. Complete the selected provider’s onboarding, lawful-purpose review, consent flow, and production approval. Store its credential only on the backend. An administrator can then inspect provider status and enable/sequence the approved adapter.
5. Configure the mobile app with its public HTTPS backend URL and OIDC issuer/client ID. These values are public; provider keys must remain server-side.
6. Run a real, authorized lookup in the approved environment and verify returned source metadata before claiming live integration. Release an Android build only with the organization’s protected signing key.

The deployment guide is in [backend/README.md](backend/README.md), the API reference is [backend/docs/openapi.yaml](backend/docs/openapi.yaml), and environment templates are [backend/.env.example](backend/.env.example) and [.env.example](.env.example).

## Automated verification

- Backend: **44 tests passed**, including OIDC signature checks, admin role enforcement, consent enforcement and audit deletion, fail-closed audit storage, production mock rejection, secret omission, API and provider rate limits, fallback, health metrics, shared circuit state across managers, and rejection of empty provider payloads as vehicle records.
- Backend TypeScript build: passed with a 208 MB Node heap setting because the container caps memory at 240 MB.
- Mobile TypeScript typecheck: passed.
- Android release build: GitHub Actions run [48280363314](https://github.com/Shubham312600/eVehicle/actions/runs/48280363314) built the corrected APK successfully from commit `d78238ff8b47c3f1e40d6c78462fa754cafc880f`. The 66,754,920-byte APK and SHA-256 file are attached to the [latest Android preview prerelease](https://github.com/Shubham312600/eVehicle/releases/tag/android-preview-d78238ff8b47). It uses the Android debug signing key and is not a production release. The earlier release crashed because the backend provider threw during module loading when the API URL was absent; the corrected build defers that setup error until lookup. No physical-device launch/logcat check has been run.
- PostgreSQL migration and multi-instance SQL behavior were not integration-tested: no PostgreSQL client/server or `DATABASE_URL` is available in this environment. Unit tests exercise the shared-state interface with two managers.
- `npm audit`: unavailable because the npm registry audit endpoint could not resolve (`EAI_AGAIN`), including on retry. Dependency advisory status is therefore not confirmed in this run.
- Provider fixtures are synthetic. No live provider request or real vehicle registration number was used.

## Remaining production limitations

- Live provider access, production credentials, provider approval, deployed OIDC settings, and a real authorized lookup remain unverified. `liveLookupVerified` is false until an enabled, configured, non-mock provider returns a real matching record.
- The API-wide Fastify request limit remains per-instance. Provider-specific rate windows and circuit state are shared through PostgreSQL; for horizontal deployments, set the API rate cap with instance count in mind or use a shared gateway limiter.
- A production-signed APK remains outstanding. The published preview uses the debug signing key and has no configured backend/OIDC service, so live vehicle lookup is unavailable. Build a production release only with the organization-controlled signing key and deployed configuration.
- Apply the new database migrations and verify them against the production PostgreSQL service before deployment.
- The npm advisory audit could not be completed because the registry DNS lookup failed.
- Challan, payments, insurance, FASTag, and the other service screens remain previews and do not contact those services.
