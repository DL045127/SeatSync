# GroupRide

Carpool coordination for organization events: create a trip, register drivers and passengers, preview assignments, commit them, and recover when availability changes.

**Local release verified on Node 26.14.0.** AUTH-4 passed for the direct loopback pilot through `163e73d`, recorded at `1ee6806`. Organizers sign in by email. Guests use an invitation without signing in. Public hosting and independent student review remain open. [Release evidence](docs/EVIDENCE.md#auth-4-integrated-verification) · [Current handoff](WORKPLAN.md#current-handoff--update-at-every-stopping-point)

[Manual UX walkthrough](#manual-ux-walkthrough) · [Offline demo](#offline-organizer-demo) · [Resend session](#manual-testing-with-resend) · [Automated tests](#automated-tests) · [Cutover rehearsal](#organizer-accounts)

## Documentation

- [Workplan and current handoff](WORKPLAN.md): start here for the next task, implementation checkpoints, release gates, and progress tracking.
- [Agent instructions](AGENTS.md): repository conventions, verification, evidence, and handoff requirements for coding agents.
- [Selected initial architecture](docs/ARCHITECTURE.md): component choices, contracts, alternatives and tradeoffs, acceptance checks, comparison experiments, and implementation roadmap.
- [Address and account architecture](docs/ARCHITECTURE-v2.md) covers the shipped address workflow, trip-local routing reuse and shared-pickup pricing and organizer authentication, as well as the whole-route proposal.
- [Project evidence](docs/EVIDENCE.md): validation results, agent and human work records, design decisions, the debugging case and attribution.
- [Course specification](PROJECT_SPEC.md): supplied requirements and final acceptance checklist.

GroupRide uses Next.js and PostgreSQL with explicit SQL transactions. Automatic previews maximize passenger coverage, then minimize cost. Min-cost flow supplies the maximum rider count and the lowest-cost assignment under per-rider pricing. When an address trip lets one car serve multiple riders at a stop, a bounded HiGHS worker starts from that assignment and minimizes one charge per car and distinct pickup coordinate at the same rider count. Organizers can register participants, preview and edit plans, save against the reviewed matching version, and retry uncertain writes with the original request key.

## Setup and demonstration

### Choose a database first

| Goal | Database | Data lifetime |
|---|---|---|
| Develop, rehearse offline or keep existing demo trips | `groupride_demo` | Normal launches preserve active trips. Both `npm run demo` and `npm run demo:reset` erase this database. |
| Reproduce the local Resend session | `groupride_test` | Disposable. Stop automated checks first. A later test run can erase accounts, sessions and trips. |
| Run regression suites | `groupride_test` | Stop manual testing first. Run suites serially. |

Never point these commands at a shared or production database. Fixture mail and SMTP each bind their own dataset to a mail mode and key fingerprints. Do not change modes or generate replacement keys on a bound dataset. Use the original settings or a separate disposable dataset. Address fixtures are independent of the email mode.

### First checkout

Use Node 26.14.0 (`.node-version`), npm and Docker Compose. Run from the repository root in a POSIX shell. Stop any local app before replacing dependencies, migrating or rebuilding. Keep existing environment files. The example credentials are for the local Compose service on port 55432.

```sh
node --version
test -f .env || cp .env.example .env
npm ci
docker compose config --quiet
docker compose up -d --wait db
```

Migrate only the selected target while its app is stopped. `npm run db:migrate` selects demo. `npm run db:migrate -- test` selects test. Both apply migrations through 019 and check the dataset. Back up valued data first. Setup scripts read `.env`. Next.js also reads `.env.local`. An existing checkout may need the new auth variables even when database URLs are already present.

If you already have a running manual session, go straight to the [walkthrough](#manual-ux-walkthrough). Do not run migration, setup or reset commands while using that session.

### Local development

For work on the signed-out UI, guest links or an existing legacy trip, use these commands with the demo database. The explicit environment overrides keep this run offline. The example's default mail mode, `off`, disables new email sign-ins. Follow the next section to create trips.

```sh
npm run db:migrate
GROUPRIDE_EMAIL_MODE=off GROUPRIDE_AUTH_ORIGIN=http://127.0.0.1:3000 GROUPRIDE_ADDRESS_PROVIDER=fixture npm run dev
```

### Offline organizer demo

Use a fresh or fixture-bound **demo** dataset. Keep its original keys if previously configured. For a fresh demo, generate two independent keys once in the ignored local directory. The command refuses to overwrite the file.

```sh
mkdir -p .groupride-local
node --input-type=module <<'NODE'
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const keys = ["AUTH", "RATE"].map(name =>
  "GROUPRIDE_" + name + "_HMAC_KEY=" + randomBytes(32).toString("base64url"));
writeFileSync(".groupride-local/manual-demo-keys.env", keys.join("\n") + "\n",
  { mode: 0o600, flag: "wx" });
NODE
```

For each launch, use the following block with the generated demo keys. Keep the terminal open. Use Ctrl+C to stop the app. No reset is needed.

```sh
npm run db:migrate && npm run build && (
  set -a
  . ./.groupride-local/manual-demo-keys.env || exit 1
  set +a
  GROUPRIDE_AUTH_KEY_VERSION=1 GROUPRIDE_RATE_KEY_VERSION=1 \
  GROUPRIDE_AUTH_ORIGIN=http://127.0.0.1:3000 GROUPRIDE_EMAIL_MODE=fixture \
  GROUPRIDE_AUTH_FIXTURE_LOCAL=1 GROUPRIDE_ADDRESS_PROVIDER=fixture npm start
)
```

Open [sign-in](http://127.0.0.1:3000/sign-in), enter `organizer@example.test` and choose **Email a code**. In a second terminal, read the file matching the request label in `.groupride-local/demo-auth-mail/` (or under your configured `GROUPRIDE_LOCAL_DIR`). For example, replace `LABEL` in `cat .groupride-local/demo-auth-mail/LABEL.json`. Enter all six digits in the same browser and select **Verify code**. Keep the code private.

### Manual testing with Resend

This reproduces the local UX session on **groupride_test** with real email and fictional locations. The earlier live verification used the Resend account's authorized inbox. For this checkout reuse `.groupride-local/manual-test-keys.env` and the ignored `.env.local` entry `RESEND_API_KEY`. On a fresh, unbound test database generate the test key file once using the generator above with `manual-test-keys.env` as its filename. Never reuse demo keys. Do not run this against a fixture-bound database.

Stop the previous app first. The launcher maps the test URL and Resend settings into the child process without changing the demo configuration. Requesting a code in the UI sends a real message. Use only the authorized inbox with the onboarding sender.

```sh
npm run db:migrate -- test && npm run build && \
node --env-file=.env --env-file=.env.local --env-file=.groupride-local/manual-test-keys.env --input-type=module <<'NODE'
import { spawn } from "node:child_process";
const { TEST_DATABASE_URL, RESEND_API_KEY } = process.env;
if (!TEST_DATABASE_URL || !RESEND_API_KEY) throw new Error("Missing test URL or Resend key");
const env = {
  ...process.env, DATABASE_URL: TEST_DATABASE_URL, GROUPRIDE_USE_TEST_DATABASE: "1",
  GROUPRIDE_ADDRESS_PROVIDER: "fixture", GROUPRIDE_EMAIL_MODE: "smtp",
  GROUPRIDE_AUTH_ORIGIN: "http://127.0.0.1:3000",
  GROUPRIDE_AUTH_KEY_VERSION: "1", GROUPRIDE_RATE_KEY_VERSION: "1",
  GROUPRIDE_SMTP_FROM: "onboarding@resend.dev", GROUPRIDE_SMTP_HOST: "smtp.resend.com",
  GROUPRIDE_SMTP_PORT: "465", GROUPRIDE_SMTP_TLS: "implicit",
  GROUPRIDE_SMTP_USER: "resend", GROUPRIDE_SMTP_PASSWORD: RESEND_API_KEY
};
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start",
  "--hostname", "127.0.0.1", "--port", "3000"], { env, stdio: "inherit" });
server.on("exit", code => { process.exitCode = code ?? 1; });
NODE
```

Open [sign-in](http://127.0.0.1:3000/sign-in) and use your own authorized inbox. Check the request label before entering the code. To check readiness without sending mail, run `curl -i http://127.0.0.1:3000/api/health`. Expect HTTP 200, status `ready` and `X-GroupRide-Address-Provider: fixture`. Health alone does not verify mail delivery.

### Manual UX walkthrough

1. Open [GroupRide](http://127.0.0.1:3000/) using one of the two launch modes above. Choose **Sign in to get started**. The email code works for new and returning organizers. After verification, the app opens **My Trips**. If you already have a session, opening the sign-in page also takes you there. Select **Create trip** to open the dialog. Try closing it with **×** or Escape, then reopen it. Choose a future departure and confirm the time zone.
2. For a simple first run, use **Zones** and follow the [guest and departure walkthrough](#manually-test-guest-registration-and-departure). For **Addresses**, use Event Hall, Driver Start Delta and Pickup Alpha as in the [fixture example](#address-trips-with-the-offline-fixture-checkpoint-a-verified).
3. Copy the invite into a separate private browser window on this computer. Confirm a guest can join without organizer access. Keep the private registration link separate from the shared invite.
4. Preview, edit if desired, save and reload. Reopen the trip from **My Trips**. Check the guest’s assignment, then withdraw the guest and verify that the old plan clears. Rematch.
5. From the trip dashboard, open the profile dropdown and choose **View profile**. Use the upper-left arrow to return to the dashboard. Reopen the profile and press browser Back to confirm it returns to the same trip. Use the arrow again to return to **My Trips**, then choose **Sign out** from the profile dropdown. Press Back and confirm that a previous signed-in organizer page returns you to sign-in. Sign back in and confirm your active trip returns. Try a narrow phone viewport. Record confusing steps without including email codes, personal addresses or private links.
6. On a disposable trip, choose **Delete** in **My Trips**. Cancel first and check the trip stays listed. Confirm deletion and check that the trip disappears and the invite no longer works. Deletion is irreversible. If confirmation is interrupted, use **Retry deletion** in the same tab.

### Continuous integration and deployment

[GroupRide CI](.github/workflows/ci.yml) runs on pull requests into `main`, merge queues, pushes to `main` and manual dispatch. Three GitHub-hosted runners install the locked dependencies using the version in `.node-version`. The **GroupRide checks** job requires all three suites to pass.

| Suite | Checks |
|---|---|
| Code | Setup guards, ESLint, TypeScript, units and matching |
| PostgreSQL | Fresh Compose database, migrations, database smoke test and full concurrency suite |
| Browser | Independent Compose database, production build, authentication, readiness and Chromium workflows |

CI uses `.env.example`, local test mail and offline provider doubles. Never add Neon, Resend, Geoapify or application keys to the test jobs. Browser failure output is limited to test locations because traces and assertion dumps can contain guest links. Reproduce failures with the [local commands](#automated-tests).

**Merge policy.** After the first successful pull request run, require a pull request and the **GroupRide checks** status from GitHub Actions in a branch rule for `main`. Require the branch to be current before merging. A direct push can trigger Vercel before the push checks finish. Check the repository settings separately because the workflow cannot enforce branch protection.

**Deployment.** Vercel's existing Git integration deploys `main` to protected staging. Keep hosted migrations manual using the [hosted database procedure](#hosted-postgresql-setup). The [deployment check](.github/workflows/deployment-check.yml) listens for the Vercel bot's final commit status on the current `main` revision. It can also be run from Actions on `main`. It fails on a failed deployment or missing Vercel Authentication at the fixed staging hostname. Without `STAGING_PROBE_SECRET` the summary explicitly reports protection only. If an operator authorizes a Vercel automation bypass, store it as that Actions secret for the staging probe. The probe then requires the health route to report ready and Geoapify mode. It sends the header only to the fixed HTTPS health URL and never follows redirects. Do not use the cron, database or Geoapify credentials for this purpose. This check reports failures after deployment. Rollback and public release remain manual.

[Weekly maintenance](.github/workflows/scheduled-tests.yml) runs Mondays at 09:23 UTC and on demand. It checks npm advisories at high severity or above and runs the matching evaluation independently. [Dependabot](.github/dependabot.yml) proposes weekly npm and Actions updates for review.

### Automated tests

Stop all GroupRide servers first, including the manual Resend session. These commands use the disposable **test** database and can replace its contents. Run one at a time and stop on failure. The production browser suite uses port 3100, readiness uses 3102 and the auth probe uses 3103. Install Chromium once per Playwright installation.

```sh
npx playwright install chromium
npm run db:migrate -- test
npm run test:setup
npm run lint
npm run typecheck
npm run test:unit
npm run test:matching
npm run test:database
npm run test:concurrency
npm run build
npm run test:auth-http
npm run test:readiness
npm run test:e2e
```

The [AUTH-4 record](docs/EVIDENCE.md#auth-4-integrated-verification) covers two setup checks, 502 unit tests, 80 matching tests, one database check, 358 concurrency-suite cases and 63 Chromium cases. Readiness checks production 200, intentional dataset drift 503 and development 200 after reset. The browser suite builds and resets its own test server. The auth probe uses a local mailbox. See [organizer accounts](#organizer-accounts) for isolated upgrade and rollback verification.

For W5 evaluation, `npm run eval:matching` runs the exact-size classes and 100 oracle seeds. On the dense 20-driver, 50-passenger fixture it checks each measured plan against the expected 50 matches at cost 113. The output in `eval/d1-matching.json` retains 100 timings per solver in acquisition order under `maxBoundTiming`. The median and p95 are the 50th and 95th values after sorting each array. With the designated `groupride_test` database free, `npm run eval:concurrency` runs D-2. After `npm run build`, `npm run eval:responsiveness` starts the production server on port 3100 and writes `eval/p01-responsiveness.json`. Both database experiments reset `groupride_test`. P-01 verifies the persisted 20-driver/50-passenger roster before timing, ends the measured window the instant the preview load finishes (classifying competing requests by start time against that boundary), requires 100 distinct freshly-computed previews each with a finite matcher duration, and records competing GET/PATCH latency, matcher duration, cache hits and event-loop delay. The `roster`, `duplicate`, `preview`, and `edits` values of `P01_NEGATIVE_CONTROL` each produce a failing run and write `eval/p01-control.json`. Observed on this host (Node 24, commit `8f3187a`): D-1 oracle 100/100, solver p95 ≈ 1.8 ms; D-2 both variants `STALE_VERSION` with the full blocking interval; P-01 roster `20d/50p`, 100 fresh previews, competing under-load p95 ≈ 12 ms, increase ≈ 2 ms.

If readiness stops with deliberate dataset drift, first stop its test server. Only if you intend to replace all disposable test data, use `npm run demo:reset -- test`. Omitting `-- test` selects the demo database.

### Shared deployment

The current configuration supports the direct-loopback pilot. Shared hosting requires verified HTTPS ingress, a dedicated database target and a staging rehearsal. See the [deployment readiness steps](WORKPLAN.md#shared-deployment-readiness).

`GROUPRIDE_ENVIRONMENT` selects `local`, `staging`, or `production` independently of Next.js build mode. Existing local configurations can omit it. In a dedicated Vercel staging project, keep Deployment Protection set to Vercel Authentication for All Deployments. Enable access to Vercel system environment variables and set `GROUPRIDE_ENVIRONMENT=staging` in the Vercel environment used by that project. A protected Vercel Production deployment can run the GroupRide staging profile. Use one stable HTTPS hostname for `GROUPRIDE_AUTH_ORIGIN`, with no trailing slash. `GROUPRIDE_TRUSTED_ORIGINS` can be omitted. If set, it must match that origin exactly. Browse through the configured origin for organizer and guest workflows. The local migration, reset and key rotation commands remain local-only. [Vercel project settings](https://vercel.com/docs/project-configuration/project-settings)

Staging and production create address trips only. Before deploying this revision set `GROUPRIDE_ADDRESS_PROVIDER=geoapify`, `GEOAPIFY_API_KEY` and an independent `GROUPRIDE_SELECTION_SECRET` (at least 32 random bytes encoded as unpadded base64url). Use sensitive server variables for both secrets and keep them separate across environments. Do not expose them in preview builds or client code. An old Zones-only build rejects the new settings. Roll back to its original deployment with matching configuration if necessary.

Verify the approved Geoapify credit budget and use public landmarks for staging. Check that the creation dialog and `/create` show Venue without a trip-type selector, then select an address, register guests, preview a route and save. Verify provider attribution and quota handling. Keep personal pickup data out of staging pending ISSUE-111. [Live pilot instructions](#checkpoint-d-pilot-rehearsal)

Use the pooled Neon `DATABASE_URL` and pinned `GROUPRIDE_NEON_ENDPOINT` below, and create independent staging authentication keys and versions using the [offline organizer setup](#offline-organizer-demo). Set `GROUPRIDE_EMAIL_MODE=smtp` and supply `GROUPRIDE_SMTP_FROM` on the verified Resend domain plus `GROUPRIDE_SMTP_HOST=smtp.resend.com`, `GROUPRIDE_SMTP_PORT=465`, `GROUPRIDE_SMTP_TLS=implicit`, `GROUPRIDE_SMTP_USER=resend` and `GROUPRIDE_SMTP_PASSWORD` containing the staging key. Keep runtime credentials and authentication keys in Vercel secrets. Keep fixture and test overrides out of the hosted environment. [Resend SMTP](https://resend.com/docs/send-with-smtp)

The hosted startup and ingress paths have local regression coverage. The Vercel and Neon runtime, Vercel header provenance, approved hosted delivery and second-device guest verification remain open. Before sharing invitations, verify the deployed behavior and close the hosted request-log review. [Deployment gates](WORKPLAN.md#shared-deployment-readiness)

Locally, when the address provider is off, the creation dialog and standalone form offer Zones. A fresh authenticated address creation receives a terminal response. A matching authorized retry still replays its previous receipt. The [production authentication probe](#organizer-accounts) verifies this using fixture email. The ISSUE-207 legacy demo commands remain outside the regression gate. Public release requires explicit approval at DEPLOY-6.

#### Hosted PostgreSQL setup

Use separate Neon PostgreSQL 18 projects and credentials for staging and production. Work on staging first. In the staging project, use the administrative role to create `groupride_setup` and `groupride_app` as ordinary SQL login roles with distinct passwords and no role memberships or elevated attributes. Use the provider's password-management flow or `psql`'s interactive `\password` to set credentials. Create `groupride_staging` owned by `groupride_setup`. If needed to assign ownership, grant the administrative login permission to set the setup role. In that database, revoke public access and creation privileges and grant the app role only `CONNECT` and `USAGE` as shown below. Shipped migrations add the application grants. Use `groupride_production` only in the separate production project. [Neon role guidance](https://neon.com/docs/security/security-overview)

```sql
REVOKE ALL ON DATABASE groupride_staging FROM PUBLIC;
GRANT CONNECT ON DATABASE groupride_staging TO groupride_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO groupride_app;
```

Set these values in a private operator environment or load them from a private file outside the checkout with Node's `--env-file` option. The hosted CLI reads the process environment. Keep the direct migration credential out of the web service.

| Variable | Staging value |
|---|---|
| `GROUPRIDE_ENVIRONMENT` | `staging` |
| `GROUPRIDE_NEON_ENDPOINT` | Direct Neon hostname for the designated compute |
| `GROUPRIDE_MIGRATION_DATABASE_URL` | Direct endpoint, role `groupride_setup`, database `groupride_staging`, query `sslmode=verify-full` |
| `DATABASE_URL` | Matching `-pooler` endpoint, role `groupride_app`, database `groupride_staging`, query `sslmode=verify-full` |

Run `npm run db:hosted -- migrate` with writers drained and runtime connections disconnected. Then run `npm run db:hosted -- check` through the pooled endpoint. Record the first check after Neon reports suspension, a warm rerun and concurrent use within the pilot's connection budget. The check reports elapsed time and verifies the ledger and zone dataset. Run the release rehearsal using a direct PostgreSQL 18 `pg_dump` and `pg_restore` against a fresh isolated restore branch or database, with corresponding roles and grants. Keep the backup out of Git. The local equivalent, `node --import tsx scripts/check-hosted-db.ts`, creates its own disposable PostgreSQL and tests migration, privileges and a portable restore. Hosted operation has its own verification gate.

#### Hosted scheduled cleanup

Before deploying to a working staging database, set a separate `CRON_SECRET` in the project's Vercel environment. Use 64 lowercase hexadecimal characters from `openssl rand -hex 32` and store the value as a Secret. `vercel.json` defines the `groupride-cleanup` Vercel Schedule at the top of each UTC hour. Its POST handler checks that secret before invoking cleanup. The Vercel Production environment starts a new static schedule automatically, including in a dedicated project that runs GroupRide's `staging` profile. Preview schedules start inactive. [Vercel Schedules](https://vercel.com/docs/schedules/concepts) · [Path authentication](https://vercel.com/docs/schedules/handle-runs#path-targets)

Keep project protection enabled. Once Neon is ready, use **Schedules → groupride-cleanup → Run now** and confirm the request reaches the handler under the existing protection settings. Verify a `scheduled_cleanup` log entry or HTTP response with `status: complete`, inspect deletion counts against fictional test records, then observe an automatic hourly run. `backlog: true` means eligible records remain for a subsequent bounded run. `already_running` and `dataset_busy` indicate skipped invocations. A failed run returns 503 and can be run again after the cause is corrected. Request-time expiry continues throughout. [Managing schedules](https://vercel.com/docs/schedules/manage)

Run the focused local database regression with `npm run test:concurrency -- maintenance.integration.test.ts` after stopping local GroupRide servers. It resets only the designated test database. Route authentication and schedule configuration also run in `npm run test:unit`.

#### Hosted abuse limits and log review

Migration 019 adds app-side admission limits for fresh organizer trip creation, guest registration and matching submissions. A 429 includes `Retry-After`; organizer creation and guest registration keep the original pending request so it can be retried after the wait. Committed receipt recovery still uses the original key. Run the focused database check with `npm run test:concurrency -- hosted-admission.integration.test.ts` using the designated test database.

Keep staging protected and use fictional records while checking request logs and traces. Copy a new invitation from the trip dashboard. The shared link uses `/join#invite=…` and a private registration link adds its separate `leave` credential to the fragment. Both open without a GroupRide account. The browser sends credentials in JSON POST bodies to fixed `/api/guest/…` endpoints. Older `/join/:inviteId` and `/api/invites/:inviteId/…` paths are available only in the local profile.

Complete ISSUE-212 before distributing staging invitations. Open a fictional invite on a second device with the intended staging access, register, reopen the private link, and leave. Check request logs, traces, and any exports for both credentials, including the POST payloads. Copy fresh links from fresh staging trips if earlier tokens may have appeared in a hosted request path. Copying a link again for the same trip changes its format and keeps its credential. Stage verification must also measure visible versus hidden tabs, inspect sender and function usage, and validate edge limits that cover malformed or unauthorized traffic before it reaches the application. [Vercel runtime logs](https://vercel.com/docs/logs/runtime) · [URI fragments](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment) · [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

### Organizer accounts

Organizer accounts support email sign-in, My Trips and explicit claiming of active legacy trips. Invitations remain account-free. Use the [migration command for your chosen database](#first-checkout) before starting the app. Set `GROUPRIDE_AUTH_ORIGIN` to the exact listening origin. Mail mode `off` preserves valid sessions and legacy or guest access while disabling email sign-in. [Organizer account contract](docs/ARCHITECTURE-v2.md#14-organizer-accounts-and-trip-recovery)

Use the [offline organizer demo](#offline-organizer-demo) for a fictional identity or the [Resend walkthrough](#manual-testing-with-resend) for a real inbox. Each mode needs its own dataset.

Verified offline checks on the designated test database:
```sh
npm run test:concurrency -- tests/concurrency/auth-ownership.integration.test.ts tests/concurrency/mutations.integration.test.ts tests/concurrency/preview-commit.integration.test.ts tests/concurrency/auth-sessions.integration.test.ts tests/concurrency/auth-smtp.integration.test.ts
npm run build
npm run test:auth-http
npm run test:readiness
```

The HTTP check creates temporary fictional fixture identities and sends no live mail. It rejects a mismatched SMTP launch and uses browser-generated requests, inter-tab Web Locks and persistent Chromium profile recovery. An authenticated browser request creates and lists an owned trip. An old protocol request and an uncredentialed legacy request cannot read that trip. Both enabled email modes currently require an explicit direct HTTP loopback bind on 127.0.0.1 and matching configured origin/port. It resets only the designated test database. One authorized recipient received a Resend verification code and signed in on the local production build. [Live sign-in evidence](docs/EVIDENCE.md#auth-4-resend-delivery-check) covers that recipient only. Public HTTPS and proxy ingress are outside the verified configuration.

To run the populated legacy upgrade and rollback rehearsal, install the lockfile dependencies and run from the repository root:

```sh
bash scripts/check-auth-upgrade.sh
```

The script requires Docker and the pre-auth Git revision `72e9373` locally. It uses disposable PostgreSQL 18.7 and Node 26 containers on a network-isolated loopback. The prior trip service reads the saved assignment and invitation from a separate restore at migration 014. The rehearsal rotates the isolated writer password, verifies old and new credentials, rejects startup at 015, applies the current migration ledger, claims the trip and replays its existing Save receipt. It compares the persisted plan, roster and assignments.

For cutover, stop all writers and automatic restarts, drain connections and retain a matching backup and application revision. Verify migration checksums, replacement credentials, protocol 2 access, guest invitations and owner recovery before admitting writes. Restore the matched backup and prior version only before accepting writes. After that point keep maintenance active and repair forward with an ownership-aware version. See the [rollout contract](docs/ARCHITECTURE-v2.md#operating-limits-and-rollout).

The local listener shares a source limit across users. Allow 60 seconds between requests for the same mailbox. Request a new code only if needed. Forwarded headers cannot grant separate allowances. Anyone controlling the mailbox can regain access. Keep fixture identities separate from real mail and restrict access to local audit output. The pilot retention limit is seven days.

### Create and reopen a trip

Sign in from the home page, then choose **Create trip**. Use **My Trips** to reopen active trips. An existing unclaimed trip opens from its original private organizer link. Select **Claim trip** and confirm the organizer account to add it to My Trips. After claim, managing the trip requires that organizer’s session. Existing invitations still work.

Select **Edit trip details** on the organizer dashboard to change the name or departure. The existing invite shows the new details when reopened, and saved rides stay assigned. A later departure extends the deletion deadline to at least 24 hours after the new departure. Earlier departures leave the deadline in place, and any longer extension is preserved.

New trips expire 24 hours after departure. If the departure has already passed at creation, the trip gets 24 hours from creation. The organizer dashboard shows the deletion time in UTC and offers **Extend by 24 hours** while the trip is active. Existing trips and the seeded starter trip keep their prior retention.

At expiry, the organizer and invite links stop serving trip data. The running app sweeps expired trips at startup and about once a minute. It deletes the roster, locations, previews, routing evidence and saved assignments. Same-key retries receive an expiry response. An optional remembered pickup has its own retention period, and any separately managed backups follow their own policy. Apply `npm run db:migrate` to the existing local database before starting this build.

Authenticated API callers can post directly to `/api/trips` with an `Idempotency-Key` UUID and the protocol, organizer and session headers. If creation's outcome is uncertain, retry with the original key and body under the same organizer account. [Request contract](docs/ARCHITECTURE-v2.md#14-organizer-accounts-and-trip-recovery)

### Share a trip invitation

On the dashboard of an active trip, select **Copy invite link** and share that link with participants. Guests open it, choose **Passenger** or **Driver**, and submit their details. A driver also enters available seats and, for an address trip, a detour limit per passenger. The limit is the maximum estimated extra drive to pick up that rider on the way to the venue. The visible organizer dashboard polls every two seconds when idle and checks again when the tab becomes visible. A newer matching version updates the roster and clears an older draft. [Polling and version guards](docs/ARCHITECTURE.md#5-public-api-request-identity-and-browser-state)

After registering through an invite, save the **Private registration link** on the confirmation screen. Open that link to check whether you are waiting for a plan, assigned, or have already left. While visible, an active registration checks for changes every five seconds and when you return to the tab. Click **Leave trip** to remove your own active registration. Guests who joined before this link was added can ask the organizer to remove them.

On a personal device, choose **Remember registration on this browser** after the status check. Anyone who uses this browser profile can then view the registration or leave the trip. Reopen the shared invitation to **View saved registration** or **Register someone else**. One registration can be saved per trip. Save a separate copy of the first private link before replacing it. **Forget saved registration** removes the browser shortcut and keeps the registration active. Close private tabs and clear browser history on a shared device.

If a private link is incomplete, use the saved registration if available or open the original full link. A link missing the entire private part looks like a shared invitation. If you already joined and have no saved link, ask the organizer to check the roster before registering again.

If you switch links before the registration confirmation appears, return to the shared invite in the same tab and click **Retry registration** to recover your confirmation and private link.

Keep dashboard and private registration links confidential. Anyone with the shared invitation can register. Use a separate browser profile on the same machine for the guest experience. Enabled email modes require direct HTTP loopback. Adding a trusted origin alone cannot enable remote sign-in. Review [operating limits and rollout](docs/ARCHITECTURE-v2.md#operating-limits-and-rollout) before shared hosting.

### Manually test guest registration and departure

Use the running [offline organizer demo](#offline-organizer-demo) or [Resend session](#manual-testing-with-resend). Stay on the same database throughout.

1. **Organizer** — Sign in at [GroupRide](http://127.0.0.1:3000/sign-in). Create a **Zones** trip with a name, destination and future departure. Keep the dashboard open and select **Copy invite link**.
2. **Guests:** Open the shared invite in separate guest browser profiles. Join as driver Dana with one seat in `north`, and as passenger Alex in `east`. Save each guest’s **Private registration link**. The shared invite should still show **Join this trip** when reopened.
3. **Organizer:** Bring the dashboard into view. Both names should appear automatically. Select **Preview**, open **View profile**, then press Back. Confirm the same preview is available and choose **Save plan**. Return to each open private link without reloading. Dana should see one assigned passenger and Alex should see a saved ride assignment.
4. **Passenger:** On Alex’s private link, click **Leave trip** and confirm. Switch back to the organizer dashboard without reloading. Within a polling interval (about two seconds), Alex should disappear, Dana should remain, and the status should read **Needs a new plan**. Reopen Alex’s saved link to see **You left the trip**.
5. **Driver:** Return to Dana’s private link. It should now say **Awaiting a saved plan from the organizer**. Leave and confirm. The visible organizer dashboard should show **No active drivers** and **No active passengers**.

If a departure reply is interrupted, reopen that guest’s private link in the same tab and select **Retry leaving**. The automated companion checks exercise delayed replies and retries against the designated test database: `npm run test:e2e -- invite-leave.spec.ts invite.spec.ts`.

### Run the invitation demo

Follow the [manual guest walkthrough](#manually-test-guest-registration-and-departure) for a visible demo. For automation, stop the manual app and run `npm run test:e2e` on the disposable test database. The suite includes verified organizer sign-in and account-free guest sessions.

**Known limitation (ISSUE-207).** The older `npm run demo:invites` opens a fresh browser and expects trip creation before signing in. The `npm run test:demo` configuration also lacks the current organizer fixture setup. Neither is a verified launch path for this release. [Tracking](WORKPLAN.md#bugs-and-open-issues)

### Address trips with the offline fixture (checkpoint A, verified)

The address fixture uses a [fictional catalog](data/fixture-places.json) and local driving times. It needs no Geoapify credentials. Organizer sign-in still applies. Only the fixture email mode keeps both sign-in and address search offline.

1. Start an [offline demo](#offline-organizer-demo) or [Resend session](#manual-testing-with-resend) and sign in.
2. Choose **Create trip** and **Trip type → Addresses**. Search for `event hall`, use the arrow keys to choose a result and press Enter.
3. Confirm the departure, create the trip and register participants. Preview, save and reload.

Use the exact configured origin. Organizer writes require a matching Origin, protocol 2 and the applicable identity headers. Direct API callers also need the session cookie for owned trips. See the [authorization matrix](docs/ARCHITECTURE-v2.md#144-http-and-authorization-matrix).

The first search creates an owner-only (`0700`/`0600`) signing secret at `.groupride-local/<demo|test>/fixture-signing.key`, which Git ignores. Starting the server or running `next build` does not create that signing key. A guarded reset (`npm run demo:reset`) replaces the database’s dataset generation in the same transaction as the data, which invalidates every earlier search result, and never rewrites the secret. Deleting the secret invalidates earlier search results too; search again.

For a checkable example, create a trip to *Event Hall*, add a two-seat driver at *Driver Start Delta*, and register two passengers at *Pickup Alpha*. The detour is Delta→Alpha 403 s + Alpha→Hall 346 s − Delta→Hall 519 s = **230 s**, shown as “3 min 50 s”. The preview and saved plan show **Sum of pickup-stop detours**. The total counts one detour per driver and distinct pickup coordinate served, so both passengers share a single 230-second charge in this example. Zone trips report synthetic zone costs. [Shared-stop browser check](tests/e2e/address.spec.ts#L232-L269)

After the first preview, later previews of the same trip **reuse the earlier driving times**. A Geoapify request can include already-known cells if that rectangle costs fewer predicted base credits. The preview keeps the original observations for those legs. A cancellation, withdrawal or seat change usually needs nothing new, and a driver who offers no seats keeps their earlier observations in case capacity returns. If Save reports `ALGORITHM_CHANGED`, create a fresh preview. It can reuse driving times from the prior detour projection. If routing is unavailable and a required leg is missing, the preview returns `503 ROUTING_UNAVAILABLE` and publishes nothing. Fully covered previews, saved plans and commits work without routing.

Verified commands for this checkpoint (Node 24, the local test database): `npm run lint`, `npm run typecheck`, `npm run test:matching`, `npm run test:unit`, `npm run test:concurrency`, `npm run test:e2e`. [L-01–L-04 evidence](docs/EVIDENCE.md#checkpoint-a-closeout) · [L-05–L-12 evidence](docs/EVIDENCE.md#checkpoint-b-closeout)

### Address preview checks on loopback (checkpoint C)

With Node 26, PostgreSQL running and the designated `groupride_test` database free, run `npm run test:concurrency -- geoapify.integration` for the matrix adapter, concurrent previews and publication deadlines. The tests start their own counting HTTP stub with fictional coordinates and a dummy key. The ISSUE-076–081 cases cover successive edits, both publication orders for overlapping zero-seat previews, seat restoration with routing disabled, and recovery from a malformed provider retry date. `npm run test:e2e` builds the production app and exercises the organizer’s waiting, Retry and Save controls in Chromium.

After the production build, `npm run eval:responsiveness -- --address` resets the designated test database and measures a separate trip’s GET/PATCH latency during 100 address previews. It writes [the L-17 results](eval/l17-responsiveness.json). For the interactive address demo, continue to select `fixture`. Live search and pilot setup are in checkpoint D.

### Checkpoint D pilot rehearsal

With Node 26 and the designated PostgreSQL test database free, run `npm run test:concurrency -- live-search` for the offline rehearsal. It checks signed and stored addresses for fractional, hyphenated and grid numbers, trailing apartments, competing addresses with city and state, and numeric venue names. The ambiguity cases add and remove an exact venue while keeping two unrelated buildings in the reply. They check that only a building with both the requested number and street can be selected. The same suite saves single highway addresses, including `24 N TX-35 Frontage Road` and `24 N OR-99 Frontage Road`, and asks for clarification before dispatch when a comma and “or” join two addresses. It also saves searches with an attached city or ZIP and checks that conflicting provider records cannot supply the missing locality. The Miami cases distinguish `FL 33101` from a floor and verify the saved building when the query ends in a state, ZIP or US country label. They include replies that supply only a state name or only a code. The search rehearsal also checks suite-like city names, contradictory provider state fields, and city-plus-ZIP searches where the city is also a state name. Run `npm run test:unit -- location-query` for the paired-address and postal-alias regression tables. The live-search rehearsal also covers the five-second deadline across pool and provider waits, cancellation, and the seat reduction, rematch, save, replay and reload workflow. Run `npm run test:concurrency -- provider-privacy` to check synthetic markers against Next.js fetch tracing and full-URL development logs for both provider operations. The L-18 case in `npm run test:e2e` checks the pre-entry routing disclosure and attribution on suggestions, previews and saved plans. The ISSUE-084 Chromium case checks that a user can clarify the building and select again.

Search for a venue such as `Studio 54 Theater` or `7-Eleven` by name. If the picker asks whether you meant a venue whose name also looks like a numbered street, put the exact venue name in double quotes. Any city and state follow the closing quote, as in `"F45 Training", Austin, TX`.

For the live pilot the server uses `GROUPRIDE_ADDRESS_PROVIDER=geoapify`, `GEOAPIFY_API_KEY`, and an independent `GROUPRIDE_SELECTION_SECRET` containing at least 32 random bytes encoded as unpadded base64url. Keep secrets in the ignored server environment. Confirm the free project, available credits and approved budget before enabling live queries. [Pilot status and results](docs/EVIDENCE.md#checkpoint-d-pilot-preparation)

If Geoapify rejects a live request with HTTP 429, GroupRide pauses live autocomplete and routing together and asks the user to try again later. It honors the provider’s retry interval, with a minimum of one second, or waits 15 minutes if the interval is unavailable. Saved plans and previews that can use existing driving times still work.

#### Rehearse the live Austin presentation

After confirming the live budget and secrets above, use the organizer launch for your dataset with `GROUPRIDE_ADDRESS_PROVIDER` changed from `fixture` to `geoapify`. Sign in. Create an address trip to the Long Center, **701 W Riverside Dr, Austin, TX 78704**. Share the invite and register this roster. All addresses are in Austin, TX.

| Person | Role | Address |
| --- | --- | --- |
| Dana | Driver, 2 seats, 15-minute detour limit | Howson Branch Library, 2500 Exposition Blvd |
| Eli | Driver, 2 seats, 15-minute detour limit | Carver Branch Library, 1161 Angelina St |
| Alex and Casey | Passengers, separate registrations | Deep Eddy Park, 401 Deep Eddy Ave |
| Jordan | Passenger | Pan American Recreation Center, 2100 E 3rd St |
| Sam | Passenger | Mendez Recreation Center, 2407 Canterbury St |

Use the same confirmed Deep Eddy result for Alex and Casey. Preview and save the plan. Using the recorded routing estimates, Dana takes Alex and Casey and Eli takes Jordan and Sam, with four riders at three pickup stops and 7 min 20 s total estimated detour. Reload to show that the plan persists.

Lower Eli’s per-passenger detour limit to four minutes and preview again. Sam’s 4 min 49 s detour leaves Sam waiting while Eli has a spare seat. Raise Eli’s limit to five minutes to seat all four again, then save. Open the plan for editing in a second organizer window. Have Casey leave from the private registration link, then show the old draft clear and preview again. Dana still stops at Deep Eddy for Alex, so the same estimates yield three riders at the same total pickup detour.

After those cases, optionally register John as a driver with two seats and a 15-minute limit at Perry-Castañeda Library, **101 E 21st St**, and Jill as a passenger at Austin Central Library, **710 W Cesar Chavez St**. Preview the updated roster and discuss the assignments and estimates it returns. The 7 min 20 s result above applies to the original roster.

The Austin and Seattle pilots used the original demo database. If those trips still exist, open their original private organizer links under the matching access rules. Existing owned trips require the owner’s session. A demo reset removes those trips. [Live pilot evidence](docs/EVIDENCE.md#austin-and-seattle-live-pilot)

## Demonstration (W3 workflow)

Start the [offline organizer demo](#offline-organizer-demo) and sign in. This walkthrough needs no reset. The historical `npm run demo` command resets the demo database before it launches the production server. It does not configure email sign-in.

1. Open `http://127.0.0.1:3000` and choose **Create trip** from **My Trips**. Enter a name and destination. Under **Departure**, choose a date, time, and time zone. The form converts your selection to UTC. You land on `/trips/<id>`.
2. Under **Register participants**, add a driver in zone `north` with 1 seat, then a passenger in zone `east`.
3. Click **Preview** to review the passenger rows under each driver’s name. Unassigned passengers appear below the cards. The fixture’s expected result is one match at cost 7. **Discard preview** closes the draft, so open Preview again before saving if you use it.
4. Click **Save plan**. The status line shows `Plan saved`, `Matched: 1`, `Total cost: 7`.
5. Reload the page to see the saved plan again. To remove its assignments and keep the roster, use **Clear plan** in the saved plan section and confirm.
6. Click **Edit driver** or **Edit passenger** next to a participant to update the registration. In address mode, use **Change address** to select a replacement. If the trip changes while you edit, review the current registration and choose **Keep draft** to re-enable saving. Changes clear the saved plan so you can preview and save a new one.
7. Under **Edit driver**, change **Seats available** from 1 to 0 and save. The status becomes **Needs a new plan**. Preview and save again to rematch.

### Edit plan assignments

Use the signed-in dashboard on your selected, migrated dataset. The [startup guide](#first-checkout) covers both targets.

Click **Preview** to start with a fresh match, or **Edit saved plan** to open the saved arrangement in Preview. Drag a passenger row onto a driver card or **Unassigned**, or select the passenger and click the destination. Tab and Enter also work. Each move recalculates the preview’s pickup costs. Review the result and select **Save plan** to replace the saved plan. The saved section shows **Manually edited** or **Automatically generated**. Opening and saving a draft without moving anyone preserves its label.

Use the on/off switches on the rows under **Drivers** and **Passengers** to choose who participates. Before Preview opens, the current tab holds those choices for the next preview. With Preview open, a switch immediately rematches the included participants. Excluded people appear separately from Unassigned and stay on the trip roster. Save records the exclusions, and **Edit saved plan** restores the saved arrangement and its exclusions.

**Cancel** and **Withdraw** remove inactive participants from the dashboard roster. Their registrations remain in the database and are excluded from matching.

For the automated workflow scenarios, use the [current test suite](#automated-tests) after stopping the manual app.

To check concurrent saves, sign in as the same organizer in two browser profiles and open the same dashboard. Preview in both and save in one. The other dashboard clears its preview on refresh. If its stale save arrives before refresh, the server rejects it and the page asks for a review.

## Reproduce the historical offline reuse measurements

These measurements predate organizer accounts. The commands below identify the original probes. Use the [recorded inputs and revisions](docs/EVIDENCE.md#reuse-0-measurement-checkpoint) to interpret their results. The historical search probe opens a fresh browser and immediately uses the now-protected creation form. It needs a sign-in step before it can run on this release (ISSUE-207). For current search checks use the [loopback tests](#address-preview-checks-on-loopback-checkpoint-c).

```sh
node --import tsx scripts/eval-reuse-search.ts
node --import tsx scripts/eval-reuse-db.ts
```

The original browser probe used a local production app and a counting autocomplete provider. The database probe measures the earlier workspace reuse design in an isolated schema. That design’s organizer workspaces and cross-trip driving-time reuse have been retired. The historical REUSE-4 decision deferred a separate autocomplete cache. [Decision and verification](docs/EVIDENCE.md#reuse-4-autocomplete-cache-decision) The database probe creates and drops that schema in the test database. Both scripts print JSON with the observed results. [Inputs, results and limitations](docs/EVIDENCE.md#reuse-0-measurement-checkpoint)

### Verify driving-time reuse within a trip

Preview an address trip, then reduce a driver's seat count and preview again with the same locations. GroupRide can reuse the previously recorded driving times from that trip. A separate trip starts with its own estimates. The dashboard shows detours and source attribution.

Run `npm run test:concurrency -- address-reuse geoapify address-reset-upgrade` with the designated test database free to check reuse, roster edits, deadlines, and saved-plan compatibility. Run `npm run test:concurrency -- geoapify -t SC-04` for the routing matrix planner checks. The tests use offline fixtures and a counting loopback provider.

### Try guest pickup reuse

Start an [offline organizer demo](#offline-organizer-demo) and create two address trips. Keep the organizer dashboard separate from the guest browser.

In fixture mode, open an address trip invite in a separate browser profile. Join as a passenger at Pickup Alpha and check **Remember this address on this device**. Open another address invite in the same profile and choose **Use remembered pickup** to select Pickup Alpha without autocomplete. A successful use renews the 180-day inactivity period. The browser hides expired pickups when the invite opens or an open tab reaches expiry. A provider mismatch keeps the pickup available for a compatible invite or for Forget. **Forget remembered address** removes the choice from the browser immediately and retries server deletion when the browser reconnects or visits another address invite. The original trip keeps its passenger record.

Run `npm run test:concurrency -- guest-passes` and `npm run test:e2e -- --grep 'SC-12|ISSUE-14[3-9]'` separately against the designated test database. [Verification](docs/EVIDENCE.md#reuse-3-opt-in-guest-pickup-passes)

### Run the offline shared-pickup benchmark

With Node 26 and the pinned dev dependencies installed, run `npm run test:matching` for the exhaustive-oracle, shared-origin, timeout and benchmark exit checks. Run `npm run eval:shared-pickup` for 100 attempts per workload family. The benchmark uses fictional inputs, reports proof rates and latency for cold and warm workers, exercises contention, and models retry credits with the matrix planner. It uses local WebAssembly and needs no database or Geoapify key. The benchmark prints all family results and retry costs, then exits with status 1 if any required proof-rate or latency target fails. `npm run eval:shared-pickup -- 1` runs a one-sample smoke check with the same exit behavior. [Checkpoint evidence](docs/EVIDENCE.md#shared-pickup-checkpoint-1-benchmark-corrections)

### Verify shared-pickup coordinate evidence

With the designated local test database free, run `npm run test:concurrency` for the coordinate evidence upgrade, withdrawal, routing and Save regressions. RT-04 seeds different driving times for two riders at one pickup and checks that the earlier observation survives withdrawal. With all legs covered, a rematch or adding another rider at that pickup requires zero routing calls. These tests use fictional fixtures and the counting loopback adapter. [Checkpoint evidence](docs/EVIDENCE.md#shared-pickup-checkpoint-2-coordinate-evidence)

### Verify the shared-pickup plan

Run `npm run test:concurrency -- shared-pickup` with the designated local test database free. These cases cover the exact shared ride, a forced split, corrupted charges, a worker timeout, receipt replay and older saved totals. The production Chromium case is in `npm run test:e2e -- --grep "one charge for two riders"`. It uses the installed HiGHS worker and fictional addresses to verify Preview, Save and reload. [Checkpoint evidence](docs/EVIDENCE.md#shared-pickup-checkpoint-3-preview-save-and-reload)

### Measure shared-pickup preview timing and retry credits

With the designated test database free, run `GROUPRIDE_MEASURE_SHARED_PICKUP=1 npm run test:concurrency -- shared-pickup-loopback`. The retry probe compares a cold control with timed-out attempts followed by a retry with retained or unavailable observations. The timing run makes 100 fresh Preview calls per workload family through the actual route handler and a counting loopback matrix adapter. The run checks seed fingerprints and loads independently proved objectives before timing any requests. The output records expected and observed coverage and cost, along with request shapes, predicted base credits, proof rates and latency. Allow a few minutes for the timed run. Without the environment setting, the suite runs the retry probe, the distinct seed 0 regression and the two objective controls. Set `GROUPRIDE_MEASURE_SHARED_PICKUP=no-route` to run the 100-seed tight-capacity negative control, which must exit nonzero with zero verified previews. [Checkpoint evidence](docs/EVIDENCE.md#shared-pickup-checkpoint-4-integrated-verification)

The reference table is checked in. To regenerate it when the fictional workloads change, install `ortools==9.14.6206` into an isolated Python environment. Use Node 26 to emit the workloads, then use OR-Tools to prove their objectives:

```sh
node scripts/shared-pickup/reference-inputs.ts > /tmp/groupride-shared-pickup-inputs.jsonl
python scripts/shared-pickup/reference-objectives.py < /tmp/groupride-shared-pickup-inputs.jsonl > /tmp/groupride-shared-pickup-reference.jsonl
```

After the generator succeeds, use its output to update `eval/shared-pickup-reference-objectives.jsonl`. The regular benchmark has no Python dependency. Set `GROUPRIDE_MEASURE_SHARED_PICKUP=distinct` to run just the 100 distinct-stop seeds through the same gate. [Independent reference evidence](docs/EVIDENCE.md#shared-pickup-checkpoint-4-independent-seed-objectives)


## Course deliverables

GroupRide is a solo final project by Derick Lee. The [contribution record](docs/EVIDENCE.md#attribution-and-contributions--rr-3) documents student and AI-agent work.

The final assignments require a runnable GitHub repository accessible to staff, a final slide deck PDF, and a live demonstration. Submit the repository URL to [Demo & Code](deliverables/DEMO-AND-CODE.md) and the final slide PDF to [Writeup](deliverables/WRITEUP.md) by the shared Canvas due date. Use the recorded booking or reserve one slot per team on the demo sign-up sheet. The final deck serves as the writeup.

The [writeup PDF with a matcher-evaluation appendix](deliverables/final-project-writeup.pdf) presents the Austin shared-pickup demo at revision `534cf7e`, illustrates how the app handles stale saves and retries, and walks through address matching before the Bellman–Ford example. Its decisions cover Preview locking and trip-local driving-time reuse. Its debugging story shows the earlier duplicate pickup charge and the regression check. The [W6 checklist](WORKPLAN.md#w6--clean-reproduction-and-submission) tracks the remaining course actions.

The [presentation draft and technical reference](deliverables/presentation-draft.pdf) walks through the app at `58c9a61` with diagrams for the trip lifecycle, matching, and concurrent requests.
