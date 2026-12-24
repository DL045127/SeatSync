ALTER TABLE trips ADD COLUMN organizer_id uuid REFERENCES organizer_users(id);
CREATE INDEX trips_organizer_departure ON trips (organizer_id, depart_at, id);

CREATE FUNCTION enforce_trip_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.organizer_id IS NULL AND current_user <> 'groupride_setup' THEN
      RAISE EXCEPTION 'Application trip creation requires an organizer' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.organizer_id IS NOT NULL AND NEW.organizer_id IS DISTINCT FROM OLD.organizer_id THEN
    RAISE EXCEPTION 'Trip ownership is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trip_owner_guard BEFORE INSERT OR UPDATE OF organizer_id ON trips
  FOR EACH ROW EXECUTE FUNCTION enforce_trip_owner();

ALTER TABLE mutation_receipts
  ADD COLUMN auth_scope text NOT NULL DEFAULT 'historical' CHECK (auth_scope IN ('historical','legacy','organizer','guest')),
  ADD COLUMN organizer_id uuid REFERENCES organizer_users(id),
  ADD COLUMN guest_invite_digest bytea CHECK (octet_length(guest_invite_digest) = 32),
  ADD COLUMN payload_state text NOT NULL DEFAULT 'live' CHECK (payload_state IN ('live','redacted','expired')),
  ADD CHECK (auth_scope <> 'organizer' OR organizer_id IS NOT NULL),
  ADD CHECK ((auth_scope = 'guest') = (guest_invite_digest IS NOT NULL));

CREATE TABLE expired_trip_scopes (
  trip_digest bytea PRIMARY KEY CHECK (octet_length(trip_digest) = 32),
  organizer_id uuid REFERENCES organizer_users(id)
);
GRANT SELECT ON expired_trip_scopes TO groupride_app;

-- A historical 201 can identify a trip, driver or request. Infer an
-- association only from a unique, validated entity. Never infer from time.
WITH ids AS (
  SELECT r.request_key, r.response_json, r.http_status, r.request_fingerprint,
    CASE WHEN r.response_json->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (r.response_json->>'id')::uuid END AS entity,
    CASE WHEN r.response_json->>'previewId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (r.response_json->>'previewId')::uuid END AS preview
  FROM mutation_receipts r
  WHERE r.trip_id IS NULL AND r.outcome = 'applied'
    AND r.response_json->'operation'->>'key' = r.request_key::text
    AND r.response_json->'operation'->>'outcome' = 'applied'
), candidates AS (
  SELECT i.request_key, t.id AS trip_id FROM ids i JOIN trips t ON t.id=i.entity
    WHERE i.http_status=201 AND NOT (i.response_json ? 'leaveToken')
  UNION ALL
  SELECT i.request_key, d.trip_id FROM ids i JOIN drivers d ON d.id=i.entity
    WHERE i.http_status=201 AND (NOT(i.response_json ? 'leaveToken') OR
      d.guest_leave_hash=encode(sha256(convert_to(i.response_json->>'leaveToken','UTF8')),'hex'))
  UNION ALL
  SELECT i.request_key, r.trip_id FROM ids i JOIN ride_requests r ON r.id=i.entity
    WHERE i.http_status=201 AND (NOT(i.response_json ? 'leaveToken') OR
      r.guest_leave_hash=encode(sha256(convert_to(i.response_json->>'leaveToken','UTF8')),'hex'))
  UNION ALL
  SELECT i.request_key, p.trip_id FROM ids i JOIN match_previews p ON p.id=i.preview
    WHERE i.http_status=200 AND i.request_fingerprint=encode(sha256(convert_to(
      '["request-v1","POST","/api/trips/' || p.trip_id::text || '/match/commit",{"previewId":"' || p.id::text || '"}]','UTF8')),'hex')
), proven AS (
  SELECT request_key, min(trip_id::text)::uuid AS trip_id FROM candidates GROUP BY request_key HAVING count(*)=1
)
UPDATE mutation_receipts r SET trip_id=p.trip_id FROM proven p WHERE r.request_key=p.request_key;

UPDATE mutation_receipts r SET payload_state='expired', response_json='null'::jsonb
WHERE r.response_json='null'::jsonb OR (r.trip_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM trips t WHERE t.id=r.trip_id AND (t.expires_at IS NULL OR t.expires_at>clock_timestamp())
));
UPDATE mutation_receipts SET payload_state='redacted', response_json='null'::jsonb
WHERE payload_state='live' AND (trip_id IS NULL
  OR response_json->'operation'->>'key' IS DISTINCT FROM request_key::text
  OR response_json->'operation'->>'outcome' IS DISTINCT FROM outcome);

CREATE OR REPLACE FUNCTION public.purge_expired_trips() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  expired uuid[];
  removed integer;
BEGIN
  SELECT ARRAY(SELECT id FROM public.trips WHERE expires_at<=clock_timestamp()
    ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED) INTO expired;
  INSERT INTO public.expired_trip_scopes(trip_digest,organizer_id)
    SELECT sha256(convert_to('expired-trip-v1:' || t.id::text,'UTF8')),t.organizer_id
    FROM public.trips t WHERE t.id=ANY(expired);
  UPDATE public.mutation_receipts r SET trip_id=NULL,response_json='null'::jsonb,payload_state='expired',
    organizer_id=CASE WHEN r.auth_scope IN ('historical','legacy') THEN t.organizer_id ELSE r.organizer_id END
    FROM public.trips t WHERE t.id=r.trip_id AND t.id=ANY(expired);
  DELETE FROM public.trips WHERE id=ANY(expired);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;
