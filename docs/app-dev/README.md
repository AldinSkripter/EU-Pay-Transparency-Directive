> **30 December 2026 · [Current Flutter checklist](00-FLUTTER-PLAN.md)** takes precedence over older release notes. German issuer market only, DE/EN UI. Use the web API as a reference. For native login and supported operations start with [MOBILE-CONTRACT.md](MOBILE-CONTRACT.md).

> Current invoice contract: [INVOICE-SYSTEM.md](INVOICE-SYSTEM.md) (v3, 15 November 2026). Read this first; it supersedes earlier narrower invoice scope below.

# Equitensa — APP DEV handoff

Prepared 15 November 2026. Intended clients: Flutter iOS and Android, one application with Pay and Finance modules.

## Pay team and billing additions, 29 December 2026

These are web-session endpoints. Mobile authentication and device integration still need separate testing. The route inventory lists the additional endpoints beyond the core OpenAPI subset.

* Use GET `/api/pay-office/spaces` on the signed-in account. Each client contains a company and role. Send `X-Pay-Company` with that company's UUID on every delegated Pay request, including uploads and downloads. Keep caches separate per company and discard them on switching or 403. Never retry a failed delegated mutation without the header. The personal account, Finance and payment actions stay outside delegated workspaces.
* GET `/api/pay-office/team` returns the plan, limit (null for unlimited) and members. The owner occupies one seat. Prepare has 1, Growth 5 and Scale unlimited. POST with email and role grants or replaces access for a verified user. POST with remove set to a member UUID revokes it. Roles are hr, admin (team management), reader (only GET `/api/reports/pdf?audience=workers&prepared=true&year=2026` or another report format), entity (requires a Scale managing account) and partner (HR access). Each participating client grants a seat under Growth or Scale. Client billing stays separate.
* GET `/api/pay-office/simulation?year=2026` is for Growth and Scale. Calculate scenarios locally with annual gross raises in cents. Compare absolute hourly and annual mean gaps before display rounding. Do not write scenario results into payroll or approvals.
* POST `/api/pay-office/partner` with client UUID, month YYYY-MM, commission and discount in integer euro cents. A second entry replaces that client/month. GET spaces returns entries. This private ledger does not initiate transfers or change invoices.
* GET `/api/billing` exposes invoiceAvailable and, while awaiting payment, invoiceUrl where available. For invoice checkout include invoice with name, street, city, postal and vat alongside the existing plan, interval, accepted and contractVersion. The account determines the country. Open the hosted URL. Only a verified server-side payment event enables paid features. Sandbox confirmation is for local testing.
* POST `/api/pay-office/avv` with client using the same address fields to preview text and hash. Present the exact text. Only after explicit consent repeat with client, hash and accept set to true. GET returns history with the accepted text and evidence. A 409 requires a new preview. A 503 indicates missing country text.

**Team entry point:** read [START-HERE-FLUTTER](START-HERE-FLUTTER.md) first, followed by the current [package and parity matrix](PACKAGES-AND-PARITY.md). This handoff includes the Rechnungen 7.99 EUR package, server-enforced demo feature restrictions and invoice delivery APIs added on 15 November.

## What is ready today

- Existing web backend: Express, JSON API under `/api`, company-scoped storage; PostgreSQL outside local demo.
- Shared company identity, Pay workflows, Finance development endpoints, PDF and file downloads.
- Registration is DE only. The authenticated company determines jurisdiction. Device language must not change it.
- `openapi.json` documents the **core development integration**, not a complete production mobile contract. `routes.json` inventories other routes for follow-up. Neither introduces new endpoints.
- `smoke.mjs` exercises a disposable local demo using its own cookie, without changing a browser session.

## What is NOT ready

Mobile access requires EQUITENSA_MOBILE=1. Plesk sets this on first deployment or upgrade if absent.
After deploying the Git files, run `bash /var/www/vhosts/equitensa.de/equitensa-app/deploy/plesk.sh --enable-mobile` once to also override an existing off setting.
Future runs without arguments retain the setting. Use `--disable-mobile` for an explicit opt-out.
The deployment checks the HTTPS consent script and expects 401 AUTH_REQUIRED without credentials.
See MOBILE-CONTRACT.md for device testing.

Finance requires a secure PostgreSQL release with FINANCE_RELEASE=enabled outside demo.

## Start tomorrow

1. Backend team starts the repository with Node 22.12+ and `npm run dev`. It binds to localhost in demo mode.
2. Run `node docs/app-dev/smoke.mjs` against localhost. It creates synthetic sessions for DE, AT and SI, checks company context, Finance state and Pay analysis, and logs out each session. This is a connectivity check, not a cross-company security audit.
3. Import `openapi.json` into the team's API viewer/client. Base URL: `http://localhost:3000/api` for desktop tooling only.
4. Flutter team may develop screens using fixtures/mocks. Real device testing needs an agreed HTTPS staging environment. No staging URL or reusable credentials have been provisioned. Android emulator localhost is not the development PC; do not expose the demo server publicly as a workaround.
5. Agree identity provider and mobile callback identifiers before implementing authentication. Follow `MOBILE-CONTRACT.md`.

## Shared ownership

Backend owns authentication, company membership, module access, tax/Pay calculations, numbering, PDF generation and persisted data. Flutter owns screens, navigation, validated input collection, camera/file picking and download/share UX. Both teams agree request schemas and error handling before changing them.

Use integer cents for returned money and decimal strings for entered unit prices/quantities. Never recompute authoritative invoice totals on the phone. Dates use `YYYY-MM-DD`; timestamps use ISO 8601. Countries are `DE`, `AT`, `SI`; currency is EUR for current Finance flows.

## Concurrent editing and retries

Finance mutations require the latest `state.revision`. Responses return `{state,result}`; replace local state with the returned state. A `409 FINANCE_VERSION_CONFLICT` requires reloading and presenting a conflict, not silently overwriting edits. General idempotency keys are not implemented. On a timeout, reconcile with the server before retrying creates or payments. Issuance has a stable request-key flow documented in [FINANCE-DELIVERY](FINANCE-DELIVERY.md); do not generate a new key blindly. Issued document snapshots must not be edited.

## Design handoff

Equitensa violet `#7451f8`, primary text `#30223f`, muted text `#6d5b7d`, background `#f7f5fb`, borders `#e4dbea`. Use the shared chart mark, clear PAY/FINANCE identity, same company switch and account area. Mobile controls should be adapted to touch, not copied at desktop pixel sizes. Invoice appearance is customer-controlled and must not inherit dashboard theme overrides.

All screens need loading, empty, error, permission-denied and offline states. Display unavailable capabilities honestly. Do not put real payroll data into mocks, analytics, logs or crash reports.

## Suggested first delivery

Login and company context; module access; overview; customer list; draft invoice create/read; PDF download/share; company logo; Pay report status and download. Camera uploads may follow. Offline writes, background synchronization, subscriptions sold inside the app and push notifications require separate specifications and store-policy review before release.

## Acceptance before production

- OAuth/PKCE tested on real iOS/Android devices, including logout and revoked sessions.
- Cross-company access tests and independent module entitlements enforced by the server.
- DE/AT/SI restrictions surfaced from capabilities, consistent PDF/totals across web/mobile.
- Conflict/timeout handling verified; no duplicate charges, payments or documents.
- Verified universal/app links, HTTPS staging, privacy declarations, release signing and store submissions owned by named team members.
- Existing Finance production gate stays closed until its release requirements are met.

Sources: [Flutter architecture](https://docs.flutter.dev/app-architecture/guide), [OAuth for native apps](https://www.rfc-editor.org/rfc/rfc8252.html).
