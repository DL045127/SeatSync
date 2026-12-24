#!/usr/bin/env bash
# Run from the repository. Both containers share an isolated loopback with
# no published ports. The repository is mounted read-only.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cluster="groupride-upgrade-$$"
docker run --rm -d --network none --name "$cluster" \
  -e POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 \
  -v "$repo:/workspace:ro" \
  -v "$repo/db/init.sql:/docker-entrypoint-initdb.d/01-groupride.sql:ro" \
  -e POSTGRES_PASSWORD=fictional-upgrade-only postgres:18.7-bookworm -p 55432 >/dev/null
trap 'docker stop "$cluster" >/dev/null 2>&1 || true' EXIT

pg() { docker exec -i "$cluster" "$@"; }
ready=false
for ((attempt=0; attempt<40; attempt++)); do
  if pg pg_isready -q -h 127.0.0.1 -p 55432 -U postgres; then ready=true; break; fi
  sleep 1
done
if [[ $ready != true ]]; then docker logs "$cluster"; exit 1; fi

psql_in() { pg psql -X -p 55432 -U postgres -v ON_ERROR_STOP=1 "$@"; }

# Build the 014 baseline with the same migration checksums as an installed app.
psql_in -q groupride_test <<'SQL'
SET ROLE groupride_setup;
CREATE TABLE schema_migrations (
  name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);
SQL
for file in "$repo"/db/migrations/*.sql; do
  name=$(basename "$file")
  [[ $name < 015_ ]] || break
  checksum=$(pg sha256sum "/workspace/db/migrations/$name")
  psql_in -1q -v name="$name" -v checksum="${checksum%% *}" -v file="/workspace/db/migrations/$name" groupride_test <<'SQL'
SET ROLE groupride_setup;
\i :file
INSERT INTO schema_migrations(name,checksum) VALUES (:'name',:'checksum');
SQL
done

psql_in -q groupride_test <<'SQL'
SELECT pg_read_file('/workspace/data/zones.json') AS dataset \gset
SET ROLE groupride_setup;
INSERT INTO zones SELECT id,label FROM jsonb_to_recordset(:'dataset'::jsonb->'zones') AS z(id text,label text);
INSERT INTO zone_costs SELECT driver_zone_id,passenger_zone_id,cost
FROM jsonb_to_recordset(:'dataset'::jsonb->'costs') AS c(driver_zone_id text,passenger_zone_id text,cost integer);
INSERT INTO trips(id,invite_id,name,destination_label,depart_at,expires_at)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  'Upgrade fixture','Fictional venue','2099-01-01T00:00:00Z','2099-01-02T00:00:00Z');
INSERT INTO drivers (id,trip_id,zone_id,name,seat_capacity,active) VALUES
  ('10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','north','Fixture driver',2,true),
  ('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','east','Withdrawn driver',1,false);
INSERT INTO ride_requests (id,trip_id,zone_id,name,active) VALUES
  ('10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000001','east','Fixture passenger',true),
  ('10000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000001','north','Withdrawn passenger',false);
WITH result(body) AS (VALUES ('{"assignments":[{"passengerId":"10000000-0000-4000-8000-000000000007","driverId":"10000000-0000-4000-8000-000000000005","cost":7}],"unassignedPassengerIds":[],"matchedCount":1,"totalCost":7}'::jsonb))
INSERT INTO match_previews (id,trip_id,base_version,algorithm_version,optimal_result,greedy_result)
SELECT '10000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000001',2,'zone-fixture',body,body
FROM result;
UPDATE trips SET status='assigned',version=3,plan_version=3,committed_at=now(),
  committed_preview_id='10000000-0000-4000-8000-000000000009',algorithm_version='zone-fixture';
INSERT INTO assignments (trip_id,request_id,driver_id,pickup_cost,committed_version)
VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000005',7,3);
INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id)
VALUES ('10000000-0000-4000-8000-000000000003',
  encode(sha256(convert_to('["request-v1","POST","/api/trips",{"departAt":"2099-01-01T00:00:00.000Z","destinationLabel":"Fictional venue","name":"Upgrade fixture"}]','UTF8')),'hex'),
  'applied',201,'{"id":"10000000-0000-4000-8000-000000000001","mutationVersion":0,
  "operation":{"key":"10000000-0000-4000-8000-000000000003","outcome":"applied"}}',
  '10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000004','fictional-rejection','not_applied',422,
  '{"error":{"message":"discard this diagnostic"},"operation":{"key":"10000000-0000-4000-8000-000000000004","outcome":"not_applied"}}',
  '10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000010',
  encode(sha256(convert_to('["request-v1","POST","/api/trips/10000000-0000-4000-8000-000000000001/match/commit",{"previewId":"10000000-0000-4000-8000-000000000009"}]','UTF8')),'hex'),
  'applied',200,'{"previewId":"10000000-0000-4000-8000-000000000009","mutationVersion":3,"matchedCount":1,"totalCost":7,
  "operation":{"key":"10000000-0000-4000-8000-000000000010","outcome":"applied"}}',
  '10000000-0000-4000-8000-000000000001');
SQL

pg pg_dump -p 55432 -U postgres -Fc -f /tmp/pre-auth.dump groupride_test
psql_in -q postgres <<'SQL'
ALTER DATABASE groupride_test RENAME TO auth_source;
CREATE DATABASE groupride_test OWNER groupride_setup;
REVOKE CONNECT, TEMPORARY ON DATABASE groupride_test FROM PUBLIC;
GRANT CONNECT ON DATABASE groupride_test TO groupride_app;
CREATE DATABASE auth_rollback OWNER groupride_setup;
SQL

restore() { pg pg_restore --exit-on-error -p 55432 -U postgres -d "$1" /tmp/pre-auth.dump; }
restore groupride_test
restore auth_rollback
projection="
SELECT jsonb_build_object(
  'trip', (SELECT to_jsonb(t)-'organizer_id' FROM trips t),
  'drivers', (SELECT jsonb_agg(d ORDER BY id) FROM drivers d),
  'passengers', (SELECT jsonb_agg(r ORDER BY id) FROM ride_requests r),
  'assignments', (SELECT jsonb_agg(a ORDER BY request_id) FROM assignments a),
  'previews', (SELECT jsonb_agg(p ORDER BY id) FROM match_previews p),
  'receipts', (SELECT jsonb_agg(jsonb_build_array(request_key,request_fingerprint,http_status,outcome,
    CASE WHEN outcome='applied' THEN response_json END) ORDER BY request_key)
    FROM mutation_receipts WHERE request_key::text LIKE '10000000-%')
)"
before=$(psql_in -At auth_source -c "$projection")
test "$before" = "$(psql_in -At groupride_test -c "$projection")"
test "$before" = "$(psql_in -At auth_rollback -c "$projection")"
test "$(psql_in -At auth_rollback -c "SELECT count(*) FROM schema_migrations")" = 14
test "$(psql_in -At auth_rollback -c "SELECT to_regclass('public.organizer_sessions') IS NULL")" = t

# Prove the old writer could connect, drain it, then require a password
# rejection on the same TCP endpoint before admitting the replacement.
writer() {
  pg env PGPASSWORD="$1" psql -X -w -h 127.0.0.1 -p 55432 -U groupride_app -At groupride_test -c 'SELECT count(*) FROM trips'
}
test "$(writer local_app)" = 1
test "$(psql_in -At postgres -c "SELECT count(*) FROM pg_stat_activity WHERE usename='groupride_app'")" = 0
psql_in -q postgres -c "ALTER ROLE groupride_app PASSWORD 'isolated_replacement'"
if denial=$(writer local_app 2>&1); then exit 1; fi
[[ "$denial" == *"password authentication failed"* ]]
test "$(writer isolated_replacement)" = 1
echo "Retired writer rejected and replacement authenticated."

git -C "$repo" archive 72e93736cd1f6aa8840a59d13dfebc008b7d8c89 src data package.json |
docker run --rm -i --network "container:$cluster" -v "$repo:/workspace:ro" -w /workspace \
  -e GROUPRIDE_EMAIL_MODE=off -e GROUPRIDE_AUTH_ORIGIN=http://127.0.0.1:3000 \
  -e GROUPRIDE_ISOLATED_UPGRADE=1 node:26-bookworm@sha256:46b1474ea201f33d5e7e48161021d9951de265d886ec0e638ebfb430ac3e84be \
  node --input-type=module --eval '
    import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
    import { execFileSync } from "node:child_process";
    import assert from "node:assert/strict";
    import { registerHooks } from "node:module";
    import ts from "typescript";
    // Use the lockfile TypeScript compiler without host-native esbuild binaries.
    registerHooks({ load(url, context, next) {
      if (!url.startsWith("file:") || !url.endsWith(".ts")) return next(url, context);
      const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext }
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    } });
    // Run the pre-auth service against the separately restored 014 copy
    // before accepting any writes. The archive stays inside this container.
    mkdirSync("/prior");
    execFileSync("tar", ["-x", "-C", "/prior"], {stdio:["inherit","inherit","inherit"]});
    symlinkSync("/workspace/node_modules", "/prior/node_modules");
    const { createPool } = await import("/prior/src/db/pool.ts");
    const { getTripSnapshot } = await import("/prior/src/trips/service.ts");
    const prior = createPool("postgresql://groupride_app:isolated_replacement@127.0.0.1:55432/auth_rollback", 1);
    try {
      const trip = await getTripSnapshot(prior, "10000000-0000-4000-8000-000000000001");
      assert.equal(trip.status, "assigned");
      assert.equal(trip.inviteId, "10000000-0000-4000-8000-000000000002");
      assert.deepEqual(trip.assignments, [{
        driverId: "10000000-0000-4000-8000-000000000005",
        requestId: "10000000-0000-4000-8000-000000000007", pickupCost: 7
      }]);
    } finally { await prior.end(); }
    console.log("Prior service read the restored plan and invitation.");
    await import("./scripts/check-auth-upgrade.ts");
  '
test "$before" = "$(psql_in -At groupride_test -c "$projection")"
printf 'Isolated backup, guarded upgrade, owned replay, complete saved-plan comparison and pre-cutover rollback passed.\n'
