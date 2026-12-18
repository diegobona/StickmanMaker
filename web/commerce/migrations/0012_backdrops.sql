-- One append-only reservation per job and template. A lost lease never restores an attempt.
CREATE TABLE sm_image_attempts (
  account_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 6),
  plate TEXT NOT NULL,
  prompt_hash TEXT NOT NULL,
  lease TEXT NOT NULL,
  estimated_micro_cny INTEGER NOT NULL DEFAULT 20000,
  settled_micro_cny INTEGER,
  provider_id TEXT,
  delivery_host TEXT,
  started INTEGER NOT NULL DEFAULT (unixepoch()),
  finished INTEGER,
  state TEXT NOT NULL DEFAULT 'reserved' CHECK(state IN
    ('reserved','stored','rejected','download_blocked','timeout','invalid','unavailable','interrupted')),
  PRIMARY KEY(job_id,plate), UNIQUE(job_id,slot),
  FOREIGN KEY(account_id,job_id) REFERENCES sm_jobs(account_id,id)
);
CREATE INDEX sm_image_receipts ON sm_image_attempts(account_id,provider_id);
-- A cache hit must match the model, size, prompt, owner and content checksum.
CREATE TABLE sm_image_cache (
  account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  prompt_hash TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(account_id,prompt_hash)
);
