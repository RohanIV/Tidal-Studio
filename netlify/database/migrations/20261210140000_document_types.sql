CREATE TABLE IF NOT EXISTS document_types (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO document_types (slug, label)
VALUES
  ('design', 'Design files'),
  ('project', 'Project files')
ON CONFLICT (slug) DO NOTHING;
