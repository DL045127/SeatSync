-- Keep deletion ordering without retaining the deleted address snapshot.
CREATE TABLE saved_place_deletions (
  workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  place_key bytea NOT NULL CHECK (octet_length(place_key) = 32),
  deleted_snapshot pg_snapshot NOT NULL,
  PRIMARY KEY (workspace_id, place_key)
);
GRANT SELECT, INSERT, UPDATE ON saved_place_deletions TO groupride_app;
