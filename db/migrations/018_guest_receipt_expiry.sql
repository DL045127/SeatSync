-- Migration 017 removed associations from redacted historical receipts. The
-- original invite and a matching route/body fingerprint can prove the link
-- on replay while the trip exists. Future purges retain a digest of the
-- invite as independent expiry evidence for receipts that were not retried.
ALTER TABLE expired_trip_scopes
  ADD COLUMN invite_digest bytea CHECK (octet_length(invite_digest) = 32);

CREATE UNIQUE INDEX expired_trip_invite_digest ON expired_trip_scopes(invite_digest)
  WHERE invite_digest IS NOT NULL;

-- The keyed replay service calls this only after locking the key and its
-- authorized trip. Restore only a detached historical receipt's association.
CREATE FUNCTION public.restore_redacted_guest_receipt_trip(
  receipt_key uuid, fingerprint text, invite uuid
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.mutation_receipts r
  SET trip_id = t.id
  FROM public.trips t
  WHERE t.invite_id = invite AND r.request_key = receipt_key
    AND r.request_fingerprint = fingerprint AND r.auth_scope = 'historical'
    AND r.payload_state = 'redacted' AND r.trip_id IS NULL
    AND r.response_json = 'null'::jsonb;
$$;

REVOKE ALL ON FUNCTION public.restore_redacted_guest_receipt_trip(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_redacted_guest_receipt_trip(uuid,text,uuid) TO groupride_app;

CREATE OR REPLACE FUNCTION public.purge_expired_trips() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  expired uuid[];
  removed integer;
BEGIN
  SELECT ARRAY(SELECT id FROM public.trips WHERE expires_at<=clock_timestamp()
    ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED) INTO expired;
  INSERT INTO public.expired_trip_scopes(trip_digest,organizer_id,invite_digest)
    SELECT sha256(convert_to('expired-trip-v1:' || t.id::text,'UTF8')),t.organizer_id,
           sha256(convert_to('expired-invite-v1:' || t.invite_id::text,'UTF8'))
    FROM public.trips t WHERE t.id=ANY(expired);
  UPDATE public.mutation_receipts r SET trip_id=NULL,response_json='null'::jsonb,payload_state='expired',
    organizer_id=CASE WHEN r.auth_scope IN ('historical','legacy') THEN t.organizer_id ELSE r.organizer_id END
    FROM public.trips t WHERE t.id=r.trip_id AND t.id=ANY(expired);
  DELETE FROM public.trips WHERE id=ANY(expired);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;
