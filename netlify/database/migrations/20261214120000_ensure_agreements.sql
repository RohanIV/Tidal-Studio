-- Repair local drift: migration 20261214013000 was recorded without creating the table.
CREATE TABLE IF NOT EXISTS agreements (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  parent_id INTEGER REFERENCES agreements(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('proposal', 'contract')),
  title TEXT NOT NULL DEFAULT '',
  amount NUMERIC(12, 2) CHECK (amount IS NULL OR amount > 0),
  status TEXT NOT NULL DEFAULT 'draft',
  scope TEXT DEFAULT '',
  sent_on DATE,
  completed_on DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agreements_client_id_idx ON agreements(client_id);
CREATE INDEX IF NOT EXISTS agreements_project_id_idx ON agreements(project_id);
CREATE INDEX IF NOT EXISTS agreements_parent_id_idx ON agreements(parent_id);
CREATE INDEX IF NOT EXISTS agreements_kind_idx ON agreements(kind);
CREATE INDEX IF NOT EXISTS agreements_status_idx ON agreements(status);