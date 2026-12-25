-- Only the designated test database's older-schema fixtures use this script.
DO $$
BEGIN
  IF current_database() <> 'groupride_test' OR current_user <> 'groupride_setup' THEN
    RAISE EXCEPTION 'Refusing to rewind authentication outside the designated test database';
  END IF;
END
$$;
DROP FUNCTION IF EXISTS public.restore_redacted_guest_receipt_trip(uuid,text,uuid);
DROP FUNCTION IF EXISTS public.bind_organizer_auth_config(text,text,text,text,text);
DROP TRIGGER IF EXISTS trip_owner_guard ON trips;
DROP FUNCTION IF EXISTS enforce_trip_owner();
ALTER TABLE IF EXISTS trips DROP COLUMN IF EXISTS organizer_id;
ALTER TABLE IF EXISTS mutation_receipts DROP COLUMN IF EXISTS auth_scope,
  DROP COLUMN IF EXISTS organizer_id, DROP COLUMN IF EXISTS guest_invite_digest, DROP COLUMN IF EXISTS payload_state;
DROP TABLE IF EXISTS hosted_admission_windows, expired_trip_scopes, organizer_sessions, organizer_email_challenges,
  organizer_auth_attempts, organizer_auth_config, organizer_users;
DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    DELETE FROM schema_migrations WHERE name >= '015';
  END IF;
END
$$;
