-- Migration 016 may already be applied. Validate its surviving historical
-- bodies in an additive migration and keep all keys, fingerprints and outcomes.
WITH envelopes AS MATERIALIZED (
  SELECT request_key, trip_id, http_status, request_fingerprint, response_json AS body
  FROM mutation_receipts
  WHERE auth_scope = 'historical' AND payload_state = 'live' AND outcome = 'applied'
    AND jsonb_typeof(response_json) = 'object'
    AND response_json->'operation' = jsonb_build_object('key', request_key, 'outcome', 'applied')
    AND jsonb_typeof(response_json->'mutationVersion') = 'number'
    AND response_json->>'mutationVersion' ~ '^[0-9]{1,10}$'
    AND length(response_json->>'mutationVersion') <= 10
), registration_bodies AS MATERIALIZED (
  SELECT e.*
  FROM envelopes e
  WHERE http_status = 201 AND jsonb_typeof(body->'id') = 'string'
    AND (NOT (body ? 'leaveToken') OR (jsonb_typeof(body->'leaveToken') = 'string'
      AND body->>'leaveToken' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
), entity_candidates AS (
  SELECT b.request_key, b.trip_id AS stored_trip, t.id AS entity_trip
  FROM registration_bodies b JOIN trips t ON t.id::text = b.body->>'id'
  WHERE b.body - ARRAY['id','mutationVersion','operation'] = '{}'::jsonb
  UNION ALL
  SELECT b.request_key, b.trip_id, d.trip_id
  FROM registration_bodies b JOIN drivers d ON d.id::text = b.body->>'id'
  WHERE b.body - ARRAY['id','mutationVersion','operation','leaveToken'] = '{}'::jsonb
    AND (NOT (b.body ? 'leaveToken') OR d.guest_leave_hash = encode(sha256(convert_to(b.body->>'leaveToken','UTF8')),'hex'))
  UNION ALL
  SELECT b.request_key, b.trip_id, r.trip_id
  FROM registration_bodies b JOIN ride_requests r ON r.id::text = b.body->>'id'
  WHERE b.body - ARRAY['id','mutationVersion','operation','leaveToken','passSaved','passExpiresAt'] = '{}'::jsonb
    AND (NOT (b.body ? 'leaveToken') OR r.guest_leave_hash = encode(sha256(convert_to(b.body->>'leaveToken','UTF8')),'hex'))
    AND (NOT (b.body ?| ARRAY['passSaved','passExpiresAt']) OR
      (b.body ? 'leaveToken' AND ((
        b.body->'passSaved' = 'false'::jsonb AND NOT (b.body ? 'passExpiresAt')
      ) OR (
        b.body->'passSaved' = 'true'::jsonb AND jsonb_typeof(b.body->'passExpiresAt') = 'number'
        AND b.body->>'passExpiresAt' ~ '^[0-9]{1,16}$'
      ))))
), valid_successes AS (
  SELECT request_key FROM entity_candidates
  GROUP BY request_key HAVING count(*) = 1 AND bool_and(stored_trip = entity_trip)
  UNION
  -- For version-only writes the body carries no entity proof. Their stored
  -- association must exist and replay checks it against the exact route.
  SELECT e.request_key FROM envelopes e JOIN trips t ON t.id = e.trip_id
  WHERE e.http_status = 200 AND e.body - ARRAY['mutationVersion','operation'] = '{}'::jsonb
  UNION
  SELECT e.request_key FROM envelopes e JOIN match_previews p ON p.id::text = e.body->>'previewId'
  WHERE e.http_status = 200 AND p.trip_id = e.trip_id
    AND e.body - ARRAY['previewId','mutationVersion','matchedCount','totalCost','costUnit','operation'] = '{}'::jsonb
    AND jsonb_typeof(e.body->'matchedCount') = 'number' AND e.body->>'matchedCount' ~ '^[0-9]{1,10}$'
    AND jsonb_typeof(e.body->'totalCost') = 'number' AND e.body->>'totalCost' ~ '^[0-9]{1,16}$'
    AND (NOT (e.body ? 'costUnit') OR e.body->'costUnit' = '"detour_seconds"'::jsonb)
    AND e.request_fingerprint = encode(sha256(convert_to(
      '["request-v1","POST","/api/trips/' || p.trip_id::text || '/match/commit",{"previewId":"' || p.id::text || '"}]','UTF8')),'hex')
)
-- A historical error can carry free-form diagnostics that cannot be inferred
-- from a fingerprint. Keep only the terminal outcome and original status.
UPDATE mutation_receipts r
SET payload_state = 'redacted', response_json = 'null'::jsonb, trip_id = NULL
WHERE r.auth_scope = 'historical' AND r.payload_state = 'live'
  AND NOT EXISTS (SELECT 1 FROM valid_successes v WHERE v.request_key = r.request_key);
