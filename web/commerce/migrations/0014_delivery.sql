-- Store the resolved choice so retries do not reclassify old scripts.
ALTER TABLE sm_revisions ADD COLUMN delivery TEXT NOT NULL DEFAULT 'spoken'
  CHECK (delivery IN ('spoken', 'lines', 'action'));
