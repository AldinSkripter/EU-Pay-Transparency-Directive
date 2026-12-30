ALTER TABLE billing_orders ADD COLUMN IF NOT EXISTS invoice_due bigint;
ALTER TABLE finance_subscriptions ADD COLUMN IF NOT EXISTS invoice_due bigint;
