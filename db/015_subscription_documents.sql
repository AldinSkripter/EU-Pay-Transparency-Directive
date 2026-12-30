CREATE TABLE IF NOT EXISTS subscription_documents (
 id text PRIMARY KEY,
 company_id uuid REFERENCES companies(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 due_at timestamptz NOT NULL DEFAULT now(),
 lease uuid,
 dirty boolean NOT NULL DEFAULT false,
 payload text,
 files text
);
CREATE INDEX IF NOT EXISTS subscription_jobs ON subscription_documents(due_at);
CREATE INDEX IF NOT EXISTS subscription_account ON subscription_documents(company_id,created_at);
