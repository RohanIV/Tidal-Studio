CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('software', 'domains', 'hosting', 'hardware', 'travel', 'subcontract', 'marketing', 'other')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  spent_on DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS expenses_project_id_idx ON expenses(project_id);
CREATE INDEX IF NOT EXISTS expenses_spent_on_idx ON expenses(spent_on DESC, id DESC);
