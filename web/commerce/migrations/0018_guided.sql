-- Extend Fast film reservations without changing legacy or single-clip rules.
DROP TRIGGER sm_check_charge;
CREATE TRIGGER sm_check_charge BEFORE INSERT ON sm_jobs WHEN NEW.charge_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS(
    SELECT 1 FROM starter_tasks t JOIN sm_revisions r ON r.account_id=t.account_id
    WHERE t.id=NEW.charge_id AND t.account_id=NEW.account_id AND r.id=NEW.revision_id
      AND t.state='held' AND t.id=NEW.id
      AND CASE WHEN json_extract(r.speech_plan,'$.engine')='studio'
        THEN json_type(r.speech_plan,'$.duration')='integer'
          AND t.units BETWEEN 2 AND 15 AND t.units=json_extract(r.speech_plan,'$.duration')
        WHEN json_extract(r.speech_plan,'$.engine')='fast' AND json_extract(r.speech_plan,'$.duration')=60
        THEN t.units=60
        ELSE t.units=30 END
  ) THEN RAISE(ABORT,'invalid_reservation') END;
END;

-- Each paid preparation has an owner-scoped idempotency key. The blob is written before publication.
CREATE TABLE IF NOT EXISTS sm_guided (
 account_id TEXT NOT NULL REFERENCES starter_accounts(id),
 actor TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT NOT NULL,
 created INTEGER NOT NULL DEFAULT (unixepoch()), status TEXT NOT NULL DEFAULT 'working',
 PRIMARY KEY(account_id,id)
);
