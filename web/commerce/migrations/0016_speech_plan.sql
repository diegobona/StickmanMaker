-- A null snapshot keeps the old spoken/lines/action contract for queued revisions.
ALTER TABLE sm_revisions ADD COLUMN speech_plan TEXT
  CHECK(speech_plan IS NULL OR (json_valid(speech_plan) AND json_extract(speech_plan,'$.version')=1));
