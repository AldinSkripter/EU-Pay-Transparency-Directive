BEGIN;
CREATE TABLE IF NOT EXISTS legal_acceptances (
 id bigserial PRIMARY KEY, company_id uuid NOT NULL, user_id uuid NOT NULL,
 company_name text NOT NULL, accepted_version text NOT NULL, timestamp_utc timestamptz NOT NULL,
 ip_address inet NOT NULL, purpose text NOT NULL, snapshot jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS finance_subscriptions (
 company_id uuid PRIMARY KEY REFERENCES companies(id), checkout_id text UNIQUE, subscription_id text UNIQUE,
 plan text NOT NULL, seats int NOT NULL, interval text NOT NULL, status text NOT NULL, created_at timestamptz DEFAULT now()
);
ALTER TABLE finance_subscriptions ADD COLUMN IF NOT EXISTS management jsonb;
CREATE TABLE IF NOT EXISTS finalized_invoices (
 company_id uuid NOT NULL, document_id text NOT NULL, number text NOT NULL,
 status text NOT NULL DEFAULT 'FINALIZED' CHECK(status='FINALIZED'),
 finalized_at timestamptz NOT NULL, hash text NOT NULL CHECK(hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(company_id,document_id), UNIQUE(company_id,number)
);
CREATE OR REPLACE FUNCTION register_finalized() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item jsonb;
BEGIN
 IF NEW.kind='finance_v1' THEN
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.document->'documents')
    WHERE value->>'status'='issued' AND value->>'kind'<>'offer' AND value ? 'finalization' LOOP
   IF NOT EXISTS (SELECT FROM finalized_invoices WHERE company_id=NEW.company_id AND document_id=item->>'id') THEN
    INSERT INTO finalized_invoices(company_id,document_id,number,finalized_at,hash)
     VALUES(NEW.company_id,item->>'id',item->>'number',(item->>'finalized_at')::timestamptz,item->>'hash');
   END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER register_invoice AFTER INSERT OR UPDATE ON company_documents FOR EACH ROW EXECUTE FUNCTION register_finalized();
CREATE OR REPLACE FUNCTION lock_finance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mutable text[]:=ARRAY['payments','deliveries','share','cancelledBy'];
BEGIN
 IF TG_TABLE_NAME='legal_acceptances' THEN RAISE EXCEPTION 'Immutable acceptance'; END IF;
 IF OLD.kind='finance_v1' THEN
   -- Compare all frozen invoices in one join instead of scanning the new array per invoice.
   IF TG_OP='DELETE' OR NEW.company_id<>OLD.company_id OR NEW.kind<>OLD.kind THEN
     IF EXISTS (SELECT FROM jsonb_array_elements(OLD.document->'documents') d
       WHERE d->>'status'='issued' AND d->>'kind'<>'offer') THEN
       RAISE EXCEPTION 'Immutable invoice';
     END IF;
   ELSIF EXISTS (
     WITH updated AS MATERIALIZED (
       SELECT value AS doc, value->>'id' AS id FROM jsonb_array_elements(NEW.document->'documents')
     )
     SELECT FROM jsonb_array_elements(OLD.document->'documents') prior
       LEFT JOIN updated current_doc ON current_doc.id=prior->>'id'
       LEFT JOIN updated reversal ON reversal.id=current_doc.doc->>'cancelledBy'
     WHERE prior->>'status'='issued' AND prior->>'kind'<>'offer'
       AND ((prior - mutable) IS DISTINCT FROM (current_doc.doc - mutable)
         OR (prior ? 'cancelledBy' AND prior->'cancelledBy' IS DISTINCT FROM current_doc.doc->'cancelledBy')
         OR (current_doc.doc ? 'cancelledBy' AND (reversal.doc->>'reversalOf' IS DISTINCT FROM prior->>'id'
           OR reversal.doc->>'status' IS DISTINCT FROM 'issued')))
     UNION ALL
     SELECT FROM updated GROUP BY id HAVING count(*)>1
   ) THEN RAISE EXCEPTION 'Immutable invoice';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER protect_finance BEFORE UPDATE OR DELETE ON company_documents FOR EACH ROW EXECUTE FUNCTION lock_finance();
CREATE OR REPLACE TRIGGER protect_acceptance BEFORE UPDATE OR DELETE ON legal_acceptances FOR EACH ROW EXECUTE FUNCTION lock_finance();
CREATE OR REPLACE TRIGGER protect_register BEFORE UPDATE OR DELETE ON finalized_invoices FOR EACH ROW EXECUTE FUNCTION lock_finance();
COMMIT;
