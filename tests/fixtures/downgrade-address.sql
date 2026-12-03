-- Test-only: undo migrations 002 through 014 so the upgrade test can re-apply the
-- migrations over retained W6-shaped rows.
-- Never run by the application.
DROP FUNCTION public.purge_expired_trips();
ALTER TABLE mutation_receipts DROP COLUMN trip_id;
ALTER TABLE trips DROP COLUMN expires_at, DROP COLUMN details_version;
ALTER TABLE match_previews
  DROP COLUMN selection_key,
  ADD CONSTRAINT match_previews_trip_id_base_version_algorithm_version_key
    UNIQUE (trip_id, base_version, algorithm_version),
  DROP CONSTRAINT preview_unit_fields,
  DROP COLUMN evidence,
  DROP COLUMN summary,
  DROP COLUMN routing_policy,
  DROP COLUMN cost_unit;

ALTER TABLE ride_requests
  DROP CONSTRAINT request_trip_mode,
  DROP CONSTRAINT request_mode_fields,
  DROP COLUMN location,
  DROP COLUMN location_mode,
  DROP COLUMN location_history_since,
  DROP COLUMN guest_leave_hash;
ALTER TABLE ride_requests ALTER COLUMN zone_id SET NOT NULL;

ALTER TABLE drivers
  DROP CONSTRAINT driver_trip_mode,
  DROP CONSTRAINT driver_mode_fields,
  DROP COLUMN max_detour_minutes,
  DROP COLUMN location,
  DROP COLUMN location_mode,
  DROP COLUMN location_history_since,
  DROP COLUMN guest_leave_hash;
ALTER TABLE drivers ALTER COLUMN zone_id SET NOT NULL;

ALTER TABLE trips
  DROP CONSTRAINT trip_id_mode,
  DROP CONSTRAINT trip_mode_venue,
  DROP COLUMN venue_location,
  DROP COLUMN location_mode,
  DROP COLUMN invite_id,
  DROP COLUMN workspace_id;

DROP TABLE participant_location_history, travel_times, saved_places, saved_place_deletions, place_passes, workspace_sessions, workspaces;

DROP TABLE dataset_generation;
DELETE FROM schema_migrations WHERE name >= '002';
