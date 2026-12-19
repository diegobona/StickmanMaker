-- Only fixed, server-authored empty plates. Never store a user, project, upload or script here.
CREATE TABLE sm_scene_library (
  prompt_hash TEXT PRIMARY KEY,
  content_hash TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
