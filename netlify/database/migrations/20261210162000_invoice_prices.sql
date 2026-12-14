ALTER TABLE invoices ADD COLUMN IF NOT EXISTS full_price NUMERIC(12, 2);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(12, 2);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS instalment_count INTEGER;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS instalment_index INTEGER;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check
  CHECK (kind IN ('deposit', 'final', 'other', 'instalment'));

UPDATE invoices AS i
SET
  full_price = COALESCE(
    i.full_price,
    NULLIF(regexp_replace(COALESCE(p.quoted_price, ''), '[^0-9.]', '', 'g'), '')::numeric
  )
FROM projects AS p
WHERE i.project_id = p.id
  AND i.full_price IS NULL;

UPDATE invoices
SET deposit_amount = ROUND(full_price / 2, 2)
WHERE deposit_amount IS NULL
  AND full_price IS NOT NULL;

CREATE SEQUENCE IF NOT EXISTS invoice_number_seq;

SELECT setval(
  'invoice_number_seq',
  GREATEST(
    1,
    COALESCE(
      (
        SELECT MAX(NULLIF(regexp_replace(number, '\D', '', 'g'), '')::integer)
        FROM invoices
        WHERE number ~ '^INV-[0-9]+$'
      ),
      0
    )
  ),
  COALESCE(
    (
      SELECT MAX(NULLIF(regexp_replace(number, '\D', '', 'g'), '')::integer)
      FROM invoices
      WHERE number ~ '^INV-[0-9]+$'
    ),
    0
  ) > 0
);
