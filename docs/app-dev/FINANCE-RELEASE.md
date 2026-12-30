# Equitensa Finance release handoff

The isolated demo cannot charge Stripe or issue live invoices. Keep FINANCE_RELEASE disabled until deployment prerequisites and acceptance checks are complete.

## Web and Flutter

1. Fetch GET /api/contracts/{DE|AT|SI} when company country changes. Display docs in full. An empty response means publication is incomplete. Clear previous acceptance when the version, company or signer changes.
2. Submit legalAccepted (boolean true), legalVersion (the returned version), signer, street, postal and city alongside the existing registration, Google account creation and checkout bodies. Existing Google account linking does not require re-registration. HTTP 409 LEGAL_ACCEPTANCE_REQUIRED requires a fresh review. The user must actively agree. GET /api/contract-profile supplies the signed-in user's saved address.
3. GET /api/pay-office/avv returns history. GET /api/pay-office/avv/{hash}/pdf downloads an accepted copy in the current company. Display the technical disclaimer at invoice and report generation.
4. POST /api/finance/checkout uses plan, paidSeats, interval, accepted and the legal fields. The demo uses /api/finance/demo-subscription with revision. Open the Stripe URL in the browser. Refresh GET /api/finance after return. Never grant access based on the redirect. needsSubscription indicates no active entitlement. Paid extra seats and plan changes are not enabled for live checkout.
5. Issued invoices retain API status issued. finalization.status is FINALIZED. Preserve finalized_at and hash. POST /api/finance/documents/{id}/reverse with revision, confirm true and kind storno or credit performs a full reversal once. Preserve all received payments. No refund is executed. Do not retry with a different revision without refreshing. An unsupported structured correction fails closed.
6. POST /api/finance/datev requires DE, period YYYY-MM, advisor, client and accounts keyed by taxTreatment_rate (for example domestic_19), each with debtor, revenue and bu strings. Set summary true for the separate control CSV. This is a calendar-year batch of outgoing documents only. Verify account mappings and test import with the receiving accounting installation.

## Deployment

- Back up PostgreSQL and encrypted originals, run npm run db:migrate and verify the database role cannot disable triggers or truncate audit tables. Mount persistent shared var/finance-files storage. Preserve the existing encryption keys. Test a restore.
- Configure Java, Mustang CLI and national schemas as used by the invoice tests. Check a representative real-world invoice and correction per intended format before rollout.
- Admin → Rechtstexte requires explicit publication of AGB, Datenschutz and AVV for each country. German AVV drafts are supplied for DE and AT and a Slovenian draft for SI. Existing edits are preserved. Review actual provider, subprocessors, processing regions, retention, safeguards and audit provisions. Verify Impressum and published documents on each domain.
- Configure Stripe Live, automatic tax, HTTPS return origins and signing secret. Route checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired, invoice.paid, invoice.payment_failed, customer.subscription.updated and customer.subscription.deleted to /api/billing/webhook. Verify activation, failed payments, renewal and cancellation in a test deployment. The mock-backed tests never move funds.
- Run the production server with FINANCE_RELEASE=enabled only at release. Verify proxy body and timeout settings for 10,000,000-byte receipts with base64 overhead and 20-page PDF processing. Verify req.ip against the actual reverse proxy configuration. Do not trust arbitrary forwarded headers.
