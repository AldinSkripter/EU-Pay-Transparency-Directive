import { readFile } from 'node:fs/promises';

export async function migrateSchema(pool) {
  await pool.query(await readFile(new URL('../db/001_initial.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/002_self_service.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/003_platform_control.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/004_google_auth.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/005_import_batches.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/006_payroll_ledger.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/007_account_security.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/008_worker_rights.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/009_company_documents.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/010_api_ingest.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/011_info_request_kinds.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/012_payroll_records.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/013_finance.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/014_pay_report_archive.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/015_subscription_documents.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/016_invoice_access.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/017_mobile.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../db/018_ai_import.sql', import.meta.url), 'utf8'));
}
