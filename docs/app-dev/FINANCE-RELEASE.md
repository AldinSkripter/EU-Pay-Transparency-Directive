> **30 December 2026 · [Current Flutter checklist](00-FLUTTER-PLAN.md)** takes precedence over older release notes. German issuer market only, DE/EN UI. Use the web API as a reference. Native session support is pending.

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
- For the German launch leave automatic tax off for the configured issuer. Set the payment credentials and signing secret in Admin. Route checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, invoice.finalized, invoice.paid, invoice.payment_failed, invoice.voided, invoice.marked_uncollectible, customer.subscription.updated and customer.subscription.deleted to /api/billing/webhook. Verify activation, failed payments, renewal and cancellation. The mock-backed tests never move funds.
- Run the production server with FINANCE_RELEASE=enabled only at release. Verify proxy body and timeout settings for 10,000,000-byte receipts with base64 overhead and 20-page PDF processing. Verify req.ip against the actual reverse proxy configuration. Do not trust arbitrary forwarded headers.

## Finance subscription management on the German deployment

- Only the company owner can manage a Stripe subscription. Use GET /api/finance/contract without a workspace parameter. Display current, used, period, end, cancel and pending. All dates in this response use Unix seconds. Show the hosted invoice link only when url is present. Manual grants have no automatic renewal.
- Send POST to the same endpoint after explicit confirmation with version from GET, confirm set to true and action change, undo, cancel or resume. For change include plan, seats, amount in cents and at in seconds. Use period for upgrades and end for any reduction in plan, seats or charge. Interval remains fixed. For cancel supply at equal to end. Undo a pending change before another change or cancellation. On conflict fetch fresh state and ask for confirmation again.
- Never grant new permissions from the POST response. Wait for the refreshed subscription state after webhook processing. If the Stripe schedule differs from the recorded schedule, reconcile both before changing anything in Stripe.
- For an uncertain email delivery check the SMTP logs first. Confirm no delivery before requesting a retry. A finance document retry uses the send endpoint with the current revision, confirm and checked set to true, retryKind original or reminder and retryId of the most recent attempt.

## Plesk recovery

The installer starts equitensa-backup.service and enables equitensa-backup.timer. Inspect journalctl -u equitensa-backup.service if the Admin status is stale or failed. The daily job retains about 14 days under /var/backups/equitensa-de/daily and checks database restoration in a temporary local cluster. It also reads the archive and verifies checksums. Monitor available space for both retained backups and a full test database. Pre-deploy dumps have separate retention.

Copy successful backup sets to protected off-site storage and keep /etc/equitensa-de/app.env separately in a secure vault. For recovery verify SHA256SUMS, restore database.dump with pg_restore to a clean database owned by eqpayde, restore files.tar under /var/lib/equitensa-de with restricted permissions and the original encryption keys, and test a document download before switching traffic. Keep outbound jobs disabled in recovery drills.
