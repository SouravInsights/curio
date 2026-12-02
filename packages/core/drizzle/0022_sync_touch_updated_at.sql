-- Every change to a synced row must move `updated_at`.
--
-- A device learns about a change only from the cursor feed, which is ordered by
-- `updated_at`. A write that changes a row without touching that column is
-- invisible to every device that has already pulled past it: the row sits stale
-- forever, with no error and nothing to retry. The app sets the column on every
-- write it makes; this trigger makes it true even for a write that forgets, a
-- manual edit, or a future endpoint.
--
-- It is the database half of the sync contract. The other half is that a synced
-- row is never hard-deleted: it is marked (`hidden_at`, `deleted_at`) so the
-- feed can report the removal.
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER documents_touch_updated_at
  BEFORE UPDATE ON documents
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER annotations_touch_updated_at
  BEFORE UPDATE ON annotations
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
