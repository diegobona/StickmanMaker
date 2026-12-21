-- A Fast reservation must match the frozen audio timeline. Pre-duration jobs used 30 seconds.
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
        WHEN json_extract(r.speech_plan,'$.engine')='fast' AND json_type(r.speech_plan,'$.duration') IS NOT NULL
        THEN json_type(r.speech_plan,'$.duration')='integer'
          AND t.units BETWEEN 10 AND 180 AND t.units=json_extract(r.speech_plan,'$.duration')
        ELSE t.units=30 END
  ) THEN RAISE(ABORT,'invalid_reservation') END;
END;
