-- One local writing request per idempotency key, independent of render credit holds.
CREATE TABLE sm_writing (
  account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  id TEXT NOT NULL,
  actor TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('topic','adjust')),
  source TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('zh','en')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  draft TEXT,
  info TEXT CHECK(info IS NULL OR json_valid(info)),
  error TEXT,
  PRIMARY KEY(account_id,id)
);
CREATE INDEX sm_writing_time ON sm_writing(account_id,created);
ALTER TABLE sm_revisions ADD COLUMN original_script TEXT;
ALTER TABLE sm_revisions ADD COLUMN writing_id TEXT;
