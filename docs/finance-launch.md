# Equitensa Finance · Germany

## Standalone orders

Open /finance?discover=1#finance-preise. The Finance plan buttons carry the selected interval into signup, email verification, sign-in and the Finance order screen. Existing verified accounts can use the same flow. No Pay order is required. Each company has one Finance subscription. An active plan cannot be changed through a second checkout.

The server prices Rechnungen at €7.99, Business at €19.99 and Pro at €29.99 monthly. The minimum term is 12 months. Annual prepayment is 12 monthly charges. The owner occupies one included seat. Business includes two seats and Pro three. Extra seats at initial checkout cost €6.99 monthly each. A seat is needed for either team role. Access by verified email starts when the owner grants it. Removing access does not reduce the purchased seat count or refund a charge.

## Deployment checks

- Use the existing Plesk deployment script, including PostgreSQL schema setup. Keep FINANCE_RELEASE=enabled and PAY_INVOICES=enabled for the production order flows.
- Check published contracts, issuer, validator, Stripe live settings, webhook signing and SMTP in Admin. Verify successful and cancelled checkout, unpaid SEPA, invoice, and day 17 lock with controlled accounts before advertising. Confirm the production mail sender can deliver attachments. Never paste secrets into tickets.
- Optional bank access requires GC_SECRET_ID and GC_SECRET_KEY in the server environment and a GoCardless Bank Account Data account enabled for this use. The redirect targets https://equitensa.de/finance?page=bank. The owner explicitly retrieves booked EUR transactions. Missing stable identifiers, incompatible currencies or incomplete data stop the import. Disconnect forgets the local link. Revoke consent separately at the bank. Avoid overlapping CSV and API imports. Verify the provider agreement, required notices and data processing before enabling.
- The worker checks once per minute while the server is running. An opted-in reminder is sent once after the due date if an outstanding amount is recorded. Reconcile payments first. No bank balance is inferred. Automatic series require a confirmed issued domestic standard VAT ZUGFeRD invoice with customer email. A changed customer or issuer, missed day, missing SMTP or failed validation requires review. Review drafts, originals, SMTP records and service logs before manual delivery. A mail server acknowledgement is not proof of receipt. Ambiguous submissions are not retried automatically.
- No per-plan lifetime quotas apply to invoices, contacts, products, series, expenses, attachments or bank transactions. Per-file limits, request rate limits, seat limits and validation still apply. Workspace state remains a company JSONB document. Benchmark large multi-year portfolios on the deployment hardware before giving capacity guarantees. Back up the database, encryption configuration and original file volume together.

## Client integration

Use GET /api/finance-spaces to discover granted workspaces. Supply workspace=<company UUID> on the Finance data and download endpoints for a shared workspace. Never reuse that parameter across workspaces. A failed membership check must not fall back to another company's records. GET /api/finance returns member, company, capabilities and state. Editors prepare drafts and record payments. Accountants read and export. The owner manages seats through GET and POST /api/finance/team using email and role editor, accountant or remove.

POST /api/finance/documents/:id/send requires revision and confirm=true. POST /api/finance/documents/:id/reminder requires revision and enabled. POST /api/finance/recurring accepts automatic and confirm for eligible Pro templates. Only display bank connection controls when capabilities.bankFeed is true. Refresh the workspace after a revision conflict and review before repeating an action.
