# Vehicle RC provider comparison

Research checked on 9 December 2026 against the linked public documentation. This is an integration comparison, not legal advice or proof that any provider is approved for this app’s purpose.

## Summary

| Option | What the public docs establish | Public price | Access and limits | Assessment |
| --- | --- | --- | --- | --- |
| **StampMitra Vehicle RC** | `POST https://api-b2b.stampmitra.in/v1/verify/rc`; bearer or `x-api-key`; body `vehicleNumber`; key requires `verification.rc.read`. Response may include owner name/father name as well as vehicle fields. | Sandbox is free and uses synthetic data. Public pay-as-you-go price is ₹9 per completed RC check, excluding 18% GST. Business lists ₹999/month and ₹9/check. | Sandbox key can be created through its developer portal; production credentials and approval are separate. Public docs list 60 requests/minute and 100 calls per API per day for pay-as-you-go; verify the actual key limits. Use fixed server egress/IP allowlisting where required. | **Best first technical integration candidate** for a bounded sandbox/POC because endpoint, auth, scope, sample response, errors and price are documented. Production suitability still depends on approval, exact use case, lawful basis, consent, contracts and data handling. It is a private provider, not a government API. |
| **HyperVerge RC Advanced** | `POST https://ind-engine.thomas.hyperverge.co/v1/verifyRCAdvance`; `appId`, `appKey` and unique `transactionId` headers; JSON body `{ "reg_no": "..." }`. Docs show a detailed RC response that can include direct identifiers and contact/financial information. Adapter retains only a limited field allowlist. | No public RC price was found in the reviewed documentation; request a written quote and production limits. | Credentials and product access must be obtained from HyperVerge. Confirm whether the selected product has a sandbox, permitted use case, response fields, retention, throughput, and applicable contract. | Keep as an alternate only after written provider confirmation. Review the minimum-data mapping carefully because the documented Advanced response is much broader than the app UI needs. |
| **MoRTH National Transport Repository (NTR)** | Official data-sharing policy covers Vahan, Sarathi, eChallan and related repositories. Private-sector access is subject to MoRTH approval and data-principal consent; PII access requires an Aadhaar-authenticated OTP consent flow. Citizen access is limited to select non-sensitive fields, mobile OTP and a daily access cap. | No public commercial tariff/API credential process was identified in the reviewed policy. | Organization-level approval, purpose, consent process and relevant state approvals may be required. | Authoritative government route in principle, but not an open anonymous registration-number endpoint. Do not scrape Parivahan or automate consumer OTP flows as a substitute. |
| **API Setu / DigiLocker transport collection** | API Setu’s official transport collection lists MoRTH items including “Registration of Vehicles” and indicates DigiLocker as provider, with a sandbox entry. | No public price established from the collection page. | This appears as an API Setu/DigiLocker integration route; obtain the API-specific contract, subscription, end-user authorization, scope and production onboarding details. | Investigate for an owner-authorized, user-present document/consent flow. Do not assume it offers arbitrary third-party RC lookup by plate number. |

## Recommendation and onboarding

Use StampMitra first for a **technical sandbox integration only**, after an adult or organization administrator completes its account setup. Public docs say the sandbox returns mock data and does not debit the wallet. Treat every sandbox result as mock in the app. A sandbox key prefix is documented as `sk_test_`; production prefix is `sk_live_`. The backend rejects `sk_test_` credentials in production and marks sandbox results with `dataSource: stampmitra_sandbox` and `isMock: true`.

Before enabling production with StampMitra:

1. An eligible adult/organization representative must create and control the account, describe the actual app use case accurately and obtain any required production review/approval.
2. Read and accept the current Developer Terms, Verification Service Terms, privacy/DPA and acceptable-use policy. The provider requires the developer to have lawful authority and obtain required permissions, notices, consent or other basis for each verification.
3. Obtain a production credential with the least-privilege `verification.rc.read` scope, keep it in a server-side secret store, and configure stable backend egress/IP restrictions if the account requires them.
4. Confirm the plan’s request/day limits, charge rules, retention and data-processing terms. Public pricing says a completed positive or valid negative verification is billable; sandbox is synthetic and free.
5. Use a lawful, owner-authorized test record only after production access is approved. Do not use a random person’s registration number to prove the integration.

For HyperVerge, request written production onboarding details and price from the vendor; no public price was identified. Keep its credentials server-side, and confirm test-versus-production behavior before enabling it.

## Findings from the supplied APK

Static inspection found a React Native/Hermes client, server-driven feature page schemas, and backend routes, but did not identify a public general RC provider contract that the rebuilt app is authorized to call. A separate APK route uses vehicle-number data for a vehicle-service flow and should not be treated as proof of the main RC lookup provider. No APK credentials or extracted auth values are copied into this repository. The configured adapters here use the current providers’ public docs, not those APK secrets.

## Primary sources

- [StampMitra RC endpoint and integration guide](https://developer.stampmitra.in/guides/vehicle-rc-verification-api)
- [StampMitra verification API reference](https://developer.stampmitra.in/docs/verification)
- [StampMitra public pricing](https://developer.stampmitra.in/pricing)
- [StampMitra verification service terms](https://developer.stampmitra.in/legal/verification-e-stamp-e-sign-service-terms)
- [StampMitra developer onboarding policy](https://developer.stampmitra.in/legal/developer-onboarding-verification-policy)
- [HyperVerge RC Advanced API documentation](https://docs.internal.hyperverge.co/modules-and-apis/india/apis/RC%20APIs/rc_advanced_api/)
- [API Setu MoRTH transport collection](https://directory.apisetu.gov.in/api-collection/transport)
- [MoRTH National Transport Repository data-sharing policy (2025)](https://www.morth.gov.in/sites/default/files/circulars_document/Data-Sharing-policy-20082025-merged.pdf)
- [VehicleInfo privacy policy](https://vehicleinfo.app/privacy-policy)
- [VehicleInfo terms of use](https://vehicleinfo.app/term-of-use)

Public docs and prices can change. Recheck them and obtain qualified compliance advice before production onboarding.
