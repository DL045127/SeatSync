ALTER TABLE trips ADD COLUMN expires_at timestamptz(3);
CREATE INDEX trips_expiry ON trips (expires_at) WHERE expires_at IS NOT NULL;

-- Retain the request key and fingerprint after expiry so an old create request
-- cannot recreate the trip. Erase the trip association and response payload.
ALTER TABLE mutation_receipts ADD COLUMN trip_id uuid;
CREATE INDEX mutation_receipts_trip ON mutation_receipts (trip_id) WHERE trip_id IS NOT NULL;

CREATE FUNCTION public.purge_expired_trips() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  expired uuid[];
  removed integer;
BEGIN
  SELECT ARRAY(
    SELECT id FROM public.trips
      WHERE expires_at <= statement_timestamp()
      ORDER BY expires_at, id LIMIT 100 FOR UPDATE SKIP LOCKED
  ) INTO expired;

  UPDATE public.mutation_receipts SET trip_id = NULL, response_json = 'null'::jsonb
    WHERE trip_id = ANY(expired);
  DELETE FROM public.trips WHERE id = ANY(expired);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_trips() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_trips() TO groupride_app;
