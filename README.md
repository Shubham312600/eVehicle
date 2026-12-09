# eVehicle

An independently rebuilt React Native app and Node.js backend based on a static review of the supplied VehicleInfo Android package. The original package was not executed, its decompiled implementation was not copied into this repository, and this clean rebuild does not claim byte-for-byte equivalence.

## Current status

See the [implementation report](IMPLEMENTATION_REPORT.md) for the architecture, provider onboarding research, deployment steps, test results and remaining production requirements.

- The mobile app has account sign-in using OIDC authorization code with PKCE, secure token storage and refresh-token support. It requires the app owner’s OIDC issuer/client setup and a trusted issuer claim for lookup eligibility.
- The backend verifies OIDC access tokens and enforces the administrator role on provider status and configuration routes.
- StampMitra and HyperVerge provider adapters, provider priority/fallback, request timeouts, provider rate limits and a circuit breaker are implemented. Provider settings can be switched through the admin API and PostgreSQL without an Android app update.
- Mock and StampMitra sandbox responses carry mock source metadata. The Android production path blocks mock mode and mock responses; the backend refuses production mock configuration and StampMitra test keys.
- The only local mock registration is fictional `XX00XX0000`. Challan, payment, insurance, FASTag and other service screens remain previews and do not contact those services.
- **Live lookup is not verified.** Provider credentials, account approval, a deployed OIDC issuer/backend, and a real authorized lookup have not been supplied or tested. Do not describe this build as returning live vehicle data until that check succeeds.

## Mobile app

Install the pinned dependencies and run `npm start`. Run `npm run typecheck` for the mobile TypeScript check. The app uses Expo SDK 58 and React Native 0.88.

For a production Android build, configure these public build values before building:

```text
EXPO_PUBLIC_DATA_PROVIDER=backend
EXPO_PUBLIC_API_BASE_URL=https://your-api.example
EXPO_PUBLIC_OIDC_ISSUER=https://your-idp.example/...
EXPO_PUBLIC_OIDC_CLIENT_ID=your-public-native-client-id
```

The client ID and URLs are public configuration, not secrets. Never put provider keys in the app. See [backend deployment and Android build instructions](backend/README.md).

## Backend

The independent Fastify service is in [`backend/`](backend/README.md). It exposes the OpenAPI UI at `/docs` and the document at `/docs/json`. It never stores vehicle lookup responses; provider credentials are server-side environment secrets. Run backend tests from `backend/` with `npm test`, and build with `npm run build`.

Provider research, public pricing and onboarding requirements are in [`backend/docs/provider-comparison.md`](backend/docs/provider-comparison.md). API paths and request/response schemas are in [`backend/docs/openapi.yaml`](backend/docs/openapi.yaml).

## Remaining production requirements

1. A legally eligible adult or organization admin must configure an OIDC issuer, mobile public client, backend audience/JWKS, trusted eligibility claim, and administrator role.
2. The organization must obtain lawful authority and required owner consent for each lookup and complete provider onboarding. Provider test credentials are not live data credentials.
3. Deploy the backend and TLS-enabled PostgreSQL, run the migration, place provider keys in a secret store, and configure HTTPS/CORS and trusted proxy addresses.
4. Perform an authorized real lookup, confirm the returned source metadata, then sign and publish an Android release using the organization’s protected signing key.

See [provider comparison](backend/docs/provider-comparison.md) for public source links. The repository includes synthetic tests only; it contains no production keys or real owner data.
