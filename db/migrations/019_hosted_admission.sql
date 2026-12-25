CREATE TABLE hosted_admission_windows (
  bucket bytea PRIMARY KEY CHECK (octet_length(bucket) = 32),
  expires_at timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits > 0)
);

CREATE INDEX hosted_admission_expiry ON hosted_admission_windows (expires_at);
GRANT SELECT, INSERT, UPDATE (hits, expires_at), DELETE ON hosted_admission_windows TO groupride_app;
