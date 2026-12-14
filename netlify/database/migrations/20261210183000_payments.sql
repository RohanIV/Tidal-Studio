CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'bank'
    CHECK (method IN ('bank', 'card', 'cash', 'other')),
  paid_on DATE NOT NULL DEFAULT CURRENT_DATE,
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payments_client_id_idx ON payments(client_id);
CREATE INDEX IF NOT EXISTS payments_invoice_id_idx ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS payments_paid_on_idx ON payments(paid_on DESC, id DESC);

INSERT INTO payments (client_id, project_id, invoice_id, amount, method, paid_on, reference, notes)
SELECT
  i.client_id,
  i.project_id,
  i.id,
  i.amount,
  'other',
  COALESCE(i.paid_on, i.issued_on, CURRENT_DATE),
  i.number,
  'Recorded when this invoice was marked paid'
FROM invoices i
WHERE i.status = 'paid'
  AND NOT EXISTS (
    SELECT 1 FROM payments p WHERE p.invoice_id = i.id
  );
