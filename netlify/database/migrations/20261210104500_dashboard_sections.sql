ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS company TEXT;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS project_type TEXT,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS progress INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS website_url TEXT,
  ADD COLUMN IF NOT EXISTS repo_url TEXT,
  ADD COLUMN IF NOT EXISTS design_notes TEXT,
  ADD COLUMN IF NOT EXISTS payment_info TEXT,
  ADD COLUMN IF NOT EXISTS feedback TEXT,
  ADD COLUMN IF NOT EXISTS stages JSONB NOT NULL DEFAULT '[
    {"id":"consultation","label":"Client consultation","status":"pending"},
    {"id":"requirements","label":"Requirements gathering","status":"pending"},
    {"id":"wireframing","label":"Wireframing","status":"pending"},
    {"id":"design","label":"UI/UX design","status":"pending"},
    {"id":"development","label":"Development","status":"pending"},
    {"id":"testing","label":"Testing","status":"pending"},
    {"id":"approval","label":"Client approval","status":"pending"},
    {"id":"deployment","label":"Deployment","status":"pending"},
    {"id":"maintenance","label":"Maintenance","status":"pending"}
  ]'::jsonb;

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tasks_project_id_idx ON tasks(project_id);
CREATE INDEX IF NOT EXISTS tasks_due_date_idx ON tasks(due_date);
CREATE INDEX IF NOT EXISTS tasks_status_idx ON tasks(status);

CREATE TABLE IF NOT EXISTS enquiries (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT NOT NULL,
  phone TEXT,
  message TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'quoted', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS enquiries_status_idx ON enquiries(status);
CREATE INDEX IF NOT EXISTS projects_due_date_idx ON projects(due_date);
