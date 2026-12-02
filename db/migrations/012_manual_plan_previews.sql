ALTER TABLE match_previews
  ADD COLUMN selection_key text NOT NULL DEFAULT ''
    CHECK (selection_key = '' OR selection_key ~ '^[0-9a-f]{64}$'),
  DROP CONSTRAINT match_previews_trip_id_base_version_algorithm_version_key,
  ADD CONSTRAINT match_previews_selection_key
    UNIQUE (trip_id, base_version, algorithm_version, selection_key);
