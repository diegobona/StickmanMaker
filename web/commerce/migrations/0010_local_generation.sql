-- The replay route loads test fixtures only. A new script must have a 30-second hold.
ALTER TABLE sm_jobs ADD COLUMN charge_id TEXT REFERENCES starter_tasks(id);
CREATE UNIQUE INDEX sm_one_charge ON sm_jobs(charge_id) WHERE charge_id IS NOT NULL;
CREATE TRIGGER sm_check_charge BEFORE INSERT ON sm_jobs WHEN NEW.charge_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS(
    SELECT 1 FROM starter_tasks WHERE id=NEW.charge_id AND account_id=NEW.account_id
      AND units=30 AND state='held' AND id=NEW.id
  ) THEN RAISE(ABORT,'invalid_reservation') END;
END;
CREATE TRIGGER sm_final AFTER UPDATE OF state ON sm_jobs
WHEN NEW.charge_id IS NOT NULL AND NEW.state IN ('ready','failed','cancelled') AND OLD.state <> NEW.state
BEGIN
  UPDATE starter_tasks SET state=CASE WHEN NEW.state='ready' THEN 'spent' ELSE 'released' END,
    completed=unixepoch() WHERE id=NEW.charge_id AND account_id=NEW.account_id AND state='held';
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'hold_not_active') END;
END;
