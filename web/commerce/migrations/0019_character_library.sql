-- Portrait IDs and images are immutable. Archiving hides a role from new scripts only.
CREATE TABLE sm_role_library (
  account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  actor TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE,
  origin TEXT NOT NULL CHECK(origin IN ('upload','ai')),
  checksum TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(account_id,id),
  UNIQUE(account_id,actor,name)
);
CREATE TABLE sm_portrait_requests (
  account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  actor TEXT NOT NULL,
  id TEXT NOT NULL,
  hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('working','ready','failed')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(account_id,actor,id)
);
