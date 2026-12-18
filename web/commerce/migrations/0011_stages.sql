ALTER TABLE sm_jobs ADD COLUMN stage TEXT NOT NULL DEFAULT 'queued';
ALTER TABLE sm_jobs ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sm_jobs ADD COLUMN audio_key TEXT;
ALTER TABLE sm_jobs ADD COLUMN output_key TEXT;
UPDATE sm_jobs SET stage=state;
CREATE INDEX sm_jobs_by_owner ON sm_jobs(account_id,submitted DESC);
