ALTER TABLE trips ADD COLUMN details_version integer NOT NULL DEFAULT 0 CHECK (details_version >= 0);
