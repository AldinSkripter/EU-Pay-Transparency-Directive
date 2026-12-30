BEGIN;
-- Keep the source precision across save/reload, including near the 5% boundary.
-- Existing rounded values cannot be reconstructed by this migration.
ALTER TABLE snapshots ALTER COLUMN methodology_version SET DEFAULT 'EU-2023-970-Baseline-v1.0';
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='employees'::regclass
            AND attname='base_annual' AND atttypmod<>-1) THEN
   ALTER TABLE employees
     ALTER COLUMN base_annual TYPE numeric,
     ALTER COLUMN bonuses_annual TYPE numeric,
     ALTER COLUMN paid_hours_annual TYPE numeric,
     ALTER COLUMN hours_per_week TYPE numeric,
     ALTER COLUMN base_hourly TYPE numeric,
     ALTER COLUMN variable_hourly TYPE numeric,
     ALTER COLUMN total_hourly TYPE numeric,
     ALTER COLUMN fte_hourly_rate TYPE numeric;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS pay_report_archive (
 id uuid PRIMARY KEY,
 company_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 source_ids uuid[] NOT NULL,
 user_id uuid NOT NULL,
 created_at timestamptz NOT NULL,
 methodology_version text NOT NULL,
 rules_version text NOT NULL,
 reporting_year integer NOT NULL,
 audience text NOT NULL,
 format text NOT NULL,
 report_type text NOT NULL,
 prepared boolean NOT NULL,
 sha256 text NOT NULL,
 encrypted_payload bytea NOT NULL,
 FOREIGN KEY(snapshot_id,company_id) REFERENCES snapshots(id,company_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS report_archive_company ON pay_report_archive(company_id,created_at DESC);
CREATE OR REPLACE FUNCTION archive_read_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Immutable Pay report';
END $$;
CREATE OR REPLACE TRIGGER archive_guard BEFORE UPDATE OR DELETE ON pay_report_archive
FOR EACH ROW EXECUTE FUNCTION archive_read_only();
-- A later report may contain an earlier year's payroll. Remove those copies
-- too when the source year is purged through the retention workflow.
CREATE OR REPLACE FUNCTION purge_dependent_reports() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM pay_report_archive WHERE company_id=OLD.company_id AND OLD.id=ANY(source_ids);
 RETURN OLD;
END $$;
CREATE OR REPLACE TRIGGER purge_report_history AFTER DELETE ON snapshots
FOR EACH ROW EXECUTE FUNCTION purge_dependent_reports();
COMMIT;
