-- Le journal d'audit ne se réécrit pas, même par une requête écrite à la main dans la base.
-- Une purge voulue passera par une migration, qui retire et repose ces déclencheurs.

CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs ne se modifie pas');
END;

CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs ne s''efface pas');
END;
