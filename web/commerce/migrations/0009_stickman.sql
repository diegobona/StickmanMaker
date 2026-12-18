-- Composite foreign keys fence every reference to the same account.
CREATE TABLE sm_projects (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  title TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()), deleted INTEGER,
  UNIQUE(account_id,id)
);
CREATE INDEX sm_projects_list ON sm_projects(account_id,created DESC);
CREATE TABLE sm_characters (
  account_id TEXT NOT NULL REFERENCES starter_accounts(id),
  id TEXT NOT NULL, version INTEGER NOT NULL, spec TEXT NOT NULL CHECK(json_valid(spec)),
  PRIMARY KEY(account_id,id,version)
);
CREATE TABLE sm_revisions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL, project_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0), script TEXT NOT NULL,
  character_id TEXT NOT NULL, character_version INTEGER NOT NULL,
  UNIQUE(account_id,id), UNIQUE(project_id,version),
  FOREIGN KEY(account_id,project_id) REFERENCES sm_projects(account_id,id),
  FOREIGN KEY(account_id,character_id,character_version) REFERENCES sm_characters(account_id,id,version)
);
CREATE TABLE sm_jobs (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL, revision_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind='stickman'), version INTEGER NOT NULL CHECK(version=1),
  state TEXT NOT NULL CHECK(state IN ('queued','rendering','ready','failed','cancelled')),
  attempt TEXT, lease_until INTEGER, error TEXT, submitted INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(account_id,id), FOREIGN KEY(account_id,revision_id) REFERENCES sm_revisions(account_id,id)
);
CREATE INDEX sm_jobs_by_status ON sm_jobs(state,lease_until);
CREATE TABLE sm_shots (
  account_id TEXT NOT NULL, job_id TEXT NOT NULL, position INTEGER NOT NULL, scene TEXT NOT NULL,
  begin_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL CHECK(end_ms > begin_ms),
  PRIMARY KEY(job_id,position), FOREIGN KEY(account_id,job_id) REFERENCES sm_jobs(account_id,id)
);
CREATE TABLE sm_artifacts (
  account_id TEXT NOT NULL, job_id TEXT NOT NULL, name TEXT NOT NULL, object_key TEXT NOT NULL UNIQUE,
  size INTEGER NOT NULL CHECK(size>0), PRIMARY KEY(job_id,name),
  FOREIGN KEY(account_id,job_id) REFERENCES sm_jobs(account_id,id)
);
