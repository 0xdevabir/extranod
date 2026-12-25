-- Once a version is locked, only its status may move. Everything the client saw stays as it was.
CREATE TRIGGER versions_locked_update BEFORE UPDATE ON extra_versions
WHEN OLD.locked_at IS NOT NULL AND (
  NEW.id IS NOT OLD.id OR NEW.extra_id IS NOT OLD.extra_id OR NEW.number IS NOT OLD.number
  OR NEW.description IS NOT OLD.description OR NEW.reason IS NOT OLD.reason OR NEW.added_days IS NOT OLD.added_days
  OR NEW.currency IS NOT OLD.currency OR NEW.tax_mode IS NOT OLD.tax_mode OR NEW.tax_name IS NOT OLD.tax_name
  OR NEW.tax_rate_milli_pct IS NOT OLD.tax_rate_milli_pct OR NEW.lines_json IS NOT OLD.lines_json
  OR NEW.internal_json IS NOT OLD.internal_json OR NEW.photo_ids_json IS NOT OLD.photo_ids_json
  OR NEW.net_minor IS NOT OLD.net_minor OR NEW.tax_minor IS NOT OLD.tax_minor OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.cancels IS NOT OLD.cancels OR NEW.content_json IS NOT OLD.content_json OR NEW.content_hash IS NOT OLD.content_hash
  OR NEW.locked_at IS NOT OLD.locked_at OR NEW.created_at IS NOT OLD.created_at
)
BEGIN SELECT RAISE(ABORT, 'This version is locked'); END;
--> statement-breakpoint
CREATE TRIGGER versions_locked_delete BEFORE DELETE ON extra_versions WHEN OLD.locked_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'This version is locked'); END;
--> statement-breakpoint
-- A version is approved only if a client's approval is stored, and then it stays approved.
CREATE TRIGGER versions_approved_needs_decision BEFORE UPDATE OF status ON extra_versions
WHEN (NEW.status = 'approved') <> EXISTS (SELECT 1 FROM decisions d WHERE d.version_id = OLD.id AND d.decision = 'approved')
BEGIN SELECT RAISE(ABORT, 'Only a signed approval makes a version approved'); END;
--> statement-breakpoint
CREATE TRIGGER versions_insert_unapproved BEFORE INSERT ON extra_versions WHEN NEW.status = 'approved' OR NEW.locked_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'A version starts as a draft'); END;
--> statement-breakpoint
CREATE TRIGGER version_photos_insert BEFORE INSERT ON version_photos
WHEN (SELECT locked_at FROM extra_versions WHERE id = NEW.version_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'This version is locked'); END;
--> statement-breakpoint
CREATE TRIGGER version_photos_update BEFORE UPDATE ON version_photos
WHEN (SELECT locked_at FROM extra_versions WHERE id = OLD.version_id) IS NOT NULL
  OR (SELECT locked_at FROM extra_versions WHERE id = NEW.version_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'This version is locked'); END;
--> statement-breakpoint
CREATE TRIGGER version_photos_delete BEFORE DELETE ON version_photos
WHEN (SELECT locked_at FROM extra_versions WHERE id = OLD.version_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'This version is locked'); END;
--> statement-breakpoint
CREATE TRIGGER photos_locked_update BEFORE UPDATE ON photos
WHEN EXISTS (SELECT 1 FROM version_photos p JOIN extra_versions v ON v.id = p.version_id WHERE p.photo_id = OLD.id AND v.locked_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'This photo is part of a locked version'); END;
--> statement-breakpoint
CREATE TRIGGER photos_locked_delete BEFORE DELETE ON photos
WHEN EXISTS (SELECT 1 FROM version_photos p JOIN extra_versions v ON v.id = p.version_id WHERE p.photo_id = OLD.id AND v.locked_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'This photo is part of a locked version'); END;
--> statement-breakpoint
CREATE TRIGGER decisions_insert BEFORE INSERT ON decisions
WHEN (SELECT locked_at FROM extra_versions WHERE id = NEW.version_id) IS NULL
BEGIN SELECT RAISE(ABORT, 'Only a locked version can be decided'); END;
--> statement-breakpoint
CREATE TRIGGER decisions_update BEFORE UPDATE ON decisions
BEGIN SELECT RAISE(ABORT, 'A decision never changes'); END;
--> statement-breakpoint
CREATE TRIGGER decisions_delete BEFORE DELETE ON decisions
BEGIN SELECT RAISE(ABORT, 'A decision is never deleted'); END;
--> statement-breakpoint
CREATE TRIGGER extra_events_update BEFORE UPDATE ON extra_events
BEGIN SELECT RAISE(ABORT, 'History never changes'); END;
--> statement-breakpoint
CREATE TRIGGER extra_events_delete BEFORE DELETE ON extra_events
BEGIN SELECT RAISE(ABORT, 'History is never deleted'); END;
