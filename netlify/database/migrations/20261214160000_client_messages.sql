CREATE TABLE IF NOT EXISTS client_messages (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  author_role TEXT NOT NULL CHECK (author_role IN ('client', 'admin')),
  author_label TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS client_messages_client_id_idx ON client_messages(client_id);
CREATE INDEX IF NOT EXISTS client_messages_created_at_idx ON client_messages(created_at DESC);