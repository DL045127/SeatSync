CREATE TABLE organizer_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_email text UNIQUE NOT NULL CHECK (canonical_email = lower(canonical_email) AND length(canonical_email) <= 254),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE organizer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid UNIQUE NOT NULL,
  token_hash bytea UNIQUE NOT NULL CHECK (octet_length(token_hash) = 32),
  user_id uuid NOT NULL REFERENCES organizer_users(id),
  issued_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL,
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (issued_at <= last_activity_at AND last_activity_at <= idle_expires_at
    AND idle_expires_at <= absolute_expires_at)
);
CREATE INDEX organizer_sessions_user ON organizer_sessions(user_id, id);
CREATE INDEX organizer_sessions_expiry ON organizer_sessions(idle_expires_at);

CREATE TABLE organizer_email_challenges (
  id uuid PRIMARY KEY,
  canonical_email text NOT NULL,
  expected_instance uuid,
  key_version text NOT NULL,
  code_mac bytea NOT NULL CHECK (octet_length(code_mac) = 32),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > issued_at),
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  consumed_at timestamptz,
  superseded_at timestamptz
);
CREATE INDEX organizer_challenges_expiry ON organizer_email_challenges(expires_at);

CREATE TABLE organizer_auth_attempts (
  kind text NOT NULL CHECK (kind IN ('issue', 'verify')),
  scope text NOT NULL CHECK (scope IN ('email', 'source', 'global')),
  subject_digest bytea NOT NULL CHECK (octet_length(subject_digest) = 32),
  occurred_at timestamptz NOT NULL
);
CREATE INDEX organizer_auth_counts ON organizer_auth_attempts(kind, scope, subject_digest, occurred_at);

CREATE TABLE organizer_auth_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  mail_mode text NOT NULL CHECK (mail_mode IN ('fixture', 'smtp')),
  otp_version text NOT NULL,
  otp_fingerprint text NOT NULL,
  rate_version text NOT NULL,
  rate_fingerprint text NOT NULL,
  previous_rate_version text,
  previous_rate_fingerprint text,
  rotation_deadline timestamptz
);

-- The app can initialize the mode once, never change it. Rotation and reset
-- are setup-role operations under the offline dataset guard.
CREATE FUNCTION public.bind_organizer_auth_config(
  mode text, otp_version text, otp_fingerprint text, rate_version text, rate_fingerprint text
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.organizer_auth_config(singleton, mail_mode, otp_version, otp_fingerprint, rate_version, rate_fingerprint)
    VALUES (true, mode, otp_version, otp_fingerprint, rate_version, rate_fingerprint)
    ON CONFLICT (singleton) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.bind_organizer_auth_config(text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bind_organizer_auth_config(text,text,text,text,text) TO groupride_app;
GRANT SELECT ON organizer_auth_config TO groupride_app;
GRANT SELECT, INSERT, UPDATE (verified_at) ON organizer_users TO groupride_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON organizer_sessions, organizer_email_challenges TO groupride_app;
GRANT SELECT, INSERT, DELETE ON organizer_auth_attempts TO groupride_app;
