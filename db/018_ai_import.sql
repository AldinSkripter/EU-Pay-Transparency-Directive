CREATE TABLE IF NOT EXISTS ai_usage_logs (
 id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
 tenant text NOT NULL, actor text NOT NULL, file_type text NOT NULL,
 model text NOT NULL, status text NOT NULL, input_tokens integer, output_tokens integer,
 usd numeric(18,8), eur numeric(18,8)
);
CREATE INDEX IF NOT EXISTS ai_usage_time ON ai_usage_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS ai_import_profiles (
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 fingerprint text NOT NULL, ciphertext text NOT NULL,
 PRIMARY KEY(company_id,fingerprint)
);
