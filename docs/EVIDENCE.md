# Project evidence

## DEPLOY-1 hosted database

The student requested DEPLOY-1 over `55d9170`. Scope covers the Neon target and role contract, pooled runtime, direct migrations and backup rehearsal. Local reset and hosted ingress boundaries remain in force. No Neon connector or authorized database credentials were available at the start of this work. Student review pending.

The hosted CLI validates the selected database and exact Neon endpoint for each role before opening a connection. The migration uses the existing ledger and offline lock. The runtime check uses the pooled endpoint, a capped pg pool, checksum checks and the canonical zone data. The local reset command remains separate. A hosted reset and a hosted check with a local profile were both rejected without connecting.

The disposable PostgreSQL 18.7 rehearsal applied migrations 001–018 and applied zero on rerun. It rejected the wrong environment or role, an open runtime session and a held dataset lock. The runtime role could write an owned trip and its receipt, and could not create schema objects, truncate trips or alter the migration ledger. The runtime check rejected a checksum modification. A portable dump restored the ledger, trip owner, receipt, zone data and checked permissions to a fresh database. The first rehearsal attempted an app-role denial before the migration baseline, which left a connection visible to PostgreSQL's drain check. Moving that case after the baseline preserves the intended test order. The final rehearsal passed.

ISSUE-214 remains open for provisioning designated Neon environments and measuring cold and concurrent pooled connections and restore behavior there. The local rehearsal used direct loopback PostgreSQL and did not verify Neon TLS, pooler scheduling or hosted restore. Hosted web startup remains gated on DEPLOY-2. No deployments or live email occurred.

The working diff passed TypeScript, ESLint, whitespace, 505 unit cases, two setup checks, the production build, the authentication probe, one database check, 360 PostgreSQL integration cases and 69 Chromium workflows. Readiness passed in production, with deliberate dataset drift rejection, and in development after reset. The regression copy used disposable PostgreSQL on 55433 with its local target guard adjusted. The workspace's configured databases and mail settings were left intact.

## DEPLOY-0 environment and Zones-only creation

The student approved DEPLOY-0 over `6234c9a`. Scope includes environment validation, authenticated receipt-backed address creation rejection when disabled, browser recovery and local regressions. Student review pending.

The working diff adds explicit environment profiles and rejects hosted startup before local storage, database connections or timers can run. The production build succeeded. Simulated hosted starts with a Vercel Preview selecting local and with a valid fictional staging configuration both failed before readiness, respectively at profile validation and the DEPLOY-1 database gate. The isolated local migration and demo reset also passed.

The production auth probe restarted from fixture address mode to address provider off with the same database and browser identity. An authorized address creation replay returned its original 201 and trip ID. A new protocol-2 address POST returned 422 with a durable `not_applied` receipt. Chromium retried it from the saved pending slot, received the same receipt, cleared the slot and created a Zones trip. The dialog and standalone form both omitted the address choice. The existing auth and authorization probe passed. The workspace's manual databases and mail settings stayed untouched.

Verification passed on the working diff over `6234c9a`: 69 supported Chromium workflows, one PostgreSQL database check, 360 integration cases, 504 unit tests, 80 matching tests, two setup checks, TypeScript, ESLint and whitespace. Readiness passed for production, deliberate dataset drift rejection and development after reset. The isolated copy used PostgreSQL on 55433 with its local target guard adjusted. Regression scope includes the supported production Chromium suite and isolated demo setup. `demo:invites`, `test:demo` and the older reuse search evaluation remain outside the gate under ISSUE-207. No provider accounts were provisioned, no live email was sent, and no deployment was made. DEPLOY-6 requires separate explicit release approval.

## Vercel staging review

Static review of `6234c9a` and the proposed [deployment steps](../WORKPLAN.md#shared-deployment-readiness). The [guest route](../src/app/api/invites/[inviteId]/[action]/route.ts) uses a separate trusted-origin list. Check guest registration and departure on the exact HTTPS host. The [trip purge](../db/migrations/018_guest_receipt_expiry.sql) and [authentication sweep](../src/auth/service.ts) process at most 100 trips, challenges and sessions each per batch. Test overdue queues larger than one batch, skipped locks and a missed run. ISSUE-212 and ISSUE-213 record the logging and UI gaps. No application changes, hosted tests, mail delivery or database operations were performed in this review.

## Preview restoration and guest status refresh

The working diff over `d1650c6` fixes ISSUE-209 and ISSUE-210. Opening View profile leaves a preview reference and public session instance on the dashboard history entry. The dashboard consumes it after an authorized snapshot and reads the immutable preview through the existing match/preview route. The service checks access, current trip version and algorithm before returning the public plan. Active private guest status refreshes on return and every five seconds while visible, with abort and link checks. Pending leave recovery retains the original operation.

The new Chromium tests recovered the same automatic preview ID, restored a manual move at cost 7 and saved it. A roster change during the profile visit left Save disabled. The guest test showed the saved assignment after tab return and an invalidated plan after a visible refresh, without a page reload. The initial guest test attempted Preview before both participants appeared and timed out. Waiting for both names made the starting roster explicit. The production authentication probe passed its 17-operation matrix and checked account switching during a profile visit, wrong-owner and stale-session denial, and rejection of committed or stale previews.

The full isolated production build and 69 Chromium workflows passed with local fixtures. All 360 PostgreSQL integration tests, one database test, 503 unit tests, 80 matching tests, two setup checks, TypeScript, lint, whitespace and readiness passed. The readiness check included deliberate dataset drift and development recovery. The test copy used PostgreSQL on 55433 with its local target guard adjusted. Student review pending. Rebuild and restart the manual app for review.

## Organizer and guest workflow review

Follow-up over `d1650c6`. The student requested fixes for ISSUE-209 and ISSUE-210. Scope covers authorized restoration of the unsaved preview after a profile visit, private guest status refresh, regression checks and documentation. Student review pending.

The student asked whether trip creation, invitations, onboarding and plan generation still work after `d1650c6` and what failures remain. This review used the existing suites and a temporary Chromium journey. No application changes. Student review pending.

The production build, 503 unit tests, 80 matching tests, one database test, 360 integration cases and 67 Chromium workflows passed. The first integration run passed 356 cases and could not load the shared-pickup loopback file because the isolated copy omitted the tracked reference objectives. After copying the file, all four remaining cases passed. The production authentication probe and readiness checks passed, including deliberate drift rejection and development recovery. The isolated copy used the example environment and a disposable PostgreSQL instance on 55433 with its target guard adjusted. The manual and demo databases stayed available. No live email, live routing, other browsers or cross-device hosting were tested.

A separate Chromium journey signed in a new organizer from the home page with fixture email, opened the empty My Trips list and created a zone trip in the dialog. The copied invite opened in two independent guest contexts. The driver offered one seat from north and the passenger joined from east. Both appeared in the organizer dashboard without reloading. The organizer generated a preview, visited the profile, returned and generated the preview again. Save persisted one assignment at cost 7. Reopening the trip from My Trips displayed the saved rider. Reloading the private guest pages showed the assignment. After the passenger left, the organizer saw Needs a new plan and the old assignment disappeared. The driver saw the awaiting-plan status after reload.

- ISSUE-209. The unsaved preview disappeared on the profile round trip. The roster survived, and Preview generated a new plan. The dashboard initializes its preview in memory and the session wrapper invalidates the view on pagehide. The probe used an automatic preview. It did not separately exercise manual edits.
- ISSUE-210. The passenger page still displayed Awaiting a saved plan after being brought to the foreground and waiting 2.3 seconds following Save. Reload displayed the correct assignment. The private status effect runs on link or pending-state changes and explicit error retry. It has no normal focus or visibility refresh.

## Organizer back navigation

Follow-up on the working diff over `20188f7`. The student asked to verify browser Back first, then reopening the page and using its arrow. Scope covers the profile and managed trip browser checks. Student review pending.

The student reported that browser Back stayed on the profile after opening the profile, using its arrow to return to My Trips and opening the profile again. Scope over `20188f7` covers the shared arrow, profile and trip history, and regression checks. Student review pending.

The three focused Chromium tests passed again with both orders. From My Trips, browser Back followed by reopening the profile or a managed trip and pressing its arrow returned to /my-trips in one step. The isolated production build, TypeScript, lint and whitespace checks passed. This follow-up changed the tests and evidence only.

The new Chromium regression reproduced the failure before the fix. Profile navigation replaced its source and the arrow added another My Trips entry. The working diff preserves the source and uses browser Back for both arrows. The list dialog now preserves the list when opening the created trip. The phone test showed Chromium withheld the preceding URL, so the arrow uses Back availability instead of inspecting that URL.

All three focused Chromium workflows passed, including the original sequence, Forward, direct profile fallback, trip creation, profile return to a dashboard and reopening a trip. The isolated production authentication probe passed with Back and Forward after pending recovery, reauthentication and sign-out. The production build, TypeScript, lint, 503 unit tests and whitespace checks passed. Browser tests used fixture email and disposable PostgreSQL on 55433. The manual server needs a rebuild and restart. Other browsers were not tested.

## Organizer sign-in destination

The student requested My Trips after organizer sign-in. Scope over `920bfe5` covers the sign-in and profile destinations, verified return paths, browser checks and documentation. Student review pending.

The working diff separates the explicit profile view from the ordinary sign-in route and clears the saved trip return on logout. The production build, TypeScript, lint, whitespace and Chromium authentication probe passed in isolation using fixture email and disposable PostgreSQL on 55433. The probe verified My Trips after login and on direct sign-in visits with an active session, explicit profile access, pending-trip recovery, removal of the saved return path after logout and clearing of the competing sign-in form. The manual server needs a rebuild and restart.

## Organizer profile dropdown

The student requested that the sign-in page show no back arrow after sign-out. Follow-up on the working diff over `5447220` checks the existing signed-in rendering condition in Chromium. Student review pending.

The production authentication probe confirmed that the signed-in profile displays Back to My Trips. After both logout actions and subsequent history navigation the sign-in page had no matching link, including hidden elements. Only the test and documentation changed for this request. The isolated build, TypeScript, lint and whitespace checks passed.

Follow-up request on the dropdown working diff over `5447220`. After sign-out, Back should return to sign-in instead of a previous trip page. Scope covers organizer history restoration and browser regression checks. Student review pending.

The working diff marks signed-in organizer history entries and redirects verified signed-out history visits to sign-in. The production authentication probe passed in isolated Chromium with fixture mail and disposable PostgreSQL on 55433. After dropdown logout, two Back steps and one Forward step returned to sign-in. Back after all-browser logout also returned to sign-in. A direct signed-out visit to My Trips still displayed the sign-in prompt. The production build, TypeScript, lint and whitespace checks passed. The browser cache restoration branch was implemented without separately forcing a cache hit. The manual app needs a rebuild and restart.

The student requested two actions on the signed-in profile icon, View profile and Sign out. Scope over `5447220` covers the header, existing account flow, browser checks and documentation. Additional items require approval. Student review pending.

The working diff adds a native popover to the organizer header and shares the existing logout handler with the profile page. TypeScript, ESLint, whitespace, production build, the focused phone-width Chromium workflow and the production authentication probe passed. Chromium checked both entries, Escape, focus restoration, profile identity, return navigation, cancellation with a pending request and current-browser logout. The isolated copy used fixture mail and disposable PostgreSQL on 55433. Copying dependencies fixed the temporary build’s symlink resolution failure. Moving the logout check before a fresh login restored the active session required for the subsequent expiry probe. The manual server and database stayed available. Review the dropdown after rebuilding the local app.

This is a dated evidence record. Each result belongs to the revision and environment recorded for it. The [current handoff](../WORKPLAN.md#current-handoff--update-at-every-stopping-point) tracks the live project state.

**Address checkpoint history.** Checkpoint A of the address extension is recorded in `feat: support offline address trips (checkpoint A)`. Checkpoint B (independent projection check, leg reuse and recovery, read and commit validation) was implemented and verified on a working diff over `161df83` ([closeout](#checkpoint-b-closeout)); the [technical review](#checkpoint-b-technical-review) found five defects and the [corrections](#checkpoint-b-corrections) fix and verify them. The [correction review](#checkpoint-b-correction-review) reopened B for ISSUE-071–073, which the [second corrections](#checkpoint-b-second-corrections) fix and verify. The [independent B signoff review](#independent-b-signoff-review) verified these fixes. The [C technical review](#checkpoint-c-technical-review) reproduced two defects. The [review corrections](#checkpoint-c-review-corrections) passed their PostgreSQL and loopback regressions. The [follow-up corrections](#zero-seat-handoff-and-legacy-retry-date-corrections) cover the zero-seat handoff and legacy retry dates. The [latest C corrections](#covered-publication-race-and-malformed-cooldown-corrections) address competing covered publishers and malformed cooldown dates. The [independent C signoff review](#independent-c-signoff-review) verified these corrections. The [D pilot rehearsal](#checkpoint-d-pilot-preparation) passed on loopback. The [two-region live run](#austin-and-seattle-live-pilot) completed. The [D technical review](#checkpoint-d-technical-review) confirmed both saved plans and opened ISSUE-083–086. The [D review corrections](#checkpoint-d-review-corrections) address the original cases. The [independent correction review](#checkpoint-d-correction-review) reopened ISSUE-084 for two more wrong-building selections. The [primary street number follow-up](#primary-street-number-follow-up) corrected those cases. Its [independent review](#independent-review-of-primary-street-numbers) kept ISSUE-084 open and recorded ISSUE-087 for numeric venue names. The [independent review of grid pickups and numeric venues](#independent-review-of-grid-pickups-and-numeric-venues) verified ISSUE-087, kept ISSUE-084 open for city-qualified addresses and recorded ISSUE-088 for ambiguous venue selection. The [locality and venue ambiguity corrections](#locality-and-venue-ambiguity-corrections) address the original reproducers. The [independent review](#independent-review-of-locality-and-venue-ambiguity) identified remaining cases in ISSUE-084 and ISSUE-088. The [highway and street matching corrections](#highway-searches-and-independent-street-matching) address those cases. The [highway and street review](#independent-review-of-highway-and-street-matching) closed ISSUE-088. The [directional highway and locality corrections](#directional-highways-and-locality-without-commas) address the remaining search findings. The [independent directional-highway review](#independent-review-of-directional-highways-and-attached-localities) identified collisions involving FL and OR. The [Florida and Oregon corrections](#florida-postal-codes-and-oregon-route-numbers) cover those cases. The [general locality correction](#general-locality-matching-and-state-aliases) addresses country-suffixed and state-only searches and equivalent state representations. The [locality and unit ambiguity corrections](#locality-and-unit-ambiguity-corrections) address ISSUE-089–091 and passed [independent verification](#independent-verification-of-the-three-shared-search-rules). [Checkpoint D passed its technical gate](#checkpoint-d-technical-closeout). A-10 student inspection remains pending. The zone release and its W6 record are below and unchanged. Design and planned checks live in [ARCHITECTURE.md](ARCHITECTURE.md) and [ARCHITECTURE-v2.md](ARCHITECTURE-v2.md).

## Organizer home and deletion

The deletion API landed in `a0a7f6c`. The interface, browser recovery and navigation checks landed in `9942554`.

Navigation follow-up over `cbb96cb`. The student requested a top-right profile icon, trip creation in a popup without account or My Trips actions, and a top-left return control on destinations from My Trips. Preserve authenticated recovery and the manual database. Student review pending.

The working diff adds header controls, an in-place native creation dialog shared with `/create`, and Escape handling for open address suggestions. Type checking, lint, 503 unit tests, the production build, whitespace checks and four focused Chromium tests passed. The phone flow covered account access, both return arrows, Escape, focus restoration, close, creation and reopening the dashboard. The other cases covered touch address creation, lost creation and deletion recovery. The production authentication probe passed after scoping the submission locator to the dialog. Production, drift and development readiness checks passed. The isolated test copy used PostgreSQL on 55433 with only its local target guard and database URLs adjusted. No manual or demo database reset and no live email request. The refreshed local server returned HTTP 200 on health. With simulated organizer data the dialog fit 320, 375 and 1280 px widths without horizontal scrolling. The full browser and PostgreSQL suites were not repeated for this navigation change.

Sign-in layout follow-up over `cbb96cb`. The student requested narrower sign-in components. Scope is the sign-in page layout, including the verification and account controls. Chromium measured the original form at 1248 px in a 1440 px viewport. The sign-in page now uses a centered 30 rem column. The production build passed and the local health endpoint returned 200. With simulated API responses the email, verification and signed-in views all fit without horizontal overflow. Form widths were 480, 343 and 288 px at viewport widths of 1440, 375 and 320 px respectively. No email was sent. Student review pending.

Follow-up request on the working tree over `cbb96cb` to remove a pink strip near the page bottom while keeping visible error messages. The clean browser showed no spontaneous strip. Inserting an empty alert reproduced a 22 px pink row on home and sign-in. After scoping the CSS to populated message paragraphs and spans in main content, both inserted empty alerts measured 0 px and the populated sample retained its 46 px highlight. The production build passed and local health returned 200. The original browser still needs a visual check.

The student requested a cleaner signed-out landing page and a signed-in list with creation and deletion. Starting revision `cbb96cb`. Scope covers navigation, owner-only deletion through the existing expiry lifecycle, pending recovery, tests and documentation. Preserve the manual database. Student review pending.

The full suite with the example environment exposed ISSUE-208 in the stored-address HTTP checks for the trip route. The verification follow-up is limited to aligning their test identity, adding a successful read control and rerunning the affected checks. No production authorization changes.

The working diff over `cbb96cb` moves creation to `/create`, shares a session-aware home between `/` and `/my-trips`, removes the global creation shortcut and adds confirmed deletion with owner authorization and same-key recovery. Deletion immediately expires the trip. The existing purge handles stored data. No migration was required.

- Local checks passed for type checking, lint, 503 unit tests, 80 matching tests, the production build and whitespace. The refreshed manual server returned HTTP 200 ready with the fixture location provider. A fresh browser opened sign-in from home without sending mail. The manual and demo databases were never reset.
- Browser and PostgreSQL checks used a temporary checkout with the example environment and a disposable PostgreSQL instance. Only that copy's database URL and local target check changed from port 55432 to 55433. The production authentication probe checked 16 routes, including deletion. Production, dataset drift and development readiness passed.
- Chromium passed 62 of 64 cases initially. One stale pathname assertion and one ambiguous alert locator failed. Both passed in a three-case rerun covering address switching and home. The home test also exercised cancel, confirmed deletion, a lost response, blocked retry with substituted storage, preserved bytes and recovery using the original key. Layout inspection at 375 and 1280 pixels covered the signed-out page and a simulated two-trip list. Neither overflowed horizontally.
- All ten PostgreSQL ownership tests passed after correcting the test to expect an immediate authentication exception and an absent snapshot. The deletion test verified owner isolation, list removal, invite invalidation and recovery after purge.
- ISSUE-208 reproduction used `npm run test:concurrency`. Seventeen files passed. In the remaining file 23 of 55 cases got HTTP 403 before reaching the expected corruption response. Commit `24ecfc0` (test file blob `65a74b1`) supplies matching origin, protocol and legacy scope. All 56 cases passed on rerun including a healthy preview and dashboard control. The complete PostgreSQL and Chromium suites were not rerun as single batches after the test corrections. Student review and manual usability assessment remain pending.

## Manual run and test documentation review

The student requested a documentation refresh across all nine tracked Markdown files after AUTH-4. The [current instructions](../README.md#setup-and-demonstration) cover the production app at `1ee6806`. In the preceding manual session the test database was idle with 18 migrations. The app launched at `http://127.0.0.1:3000` with SMTP and fixture addresses. Readiness returned 200 and the sign-in form enabled **Email a code**. No message was requested in that smoke check. The [earlier live delivery](#auth-4-resend-delivery-check) is separate. Manual UX feedback and student acceptance are pending.

[ISSUE-207](../WORKPLAN.md#bugs-and-open-issues) is a static finding. The [invitation script](../scripts/demo-invites.ts) and [older search probe](../scripts/eval-reuse-search.ts) expect **Trip type** in a fresh browser. The [home page](../src/app/page.tsx) shows that form only to signed-in organizers. The [demo Playwright config](../playwright.demo.config.ts) points at port 3000, while the [organizer fixture](../tests/e2e/organizer.ts) expects the port 3100 test server and its temporary mailbox. Use the [guest walkthrough](../README.md#manually-test-guest-registration-and-departure) or the [current regression suite](../README.md#automated-tests). Earlier measurements and course records below retain their original revisions.

Documentation checks covered the nine Markdown files, relative links and heading targets, README script names against `package.json`, and syntax of the shell and embedded Node examples. In a temporary directory, the key generator produced owner-only files. With dummy credentials and server launch replaced by configuration assertions, the offline and SMTP examples passed the app’s launch and database-target guards for demo and test respectively. `git diff --check` passed. This review did not restart the manual app, send mail, run the legacy probes, reset databases or repeat the release suite.

## AUTH-4 integrated verification

The verified changes over `1e5ecfc` are recorded in `07e39a0` (dependency update), `4ccb6f9` (startup and cutover), `fb41c34` (audit coverage) and `163e73d` (release regressions). The results below describe the combined changes.

The student requested independent ISSUE-204 reproduction and local release verification over `1e5ecfc`, including missing browser and cutover cases, regression checks, dependency review and handoff. Use only the stopped-app test target and disposable isolated copies. Preserve the earlier Resend evidence. No live delivery, public deployment or demo reset. Student review pending.

On 2026-12-23 Codex checked the local working diff with Node 26.14.0, npm 11.21.3, Chromium and the designated loopback PostgreSQL test database. Docker reported the test cluster healthy and no other test connections before the first reset. The [live Resend sign-in](#auth-4-resend-delivery-check) belongs to the earlier run.

- **ISSUE-204.** Independently reran `npm run test:e2e -- -g 'ISSUE-204'` against the production build. The [dashboard regression](../tests/e2e/workflow.spec.ts) intercepted a fresh expiry extension before execution. Replacing it with a same-key driver registration or a v1 record produced zero trip writes, preserved the replacement bytes and left the roster and expiry unchanged. Restoration sent one POST with the original key and body, advanced expiry by exactly 86,400,000 ms and cleared the slot. Three [body-only creation checks](../tests/unit/pending-store.test.ts) also passed for organizer, legacy and unbound recovery.
- **ISSUE-181.** The initial `npm audit` reported GHSA-3924-r96c-gp9w in development-only minimatch 11.0.9. `npm audit fix --package-lock-only --ignore-scripts` selected minimatch 11.0.22, brace-expansion 5.1.6 and @isaacs/nonrecursive-glob-match 1.1.10 in [lockfile](../package-lock.json) blob `e5f3a7e`. `npm ci` and a fresh `npm audit` completed with zero reported vulnerabilities. npm warned about install script approvals for esbuild and fsevents. No approval settings changed.
- **ISSUE-205.** The isolated 015 startup negative control initially failed because the disposable Node process lacked explicit mail settings. With mail off and a loopback origin, the old startup accepted 015 despite the absence of trip ownership. [Startup](../src/auth/startup.ts) blob `0962c9a` now checks the role's access through the 018 expiry column. The same incomplete fixture failed with PostgreSQL 42P01 before binding or cleanup. The fully migrated app started successfully.
- **Cutover and rollback.** `bash scripts/check-auth-upgrade.sh` passed. The [isolated rehearsal](../scripts/check-auth-upgrade.sh) proved the old writer could connect, observed zero remaining writer sessions, changed the disposable role password, observed a password rejection and connected with its replacement. The prior trip service from `72e9373` read the saved assignment, cost 7 and invitation on a separate restored 014 copy. It emitted the historical concurrent-query pg deprecation warning. This executed prior service code with installed dependencies, without serving the old website. On the upgrade copy, [guarded migration](../scripts/check-auth-upgrade.ts) applied three remaining files after 015, then zero on repeat. It verified the ledger, historical redaction, owner claim, denied reads and same-owner Save receipt replay. Full saved-plan and roster projections matched. Restoring link-only access after accepting owned writes is outside the rollback procedure.
- **ISSUE-206.** The earlier HTTP logger covered login and logout but omitted distinct delivery, denied authorization, claim and migration events. The [fixed event list](../src/auth/audit.ts) at blob `81eef7f` accepts no request data or exceptions. The [production probe](../scripts/check-auth-http.ts) checked event fields, route templates and coarse results across restarts. The isolated rehearsal printed post-commit counts of three and zero. External logging services and their retention policies are outside the local test.

The final working tree passed `docker compose config --quiet`, `npm run test:setup` (2), `npm run typecheck`, `npm run lint`, `npm run test:unit` (502), `npm run test:matching` (80), `npm run build`, `npm run test:readiness` (production 200, drift 503, development 200), `npm run test:database` (1) and `npm run test:concurrency` (358 across 18 files, including the loopback SMTP cases). The initial 355-case run preceded the two additional [session and limiter checks](../tests/concurrency/auth-sessions.integration.test.ts) and [silent SMTP server](../tests/concurrency/auth-smtp.integration.test.ts). A single-connection pool admitted a later delivery while the first was held and enforced cooldown. The final source debit returned 3,599 seconds despite a shorter mailbox wait. The 100-message sender limit held until the exact 24-hour boundary. A silent SMTP peer timed out before receiving any bytes.

The [ownership suite](../tests/concurrency/auth-ownership.integration.test.ts) exercised the competing claims, trip lock orders, historical payload handling, receipt reuse after reauthentication and publication barriers. See the [earlier negative control](#auth-2-ownership-and-receipt-integration). The production HTTP matrix covered 15 organizer routes. Protocol 1 with valid owner credentials returned 426 without a cookie, receipt or trip change. The current client used that same key for a fresh 201.

**Browser and session closeout.** `npm run test:e2e` passed all 63 Chromium cases. The restored-page regression dispatched persisted pagehide/pageshow events and held session verification. The private heading stayed hidden until release. The test exercises the browser lifecycle handlers without relying on a particular cache eviction policy. `npm run test:auth-http` (script blob `da3d1ce`) used actual Back/Forward navigation across an account change, including a history entry created by the first organizer. It held decoded success replies for a retry, dashboard poll, preview and venue search across the switch. No old driver, options or preview appeared and the slot survived until the original owner returned. The profile reopened My Trips after server and browser restart. Lost verification responses, reversed cookie delivery, marker loss, bad codes and all-browser revocation passed. The [fixture walkthrough](../README.md#organizer-accounts) and [guest workflow](../tests/e2e/invite.spec.ts) cover creation, return and account-free invitations.

A real two-second dashboard poll left the idle deadline unchanged. Explicit navigation and a new write renewed it. Moving the database session to day 30 denied access, and discarding the day-89 activity result then probing returned the fixed day-90 ceiling. Known and new addresses received the same challenge response shape. The plus alias authenticated as a different user. Two valid requests and 18 malformed requests filled the shared source window. The next attempt returned 429 with Retry-After despite changing forwarded IPv4 and mapped IPv6 values.

Additional one-off Node checks used the test-only fixture transport and PostgreSQL connections after the browser server stopped. Holding a digest advisory lock left an expired attempt intact during cleanup. The next sweep removed it after release. Holding the user row and observing both waiters through `pg_blocking_pids` established each ordering of verification and all-browser logout. Verification first produced a revoked session, logout first left the later login valid. Guarded reset completed after closing the pools.

**Decision.** Local technical acceptance passed for the direct loopback pilot over `1e5ecfc`. ISSUE-174–180 are resolved within that scope. The student has not yet accepted the current diff. The earlier authorized Resend test remains the live-delivery observation. No new live message, demo reset or external deployment occurred. Shared hosting needs separate HTTPS ingress, sender, abuse, membership and retention review.

## Organizer account commit series

On 2026-12-23 the student requested local commits for the existing changes over `72e9373`. The series separates the Geoapify cooldown correction (`92d3a86`), design (`0d25195`), account storage and configuration (`379ebef`), sessions (`371eab7`), ownership and receipt recovery (`a82305f`), and browser workflow (`76c656c`). Ownership and recovery share the request and migration contracts, so they ship together.

`npm run typecheck` passed on exported snapshots of the first four code commits using the installed dependencies. On the combined implementation, `npm run typecheck`, `npm run test:unit` (499 tests in 20 files) and `npm run lint` passed. This commit pass did not repeat the production build, PostgreSQL or browser checks. AUTH-4 and student review remain pending.

## Organizer account design proposal

On 2026-12-22 the student requested a detailed implementation plan for revisiting trips through passwordless email authentication and persistent cookies. The starting checkout is `72e9373`. The scope is documentation, with student review pending.

The proposal selects a six-digit email OTP, 30-day rolling sessions with a 90-day cap, one immutable owner per trip, a minimal My Trips list, and explicit claiming of legacy links. It defines actor-bound global receipts, transaction-time authorization and preview publication rechecks, pending browser operation isolation, and independent guest capabilities. The prior organizer workspace design is historical; its retained tables do not identify email accounts. The draft proposes a compatibility check for a maintained auth library before selecting its pinned version or the explicit SQL/Node crypto implementation. SMTP configuration is needed for live delivery only. [Technical proposal](ARCHITECTURE-v2.md#14-organizer-accounts-and-trip-recovery) · [Execution checkpoints](../WORKPLAN.md#organizer-account-implementation-sequence)

Documentation verification on the working diff over `72e9373`: seven local links in the added sections resolved to files and anchors, new Markdown tables had consistent widths, AUTH-01–14 were unique and ordered, all four edited files had balanced code fences, and `git diff --check` passed. Reviewed the existing receipt helper and migration 013, including legacy receipts without a backfilled trip association, and recorded their recovery rules in section 14.5. No application code, database migrations, live email or Geoapify requests were executed. AUTH acceptance checks remain unrun; ISSUE-173 records the dependency compatibility decision for AUTH-0.

## Organizer account plan review

On 2026-12-22 the student requested a technical completeness review of section 14 and AUTH-0–4 on the working diff over `72e9373`. Static inspection identified the following integration questions. These are proposed-design risks, not reproduced failures in an implemented authentication system. The student has not yet accepted a resolution.

- ISSUE-174: browser response ordering affects Set-Cookie independently of reducer generations. Session refresh, simultaneous verification, logout and switch need a complete transition policy.
- ISSUE-175: [mutation helper](../src/trips/mutation.ts) currently reads receipts before locking the trip and can finalize a terminal error raised by the trip-lock callback. [Migration 013](../db/migrations/013_trip_expiry.sql) purges associated response bodies; pre-existing receipts did not have trip associations backfilled. Authorization must precede receipt disclosure/finalization, and the legacy receipt/expiry policy needs locked replay and migration fixtures.
- ISSUE-176: [trip snapshot service](../src/trips/service.ts) and [location search](../src/locations/selection-service.ts) use read-only transactions. Session row locking and authorization need a compatible transaction policy. The [trip dashboard](../src/app/trips/%5BtripId%5D/page.tsx) polls every two seconds while visible, so renewal needs an activity definition.
- ISSUE-177: limiter scope, trusted IP fallback, invalid verification accounting, denial of service, cleanup, expiry and key replacement need explicit contracts.
- ISSUE-178: the [pending store](../src/app/trips/pendingStore.ts) currently has one tab-wide slot with operation bodies. Define migration, actor partition, browser history and private state lifetime across switching, including searches and late responses.
- ISSUE-179: enumerate all page/service/route authorization checks and deployment compatibility, including migration-era writers, explicit claim confirmation and capability secrecy.
- ISSUE-180: document mailbox loss and reassignment, deployment origin boundaries, fixture and SMTP safety, configuration and key rotation.

See the [issue register](../WORKPLAN.md#bugs-and-open-issues) for next actions. AUTH-0–4 remain planned. No application behavior, dependencies, database schema or acceptance checks were changed or executed.

## Organizer account plan amendments

On 2026-12-22 the student asked to amend the proposal and ISSUE-174–180 after reviewing cookie races, receipt authorization, historical cleanup, unattended polling, OTP abuse, shared browser state and rollout. The working diff over `72e9373` already contained the first proposal and issue rows. This episode revises the design and its acceptance criteria. Student review of the amended decisions is pending.

- ISSUE-174 and ISSUE-176 now restrict cookie writes to login and logout and define browser serialization, reconciliation, snapshot reads and explicit idle activity. The 90-day cookie can outlive a 30-day idle session. Every protected operation checks the database. [Session design](ARCHITECTURE-v2.md#browser-session-transitions)
- ISSUE-175 covers both receipt ordering and cleanup. The current [helper](../src/trips/mutation.ts) resolves replay before trip locking. [Migration 013](../db/migrations/013_trip_expiry.sql) leaves earlier rows without a backfill. The [trip service](../src/trips/service.ts) returns an id for both creation and registration, while [Save](../src/trips/commit.ts) returns a previewId. The plan defines locked replay, redaction, expiry and explicit same-key adoption after claim. [Recovery contract](ARCHITECTURE-v2.md#145-authorized-receipts-and-legacy-recovery)
- ISSUE-177 limits resend supersession to one flow. ISSUE-178 preserves the [tab-wide slot](../src/app/trips/pendingStore.ts) shared with [guest registration](../src/app/join/%5BinviteId%5D/JoinForm.tsx). ISSUE-179 and ISSUE-180 define the route matrix, staged shutdown and upgrade, operational isolation and remaining mailbox risk. [Admission](ARCHITECTURE-v2.md#challenge-and-admission) · [Matrix](ARCHITECTURE-v2.md#144-http-and-authorization-matrix) · [Operations](ARCHITECTURE-v2.md#146-browser-recovery-and-operations)

The [five checkpoints](../WORKPLAN.md#organizer-account-implementation-sequence) now map the [22 planned checks](ARCHITECTURE-v2.md#147-acceptance-catalog) to their implementation slices. ISSUE-173 awaits dependency probes. ISSUE-174–180 stay open for implementation and verification. No runtime checks, migration, live email or provider calls ran during this documentation work.

Documentation verification on the working diff over `72e9373` resolved 52 added local links and anchors, checked table widths and balanced fences, and confirmed the five checkpoint IDs, 22 ordered acceptance IDs and eight linked open issue rows. A static inventory matched the matrix to 17 existing API route files (23 operations counting the six invite actions separately) and three page paths. This checks coverage of the plan. Enforcement requires the planned PostgreSQL and browser tests. `git diff --check` passed.

## Organizer account revision readiness review

On 2026-12-22 the student requested a second readiness review after the amendments to section 14 and AUTH-0–4. Static inspection on the working diff over `72e9373` found the revised design sufficiently specified to start AUTH-0 once implementation is authorized. Fixed absolute cookie expiry, explicit activity, independent challenges, locked receipt replay, conservative migration, browser masking, and single-version cutover address the seven original review concerns. The existing eight issues remain open for implementation and actual verification.

The following details can be resolved during their existing checkpoints:

- ISSUE-174: Probe Web Locks and shared storage on the actual supported loopback and HTTPS origins; Web Locks requires a secure context. Exercise marker loss, transition interruption and late cookie responses in AUTH-15.
- ISSUE-175: Define the typed receipt response for redacted success/failure (including 201 without an ID), including terminal key metadata and client behavior. The existing [creation page](../src/app/page.tsx) expects a trip ID on successful creation. Specify how exact guest receipts authorize stripped expiry after invite/participant deletion; prove both guest and organizer paths during AUTH-18.
- ISSUE-177: A source can reach its own cap when charged for a request denied by another bucket. Compute Retry-After from the post-admission counts and test the final source debit with a shorter mailbox cooldown in AUTH-20.
- ISSUE-178: Claim itself is a keyed mutation but the one-slot rule can leave the legacy tab occupied. Require a separate tab for explicit claim when the original tab has unresolved work, then recover the same original key in that tab. Test the real browser route through AUTH-19/21 without overwriting either slot.

No runtime probes, dependency installation, migrations, acceptance tests or live email ran during this review. These clarifications fit the current scope and gates. The student has yet to authorize implementation or inspect the resulting application.

## AUTH-0 foundation implementation episode

The student authorized proceeding with the five authentication checkpoints. This first bounded episode evaluates the stable authentication library against the exact section 14 contracts, selects the mail dependency, and verifies ingress, schema and historical receipt prerequisites. Starting checkout: `72e9373` with the reviewed proposal and unrelated PDF changes. Student review is pending.

AUTH-0 observations on the working diff: npm registry returned Better Auth 1.7.31 and Nodemailer 11.1.0. Inspected the unpacked Better Auth release: `plugins/email-otp/utils.mjs` keys OTP by type/email; `routes.mjs` consumes the OTP before user/session creation and emits session token in the response; `db/internal-adapter.mjs` generates and persists a token; `api/routes/session.mjs` clears cookies on missing/expired sessions. These are direct incompatibilities with independent challenges, digest-only sessions and exclusive cookie writers. Selected the documented SQL/Node alternative. No Better Auth dependency installed. Installed exact Nodemailer 11.1.0 (MIT-0), offline stream transport produced one fictional recipient message on Node 26.14.0. npm audit reported one low severity transitive dev minimatch advisory (GHSA-3924-r96c-gp9w), unrelated to Nodemailer; review before release.

Read the installed Next.js 16.4.6 authentication, cookies and route-handler guides and inspected NextRequestAdapter.fromNodeNextRequest. A constructed NextRequest carried forwarded headers but had no socket/ip property. Direct loopback uses the shared unknown source bucket; no unproven proxy trust. Actual browser and ingress coverage remains in AUTH-1/3. Docker Compose showed healthy PostgreSQL 18.7. A read-only designated test DB query found 14 migrations and zero unassociated receipts in that current fixture; historical shape checks use isolated migration fixtures during AUTH-2. `npm run test:setup` passed both checks and `git diff --check` passed. Student decision pending.

## AUTH-1 email and session implementation episode

Authorized scope: additive migration 015, persisted challenge, rate limit and session repositories, secure configuration and SMTP/fixture transport, session API, guarded reset and cleanup, and focused real PostgreSQL verification. Begin from the AUTH-0 decision above. Student inspection pending.

Implemented migration 015 and the dedicated auth API, configuration, digest-backed sessions, challenge admission/consumption, mail adapters, sweep, offline rotation and reset. Working diff over `72e9373`, no demo database migration or reset. `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:setup`, `npm run test:database`, and `npm run test:readiness` passed. The production and development readiness probe used explicit off mode; dataset drift still returned 503. `npm run test:auth-http` ran a real production app and Chromium against the designated test DB, verified secure-context Web Locks, origin rejection, cookie attributes, successful OTP, readback, stale logout denial, activity, and logout. `npm run test:unit -- tests/unit/auth-config.test.ts` passed the configuration negative cases. `npm run test:concurrency -- tests/concurrency/auth-sessions.integration.test.ts` passed four tests covering independent challenges, wrong/consumed and expired codes, digest-only storage, concurrent OTP consumption, current/all revocation, delivery failure debits, explicit activity, offline key rotation and reset. The lock-wait proof initially failed because the setup role did not see the other role's query text in pg_stat_activity; switched to pg_blocking_pids and cleared the statistics snapshot, then observed actual blocking and verified post-wait expiry rejection. SMTP live and certificate/reversed-response browser tests remain pending. Proxy ingress remains unsupported in the local implementation. Student inspection pending.

Additional checks: fixture startup now requires an explicit production loopback bind and matching Next listening port; the updated build and production auth HTTP run passed. Two loopback SMTP negative checks passed, rejecting missing STARTTLS before credentials and an untrusted implicit TLS certificate. The checks sent no external mail. Browser transition ordering, long-running domain operations and full release coverage stay pending in subsequent checkpoints.

## AUTH-2 ownership implementation episode

The next bounded slice starts from the verified AUTH-1 local foundation. Implement the explicit organizer caller context and transaction-time session authorization, then ownership migration and receipt authorization before exposing claiming or owned trip creation. Student inspection pending.

Implemented the explicit caller context and session authorization helpers in `src/auth/authorization.ts`. Real PostgreSQL tests reject an incorrect expected organizer, a revoked session, another owner and legacy access to an owned trip. The helpers have not yet been connected to trip routes or the mutation/preview services. Migration 016 is still pending. The combined session/SMTP rerun passed six tests in two files, typecheck and lint passed, and `git diff --check` passed. Cookie Max-Age now deducts elapsed verification transaction time from the fixed absolute ceiling. Current next action is the additive ownership/receipt migration and service integration. Do not enable claim or owned-trip creation until the authorization matrix passes. No demo database data was changed.

## Authentication foundation review

The student requested review of the working changes over `72e9373`. On the local checkout, typecheck, lint, the one auth configuration unit test and diff whitespace checks passed. A fictional SMTP configuration for port 3000 passed the launch validator with port 3100. The HTTP handler compares the incoming Host to the configured authority. [Configuration](../src/auth/config.ts) · [HTTP](../src/auth/http.ts)

Static review found that [offline rotation](../src/db/setup.ts) checks the previous rate key on a rate change but skips the [runtime overlap requirement](../src/auth/service.ts) on an OTP-only rotation. In Nodemailer 11.1.0 the pooled transport's login condition in dist/cjs/smtp-pool/pool-resource.js permits continuing without AUTH when forceAuth is unset. [Mail settings](../src/auth/mail.ts) · [Nodemailer SMTP](https://nodemailer.com/smtp)

The [production HTTP probe](../scripts/check-auth-http.ts) uses Playwright's API client for authentication and a page for Web Locks. Browser-generated requests, persistent profile recovery and reversed cookie responses still need verification. ISSUE-182–185 are open. The review did not rerun PostgreSQL, SMTP, Chromium, build or readiness checks. Student review pending.

## Authentication foundation review corrections

The student requested corrections to ISSUE-182–185 on the working diff over `72e9373`. Scope: atomic rotation validation, direct SMTP origin binding, mandatory SMTP authentication, and incremental browser-generated request/profile/lock coverage with remaining AUTH-3 UI races explicitly tracked. Student review pending.

Working diff correction results (2026-12-22 local time):

- ISSUE-182: `assertBoundAuthConfig` is shared by runtime binding and offline rotation. Rotation computes and validates the full proposed state before changing challenge or configuration rows. The PostgreSQL regression issued an outstanding challenge during a rate overlap, rejected missing material, incorrect secret and incorrect version for OTP-only rotation, and compared config, challenges and attempts after each failure. Correct rotation superseded the outstanding challenge, retained limiter history and overlap deadline, and the configured runtime admitted no duplicate send within cooldown.
- ISSUE-183: both enabled mail modes use the same explicit direct HTTP loopback launch check before binding the dataset. Unit checks reject wrong host, port, wildcard and HTTPS origin for this unverified local ingress. Production Next 16.4.6 can initialize instrumentation on the first request: the original test incorrectly expected spontaneous process exit without a request. The corrected check sends a readiness request, observes the exact configuration rejection and no successful readiness, then stops the isolated server.
- ISSUE-184: pinned Nodemailer 11.1.0 `forceAuth: true` requires login even when the trusted TLS peer omits AUTH; the peer deliberately accepts unauthenticated MAIL to make the negative case sensitive to the setting. Tests reject omitted AUTH and failed login before MAIL, verify successful authentication precedes delivery, and retain the invalid certificate/missing STARTTLS cases. No external mail or secrets were used. [Nodemailer SMTP](https://nodemailer.com/smtp)
- ISSUE-185: the production probe signs in, reads, renews and signs out using in-page fetch and browser-generated Origin. It observes network Set-Cookie headers, queues a Web Lock in a second tab behind an explicitly held first-tab lock, then closes and reopens the same persistent Chromium profile and verifies the same session and user. Synthetic foreign Origin remains an API-client check. This covers browser primitives and HTTP, while actual app-controlled concurrent login/logout, reversed cookie responses, account switch during pending auth, app-server restart and My Trips remain open in AUTH-3.

Observed commands: `npm run typecheck`, `npm run lint`, `npm run test:unit -- tests/unit/auth-config.test.ts` (2 passed), `npm run test:concurrency -- tests/concurrency/auth-sessions.integration.test.ts tests/concurrency/auth-smtp.integration.test.ts` (9 passed in 2 files), `npm run build`, `npm run test:auth-http` (production mismatch rejection and Chromium profile/lock/HTTP checks passed), and `git diff --check`. All DB changes were in the designated test database. No ownership migration, live SMTP or integrated signoff. Student review pending. ISSUE-182–184 closed on this working diff; ISSUE-185 remains in progress.

Follow-up review over `72e9373` checked the shared rotation predicate, enabled-mode launch guard, forced SMTP login and in-page Chromium probe. Typecheck, both auth configuration tests and whitespace checks passed. The isolated SMTP suite timed out five times in 150 seconds with five unhandled errors. A standalone loopback bind returned EPERM. The same five tests passed with loopback permission. ISSUE-186 tracks reporting that setup failure promptly. PostgreSQL and Chromium were inspected through code and the prior evidence during this review.

## AUTH-2 ownership and receipt integration

The student authorized AUTH-2 after independently accepting ISSUE-182–184, leaving ISSUE-185 for AUTH-3, and reporting ISSUE-186. The independent reruns passed auth config (2), SMTP (5), typecheck and whitespace checks. This episode covers migration 016, immutable ownership, receipt authorization, expiry and preview rechecks. Student inspection of this episode is pending.

Implemented on the working diff over `72e9373`. [Migration 016](../db/migrations/016_trip_ownership.sql) enforces immutable ownership, backfills provable receipt associations, distinguishes redacted and expired results and retains the minimum expiry authorization scope. [Receipt authorization](../src/trips/receipt-access.ts) takes the session and trip locks before response selection and outside the terminal business catch. Organizer routes enforce protocol 2, exact Origin on writes, and expected identity. List and claim are available via the API. Search rechecks authorization after provider work; automatic and manual publication check the original authorization under the trip lock. Legacy browser requests identify their original scope. Owner browser integration belongs to AUTH-3.

Observed results:

- The isolated pre-016 schema fixture ran migration 016 on PostgreSQL and retained all seven keys, three provable live links, redacted two ambiguous/unassociated bodies and stripped two expired/purged bodies. This exercises the migration SQL with transaction rollback, with full restoration rehearsal pending.
- PostgreSQL authorization checks verified unauthorized first use leaves no key, cross-owner replay denial, lost-acknowledgement create recovery, single winning claim, ownership immutability, keyed legacy probe/adoption, guest receipt recovery after purge, and blocked publication after claim or revocation. `npm run test:concurrency -- tests/concurrency/auth-ownership.integration.test.ts tests/concurrency/auth-sessions.integration.test.ts tests/concurrency/auth-smtp.integration.test.ts` passed all 11 tests.
- The existing mutation suite initially failed all 21 tests on anonymous fixtures or missing route headers. It now creates OTP-backed fixture sessions and pins them in requests; trip snapshot transaction failures use the shared unkeyed error classifier to preserve the lost-read 503 contract. The combined mutation/ownership rerun passed 23 tests. The final combined run passed 50 tests across ownership, mutation, preview/commit, session and SMTP files. The preview/commit regression uses setup-role legacy trips and protocol 2 headers for its route checks. The expanded ownership test denied the other organizer across roster, details, expiry, match operations and paid-search entry without adding receipts. The owner-check negative control temporarily removed the comparison and exposed the fictional snapshot in the test, causing the assertion to fail. Restoring the comparison passed. Deterministic barriers also verified a replay blocked behind purge re-reads a stripped receipt and an in-flight write completes before the next purge strips it. The existing pg concurrent-query deprecation warning (ISSUE-170) appeared.
- Production Chromium `npm run test:auth-http` passed authenticated creation, listing and owner GET, legacy denial and stale-client 426 along with the existing session checks. Unit (484), matching (80), production build, production/development readiness, guarded database setup (1), typecheck, lint and whitespace checks passed. The final readiness run verified dataset drift still produces 503.
- ISSUE-186 uses an error-aware SMTP listener wait. The denied sandbox run reported EPERM for all five cases in 261 ms of test time; the listener-enabled run passed all five.

Remaining AUTH-2 gate work includes full HTTP route-matrix evidence, full backup/restore upgrade rehearsal and conversion of the remaining regression/evaluation callers (ISSUE-187). No demo database was migrated or reset. Student inspection pending.

## AUTH-2 core review

Reviewed the working diff over `72e9373` for ownership, migration, receipt recovery and preview authorization. Static tracing identified ISSUE-188–190 in the [issue register](../WORKPLAN.md#bugs-and-open-issues). The migration fixture checks the stored state of a previously purged receipt without replaying that operation. The concurrent purge test exercises the newer purge function. Neither establishes pre-upgrade recovery. Historical failure replay accepts an error object without checking the remaining fields. The current browser sends legacy scope for fresh creation as well as retries.

`npm run typecheck`, `npm run test:unit` (484 tests in 19 files) and `git diff --check` passed. This review changed documentation only. PostgreSQL, Chromium, build and deployment checks were not rerun. The findings await regression tests and fixes. Student review remains pending.

## AUTH-2 correction verification

Independently reran the three PostgreSQL suites listed in [the correction record](#auth-2-historical-receipt-review-corrections) on the working diff over `72e9373`. The sandbox initially blocked PostgreSQL loopback access. With local access all 42 passed on `groupride_test`. All 484 unit tests, typecheck, lint, production build, production Chromium auth probe, development and production readiness including drift detection, and whitespace checks passed. The known pg warning recurred (ISSUE-170). The original ISSUE-188–190 cases passed. No demo data was changed.

An additional PostgreSQL probe reproduced [ISSUE-191](../WORKPLAN.md#bugs-and-open-issues). Insert a historical 422 not_applied receipt associated with a live trip for POST /api/invites/{inviteId}/drivers using the exact normalized registration fingerprint. Apply 017 and replay the same key, invitation and body. The receipt became redacted with null trip_id. Replay returned 422 not_applied while live and 410 expired after setting expires_at in the past. After purge removed one trip, the row remained redacted and the same call threw 404 NOT_FOUND without terminal metadata. The purge in 016 updates only associated rows. This was a separate service probe, outside the 42 tests. AUTH-2 remains open. Student review pending.

## ISSUE-191 independent review

Reviewed migration 018, replay authorization and the guest HTTP regression on the working diff over `72e9373`. The three focused PostgreSQL suites passed 43 tests. All 484 unit tests, typecheck, lint, production build and whitespace checks passed. ISSUE-170's pg warning recurred. ISSUE-191 stays closed.

A separate production Chromium check initially hit a fixture configuration mismatch. After resetting only `groupride_test`, a fictional detached historical driver rejection with a pending sessionStorage record offered Retry registration before purge and after reloading the unavailable invitation. An exact browser fetch after purge returned 410 with expired metadata. The probe did not click the button or verify slot removal. No demo data was touched. The full HTTP matrix, upgrade rehearsal and fixture conversions remain open. Student review pending.

## AUTH-4 Resend delivery check

The student supplied a local Resend API key and authorized one verification message to their specified inbox. Scope covers live delivery and sign-in on the designated disposable test database using the local production build. Credentials, recipient and verification code are excluded from the record. GroupRide started on the designated test database in SMTP mode and submitted one message through Resend. The application returned HTTP 202 after the SMTP submission succeeded. The student entered the delivered code in the Chromium sign-in form. The browser reached My Trips and displayed its authenticated empty state. The test server stopped and the guarded test database reset completed. The demo database was untouched. This verifies the live-delivery portion of AUTH-14 for an authorized Resend onboarding recipient. Integrated AUTH-4 release verification is pending.

## AUTH-4 offline email verification

The student requested testing the local fixture before attempting live delivery through Resend Free. The production build and Chromium authentication probe passed on `1e5ecfc` using the designated test database. The probe requested and read a fictional code from the local mailbox, completed browser sign-in and verified session recovery. All five authenticated SMTP transport tests against the loopback fixture also passed. No live email was sent and the demo database was untouched.

Observed commands were `npm run db:migrate -- test`, `npm run build`, `npm run test:auth-http` and `npm run test:concurrency -- tests/concurrency/auth-smtp.integration.test.ts`. Live AUTH-14 remains pending a Resend sending key and authorized inbox. The one-recipient onboarding test can use the Resend account email. Integrated AUTH-4 signoff and independent student review remain pending.

## AUTH-3 mounted retry identity correction

The student requested the ISSUE-204 correction after independently verifying ISSUE-202 and ISSUE-203. Scope covers full identity checks against the mounted organizer operation, adjacent organizer recovery paths that share the same storage contract, and a Chromium regression for blocked substitution and exact recovery after restoration. Starting checkout is the accumulated working diff over `72e9373`. Student review is pending.

- [Dashboard retry](../src/app/trips/%5BtripId%5D/page.tsx) compares its mounted operation against a non-migrating storage read before dispatch. Scope, organizer, adoption flag, key, method, route, trip, body and pass fields must match. The dashboard preserves changed bytes and displays a retry-blocked message. [Creation recovery](../src/app/page.tsx) and [owner adoption](../src/app/trips/pendingStore.ts) use the same comparison against their expected operation.
- The [Chromium regression](../tests/e2e/workflow.spec.ts) interrupted an owned expiry extension before server execution. Replacing the stored route and body under the same key, or replacing the record with v1 bytes, sent no writes and preserved the replacement. The trip expiry and roster remained unchanged. Restoring the exact original allowed one expiry extension using the previous key and body, and cleared the pending slot.
- The production build and all 62 Chromium cases passed, including the independent guest and separate-tab claim regressions. All 499 unit tests and 80 matching tests passed. TypeScript, ESLint and whitespace checks passed.

The production authentication probe and 13 focused PostgreSQL ownership/session tests passed with deprecation tracing enabled. Readiness verified production 200, drift 503 and development 200 after reset. Verification used the designated test database. The full PostgreSQL suite was not rerun for the browser correction. AUTH-4 integrated acceptance and independent review of this correction remain pending.

## AUTH-3 recovery execution review

Independent rerun over `72e9373` passed 499 unit tests, 80 matching tests, 13 PostgreSQL ownership/session tests and all 61 Chromium cases on the final changes. The production authentication probe, readiness, build, typecheck, lint and whitespace checks passed. The full PostgreSQL suite was not repeated. Only the designated test database was used. Student inspection pending.

Additional production Chromium checks confirmed ISSUE-202 and ISSUE-203. A legacy expiry extension interrupted by a simulated 503 recovered after separate-tab claim and explicit adoption with HTTP 200 and an empty slot. Unreadable guest storage blocked retry. Replacing the record after a guest registration committed but before delivering its 201 preserved the replacement and withheld the leave URL. Restoring the original record and retrying yielded one matching driver.

[ISSUE-204](../WORKPLAN.md#bugs-and-open-issues) was reproduced separately on the owned dashboard. Intercept a new expiry extension before server execution with a 503. While Retry remains visible, keep its key, owner and trip but change the sessionStorage operation to a valid POST to the trip's drivers route with a fictional driver body. Retry returned 201 and PostgreSQL showed one driver. The dashboard compares only the key to mounted state and passes the newly read record as both the request and expected operation. This required changing browser storage and did not bypass server ownership checks.

## AUTH-3 recovery execution corrections

The student requested ISSUE-202 and ISSUE-203 corrections after independently verifying the original ISSUE-198–201 cases. Scope covers separate-tab claim recovery, guest dispatch and pass cleanup validation, and production browser regression checks. Starting checkout is the accumulated working diff over `72e9373`. Student review is pending.

- **ISSUE-202.** [Trip dashboard](../src/app/trips/%5BtripId%5D/page.tsx) now probes receipt authorization for a signed-in legacy retry even if the displayed snapshot still says unclaimed. The legacy denial may fall back to an owner-scoped receipt probe after checking the same persisted pending operation. A terminal receipt resolves the original slot; NO_RECEIPT offers explicit owner adoption and refreshes the snapshot. [Chromium regressions](../tests/e2e/workflow.spec.ts) use the actual separate-tab claim link for both a never-sent and a committed-but-unacknowledged driver write, without reloading the original tab. They verify the original key/body, no unconfirmed write, owner replay or adoption, a single persisted driver and slot clearance.
- **ISSUE-203.** [Guest registration and leave](../src/app/join/%5BinviteId%5D/JoinForm.tsx) revalidate the writable stored operation immediately before dispatch and the exact current operation before terminal effects. The comparison includes scope, key, method, route, body, trip ID and remembered-pickup metadata. [Pending storage](../src/app/trips/pendingStore.ts) permits the cleanup phase only after a matching read, and the remembered-pass installer rechecks that identity inside its storage lock. Guest dispatch uses an already-migrated record without implicitly rewriting replaced v1 data. [Guest tests](../tests/e2e/invite-leave.spec.ts) exercise missing, malformed and changed records after a retry button becomes visible, verify zero outgoing mutation requests and unchanged roster, then restore the fixture record and recover normally. The [pickup cleanup test](../tests/e2e/address.spec.ts) also replaces the pending pass secret, verifies no registration or deletion dispatch, restores the original and completes cleanup. A dedicated unit case protects the cleanup transition.
- The initial four-case Chromium run passed both claim cases; the guest cases encountered Playwright strict-mode errors because an unfiltered alert locator also matched the route announcer. Filtering on the actual retry-blocking message corrected the assertions. The subsequent full browser run passed 61 cases and the production authentication probe passed with no pg queued-query warning. This full run preceded the final narrow non-migrating dispatch guard adjustment, which is covered by the targeted rerun. Unit tests passed 499 cases, matching tests passed 80, and typecheck, ESLint and whitespace checks passed. Only the designated test database was used; demo data was untouched.

- Final build verification: the six targeted Chromium cases passed, including both separate-tab claim orders, guest registration and leave tampering (including a replaced v1 record), pass cleanup, delayed registration and remembered pickup recovery. The production auth probe passed again, all 13 focused ownership/session PostgreSQL cases passed with deprecation tracing and readiness observed production 200, drift 503 and development 200. Final typecheck, lint and whitespace checks passed. The full 355-case PostgreSQL suite was not repeated for these browser-only fixes. Student independent review and AUTH-4 integrated acceptance remain pending.

## AUTH-3 correction review

Independent rerun on the working diff over `72e9373` passed 498 unit, 80 matching, 13 focused PostgreSQL ownership/session and 58 Chromium tests. Typecheck, lint, production build, whitespace, the production authentication probe and readiness passed. The full PostgreSQL suite was not repeated. The original ISSUE-198–201 scenarios passed. Two additional production Chromium probes used a fictional account and guest on the designated test database. Demo data was untouched. Student inspection pending.

- [ISSUE-202](../WORKPLAN.md#bugs-and-open-issues) interrupted a signed-in user's unclaimed trip extension with a simulated 503 before application. The pending record was v2 legacy. After claiming through the offered second tab, two Retry clicks in the first tab still sent legacy scope and received 401. Reloading and probing offered Apply earlier change.
- ISSUE-203 loaded a valid pending guest driver registration, waited for Retry registration, then replaced the stored bytes with invalid JSON before clicking. The browser sent the cached operation. HTTP returned 201 and PostgreSQL held one driver. This differs from malformed data already present on initial load.

## AUTH-3 browser review corrections

The student requested corrections for ISSUE-198–201 on the accumulated working diff over `72e9373`. Scope covers explicit legacy recovery, cross-tab challenge privacy, deliberate activity renewal, route-specific pending body validation and regression verification. Student review is pending.

- **ISSUE-198.** A receipt-only probe now captures the authorized recovery scope. An exact NO_RECEIPT response offers the original change and requires confirmation before application; the trip may be unclaimed, owned by the authenticated organizer, or provably expired. The server continues to check authorization and terminal receipts under its original locks. Chromium verified active legacy recovery, purged legacy recovery with 410, and owner adoption, all releasing the original pending key.
- **ISSUE-199.** External transitions immediately clear form inputs and the challenge and fence late form responses with a generation. The browser probe now queues two real forms on the Web Lock before either publishes a transition, confirms the stale tab sends no verification, and checks the previous email and code fields are gone. During the first regression run the new invalidation also erased the initiating tab's lost-verification error after its own transition. Capturing whether the probe began during local verification corrected that race; the subsequent production authentication probe passed.
- **ISSUE-200.** Activity moved from wrapper initialization to successful owned navigation and deliberate authenticated actions, with no renewal on a legacy link, denied navigation, polling or pending recovery. The probe changes the stored idle deadline to one day and compares it before/after each observed action. My Trips, owned-trip navigation and an expiry-extension mutation renewed; a missing trip, polling and explicit pending recovery did not.
- **ISSUE-201.** Pending validation calls the existing request normalizers for both v1 and v2, before rewriting or sending a record. Tests cover each supported route and a malformed create in Chromium; raw invalid bytes remain unchanged. The new [unit tests](../tests/unit/pending-store.test.ts) passed as part of 498 unit tests, and all 80 matching tests passed. The production probe also passed its existing failed-v1-write and guest post-purge checks.
- The first attempted browser probe found the local Docker daemon stopped (connection refused at the test database). Starting Docker Desktop and the existing Compose database recovered the environment without a database reset outside the guarded test commands. The demo database remained untouched.

- Final verification: the complete 58-case Chromium suite passed after the four initial fixes. The subsequent build added suppression of activity after automatic creation/recovery navigation and immediate clearing of the stale session display. The production authentication probe passed again on that build, including a recovered create without renewal and a rejected code corrected in the original challenge. Its logout assertions now wait for the real 204 response, document navigation and confirmed shared marker, since hiding a stale form can precede completion of logout. The wrong-code assertion waits for the actual error after readback. The final focused PostgreSQL ownership/session suite passed 13 cases with deprecation tracing and no queued-query warning. Readiness passed production 200, drift 503 and development 200. Typecheck, ESLint, build and whitespace checks passed. The full 355-case PostgreSQL suite and full 58-case browser suite were not rerun after the final narrow browser-only adjustments. Combined history restoration and delayed private-response acceptance remain part of AUTH-4. Student independent review is pending.

## AUTH-3 independent browser review

On the working diff over `72e9373`, typecheck, lint, 485 unit tests, 80 matching tests, build, whitespace, 13 focused ownership/session PostgreSQL tests, the production authentication probe, all 58 Chromium regressions and the isolated populated upgrade/claim/rollback passed. The full PostgreSQL suite and separate readiness runner were not repeated. Only disposable containers and the designated test database were used. Student review pending.

Extra production Chromium checks found [ISSUE-198–200](../WORKPLAN.md#bugs-and-open-issues). Seed a v1 pending driver POST with a fresh key and no receipt on an unclaimed test trip. Two Retry clicks each returned 409 NO_RECEIPT with probe headers and no Apply option. The same happened after expiry and purge. The slot remained occupied in both cases. The first post-purge navigation timed out waiting for network idle. Repeating with DOM and control waits completed. Enter a fictional code in tab A and verify another mailbox in tab B. Once A displayed the new identity, its original challenge email and six entered digits remained visible. Navigating to a nonexistent trip sent POST activity despite the failed trip load. Static inspection found the only browser activity call in SessionView.

For ISSUE-201 a Node probe using in-memory sessionStorage supplied a valid key, POST /api/trips, null tripId and an empty normalizedBody object. storageWritable returned true and rewrote the bytes into a v2 legacy-unbound record. No request was issued by this probe.

## AUTH-3 organizer browser implementation episode

The student authorized starting the organizer browser workflow while ISSUE-194 and ISSUE-195 remain open. Bounded work covers browser sign-in and session transitions, My Trips, authenticated creation and trip management, pending-operation isolation, production browser verification and the ISSUE-196 cutover instruction. The same episode also completes the outstanding ISSUE-194 and ISSUE-195 verification. The starting checkout is the accumulated working diff over `72e9373`. Student review is pending.

- **ISSUE-194/196.** `bash scripts/check-auth-upgrade.sh` passed with PostgreSQL 18.7 and Node 26.15.1 in disposable containers sharing a network-isolated loopback. The restored fictional 014 fixture included active and inactive roster entries, a preview, a saved assignment and three receipts. The real setup entry point validated migration checksums, passed twice through 018 and preserved the dataset. The application claimed the trip, verified its owner and invite, and replayed the legacy Save receipt. The full trip, roster, preview, assignment and receipt projection matched before and after, apart from the intended owner assignment and redaction. The separate rollback copy retained the 014 ledger and original projection. [Rehearsal](../scripts/check-auth-upgrade.sh) · [Application assertions](../scripts/check-auth-upgrade.ts)
- **ISSUE-195.** `NODE_OPTIONS=--trace-deprecation npm run test:concurrency -- tests/concurrency/auth-ownership.integration.test.ts tests/concurrency/auth-sessions.integration.test.ts` passed 13 cases. The new tests exercised three list pages with tied departures, excluded expired and foreign trips, replayed lost claim and Save acknowledgements under a new session for the same user, and used PostgreSQL blocker observation for both claim/replay lock orders. The pg warning did not recur. [Ownership tests](../tests/concurrency/auth-ownership.integration.test.ts)

- **Browser delivery.** The [organizer browser workflow](../src/app/organizer/SessionView.tsx) provides email sign-in, account switching and sign-out, paginated My Trips, authenticated zone/address creation, and explicit claim. It confirms cookie transitions under an origin-wide Web Lock, masks private views on session changes, and preserves one scoped pending slot per tab. Legacy recovery starts with a receipt-only probe. A pending owner request becomes available again after the same account reauthenticates. The workflow stores an allowlisted return path in tab sessionStorage so it survives document replacement through sign-in, then removes it and reauthorizes on arrival. The direct return path avoids redirect query parameters. The remaining acceptance catalog, including the combined history restoration and delayed private-response cases of AUTH-21, requires integrated AUTH-4 closeout.
- **ISSUE-187.** `npm run test:e2e` passed all 58 production Chromium cases. Organizer fixtures use a fictional OTP-verified session, and independent guest browsers use empty cookie and storage state. The designated test database now migrates and resets before the production server starts, so a previous test run’s fixture keys cannot block readiness. Address, guest, preview, late-response, rebinding and recovery cases passed. [Fixture](../tests/e2e/organizer.ts) · [Runner](../playwright.config.ts)
- **ISSUE-185.** `NODE_OPTIONS=--trace-deprecation npm run test:auth-http` passed. Chromium observed an actual second verification waiting on the origin-wide lock and rejected it after the first tab changed the session. The probe withheld real fixture verification/login and all-browser logout cookie headers, abandoned the originating tabs, and delivered the older headers after later sign-ins. My Trips masked the unexpected login and required reauthentication after the late cookie clear. It also verified readback after loss with and without a cookie, My Trips after app and browser-process restart at phone width, explicit claim, account switching with a retained operation, exact recovery after re-login and v1 write-quota failure preserving the original bytes. The existing 15-operation HTTP matrix and guest post-purge button click passed. [Production probe](../scripts/check-auth-http.ts)
- TypeScript, ESLint, 485 unit tests, 80 matching tests, the production build and whitespace checks passed. The full `NODE_OPTIONS=--trace-deprecation npm run test:concurrency` rerun passed 355 tests across 18 files with no queued-query warning. The first readiness rerun detected a missing public landing-page heading in the neutral session shell. Restoring that heading preserved the private-data rendering guard. After rebuilding, `npm run test:readiness` passed production HTTP 200, drift HTTP 503 and development HTTP 200 after reset. The production auth probe passed again on that final build, including the delayed all-browser logout case. The full Chromium regression suite was rerun on the final build after the public-heading adjustment and passed all 58 cases. Documentation verification passed 106 changed local links and six updated issue rows. The HTTP/Chromium fixtures and PostgreSQL checks used the designated test database or disposable containers. Student review and the AUTH-4 integrated release and configured live SMTP checks remain pending.

## AUTH-2 closeout review

Independent rerun over `72e9373` passed 351 PostgreSQL tests, the production HTTP matrix and Chromium retry click with deprecation tracing and no queued-query warning. Readiness returned 200, 503 on drift and 200 after reset. Typecheck, lint, 485 unit tests, 80 matching tests, build, whitespace and the isolated PostgreSQL backup/restore/rollback script passed. Only the designated test database and disposable cluster were used. The performance evaluations were not rerun.

At the time of review the upgrade script checked one trip and two receipts via raw SQL, and the ownership tests checked one-page lists, injected acknowledgement loss for creation and replayed an acknowledged claim. Additional AUTH-06/08/09/18 evidence and the outdated cutover migration range are tracked under [ISSUE-194–196](../WORKPLAN.md#bugs-and-open-issues). Student review remains pending.

## AUTH-2 HTTP and upgrade verification episode

The student asked to continue AUTH-2 after independent ISSUE-191 review. Bounded work covers the browser retry click, route authorization verification, isolated backup/restore rehearsal, regression fixture compatibility and the noted pg diagnostic. Starting checkout is the accumulated working diff over `72e9373`. ISSUE-191 remains closed. Student review of this episode is pending.

Observed on the working diff over `72e9373`:

- The production Chromium probe seeded the detached historical failure in the designated test database. It loaded the invitation before expiry, purged the trip, reloaded the unavailable invitation, and clicked **Retry registration**. The browser received stripped terminal 410, removed the retry button and cleared `groupride.pending.v1`. See [the probe](../scripts/check-auth-http.ts). ISSUE-191 stays closed with no change to its implementation.
- The production HTTP probe used two independently verified organizers. It checked 15 trip operations for stale-client, signed-out, legacy and other-organizer denial. It exercised own create/list/read/claim, details, expiry, roster changes, preview/edit/rematch/save/reopen/clear, receipt isolation including denial before the owner first uses the key, cached preview isolation, venue and scoped pickup and driver-start search, independent guest registration/status/leave and address-pass use/Forget. AUTH-3 browser-only transitions remain pending.
- The disposable, network-isolated PostgreSQL 18.7 [rehearsal](../scripts/check-auth-upgrade.sh) used migrations 001–014 to build a fictional pre-auth database, ran `pg_dump` and `pg_restore`, applied 015–018 to the copy, verified preserved trip/invite IDs, keys, fingerprints and outcomes, and verified redaction. It restored the original backup into a separate rollback database and confirmed its pre-auth schema and projection. Chromium replay was verified separately against equivalent test fixtures.
- `NODE_OPTIONS=--trace-deprecation` traced ISSUE-170 to queued roster queries on one checked-out client. The affected service, repository, plan and preview reads now await queries in order while preserving the existing snapshot. The ownership/mutation/preview, guest, address reuse/evidence and shared-pickup rerun passed 107 tests and the production probe passed with tracing enabled and no queued-query diagnostic.
- A broad first run exposed a pre-existing fixture rewind that removed the newer migration ledger while leaving auth tables. The result was `organizer_users already exists` in subsequent suites. The disposable designated test database was repaired with offline and role checks. The rewind now removes its own auth additions and the test uses the full migration ledger. The shared address, synthetic and race fixtures seed legacy trips using the setup role, while creation/venue recovery tests obtain real OTP-backed test sessions. Guest replay tests assert the scoped 404 contract for a changed request. [Rewind fixture](../tests/fixtures/downgrade-auth.sql) · [Address fixture helper](../tests/concurrency/helpers/address.ts)
- A broad run also exposed intermittent upward rounding of the Geoapify Retry-After header. A 7-second upstream interval could become 8 when adding and subtracting the floating-point monotonic timestamp. The new response keeps the original seconds while honoring any longer prior cooldown. [Fix](../src/geoapify/quota.ts) · [Deterministic regression](../tests/unit/matrix-batches.test.ts)
- The final `NODE_OPTIONS=--trace-deprecation npm run test:concurrency` passed all 351 tests across 18 files. The queued-query warning did not recur, and the upgraded schema rewind and address retry interval checks passed. The sequential static run passed typecheck, lint, all 485 unit tests, all 80 matching tests, the production build and whitespace checks. The demo database remained untouched.
- `npm run test:readiness` observed production HTTP 200, HTTP 503 `DATASET_MISMATCH` after test drift and development HTTP 200 after guarded reset. D2 passed both lock variants. P-01 zone and L-17 address-fixture runs each served 100 distinct uncached previews. Competing p95 was 11.3 ms for the zone run and 15.2 ms for the address run, with respective increases of 0.7 and 5.0 ms. The evaluation runners used the designated database and wrote fresh results to temporary paths via `GROUPRIDE_EVAL_OUTPUT`, preserving the historical artifacts. [D2 runner](../scripts/eval-concurrency.ts) · [Responsiveness runner](../scripts/eval-responsiveness.ts)
- The AUTH-3 organizer browser interface, prior organizer Chromium fixtures and concurrent authentication checks remain pending. The isolated database rehearsal did not run a browser against the restored copy. AUTH-4 still owns the integrated release rehearsal, and configured live SMTP delivery remains pending. Student review of this episode is pending.

## AUTH-2 redacted guest expiry correction

The student requested a fix for ISSUE-191 on the working diff over `72e9373`, including already-migrated rows and a permanent PostgreSQL regression. Scope covers historical guest receipt linkage, purge, and terminal recovery. Student inspection pending.

Migration 018 is additive on the working diff over `72e9373` and preserves migration 017's checksum. Authorized exact guest replay restores a verified trip association under the existing key and trip locks. Future purge also writes a hashed invitation scope, so expiry recovery works even when no replay occurred before deletion. A detached historical registration failure whose earlier purge left no invitation evidence can still replay its sanitized original rejection. The code does not infer expiry from a missing invitation.

The PostgreSQL regression executed migration 017 against historical failure fixtures, copied the resulting detached rows, and exercised the actual guest HTTP route. It observed 422 with `not_applied` while active, stripped 410 before and after purge, and stripped 410 after purge for a receipt never relinked. The older no-invite-evidence fixture returned a sanitized 422 with terminal metadata. Changed requests or invitations and a new key returned receipt-free 404. No driver or response data was restored. The combined ownership, mutation and preview/commit suites passed 43 tests, including the permanent ISSUE-191 case. Typecheck, ESLint, production build and git whitespace checks passed. The existing pg deprecation warning recurred (ISSUE-170). Only the designated test database was changed.

## AUTH-2 historical receipt review corrections

The student requested fixes for ISSUE-188–190 after independently verifying unit tests (484), typecheck, links and whitespace. The bounded episode covers exact pre-ownership expiry recovery, durable and runtime historical payload redaction, and the temporary browser creation gate with pre-upgrade recovery. AUTH-2 remains open for its broader verification. Student inspection of the corrections is pending.

Working diff results over `72e9373`:

- ISSUE-188: Exact HTTP retry of an organizer registration represented by the migrated pre-ownership purge sentinel returned 410 with only generic expiry and matching terminal metadata. Changing the body or route returned receipt-free 404. Tests for newer purges still denied a different organizer.
- ISSUE-189: Added migration 017 without changing the checksum of 016. The isolated upgrade fixture preserved all 13 keys and erased malformed success/failure payloads and conflicting associations. Runtime strict schemas retain provable guest registration success and redact extra fields, cross-route guest data and historical errors. Historical failures deliberately retain status and terminal metadata only because their diagnostics are free-form. Verified pre-ownership create, registration and commit successes remain live when structurally valid and associated.
- ISSUE-190: The home page provides receipt-only probes for already stored creations while sign-in UI remains pending. Production Chromium confirmed there was no fresh creation action or new pending slot, a proven receipt cleared its original slot and navigated to the recovered trip, and an unresolved probe kept its original key without creating a trip. The authenticated create API still passed its browser probe.

`npm run test:concurrency -- tests/concurrency/auth-ownership.integration.test.ts tests/concurrency/mutations.integration.test.ts tests/concurrency/preview-commit.integration.test.ts` passed 42 tests. The unit suite passed 484 tests. Production Chromium, production/development readiness, build, TypeScript, ESLint and whitespace checks passed. The designated test database was the only database changed. ISSUE-188–190 are closed for these fixes. The full HTTP authorization matrix, backup/restore rehearsal and remaining regression caller conversion are still open, and AUTH-3 still owns the full authenticated browser workflow and ISSUE-185. Student inspection pending.

## Trip expiry row alignment

The student asked to center the trip expiry text vertically with its extension button on the organizer dashboard. The change starts at `2bd55ea` and is limited to that row.

The expiry row centers its text and button vertically and retains wrapping for narrow screens. Lint, `git diff --check`, and the production Chromium expiry-extension case passed. Student review is pending.

## Per-passenger detour label

The student requested clearer driver detour-limit wording. This change covers the organizer's add and edit forms, driver roster, and guest driver registration on the working diff over `58c9a61`.

Forms display “Detour limit per passenger (minutes)” and the roster repeats the scope beside the saved value. The invitation demo uses the same label. Lint, typecheck and three production Chromium cases covering organizer add and edit and guest driver registration passed. The invitation demo script was checked for the new label. Independent student review is pending.

## Geoapify quota cooldown

The student requested pausing live Geoapify requests after a quota response and telling users to try later anywhere they can look up an address. The work starts at `80e1fb5` with unrelated documentation, PDF and lockfile edits already present. Scope covers venue, driver and passenger search, guest invite search, and live route estimates.

The existing process-local limiter now applies one cooldown to both provider endpoints and always sends retry guidance to the browser. If Geoapify supplies no usable interval, the fallback is 15 minutes. The browser shows the same message for search and routing limits and skips autocomplete while that interval is active. The daily account credit budget is outside this change.

Lint, typecheck and 482 unit tests passed. The first loopback run exposed an incorrect test assertion that expected a covered preview after Save to keep the pre-Save preview ID. Save advances the trip version. The regression now checks the plan contents, reused leg count and absence of new provider calls.

The corrected run passed all 102 live-search, Geoapify and provider-privacy cases. The loopback tests verified venue, driver, passenger and invite search, shared search-to-matrix blocking, a malformed retry hint with 15-minute fallback, and a covered preview with zero new matrix calls. The provider calls were stubs and consumed no live credits.

All 28 Chromium address workflows passed on the production build. The new cases verified the quota message, local suppression of repeated autocomplete, manual resumption after the pause, and a routing quota reply pausing address search. Local documentation links and `git diff --check` passed. Independent student review is pending.

## Organizer trip details

The student requested editing a trip's name and departure from the organizer dashboard. The edit must preserve saved rides and move the deletion deadline when the new departure requires a later date. Work starts on the expiry working diff over `53c1d4c`. The destination and trip mode stay fixed in this change.

The private dashboard reuses the departure picker, prefilled in UTC. Migration 014 adds a details revision so the keyed edit detects competing metadata changes without changing the matching version or rewriting the committed preview. The PostgreSQL test covers address-plan preservation and reopening, invite refresh, stale edits, same-key replay and preserving a longer expiry extension. The targeted run passed 53 PostgreSQL cases, including upgrade and response-shape checks. All 22 organizer workflow cases passed in Chromium against the production build, including the rename and reschedule and daylight-saving checks. Independent student review is pending.

Migration 014 applied successfully to the local demo database without a reset. Typecheck, lint, 482 unit tests, 80 matching tests, local documentation links and `git diff --check` passed.

## Trip expiry

The student asked for a one-day default retention window, a visible deletion time and an extension option. GroupRide stores departure time, so this change uses that timestamp for new trips. The work starts at `53c1d4c` with unrelated local documentation and deliverable edits. Existing trips and seeded demo rows are outside the automatic deletion policy.

Migration 013 adds trip deadlines and associates new mutation receipts with their trips. The sweeper redacts receipt bodies and deletes the expired trip in one transaction. The address workflow regression prepares a saved plan with an invited guest, verifies an idempotent extension, forces the trip across its deadline, and checks visibility, deletion and terminal retry behavior. The first integration run found an organizer-scoped token in the new guest test and an outdated dashboard response allowlist. The corrected invitation-scoped fixture and allowlist passed all 36 focused PostgreSQL cases. The database contract test, 482 unit tests, 80 matching tests, lint and typecheck also passed.

All 336 PostgreSQL integration checks passed on the full rerun. The first Chromium launch exposed a startup cleanup connection left idle in the app pool, causing the guarded test reset to reject. Startup now waits for the first sweep to close its dedicated connection before serving requests. Each scheduled sweep likewise closes its connection. The additive migration completed on the designated local demo database with no reset.

After the connection fix, the production Chromium run passed 54 of 55 cases, including the new expiry-extension case. The departure assertion found two time elements after the deadline was added. Scoping that assertion to the departure heading cleared the failure, and all 21 dashboard workflow cases passed on the follow-up production run. Readiness passed in production and development, including the expected production rejection during fixture drift. Local documentation links and `git diff --check` passed. Independent student review is pending.

## Documentation freshness audit

On 2026-12-02 the student requested an audit of the repository documentation. The audit covered the nine tracked Markdown documents and both slide exports against local `f3cfc50`, the source, and the package scripts. The working diff updates the README, current handoff and issue register, architecture contracts, attribution, and writeup checklist. The published branch was verified separately with `git ls-remote origin refs/heads/main` and returned `930ca40`.

The two PDFs describe `6549eae`. Their contribution slides use the Node 24 baseline and their last slides place manual editing in future work. The presentation draft also depicts the earlier workspace model. The exports retain their cited revision. The [refresh checklist](../deliverables/WRITEUP.md#refresh-the-slide-exports) records the changes to make in the editable deck for a current-app presentation. The editable source is absent from the checkout. ISSUE-171 tracks that review.

Local Markdown file and anchor checks and checks of the 37 distinct PDF GitHub revision links passed. The three Austin venue and building citation pages resolved. Twenty documented npm commands and four direct script paths matched the checkout. `npm run test:setup` passed two checks, `npm run test:matching` passed 80 tests, `docker compose config --quiet` passed, and `git diff --check` passed. The live Geoapify pilot and Canvas submission were outside this audit. Student review is pending.

## Submission documentation audit

On 2026-12-03 the student asked to align the documentation and commit it with both slide exports. The audit used application revision `534cf7e`, inspected all nine tracked Markdown documents, and read the ten-slide writeup and the 16-slide technical reference. The final PDF describes `534cf7e` and the two-driver, four-passenger Austin rehearsal. The technical reference keeps its labeled `58c9a61` snapshot. The next application revision clarified the driver labels while preserving the per-passenger eligibility rule. The audit checked the PDF repository citations at their named revisions and checked local Markdown paths and anchors. The local `EXPLANATION.md` study notes were reviewed separately and remain excluded from Git. The local Canvas template also remains outside the commit.

The current source and contract review covered the short Preview publication lock, version-checked Save, dashboard polling, direct participant edits, same-trip route reuse, expiry, and the two-stage shared-pickup solver. Historical observations remain attached to their recorded revisions. In D-2, the short-lock test paused after matching and committed the cancellation before publication. L-14 independently records a cancellation while the address-routing step was still open. [D-2 harness](../scripts/eval-concurrency.ts) · [L-14 recording](#checkpoint-c-implementation)

The audit checked 564 local Markdown links, 19 internal PDF destinations, 65 distinct PDF URLs for citation scope, and the documented npm and direct-script commands. Repository PDF links resolved to tracked evidence at their cited revisions. On Node 26.14.0, the setup suite passed 2 checks, the matching suite passed 80, and the unit suite passed 482. The contribution check seated two riders with Dana and returned one 230-second pickup charge. Typecheck, Compose configuration validation and whitespace checks passed. No database reset or live provider call ran. Student inspection of the PDF, the updated live Austin rehearsal, and course access and Canvas confirmations remain pending.

## Node 26 runtime migration

The student requested moving GroupRide to Node 26 and eliminating the per-terminal PATH override. The work starts at `930ca40` with unrelated documentation, deliverable, and lockfile edits already present. Scope covers the Homebrew runtime repair, repository pins, setup instructions, and compatibility verification.

The old default Node 26.9.0 failed before startup because it required `libsimdjson.33.dylib`. Homebrew upgraded Node to 26.14.0 and installed its dependencies. The upgrade advanced simdjson again, so the existing side-by-side Node 24 build required an upgrade to 24.23.0. A fresh zsh login shell selected `/opt/homebrew/bin/node` and reported Node 26.14.0 and npm 11.21.3 with the existing PATH. The alternate binary also reported 24.23.0 when invoked by absolute path. No shell startup file was edited.

The working diff changes `.node-version`, the package engine and `@types/node` pins, the corresponding lock entries, and the setup instructions. The first typecheck found the revised worker error type and histogram declarations. The worker now narrows the error payload and telemetry derives its histogram type from `monitorEventLoopDelay`. The known typecheck failures cleared on rerun.

On Node 26.14.0, `npm ci` installed 405 packages. npm reported the existing ESLint deprecation and install-script notices for esbuild and fsevents. Lint, typecheck, setup (2), matching (80), unit (482), and the database contract test (1) passed. The documented contribution command using `--import tsx` passed with two riders, one charge and 230 seconds. The reference generator emitted 700 inputs and the one-sample shared-pickup benchmark passed. The full benchmark was not repeated.

The test database had zero other clients before the database checks. All 335 PostgreSQL concurrency and integration checks passed. The pinned pg 8 driver reported a queued-query deprecation for the future pg 9 release. That warning is recorded as ISSUE-170.

`npm run test:e2e` built and started the production app on Node 26 and passed all 54 Chromium cases, including shared pickup preview/save/reload and telemetry origin checks. `npm run test:readiness` observed a working landing page and HTTP 200 in production, HTTP 503 `DATASET_MISMATCH` after fixture drift, and a working landing page and HTTP 200 in development after reset. The database and browser runs used the designated `groupride_test` database.

Independent student review of the migration is pending.

## Regression relevance audit

On 2026-11-26 the student asked Codex to catch up on GroupRide and assess earlier checkpoint tests against the changed workflows. The audit starts at `d6f9b8a`, with pre-existing course documentation and deliverable edits in the worktree. Application and test sources were reviewed without edits. Student inspection remains pending.

| Tests | Current coverage and disposition |
|---|---|
| W0 setup, C-18, L-01/L-02 upgrade/reset | Keep the guarded reset, drift and role checks. The address upgrade still needs to preserve W6 zone plans, previews and receipts. The reconstructed W6 upgrade test also checks an invitation ID is backfilled. Its title and downgrade comment still name 002 alone even though the fixture now removes and reapplies 002–004. [Upgrade case](../tests/concurrency/address-reset-upgrade.integration.test.ts) |
| W1 matching, oracle and greedy controls | Keep the independent fixtures, oracle, validation and greedy controls. Both location modes call the same solver after building different directed edge costs. Zone cost 7 and address detour seconds exercise different projections. The independent address projection comparison checks that routing times produce the right edges before the solve. [Zone solver tests](../tests/matching/matching.test.ts) · [Address comparison](../tests/matching/address-projection.compare.test.ts) |
| W2–W4 mutations and interleavings | Keep the PostgreSQL tests for receipts, savepoint rollback, lock scope, stale publication and commit, and uncertain outcomes. Guest registration, details edits, and plan clearing use these transaction paths. Older capacity, cancellation and withdrawal bodies still enter the current service and protect supported callers and pending retries. Tests for lost HTTP replies and lost database COMMIT acknowledgements observe distinct failures. [Mutation cases](../tests/concurrency/mutations.integration.test.ts) · [Race and recovery cases](../tests/concurrency/races-recovery.integration.test.ts) |
| W3 browser and reducer | Keep the directional cost, reload, stale-save, rematch and session-storage cases. WF-2 already uses **Edit driver**. The inactive-roster browser test verifies hidden rows, while the receipt and database tests verify the records remain inactive. The reducer checks response ordering independent of how the dashboard renders driver cards. [Organizer browser cases](../tests/e2e/workflow.spec.ts) · [Reducer cases](../tests/unit/reducer.test.ts) |
| A–D address search, projection, reuse and deadlines | Keep picker confirmation and stale-result cases, provider stub tests, signed scope, evidence validation and handoff tests. Invitations use the same location picker, selection service, and address matching path. The address invitation browser case checks invite scope and registration. The organizer address workflow separately verifies keyboard operation, saved units and reload. [Organizer address cases](../tests/e2e/address.spec.ts) · [Invitation cases](../tests/e2e/invite.spec.ts) |
| W5/W6 evaluations and demos | Keep the W6 artifacts tied to their recorded zone baseline. D-1 evaluates the solver shared by both modes. D-2 measures the zone lock experiment and P-01 measures the zone HTTP load. The address run of the responsiveness script supplies L-17 fixture evidence. The zone `test:demo` scenarios still cover stale save and rematch, while the fixture `demo:invites` walkthrough verifies the guest registration and address-plan happy path. [Evaluation commands](../README.md#setup-and-demonstration) · [Invitation demo](../README.md#run-the-invitation-demo) |

- **ISSUE-094.** The L-04 test titled “EVERY write route” constructs eight handler entries. Clear-plan POST and the invite search, driver and passenger actions are absent. Both new route modules call the common request guards by inspection. The existing test still checks the eight older entries. Extend the table with the current endpoints and their real methods and params before relying on its broad claim. [Existing boundary test](../tests/concurrency/address-selection.integration.test.ts) · [Clear route](../src/app/api/trips/[tripId]/match/clear/route.ts) · [Invite route](../src/app/api/invites/[inviteId]/[action]/route.ts)
- **ISSUE-095.** The earlier address-workflow SQL capture runs a dashboard read before committing a plan. Only the stored-hit lookup needs `match_previews` in that state. The later L-12 test commits a plan, seeds a hit for the new version and exercises both preview SQL paths. Both checks reject a textual `evidence` reference, so `SELECT *` could load the column while passing either check. The repository currently uses explicit projections. Keep and strengthen the later case, then remove the older overlapping probe. [Earlier probe](../tests/concurrency/address-workflow.integration.test.ts) · [L-12 probe](../tests/concurrency/address-evidence-reads.integration.test.ts) · [Repository projections](../src/trips/repository.ts)
- **ISSUE-096.** Current browser coverage includes a zone details edit that invalidates a saved plan, address replacement and persistence on a trip with no saved plan, guest registration on an open trip, and a successful address invitation demo. Add a post-save roster-change scenario through the current address interface, with the old plan invalidated and the replacement checked after reload. A late invite registration or a replacement pickup would exercise a path that the older capacity PATCH tests do not enter. [Address edit workflow](../tests/e2e/address.spec.ts) · [Invitation workflow](../tests/e2e/invite.spec.ts) · [Demo script](../scripts/demo-invites.ts)
- **ISSUE-097.** `npm run test:readiness` exited 1 at the production landing-page assertion. `GET /` returned 200 and the new heading `Create a trip`, while the script expected `<h1>GroupRide</h1>`. The assertion ran before the health and drift checks. An in-memory diagnostic changed the expected heading and ran the same readiness phases. It observed production landing and health 200, production 503 `DATASET_MISMATCH` after changing the seeded edge, and development landing and health 200 after reset. The readiness contract still applies. The checked-in command still fails until its assertion is updated. [Readiness script](../scripts/check-readiness.ts) · [Current landing page](../src/app/page.tsx)

On Node v24.22.3, `npm run lint` and `npm run typecheck` passed. `test:setup` passed 2 cases, `test:matching` passed 71, `test:unit` passed 469, `test:database` passed 1, `test:concurrency` passed 289 across 12 files, and `test:e2e` built production and passed 35 Chromium cases. `test:demo` passed all three zone cases on the production build at port 3000 against `groupride_test`. On the same server, `demo:invites` registered two drivers and three passengers, and reloaded the saved fixture plan with two matches, one unassigned rider and 82 seconds of estimated detour. The PostgreSQL runs emitted the `pg` deprecation warning about overlapping queries on one client. The audit used the designated test database, fixture data and loopback provider stubs. Live provider calls and the historical timing experiments were outside this rerun.

## Regression audit follow-up

The student asked to implement the four audit dispositions and reassess database concurrency coverage for the invitation workflow. Starting revision `d6f9b8a` with the audit and course edits already in the worktree. The bounded change covers the readiness script, tests for route guards and display-read projections, a browser rematch after guest registration, and a controlled PostgreSQL race between guest registration and an organizer action. Student inspection is pending.

| Finding | Change on the working diff |
|---|---|
| ISSUE-094 · L-04 route inventory | The integration test exercises 12 trip, search, and invite actions with their actual methods, paths and parameters. Each rejects the origin and fetch-metadata cases independently with `403 CROSS_SITE_REQUEST`. The receipt count stays unchanged. [Route inventory](../tests/concurrency/address-selection.integration.test.ts) |
| ISSUE-095 · L-12 display queries | A cached preview hit and an assigned dashboard read are checked separately against the column names supplied by real PostgreSQL results. A wildcard projection would add unallowed columns even if the SQL never refers to `evidence` by name. The earlier overlapping probe was removed. [Display-read test](../tests/concurrency/address-evidence-reads.integration.test.ts) |
| ISSUE-096 · Late guest and rematch | Chromium saves Dana with Pat at 230 seconds. A new browser context joins Brooke by invitation using the Bravo pickup. The organizer reloads and sees the cleared plan, saves a replacement, then reloads with Brooke as the sole match and Pat unassigned. The expected Bravo detour is `239 + 344 - 519 = 64` seconds from the directed fixture. [Invitation test](../tests/e2e/invite.spec.ts) · [Fixture](../data/fixture-places.json) |
| ISSUE-097 · Readiness | The production and development landing checks look for the current `Create a trip` heading. The health, fixture-drift and reset assertions are retained. [Readiness script](../scripts/check-readiness.ts) |

The earlier concurrency cases still exercise guarded writes, savepoint rollback, consistent dashboard snapshots, versioned preview publication, and same-key recovery. Those guarantees apply to invitations and organizer edits through the shared trip lock and mutation service. The address-specific PostgreSQL tests also exercise routing handoff and publication timeouts, which a zone fixture cannot cover. The added controlled race pauses an address guest registration before its transaction commits, observes its PostgreSQL backend blocking an organizer commit, and then releases it. The registration succeeds once, the save gets a receipted `409 STALE_VERSION`, and replay returns the original guest receipt without an extra version increment. A fresh organizer read sees both passengers and an empty saved plan. Durable receipt rows confirm one application and one rejection. [Shared race tests](../tests/concurrency/races-recovery.integration.test.ts) · [Routing races](../tests/concurrency/geoapify.integration.test.ts) · [Invitation race](../tests/concurrency/address-workflow.integration.test.ts)

Review blobs on `d6f9b8a` are `e5bb2bd1a076` (readiness), `288d58604082` (route inventory), `3b5985d70cbf` (display queries), `17cda2b9b28b` (invitation contention and duplicate removal), and `8432c7800018` (Chromium rematch). The initial typecheck found the project library declarations omit `Promise.withResolvers`. The race uses a regular promise barrier. The first projection run wrapped a reused pool client twice and double-counted its query. The recorder now wraps each client once, and all 64 focused PostgreSQL cases passed.

On Node v24.22.3 and the designated `groupride_test` database, the full `npm run test:concurrency` passed all 289 cases in 12 files. `npm run test:e2e` built production and passed all 35 Chromium cases, including the 64-second invitation rematch. The repaired `npm run test:readiness` observed 200 in production, 503 `DATASET_MISMATCH` with fixture drift, and 200 in development after reset. Lint, typecheck, setup (2), matching (71), and unit (469) passed. The existing `pg` warning about overlapping queries on one client still appeared. Verification used fixture data and loopback stubs. Live provider and timing measurements were outside this rerun.

## Pickup card display order

The student asked for name, address, and time in that order. This episode applies the requested sequence to the address pickup cards in plan previews and saved plans, where time is the estimated detour. Student review is pending.

The working diff over `20255ef` renders the passenger list, pickup address, and estimated detour as successive rows. A shared stop still shows one address and one detour below all its passenger names. Review blobs are `c995355149c4` for the dashboard and `c0b738d0da1d` for the stylesheet.

Lint, typecheck, and `git diff --check` passed. An isolated Chromium component check rendered the actual preview and saved card variants with the app stylesheet at 390 and 1440 pixels. Both showed Alex and Casey above Pickup Alpha, followed by a single 3 min 50 s estimated detour, with no overlap. Chromium needed approval to launch outside the workspace sandbox. The check used no database and did not rebuild or restart the running app.

Before committing the UI work, the student asked Codex to include the plan typography and pickup-card ordering on `main`. The existing address workflow assertions still expected the detour before the passenger name. This episode updates those assertions for Preview, Save, and reload. Student inspection is pending.

Lint, typecheck, and `git diff --check` passed. Chromium on the production build with fictional API responses verified the pickup-card order, font sizes, no horizontal overflow, and the saved card after reload at 320px and 1024px. The database-backed address workflow was not rerun in this episode.

## cross-spawn security update

The student asked Codex to fix the critical finding reported by `npm ci`. The scope is updating ESLint’s transitive `cross-spawn` lockfile entry to the patched 7.x release and verifying the install, audit and lint. Student review is pending. [Upstream advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

Before the fix, `npm audit` reported one critical finding (CVE-2026-137199), and `npm explain cross-spawn` traced the locked `7.0.6` to ESLint. The targeted npm update selected `7.1.2`, within ESLint’s existing dependency range. The working diff over `20255ef` changes only that package’s version, tarball URL and integrity in the lockfile (blob `f51565bffeb6`). [Lockfile](../package-lock.json#L3534)

On Node `24.22.3`, `npm ci` installed 405 packages and reported zero vulnerabilities, a separate `npm audit` exited 0 with zero vulnerabilities, `npm run lint` exited 0, and both `npm run test:setup` checks passed. The ESLint deprecation and two install-script notices still appeared. The checks covered installation and lint on macOS. Windows execution, the production build, and browser and database suites were outside this dependency check.

Before committing on Node `26.14.0` over `b7d1392`, `npm ls cross-spawn --all` showed ESLint using `7.1.2`. The npm registry audit found zero vulnerabilities, lint passed, and both setup checks passed.

## Organizer interface refresh

The student asked to make GroupRide look like a production application. This episode covers the trip creation form, organizer workspace, address picker, and their responsive layout and interaction states on the working diff over `7dc163f`. Verify existing browser workflows and inspect the layout at desktop and mobile widths. Student inspection is pending.

The interface adds a shared header, responsive setup and organizer pages, visible registration labels, and clearer selection, notice, and plan states. The trip header displays the saved name and departure in UTC. The road photo is an original generated asset served locally as a 168 KiB WebP. Desktop setup and phone dashboard screenshots were inspected at 1440 px and 390 px respectively. The phone regression selects a venue by touch, creates an address trip, and checks that both pages fit the viewport.

The stylesheet and screen changes are on the working diff over `7dc163f`. Review blobs are `a4f585611e45` for CSS, `8398bde0be0f` for the shared layout, `14efa080bd3e` for trip creation, `d8d099c8534c` for the dashboard, `de93c2f7579c` for the picker, and `7bbd3b625edd` for the address browser test.

Node 24 lint, typecheck, the production build, 461 unit tests, and all 27 Chromium workflows passed. The browser run used the designated PostgreSQL test database and the offline fixture provider. Student inspection is pending.

### Local departure entry

The student asked for a calendar date, ordinary time and time zone in the create-trip form, with conversion to the backend timestamp format. Verify the UTC conversion, daylight-saving transitions and existing create and retry workflows. Student inspection is pending.

Trip creation sends the resolved UTC instant through the existing create-trip normalizer and pending-operation workflow. The time-zone list puts common U.S. zones and UTC first, followed by the browser’s other IANA zones. The form blocks skipped clock times and offers both UTC instants for repeated times. Source blobs are `98c3a2351528` for the form and `1bf34c244a31` for conversion.

Lint, typecheck and all 469 unit tests passed. The production Chromium suite passed 26 unrelated workflows in the full run. The new clock-change case passed on a focused production rerun after scoping its alert selector to the departure form. It verifies that there is no POST in the spring gap and that selecting the second occurrence in the fall persists the expected UTC instant. The browser used the local test database and fixture provider.

### Trip dashboard loading after creation

The student reported that creating a trip redirected to a dashboard that stayed on its loading state. Investigate the local development load, repair the browser read sequencing, and verify the existing trip creation and recovery workflows. Student inspection is pending.

The running development server reproduced the stuck dashboard on an existing local trip. Chromium recorded four successful snapshot responses and the loading message stayed visible. React replayed the mount effects in development. The effect that copied the rendered generation into the ref reset the counter between starts, so the reducer saw four starts while the requests reused the first two generations.

The dashboard now allocates monotonically increasing read generations and handles the initial fetch in the mount effect. The separate refresh effect runs when a newer version invalidates the snapshot. Only the latest request can change the load error. On the same development server and saved trip, Chromium observed two successful responses, a visible dashboard, and no loading message. The check read the existing trip without writing demo data. The dashboard diff is blob `9597a4191e22` and the browser regression is `1dc4442ce9a6`.

On Node 24, lint, typecheck, 469 unit tests and all 28 Chromium workflows passed. The production browser regression creates a fixture trip and verifies that its initial snapshot replaces the loading state after one GET. The production suite also covers trip registration, stale previews, lost responses and UTC departure conversion. Student inspection remains pending.

### Clear a carpool plan

The student requested a way to clear the current plan and asked why the preview displays a version number. Add a version-checked clear action for saved plans and allow the organizer to discard an unsaved preview. Keep the roster intact, preserve same-key recovery, and hide internal version numbers from the organizer view. Student inspection is pending.

The clear action uses the existing plan invalidation transaction and keyed receipts. Its version check prevents a clear prepared for one plan from removing a replacement. Discarding a preview only dismisses it in the browser. The dashboard leaves version markers available for automated checks while the organizer sees readiness text. The service is blob `6c1b97870be9`, route `92018a38b665`, dashboard `ebbc6c76ea79`, and browser regression `c06f725ff46a`.

Lint, typecheck, the production build, 71 matching tests, 469 unit tests and all 29 Chromium workflows passed. The new browser check discards a preview, dismisses and accepts the clear confirmation, reloads with the roster intact, saves a replacement, and verifies that a same-key replay and a stale new-key request leave that replacement intact. The browser used the designated PostgreSQL test database. Student inspection remains pending.

### Edit registered participants

The student asked to edit driver and passenger details. Add roster forms for names, zones or selected addresses, driver seats, and address driver detour limits. Use the existing version check and keyed mutations, preserve unchanged registrations, and verify plan invalidation and persistence in both location modes. Student inspection is pending.

The edit forms show the current registration and ask for a signed replacement only when the organizer chooses to change an address. The service uses the existing participant PATCH routes, validates the editable fields and version, and matches a replacement token to the trip, provider, and participant role. The repository updates the original participant row. A saved plan stays in place when the submitted details match the stored details. An effective change invalidates the plan through the existing roster mutation path.

Review blobs are `ae35ab6386ca` (contracts), `3c5fa6e715ca` (service), `96400a52da8c` (repository), `0dbfdf99ff66` (organizer page), `09458bdd54de` (address browser tests), and `b7d671100902` (zone browser tests).

Lint, typecheck, the production build, 71 matching tests, 469 unit tests, 73 focused PostgreSQL integration tests and all 31 Chromium workflows passed. The new browser tests verify zone and address edits, address retention during a name change, roster persistence after reload, and saved-plan invalidation only on an effective change. Verification used the designated test database and fixture or loopback data. Student inspection remains pending.

### Seat changes through Edit driver

The student asked to remove the Reduce capacity shortcut now that Edit driver supports changing seats. Update the browser workflow and walkthrough to use the edit form. Student inspection is pending.

The dashboard now uses the Edit driver form for seat changes. The workflow reduces the seat count from two to one, confirms the saved plan clears, and saves a replacement with one matched passenger. Lint, typecheck, the production build, and both focused Chromium workflows passed.

### Active dashboard rosters

The student asked why canceled drivers and withdrawn passengers remain visible. Inspect the source of those rows and hide inactive registrations from the organizer’s roster. Verify that the dashboard stays clear after reload and that a replay does not restore a withdrawn passenger. Student inspection is pending.

The dashboard previously rendered all registrations returned by the server. Cancellation and withdrawal mark the registrations inactive in PostgreSQL. The roster now renders only active rows and shows an empty state when none are active. The snapshot API still returns inactive records for the existing read contract, and matching excludes them. Dashboard blob `ee0c43a9536f` and browser tests `cac6847532a0` passed lint, typecheck, the production build, and both focused Chromium workflows. The tests verify immediate removal from view, reload, and receipt replay.

### Driver cards in carpool plans

The student asked for plan cards titled by driver with passenger rows beneath. Use the same layout in the preview and saved plan, retain per-passenger costs and unassigned riders, and verify grouping and reload. Student inspection is pending.

The preview and saved plan share a responsive grid of cards. Each active driver has a card with filled seats and a passenger list with individual costs. Drivers without riders show an empty card. The unassigned list remains below the cards. Review blobs are `2ed116bbdb19` for the dashboard, `cbcb3d0f437b` for styles, `12df51ef70a8` for zone workflows, and `735701b00984` for address workflows.

Lint, typecheck, the production build and all 33 Chromium workflows passed on Node 24. The new browser regression verifies multiple passenger rows, individual driver groupings, an empty card, an unassigned passenger, and the same plan after reload in a 390 px viewport.

### Compact color-coded participant rows

The student requested compact, color-coded driver and passenger rows for larger rosters. Keep the two labeled rosters, participant actions, and driver cards. Verify that short entries fit on one row and longer entries and actions can wrap at phone widths. Student inspection is pending.

Drivers use green rows and passengers use blue rows. The text headings and action labels identify roles independently of color. Short roster entries fit on one line at desktop widths and can wrap on phones. Plan cards use the same colors with more compact headers and passenger rows. Review blobs are `a0f380f6678d` for the dashboard, `a2fb736c9375` for CSS, and `0b19eb935bff` for browser assertions.

The first browser run found that the compact row refactor disabled Cancel when tab storage was blocked. The affected workflow expects the existing feedback and zero requests. Restored the existing action state and reran verification.

Lint, typecheck, the production build, and all 33 Chromium workflows passed on the final revision. The layout check covers compact rows and distinct role colors on desktop, driver cards after reload, and a 68-character passenger name at 390 px without horizontal overflow.

### Shareable trip invitations

The student asked for shareable invite links that let guests register themselves as a driver or passenger. Add a separate guest page and scoped registration and address search. Verify both trip modes, receipt recovery and the separation between the public invitation and organizer data. Student inspection is pending.

Migration 004 adds a separate random invitation ID to every trip. The organizer can copy a guest link, and guests can register with either role. The guest view exposes the trip name, destination, and departure. Its address selections bind to the invitation ID. Guest registration shares the roster limits, locking, and same-key recovery of the organizer workflow.

Review blobs are `966e503b94a3` for the migration, `048dd95a0ab8` for the trip service, `1f00f8127862` for search, `c5613f8cb7ae` for guest registration, and `6cb7f4fbc91b` for the browser tests. The additive migration succeeded on the local demo database. A browser opened the existing trip’s invitation page on port 3000 and confirmed that the organizer ID was absent from the guest page. That check submitted no demo registrations.

Lint, typecheck, the production build, 2 setup tests, 469 unit tests, the database test, 289 PostgreSQL concurrency tests, and 35 Chromium workflows passed. The initial concurrency run caught three assertions that pinned the old migration history and snapshot keys. Updated the expectations and used the W6 upgrade fixture to verify a distinct invite ID is added to an existing trip. The full concurrency rerun passed. Chromium verified both registration roles in both trip modes, the guest token scope, an invalid link, the organizer preview, and exact-key retry following a lost response. External hosting and student inspection remain pending.

### Automated invitation demo

The student asked for a script that creates a trip, shares its invitation, and onboards fictional drivers and passengers. Drive the organizer and guest browser interfaces, verify the saved plan, and preserve existing trips. Simulate delivery by opening the link in each guest session. Student inspection is pending.

#### Headed demo reload correction

The student reported that the headed invitation demo opened Chromium and repeatedly refreshed without completing. Reproduce the navigation loop on the local development server and verify that the guided run reaches its saved plan. Student inspection is pending.

Chromium reproduced repeated main-frame navigations even without request interception. The Next development socket sent `reloadPage` with `HMR hash mismatch`. Closing the socket stabilized the form but the full headed submission still stalled. The Webpack development probe failed on a browser import of `node:crypto`. The demo documentation now starts a production build on the existing database, and the script reports its stages, checks the landing response, and brings the organizer tab forward.

The production build passed, and the headed demo ran on port 3000. It registered both drivers and all three passengers, saved and reloaded the plan with two matches and one unassigned rider, and displayed the Enter-to-close prompt. Lint and whitespace checks passed. The script is blob `df1b8ab4ec3c`. The Next development problem is tracked separately as ISSUE-093.

#### Fictional address invitation demo

The student requested an address-mode walkthrough with fictional places. Change venue and guest registration to use the fixture picker, verify the provider before issuing any address search, and check the saved detour totals after reload. Student inspection is pending.

The demo now uses the fixture Event Hall and confirms named pickup and driver addresses through the same organizer and guest pickers as a manual run. A non-cacheable health header identifies the configured address provider while preserving the existing readiness JSON. The script requires the header to indicate fixture before launching Chromium or making an address search.

Lint, typecheck, the production build and the end-to-end demo passed against the local production app. The old build without the provider header was rejected before search. The updated build registered both drivers and all three passengers, saved and reloaded Brooke with Dana at 64 seconds and Alex with Eli at 18 seconds, and left Casey unassigned. Fixture attribution and the 82-second total were verified. The walkthrough used zero live provider requests.

### Manual plan editing deferral

The student requested an estimate for moving passengers between drivers and an Unassigned area, recalculating the pickup costs of the chosen assignments, and saving the adjusted preview. The student then asked to commit the current project and defer that feature.

### Manual plan editing

The student subsequently asked Codex to let organizers add and remove passengers in Preview and Saved plan. The bounded implementation over `3140c09` moves registered passengers between a driver and Unassigned, or between drivers. The server reprices the chosen assignments, and the existing Save plan action applies the reviewed preview. Student inspection is pending.

Migration 012 separates automatic and manually selected previews by a selection key. The edit route checks the source and current version and recalculates eligible costs under the trip lock. Existing commit validation checks the edited preview against the same authoritative inputs. The browser keeps the prior preview during a rejected edit at the same version and invalidates it when the server observes a newer version. Review blobs are `a88ebed` for the migration, `efe6a7a` for publication, `3e67396` for the repository, and `1c10d21` for the dashboard. [Architecture](ARCHITECTURE.md#manual-assignment-edits)

The focused PostgreSQL suite passed 31 checks with two new cases for manual editing. The zone case reproduced the independently known cost 7, one row for concurrent identical edits, immutable automatic results, capacity rejection, stale-version rejection and keyed commit replay. The address case observed one 230-second charge both before and after removing one of two passengers at a shared pickup, rejected an ineligible detour, and restored the second rider from the frozen quote. The saved plan remained visible until the edited preview was committed.

The first browser run timed out while locating an implicitly labelled select by label text. The accessibility snapshot named the combobox, so the test now finds it by role and accessible name. The corrected production Chromium run passed the new organizer workflow and both targeted address workflows. It verified adding and removing a registered passenger from Preview and Saved plan, saving and reloading the result, and the existing automatic address and shared-pickup behavior.

The first full PostgreSQL run passed 385 of 386 checks. The stored-preview column allowlist detected ISSUE-166. Publication now derives the manual response marker from the edit path and retains the existing read projection. The corrected `npm run test:concurrency` run passed all 386 tests in 17 files, including migration 012 on fresh and retained databases, editing and saving a legacy address plan with fixture routing disabled, and the public-column check. On Node 24.22.3, setup passed 2 checks, matching passed 80, unit passed 487, and lint, typecheck, production build, and `git diff --check` passed. The test suite used only the designated test database. The running local demo awaits the migration and restart. Student inspection is pending.

### Local preview recovery after migration 012

The student reported that Preview showed “Preview unavailable” after starting the new build. Codex confirmed that the production output contained the selection-key lookup, and the running Geoapify demo had neither migration 012 nor its column. A read-only probe returned PostgreSQL `42703` for the preview lookup. The recovery scope is an additive migration and restart of the existing local production build, followed by loopback verification. Student inspection is pending.

Stopped the local production server, ran `npm run db:migrate -- demo` successfully, confirmed migration 012 was recorded, and restarted the same build in Geoapify mode on port 3000. The migration preserved the counts for trips, drivers, passengers, assignments and preview rows. The zone Preview endpoint returned HTTP 200 for the existing trip. With external routing disabled in a separate verification process, the existing address trip published from its stored driving observations. Chromium then clicked Preview on both trips against the running app and displayed “Preview ready to review.” The checks made zero live routing calls and used no database reset.

### Direct passenger moves in plan cards

The student asked to replace the assignment dropdowns with draggable passenger rows and click-to-move controls for driver cards. The bounded change applies to Preview and Saved plan, including moves into and out of Unassigned, using the existing validated preview and save workflow. Student inspection is pending.

Passenger buttons support single-selection, keyboard activation and native dragging. Driver cards and Unassigned become destinations when the move is applicable. A move calls the same edit route and opens its validated preview. The dashboard scopes selection and dragging to each plan's current preview ID. Review blobs are `db43ece` for the trip page and `936df8f` for styles. [Browser workflow](../tests/e2e/workflow.spec.ts) · [Address shared-pickup workflow](../tests/e2e/address.spec.ts)

Lint, typecheck, the production build and `git diff --check` passed. The full Chromium run passed 66 of 67 tests, including direct card clicks, native drag-and-drop, keyboard moves, saved-plan reload, shared-stop repricing, and the existing phone-layout case. The failure came from a late-invite test that still expected the older detour-first card order (ISSUE-168). The corrected assertion in blob `3b9c5d8` passed on a three-test rerun with the zone and address move workflows.

Rebuilt and restarted the local production app on port 3000. Chromium opened the existing address trip, selected a draggable passenger row, and observed its selected state and the highlighted valid destinations. The live check used existing plan data and saved no plan changes. Student inspection is pending.

### Preview-only assignment editing

The student asked for Saved plan to be read-only. The bounded follow-up keeps direct moves on current previews, renders saved assignment rows as static content, and rejects saved plans as edit sources in the service. Student inspection is pending.

Saved assignment and Unassigned content render as text, while Preview supplies the shared card component with a move handler. The service checks the current trip version and rejects a committed preview ID before reading quote evidence. The workflow starts with a new Preview when a saved plan exists and applies the edited preview through the existing Save plan action.

Dashboard blob `ec4145a` and preview service blob `186a87e` passed lint, typecheck, production build, and `git diff --check`. All 70 focused PostgreSQL checks passed, including current and legacy saved-source rejection and fresh-preview editing. Four production Chromium workflows passed, including dragging and clicking in Preview while Saved plan rendered static, replacing a saved plan through Save, preserving shared-pickup pricing, and clearing a saved plan through its existing action. Rebuilt and restarted the local app on port 3000. Chromium confirmed static saved rows on the existing demo, and the live edit endpoint returned 409 for its saved plan ID. Student inspection is pending.

### Reopen a saved arrangement

The student asked for an Edit saved plan option that opens the saved arrangement in Preview, and an indication of whether assignments were edited before saving. This episode preserves the saved driver-passenger pairs when reopening and carries the edit indicator through Save and reload. Student inspection is pending.

The reopen endpoint publishes the committed arrangement as a new current-version preview. It preserves the previous manual-edit flag and uses the existing selection key and stored result metadata. Historic rows use their existing selection key to establish the initial flag. The dashboard reads that public boolean alongside the saved summary. An actual passenger move creates an edited preview. Review blobs are `df42ada` for publication, `5ebf534` for the repository, `d69d793` for the snapshot, and `a791109` for the dashboard.

The first focused PostgreSQL run caught the missing public boolean in the maximum-roster response allowlist assertion. With the allowlist updated, all 70 tests passed, including concurrent reopen reuse, legacy quotes, address repricing, and evidence column restrictions. Four production Chromium workflows passed, including reopening a non-optimal saved arrangement, resaving an automatically generated plan without changing its label, and showing Manually edited after saving and reloading a move. Matching passed 80, unit passed 487, and lint, typecheck, production build and `git diff --check` passed.

Rebuilt and restarted the local app on port 3000. Chromium clicked Edit saved plan on an existing trip. The returned driver-passenger pairs and costs matched the saved plan, the edit label matched its stored flag, and the saved snapshot matched its pre-reopen state. Student inspection is pending.

### Preview participant toggles

The student asked for an Include or Exclude button for each driver and passenger in Preview. The bounded change rematches eligible participants from the frozen quote, stores exclusions with the reviewed plan, and keeps registration separate from eligibility. Reopening starts with the saved exclusions. Student inspection is pending.

Preview blob `c8a7e63` publishes filtered matches with the version guard. Exclusion rules and stored metadata validation are in `e7bf1ad`, and dashboard blob `a2516c1` provides the toggles and separate Excluded list. Lint, typecheck, production build, and `git diff --check` passed. The production route manifests include the shared-pickup worker and HiGHS solver for both automatic Preview and participant toggles.

All 71 focused PostgreSQL and four production Chromium checks passed. The shared-pickup case ran offline and verified 248 seconds for three riders, 230 for two after excluding the stop's canonical passenger, and 18 after excluding the two-seat driver. A later manual move retained exclusions. Saving, reopening and including participants again preserved registration and returned the expected assignments. Chromium verified both participant roles, the separate Excluded list, saved reload, and reopening. Matching passed 80 tests and unit passed 487.

Rebuilt and restarted the local app on port 3000. The first ad hoc smoke check timed out on a nested locator in the verification script. The corrected live Chromium check excluded and re-included a driver in an existing saved plan's draft and confirmed the saved snapshot stayed the same. Student inspection is pending.

### Participant toggles on roster rows

The student asked for Include and Exclude buttons directly on the Drivers and Passengers rows. This episode moves the controls and their feedback to the organizer roster and retains the existing draft, save and reopen protocol. Student inspection is pending.

Dashboard blob `4a50d58` and stylesheet blob `7871660` place each toggle alongside the row actions. The buttons reflect saved exclusions while disabled, then use the active draft when Preview opens. Toggle failures display at the affected row. Lint, typecheck, the production build and `git diff --check` passed. Four focused Chromium workflows passed, including both roles, disabled states, saving and restoring exclusions, inactive roster rows, and phone layout. Rebuilt and restarted the app on port 3000. The live 390px Chromium check found both controls in their roster sections, tapped a driver toggle, and confirmed the saved snapshot stayed the same. Student inspection is pending.

### Roster inclusion switches

The student asked for toggle switches in place of the roster action buttons. This episode changes the Drivers and Passengers controls to on/off switches and keeps the previously verified preview eligibility workflow. Student inspection is pending.

Dashboard blob `3a1278d` gives each switch a stable name and checked state. Stylesheet blob `8b22d5f` shows the state through track color and thumb position. Switches remain focusable during a draft update and use the native button for keyboard activation. Lint, typecheck, production build, and `git diff --check` passed. Three focused Chromium workflows passed, including Space activation, focus retention, and saved-state restoration. Rebuilt and restarted the local app on port 3000. A live 390px check verified thumb movement from a tap and an identical saved snapshot after the draft change. Student inspection is pending.

### Participant choices before Preview

The student asked to enable roster switches before a preview is open. The bounded change stages choices in the current tab, submits them together for the first preview, and retains immediate rematching once a preview is open. Student inspection is pending.

Dashboard blob `71697b2` enables the switches before Preview and filters staged choices to the current active roster. Reducer blob `493bc91` consumes the choices only for an accepted preview. Preview blob `8d30caa` validates the staged IDs and version before using the existing quote and filtered rematch path. The original empty-body Preview remains available for the default selection.

Lint, typecheck, production build, and `git diff --check` passed. Unit tests passed 488 checks, focused PostgreSQL passed 52, and four production Chromium workflows passed. The browser staged multiple switches, restored one before Preview, sent no request during staging, sent one batch to open Preview, and still rematched when a switch changed in an open preview. PostgreSQL rejected stale versions and foreign IDs before publication and matched only the selected address roster. Started the updated demo on port 3000. Live Chromium staged a switch, applied it using a cached quote, and confirmed that the saved snapshot stayed the same. Student inspection is pending.

### Text-free roster switches

The student asked to remove the visible text from the roster switches. The bounded change uses the existing track and thumb for the visible control and retains accessible names. Student inspection is pending.

Dashboard blob `59727f8` removes the visible Include text, and stylesheet blob `fb7a8ec` drops its spacing. Lint, typecheck, production build, and `git diff --check` passed. The production Chromium participant-toggle workflow passed. Rebuilt and restarted the demo on port 3000. A live 390px Chromium check found text-free switches with accessible names and toggled both roles with Space. Student inspection is pending.

### Guest self-withdrawal

The student requested that participants who register through an invite be able to leave on their own. Give new guest registrations a private link and reuse the existing withdrawal, plan invalidation, and same-key recovery rules. Verify that the shared invite alone grants no removal access. Student inspection is pending.

New guest registrations return a private link in their keyed receipt. PostgreSQL stores a token hash. The leave route checks the trip, role and token under the trip lock and marks only that registration inactive. A successful departure invalidates the saved plan. Repeating the departure has no effect on the trip version.

Migration 005 applied to the local demo without a reset. The production suite passed all 36 Chromium workflows and the final guest form passed the three focused invite workflows. Matching passed 71 tests and unit passed 469. The database smoke test and 65 focused PostgreSQL tests passed. The new browser test verifies both roles, rejection without the private token, saved-plan invalidation and recovery after a lost response. Review blobs are `c31c86f5fe84` (migration), `686a4c9e0066` (service), `5160cb570bc7` (guest form) and `a29ce9a80647` (browser test).

### Private registration workflow review

On the working tree over `d6f9b8a`, a targeted Chromium review used the existing production build, separate organizer and guest browser sessions, and a new fictional zone trip on the designated test database. The driver and passenger joined through the public invite, and the organizer saved a plan with both participants.

- Interrupt the passenger's leave request before dispatch. In the same guest tab, open the driver's private link, reload, and choose **Retry leaving**. The page reports **You left the trip**. The organizer's next read shows the passenger gone and the driver still active. The guest form restores a pending operation by invite and action without matching the private registration (ISSUE-098).
- Reopen the departed passenger's saved private link. It offers **Leave trip** again. The form determines the management view from the URL fragment and never looks up the registration or its assignment (ISSUE-099).
- Keep the organizer dashboard open throughout the departure. Five seconds later it still shows **Plan saved** at the original version. Reloading shows **No active passengers** and **Needs a new plan**. The dashboard reads on mount and after local actions, with no refresh triggered by another guest's change (ISSUE-100).

The targeted review used no database reset or live routing. The full suite was not rerun.

### Private registration workflow corrections

The student asked to correct ISSUE-098–100. Bind leave recovery to its exact private link, show the returning guest’s current status from the server, and refresh the visible organizer dashboard after changes from another browser. Preserve the join-only shared invitation. Student inspection is pending.

Leave retry now requires the invite route, role and token to match the current private link. A late receipt settles only its own stored operation and cannot present a success or error on a different registration. A read-only status request reports whether the guest has left, awaits a saved plan, or has a current saved assignment. Drivers get the count of their own assigned passengers. The organizer polls every two seconds while the tab is visible and uses the same version-aware snapshot reducer.

The Chromium regression interrupts a passenger’s leave before dispatch, opens the driver’s private link in the same tab, and confirms that no retry appears and both participants remain registered. It then retries on the passenger’s link and loses the committed response, recovers with the same key, and reopens the saved link to confirm the left status. It also checks waiting and saved states for both roles and observes the organizer’s roster and plan update without changing the document time origin. Review blobs are `6d9ca1212b4f` (guest form), `6257d66fc3ba` (dashboard), `b888a15e0463` (service), and `94622cbc0ebf` (Chromium regression).

The production build, lint and typecheck passed. The full Chromium suite passed 36 workflows, and the final change to read status while awaiting a matching retry passed all three invite workflows. The database smoke test and all 289 PostgreSQL concurrency tests passed. Matching passed 71 tests and unit passed 469. Verification used fictional data and zero live provider calls. Independent verification remains pending.

### Independent review of private registration corrections

Reviewed the uncommitted guest changes over `d6f9b8a`. The inspected migration, guest form, organizer dashboard, trip service and browser regression match the blobs above. On Node v24.22.3, lint, typecheck, the database smoke test, all 289 PostgreSQL integration cases, and all 36 Chromium cases against a fresh production build passed. Matching passed 71 cases and unit passed 469. The private registration browser case confirmed retry scoping, guest status and the organizer update without navigation. A separate local probe confirmed that both private actions reject cross-site requests with 403 and that a token from one trip gets 404 for status and leave on a different trip. Used fictional trips in `groupride_test` and the fixture provider.

- **ISSUE-101.** Open the organizer's driver editor and type an unsaved name. Leave as a passenger from a separate Chromium context. Once the organizer sees the passenger disappear, the driver's edit form is gone and the original name is back on the roster. The document time origin is unchanged and no edit was submitted. Polling installs the newer trip version, and the editor is mounted only while its original version equals the current one. Preserve the draft and surface the conflict while retaining the original version check on save. [Polling and edit form](../src/app/trips/[tripId]/page.tsx)
- **ISSUE-102.** Chromium inspected a terminal 201 registration response with the pre-005 receipt shape, produced by omitting `leaveToken` from a successful fixture registration response. The page reported that registration was saved and returned to an enabled **Join as passenger** form. The previous release's receipts have this shape, and exact-key replay returns the stored body. Keep a confirmed registration in a completed view even when the old receipt cannot provide a private link. [Guest response handling](../src/app/join/[inviteId]/JoinForm.tsx)

The three original corrections were independently reproduced. Polling signoff for an organizer with an open participant edit remains pending under ISSUE-101. Student inspection is pending.

### Organizer draft and legacy registration corrections

The student asked for fixes to ISSUE-101 and ISSUE-102. Preserve an open participant draft during visible dashboard polling and stale-version recovery. Show completion for older successful guest receipts without private links. Student inspection is pending.

The organizer editor stays mounted while snapshots refresh. A newer trip version pauses saving until the organizer reviews the latest participant details and chooses **Keep draft**. The keyed save uses the reviewed version and the existing server-side check. An applied invite receipt without a private token shows **You’re registered** and directs the guest to the organizer for help leaving.

The browser regressions use a separate guest session to trigger a roster update and preserve a driver’s unsaved name and seats. A second writer commits immediately before the organizer PATCH, exercising the real stale response and a subsequent successful save. For the legacy receipt case, the first registration commits with a lost response. After reload, the same-key replay reaches PostgreSQL, Chromium receives the older response shape, and the roster still has one registration. [Browser regressions](../tests/e2e/invite-leave.spec.ts)

On the working diff over `d6f9b8a`, lint, typecheck, matching (71), unit (469), and all 38 Chromium workflows passed. Chromium built and started the production server against the designated PostgreSQL test database with the fixture provider. The PostgreSQL concurrency suite remains covered by the preceding independent run. Review blobs are `fd339a93c838` (dashboard), `9ce452e74a02` (guest form), and `c2f0228ca675` (browser regressions).

### Guest workflow correction review

On the working diff over `d6f9b8a`, all five invitation Chromium workflows passed against a fresh production build and the designated PostgreSQL test database. They covered private-link retry scoping, status on return, organizer roster and plan updates without navigation, and draft preservation through a real competing update and rejected save. The legacy receipt test performed a real same-key replay and removed the token from the delivered response to reproduce the old wire format. The guest saw confirmation and the roster contained exactly one registration.

A separate Chromium timing probe reproduced ISSUE-103. Start a second guest registration from a shared invite. Hold its successful HTTP response after PostgreSQL commits. In the same tab switch to the first guest’s private link for that invite and wait for the management view, then release the reply. Session storage loses the pending request. Returning to the shared invite shows the join form with no retry, while the organizer’s roster already contains the second guest. The noncurrent-page success branch clears the key before delivering the new private link. Preserve recovery on the original invite and verify that replay delivers the link with exactly one registration. [Guest reply handling](../src/app/join/[inviteId]/JoinForm.tsx)

### Late guest registration reply correction

The student asked to fix ISSUE-103. Keep a successfully applied registration recoverable when its response arrives while a different private link is open. Use the original request key on the shared invite to recover the receipt. Student inspection is pending.

The browser retains a successful off-page registration in its existing pending slot until the guest returns to the shared invite and receives the confirmation. The late response leaves the open private registration unchanged. The new Chromium regression holds a committed passenger response while the driver’s link is open, waits for the reply to finish there, then returns to the shared invite and reloads. Before the fix, the test failed because **Retry registration** was absent. The test verifies that replay uses the original key and shows the exact private link from the committed receipt, with one passenger registration in PostgreSQL. [Browser regression](../tests/e2e/invite-leave.spec.ts)

On the working diff over `d6f9b8a`, lint, typecheck, and all 39 Chromium workflows passed against a fresh production build and the designated PostgreSQL test database. Chromium used the fixture provider. The separate PostgreSQL concurrency suite was not rerun for this browser change. Review blobs are `c84441aa4ba4` (guest form) and `13ca7c20b6d9` (browser regression).

Independent review of the two recorded blobs reran both invitation spec files against a fresh production build and the designated PostgreSQL database. All six Chromium workflows passed. The delayed-response case verified that the driver’s private link stayed open, the shared invite restored the passenger’s retry after reload, and the retry used the first request’s key and returned its exact private link. The organizer’s roster contained exactly one passenger before and after replay. ISSUE-103 is technically closed. Student inspection remains pending.

### Adversarial matching correctness review

The student asked for an explanation and adversarial review of lowest-cost matching. On `3b3b65b`, all 71 matching tests passed. A separate matrix enumerator bypassed the production cost lookup and checked all 64 assignments for each of 157,464 instances. These cover every three-driver, three-passenger matrix with cells absent, zero or one, and all combinations of driver capacities one and two. Both objective values agreed in every case, and all returned plans passed feasibility. A separate sparse case with 20 drivers and 50 passengers required reassigning 19 riders to reach 20 matches and cost 20. It passed.

**ISSUE-104.** With fictional directed leg seconds of 0.5, 0.25, and 0.25000000000000006 for driver to pickup, pickup to venue, and driver to venue, respectively, the computed difference is 0.49999999999999994. The documented nearest-second rule and the test reference yield zero. Production adds 0.5 before taking the floor, which rounds the intermediate sum to 1 in floating point. A direct projection produced no edge at a zero-minute limit and a one-second edge at a one-minute limit. This is a discrepancy in the input to the solver. No live provider frequency was measured. Application code was unchanged and student inspection is pending. [Projection](../src/matching/address.ts) · [Independent reference](../tests/matching/address-reference.ts)

### Route-based pickup cost proposal

On 2026-11-26 the student asked Claude Code to revise the matcher design. The goal was to account for passengers who share an address or live near each other in the same car, and to use those costs when choosing the plan. This was a documentation episode only. No application code, tests or schema changed.

The student made these decisions during the discussion:

- A driver should be charged only for the actual extra time needed to pick up the passengers in their car.
- The matcher should optimize using that combined cost.
- Larger trips must remain supported.
- Where optimality cannot be proven, plans should carry labels that distinguish proven plans from best-found plans.

The student also supplied review comments on an intermediate shared-address design. These covered:

- a canonical cost matrix shared by both solve phases;
- the `y ≤ x` stop constraint;
- a separate result version and Save → reload check;
- treating solver runtime as an experiment;
- a retryable failure on timeout;
- corrections to the multi-stop credit estimate and coverage argument.

The resulting design is [section 12](ARCHITECTURE-v2.md#12-proposed-route-based-pickup-cost) of the address architecture. ISSUE-105 to ISSUE-108 record the open decision, benchmark, credit budget and evidence-keying work.

One correction to the earlier discussion: the design offers a "within X minutes" cost guarantee only when every route was enumerated. Otherwise the label says the plan is not verified as cheapest.

Checks: section anchors and new repository links were verified to resolve. The hand-computed fixture arithmetic in section 12.7 was rechecked by enumeration. No build or test was run because no code changed. The student has not yet reviewed the written design.

### Technical review of route-cost bounds

The student requested a technical review of section 12 before implementation. For a frozen matrix, a validated plan placing N passengers at cost U establishes an upper bound U on the minimum estimated cost at exactly N placements. If maximum coverage is unresolved, a higher-coverage plan can cost more than U. A gap needs a valid lower bound at that same coverage. Zero is always valid for nonnegative costs. A restricted route list can produce feasible plans but its minimization bound alone gives no global lower bound. RT-07 needs to enumerate the optimum at the returned coverage and test coverage separately. Keep the best validated solution from each phase and cap candidate sets examined as well as feasible columns emitted.

The existing matrix planner was exercised offline with 50 distinct fictional pickups and all 2,450 directed off-diagonal pairs. It produced 50 one-by-49 requests costing 2,450 base credits for the second round, or 3,020 including the proposed 570 for the first. The four-block alternative needs a planner that can deliberately include diagonal cells and discard those results. Neither figure includes surcharges or retries. No provider calls or application edits were made. The written design and the limit migration still await a student decision.

### Route-cost proposal revision 2

The student asked Claude Code to address the bounds review above. The student also stated that API credits are the main concern: one plan generation should not consume a heavy share of the 3,000 daily credits. The student proposed running the existing solver and then pricing each driver's actual route. This was a documentation episode only. Section 12 was revised as follows:

- **Labels.** Every plan reports passengers placed and estimated total detour. Coverage proof and cost proof are separate, and cost claims are scoped to N passengers. A "within X" gap appears only with a lower bound from a complete route enumeration, rounded up to whole minutes.
- **Solver.** The best validated plan is kept across all stages. Work budgets count candidate sets examined. Enumeration and repair share the preview deadline.
- **Limits.** The subset rule is withdrawn. Rule 2 (each pickup must fit the limit on its own) is now an explicit product decision. "Coverage can only fall" is qualified to the same canonical matrix, and the new limit meaning is shown to organizers and drivers.
- **Saved plans.** Validation recomputes the stored pickup sequence's cost and compares it with both the stored cost and the best-order cost. RT-08 now separates a committed replay from an unsaved old preview, which the existing `ALGORITHM_CHANGED` guard rejects.
- **Oracle.** It returns the minimum cost at each passenger count, correcting RT-07.
- **Credits.** Credits are predicted before dispatch, using square-block batching, and checked against a route-pricing allowance. Full mode is used when affordable. Otherwise economy mode applies, built on the student's proposal: it starts from the existing flow plan, regroups using zero-credit straight-line approximations calibrated from round-1 road times, fetches only each chosen car's k×k block, then prices and repairs.

Economy mode is needed because pricing the flow plan alone keeps per-pair groupings: RT-01 would report the 10-minute split instead of the 7-minute pair.

Checks, run offline in a scratch script:

- RT-01 to RT-05 were rechecked by brute-force enumeration under rules 1–3, giving minimum cost per passenger count: RT-01 {1: 4, 2: 7} min, RT-02 {1: 5, 2: 12}, RT-03 {1: 5}, RT-04 4 before and after the withdrawal, RT-05 {1: 3, 2: 7}.
- The RT-10 repair outcome is (2 placed, 12 min).
- The credit table was computed with the documented formula: 63, 111 + 150, 570, 1,000, 388 and 250.
- New anchors resolve.

No code, build or provider call was involved. Allowance figures are predictions, not measurements. The student has not reviewed revision 2.

### Reuse extension design proposal

On 2026-11-26 the student asked Claude Code for a thorough design to reduce Geoapify credits by storing known places and driving times. The student expects trips to repeat locations. Earlier in the discussion, the student made these decisions:

- cost is the current priority;
- the route-based matcher redesign (section 12) is not being pursued now;
- storing places and times is worth pursuing.

The student also pointed out that the stored data need not link a person to an address.

This was a documentation episode only; no application code, schema or tests changed. The design is [section 13](ARCHITECTURE-v2.md#13-proposed-reuse-of-known-places-and-driving-times).

Claude Code drafted revision 1 after reading the search, selection, invite, routing-evidence, permit and reset code. An independent reviewer agent then checked revision 1 against the code without being told the expected conclusions, and reported 11 defects. Claude Code spot-checked the central claims in the code before revising:

- `summarySchema` is strict, and the partition check covers only `fetched + reused + local`.
- `needsLive` considers only ID and identical-coordinate matches.
- The routing permit is keyed by trip.
- `geoapify.ts` checks the abort signal before reporting observations.
- Invite registration verifies tokens against the invite ID.
- Reset uses a try-lock and refuses connected sessions.

Revision 2 resolves all 11 defects (V1–V11 in section 13.11). The most important change is that a trip ID is no longer treated as an organizer credential. All reuse is scoped to a workspace cookie, because anyone who can reach the server can create a trip and would otherwise list saved participant addresses or probe routing history.

Checks: the new anchors resolve, and the credit figures reuse the formula verified in the previous entry. No build, test or provider call was run. Revision 2 has not been independently re-reviewed, and the student has not reviewed it. ISSUE-109 to ISSUE-112 record the open decisions, measurements and privacy follow-up.

### Technical review of reuse revision 2

Reviewed section 13 against the existing trip, search, evidence, matrix and reset code. In an offline probe of the current matrix planner, 16 drivers needed the same final 20 pickups and four drivers needed all 50. The existing trip-local pickup batches cost 400 base credits. Resolving a different cell in each driver row from the workspace made the residual batches cost 500. A single covering rectangle also cost 500. Include the original trip-local batch plan among the alternatives and scope the guarantee to predicted base credits. The probe used fictional coordinates and no provider calls.

Before C1, bind shared-cache reads, writes and provenance display to verified workspace ownership on the requested trip. Frozen ID-keyed evidence, caches shared by coordinate, and billed physical cells need distinct accounting. Before C2, require saved candidates to pass the numbered-address and locality checks before issuing fresh tokens. Before C3, define pass expiry on lookup, recovery after failed registration, and browser/server deletion on failed Forget. The review covers the proposed contracts; no application implementation or student approval was recorded.

### Reuse design revision 3

The student asked Claude Code to revise section 13 to address the technical review of revision 2. This was a documentation episode only; no code, schema or tests changed.

Claude Code first confirmed the review's code claims:

- The evidence validator caps durations at 1,000,000 seconds and 1,100 legs.
- Stored snapshots combine house number and street in one line.
- The wrong-building filter in `geoapify.ts` operates on structured provider fields.

It also re-derived the counterexample with the documented formula: today's plan costs 400 (a 16×20 request plus a 4×50 request); the residual plan costs 500 (sixteen 1×19 requests plus four 1×49 requests); the covering plan costs 500. The 49→50 passenger case costs 21.

Revision 3 ([section 13](ARCHITECTURE-v2.md#13-proposed-reuse-of-known-places-and-driving-times), W1–W12) makes these changes:

- **Ownership.** The store is read and written only when the requester's session owns the trip, and provenance is redacted for non-owners on previews, stored winners and saved dashboards.
- **Credits.** Today's request plan is always a candidate, so predicted base credits never exceed today's.
- **Saved places.** Free text never yields a token. Saved places are selected by ID, and existing house-number and locality rules decide only whether a provider search is withheld.
- **Provenance.** Per-leg origins go in evidence version 3, so commit can detect a shifted count. Physical cells and predicted credits are recorded separately.
- **Retention.** Freshness and deletion ages are separate, with a global purge, a 1,000,000-second ceiling and repair of future-dated rows.
- **Generation.** The dataset generation is captured and compared inside every delayed write.
- **Passes.** Explicit lifecycle states, a default of off, and a test that no secret reaches logs or spans.
- **Workspaces.** Established before any write, serialized across tabs, with ownership fixed in the trip transaction, and sessions that support rotation and revocation.

Checks: the section 13 and EVIDENCE anchors resolve, and the four credit figures above were recomputed. No build, test or provider call was run. ISSUE-113 is set to needs verification, pending an independent review of revision 3. The student has not reviewed revision 3. The proposed defaults (30-day freshness, a 180-day pass, and passes off by default) await the ISSUE-109 and ISSUE-112 decisions.

### Independent technical review of reuse revision 3

Reviewed the proposed contracts against the current matrix batcher, evidence and summary validators, preview publication, commit guard and selection scope. Ran two offline Node 24 probes against the repository's `matrixBatches` with fictional points. Section 13 has no implementation to exercise. No application suite, database operation or provider request ran in this review.

- **Predicted credits (SC-04).** P0 in 13.7 runs after the new trip-local coordinate lookup. Today's planner only reuses ID-keyed evidence and resolves identical endpoints. The difference matters even with an empty workspace store. In a 20×50 roster, let 16 existing drivers already have ID-keyed observations for the first 30 pickups. In four groups of four they also retain coordinates for the next one, two, three or four pickups respectively, now registered under fresh IDs. Such partial rows can be retained as drivers successively reduce capacity to zero and later restore it. Four new drivers have no observations. Today's pickup batches are 16×20 and 4×50, plus 24×1 to the venue, costing **424** base credits. Applying coordinate reuse first yields pickup batches 4×19, 4×18, 4×17, 4×16 and 4×50, plus 20×1 to the venue, costing **500**. A single covering rectangle for the pickup family plus the venue batch costs **520**. Include the actual pre-extension dispatch plan independently of both new sources of reuse. Apply evidence precedence when consuming its response.
- **Summary validation (SC-03).** A fresh driver and two distinct passenger IDs at one pickup produced five logical provider legs but three requested cells (1×1 and 2×1). The proposed lower bound of five would reject a valid preview at Save. Count physical cells from dispatched rectangles and logical legs from required ID pairs. Use this cold case for publication, Save and reload. Classify carried identical-endpoint zeros consistently as local so a reused zero never implies a provider observation timestamp.
- **Privacy through rematches (SC-02).** A stored estimate from last week has origin `store` when the owner first uses it and origin `trip` when a later preview inherits it by ID. The redacted range then includes last week's timestamp, even if this trip was created today. Even the first preview's merged reuse count and empty redacted range can disclose reuse. Use a non-owner response that omits observation and acquisition metadata on previews and saved dashboards, or track original provenance across generations and specify exactly what a non-owner may infer. Exercise at least two trip versions.
- **Upgrade and selection.** SC-03 promises that a v2 preview can still be committed. The algorithm identifier embeds the evidence schema, and the current commit guard rejects a different identifier before reading evidence. Specify the accepted schema/algorithm/policy combinations and preserve the preview's actual identifier on Save. Test an unsaved v2 preview across the upgrade as well as replay of a completed receipt. For SC-11, select-by-ID resolves the `12` versus `112` token defect. Separate the workspace-only venue selection before a trip exists from participant selection on an owned trip. Require any supplied locality to agree before a saved venue name suppresses a paid search.
- **Retention scope.** The proposed deletion ages concern reuse tables. Frozen trip evidence and attached addresses have separate existing retention. Global deletion in bounded batches at startup or on writes also gives eventual cleanup, with no hard deletion date while the server is idle. Specify the scope and any required cleanup schedule before the owner decides ISSUE-109/112.

ISSUE-113 remains open for design corrections. Owner-only store access, explicit saved-place selection, generation checks on delayed writes and expiry checks before renewing passes are implementable using the current architecture. SC-13 and SC-14 can proceed independently. No owner decision or implementation signoff was inferred.

### Reuse design revision 4

The student asked Claude Code to address the four remaining gaps in the independent review of revision 3. This was a documentation episode only; no code, schema or tests changed.

Claude Code confirmed the upgrade finding in the code:

- `expectedAlgorithm` builds the address identifier from the solver, the evidence schema and the routing policy.
- Save rejects any preview whose identifier differs (`src/trips/commit.ts`).
- Save records the current identifier rather than the preview's own.

It also checked the shared-address arithmetic: one driver and two co-located passengers need 5 required legs (keyed by location ID) but 3 coordinate-deduplicated cells. The 424-versus-500/520 coordinate-reuse counterexample is taken from the reviewer's offline probe and was not re-derived here.

Revision 4 ([section 13](ARCHITECTURE-v2.md#13-proposed-reuse-of-known-places-and-driving-times), X1–X6) makes these changes:

- **Credits.** The guaranteed plan P0 is computed by today's rules alone, before coordinate or store reuse.
- **Validation.** Physical request metrics are recorded as dispatched shapes and validated only against the credit formula, with no rule relating cells to fetched legs. A cold shared-address round trip is added as SC-16.
- **Non-owners.** They see the plan, detours and attribution, but no origin counts, request or credit metrics, or observation dates, on any trip version, stored winner or saved plan. SC-02 now spans two versions and a reload.
- **Upgrade.** A committable-identifier set keeps version-2 previews saveable after the upgrade, and Save records the preview's own identifier. SC-03 exercises a real pending preview across the upgrade.
- **Smaller changes.** Saved venues can be selected before a trip exists. A supplied locality must match before a saved name withholds the provider. Deletion ages are stated to cover only the reuse tables, with no fixed date while the app is idle.

Checks: the new anchors resolve. No build, test or provider call was run. ISSUE-113 is set to needs verification, pending an independent review of revision 4. The student has not reviewed revision 4.

### Independent technical review of reuse revision 4

Reviewed X1–X6 against the proposed migration and the current batcher, commit path, summary serializer, venue-token scope and locality matcher. An offline Node 24 probe called the repository functions with fictional inputs. SC-02, SC-03, SC-04 and SC-16 are proposed acceptance checks for the feature. No database, provider, build or browser run was part of this review.

| Item | Review result |
|---|---|
| X1 · Credit bound | Recomputed P0/P1/P2 as 400/500/500 for scattered store hits and 424/500/520 for coordinate-only hits, using the revision-3 review roster. Both now choose P0. Including the pre-extension batches in the same minimum establishes the predicted base-credit bound for the same input and available ID-keyed evidence, including any eligible permit handoff. |
| X2 · Shared pickup | The current batcher expanded three physical cells to five required ID-keyed legs. Recording the two rectangle shapes (1×1 and 2×1) yields three predicted base credits. The revised Save rule accepts that accounting. |
| X3 · Non-owner display | Omitting acquisition metadata closes the original two-version disclosure while the trip has an owner. The proposed migration at 13.5 uses `ON DELETE SET NULL` on the trip's workspace. After the 365-day workspace purge, an originally owned trip with retained store-derived evidence looks like a pre-feature trip under the ownerless exception in 13.3. Its saved plan can expose observation dates again. Preserve an immutable distinction for trips created before migration, or redact acquisition metadata on every ownerless trip. Extend SC-02 to expire the workspace of a saved trip, read its stored preview and dashboard, and compare with a genuine pre-feature trip. |
| X4 · Upgrade | The proposed allowlist matches the exact identifier emitted by today's code. Saving the preview's original identifier preserves the pending v2 workflow. An actual summary returned by the current serializer has **no** `version` property. Decode that legacy shape explicitly, and bind each accepted algorithm identifier to its own evidence and summary formats so a v3 row cannot opt into the weaker v2 check. Exercise the recorded pending-preview case using the unmodified legacy payload. |
| X5 · Venue selection | Null scope matches the existing venue creation path. The current locality helper rejected a saved Dallas venue for an Austin, TX locality and accepted an Austin venue with state Texas. The revised name rule defines the no-locality duplicate case and keeps selection explicit by ID. |
| X6 · Retention | The revised design separates reuse-table cleanup from retained trip data and discloses idle-server retention. The 1,000-row limit per table means the next startup or reuse write **starts** cleanup. A backlog may need several passes. |

ISSUE-113 remains open for the X3 workspace-deletion case. C0 measurements can proceed. The live-reuse and guest-pass decisions remain with the owner. No application behavior or proposal text changed during this review.

### Reuse implementation planning

The student requested implementation steps for section 13. The workplan now maps REUSE-0–REUSE-4 to code entry points, dependencies and observable acceptance checks. The architecture adopts the simpler ISSUE-113 rule from the revision 4 review. A verified workspace owner can see acquisition metadata. A pre-migration trip and a trip whose workspace was purged both retain the plan, detours and attribution. SC-02 covers both ownerless cases. ISSUE-113 awaits verification through the implemented preview and dashboard routes.

Documentation checks verified the workplan and handoff links, coverage of SC-01 through SC-16, and both ownerless-trip cases in SC-02. The working diff passed the whitespace check. REUSE-0 measurements, REUSE-1–REUSE-4 implementation and their runtime checks remain pending. ISSUE-109 governs live cross-trip retention and ISSUE-112 governs guest passes. Student inspection is pending. [Workplan steps](../WORKPLAN.md#implementation-steps-for-reusable-places-and-driving-times) · [Design review](#independent-technical-review-of-reuse-revision-4)

### Reuse checkpoint names and issue register audit

The reuse extension now uses REUSE-0 through REUSE-4. Earlier reuse design reviews used C0–C4 for these same five steps. Earlier address checkpoint C, its C1–C3 work items and the SC acceptance identifiers retain their original meanings.

The register contains 113 consecutive issue IDs. Recorded states are 97 closed, 14 open, one deferred (ISSUE-004) and one awaiting verification (ISSUE-113). The audit checked the IDs, states, evidence references and next actions against the current design and recorded reviews. Five older evaluation rows needed their evidence moved into the resolution column. The ISSUE-103 row now places the verified replay outcome there as well.

ISSUE-108 spans two proposals. REUSE-1.2 addresses new shared pickups and RT1 covers conflicting legacy observations. ISSUE-109 and ISSUE-112 still require owner decisions. ISSUE-110 still requires measurements. ISSUE-111 and ISSUE-113 require evidence from the implemented workspace and preview routes. The guest workflow fixes through ISSUE-103 have recorded verification in the code shipped in `5c42e9b`. The environment reports for ISSUE-001 and ISSUE-003 remain scoped to the restricted workspace. This was a records audit. Application suites, environment access and provider calls were outside its scope.

### REUSE-0 measurement checkpoint

The student requested two offline measurements on starting revision `948b2fa` (`pivot-before-reuse` points to `0276859`). Work on `experiment/address-driving-time-reuse` is bounded to Chromium autocomplete counts and isolated PostgreSQL timings for the proposed lookup, batch upsert and places list. Stop before REUSE-1.1. Live retention, guest opt-in and independent student review are pending.

**Reproduce.** Start the local Compose database, prepare `groupride_test` with `npm run db:migrate -- test`, and run `npm run build` with Node 24. Then run:

```sh
node --import tsx scripts/eval-reuse-search.ts
node --import tsx scripts/eval-reuse-db.ts
```

**SC-14.** Chromium 159.0.8154.6 used the real venue picker, search endpoint, provider adapter and signed selection. A test-only preload in the production server process routed the synthetic autocomplete request to a counting HTTP server on loopback. It rejected any other HTTPS request through that adapter. Each trial opened a fresh picker and selected the fictional Example Hall at 42 Example Road. Between chunks, the probe waited at least 500 ms and confirmed the earlier request reached the provider.

| Typing pattern | Completed selections | Provider requests | Requests per selection | Exact repeats within a selection |
|---|---:|---:|---:|---:|
| Type `Example Hall` without an inserted pause | 5 | 5 | 1 | 0 |
| `Exam` → `Example` → `Example Hall` | 5 | 15 | 3 | 0 |
| `Example Hall` → `Example Halls` → `Example Hall` | 5 | 15 | 3 | 5 |

The extra requests in ordinary paused typing were distinct prefixes. Exact-query caching could have skipped one of three requests in each correction trial, with additional potential savings across repeated visits. These scripted trials cannot estimate real repeat frequency. Saved-place selection remains the planned way to skip a search for a known address. Use observed repeat behavior after that ships for the REUSE-4 caching decision. [Per-trial counts](../eval/reuse-0-search.json)

**SC-13 database baseline.** PostgreSQL 18.7 in local Compose, Node 24.22.3, one already checked-out client and an isolated, normally logged schema on `groupride_test`. The harness dropped its schema at exit. The fixture had 16 workspaces, 17,120 directed observations under one policy, and 8,000 synthetic saved-place rows (500 per workspace). The lookup joined two arrays with `unnest` and filtered to a fresh workspace and policy. PostgreSQL used the proposed primary-key index in both plans. The smaller query used indexed probes and the larger query used an index to fetch the workspace slice before a hash join. The upsert updated existing rows with successively newer observations.

| Roster | Batch size | Lookup p95 | Upsert p95 |
|---|---:|---:|---:|
| 2 drivers / 5 passengers | 17 directed pairs | 0.70 ms | 2.21 ms |
| 20 drivers / 50 passengers | 1,070 directed pairs | 5.51 ms | 22.83 ms |

The corrected scoped saved-place list p95 was 1.24 ms for 100 venues and 3.86 ms for 500 venues and participants. The retained driving-time samples are from the original run and the list samples are from the correction run. Each operation used 10 warmup runs and 100 measured samples. Timing used `performance.now()` around the awaited SQL query on the client, including loopback transport and result decoding, plus the implicit commit for writes. p95 is the 95th value of 100 sorted samples. [Raw timings and lookup plans](../eval/reuse-0-db.json)

This is a warm, serial SQL baseline with fully covered fresh lookups and updates of existing keys. Pool checkout, production transaction and dataset checks, purge, new-key insert cost, contention, three-plan pricing, integrated preview and picker timings remain outside this measurement. ISSUE-110 stays open for integrated SC-13 in REUSE-1 and REUSE-2. Lint, typecheck and the production build passed. Both probes ran offline with zero live Geoapify requests. Next bounded step is REUSE-1.1. Independent student review remains pending.

### Independent review of REUSE-0

Reviewed commit `edc1424` against its parent `948b2fa`. The annotated pivot tag resolves to commit `dc2080a` (`0276859` is the tag object). Recomputed all six nearest-rank p95s from the 100 retained samples per operation, checked both recorded index plans, and recomputed the search counts from individual trials. Both probes exited successfully on the local test database with Node 24. The browser rerun used the existing production build and counted 5, 15 and 15 loopback requests for five completed selections per pattern. The run made zero live provider requests. Lint, typecheck and build results are from the implementation run.

- **ISSUE-114 · Saved-place baseline.** Section 13.5 declares saved-place snapshots as `snapshotBodySchema`. Testing the SQL seed's object shape against that schema returned missing `providerRef`, `countryCode`, `address` and `attribution`, and unexpected `detail` and `provider`. The measured list query returns the JSON itself. Its timings include transport and decoding of these abbreviated rows. Seed representative valid snapshots, verify the returned shape outside the timed interval, then replace the two saved-list measurements. The driving-time rows and their p95s are independent. [Seed and query](../scripts/eval-reuse-db.ts) · [Snapshot contract](../src/locations/snapshot.ts)
- **ISSUE-115 · Browser probe configuration.** The probe starts Next on a random port and inherits the caller's `GROUPRIDE_TRUSTED_ORIGINS`. For a same-origin search from an ephemeral port, the production origin guard accepted the default probe configuration and returned 403 with the documented explicit origin `http://127.0.0.1:3000`. The rejection precedes provider dispatch. Set the child process's trusted-origins setting to the empty value so its listening port determines the loopback origin, and repeat the browser probe with that explicit override in the parent. [Probe environment](../scripts/eval-reuse-search.ts) · [Origin guard](../src/app/api/http.ts)

The review left the saved-place measurements pending under ISSUE-110/114. Integrated measurements remain assigned to REUSE-1 and REUSE-2. Neither finding changes the workspace migration. Student workspace-model confirmation remains tracked by ISSUE-111.

### REUSE-0 benchmark corrections

The student asked to verify and correct ISSUE-114 and ISSUE-115 on the experimental branch starting at `edc1424`. The task is to remeasure both saved-place list workloads using valid snapshots and rerun the Chromium probe with the documented fixed origin in the parent environment. Student inspection is pending.

Both findings were confirmed. The original SQL seeds omit four required fields and contain two fields the strict schema rejects. The original child configuration inherits a trusted origin whose port differs from the listener, so the guard can reject its own browser request before dispatch.

- **ISSUE-114.** The revised SQL seeds include a provider reference, country code, full structured fictional street address and source attribution. A separate untimed query validates every returned snapshot with `snapshotBodySchema` for each list workload. The run validated 100 and 500 snapshots, totaling 27,585 and 138,121 bytes of reserialized snapshot JSON, respectively. With 10 warmups and 100 timed samples per list, p95 was **1.24 ms** and **3.86 ms**. These replace the abbreviated-payload timings. The evidence retains the original driving-time samples and lookup plans. [Corrected list samples](../eval/reuse-0-db.json)
- **ISSUE-115.** The probe overrides trusted origins only in its child server. Ran `GROUPRIDE_TRUSTED_ORIGINS=http://127.0.0.1:3000 node --import tsx scripts/eval-reuse-search.ts` against the existing production build. With Next on an ephemeral port, Chromium still completed five selections per pattern and the provider received 5, 15 and 15 requests. The per-trial output matched the retained default-configuration result exactly. No live requests were made. [Per-trial counts](../eval/reuse-0-search.json)

The corrected probe scripts passed lint and typecheck. ISSUE-114 and ISSUE-115 are closed on the verified working diff over `edc1424`. ISSUE-110 remains open for integrated preview and picker timings. REUSE-1.1 is the next implementation step.

### Independent verification of the REUSE-0 corrections

Reviewed the uncommitted corrections over `edc1424`. The reviewed script blobs are `14333b970f27` (database) and `d87c4862ef03` (browser). Recomputing the nearest-rank p95 from each set of 100 retained list samples gave 1.24 ms for 100 venues and 3.86 ms for 500 places. Only the `places` section of the retained JSON changed from `edc1424`. An independent PostgreSQL run validated both result sets before timing, returned the recorded snapshot sizes of 27,585 and 138,121 bytes, and measured 1.18 ms and 3.96 ms respectively.

With the parent trusting `http://127.0.0.1:3000`, the Chromium rerun against the existing production build and counting loopback provider produced the same per-trial JSON as the retained run. Five selections per pattern used 5, 15 and 15 provider requests. Lint and typecheck passed. The review used zero live Geoapify requests. Both findings are verified closed. ISSUE-110 remains open for the integrated measurements.

### REUSE-1.1 workspace ownership

The student asked to continue from REUSE-0 on the experimental branch at `e0af5ee`. This episode covers the additive reuse schema, guarded reset, workspace bootstrap and recovery, session revocation, keyed trip ownership, and migration and browser verification. Routing reuse, saved-place activation, guest opt-in and live cross-trip retention are separate work. Student inspection is pending.

Migration 006 adds all five reuse tables and nullable trip ownership. Guarded reset clears them in the same transaction that replaces the dataset generation. The creation page bootstraps a host-only workspace cookie and uses Web Locks to serialize first-tab requests. Recovery issues a distinct cookie for the same workspace. Rotation replaces the recovery-code hash and revocation deletes the other sessions. Trip creation checks the cookie inside keyed work after receipt lookup, so a missing session can retry with the same key and a successful replay cannot replace the original owner. Pre-workspace trips retain their existing links and have null ownership. [Migration](../db/migrations/006_reuse.sql) · [Workspace service](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/workspaces/service.ts)

**Verification on the working diff over `e0af5ee`.** With Node 24.22.3 and the designated PostgreSQL test database, `npm run test:concurrency` passed 291 cases. The migration test reproduced a pre-006 database by removing only the 006 schema and migration record from the disposable fixture. It retained a saved address plan, a committable evidence-v2 preview and the original receipts. Reapplying 006 preserved the saved snapshot, stored previews, receipts and generation. Both older trips had null ownership, the old receipt replayed without a cookie, and the pending preview still saved. A second test verified persistence of the first owner across same-key replay under another workspace, and session invalidation together with generation replacement on reset. [PostgreSQL cases](../tests/concurrency/address-reset-upgrade.integration.test.ts)

`npm run test:e2e` built and started the production app and passed all 41 Chromium workflows. Two simultaneous first tabs shared one workspace with Web Locks. A controlled no-lock run sent both bootstrap requests before either cookie arrived and observed distinct workspaces. A second browser recovered the original workspace with a different cookie. Rotation invalidated the former recovery code, and revocation prevented new creates from the other browser while allowing replay of its previously applied creation key. The tested loopback cookie was HttpOnly and SameSite Strict. [Browser cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

`npm run lint`, `npm run typecheck`, `npm run test:setup` (2), `npm run test:unit` (469), `npm run test:matching` (71), and `git diff --check` passed. Verification used only fictional data and fixture or loopback providers. REUSE-1.1 passes its technical checks. Full ownership checks for shared estimates and saved places under SC-08 and SC-09 remain assigned to their feature steps. Student inspection is pending. Continue at REUSE-1.2.

### Independent review of REUSE-1.1

Reviewed the working diff over `e0af5ee`, including the untracked migration, service, API and browser client. The 15 PostgreSQL migration/reset cases passed on the designated test database. In an isolated source copy, a fresh production build and both submitted Chromium workspace cases passed. Two additional probes exercised tab switching and lock contention. The submitted full-suite counts remain the implementation run's results.

- **ISSUE-116 · A trip draft can silently change owners.** In one tab, open workspace A, rotate its recovery code and fill a trip draft. Recover workspace B using the form in another tab of the same Chromium context. The first tab still displayed A's code and an enabled Create button. Submitting the draft returned 201, and an independent PostgreSQL read found B in the new trip's workspace column. The page records only a ready flag and the create endpoint accepts the session present at submission. Bind a draft to the workspace observed at bootstrap. On first application check that expectation against the authenticated workspace, preserve the draft on mismatch, and ask the organizer to confirm the change. A completed key must still replay. Clear stale recovery details when the browser changes workspaces.
- **ISSUE-063 · Impact extends to workspace bootstrap.** Exercised both route guards with the same valid HTTPS origin configured. The origin guard accepted both forms. The host guard accepted the bare hostname and returned 403 when the standard HTTPS port was explicit. All workspace commands now use this guard and the create form requires bootstrap. Normalize the authority using the configured origin's scheme and retain rejection of untrusted hosts.
- **ISSUE-117 · Retryable lock wait becomes an internal error.** Bootstrap an established workspace while a second real PostgreSQL transaction holds its workspace row lock. The built route returned 500 `INTERNAL_ERROR` at the two-second lock timeout. After releasing the lock, retry immediately returned 200 with the same workspace ID. Apply the shared unkeyed database failure classifier where workspace transactions enter the HTTP path and check contention through the route.

Review used fictional data and zero live provider requests. REUSE-1.1 remains in correction. Student inspection is pending.

### REUSE-1.1 workspace corrections

The student asked to address ISSUE-116, ISSUE-063 and ISSUE-117 on the uncommitted REUSE-1.1 diff over `e0af5ee`. The bounded work is workspace-bound drafts and replay, HTTPS host normalization, and retryable workspace database failures. Student inspection is pending.

- **ISSUE-116.** The creation page pins the draft and pending operation to the workspace shown when the draft starts. The first-application check runs after receipt lookup in the keyed transaction. A mismatch returns receipt-free `409 WORKSPACE_CHANGED`. Chromium verified that recovering in a second tab clears the first tab's displayed code, preserves the entered name and date, and requires **Use current workspace**. With cross-tab notification disabled, the real server rejects the stale request and the browser retains the original key for the confirmed retry. PostgreSQL verified that the mismatch creates neither a trip nor a receipt, a confirmed retry writes the selected owner, and a previously applied key still replays under a different cookie. [Browser regressions](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts) · [PostgreSQL regressions](../tests/concurrency/address-reset-upgrade.integration.test.ts)
- **ISSUE-063.** The destination guard normalizes the Host under the scheme of the configured trusted origin. The workspace and telemetry route tests accept both the bare HTTPS hostname and port 443. They refuse port 80 for that HTTPS origin. This exercises forwarded request headers locally. Chromium also passed the untrusted-host coverage. [Host and telemetry regressions](../tests/unit/cross-site.test.ts)
- **ISSUE-117.** Workspace transactions use the shared unkeyed database classifier. Holding a real workspace lock yielded `503 DATABASE_BUSY`. Releasing it let the same cookie bootstrap the original workspace. [Lock contention regression](../tests/concurrency/address-reset-upgrade.integration.test.ts)

On Node 24, lint, typecheck, 470 unit tests, all 16 targeted PostgreSQL migration and reset cases, and 23 targeted Chromium workflows against a fresh production build passed. The first browser attempt omitted the required departure time zone. The final cases use the shared departure helper and passed. The verification used the designated test database and zero live provider calls. The full-suite counts above are from the initial REUSE-1.1 implementation. The three issues are closed on the corrected working diff. Independent student inspection is pending.

### Independent review of the REUSE-1.1 workspace corrections

Reviewed the uncommitted working diff over `e0af5ee`. The four submitted Chromium workspace workflows passed against a fresh production build. All 16 PostgreSQL migration and reset cases passed, including receipt-free rejection of a stale workspace, same-key replay under another workspace and recovery from a real workspace lock timeout. The workspace and telemetry checks accepted the configured HTTPS host with and without port 443 and rejected port 80. Lint, typecheck and all 470 unit tests passed. ISSUE-116, ISSUE-063 and ISSUE-117 remain closed. [Workspace workflows](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts) · [Database and route checks](../tests/concurrency/address-reset-upgrade.integration.test.ts) · [Telemetry checks](../tests/unit/cross-site.test.ts)

Three additional Chromium probes ran in an isolated copy with Web Locks and BroadcastChannel enabled. They used the fixture provider, the designated local PostgreSQL test database and zero live provider calls.

- **ISSUE-118.** In two separate runs, one tab showed workspace A while a second tab held its recovery request for workspace B. The organizer clicked Rotate recovery code or Sign out other browsers in A before releasing recovery. Both queued commands returned 200 with B’s workspace ID. After rotation, B’s previous code returned 404. After sign-out, B’s previously active separate browser received 409 on its next workspace command. Both commands need the expected workspace ID captured when the organizer clicks and checked under the workspace lock before mutation. [Command dispatch](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/workspaceClient.ts) · [Transaction](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/workspaces/service.ts)
- **ISSUE-119.** Two tabs rotated the same workspace’s code in succession. Returning to the first tab still showed its original value under **New recovery code**. In a separate browser that displayed code returned 404 and the second tab’s code returned 200. Notify other tabs of successful rotation so they can clear the superseded code without exchanging recovery secrets. [Workspace notifications](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/workspaceClient.ts) · [Displayed code](../src/app/page.tsx)

REUSE-1.1 remains in correction. This review covered the four submitted workspace workflows and the three additional probes. The broader 23-workflow Chromium result belongs to the implementation run. Independent student inspection remains pending.

### REUSE-1.1 workspace management corrections

The student asked to fix ISSUE-118 and ISSUE-119 on the uncommitted REUSE-1.1 working diff over `e0af5ee`. This episode covers workspace-bound rotation and revocation, and clearing superseded recovery codes across tabs. Student inspection is pending.

- **ISSUE-118.** Rotate and sign-out requests carry the workspace ID captured at click time. The service verifies it against the locked, authenticated workspace before changing a recovery code or revoking a session. A mismatch returns `409 WORKSPACE_CHANGED`. The page refreshes its workspace and waits for an explicit new click. Chromium held a real workspace B recovery request while each workspace A action waited on Web Locks. Both actions returned 409 with the original A expectation. B’s existing session and recovery code still worked, and a fresh click sent B’s ID and succeeded.
- **ISSUE-119.** A successful rotation posts a same-origin notification with the workspace ID and event type. Other tabs drop the displayed code only if it belongs to that workspace. Chromium verified that the first tab cleared the superseded code while the second tab retained the new one. A separate browser received 404 for the old code and recovered with the new one.

On Node 24, lint, typecheck, all 470 unit tests and all 16 targeted PostgreSQL migration and reset tests passed. The fresh production build passed all 26 targeted Chromium workflows, including the three new cross-tab regressions. No live provider calls ran. Both issues are closed on the working diff over `e0af5ee`. Independent student inspection remains pending. [Browser cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

### Independent review of recovery-code rotation

Reviewed the uncommitted workspace-management corrections over `e0af5ee`. All seven submitted Chromium workspace workflows passed against a fresh production build. For both queued actions, the stale click returned 409, the recovered workspace’s existing session and code remained usable, and a fresh click succeeded. ISSUE-118 stays closed. The original sequential rotation case also passed. [Submitted browser checks](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

Two additional Chromium probes reproduced remaining ISSUE-119 cases on the designated PostgreSQL test database using the fixture provider.

- With Web Locks and BroadcastChannel enabled, the second tab rotated the workspace’s code. The probe let the real route commit and return 200, then dropped the reply before the browser received it. The rotating tab showed an error. Bringing the first tab to the foreground still showed its original code. A separate browser received 404 with that displayed code and 200 with the replacement from the intercepted reply. The client sends the invalidation only after reading a successful reply. [Rotation notification](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/workspaceClient.ts)
- With Web Locks unavailable and both tabs already in the same workspace, the probe held the first rotation’s successful reply until the second rotation completed and the first tab received its notice. Releasing the older reply displayed the superseded code in the first tab and cleared the current code in the second. A separate browser received 404 with the displayed code and 200 with the code the second tab had cleared. Notifications identify the workspace but carry no rotation order. [Display and notification handling](../src/app/page.tsx)

Lint, typecheck, all 470 unit tests and all 16 targeted PostgreSQL tests passed. The 26-workflow Chromium count is from the implementation run. The review made zero live provider requests. ISSUE-119 is reopened and REUSE-1.1 remains in correction. Student inspection is pending.

### Recovery-code reply ordering corrections

The student asked to correct both reopened ISSUE-119 cases on the working diff over `e0af5ee`. This episode adds ordering for committed rotations and guards code display during pending and uncertain outcomes. Student inspection is pending.

Migration 007 adds a recovery-code version without changing migration 006 or rewriting existing code hashes. Each successful rotation increments the version in the same locked update as the hash. Tabs temporarily hide a code while a rotation for its workspace is outstanding. They discard potentially stale codes on an uncertain finish, including when an initiating tab disappears and the finish notice times out. A late successful reply below the observed version can neither offer its code nor clear a newer one. Cross-tab notices use BroadcastChannel and carry no code or session secret.

- **Committed reply lost.** Chromium let the real rotation commit, then aborted its reply. The old code cleared in the other tab and neither tab offered a code. A separate browser got 404 for the old value and recovered with the committed replacement.
- **Successful replies out of order.** Chromium disabled Web Locks and held the first response after PostgreSQL committed. The second rotation returned a higher version. Once the first response was delivered, the first tab showed no code and the second displayed its valid code. A separate browser verified that only the second code worked.

On Node 24, lint, typecheck, 470 unit tests, 16 PostgreSQL migration and reset tests, and 28 targeted Chromium workflows passed against a fresh production build and the designated test database. Used zero live provider calls. ISSUE-119 is technically closed on the corrected working diff and awaits independent review. [Browser cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts) · [Migration](../db/migrations/007_workspace_recovery_version.sql)

### Independent review of versioned recovery codes

Reviewed the uncommitted changes over `e0af5ee`. All nine submitted Chromium workspace cases passed against a fresh production build. They confirmed that losing the reply after commit clears both tabs, and that delivering the older of two successful replies last preserves the newer code. Verification also passed lint, typecheck, 470 unit tests and 16 PostgreSQL migration and reset tests. The broader 28-workflow Chromium run belongs to the implementation. [Submitted workflows](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts) · [Rotation migration](../db/migrations/007_workspace_recovery_version.sql)

- **ISSUE-119 reopened, late first write.** In an isolated Chromium probe with Web Locks and BroadcastChannel enabled, a forwarding proxy held the last byte of the first rotation request on its connection to the built route while dropping the browser connection. The page showed an error and hid the code. A fresh click completed a new rotation. A separate browser used its displayed code to recover successfully (200). Delivering the held byte let the original request finish once, advancing the database version by one again. The tab still displayed the retry’s code, which now returned 404. The delayed request’s code returned 200. A version in the reply orders observed commits. Prevent a superseded attempt from writing by checking its expected recovery version under the lock before replacing the hash. [Versioned update](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/workspaces/service.ts)
- **ISSUE-120, missing notification channel.** A tab with BroadcastChannel disabled rotated a code. A second tab in the same browser rotated it again with Web Locks available. Returning to the first tab still displayed the old code. An independent browser verified 404 for that value and 200 for the second tab’s code. Provide a fallback for the affected tab to invalidate or revalidate the displayed code. [Channel lookup](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/workspaceClient.ts) · [Display subscription](../src/app/page.tsx)

The two additional probes ran against the designated test database with zero live provider calls. REUSE-1.1 remains in correction. Student inspection is pending.

### Recovery-code write fencing and tab fallback

The student asked to fix the delayed write in ISSUE-119 and missing notification in ISSUE-120 on the REUSE-1.1 working diff over `e0af5ee`, while preserving the previous rotation and ownership fixes. Student inspection is pending.

- **ISSUE-119.** The browser reads the authenticated workspace’s current recovery version before dispatch and pins the POST to it. PostgreSQL compares that version under the workspace lock before replacing the hash. Chromium aborted an original rotation before dispatch, completed a retry with the same expected version, and then delivered the original write unchanged to the real route. The late write returned `409 RECOVERY_VERSION_CHANGED` with the current version. The displayed retry code worked from another browser before and after the late write. The opposite schedule is covered by the committed-but-lost reply case, where an explicit retry reads and advances the already-committed version. The existing out-of-order successful replies case also passed.
- **ISSUE-120.** Rotation notices use same-origin storage events, with BroadcastChannel as a sender fallback when local storage is blocked. Notices carry only the workspace ID, request ID, event type and version. Chromium disabled BroadcastChannel in the tab holding the old code. Another tab rotated the code. The first tab cleared its field, while the second kept the replacement. A separate browser rejected the old code and recovered with the new one. The committed-but-lost reply test blocked local storage in the sender and verified the BroadcastChannel fallback.

**Regression check.** On Node 24 and the designated PostgreSQL test database, the full concurrency suite passed all 292 cases. The full Chromium suite built the production app and passed all 50 workflows, including all 11 workspace cases. That reran workspace-bound drafts and same-key replay, queued rotation and sign-out across a workspace switch, HTTPS host guarding, transient database contention, and lost and reordered rotation replies. Lint, typecheck, unit (470), matching (71), setup (2) and `git diff --check` passed. Verification used fixture and loopback providers with zero live provider calls. ISSUE-119 and ISSUE-120 are technically closed. Independent student inspection remains pending. [Browser cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

### Independent review of the workspace version check

Reviewed the uncommitted working diff over `e0af5ee`. All 11 submitted workspace workflows passed against a fresh production build, including the late first write and a tab without BroadcastChannel. A separate Chromium probe had two tabs read version 0 before either POST was dispatched. One received 200, the other received 409, and the winner’s visible code recovered the workspace from a separate browser. ISSUE-119 and ISSUE-120 remain closed. [Workspace regressions](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

- **ISSUE-121 · A rotation can borrow a different workspace’s version.** With Web Locks disabled and cross-tab notifications enabled, the probe let a second tab recover B and paused its response handling after the shared cookie changed. The first tab still showed A at click time. Its real version read returned workspace B, version 2. While that reply was held, the second tab returned to A and rotated its code from version 1 to version 2. A separate browser recovered A with that code (200). After release the older click sent A’s ID with B’s version 2. The route returned 200 with version 3 and the same recovery code now returned 404. The client must check the workspace ID alongside the version before sending the POST and use the existing workspace-change recovery flow on mismatch. [Version read and request construction](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/workspaceClient.ts)
- **ISSUE-122 · The route accepts a version the database cannot represent.** An authenticated rotation against version 0 returned 400 for expected version −1 and 409 for 2147483647. Supplying 2147483648 returned 500 INTERNAL_ERROR. A subsequent rotation with expected version 0 succeeded. The request schema accepts safe JavaScript integers beyond the PostgreSQL integer range. Bound the schema to the column’s range and retain the ordinary conflict response for valid versions. [Input schema](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/src/app/api/workspace/route.ts) · [Database type](../db/migrations/007_workspace_recovery_version.sql)

The independent run also passed all 16 targeted PostgreSQL migration and reset tests, 470 unit tests, lint and typecheck. The full 50-workflow Chromium and 292-case PostgreSQL results are from the implementation run. The three additional probes ran against the local fixture build and designated test database. Zero live provider calls ran. REUSE-1.1 remains in correction. Student inspection is pending.

### Workspace version identity and input corrections

The student requested corrections for ISSUE-121 and ISSUE-122 on the REUSE-1.1 working diff over `e0af5ee`. This episode covers binding the rotation’s version response to the workspace captured at click time and validating the version input against the database column. Verify the earlier rotation protections as well. Student inspection is pending.

- **ISSUE-121.** The browser compares the workspace ID in the version response with the click-time ID before dispatching a rotation. On mismatch it uses the existing workspace refresh and waits for another click. Chromium disabled Web Locks, held a real workspace B response at version 2, and returned to A and rotated A to version 2 before releasing the reply. The old click sent no rotation POST. A separate browser recovered A with its newer code both before and after the held reply. A fresh click succeeded. The existing queued rotation regression now verifies client rejection before dispatch, and queued sign-out still receives a server 409.
- **ISSUE-122.** The request schema accepts versions from 0 through 2,147,483,647. The PostgreSQL-backed route returned `400 INVALID_INPUT` for −1 and 2,147,483,648, and `409 RECOVERY_VERSION_CHANGED` for an in-range stale 2,147,483,647. When two requests expected version 0, one returned 200 and one returned 409. Recovery with the winning code returned 200.

On Node 24, lint, typecheck, all 470 unit tests, 17 PostgreSQL tests, and 31 targeted Chromium workflows against a fresh production build passed. The Chromium run included all 12 workspace workflows, covering the earlier lost and out-of-order replies, late writes, missing BroadcastChannel, and workspace ownership checks. The PostgreSQL run also covered HTTPS and contention. Zero live provider calls ran. ISSUE-121 and ISSUE-122 are technically closed on the working diff. Independent student inspection is pending. [Browser cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts) · [PostgreSQL cases](../tests/concurrency/address-reset-upgrade.integration.test.ts)

### Independent verification of the workspace version fixes

Reviewed the ISSUE-121 and ISSUE-122 corrections on the working diff over `e0af5ee`. All 12 submitted Chromium workspace workflows passed against a fresh production build. In the A → B → A case, releasing B’s version reply sent zero rotation writes. A’s current code still worked from a separate browser and an explicit fresh click succeeded. An additional probe switched the cookie after a correct read for A while A and B had the same numeric version. The server rejected the write with `409 WORKSPACE_CHANGED`. Both codes subsequently recovered their respective workspaces at the original version. [Browser regressions](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/e2e/workspace.spec.ts)

All 17 targeted PostgreSQL cases passed, including the race in which two requests expected version zero. Exactly one rotation committed and its code recovered the workspace. A second probe exercised the running HTTP route with a negative integer, an integer above the database limit, a fraction, a string, null and the maximum JavaScript safe integer. Each returned `400 INVALID_INPUT`. The maximum in-range integer returned `409 RECOVERY_VERSION_CHANGED` against version one. The original code remained usable. [PostgreSQL regressions](../tests/concurrency/address-reset-upgrade.integration.test.ts)

Lint, typecheck and all 470 unit tests passed. The independent browser run covered the 12 submitted workspace workflows and the two additional probes. The 31-workflow Chromium run belongs to the implementation episode. The review used the designated PostgreSQL test database and the fixture provider with zero live provider requests. No further correctness finding arose from these changes. REUSE-1.1 passes independent technical review. REUSE-1.2 is next and student inspection remains pending.

### REUSE-1.2 directed driving-time reuse

The student asked to continue from committed REUSE-1.1 (`6196188`) on the experimental branch. This episode covers trip-local coordinate reuse, verified-workspace reads, fixture and loopback batch persistence, freshness, cleanup, and generation fencing. Live cross-trip Geoapify retention remains gated by ISSUE-109. Three-plan pricing and the final evidence and response formats are separate checkpoints. Student inspection is pending.

The production preview route verifies the workspace cookie against the trip owner in the same snapshot as the roster. It resolves matching location IDs, exact directed coordinate pairs from the trip, and identical endpoints before looking for fresh workspace observations. The SQL lookup is scoped by workspace and routing policy and runs before routing admission. Finite fixture and test-loopback batches persist under a separate 200 ms transaction, with a captured-generation check followed by a fresh session and owner check. A null observation stays available for trip-local handoff but never persists to the workspace store. Fixture startup attempts a bounded global cleanup using a temporary pool, and batch writes clean up older rows across workspaces. The default external Geoapify adapter has no workspace-store access.

- **SC-01 and SC-09 routing portions.** A second fixture trip with new location IDs and the same coordinates reused three durations with the provider switched off, then saved and reloaded a 230-second ride. Missing and foreign cookies could not use the store. A loopback trip with the same workspace used zero upstream requests and bypassed an already occupied routing permit. The default external adapter could not read those rows.
- **SC-05.** A 31-day-old row and a future-dated row were both refreshed. The fresh third row was reused. Cleanup removed an expired row from another workspace. Setting freshness to zero blocked shared reads and writes. Another routing policy did not match.
- **SC-06 and SC-07.** A new co-located pickup inherited the earlier trip observations while the provider was off. A null loopback cell was fetched again on the second trip and the two finite cells were reused. Under a blocked read, the route returned retryable 503 before dispatch. A blocked optional write was counted and the fixture preview still published. When a loopback preview was superseded during its second batch, the first validated batch remained in the workspace store and reached the successor’s retained evidence.
- **SC-08 routing portion.** A delayed batch with a pre-reset generation was rejected after a real guarded reset even with a valid post-reset trip and session. The same input persisted with the new generation. Saved-place generation checks remain part of REUSE-2.

On Node 24, all 301 PostgreSQL concurrency tests passed, including eight added travel-time and loopback cases. The initial focused loopback run found that two new tests seeded signed fixtures while configured in live-format mode. Seeding in fixture mode before switching to loopback resolved the harness failure. The production build and all 51 Chromium workflows passed. Lint, typecheck, matching (71), unit (470), setup (2), and whitespace checks also passed. Verification used fictional data, fixture and loopback providers, and the designated PostgreSQL test database. Zero live provider calls ran. [Fixture and database cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/travel-times.integration.test.ts) · [Loopback cases](../tests/concurrency/geoapify.integration.test.ts)

REUSE-1.2 passes its scoped technical checks. Explicit per-leg provenance, owner-only acquisition details, final integrated timings, and credit-guaranteed planning remain assigned to REUSE-1.3 and REUSE-1.4. Legacy conflicting observations remain open under ISSUE-108. Student inspection is pending. Continue at REUSE-1.3.

### Independent review of REUSE-1.2

Reviewed the uncommitted diff over `6196188`, including the new storage module and startup hook. The two submitted travel-time and loopback integration files passed all 57 tests on the designated PostgreSQL database. Their owner, foreign-cookie, zero-permit, expiry, no-route and reset controls passed. Seven additional cases in an isolated copy used real PostgreSQL, the fictional fixture provider and a counting loopback server.

- **ISSUE-123 · A pickup at the venue can change coverage between trips.** Two identical one-driver, one-passenger rosters used distinct location IDs for the pickup and venue at the same point. The cold preview sent two identical driver-to-venue matrix requests. The stub returned 1,519.5 seconds and 519.5 seconds. The resulting 1,000-second detour exceeded the driver’s 15-minute limit, leaving the passenger unmatched. A second trip reused the stored pair, sent zero requests and matched the passenger at zero detour. Resolve each physical directed pair consistently across the pickup and venue batches, and expand its time and observation date to every logical leg. [Batch families](../src/routing/matrix.ts) · [Decoded observations](../src/routing/geoapify.ts)
- **ISSUE-124 · Reselecting an unchanged address bypasses the workspace store.** A fixture trip published a 230-second assignment and persisted all three finite times. The organizer edited the passenger with a fresh signed selection for the same Pickup Alpha. The stored location ID changed and its coordinates stayed identical. With routing off, the owner’s preview returned 503 ROUTING_UNAVAILABLE and incremented the corrupt-candidate counter. A separate trip in the same workspace still previewed successfully using those three rows. Distinguish an endpoint legitimately replaced by an edit from damaged evidence, while retaining the cold-rebuild rule for actual corruption. [Candidate validation](../src/trips/address-evidence.ts) · [Store admission](../src/trips/preview.ts)
- **ISSUE-125 · Two preview paths lose coordinate reuse.** In the loopback case a publisher held all three completed cells. Registering a second rider at the first rider’s coordinates superseded it. The old preview returned 409 and the winner returned 200, but the winner fetched two cells again. Four matrix requests were sent in total, where the first two covered every physical pair. In a separate fixture trip with cross-trip reuse disabled, the driver dropped to zero seats, a replacement rider registered at the same pickup and the original rider withdrew. The empty preview retained only one leg. Restoring a seat with routing off returned 503 ROUTING_UNAVAILABLE. Expand trip-local observations by directed coordinates after merging handoff data and retain eligible dormant legs that can be filled from existing observations. [Handoff merge](../src/trips/preview.ts) · [Coordinate expansion](../src/trips/travel-times.ts)
- **ISSUE-126 · An optional write can prevent publication.** Two cold loopback probes released the final matrix reply 9.76 seconds into the normal 10-second preview budget. Both received valid data from exactly two matrix requests. The control published the 231-second assignment. With a PostgreSQL SHARE lock on travel_times blocking only the final upsert, the preview returned 503 ROUTING_UNAVAILABLE. The adapter awaits the optional write and then tests its routing signal. Keep handoff synchronous and give publication priority over optional persistence, including when little routing time remains. [Batch callback](../src/trips/address-preview.ts) · [Routing deadline check](../src/routing/geoapify.ts)
- **ISSUE-127 · Cleanup can exceed its 1,000-row limit.** Seeded one 366-day-idle workspace with 2,500 expired travel times, then called the startup purge once. All 2,500 rows disappeared. The direct delete is limited, but deleting the workspace cascades to the remaining child rows in the same transaction. Drain dependents in bounded batches before deleting the workspace. [Cleanup loop](../src/trips/travel-times.ts) · [Foreign keys](../db/migrations/006_reuse.sql)

The independent run also passed the clean-copy production build, lint, typecheck, 470 unit tests, 71 matching tests and two setup checks. The full 301 PostgreSQL and 51 Chromium results belong to the implementation run. Zero live provider requests were made. REUSE-1.2 is in correction. REUSE-1.3 pricing, REUSE-1.4 provenance and the ISSUE-109 owner decision keep their existing scopes. Student inspection remains pending.

### REUSE-1.2 reuse correctness corrections

The student asked to address ISSUE-123 through ISSUE-127 on the working diff over `6196188`. This episode covers one observation per directed pair, verified address revisions, coordinate expansion for settled and dormant legs, publication priority, and bounded cleanup. Student inspection is pending.

| Issue | Regression result |
|---|---|
| ISSUE-123 | Distinct pickup and venue IDs shared coordinates. The cold preview made one matrix request and both logical legs carried the same 1,519.5-second sample and timestamp. The cold and workspace-covered trips each matched their rider at zero detour. |
| ISSUE-124 | Reselecting the same pickup recorded the prior endpoint in migration 008's trip-local history. With routing off, the preview reused three legs and kept the 230-second assignment. Altering the historical coordinates in the candidate still triggered the corrupt-evidence path and returned 503 with routing off. |
| ISSUE-125 | A second rider registered at the same pickup while the first preview held completed estimates. The first preview returned 409, and the newer preview published with zero further matrix requests. In a separate scenario with the workspace store disabled, a zero-seat preview retained three legs for a replacement rider at the same pickup. Restoring a seat offline produced the 230-second assignment. |
| ISSUE-126 | A mock monotonic clock left 240 ms in the ten-second preview budget when the final validated reply arrived. Both the unlocked control and the PostgreSQL SHARE-lock case published the 231-second assignment. Both skipped the final optional upsert, while the first batch's estimate stayed in the store. |
| ISSUE-127 | Three purge passes reduced one idle workspace from 2,500 expired travel times to 1,500, 500 and 0. The workspace survived until the final pass. |

`npm run test:concurrency` passed 308 PostgreSQL tests, including the [travel-time store regressions](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/travel-times.integration.test.ts) and the [counting loopback regressions](../tests/concurrency/geoapify.integration.test.ts). `npm run lint`, `npm run typecheck`, `npm run test:unit` (470), `npm run test:matching` (71) and `npm run test:setup` (2) passed on Node 24. The first focused run caught a test mistake that read Fetch's numeric `Response.status` as a function. The full run passed after correcting it.

`npm run test:e2e` built the production app and passed all 51 Chromium workflows against PostgreSQL. These included address editing, workspace recovery and rotation, and guest registration and withdrawal. The main demo database was not used.

Migration 008 records only edits made after it is applied. Candidates that depend on an unrecorded replaced location still rebuild cold. The deadline check uses a deterministic clock and tests behavior with a locked store. It does not measure production latency. The test runs used no live provider calls. Live cross-trip retention remains an owner decision under ISSUE-109.

### Independent review of the REUSE-1.2 corrections

Reviewed the working diff over `6196188` using fictional records, the designated PostgreSQL test database and a loopback matrix provider. All seven submitted regressions passed as part of an independent 81-test run across the Geoapify, travel-time and reset/upgrade suites. That includes the 240 ms final-batch checks and the 1,000 / 1,000 / 500 cleanup sequence.

| Finding | Independent reproduction and control | Fix to verify |
|---|---|---|
| ISSUE-128 · A workspace hit overrides a trip’s confirmed no-route | Seeded a separate trip with finite times. On the target trip a caller without the workspace cookie completed both matrix calls, including a no-route to the pickup. Paused before publication, increased capacity from one seat to two and started the successor. The older request returned 409 in both runs. The successor without the cookie saved zero riders. The owner’s successor saved one rider at 231 seconds. Dashboard reload confirmed each outcome. Each successor sent zero new cells. | Keep workspace hits separate until retained trip evidence and settled handoff have been merged by ID and coordinates. Cover both a no-route and a finite workspace value for the same pair. [Preview merge](../src/trips/preview.ts) |
| ISSUE-126 · An early optional write delays the next request | Used the standard ten-second routing and preview budgets and a 9.75-second second response on a cold two-batch preview. The control dispatched its second matrix request at 43 ms and published the 231-second plan. With a PostgreSQL SHARE lock on travel_times, the first optional upsert timed out. The second request was dispatched at 227 ms, and the preview returned 503 ROUTING_UNAVAILABLE at 9.906 seconds. Both runs dispatched two requests. | Let subsequent routing and publication proceed independently of optional storage while keeping validated cells available for handoff. Exercise the first write as well as the final one. [Batch hook](../src/trips/address-preview.ts) · [Deadline guard](../src/trips/preview.ts) |
| ISSUE-129 · A later historical endpoint passes validation for an earlier roster | With sharing disabled, previewed Pickup Alpha, edited that rider to Bravo and then Charlie, withdrew them and added a new rider at Bravo. Deliberately damaged the Alpha preview in the test database by replacing its pickup endpoint and leg IDs with the genuine Bravo endpoint from the later edit. Left the observed times intact. The offline preview reused all three legs, recorded zero discarded candidates and saved a 230-second detour. Reload returned 230 seconds. A clean fixture trip at Bravo returned 64 seconds. | Check which endpoint the participant held at the candidate’s base version. Treat an unprovable or contradictory revision as a cold rebuild. The submitted same-pickup reselection remains valid. [History query](../src/trips/repository.ts) · [Evidence validation](../src/trips/address-evidence.ts) |

The five additional probe cases ran twice in an isolated copy. The second pass included Save and reload for the handoff and damaged-evidence cases. The clean-copy production build, lint, typecheck, 470 unit tests, 71 matching tests and two setup checks also passed. The full 308 PostgreSQL and 51 Chromium results belong to the implementation run. Review used zero live provider requests. REUSE-1.2 stays in correction and ISSUE-109 continues to gate live cross-trip reuse.

### REUSE-1.2 routing precedence and history follow-up

The student asked Codex to fix ISSUE-126, ISSUE-128 and ISSUE-129 on the working diff over `6196188` and keep REUSE-1.2 open. This episode covers trip-local precedence over workspace hits, removing optional writes from routing and publication, and proving a candidate's endpoint at its own version. Student inspection is pending.

| Issue | Change and regression result |
|---|---|
| ISSUE-126 | Buffered validated batches during routing. A PostgreSQL SHARE lock held from before the first request could not force an upsert timeout before dispatch of the second request. The preview published one rider at 231 seconds while the lock was still held. The deferred write timed out and left no store rows. With 240 ms remaining, the final-batch controls both published and skipped persistence entirely. |
| ISSUE-128 | Kept workspace hits separate until the trip handoff was merged. The successor saved zero riders with no cookie, partial workspace coverage, and complete workspace coverage. Reload confirmed all three results. Each successor made zero matrix requests. |
| ISSUE-129 | Migration 009 keeps repeated revisions of one endpoint and establishes the earliest verifiable version of each participant. A genuine Bravo point attached to the earlier Alpha preview was rejected offline. A cold rebuild fetched three cells, saved the expected 64-second detour, and reloaded it. |

`npm run test:concurrency -- travel-times geoapify address-reset-upgrade` passed 86 PostgreSQL cases before adding the dedicated migration-009 upgrade check. `npm run test:concurrency` then passed all 314, including the upgrade case. It verified that a candidate predating the migration baseline fails offline and that a fresh lookup produces 64 seconds. Node 24 lint, typecheck, 470 unit tests, 71 matching tests and two setup checks passed. [Routing and persistence regressions](../tests/concurrency/geoapify.integration.test.ts) · [Endpoint revision regression](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/travel-times.integration.test.ts) · [Upgrade check](../tests/concurrency/address-reset-upgrade.integration.test.ts)

The deferred write can add up to its 200 ms budget to the response if enough time remains after publication. It cannot delay dispatch or publication. A preview with 500 ms or less remaining skips the write, including any earlier batches it collected. Older candidates may need a cold rebuild when their endpoint history predates the migration baseline. REUSE-1.2 remains open for independent signoff. The runs used zero live Geoapify requests.

`npm run test:e2e` built the production app and passed all 51 Chromium workflows on the designated PostgreSQL test database. No demo database migration or reset ran.

### Independent review of routing precedence and history

Reviewed the corrected REUSE-1.2 diff over `6196188`. The Geoapify, travel-time and migration/reset suites passed all 87 submitted PostgreSQL cases. In the submitted ISSUE-128 tests the organizer changed capacity before starting the second preview. All three cross-version cases saved and reloaded zero riders.

**ISSUE-128 reopened for same-version publication.** Seeded an owner workspace from a different trip with the same fictional locations. A caller without the workspace cookie then previewed the target trip. The loopback provider confirmed no route from the driver to the pickup. After both matrix responses arrived, paused that caller before publication and started an owner preview at exactly the same roster version. Both callers reached publication, and a barrier controlled which one wrote first.

| Publisher allowed to write first | Both callers received | Dashboard after Save and reload |
|---|---|---|
| Owner with complete workspace coverage | One rider and a 231-second detour | One rider, 231 seconds |
| Caller holding the trip’s confirmed no-route | Zero riders | Zero riders, 0 seconds |

Each run made two requests to seed the workspace and two for the target trip. The owner sent zero matrix requests. Repeated both orderings with the same results. A fully covered caller bypasses routing admission, and the version check copies an active holder’s settled cells only for a strictly newer caller. The same-version caller can therefore publish an older workspace estimate for a pair the active request already resolved. Coordinate the peer with the active holder so the outcome respects trip-local observations in either ordering. [Preview admission](../src/trips/preview.ts) · [Version observation](../src/trips/routing-permit.ts)

**ISSUE-126 and ISSUE-129 verified.** With the original 9.75-second second matrix response, the second request went out at 23 ms with an unlocked store and 24 ms with the SHARE lock held. Both published at 231 seconds within the ten-second budget. A separate upstream failure after one finite batch preserved the 403.25-second sample for a second trip, which needed only the remaining matrix request. The damaged historical endpoint and migration-009 tests passed. Another fixture control returned to the same Bravo selection at two different roster versions. Both offline previews reused all three legs and returned the correct 64-second detour.

The independent clean-copy production build, lint, typecheck, 470 unit tests, 71 matching tests and two setup checks passed. The full 314 PostgreSQL and 51 Chromium counts come from the implementation run. The additional six probes ran in an isolated copy using the designated test database and fictional data. Zero live Geoapify requests ran. ISSUE-109 continues to gate live cross-trip reuse. Technical signoff awaits the same-version fix.

### REUSE-1.2 same-version preview coordination

The student asked Codex to fix the reopened ISSUE-128 on the working diff over `6196188` and keep REUSE-1.2 open. This episode covers same-version routing and workspace-covered callers that compete to publish the immutable preview. Scope includes observable Save and reload results and the existing cross-version handoff regressions. Independent review is pending.

The covered caller now checks for a same-version routing holder when it registers for publication. If one exists, it waits within its own deadline and reloads the winner. If the holder exits without publishing, the covered caller merges its settled trip observations ahead of workspace hits. A routing caller that arrives after a covered publication waits before dispatching. The existing database uniqueness key and version check still decide the stored winner.

| PostgreSQL and loopback case | Save and reload result |
|---|---|
| Routing settled no-route first. The owner was ready to publish before the routing caller could proceed. | The owner waited and both returned the same preview ID. One preview row, zero riders and no owner matrix requests. |
| Routing settled no-route first. The routing caller was released before the owner's publication barrier. | Both returned the same preview ID. One preview row, zero riders and no owner matrix requests. |
| The routing caller failed after settling no-route and before writing its row. | The covered caller published from the settled trip observations. One preview row, zero riders and no owner matrix requests. |
| The covered caller was already publishing when a routing caller arrived. | Both returned the covered preview with one rider at 231 seconds. No matrix requests for the target trip, so there was no competing no-route observation. |

`npm run test:concurrency -- travel-times geoapify address-reset-upgrade` passed all 91 cases, including the earlier cross-version, deferred-write and versioned-history regressions. SC-01 now directly asserts that a covered request takes no routing permit. The tests use the designated PostgreSQL database and counting loopback provider. Zero live Geoapify requests ran. [Integration tests](../tests/concurrency/geoapify.integration.test.ts) · [Admission and handoff](../src/trips/routing-permit.ts)

`npm run test:concurrency` passed all 318 cases. `npm run test:e2e` built the production app and passed all 51 Chromium workflows. The correction also passed lint, typecheck, 470 unit tests, 71 matching tests and two setup checks on Node 24.

### Independent review of same-version preview coordination

Reviewed the REUSE-1.2 working diff over `6196188`. The 91 submitted PostgreSQL tests covering loopback routing, travel times and migration/reset passed, including all four same-version regressions. Six additional probes in an isolated copy exercised overlapping lookups, multiple waiting callers, deadline cleanup and roster supersession.

**ISSUE-128 · The owner can miss a confirmed no-route while reading the workspace store.** Seeded finite workspace estimates from another trip. On the target trip a caller without the cookie received a confirmed no-route from the first matrix batch. Held the second matrix response, started the owner's preview and observed its pending SELECT on travel_times through pg_locks. Both callers had reached the same roster version. Controlled the order by releasing a PostgreSQL table lock and returning a loopback 503 on the second batch.

| Event that finished first | Saved result on dashboard reload |
|---|---|
| Owner’s lookup finished and registered the owner with the routing caller | Zero riders |
| The second matrix call failed while the owner’s lookup was still waiting | One rider at 231 seconds |

The routing caller returned 503 in both runs, and the owner returned 200 without another matrix request. The failed holder released the trip observation before the owner finished its database read in the second run. Preserve access to settled observations across an overlapping lookup, then verify the trip, policy, version and candidate before using them. [Workspace lookup and publication registration](../src/trips/preview.ts)

**ISSUE-130 · Callers can receive retry errors after a winner commits.** Two independent schedules used a workspace that covered every leg. In the first, two callers without cookies waited for one covered publisher. One received its committed preview and the other received 429 PREVIEW_BUSY. Immediate retry read the same preview. Save and reload confirmed one rider at 231 seconds. In the second, a routing caller waited behind one covered publisher, then a later covered peer paused before writing. The first publisher committed. A fresh request read that row 850 ms after the waiting request started. The waiting request expired at 10.002 seconds with 503 DATABASE_UNAVAILABLE. The later peer returned the original winner when released. Neither schedule sent any matrix requests for the target trip. Signal the first successful commit independently of last-publisher cleanup and let waiting callers check the winner before competing for routing. [Publication completion and permit acquisition](../src/trips/routing-permit.ts)

Two controls passed. A covered caller with a short deadline timed out while the active routing caller continued, published its no-route and served the retry. A capacity edit with both the routing caller and a same-version owner waiting produced two stale responses and one newer preview that saved zero riders without another matrix call.

Lint, typecheck, the clean-copy production build, 470 unit tests, 71 matching tests and two setup checks passed independently. The full 318 PostgreSQL and 51 Chromium results belong to the implementation run. All probes used the designated PostgreSQL test database and fictional addresses. Zero live provider requests ran. REUSE-1.2 stays in correction.

### REUSE-1.2 overlapping lookup and committed preview wakeup

The student asked Codex to fix ISSUE-128 and ISSUE-130 on the working diff over `6196188` and keep REUSE-1.2 open. Scope covers retaining settled routing observations during an overlapping database read and waking peers on the first durable publication. Independent review is pending.

| Issue | PostgreSQL and loopback verification |
|---|---|
| ISSUE-128 | The test held an actual lock on `travel_times` and confirmed the pending lookup through `pg_locks`. Routing returned a confirmed no-route in its first batch and 503 in its second. With either the lookup or the routing failure allowed to finish first, the owner published, saved and reloaded zero riders. The owner dispatched no matrix requests. |
| ISSUE-130 | Two routing callers waited behind a covered publisher. In both runs they returned the same committed preview with 200 under their original deadline. One run held a second covered publisher at its barrier until both waiters had returned. Only one preview row was written. Save and reload confirmed one rider at 231 seconds. The target trip dispatched zero matrix requests. |
| ISSUE-130, supersession | A caller was already waiting for an older routing holder to exit when a covered publisher committed the newer version. The waiter read the winner while the old holder was still paused. The old holder returned 409 on release. Save and reload confirmed zero riders and the newer version dispatched no matrix requests. |

Live previews retain the trip, roster version and policy of their first database read so an overlapping holder can leave its validated cells available after failure. The first acknowledged publication or a fresh read of the durable winner signals waiting requests independently of publisher cleanup. Waiters reread PostgreSQL before routing, so the signal carries no preview data. [Admission and notification](../src/trips/routing-permit.ts) · [Integration cases](../tests/concurrency/geoapify.integration.test.ts)

`npm run test:concurrency -- travel-times geoapify address-reset-upgrade` passed all 95 tests, including the prior same-version, supersession, deferred-write and versioned-history cases. Lint, typecheck, 470 unit tests, 71 matching tests and two setup checks passed on Node 24. Verification used zero live Geoapify requests.

`npm run test:e2e` built the production app and passed all 51 Chromium workflows on the designated PostgreSQL test database. The final `npm run test:concurrency` passed all 323 cases, including the additional superseded-holder wakeup regression.

### Independent review of lookup retention and commit notification

The independent run over the working diff based on `6196188` passed all 323 submitted PostgreSQL cases. This includes both orders of the same-version blocked lookup, both multi-waiter cases and the newer winner waking a routing waiter. Six additional probes used a counting loopback provider and the designated PostgreSQL test database in an isolated copy.

**ISSUE-128 · A pending workspace lookup can lose a trip observation across a seat edit or a covered publisher’s exit.** A separate trip supplied the older finite workspace times. On the target trip the provider returned a confirmed no-route to the pickup. PostgreSQL’s pending AccessShareLock on travel_times established that the owner had already read the new roster and was waiting for its workspace lookup. Each comparison used the same driver, passenger, routing policy, capacity of two and provider responses.

| Holder of the confirmed no-route | Lookup finishes while the holder is present | Holder exits while the lookup is blocked |
|---|---|---|
| Routing caller for the preceding roster version. Both matrix calls succeeded. The seat edit made its publication return 409. | Saved and reloaded zero riders | Saved and reloaded one rider at 231 seconds |
| Covered publisher for the same version as the blocked lookup. It had inherited the no-route from the superseded caller. The probe injected a failure before this publisher could write. | Saved and reloaded zero riders | Saved and reloaded one rider at 231 seconds |

The final owner request made zero matrix calls in all four cases. Lookup registration retains a routing holder only when its version matches. It also leaves out observations held solely by a covered publisher. An overlapping lookup needs a reference to eligible trip observations from either source until it can filter them for its roster. [Lookup registration](../src/trips/routing-permit.ts) · [Preview merge](../src/trips/preview.ts)

**ISSUE-130 · A covered waiter can miss a fresh read of the committed winner.** Started an owner request with the normal ten-second deadline, paused its workspace read, then admitted routing and let the owner join it. The probe delayed the return from a real, successful PostgreSQL COMMIT. A third request read the durable row and signalled publication at 618 ms. The waiting owner returned 503 DATABASE_UNAVAILABLE at 10.002 seconds. The routing caller then received its original preview when the acknowledgement was released. In the control, releasing the acknowledgement just after the fresh read let the owner return 200 with the same preview at 624 ms. The covered-wait branch listens only for holder exit. It should also wake on verified publication and reread the winner within its original deadline. [Covered wait](../src/trips/preview.ts) · [Publication signal](../src/trips/routing-permit.ts)

The clean production build, lint, typecheck, 470 unit tests, 71 matching tests and two setup checks also passed independently. The 51 Chromium results are from the implementation run. Review made zero live Geoapify requests. REUSE-1.2 remains in correction. Live cross-trip reuse remains gated by ISSUE-109.

### REUSE-1.2 cross-version lookup and covered commit wakeup

The student asked Codex to fix the reopened ISSUE-128 and ISSUE-130 on the working diff over `6196188`, preserve earlier fixes, and keep REUSE-1.2 open. The bounded work covers observations held by superseded routing and failed covered publishers, plus covered callers waiting during a delayed commit acknowledgement. Independent signoff is pending.

| Finding | Regression result |
|---|---|
| ISSUE-128, superseded routing | Both matrix requests succeeded and the pickup was confirmed unreachable. A real PostgreSQL lock held the newer owner's workspace lookup. Whether the superseded routing caller returned 409 before or after the lookup, Save and reload showed zero riders. |
| ISSUE-128, covered publisher | The preceding routing caller had already exited. An injected failure made the covered publisher exit without writing. With either the failure or the blocked lookup allowed to finish first, the remaining caller saved and reloaded zero riders. Across all four scenarios the final caller made no matrix requests. |
| ISSUE-130 | A real PostgreSQL COMMIT completed while the routing caller's acknowledgement was held. A fresh reader saw the durable row. The covered waiter then returned 200 with the same preview before the acknowledgement was released. Save and reload showed zero riders. |

Lookup registration now keeps eligible cells from either source on exit, scoped to the trip, policy and same or newer roster version. The current roster still filters those cells before reuse. A unit test verifies that cells unique to a covered peer survive that peer's exit, that an earlier roster and another policy cannot read them, and that the last lookup releases them. Covered callers now wait for the same verified-publication signal that wakes routing waiters. [Admission and handoff](../src/trips/routing-permit.ts) · [PostgreSQL and loopback regressions](../tests/concurrency/geoapify.integration.test.ts)

`npm run test:concurrency -- travel-times geoapify address-reset-upgrade` passed 101 cases before the covered-peer unit refinement. The final `npm run test:concurrency` passed all 328 cases, including the previous handoff, lookup ordering, wait deadlines, publication wakeup and earlier REUSE-1.2 regressions. The completed implementation also passed lint, typecheck, 471 unit tests, 71 matching tests and two setup checks. All routing used fictional data and the counting loopback stub. Zero live Geoapify requests ran.

`npm run test:e2e` built the production app and passed all 51 Chromium workflows on the designated test database.

### Independent review of three-version handoff and early commit notification

The full 328-test PostgreSQL suite passed independently on the working diff over `6196188`, including the four blocked-lookup cases and the waiter that joined before commit verification. Four additional cases in an isolated copy tested two event orderings for each remaining finding.

**ISSUE-128 · A third roster version can lose a no-route held by the middle lookup.** The loopback provider returned a confirmed no-route for the pickup. Increased the driver's seats from one to two, started an owner preview and observed its pending workspace read through PostgreSQL's lock table. The first routing caller then exited stale and handed its three estimates to the middle lookup. Increased capacity to three and used a read-transaction barrier to control when the middle lookup could finish.

| When the last caller started | Result after Save and dashboard reload |
|---|---|
| Middle caller had reached publication, with its write still paused | Zero riders |
| Middle caller still held the observations in its read transaction | One rider, 231 seconds |

The first two callers returned 409 in both cases. Both final previews returned 200 with three reused legs and zero new matrix requests. The latest version started with an empty observation map while the only copy of the trip's no-route belonged to the preceding lookup. Preserve eligible observations across these overlapping lookups for the same trip and routing policy, and filter against the receiving roster before applying workspace hits. [Lookup registration and retention](../src/trips/routing-permit.ts)

**ISSUE-130 · A waiter registering after verification can miss the committed winner.** Started a covered caller with its normal ten-second deadline and blocked its workspace read. Another caller routed and committed a real preview. Held its COMMIT acknowledgement while a third caller read the row and signalled verified publication. When verification followed covered-wait registration, the covered caller returned 200 with the same preview at 641 ms. When verification preceded registration, the third caller saw the row at 573 ms, but the covered caller expired at 10.002 seconds with 503 DATABASE_UNAVAILABLE. Releasing the acknowledgement returned the original winner to the routing caller in both probes. New covered waiters should check the version's already-recorded commit signal as well as listening for future publication, then reread the winner from PostgreSQL. [Publication notification and covered wait](../src/trips/routing-permit.ts)

The clean production build, lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed independently. The 51 Chromium results are from the implementation run. The review used the designated PostgreSQL test database and fictional loopback addresses with zero live Geoapify requests. REUSE-1.2 remains in correction.

### REUSE-1.2 three-version lookup and early publication fixes

The student asked Codex to fix the reopened ISSUE-128 and ISSUE-130 on the working diff over `6196188` and keep REUSE-1.2 open. This episode covers trip observations held by an overlapping middle-version lookup and verified publication before a covered caller starts waiting. Independent signoff is pending.

- **ISSUE-128.** After two successive seat edits, the latest preview inherited the confirmed no-route whether the middle caller was still in its read transaction or paused before publication. Both older callers returned 409. The newest preview fetched zero legs, saved zero riders and reloaded the same result. A new lookup copies eligible cells from overlapping older lookups while preserving source-version precedence and the existing roster filter.
- **ISSUE-130.** The regression held the acknowledgement of a real PostgreSQL COMMIT and let a fresh caller verify the durable row either before or after the covered caller began waiting. In both orders the covered caller returned 200 with the same preview before the acknowledgement was released. The wait uses the version-scoped commit promise, which also remembers an earlier signal. Save and reload preserved zero riders.

`npm run test:concurrency -- travel-times geoapify address-reset-upgrade` passed all 104 focused PostgreSQL tests, including earlier handoff and publication regressions. Lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed on Node 24. Verification used fictional loopback data and zero live Geoapify requests. [Regression tests](../tests/concurrency/geoapify.integration.test.ts) · [Lookup and publication coordination](../src/trips/routing-permit.ts)

`npm run test:concurrency` passed all 331 PostgreSQL tests. `npm run test:e2e` built the production app and passed all 51 Chromium workflows against the designated test database.

### Independent review of the three-version fixes and cached callers

All 331 submitted PostgreSQL tests passed on the experimental working diff over `6196188`. Four independent probes also reran the prior review's event orderings. After two seat edits the newest preview reused three legs, sent zero new matrix requests and saved and reloaded zero riders in both cases. ISSUE-128 passed independent review. The covered caller with a routing holder returned the same committed preview before the held acknowledgement was released, whether verification happened before or after wait registration.

**ISSUE-130 · Two fully cached callers can still return different HTTP outcomes.** Seeded all three workspace estimates on a different fictional trip. Paused the first owner preview before publication. Started a second owner preview for the same roster and confirmed its workspace read was blocked using PostgreSQL’s lock table. Let the first caller publish, receive 200 and signal the commit. A fresh request read that winner. Then released the second caller's workspace lookup.

| Trip row when the lookup resumed | Second caller | Result in PostgreSQL |
|---|---|---|
| Available | Recomputed the plan and returned 200 with the same preview ID | One rider at 231 seconds after Save and reload |
| Held by a separate transaction using SELECT FOR UPDATE | Recomputed the plan, then returned 503 DATABASE_BUSY trying to lock the row | The same winner was readable during the lock and saved and reloaded at 231 seconds |

Neither run sent any matrix requests for the target trip. The older snapshot missed the preview before it was inserted. On leaving that snapshot the caller had full workspace coverage and no routing holder, so the condition guarding the read-only winner check skipped it despite the recorded publication. The ordinary publication path then required the trip write lock. [Winner check](../src/trips/preview.ts) · [Commit notification](../src/trips/routing-permit.ts)

In the isolated review copy, exposing the lookup’s existing published flag to that condition let both covered callers return 200 with the same ID, with one computation in each ordering. Eleven focused cases passed in that diagnostic copy. The application working tree contains the submitted implementation. REUSE-1.2 remains in correction for ISSUE-130.

The independent clean production build, lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed. The 51 Chromium results belong to the implementation run. All review probes used fictional data and the designated PostgreSQL test database. Zero live Geoapify requests ran.

### REUSE-1.2 cached caller winner check

The student asked Codex to address the remaining ISSUE-130 case on the working diff over `6196188` and keep REUSE-1.2 open. Scope covers a workspace-covered preview that finishes its lookup after a peer commits the same roster version. Independent signoff is pending.

The regression pauses the second caller inside its original PostgreSQL read transaction after reading the workspace estimates. The first covered caller commits the preview. A separate connection optionally holds the trip row with `SELECT FOR UPDATE` while the second caller resumes. Before the change, the unlocked case computed twice and the locked case returned 503. After the change, both callers received HTTP 200 with the same preview ID. Each case computed once, issued zero matrix requests for the target trip, and saved and reloaded one rider at 231 seconds.

The covered caller now uses the lookup's publication signal to enter the existing read-only winner check even when no routing holder is active. The check still verifies the current trip version and validates the stored result. `npm run test:concurrency` passed all 333 PostgreSQL tests, including both new cases and the earlier ISSUE-128 and ISSUE-130 regressions. Lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed. Zero live Geoapify requests ran. [Regression cases](../tests/concurrency/geoapify.integration.test.ts) · [Winner read](../src/trips/preview.ts)

`npm run test:e2e` built the production app and passed all 51 Chromium workflows against the designated test database.

### Independent review of the cached-caller winner check

Reviewed the REUSE-1.2 working diff over `6196188` on `experiment/address-driving-time-reuse`. Reviewed file blobs were `f6653913c964` for [preview publication](../src/trips/preview.ts), `cd97735a4207` for [routing coordination](../src/trips/routing-permit.ts) and `6775d7101893` for the [loopback regressions](../tests/concurrency/geoapify.integration.test.ts). A covered caller that learns of a publication during its workspace lookup now reads the winner in a new transaction, checks the current roster version and validates the stored result before returning it.

Seven supplemental probes ran against real PostgreSQL in an isolated copy of the submitted source. The cache-lookup cases held the travel_times table and observed the waiting query through pg_locks.

| Independent check | Observed result |
|---|---|
| Two fully cached callers, trip row free or held with SELECT FOR UPDATE after the first caller committed | In both orders, both callers returned 200 with the same preview ID. Each run computed once, sent zero target-trip matrix requests, and saved and reloaded one rider at 231 seconds. |
| Same overlap, with a committed capacity edit before releasing the waiting caller | The waiting caller returned 409 STALE_VERSION. Only the first caller computed for the original version. A fresh preview for the new version saved and reloaded zero riders without another matrix request. |
| Verification before or after a cached caller began waiting for routing | Both orders returned 200 with the same preview ID before the held COMMIT acknowledgement was released. |
| Two successive seat edits with the intermediate caller still reading or already publishing | Both newest previews reused all three estimates, fetched zero legs and saved and reloaded zero riders. |

Independent verification passed all 333 PostgreSQL tests, all 51 Chromium workflows against an isolated production build, lint, typecheck, 471 unit tests, 71 matching tests and two setup checks. The review used the designated test database with fictional fixture and loopback providers and made zero live Geoapify requests. No additional correctness finding arose. ISSUE-130 and REUSE-1.2 pass independent technical review. REUSE-1.3 credit planning is next. The owner’s live-retention decision under ISSUE-109 and student course inspection remain pending.

### REUSE-1.3 matrix planning and base credits

The student asked Codex to continue after committed REUSE-1.2 (`ff38a40`). This episode covers SC-04: compare the baseline, residual and covering matrix plans, dispatch the selected rectangles through the loopback adapter, and preserve settled trip and workspace values when the selected plan refetches them. Scope ends before REUSE-1.4 evidence versions and display. Independent student inspection is pending.

| Synthetic 20-driver, 50-passenger case | P0 baseline | P1 residual | P2 covering | Loopback dispatch |
|---|---:|---:|---:|---|
| One scattered workspace hit per driver | 400 | 500 | 500 | P0, 16×20 and 4×50 |
| Coordinate reuse with no workspace hits | 424 | 500 | 520 | P0, 14×26, 6×24 and 20×1 |
| Same two workspace hits per driver | 500 | 480 | 480 | P1, 20×48 |
| Fragmented workspace hits | 500 | 546 | 400 | P2, 14×40 |

The tests compute reported credits independently from the source and target counts received by the loopback server and assert that every miss was sent. With the chosen baseline and covering plans, the server deliberately returns a different value for refetched cells. The matched input keeps the prior trip or workspace observation, including confirmed no-route and original timestamps. The fresh value only goes to the optional persistence callback. A fully covered service preview records zero planned credits and takes no routing permit. These are predictions of base credits under the [Geoapify matrix pricing formula](https://apidocs.geoapify.com/docs/route-matrix/#pricing). The tests make zero live Geoapify requests. [SC-04 loopback tests](../tests/concurrency/geoapify.integration.test.ts) · [Planner](../src/routing/matrix.ts)

On Node 24, `npm run test:concurrency -- geoapify -t SC-04` passed all four selected cases. The full `npm run test:concurrency` run passed 337 PostgreSQL tests. `npm run test:e2e` built the production app and passed all 51 Chromium workflows. Lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed. Durable metrics and owner-facing display remain assigned to REUSE-1.4.

### Independent review of the SC-04 credit bound

Reviewed the uncommitted REUSE-1.3 diff over `ff38a40`. Lint, typecheck and all 83 Geoapify integration cases passed, including the four submitted SC-04 distributions. An additional preview through the production trip service and counting loopback adapter reproduced ISSUE-131 on the designated PostgreSQL test database. Workspace reuse was disabled. The full 337-test PostgreSQL and 51-workflow Chromium results above are from the implementation run.

The probe created the following history with fictional registrations, seat edits and successful intermediate previews.

1. Preview 13 drivers with one temporary passenger. Reduce seven drivers to zero seats, register passenger X, and preview again. Six of the 13 drivers now have a trip observation to X.
2. Reduce those six drivers to zero seats too. Register six more drivers and 13 more passengers at distinct pickups. Preview with those six drivers offering seats.
3. Withdraw the temporary passenger, reselect X at the same coordinates with a fresh location ID, and register two pickups, one at the venue and one at a new location. Register the twentieth driver and restore the original 13 drivers' seats. The final roster has 20 drivers and 16 active passengers.
4. Read the previous preview's ID-keyed evidence from PostgreSQL. Remove ID hits and identical endpoints from the final roster's required pairs and pass the remainder to the unmodified batcher from the design pivot (`dc2080a:src/routing/matrix.ts`). Compare its shapes with the actual HTTP requests from the final preview.

| Path | Sources × targets | Predicted base credits |
|---|---|---:|
| Pre-reuse baseline | 14×16, 6×3, 3×1 | 181 |
| Selected P0, observed on loopback | 13×16, 1×15, 6×3, 3×1 | 196 |

The final preview succeeded. Its telemetry agreed with the loopback server on all four rectangles and 244 physical cells. The extra 15 credits come from removing the venue pickup from just one driver's pickup row, which splits the original 14×16 batch. The original batcher assigned each destination to its family by location ID. P0 now uses the coordinate-based family rule introduced with ISSUE-123. Restore the original P0 request shapes and keep the single directed observation when decoding overlapping cells. Add this case to SC-04 and retain the cold/warm shared-venue check. No live Geoapify requests ran. [P0 construction](../src/routing/matrix.ts) · [Provider base pricing](https://apidocs.geoapify.com/docs/route-matrix/#pricing)

### REUSE-1.3 shared-venue credit baseline correction

The student asked Codex to address ISSUE-131 on the REUSE-1.3 working diff over `ff38a40` and hold checkpoint signoff. The bounded work restores pre-reuse destination-ID grouping for P0 and verifies that overlapping rectangles still produce one logical observation per directed coordinate pair. Independent review is pending.

The production-service regression rebuilds the 20-driver, 16-passenger roster using fictional registrations, intermediate previews, a pickup reselection, and seat edits. Workspace reuse is disabled. Before the fix, the loopback received four rectangles priced at 196 base credits. After the fix it received 14×16, 6×3 and 3×1, priced at 181 base credits for 245 physical cells. The production telemetry matched those request shapes and the price. The stub answered 60 and 180 seconds for the overlapping directed cell. Both logical legs retained the first 60-second observation and the same timestamp. Save and reload preserved the result.

`npm run test:concurrency -- geoapify -t 'SC-04|ISSUE-123'` passed all six selected cases, including the new regression, all four earlier credit cases, and the earlier shared-venue cold/warm case. Lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed. All routing used the loopback provider. [Regression](../tests/concurrency/geoapify.integration.test.ts) · [Baseline grouping](../src/routing/matrix.ts)

The final `npm run test:concurrency` run passed all 338 PostgreSQL tests. `npm run test:e2e` built the production app and passed all 51 Chromium workflows. Verification used the designated test database and zero live Geoapify requests.

### Independent review of the shared-venue correction

Reviewed the REUSE-1.3 working diff over `ff38a40`. The original 20-driver, 16-passenger probe dispatched 14×16, 6×3 and 3×1 in both reruns. The three requests matched the batcher from `dc2080a`, with 245 physical cells and 181 predicted base credits. For the overlapping directed cell the loopback server first returned a confirmed no-route and then 67 seconds. A second run reversed the replies. Both logical legs retained the first observation and the same timestamp in each run. Save and reload preserved 16 assignments and 1,800 total seconds in each case. ISSUE-131 remains closed.

An offline differential check compared P0 with the original batcher on 1,500 deterministic rosters with mixed ID hits, co-located endpoints and varied roster sizes up to 20 drivers and 50 passengers. Given the same baseline input, the complete batches matched in every case. Every remaining miss had an output index for the correct directed cell. The selected price stayed within the original batcher's prediction on these inputs.

**ISSUE-132.** A separate service probe on real PostgreSQL found a difference in the input passed to P0 across requests. Workspace reuse was disabled and every completed loopback cell returned 120 seconds. To reproduce:

1. Publish a preview for 12 drivers and 12 passengers at distinct locations. Set six drivers to zero seats, add pickup X, and start a preview. Let its six driver-to-X cells settle, then hold the venue reply.
2. Reselect X at identical coordinates under a fresh location ID. Restore the six drivers' seats, add two drivers and 11 other pickups. The previous published evidence and the six settled observations at X's old ID are the only provider evidence available.
3. For the control, change one driver's capacity to two and start the final preview. For the overlapping case, first start a preview after the reselection. Hold its first matrix reply, then make the same capacity change and start the final preview. Each superseded caller returned 409 STALE_VERSION. The intermediate caller received zero new cells.

| Final successful dispatch only | Rectangles received on loopback | Predicted base credits | Passengers matched |
|---|---|---:|---:|
| Direct handoff | 12×12, 2×24, 14×1 | 182 | 15 |
| Handoff through the stalled intermediate preview | 6×11, 6×12, 2×24, 14×1 | 200 | 15 |

Independently applying the design-pivot batcher to the final ID misses produced 182 in both runs. The six settled legs reference X's old ID. The intermediate caller copies them to the new ID by coordinates and passes those copies through its settled map. The final caller adds every retained key from that map to `baselineKnown`, so the 12-driver pickup rectangle splits. Its telemetry selected P1 at 200. Keep the coordinate copies available for matching while carrying enough information through successive handoffs to price P0 from genuine ID hits. [Handoff merge](../src/trips/preview.ts) · [Matrix planner](../src/routing/matrix.ts)

Independent verification passed all 338 PostgreSQL tests, lint and typecheck. The production build, 51 Chromium workflows, unit, matching and setup totals above belong to the implementation run. This review made zero live provider requests.

### REUSE-1.3 handoff credit baseline correction

The student asked Codex to address ISSUE-132 on the working diff over `ff38a40` and keep REUSE-1.3 open. The work covers the direct and overlapping handoff schedules and the eligibility of coordinate copies when pricing the pre-reuse baseline. Independent signoff is pending.

The regression recreates the reported seat edits and pickup reselection on PostgreSQL with workspace reuse disabled. The first superseded preview settles six pickup observations and stalls on the venue response. The intermediate preview, when present, stalls before receiving any matrix results. Before the fix, the direct schedule passed at 182 credits and the intermediate schedule reproduced 200. After the fix, both final previews sent 12×12, 2×24 and 14×1, totaling 182 predicted base credits and 206 physical cells. Both kept all six coordinate copies for matching and saved and reloaded 15 riders at 1,800 total seconds. Superseded callers returned 409.

Coordinate copies are marked in memory so successive handoff maps preserve the distinction from direct ID observations. The v2 evidence format is unchanged. `npm run test:concurrency -- geoapify -t 'SC-04|ISSUE-123'` passed all eight selected cases, including ISSUE-131 and the earlier shared-venue regression. Lint, typecheck, 471 unit tests, 71 matching tests and two setup checks passed. Verification used the designated test database and zero live Geoapify requests. [Regression](../tests/concurrency/geoapify.integration.test.ts) · [Copy eligibility](../src/trips/travel-times.ts)

The full `npm run test:concurrency` run passed all 340 PostgreSQL tests. `npm run test:e2e` built the production app and passed all 51 Chromium workflows on the designated test database.

### Independent signoff on the ISSUE-132 correction

Reviewed the REUSE-1.3 working diff over `ff38a40`. The Geoapify suite passed all 86 cases on the designated PostgreSQL test database. Both submitted ISSUE-132 schedules dispatched 12×12, 2×24 and 14×1, totaling 182 predicted base credits, and saved and reloaded 15 riders at 1,800 seconds. Lint and typecheck passed. The full 340-test PostgreSQL run, production build and 51 Chromium workflows above are from the implementation run.

Two additional temporary variants of the [handoff regression](../tests/concurrency/geoapify.integration.test.ts) gave the original six driver-to-pickup observations a duration of 60 seconds and every subsequent provider cell 120 seconds. One used the direct handoff. The other stalled two successive intermediate previews before their first replies, changing the first driver's capacity to three between those previews and to two for the final preview. Both dispatched the same 182-credit rectangles and reloaded 15 riders at 1,740 seconds. Each superseded caller returned 409. The lower saved cost distinguishes a retained observation from its 120-second refetch. The checked-in ISSUE-132 cases use uniform durations, so they verify the request shapes and reuse counts directly. Using distinct durations there would also retain this value-precedence check. All routing ran on loopback with zero live requests.

REUSE-1.3 passed independent technical review. The next checkpoint is REUSE-1.4. Student course inspection remains pending.

### REUSE-1.4 publication, compatibility and display

The student asked Codex to proceed from REUSE-1.3 at `4602d0e`. This episode covers versioned estimate evidence, legacy save and replay, owner-scoped preview and dashboard details, the integrated routing measurements and regression checks. Student review is pending.

- SC-02 exercises the owner, another workspace and a request without a cookie through the preview POST and dashboard GET routes. It checks the original workspace-backed preview, the next roster version after those observations become trip evidence, stored winners and saved plans. Deleting the workspace clears ownership while keeping the preview, assignments, detours and attribution readable. The upgrade case also checks ownerless preview and dashboard responses.
- SC-03 imports four fictional rows emitted by the archived `4602d0e` publisher into a pre-workspace schema. After migration it publishes and rereads a current preview beside the pending version-2 row with routing off. Saving the version-2 row records its original identifier, same-key replay returns its receipt, and reload preserves one assignment at 230 seconds. A separate PostgreSQL case changes one required origin from `trip` to `store` and verifies Save fails without publishing a plan. Existing policy-upgrade checks cover `ALGORITHM_CHANGED`.
- SC-16 sends a 1×1 and a 2×1 matrix to the counting provider for two riders at one pickup. The summary records five fetched logical legs and three predicted base credits. Commit and reload preserve both riders and the 462-second total.
- Version 3 records origins on dormant retained legs as well as required legs. Only required legs contribute to the summary. A later preview treats a published provider observation as `trip`, and observations handed off before publication keep their original origin. The browser displays the owner summary above the assignments. Dashboard and stored-hit reads omit the private evidence column.

The full concurrency suite passed 344 PostgreSQL tests. A final focused rerun passed all 11 selected SC-02, SC-03, SC-04 and SC-16 cases after sharing the pricing function between planning and summary validation. The database guard, two setup checks, 477 unit tests, 71 matching tests, lint and typecheck passed. The test database was initially stopped. Starting its existing Compose service restored connectivity. All routing verification used fictional settings and zero live Geoapify requests. The first Chromium run passed 50 workflows and failed the new visitor attribution assertion because its capitalization differed from the rendered source label. After correcting the assertion, the production build and all 51 Chromium workflows passed. Implementation verification is complete. Independent checkpoint review is pending.

**Integrated SC-13 routing measurements.** Node 24.22.3, local PostgreSQL, counting loopback provider, 10 warmups and 100 timed previews per roster. Each fresh preview has venue-leg store hits and driver-to-pickup misses. The test verifies the logical counts and persisted pair count on every iteration. The read includes query and mapping of results. Pricing includes forming and comparing all three plans and indexing the selected rectangles. The optional write includes checkout, generation and ownership checks, upsert, cleanup and commit. All timings below are p95 in milliseconds. The place-list measurement belongs to REUSE-2.

| Drivers × pickups | Store read | Matrix pricing | Optional write |
|---|---:|---:|---:|
| 2 × 5 | 1.36 | 0.14 | 17.02 |
| 20 × 50 | 4.65 | 4.02 | 31.05 |

[Route and corruption checks](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/travel-times.integration.test.ts) · [Upgrade check](../tests/concurrency/address-reset-upgrade.integration.test.ts) · [Archived fixture](../tests/concurrency/helpers/legacy-address-preview.json) · [Loopback routing checks](../tests/concurrency/geoapify.integration.test.ts)

### Independent review of REUSE-1.4

Reviewed the working diff over `4602d0e`. On Node 24 the 11 selected SC-02, SC-03, SC-04 and SC-16 PostgreSQL tests passed on the designated database with fixture or loopback routing. The sandbox initially denied the database connection. Typecheck and all 205 address-field-poison cases also passed. The full suites above belong to the implementation run.

- ISSUE-133. A direct run of the production trip reducer accepted an owner preview at version 4, then a redacted dashboard at version 4. The resulting snapshot had a null estimate while the preview still held 11 predicted base credits. The page renders that retained estimate after its polling refresh. Verify session loss in an already-open tab and a delayed owner preview arriving after the refresh.
- ISSUE-134. Code inspection found that the preview response copies its attribution from the venue location. A Geoapify place can name just its upstream address source there. The web page separately renders Geoapify, OpenStreetMap and the active location credits. Check the API response using distinct venue and pickup sources.
- ISSUE-135. The upgrade test removes migrations 006 and 007 but leaves 008 and 009 applied. Its archived participant rows include the post-009 history fields. The passing Save and replay exercise a real v2 payload, while the pre-workspace migration check still needs a database at migration 005 with 006 through 009 applied in order.

Independent signoff remains open. Student inspection is pending.

### REUSE-1.4 corrections for ISSUE-133–135

The student asked Codex to fix same-tab estimate redaction, preview attribution and the migration-005 upgrade check on the REUSE-1.4 working diff over `4602d0e`. Student review is pending.

- ISSUE-133. Address dashboards report estimate visibility for the current session even with an open trip. The reducer strips estimates when access is lost without clearing the same-version public plan. It advances the preview generation on loss, causing the page to abort pending requests and the reducer to reject late replies even if access returns. A preview received without verified dashboard access is also stripped. [Reducer regression](../tests/unit/reducer.test.ts) · [Open-tab workflow](../tests/e2e/address.spec.ts)
- ISSUE-134. Fresh previews and stored winners return Geoapify, OpenStreetMap and all distinct active address-source credits. The API reads only the attribution labels from participant locations. The browser shares the credit rules and renders the provider links. The loopback test uses distinct venue, driver and pickup sources and compares owner and visitor responses. [Preview response check](../tests/concurrency/geoapify.integration.test.ts)
- ISSUE-135. The SC-02/03 test starts with migration records 001–005 and drops the later workspace tables, location-history table and participant history fields before loading the archived version-2 rows. The fixture is projected onto migration-005 columns. The normal migrator applies 006–009, creates the participant history baselines and preserves the legacy preview for Save and same-key replay. The test also checks the current stored winner and reloaded saved dashboard. [Upgrade check](../tests/concurrency/address-reset-upgrade.integration.test.ts)

The correction diff passed all 345 PostgreSQL concurrency tests and all 52 Chromium workflows on the designated test database. Chromium ran a fresh production build, and the open-tab regression passed with the same trip version before and after session loss. All 479 unit tests, the final 18-case reducer rerun, 71 matching tests, two setup checks, lint, typecheck and `git diff --check` passed. Routing used fixtures and the counting loopback provider with zero live Geoapify requests. Independent correction signoff remains pending.

### Independent signoff on the REUSE-1.4 corrections

Reviewed the uncommitted corrections over `4602d0e`. The 12 selected SC-02, SC-03, SC-04, SC-16 and ISSUE-134 PostgreSQL cases passed. The mixed-source case checked the fresh owner response and cached visitor response. The upgrade case applied migrations 006 through 009 from 005, checked both participant history baselines and reloaded the saved legacy plan with one rider at 230 seconds after receipt replay.

Three Chromium workflows passed against a fresh production build in an isolated copy. L-03 exercised Save and reload and visitor display. L-18 verified the provider links and source credit. The ISSUE-133 case removed the cookie in an open tab, observed redaction at the same roster version and delivered a delayed owner response after access loss. All 479 unit tests, lint and typecheck also passed independently. The full 345 PostgreSQL and 52 Chromium results belong to the implementation run. All routing in this review used fictional data and fixture or loopback providers.

A separate direct check of `addressAttribution` with the source label `© OpenStreetMap contributors` produced the same credit twice. ISSUE-136 tracks this display defect. All required credits were present. ISSUE-133–135 and REUSE-1.4 pass independent technical review. REUSE-2 is next and student inspection remains pending.

### REUSE-2 organizer saved places

The student asked Codex to proceed from committed REUSE-1.4 (`4a42885`). The episode covers post-commit organizer attachments, scoped list, select and delete routes, strict picker matching, PostgreSQL and browser verification, and the integrated list measurement. Student review is pending.

- SC-08 verified that a post-commit attachment carrying the old generation is discarded after reset, even when presented with a current replacement trip and owner. A test holding an exclusive lock on `saved_places` verified that the bounded optional write leaves the trip and same-key receipt readable.
- SC-09 verified venue scope before trip creation, participant lists restricted to an owned address trip, generic rejections for foreign selection/deletion, no saved-place metadata from invite attachment, and no list for an invite ID. The 500-row cap and least-recently-used eviction were checked against PostgreSQL.
- SC-11 verified that a fresh selection attaches through the ordinary verifier under the correct purpose/scope. Unit regressions exercised house numbers, complete street and direction, qualifiers, ambiguous input and exact numeric and nonnumeric venue names.
- SC-13 measured a 500-row venue list through the actual service, including session lookup, read transaction and parsing. On Node 24.22.3 with local PostgreSQL, 10 warmups and 100 serial samples produced 11.30 ms p95 in the full run. This excludes browser, network serialization and contention.

All 349 PostgreSQL concurrency tests, 483 unit tests, 71 matching tests, two setup checks, lint and typecheck passed. [PostgreSQL cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts) · [Strict matching cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/unit/saved-place-match.test.ts)

Chromium verified the actual post-response write, selection of a saved venue before creating a second trip, reuse of the first trip's pickup in the second trip, a provider-search override and deletion. The venue and pickup reuse caused zero autocomplete dispatches. The first run reproduced ISSUE-137 when pointer focus closed the suggestions and moved the override button before click. Keeping the results open while focus moves inside the picker fixed the override. A production build also caught missing picker prop declarations during the ownership wiring. The declarations were corrected before the production build and all 53 Chromium workflows passed. Verification made zero live Geoapify requests. Independent REUSE-2 review and student inspection remain pending. [Browser case](../tests/e2e/address.spec.ts)

### Independent review of REUSE-2

Reviewed the working diff over `4a42885`. All four saved-place PostgreSQL cases and both saved-place matching unit cases passed, as did typecheck. The 500-row service measurement returned 11.60 ms p95 across 100 timed samples after 10 warmups. The submitted SC-11 Chromium workflow passed on an isolated production build. The full 349 PostgreSQL and 53 Chromium counts above belong to the implementation run. Verification used fictional data and made zero live Geoapify requests.

- ISSUE-138. An additional Chromium workflow opened an address draft in workspace A with BroadcastChannel unavailable, then recovered B in a second tab. Before any workspace-change confirmation appeared in A’s draft, the venue picker displayed B’s saved venue and its Delete button. Clicking it removed the row, verified from an independent B session. Bind venue list, selection and deletion to the workspace displayed in the draft and invalidate stale picker results when the workspace changes.
- ISSUE-139. A temporary PostgreSQL trigger recorded `current_setting('lock_timeout')` during the optional saved-place INSERT. It read 188 ms. The deadline-aware client rewrites the timeout before every statement, overriding the saved-place transaction’s 50 ms setting. Verify the effective cap at a blocking statement.
- ISSUE-140. A direct comparison with the fixture provider used the saved Event Hall at 100 Fixture Plaza. For `100 Fixture Plaza Apt 4B Fixtureville TX` the saved matcher found zero strict matches and the provider returned Event Hall. Inserting a comma after 4B produced one strict match. Apply the existing trailing-unit handling after separating the inline locality and retain a mismatching-locality control.
- ISSUE-141. In a temporary key directory, moved the fixture signing file and cleared the process cache with an address trip and saved venue present. Selecting that venue created the replacement key. An outstanding venue token then returned 422 and the warning sink recorded zero messages across both operations. Saved selection discards the loader’s creation flag. Reuse the existing best-effort replacement warning on this signing path.

Independent signoff remains open pending corrections. Student inspection and the separate guest setting decision remain pending.

### REUSE-2 corrections for ISSUE-138–141

The student asked Codex to correct venue workspace binding, optional lock timeouts, inline apartment matching and signing-key replacement warnings on the REUSE-2 working diff over `4a42885`. Student review is pending.

- ISSUE-138. Venue list, selection and deletion validate the expected workspace carried by the draft against the session in the same transaction that touches saved places. Participant deletion now checks the same owned-trip scope as listing and selection. A workspace mismatch clears the picker and triggers the existing confirmation flow. PostgreSQL verifies refusal of all three stale actions even with valid credentials for the target workspace. [Service cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts) · [Cross-tab workflow](../tests/e2e/address.spec.ts)
- ISSUE-139. The optional write passes its cap to the transaction helper, which applies the smaller of 50 ms and the remaining deadline to every work statement and COMMIT. A PostgreSQL trigger reads the effective setting at INSERT. The lock-contention case still preserves the trip and its receipt. [Timeout and contention cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts)
- ISSUE-140. Saved matching applies the existing unit parser after separating inline locality. The unit test compares the inline and comma-delimited queries with fixture search and rejects the wrong city. Chromium uses the inline query to choose the venue. [Matcher regressions](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/unit/saved-place-match.test.ts)
- ISSUE-141. Saved selection checks whether the loader created a key and calls the existing best-effort warning. PostgreSQL verification sets aside the isolated test key, selects a saved venue, observes one warning, rejects the outstanding token with 422 and successfully attaches the new token. [Key replacement case](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts)

The focused suite passed all seven PostgreSQL cases. Its 500-row list probe measured 13.02 ms p95 with 100 timed reads. The initial focused Chromium run passed saved venue and pickup reuse. The cross-tab assertion tried to read the response body after the picker aborted its obsolete fetch. The revised assertion checks the 409 and the expected workspace on the request, then checks the confirmation, controls and saved row independently.

The corrected production build and all 54 Chromium workflows passed. The cross-tab case observed the 409 for the original workspace, confirmed that the second workspace’s venue survived, and displayed it only after confirmation. The full PostgreSQL suite passed all 352 cases. Its 500-row list run measured 17.44 ms p95. All 484 unit tests, 71 matching tests, two setup checks, lint, typecheck and `git diff --check` passed. Verification used zero live Geoapify requests. Independent correction signoff and the ISSUE-112 owner decision remain pending.

### Independent review of the REUSE-2 corrections

Reviewed the uncommitted diff over `4a42885`. All seven submitted saved-place PostgreSQL cases passed, including stale-workspace refusal for list, selection and deletion, the effective lock timeout at INSERT, and the warning after fixture key replacement. The 500-row list measured 12.10 ms p95 across 100 timed reads. The SC-11 and ISSUE-138 Chromium workflows passed against an isolated production build. All 484 unit tests, lint and typecheck passed independently. The full 352 PostgreSQL and 54 Chromium results above belong to the implementation run.

Two additional service probes in the isolated copy used the designated PostgreSQL test database and fictional venues.

- ISSUE-142. Saved Event Hall, committed a second attachment of the same venue and held its post-response work. Deleted the original saved entry and observed an empty list. Running the earlier attachment’s callback then restored Event Hall under a new saved-place ID. Verify that an acknowledged deletion survives callbacks for earlier attachments and that a subsequent deliberate attachment can save the venue again.
- ISSUE-141. Held an exclusive lock on the trips table. Saved venue selection succeeded under that lock with the existing key. After moving the isolated signing file and clearing the process key cache, selection returned `DATABASE_BUSY` when the optional warning query timed out. An immediate retry succeeded with the same lock still held. The bounded client queues recovery on the already rejected query promise, so the warning helper cannot execute its rollback to the savepoint. Keep the diagnostic independent of successful token issuance.

ISSUE-138–140 pass independent review. ISSUE-141 is reopened and ISSUE-142 is open. REUSE-2 remains in correction. The review made zero live Geoapify requests. Independent student inspection and the guest-setting decision remain pending.

### REUSE-2 corrections for deletion and key warnings

The student asked Codex to fix ISSUE-142 and reopened ISSUE-141 on the REUSE-2 working diff over `4a42885`. The work covers deletion ordering against pending attachments and isolation of the optional warning. Student review is pending.

- ISSUE-142. Migration 010 stores a hash and the delete statement’s PostgreSQL snapshot under the workspace lock. The optional write carries the top-level transaction ID from the acknowledged attachment and skips it when the deletion snapshot could see that transaction. PostgreSQL kept the list empty after a delayed callback and after a second deletion. A later deliberate attachment saved the place again. A barrier also held an in-progress participant attachment before commit while deletion completed, then verified it could save when it committed. The reset test verified deletion-record removal. [Deletion and reset cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts)
- ISSUE-141. The key warning runs after the main selection commits, on a separate read-only transaction capped at 75 ms. With an exclusive lock held on the trips table, a saved venue selected successfully before and immediately after key replacement. The ordinary unlocked replacement case still emitted the warning once and rejected the old token. [Key warning cases](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts)

The first focused run passed all 28 saved-place and migration cases. The final five selected PostgreSQL regressions passed after adding the overlapping-commit and reset assertions.

The corrected diff passed all 355 PostgreSQL tests, the production build, all 54 Chromium workflows, 484 unit tests, 71 matching tests, two setup checks, lint, typecheck and `git diff --check`. Verification used the designated test database and zero live Geoapify requests. Independent correction signoff remains pending.

### Independent review of deletion ordering and key warnings

Reviewed the working diff over `4a42885` on November 28. All 29 submitted saved-place and upgrade PostgreSQL cases passed. The first saved venue selection after key loss succeeded while an exclusive trips-table lock remained held. The unlocked case emitted exactly one warning, rejected the outstanding token and attached the replacement token. ISSUE-141 passes independent review.

An additional deterministic PostgreSQL case paused participant-place deletion after the deletion record was written and before COMMIT. A second passenger attachment to the same pickup returned 201 while deletion was paused. An independent list still returned the original saved place. After allowing deletion to commit, the next list was empty. Running the second attachment’s delayed callback restored the pickup with the same label and a new saved-place ID. No later attachment occurred. The delete statement’s snapshot had already been taken before the second attachment committed. This reproduces a remaining gap between the statement ordering in section 13.9 and the claimed commit ordering. ISSUE-142 is reopened. Retain both existing controls for fully ordered commits and add this overlapping case to the correction checks.

All 484 unit tests, lint and typecheck passed on the submitted source. An initial browser build in the diagnostic copy failed typechecking with the temporary probe present. After restoring the submitted test file, the production build and both targeted Chromium workflows (SC-11 and ISSUE-138) passed. The full 355 PostgreSQL and 54 Chromium results belong to the implementation run. The review used the designated test database, fictional data and zero live Geoapify requests. REUSE-2 remains in correction. Student inspection and the REUSE-3 guest-setting decision remain pending.

### REUSE-2 correction for overlapping deletion and attachment commits

The student asked Codex to correct the remaining ISSUE-142 race on the REUSE-2 working diff over `4a42885`. The bounded work covers same-place commit ordering and PostgreSQL verification in both orders. ISSUE-141 has passed independent review. Student review is pending.

The original gap came from a participant attachment committing after the delete statement took its snapshot and before deletion committed. A shared advisory lock now protects the attachment’s keyed COMMIT for the workspace and exact saved-place identity. Deletion holds the corresponding exclusive lock and takes its snapshot in a subsequent statement. The optional write also rechecks the attachment’s original workspace before proceeding.

The new PostgreSQL cases pause either operation after it owns the lock and verify the second backend is waiting on that advisory lock using `pg_locks` and `pg_blocking_pids`. When deletion commits first, the attachment then commits and its callback saves the place. When attachment commits first, deletion then commits and the delayed callback leaves the list empty. All 31 focused saved-place and migration cases passed, including the prior sequential, reset and warning cases. Lint, typecheck and `git diff --check` passed. [Race and migration tests](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/saved-places.integration.test.ts)

All 357 PostgreSQL tests, the production build, 54 Chromium workflows, 484 unit tests, 71 matching tests and two setup checks passed. Verification used the designated test database and zero live Geoapify requests. Independent ISSUE-142 correction signoff remains pending.

## Independent review of the ISSUE-142 commit-order correction

Reviewed the working diff over `4a42885`. The attachment holds a shared transaction lock through commit. Deletion takes the exclusive lock for the same workspace and place before capturing the deletion snapshot in a subsequent statement. The saved-place and upgrade suites passed all 31 PostgreSQL tests. Two additional cases in a temporary copy exercised the same pickup across two trips in one workspace using a passenger pickup and a driver start. Both commit orders passed. The delayed callback left the list empty when deletion committed last and saved the place when the attachment committed last.

All 484 unit tests, lint and typecheck passed independently. The full PostgreSQL suite, production build and Chromium results are recorded in the implementation run above. The review used fixture data and zero live Geoapify requests. ISSUE-142 and REUSE-2 pass independent technical review. Student inspection and the ISSUE-112 guest-setting decision remain pending.

### Trip-only live reuse decision

The owner accepted the cold cost of recreating an identical trip provided organizers can reopen the original trip. The live scope keeps attached addresses and driving estimates for rematching that trip under the existing retention policy. The owner’s decision supports deferring cross-trip guest passes and live workspace retention. The previously proposed 180-day guest pass setting remains undecided. Existing fixture reuse remains available. This exchange did not authorize automatic trip deletion or change application code. The next verification is reopening the original organizer URL and rematching after a roster change with retained evidence. [Live reuse scope](ARCHITECTURE-v2.md#1310-guest-place-pass)

### Guest address opt-in decision

The owner approved adding cross-trip remembering for guests who opt in. The checkbox defaults off. The existing live driving-time decision stays trip-scoped. The owner also approved the 180-day inactivity limit. The design uses a server timestamp initialized when registration saves a pass and refreshed on successful explicit reuse. Expiry is checked before renewal and cleanup deletes expired rows later. These decisions update the design and workplan. REUSE-3 implementation and verification are pending.

A successful use of a remembered pickup avoids its autocomplete dispatches. REUSE-0 measured one dispatch with uninterrupted typing and three with two pauses, giving an illustrative saving of 25–75 credits with 25 returning pickups or 50–150 with 50. A newly created maximum-size trip may still require 570 base routing credits on its first preview. [Search measurements](#reuse-0-measurement-checkpoint) · [Guest pass design](ARCHITECTURE-v2.md#1310-guest-place-pass)

### REUSE-3 opt-in guest pickup passes

The student asked Codex to implement REUSE-3 from committed REUSE-2 (`5d10360`). The work covers opt-in passenger pickup registration, expiry and reuse, same-key recovery, replacement and offline Forget. Student review is pending.

**Implementation.** An address invite passenger can opt in to remembering the pickup in their browser. Registration persists the hash and the validated pickup snapshot under a short optional savepoint before writing the receipt. A lost reply replays the same result. Use issues a fresh invite-scoped token and credits the source. The server renews only a usable pass. Forget queues an idempotent delete locally and a confirmed replacement retires the old pass. Migration 011 indexes expiry cleanup. [Contract](ARCHITECTURE-v2.md#1310-guest-place-pass)

**Regression coverage.** The PostgreSQL suite drives the actual registration transaction, the use/forget handler, and cleanup. It locks the pass table to exercise the optional rollback and verifies replay, token scope, time renewal, expiry and generic missing responses. A synthetic secret is checked against persisted receipts and captured Next fetch spans, metrics and request logs. Chromium exercises the lost registration reply, two invites, replacement, Leave and the offline Forget retry. The existing address workflow now reopens the saved trip and rematches after a detour-limit edit. [PostgreSQL cases](../tests/concurrency/guest-passes.integration.test.ts) · [Chromium workflows](../tests/e2e/address.spec.ts)

**Verification on the working diff over `5d10360`.** Node 24 passed lint, typecheck, setup 2/2, matching 71/71, unit 485/485, database 1/1 and concurrency 361/361. The migration checks cover an empty install through 011 and upgrading a pre-workspace trip with its pending v2 preview. Documentation links and `git diff --check` passed.

**Browser results.** The production build passed. The full Chromium run passed all 54 existing workflows. The new test initially hit an ambiguous alert locator and, after that correction, Chromium dropped the response body during the registration history update. The final test checks the completion status and directly confirms the old secret is unusable. The focused rerun passed both SC-12 and the original-trip rematch. It observed zero autocomplete requests for the remembered pickup on the second invite, removal of the replaced and forgotten passes, and reuse of all three driving estimates with zero new fetches after the detour edit. Verification used fictional fixtures and local stubs with zero live Geoapify requests. Independent review remains pending.

### Independent review of REUSE-3

Reviewed the uncommitted guest-pass implementation over `5d10360`. The 23 targeted PostgreSQL guest-pass and upgrade checks, 485 unit tests, lint, typecheck, production build and existing SC-12 Chromium workflow passed independently. A temporary Chromium case used a separate guest profile, fictional data and the designated test database to check three additional outcomes. No live Geoapify requests ran.

- **ISSUE-143.** After advancing the browser clock and aging the server row to 181 days of inactivity, opening the invite still displayed Pickup Alpha. Clicking Use removed it after the server rejected the expired pass. The local record contains the label and secret without expiry metadata.
- **ISSUE-144.** With a fresh pass row marked as belonging to the other provider, clicking Use on the fixture invite removed the browser entry. PostgreSQL still contained the pass. The provider filter and missing-pass branch share a 404, which the browser interprets as permanent invalidation.
- **ISSUE-145.** Forced a quota error on the local saved-pass write while session storage remained available. Registration succeeded and displayed the storage-failure notice. The server retained the fresh fixture pass. Local storage was empty and the registration's pending record had been cleared, leaving no secret available to Forget it.

Technical signoff remains pending on ISSUE-143–145. Student inspection remains pending.

### REUSE-3 expiry, provider mismatch and failed browser save corrections

The student asked Codex to correct ISSUE-143–145 on the uncommitted REUSE-3 diff over `5d10360`. The baseline browser store, pass service and join form blobs were `239edf1f4c0e`, `f5d6efbbc05cf` and `d7c7802bea99`. The work covers locally enforced expiry, recoverable provider mismatch and deletion of passes that fail browser installation. Independent review is pending.

- **ISSUE-143.** Registration and successful Use return the server expiry derived from the stored activity timestamp. Same-key replay returns the original registration expiry. The browser checks expiry before rendering and rechecks at the deadline, on focus and on return to the page. A legacy entry can be explicitly used or forgotten with its label hidden until the server confirms it.
- **ISSUE-144.** The pass endpoint returns a specific 409 for a fresh pass from another provider and leaves its activity timestamp untouched. The browser keeps its copy. An expired pass still gets the generic 404. The PostgreSQL and Chromium checks verified compatible reuse and Forget after a mismatch with fixture data.
- **ISSUE-145.** If browser installation fails after registration, the browser transfers the secret to the Forget queue before clearing the registration slot. It can use session storage if local storage is unavailable. When both writes fail it attempts direct deletion and retains the original slot if deletion cannot be confirmed. Chromium forced a local storage failure and dropped the first Forget request. Registration completed, reload retried deletion from the separate session queue, and the old secret returned 404.

**Focused verification.** The 24 PostgreSQL guest-pass and upgrade checks, four Chromium workflows including SC-12, 485 unit tests, lint, typecheck and the production build passed. No live Geoapify requests were used. [PostgreSQL cases](../tests/concurrency/guest-passes.integration.test.ts) · [Chromium cases](../tests/e2e/address.spec.ts) · [Contract](ARCHITECTURE-v2.md#1310-guest-place-pass)

**Correction diff.** The updated pass service, browser store and Join form blobs are `b68b6bdf5436`, `de80ba386dbf` and `b1d32ee5dab4`. The full production Chromium run passed all 58 workflows, including automatic expiry in an open invite and label suppression for a legacy entry. PostgreSQL concurrency 362/362, database 1/1, matching 71/71 and setup 2/2 passed. Documentation links and `git diff --check` passed.

### Independent review of the REUSE-3 corrections

Reviewed the uncommitted corrections over `5d10360`. All 24 guest-pass and migration PostgreSQL tests, 485 unit tests, lint, typecheck, production build, SC-12 and the three submitted correction workflows passed independently. The original ISSUE-143–145 cases pass. Three temporary Chromium cases reproduced additional defects using fictional data and zero live Geoapify requests.

- **ISSUE-146.** The first tab lost its registration response for Alpha. A second tab in the same profile successfully saved Bravo. With the first tab’s clock set to Alpha’s receipt expiry, retrying the original registration sent a successful Forget for Bravo. A direct Use of Bravo then returned 404. The registration receipt can complete without replacing a later choice. The two-tab probe initially used a Playwright single-page context and passed after switching to an explicitly shared browser context.
- **ISSUE-147.** Rejected the local-storage write for the Forget queue while leaving session storage and the server available. Clicking Forget left the pickup label visible and dispatched zero deletion requests. The explicit Forget action needs a fallback that preserves the deletion credential and clears the visible label.
- **ISSUE-148.** Refused pass installation and both queue writes, let direct deletion commit and dropped its response. Reloading restored browser storage. Retrying the original registration installed the secret from the old receipt. The next invite offered the deleted pickup by name and Use returned the unavailable message. Preserve the cleanup decision across retries and finish the idempotent deletion.

REUSE-3 technical signoff remains pending on ISSUE-146–148. Student inspection is pending.

### REUSE-3 registration replay and Forget corrections

The student asked Codex to correct ISSUE-146–148 on the uncommitted REUSE-3 diff over `5d10360`. The baseline Join form, browser store and pending-operation type blobs are `b1d32ee5dab4`, `de80ba386dbf` and `fca93a8ead8c`. The bounded work covers protecting a newer pickup during receipt recovery, explicit Forget when its local queue write fails, and resuming cleanup after a lost deletion acknowledgement. Independent review is pending.

- **ISSUE-146.** Pending registration captures the pickup held in browser storage when the guest submits. Receipt recovery checks that choice and the server expiry before installation. Web Locks serialize the comparison and storage update across supporting tabs. Chromium held back Alpha's registration reply, then saved Bravo in a second tab. Both before expiry and at the expiry boundary, receipt recovery completed the first registration, sent Forget for Alpha only, and left Bravo usable.
- **ISSUE-147.** Explicit Forget stores the deletion credential in the session queue if the local queue write fails. Chromium rejected that write and disconnected the first delete, then verified the address was hidden immediately and reload deleted the row using the session queue.
- **ISSUE-148.** The browser persists the cleanup decision alongside the registration key before sending a deletion. Chromium blocked installation and both queues, committed the direct delete and dropped its reply. Reload restored the pending cleanup decision. Same-key receipt recovery retried deletion and completed registration without showing the deleted pickup.

The focused production Chromium run passed 8/8. The full production Chromium run passed 62/62, including the original-trip rematch and all invite and leave workflows. The 24 targeted PostgreSQL checks, 485 unit tests, production build, lint, typecheck, documentation links and `git diff --check` passed. Verification used zero live Geoapify requests. The corrected Join form, browser store and pending-operation type blobs are `b8d755082e43`, `a5b6848c1a9e` and `904050649400`. [Chromium cases](../tests/e2e/address.spec.ts) · [Contract](ARCHITECTURE-v2.md#1310-guest-place-pass)

### Independent review of guest registration replay and Forget

The submitted ISSUE-146–148 cases passed independently on the working diff over `5d10360`. Chromium passed all eight focused guest workflows, including replay before and at expiry, session-storage fallback, and cleanup after a lost delete reply. The 24 targeted PostgreSQL checks, 485 unit tests, lint, typecheck and production build passed. Verification used fictional fixtures and zero live Geoapify requests.

Two temporary Chromium cases reproduced ISSUE-149. With no saved pickup, a guest registered Alpha and lost the receipt response. Opening the invite in a second tab with a copy of the pending session let that tab recover the registration and Forget Alpha. The server acknowledged deletion and local storage was empty. Retrying in the original tab made Alpha’s label visible again. Use then reported the pickup unavailable. In the second case, the other tab independently registered Bravo and forgot it. Retrying Alpha in the original tab then restored a usable Alpha. In both cases the current and initial empty slots compare equal despite the intervening confirmed Forget. Preserve a record of that change across deletion before allowing a pending receipt to install a pass. REUSE-3 technical signoff remains pending on ISSUE-149. Student inspection remains pending.

### REUSE-3 confirmed Forget revision correction

The student asked Codex to correct ISSUE-149 on the uncommitted REUSE-3 diff over `5d10360`. The baseline browser store, Join form and pending-operation type blobs are `a5b6848c1a9e`, `b8d755082e43` and `904050649400`. This episode covers both reported replays across a confirmed Forget. Independent review is pending.

A pending registration captures the profile's pickup revision. Installation checks that revision under the existing browser lock. A new save advances the revision, and Forget replaces the active pickup with a revision-only record in one storage write. Renewal preserves the current revision. Old active entries and pending receipts retain their compatibility path. Updated browser store, Join form and pending-operation type blobs are `2ed8b8e2823d`, `7df305703d29` and `24bf106091ee`.

Both Chromium cases started with a lost Alpha registration reply. One copied the pending operation to a second tab, recovered Alpha and received a Forget acknowledgement. The other registered Bravo in the second tab and confirmed its deletion while Alpha was still usable. In both cases the older tab recovered its registration, retired only its own pass, and preserved the empty revision after the queue was drained. A new registration observed that revision and saved Bravo successfully. The existing lifecycle checks verified unchanged revision on renewal and a new one on replacement. [Chromium regressions](../tests/e2e/address.spec.ts) · [Guest-pass contract](ARCHITECTURE-v2.md#1310-guest-place-pass)

The focused production run passed all ten guest-pass Chromium cases. The full production Chromium suite passed 64/64, including the existing invite, Leave and original-trip rematch workflows. The 24 targeted PostgreSQL checks, 485 unit tests, lint, typecheck, production build, documentation links and `git diff --check` passed. Verification used zero live Geoapify requests.

### Independent signoff on ISSUE-149

Reviewed the REUSE-3 working diff over `5d10360`. Both two-tab ISSUE-149 regressions passed. After confirmed Forget, replay completed registration, preserved the revision-only slot and left the forgotten pass unusable. A fresh registration subsequently saved another pickup.

A temporary Chromium case also exercised a legacy pickup without a revision and a pending operation with the earlier `previousSecret` field. Chromium copied the pending session into a newly opened tab. That tab recovered and forgot the pickup. After reload, the original tab recovered its private registration link, preserved the exact empty-slot revision and received 404 on use of the forgotten secret.

All ten submitted guest-pass Chromium workflows, the additional legacy case, the production build, 24 targeted PostgreSQL checks, 485 unit tests, lint and typecheck passed independently. The full 64-workflow Chromium result belongs to the implementation run. The review made zero live Geoapify requests. ISSUE-149 and REUSE-3 pass independent technical review. Student inspection remains pending.

### REUSE-4 autocomplete cache decision

The student asked Codex to proceed after committing REUSE-3 at `9ecbed8`. REUSE-4 evaluates a separate autocomplete response cache using SC-14 and the organizer and guest workflows. Independent student review is pending. The first current SC-14 rerun timed out waiting for the fictional venue option. This episode includes synchronizing the probe with the current picker’s workspace initialization.

**Decision.** Defer Component E and keep autocomplete responses transient. The SC-14 baseline counted one request per uninterrupted entry and three per entry with two pauses. Within each entry, neither pattern repeated a query. The correction pattern repeated one out of three requests. An exact-query cache could have skipped five of 35 loopback dispatches within the 15 scripted entries. This is a count for the chosen script mix. Repeated visits used the same fictional venue by design, so the probe cannot estimate actual cross-visit hit rates. [Baseline and methodology](#reuse-0-measurement-checkpoint) · [Per-trial counts](../eval/reuse-0-search.json)

**Existing savings.** In the fixture organizer workflow, reusing a saved venue and a saved pickup bypasses autocomplete on the second trip. The explicit **Search all addresses** action still dispatches a search. The opted-in guest workflow bypasses autocomplete for the remembered pickup on a second invite. These paths reuse a selected place and issue a fresh selection token. A response cache would have to account for venue bias and keep search text and suggestions under a retention policy. The scripted evidence does not establish how often exact repeats occur after the saved-place paths are used. Revisit if privacy-preserving aggregate measurements establish a material share of duplicate provider dispatches after those paths. [Browser checks](../tests/e2e/address.spec.ts) · [Guest-pass contract](ARCHITECTURE-v2.md#1310-guest-place-pass)

**Verification on the working diff over `9ecbed8`.** The first probe typed before the organizer workspace finished opening. Workspace initialization can remount the picker and clear its input. The updated harness waits for the workspace before typing. On Node 24.22.3 and Chromium 159.0.8154.6, the rerun of `node --import tsx scripts/eval-reuse-search.ts` reproduced 5, 15 and 15 loopback requests across five trials per pattern, with 0, 0 and 5 repeats within entries. The production build and both SC-11 and SC-12 workflows passed via `npm run test:e2e -- --grep 'SC-11|SC-12'`. Lint, typecheck, documentation links and `git diff --check` passed. The checks used zero live Geoapify requests. [Probe](../scripts/eval-reuse-search.ts)

### Independent review of the REUSE-4 decision

The working diff over `9ecbed8` passed independent technical review. The benchmark waits for a control that becomes enabled after the home page receives its workspace ID. The loopback rerun matched every recorded query in the 15 trials. Five uninterrupted entries produced five dispatches, five entries with pauses produced 15, and five correction entries produced 15. Each correction entry repeated its original query once. These counts support the stated conclusion for the scripted entries. The frequency of duplicate dispatches in ordinary use remains unmeasured.

Both saved-place Chromium workflows passed on the production build. The organizer reused a venue and pickup, and a guest reused a pickup on a second invite, with zero autocomplete requests for those choices. Lint and typecheck passed. The independent checks used zero live Geoapify requests. Student inspection remains pending.

### Detour rounding, dashboard host validation and attribution fixes

The student asked Codex to fix ISSUE-104, ISSUE-062 and ISSUE-136 from committed REUSE-4 (`059203a`) before further feature work. The scope includes fractional detour eligibility, stored preview compatibility, trusted-host validation on dashboard reads, and duplicate provider credits. Independent student review is pending.

- **ISSUE-104.** Round the computed difference directly. In the PostgreSQL regression the computed values are 0.49999999999999994 and 0.5 seconds. A zero-minute driver matches only the first pickup, at zero cost. The test simulates the prior evidence-3 preview with both pickups unassigned. Save rejects that old preview with `ALGORITHM_CHANGED`. Preview recalculates at the same trip version using all five stored legs and no routing fetches, then saves and reloads the corrected assignment. The stored dashboard and pre-workspace upgrade suites also check previously saved plans and the supported evidence-2 Save path.
- **ISSUE-062.** The trip snapshot checks the destination Host before invoking the trip service. The HTTP regression uses a fictional address trip with a real owner session and verifies that an untrusted Host receives a no-store 403 containing only the error envelope. Trusted loopback reads still return the correct owner and visitor views. The shared-deployment membership, access and retention requirements remain in the [address privacy contract](ARCHITECTURE-v2.md#7-privacy-and-operations).
- **ISSUE-136.** The common credit builder gives the linked built-in entry precedence over an identical upstream label. The loopback preview check verifies one OpenStreetMap credit in both fresh and stored responses and preserves the other address sources. The Chromium check verified a single linked OpenStreetMap credit in the rendered preview and in the saved estimate after reload.

**Verification.** Lint, typecheck, 485 unit tests and 71 matching tests passed. The targeted PostgreSQL run passed 228 of 229 cases, including all three fixes and the pre-workspace upgrade. The existing ISSUE-128 same-version publication test returned 429 for its second caller on that run then passed on an isolated rerun. The full targeted rerun passed 229/229. ISSUE-151 records that intermittent result. Documentation links and `git diff --check` passed. The production build and all 64 Chromium workflows passed. Verification used zero live Geoapify requests. [Rounding test](../tests/concurrency/address-reuse.integration.test.ts) · [Dashboard test](https://github.com/DL045127/SeatSync/blob/a75a9c774a9402ad0af69d5bfb4d604170d1a65d/tests/concurrency/travel-times.integration.test.ts) · [Attribution tests](../tests/concurrency/geoapify.integration.test.ts)

### Independent review of detour rounding, dashboard reads and attribution

Verified the three fixes on the working diff over `059203a`. All 195 PostgreSQL checks in the address reuse, stored-data, reset/upgrade, Geoapify and travel-time suites passed. The boundary regression admitted only the pickup below half a second, rejected the old evidence-3 preview, and saved the corrected preview using five reused legs and zero routing fetches. The trip-read regression rejected the untrusted destination before roster access. The fresh and stored previews retained distinct credits and the L-18 production Chromium workflow displayed the linked OpenStreetMap credit once after reload. ISSUE-151 did not recur in this run and remains open.

A temporary Chromium case kept the dashboard open and changed its stored preview identifier to the previous projection. Save returned `ALGORITHM_CHANGED`. The dashboard displayed “The trip changed. Review the refreshed state and resubmit.” The trip version had stayed the same. The first diagnostic expected Save to remain enabled and instead observed the correct disabled control. A corrected run confirmed that explicitly requesting Preview produced a new saveable plan and Save returned 200. ISSUE-152 tracks the misleading recovery message.

The production build, lint, typecheck, 485 unit tests and 71 matching tests passed independently. Both focused browser checks used fixture data and verification made zero live Geoapify requests. ISSUE-104, ISSUE-062 and ISSUE-136 pass their original technical checks. Student review remains pending.

### ISSUE-152 dashboard recovery for superseded previews

The student asked Codex to correct the dashboard recovery message on the uncommitted fixes over `059203a`. The scope is the receipt-backed Save rejection and the path to a fresh preview. Independent student review is pending.

A matching terminal Save receipt with `409 ALGORITHM_CHANGED` now clears the pending operation and directs the organizer to click Preview. Starting Preview clears the instruction. A stale trip version still shows the existing review-and-resubmit message.

The Chromium regression changes the identifier of an actual fixture preview in the designated test database while the dashboard remains open. The production Save endpoint returned `ALGORITHM_CHANGED` with the original operation key. The dashboard kept the same trip version, disabled Save, and enabled Preview. A new preview at that version produced a different ID and saved with a fresh operation key. All four targeted Chromium workflows passed, including the stale-version prompt and same-key receipt checks. The production build, lint, typecheck, 485 unit tests, documentation links and `git diff --check` passed. Verification made zero live Geoapify requests. [Browser regression](../tests/e2e/address.spec.ts)

### Independent review of ISSUE-152

The uncommitted dashboard fix over `059203a` passed independent technical review. Chromium verified that a receipt-backed `ALGORITHM_CHANGED` response showed the fresh-preview instruction and disabled Save. Clicking Preview cleared the instruction and produced a different preview ID at the same trip version. Save then succeeded with a new request key. The separate stale-version workflow retained its existing recovery message. Six focused Chromium workflows, the production build, 485 unit tests and lint passed independently using fixtures and zero live Geoapify requests. ISSUE-151 remains open separately. Student inspection is pending.

### Technical review of the standalone shared-pickup proposal

The student requested a technical review of `c74930f`. The model is sound under its stated assumptions. Riders at one exact pickup coordinate share the same eligible-driver set, each consumes one seat, and splits are allowed. Changing the objective to a fixed charge per used driver and stop leaves the feasible assignments and maximum coverage unchanged. For each eligible pair, the proposed binary variable is one exactly when the seat count is positive. At the proved coverage, minimizing the sum of its charges gives the stated objective. Distinct pickups reduce to the existing per-passenger objective. The four-minute combined pickup and seven-minute forced split follow from the draft’s example. [Proposal](ARCHITECTURE-v2.md#1211-standalone-proposal-for-exact-shared-pickups)

- **Solver gate.** Checkpoint 1 should use already canonical fixtures, then benchmark the intended Node worker and solver build on mixed-size stops, dense and sparse eligibility, tight capacity and near-tied costs. The distinct-stop path is a flow baseline. Measure cold startup, queueing, proof completion and cancellation, with requests for both the same trip and different trips. A 10-second server deadline covers work beyond solving, so set a solver budget that leaves time for routing and publication and state the acceptable tail latency and proof-completion rate before deciding whether to proceed. Verify that the pinned adapter exposes MIP status and a bound, and independently check integer feasibility and cost. A timed-out incumbent does not establish minimum cost. A cold live attempt can use matrix credits before proof times out, and retry can fetch those legs again if observations were lost. Preserve the existing trip-only live retention rule when evaluating that path. [Preview deadline](../src/db/deadline.ts) · [Publication and optional reuse writes](../src/trips/preview.ts) · [HiGHS options](https://ergo-code.github.io/HiGHS/dev/options/definitions/) · [HiGHS JavaScript API](https://lovasoa.github.io/highs-js/docs/)
- **Observation ownership.** The current reuse helper fills missing ID-keyed legs and leaves existing observations alone. Canonicalization must resolve disagreements before both solve phases, preserve the winning coordinate observation through withdrawal or a location change, and give legitimate local zero legs their existing precedence. Preserve directed role retention and treat conflicting equal timestamps as corruption. The existing matrix code already coalesces duplicate physical coordinates, so verify dispatch counts against the current baseline. [Coordinate reuse](../src/trips/travel-times.ts) · [Matrix batching](../src/routing/matrix.ts)
- **Save and display.** Validate a complete passenger partition and exactly one charge for each used driver and stop. A split has one charge for each car. Derive groups from the assignments and prices from frozen evidence under the versioned validator. The current result validator and dashboard sum per-passenger costs, so both need the new result semantics. An opaque stop identifier can link riders in the display without exposing raw coordinate keys. Preserve the existing legacy Save and receipt contracts. [Feasibility validator](../src/matching/validate.ts) · [Dashboard projection](../src/trips/service.ts)

The workplan puts the offline solver first, while the architecture delivery list puts coordinate integration first. Use canonical fixture inputs for the offline gate and defer coordinate evidence, persistence and UI work until the gate passes. Treat 5–10 days as a conditional estimate. Owner approval of the standalone scoring rule remains pending. The existing matching suite passed 71/71 and changed documentation links and whitespace were checked. Solver performance and proof completion remain unmeasured.

### Readiness review of the revised shared-pickup plan

The revised draft over `c74930f` is technically ready for checkpoint 1. The workplan and architecture both start with an offline worker and canonical fictional inputs. The 6/3/1-second allocation fits the existing 10-second request deadline, and the worker cap accounts for time already spent before matching. A request with no time left after reserving the final second should fail before launching a solve. The proposed two-second p95 and 99% verified optimum rate are suitable starting targets for the benchmark. They remain provisional pending owner acceptance and measurement. [Solver gate](../WORKPLAN.md#shared-pickup-solver-gate)

Record at least 100 admitted attempts per shared-stop workload family so the proof rate has the intended denominator. Report refusals, cold and warm starts, and contention alongside it. The measured pass rate describes the seeded workloads. Check worker status and a lower bound that rules out a cheaper integer solution, then validate the returned assignments and recomputed objective. Model post-dispatch timeout costs during the prototype and measure actual retries with the integrated loopback provider later.

The coordinate contract now specifies one authoritative directed observation before either solve phase and retention across withdrawal. The Save contract reprices the actual driver–stop pairs individually and includes a negative case with charges swapped at an unchanged total. Those contracts are ready to use after the offline gate passes. ISSUE-153 remains open for acceptance of the targets and pinned-worker evidence. The existing 71 matching tests passed on rerun. Changed documentation links and whitespace were checked.

### Shared-pickup checkpoint 1 offline solver

The student requested checkpoint 1 on the revised proposal over `c74930f`. Scope is the pinned worker, independent offline oracle, deadline and contention checks, seeded benchmark, and a modeled routing timeout and retry. Use the proposed targets for this run. Student review is pending.

The offline prototype runs flow first and uses the resulting maximum coverage as an equality in the fixed-charge model. Shared driver–stop edges use integer seat counts and binary stop activations. Edges that can carry only one rider use a single variable. The flow assignment seeds HiGHS. Explicit equality constraints when all seats or all riders must be used strengthened the tight-capacity model after the smoke run timed out. The worker independently checks the expanded assignment, stop charges, solver status and lower bound. The all-distinct flow path ran through the same worker for timing. [Solver](../src/matching/shared-pickup/solve.ts)

**Pinned runtime.** Node 24.22.3 and single-threaded HiGHS WebAssembly 1.16.0 (native build `f3f113d`, npm adapter `highs@1.16.0`, MIT) on an Apple M5 with 10 logical CPUs, Darwin 25.6.0 arm64. The worker uses seed 0, zero absolute and relative MIP gaps and a 1e-7 feasibility tolerance. The known optimum returned status 7, lower bound 240 and independently computed cost 240. A forced deadline after about 6 ms cancelled a cold worker. The runner allows one active worker, two queued requests and one admitted attempt per trip. The matching clock includes queueing, startup, both solve phases and reply transfer. [Adapter source](https://github.com/lovasoa/highs-js) · [Native solver source](https://github.com/ERGO-Code/HiGHS/tree/f3f113d)

| 20-driver, 50-passenger workload | Verified / admitted | p95 ms | p99 ms | Worst ms |
|---|---:|---:|---:|---:|
| Mixed stop sizes | 100/100 | 160 | 201 | 251 |
| Crowded stops | 100/100 | 271 | 390 | 411 |
| Sparse eligibility | 100/100 | 119 | 140 | 155 |
| Tight capacity | 100/100 | 1,723 | 2,634 | 2,918 |
| Near ties | 100/100 | 197 | 330 | 342 |
| All distinct, flow baseline | 100/100 | 41 | 42 | 42 |
| Different-trip contention | 100/100 | 121 | 174 | 183 |

The contention run refused 50 same-trip competitors separately. No admitted attempt in the table timed out or lacked proof. The tight-capacity result includes 10 cold starts with a separately reported p95 of 2,072 ms and 90 warm starts with p95 of 1,723 ms. The aggregate family met the proposed 2-second p95 and 99% proof thresholds. The slowest attempt finished 82 ms before the 3-second cap. These observations apply to this host and seeded run. [Recorded benchmark output](../eval/shared-pickup-checkpoint-1.jsonl)

**Modeled routing.** The production matrix planner priced a cold 20-driver, 25-stop fixture as two requests, 545 unique cells and 295 predicted base credits. A modeled post-dispatch timeout consumes that same amount. A retry with all observations retained adds zero cells and credits. A retry with none retained repeats 545 cells and brings the two-attempt total to 590 predicted credits. Actual dispatches, the 6-second routing allocation, and the 9-second end-to-end p95 remain integrated checks. No provider requests ran.

**Verification and handoff.** `npm run eval:shared-pickup` completed all 700 admitted attempts. The 75 matching tests passed, including 100 seeded comparisons with the exhaustive passenger oracle and the deterministic queue and cancellation check. The 485 unit tests, lint and typecheck passed. Checkpoint 1 met the provisional offline gate. ISSUE-153 remains open for owner review of the targets and results. Coordinate evidence, Preview, Save and dashboard integration are subsequent work. [Benchmark instructions](../README.md#run-the-offline-shared-pickup-benchmark)

### Independent review of shared-pickup checkpoint 1

Review of the uncommitted prototype over `c74930f` reproduced all 700 admitted proofs on its original workload families, including 100 all-distinct flow baselines. Tight-capacity p95 was 1,815 ms overall and 2,080 ms cold, with a worst attempt of 2,861 ms. The independent run reproduced the 295/590 predicted base-credit totals and made zero live requests. Matching passed 75/75, including 100 exhaustive-oracle comparisons. Unit passed 485/485. Lint and typecheck passed.

- **ISSUE-154.** The generator varies eligible edge costs independently for each driver and stop. Drivers with the same origin can instead have identical detours to each stop. To reproduce, use `fixture` with ten two-seat drivers followed by ten three-seat drivers and 25 two-passenger stops. For each seed 0 through 3, call `seededRandom(seed)` and generate one cost of `120 + random(300)` per stop in order. Give every driver the same 25 costs and submit each case sequentially with a fresh 10-second preview deadline. All four admitted attempts timed out after 3,001–3,002 ms. This is a fictional stress case; its frequency in actual trips is unknown. Include it in the benchmark before deciding whether the current model and budget support integration. [Workload generator](../scripts/shared-pickup/fixtures.ts)
- **ISSUE-155.** In a one-sample smoke run, substituting the first shared-origin case for the tight input yielded zero verified proofs, one timeout and `thresholdMet: false`. The process exited 0. The full checkpoint path uses the same logging and exit behavior. Accumulate required family results and return a failing exit status when a checkpoint target is missed. [Benchmark](../scripts/eval-shared-pickup.ts)
- **ISSUE-156.** The benchmark cancellation took 4.84 ms on a fresh worker and returned only the parent timeout. The deterministic matching test also fires the parent timer before a worker reply. As an independent control, calling `solveSharedPickup` on the already-loaded adapter with the first shared-origin case and a 250 ms deadline returned native status 13 and a timeout with no plan. Add an adapter-level regression for this path alongside the parent cancellation test. [Interruption probe](../scripts/eval-shared-pickup.ts) · [Worker checks](../tests/matching/shared-pickup.test.ts)

Checkpoint 1 independent signoff and the owner's ISSUE-153 decision remain pending. Coordinate integration has not started.

### Shared-pickup checkpoint 1 benchmark corrections

The student asked Codex to address ISSUE-154–156 on the checkpoint 1 working diff over `c74930f`. Scope is the shared-origin workload, benchmark exit status, and native solver timeout coverage. Checkpoint 2 is on hold. Independent review is pending.

- **ISSUE-154.** The gate now generates 100 shared-origin cases with 25 two-rider stops and 50 seats across 20 cars. When maximum coverage fills every seat, the model enforces the minimum number of distinct stops each car needs. Each eligible stop supplies at most the car's largest eligible pickup, so the inequality preserves all feasible full-capacity assignments. The four reproduction seeds each matched all 50 riders and proved the independently derived optimum. The expected cost is one charge per stop plus a second charge for each of the five cheapest stops. All ten three-seat cars need at least two stops, and five pairs split between those cars attain that lower bound. The four optimal costs were 7,177, 7,195, 8,246 and 7,955 seconds. [Fixtures](../scripts/shared-pickup/fixtures.ts) · [Solver](../src/matching/shared-pickup/solve.ts)
- **ISSUE-155.** The benchmark evaluates every required family, then reports the failed family names and exits 1 if any misses either target. A subprocess regression injected one timeout and one verified result over the latency target. It observed exit 1 after later families, contention and modeled retry costs were reported. [Benchmark](../scripts/eval-shared-pickup.ts) · [Regression](../tests/matching/shared-pickup.test.ts)
- **ISSUE-156.** An initialized HiGHS instance with its native time limit set to zero returned status 13 with no plan, despite being seeded with a maximum-coverage assignment. The separate parent timer cancelled a cold worker in 5.97 ms. The deterministic queue recovery test still exercises cancellation and replacement. [Benchmark probes](../scripts/eval-shared-pickup.ts) · [Regression](../tests/matching/shared-pickup.test.ts)

**Full gate.** `npm run eval:shared-pickup` exited 0 on Node 24.22.3, Apple M5, with `highs@1.16.0` and HiGHS 1.16.0 (`f3f113d`). All eight families met both targets. There were 800 verified proofs in 800 admitted attempts and 50 same-trip admission refusals. The shared-origin family had 100 proofs, 59.88 ms p95 and 109.41 ms worst latency. The original tight family was the slowest at 1,632.12 ms p95 and 2,279.57 ms worst latency. No admitted benchmark workload timed out. The matrix planner modeled 295 combined base credits for a timeout and retry with retained driving times, and 590 when the times had to be fetched again. The benchmark sent zero live requests. [Raw results](../eval/shared-pickup-checkpoint-1-corrections.jsonl)

**Verification and handoff.** The one-sample smoke command also exited 0. Matching passed 78 tests, including 100 exhaustive-oracle comparisons. Unit passed 485 tests. Lint, typecheck, 34 local documentation links and `git diff --check` passed. This working diff changes only the offline solver, benchmark and their documentation and matching tests relative to the preceding checkpoint 1 implementation. PostgreSQL, Chromium and end-to-end preview checks were outside this rerun. ISSUE-154–156 await independent verification, ISSUE-153 remains open for the gate decision, and checkpoint 2 remains on hold.

### Independent signoff on the checkpoint 1 corrections

Reviewed the checkpoint 1 working diff over `c74930f`. When maximum coverage fills every car, each used stop supplies at most the largest eligible pickup for that car. Rounding the seat count divided by that maximum upward gives a valid lower bound on used stops. All four original timeout seeds matched the independently priced optimum. The exit-status regression reported the failed proof and latency targets, later families and retry costs before exiting 1. The initialized adapter returned native status 13 with no plan, and the parent cancellation regression passed separately.

The independent Node 24 run passed 78 matching tests, 485 unit tests, lint and typecheck. The full offline benchmark exited 0 with 800/800 verified, a shared-origin p95 of 60 ms and a worst-family p95 of 1.73 s (tight capacity). It made zero live routing requests. Independent technical signoff closes ISSUE-154–156. The owner's ISSUE-153 decision remains pending before checkpoint 2.

### Owner decision on the offline solver gate

The owner accepted the checkpoint 1 offline solver gate after independent signoff, closing ISSUE-153, and requested that checkpoint 2 wait for a separate start instruction.

### Shared-pickup checkpoint 2 coordinate evidence

The owner asked Codex to proceed with checkpoint 2 from committed checkpoint 1 (`3d7fbb1`). Scope is authoritative trip-local coordinate observations, legacy merge, retention through withdrawal, and the routing and compatibility checks for that evidence. Independent review is pending.

**Implementation.** New address previews write `address-evidence-4`, with one private observation per directed coordinate pair in the preview's JSONB. Legacy v2 and v3 reuse candidates are validated in their recorded roster, including replaced locations, then merged by earliest observation before filtering the current roster. Equal-time disagreement discards the candidate, including its otherwise valid legs, and forces a cold rebuild. At equal trip versions the current schema takes precedence once published. Projected detours are calculated once per driver-start and pickup coordinate pair, then expanded to individual rider IDs with each driver's own limit. Checkpoint 3 integrates one charge per driver and stop. [Coordinate contract](ARCHITECTURE-v2.md#123-canonical-driving-times) · [Evidence decoder](../src/trips/address-evidence.ts) · [Projection](../src/matching/address.ts)

**RT-04 and ISSUE-108.** Two pickup IDs with different labels and equal coordinates had legacy detours of 240 and 360 seconds. The driver accepted exactly 240 seconds. Both riders had the 240-second estimate after the upgrade, and the remaining rider kept it after withdrawal, with three physical observations in the stored evidence and no routing calls. A second case withdrew the first rider before the first v4 preview and also retained 240 seconds. An earlier no-route remained authoritative through preview, withdrawal and Save. An equal-time finite versus no-route conflict discarded the whole candidate and fetched all three required legs. A second registration at a known coordinate fetched zero cells. An identical label at different coordinates required two cells and remained outside the driver's limit. [PostgreSQL cases](../tests/concurrency/address-reuse.integration.test.ts)

**Compatibility.** The supported pre-workspace evidence-2 Save and receipt replay passed. Pending evidence-3 Save asks for a fresh preview; historical committed summaries and same-key receipts remain readable. The matrix comparisons still cover 181 predicted base credits for the same-location case and 182 for direct and staged handoff, and the public origin counts remain logical. [Upgrade checks](../tests/concurrency/address-reset-upgrade.integration.test.ts) · [Matrix checks](../tests/concurrency/geoapify.integration.test.ts)

**Verification and handoff.** Node 24 ran `npm run test:concurrency` against the designated local PostgreSQL database (368 passed), `npm run test:e2e` against the production build (65 Chromium workflows passed), `npm run test:matching` (78 passed), and `npm run test:unit` (486 passed). One unit regression checked that co-located drivers with different limits share the same detour and retain independent eligibility. Lint, typecheck, changed documentation links and `git diff --check` passed. Verification used fictional fixtures and loopback routing, with zero live Geoapify requests. Independent checkpoint 2 and ISSUE-108 review is pending on the uncommitted diff. The next checkpoint integrates the shared-stop solver and charges into Preview, Save and reload.

### Independent review of checkpoint 2 coordinate evidence

Independent technical review of the working diff over `3d7fbb1` found no blocking defects. The targeted PostgreSQL rerun passed 200 cases across address reuse, stored data, travel times, Geoapify loopback and the reset/upgrade suite. RT-04 preserved the earlier four-minute estimate across withdrawal both before and after v4 publication. It also verified no-route retention, cold rebuilding on equal-time conflict, and Save/replay. The known-pickup case added a rider with zero routing calls. Matching passed 78/78, unit passed 486/486, and lint and typecheck passed. The production Chromium ISSUE-152 regression passed for fresh Preview and Save at the original trip version. All routing checks used fixtures or loopback. ISSUE-108 is technically closed for shared-pickup coordinate evidence. Checkpoint 3 remains pending.

### Shared-pickup checkpoint 3 Preview, Save and reload

The owner confirmed that checkpoint 2 passed independent review and asked Codex to proceed with checkpoint 3 from `5897bed`. Scope is the production solver, versioned address preview and charges, validation at Save, committed reads and driver cards. Independent review of checkpoint 3 is pending.

**Implementation.** The worker, fixed-charge model and offline benchmark now use the same production solver source with pinned HiGHS 1.16.0. Flow handles rosters where an eligible car can take at most one rider per stop. The other rosters enter the bounded worker with the remaining absolute preview deadline. The worker must prove both maximum coverage and minimum stop cost. The parent validates feasibility, reprices the charges and checks the proof data before publication. An unproved worker result returns a retryable matching error and publishes no plan. [Worker](../src/matching/shared-pickup/runner.ts) · [Preview](../src/trips/address-preview.ts)

**Persistence.** Save re-derives the driver and stop pairs from the actual assignments and verifies each charge against frozen evidence. Selecting the immutable preview and copying the seat assignments happen in the same existing transaction. Reload reads the trusted charge list via that preview and validates its membership against the seat rows and the roster's stops. The charge list is the source of the shared total. The assignment cost remains an individual estimate. The shared result saves without a relational migration. Already-saved per-rider totals and the pre-workspace evidence-2 Save path retain their versioned semantics. [Save](../src/trips/commit.ts) · [Dashboard](../src/trips/service.ts)

**Fictional PostgreSQL cases.** Both riders went in one two-seat car for 240 seconds. Greedy used two cars for 420 seconds. Reducing the first driver's capacity to one forced a two-car exact result costing 420 seconds, with a zero-routing rematch. Same-key replay and reload reproduced the charge totals. The Save checks rejected an omitted zero-cost charge, missing, duplicate and extra charges, an incorrect stop ID, and a 240/180-second swap across cars with the same grand total. A timeout published no preview and Retry obtained a proved result. A superseded coordinate-only preview required a fresh Preview with zero routing, while a previously saved 480-second total still loaded. The loopback SC-16 case saved 231 seconds once for two riders, using three physical cells for five logical legs. [Shared-pickup PostgreSQL cases](../tests/concurrency/shared-pickup.integration.test.ts) · [Loopback SC-16](../tests/concurrency/geoapify.integration.test.ts)

**Production verification.** Chromium used the real worker. The driver card displayed both riders, two seats filled and a single 230-second stop detour before Save and after reload. The initial full run had 65 passes and one mobile venue-picker timeout during workspace initialization. The test now waits for the workspace before typing, and all 66 workflows passed on rerun. The first traced build included local fixture-key paths. After treating the loader as runtime-only and excluding that directory, the final build included the worker, solver, HiGHS loader, WASM and license. Zero of 25 trace manifests included runtime key or environment paths. The mobile, shared-pickup and superseded-preview Chromium cases passed on that final build. [Browser cases](../tests/e2e/address.spec.ts) · [Trace configuration](../next.config.mjs)

**Checks and handoff.** Node 24 passed 373 PostgreSQL checks, 79 matching tests, 486 unit tests, lint, typecheck, the production build, the Chromium runs above, documentation links and `git diff --check`. The offline benchmark smoke run passed all workload families after the worker moved. Verification used fixture data and loopback routing with zero live Geoapify requests. The checkpoint 3 working diff and ISSUE-157 await independent review. Checkpoint 4 owns the integrated deadline and retry-credit measurements.

### Independent review of checkpoint 3

Reviewed the working diff over `5897bed`. Independent reruns passed 79 targeted PostgreSQL tests (shared pickups, stored data and reset/upgrade), 79 matching tests, 486 unit tests, lint and typecheck. The existing production build had 25 trace manifests. The preview trace included the worker and HiGHS runtime, and none referenced local fixture keys or env files. This verifies ISSUE-157. The review used zero live routing requests.

- **ISSUE-158.** Ran the production preview-result decoder and roster validator on a two-seat car with two riders at distinct pickups priced at 240 seconds each. The valid total was 480 seconds. Combining the riders into one charge under the first rider’s stop ID and changing the total to 240 passed both cached Preview checks. Save separately derives the coordinate groups and rejects this change. Check both returned plans against the actual rider-to-stop mapping before serving a cache hit.
- **ISSUE-159.** Called the production address preview computation on that distinct-stop roster with a 700 ms preview deadline and an immediate fixture adapter. It returned a plan with 696 ms left. The flow branch accepts any positive remaining time, including the second reserved for validation and publication. Apply the matching budget to both paths and check it after matching.

Checkpoint 3 technical signoff awaits these corrections. The Chromium suite and production build were not rerun during this review.

### Shared-pickup checkpoint 3 Preview corrections

The owner asked Codex to address ISSUE-158 and ISSUE-159 on the checkpoint 3 working diff over `5897bed`. Scope is cached Preview stop validation and the matching deadline on both address solver paths. Independent review remains pending.

- **ISSUE-158.** Every shared-pickup Preview response uses the active pickup coordinates from the same roster snapshot as the seat and activity checks. The server derives stop IDs and checks every charged rider in both result lists. The initial cache hit, a concurrent winner, and a newly inserted preview share this validation. The lookup selects active pickup coordinates without loading private routing evidence or returning the coordinates. Two PostgreSQL cases changed a valid 480-second plan to 240 seconds by grouping distinct equal-cost pickups. Each case returned HTTP 500 without routing, once for the optimal result and once for greedy. [Preview validation](../src/trips/preview.ts) · [Regressions](../tests/concurrency/shared-pickup.integration.test.ts)
- **ISSUE-159.** Address matching uses the earlier of three seconds from the start of the stage and one second before the preview deadline. The stage includes projection, grouping, the applicable solver, and comparison pricing. The check runs before matching and at completion. PostgreSQL probes with 700 ms remaining started neither optimizer. Late flow results were rejected both when they entered the final second and when they exceeded the three-second cap. A late proved worker result was rejected as well. Each returned HTTP 503 `MATCHING_UNAVAILABLE` and left no preview row. The separate ISSUE-126 loopback checks advanced the clock after matching and still published with 240 ms left, with the optional store write skipped. [Matching deadline](../src/trips/address-preview.ts) · [PostgreSQL tests](../tests/concurrency/shared-pickup.integration.test.ts) · [Publication checks](../tests/concurrency/geoapify.integration.test.ts)

The ISSUE-155 report test encountered a real tight-family timing miss when checks ran concurrently. Its assertion now compares the final list with all reported family failures and still requires the injected proof-rate and latency misses. The benchmark thresholds are the same. [Report regression](../tests/matching/shared-pickup.test.ts)

**Verification and handoff.** The full PostgreSQL suite passed 380 tests. All 12 shared-pickup PostgreSQL tests passed on a focused rerun. Matching passed 79 tests and unit passed 486. Lint, typecheck and the production build passed. Four focused Chromium workflows passed, including shared-stop Save and reload, cached recovery after a delayed response, and recovery from a superseded preview. Verification made zero live Geoapify requests. The corrections are uncommitted and checkpoint 3 signoff still awaits independent review.

### Independent signoff on the checkpoint 3 corrections

Independent re-review of the working diff over `5897bed` closed ISSUE-158 and ISSUE-159. Both cached plans rejected a charge combining distinct equal-cost pickups. The initial cache hit, concurrent winner and fresh publication use the same roster-based stop validation. In a separate real-clock fixture probe, both flow and HiGHS paths rejected a 700 ms budget. With a 10-second budget, the distinct-stop control returned 480 seconds and the shared-stop control returned 240. PostgreSQL regressions also verified that results arriving after the cutoff leave no preview row.

The independent rerun passed 175 PostgreSQL tests across shared pickups, stored data, evidence reads and loopback routing, plus 79 matching tests, 486 unit tests, lint and typecheck. Verification made zero live Geoapify requests. The production build and Chromium results are from the correction run above. Checkpoint 3 has independent technical signoff. Checkpoint 4's end-to-end latency and retry-credit measurements remain pending.

### Shared-pickup checkpoint 4 integrated verification

The owner confirmed that checkpoint 3 was committed and asked Codex to proceed from `23e4378`. Scope covers the integrated loopback preview deadline, measured retry credits under trip-only reuse, and the organizer's Save, reload, withdrawal and rematch workflow. Independent review is pending.

**Retry costs.** The real Preview route, PostgreSQL and the Geoapify adapter ran with a counting loopback endpoint and the workspace store disabled. A known 50-rider optimum on 20 distinct starts and 25 two-rider stops cost 7,177 seconds. Its successful cold control dispatched 20×25 and 45×1 rectangles with 545 unique cells and 295 predicted base credits. The timeout probe fired the real worker's parent timer after both batches. The route returned 503 `MATCHING_UNAVAILABLE` and there was no preview row. A same-roster request already in the lookup group inherited all observations and dispatched zero cells, for 295 combined credits. A sequential retry after the failed lookup released its observations repeated all 545 cells, for 590 combined credits. Both retries proved the original optimum. [Counting loopback checks](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

**Timing method.** The opt-in run uses 100 fresh cold-routing attempts for each of the seven checkpoint 1 rosters, with 20 drivers and 50 passengers per seed. It measures from the actual Preview route handler's entry through the decoded response, including the database, HTTP matrix requests, matching and publication. Roster setup happens before each timed call. Per-trial provider rate capacity starts unused, and the process can reuse an initialized solver worker. The separate retry probe exercises an overlapping lookup. The production Chromium workflow provides a separate check of browser transport and display. [Timing harness](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

**ISSUE-160.** The first integrated run proved 694 of 700 previews. The tight family proved 94 of 100, with a 3.03-second end-to-end p95. Seeds 32, 38, 57, 88, 91 and 99 reached the matching cap. An initialized offline solver hit the same cap on those six seeds. The model now adds integer activation bounds where maximum coverage fills every car or serves every rider at a stop. Each used pair can contribute at most its seat capacity, and summing the capacities rounded up in units of `k` gives an integer upper bound on how many such units can be seated. Requiring at least the rounded-up demand preserves every feasible assignment. All six probes returned exact status and bounds after the change, in 0.58–2.53 seconds. [Initial raw run](../eval/shared-pickup-checkpoint-4-initial.jsonl) · [Solver](../src/matching/shared-pickup/solve.ts)

**Integrated gate rerun.** All 700 attempts returned verified previews within 10 seconds on Apple M5 arm64, Darwin 25.6.0, Node 24.22.3 and the pinned HiGHS 1.16.0 build. Each family met the 99% proof-rate, 2-second matching p95 and 9-second end-to-end p95 targets. There were no timeouts in this rerun. [Per-attempt measurements and retry dispatch counts](../eval/shared-pickup-checkpoint-4.jsonl)

| Workload | Verified | Matching p95 | End-to-end p95 | Worst end-to-end |
|---|---:|---:|---:|---:|
| Mixed | 100/100 | 137 ms | 192 ms | 233 ms |
| Crowded | 100/100 | 297 ms | 348 ms | 854 ms |
| Sparse | 100/100 | 68 ms | 121 ms | 195 ms |
| Tight capacity | 100/100 | 1,336 ms | 1,390 ms | 2,570 ms |
| Shared origin | 100/100 | 51 ms | 104 ms | 175 ms |
| Near ties | 100/100 | 262 ms | 318 ms | 658 ms |
| Distinct stops | 100/100 | 7 ms | 67 ms | 69 ms |

**Organizer workflow.** In the production Chromium workflow, Dana served two riders at the shared pickup for one 230-second charge. Reducing Dana's seats forced one rider into each car. Save and reload showed charges of 230 and 18 seconds, with both cars full and a 248-second total. Withdrawing Alex cleared the saved plan, and the next preview placed Casey with Eli at 18 seconds. Save and reload kept that total and the remaining seat assignment. Both rematches used only trip evidence, with zero fetched legs, store hits, matrix requests and predicted base credits. The browser made zero calls outside loopback. [Organizer workflow](../tests/e2e/address.spec.ts)

**Solver regression.** The full offline benchmark passed all eight required families, proving 800 of 800 admitted attempts, with 50 same-trip refusals and a highest matching p95 of 1.36 seconds in tight capacity. The independent exhaustive oracle agreed on all 100 seeded cases and the two additional mixed-capacity controls. [Offline results](../eval/shared-pickup-checkpoint-4-offline.jsonl) · [Oracle checks](../tests/matching/shared-pickup.test.ts)

**Closeout.** On the working diff over `23e4378`, Node 24 passed 381 PostgreSQL concurrency tests, the database check, 66 Chromium workflows, 80 matching tests, 486 unit tests and two setup checks. The production build, lint, typecheck, trace asset check and `git diff --check` passed. All routing was fictional or loopback, with zero live Geoapify requests. The local technical gate passed. ISSUE-160 and checkpoint 4 await independent review.

### Independent review of checkpoint 4

The uncommitted diff over `23e4378` reproduced all 700 successful integrated Preview calls. Tight capacity had the highest p95 at 1,339 ms for matching and 1,395 ms through response decoding. The retry test reproduced 295 combined predicted base credits with the overlapping lookup and 590 after release. The production Chromium shared-stop, split and withdrawal workflow passed. Matching passed 80/80, unit passed 486/486, and lint and typecheck passed. All routing was fictional or loopback. The reported 800-attempt offline benchmark and full Chromium and PostgreSQL suites were from the implementation run.

**ISSUE-161.** The timing harness counts a fresh HTTP 200 with a matcher timing and consistent routing credits as a verified optimum for its seed. In a temporary copy of the integrated timing test, run the tight family with the same 100 seeds and return no route for every non-venue target in the loopback matrix. Assert each returned plan has zero matches. The existing family gate still reported 100/100 verified, matching p95 1.95 ms and end-to-end p95 56.13 ms. Each original tight fixture has 50 riders, 50 seats and complete eligibility, so the intended maximum coverage is 50. Validate coverage and cost against the seeded input for each trial outside the timed region and retain them in the samples. A comparison by objective permits alternative tied assignments. Independent signoff is pending until this control fails and the unmodified gate passes. [Benchmark check](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

### Shared-pickup checkpoint 4 objective verification

The owner asked Codex to correct ISSUE-161 on the checkpoint 4 working diff over `23e4378`. Scope covers checking the integrated benchmark's objectives against the seeded problem outside the timed region and reproducing the no-route control. Independent review is pending.

The benchmark solves the unmodified fixtures directly through the pinned HiGHS adapter before timing any Preview requests. That reference uses the same exact optimizer as production and bypasses roster installation, route-matrix conversion and application projection. Each sample compares maximum coverage and minimum detour cost after the timed response has been decoded. It records the expected and observed objectives and allows tied assignments. A successful response with incorrect objectives fails the family even when the proof rate would otherwise meet the threshold. An untimed reference that cannot prove optimality fails with the family and seed in the error. [Benchmark check](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

The opt-in no-route run returned HTTP 200 for all 100 tight-capacity seeds, with zero riders seated and zero cost. All 100 reference fixtures seated 50 riders. The command exited 1 with zero verified previews. [Raw negative control](../eval/shared-pickup-checkpoint-4-no-route.jsonl)

The clean gate exited 0 with 700 of 700 previews matching both reference objectives. Tight capacity remained the slowest family at 1.34 s matching p95 and 1.39 s end-to-end p95, with a 2.58 s worst attempt. All four PostgreSQL checks in the focused command passed, including the no-route and cost-only controls and the retry-credit case. In the cost-only control, the preview still seated 50 riders while its incorrect zero cost caused verification to fail. The retry check reproduced 295 and 590 combined predicted base credits. Matching passed 80 tests, unit passed 486, and lint, typecheck and `git diff --check` passed. Verification made zero live Geoapify requests. This benchmark-only correction is uncommitted and awaits independent review. [Raw clean gate](../eval/shared-pickup-checkpoint-4-objectives.jsonl)

### Independent review of checkpoint 4 objective verification

On the working diff over `23e4378`, the clean PostgreSQL gate exited 0. All 700 requests matched the direct solver on coverage and cost. Tight capacity had the highest matching p95 (1,340 ms) and response p95 (1,403 ms). The cost-only control rejected a zero-cost result at full coverage. The full no-route control exited 1 with 100 HTTP 200 responses, each seating zero of the expected 50 riders, and 100 objective mismatches. Matching passed 80/80, unit passed 486/486, lint and typecheck passed, and the review used zero live routing requests. These results verify the routing/projection correction under ISSUE-161.

**ISSUE-162.** The benchmark generates every expected objective at runtime with the production optimizer. For distinct-stop seed 0, an independent rectangular Hungarian assignment of riders to individual seat slots gave a cost of 3,007 seconds for all 50 riders. Its feasible dual had the same value. In a temporary copy, skipping negative-cost residual edges in the production flow search changed both the benchmark reference and Preview’s distinct-stop matcher to 3,552 seconds at the same coverage. The objective comparison still agreed despite a 545-second excess. The 100 shared-origin expectations in the submitted artifact also agreed with the independent five-cheapest-splits formula. The concern is the benchmark’s ability to detect a later solver regression. Use independently established seed objectives, and verify the residual-edge regression fails the cost comparison. Checkpoint 4 signoff remains pending. [Reference calculation](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

### Shared-pickup checkpoint 4 independent seed objectives

The owner asked Codex to address ISSUE-162 on the checkpoint 4 working diff over `23e4378`. Scope is establishing independent seed objectives and verifying that the integrated gate detects the residual-edge regression. Independent review is pending.

The checked-in reference table contains 700 objective pairs generated from the fictional seed inputs. OR-Tools `9.14.6206` solves the distinct-stop family as a seat-slot assignment with an unmatched penalty. For the general shared families, CP-SAT uses reified seat counts and a single objective whose coverage penalty is larger than the sum of all eligible stop charges. Both engines must report optimality. The shared-origin family has a separate exact calculation. Ten odd-capacity cars require at least ten singletons, so at least five stops must split. Assigning one full pair to each car and one singleton to each odd-capacity car attains that bound by splitting the five cheapest stops. The generator checks the capacities, stop sizes and common prices required by that argument. [OR-Tools release](https://github.com/google/or-tools/releases/tag/v9.14) · [Reference generator](../scripts/shared-pickup/reference-objectives.py) · [Reference table](../eval/shared-pickup-reference-objectives.jsonl)

The integrated harness checks the SHA-256 fingerprint of each generated workload before timing and reads the existing reference row. No production matching function is used to establish the expected totals. The regression for distinct-stop seed 0 anchors the reference to 50 riders and a cost of 3,007 seconds. [Benchmark check](../tests/concurrency/shared-pickup-loopback.integration.test.ts)

In a disposable checkout, the reviewer’s residual-edge mutation skipped negative-cost residual edges in the production flow search. The 100-seed distinct gate exited 1 and reported 97 objective mismatches. Seed 0 returned HTTP 200 with 50 riders seated at 3,552 seconds. Its stored independent objective remained 3,007 seconds, and the gate marked it unverified. The production matcher in the working checkout was untouched by the mutation. [Mutant gate output](../eval/shared-pickup-checkpoint-4-flow-mutant.jsonl)

The first clean-code run passed the configured gate with 699 verified previews and zero objective mismatches. Tight seed 32 reached the matching cap while the superseded reference generator still ran in the background. The generator was stopped before the isolated timing rerun. [Initial run with independent objectives](../eval/shared-pickup-checkpoint-4-reference-loaded.jsonl)

The isolated rerun passed all five focused PostgreSQL checks. All 700 Preview responses matched the independent coverage and cost, with 100 proofs in every workload family. Tight capacity was slowest at 1,343 ms matching p95 and 1,400 ms response p95. The no-route control exited 1 with 100 mismatches. Each response returned HTTP 200 and seated zero of the expected 50 riders. The timeout-and-retry check passed with 295 predicted credits when routing observations were retained and 590 when they were fetched again. [Isolated gate output](../eval/shared-pickup-checkpoint-4-independent.jsonl) · [No-route gate output](../eval/shared-pickup-checkpoint-4-independent-no-route.jsonl)

On the working diff over `23e4378`, matching passed 80/80 and unit passed 486/486. Lint, typecheck and `git diff --check` passed. The benchmark correction used zero live Geoapify requests. The production build and Chromium suite were covered by earlier checkpoint 4 verification and were skipped for this benchmark-only correction. ISSUE-162 and checkpoint 4 await independent signoff.

### Independent signoff on checkpoint 4

Independent review of the working diff over `23e4378` verified all 700 fixture fingerprints. OR-Tools 9.14.6206 reproduced 205 reference rows exactly, covering every distinct and shared-origin seed and seed 0 in each of the other five families. The checked-in objectives are independent of the production flow search and HiGHS model. The clean integrated rerun compared every response with its reference and passed 700/700. Tight capacity remained slowest at 1,434 ms matching p95 and 1,492 ms response p95.

In a disposable checkout, omitting negative-cost residual edges from the production flow search caused the distinct-family gate to exit 1 with 97 objective mismatches. Seed 0 seated 50 riders at 3,552 seconds against its unchanged 3,007-second reference. The 100-seed no-route control also exited 1 with 100 mismatches. All five clean focused PostgreSQL checks, 80 matching tests, 486 unit tests, lint and typecheck passed. The review used zero live Geoapify requests. Production browser coverage is recorded in the earlier checkpoint 4 review. ISSUE-160 and ISSUE-162 are closed, and checkpoint 4 has independent technical signoff.

### Shared-pickup writeup revision

The owner asked Codex to update the [six-slide deck](../deliverables/final-project-writeup.pdf) to the latest project state and share the intended edits before changing it. The revision cites `51019b7`, uses the shared-stop browser workflow, and adds the independent benchmark and updated contribution credits. It retains the short-lock decision and the database-reset debugging story. Student review is pending.

Codex rendered and inspected all six exported slides and checked the commit, file paths, and applicable line and heading anchors for 19 distinct GitHub links against local Git. Direct calculation from the fixture gives 230 seconds for Dana and 18 for Eli, or 248 seconds when both cars are needed. The deck cites the recorded browser and PostgreSQL results. At this stage, the cited source revision was on the experiment branch.

The owner then chose to present with real addresses. The updated deck and [rehearsal steps](../README.md#rehearse-the-live-austin-presentation) use the Austin pilot’s published buildings and extend the scenario to two riders at the same pickup. The seat reduction leaves one rider unassigned. The fixed detour amounts appear only in the fixture comparison. Codex rendered the six-page export, inspected the revised slides, and verified its 18 GitHub links locally and its three building addresses against official sources. This revision used no live Geoapify requests. The two-rider live rehearsal and student review remain pending.

The owner chose driving-time reuse for the second design slide. The slide compares fetching a fresh routing matrix for each preview with reusing directed legs from the same trip. It cites the recorded fixture-browser rematch that made zero new routing requests after a seat reduction. Codex rendered the six-page export, inspected slide 4, verified that the other five pages matched the prior render, and checked all 17 distinct repository links against local Git. The live rehearsal and student review remain pending.

### Before-and-after contribution check

The owner asked for the same shared-pickup check on the last revision before shared-stop pricing and the final matcher, with the observed outcomes on the contributions slide. The check uses the production address-preview computation with the shipped fictional catalog. Student review is pending.

Codex copied the unchanged [check script](../scripts/shared-pickup/check-contribution.ts) into separate exports of `5897bed` and `51019b7`, linked the installed locked dependencies, and ran `node --import tsx scripts/shared-pickup/check-contribution.ts` from each checkout on Node 24.22.3. The fixed roster has two riders at one pickup, two seats with Dana, and one with Eli. The expected result is two rides with Dana and a single 230-second charge. The previous matcher assigned one rider to each driver at 248 seconds and exited 1. The final matcher assigned both to Dana with one 230-second charge and exited 0. Neither run uses a database, a provider key, or a random seed. [Recorded output](../eval/shared-pickup-before-after.jsonl)

Evidence revision `6549eae` holds the script and recorded results. Typecheck, focused lint, the check on the working checkout, and `git diff --check` passed. Codex rendered the six-page PDF, inspected the contributions slide, and verified all 18 repository links against local Git before publishing the evidence commit.

The student supplied the motivation for GroupRide after seeing a friend spend too long preparing a ride sheet for a student organization’s off-campus event. Codex added that account to the opening slide and inspected the six-page export. The other five slides matched the previous render, and the export retained all existing links. Student review of the final PDF remains pending.

The student asked Codex to add the documented coordinate-reuse assignment to slide 4. The revised slide links the withdrawal requirements and separately cites the seat-reduction browser check that made zero new routing requests. Codex inspected slide 4 in the six-page export, confirmed that the other five slides matched the previous render, and verified all 19 repository links against local Git.

The student asked Codex to address the final deck audit. Slide 2 now identifies the document-only project start separately from the pre-pricing matcher used for the observed comparison. Slide 3 links directly to the benchmark, clean run, and defect control. Codex rendered the six-page export, inspected the two revised slides, confirmed the other four matched the previous export, and checked all 21 repository links at the cited revision. GitHub’s default branch and local `main` both point to `6549eae`. The live rehearsal and student review of the PDF remain pending.

### Submission readiness audit

The student asked for a readiness assessment against the project specification and both deliverable checklists. GitHub was publicly readable, and `git ls-remote --symref origin HEAD` returned `main` at `b65acd6320842786db4e236923a7b4024658f476`. The candidate includes the six-slide PDF and all cited code and evidence revisions. The local tree also contained a generated `next-env.d.ts` diff and an untracked writeup template, both excluded from the candidate checks. [Course specification](../PROJECT_SPEC.md) · [Demo & Code](../deliverables/DEMO-AND-CODE.md) · [Writeup](../deliverables/WRITEUP.md)

A fresh `git archive` of `b65acd6` on Node 24.22.3 passed `npm ci --offline` with a copy of the local npm cache. With `.env` copied from `.env.example`, `npm run test:setup` passed 2 checks, `npm run test:matching` passed 80, `npm run test:unit` passed 486, and lint and typecheck passed. `npm run test:database` passed on the existing idle disposable PostgreSQL test database. `npm run test:e2e -- --grep 'one charge for two riders|late guest|WF-[123]'` built the production app and passed five Chromium tests covering the shared charge and seat-change rematch, late invite registration, zone save and reload, plan invalidation and stale-save protection. `npm run test:readiness` observed 200 in production, 503 `DATASET_MISMATCH` after drift, and 200 in development after reset. The audit reused the existing Compose service and installed Chromium. Fresh database provisioning, the full integration and browser suites, the 700-preview benchmark and the live Geoapify rehearsal were outside this focused rerun. The browser run reported a `pg` deprecation warning for a query queued on a busy client and passed on pinned `pg` 8.23.0.

The unchanged `node --import tsx scripts/shared-pickup/check-contribution.ts` reproduced the slide result. With two riders at the same stop, `5897bed` seated both across two cars for 248 seconds and exited 1. The candidate seated both with Dana for a single 230-second charge and exited 0. The earlier [checkpoint 4 signoff](#independent-signoff-on-checkpoint-4) retains the independently established objectives and the defect control that caught 97 of 100 distinct-stop errors.

The exported PDF has all six required topics. All 22 GitHub links, including the repository URL, pointed to the public repository or valid commits, paths and anchors reachable from the candidate. The Long Center and 2400 Nueces links resolved. The Callaway House citation points to a former job listing that redirected to the operator’s careers landing page. ISSUE-163 tracks replacing the citation with the operator’s property page, which confirms 505 West 22nd Street. [Official property page](https://www.americancampus.com/student-apartments/tx/austin/the-callaway-house-austin)

The proposal PDF at `f306937:deliverables/proposal.pdf` has all four proposal topics. Its Canvas submission status is unverified.

R3 remains open. The solo demo booking is recorded. Student review of important agent-generated changes, final attribution and the PDF, the exact two-rider Austin rehearsal and Canvas confirmation of deadlines and submissions are pending. [Course handoff](../WORKPLAN.md#current-handoff--update-at-every-stopping-point)

#### Callaway House citation correction

The student requested a correction to the slide 1 link. In the PDF diff over `b65acd6`, the Callaway House link now opens the operator’s property page, which lists 505 West 22nd Street. A PDFKit comparison of the committed and revised exports verified six identical page renders and identical extracted text. Exactly one of 25 link destinations changed. ISSUE-163 is closed. Student review of the final export remains pending. [Revised PDF](../deliverables/final-project-writeup.pdf) · [Official property page](https://www.americancampus.com/student-apartments/tx/austin/the-callaway-house-austin)

#### Published submission audit follow-up

GitHub’s default branch was readable without a credential helper at `2b0f674`. A clean export of that revision passed the offline lockfile install, 2 setup tests, 80 matching tests, 486 unit tests, the before-and-after check’s final-version run, lint, Compose configuration validation, and the production build with its TypeScript check. The exported PDF contained six pages, the corrected Callaway House link, and 21 resolvable repository links at its cited revision. The application, database, test, and dependency files match the matcher revision `51019b7`. The earlier [submission audit](#submission-readiness-audit) records the browser and PostgreSQL runs.

The student asked Codex to address the audit findings. The [offline fixture walkthrough](../README.md#address-trips-with-the-offline-fixture-checkpoint-a-verified) now describes one detour per driver and distinct pickup coordinate and uses two riders to show one 230-second charge. Verification checked the wording against the UI label, recalculated the fixture detour, checked the linked browser assertions for one charge and two riders through Save and reload, reran the contribution check, and passed `git diff --check`. The documentation correction is local. Independent student review, live rehearsal, and Canvas confirmation remain pending.

#### Generated preview typography

The student asked Codex to enlarge participant names and reduce address text in the generated preview. The bounded request covers the trip dashboard’s preview typography on the working tree over `20255ef`. Student inspection is pending.

The initial diff used 1.25rem driver names, 1.125rem passenger names and .875rem pickup addresses. Assigned and unassigned passenger names used the same preview style. The stylesheet scoped these sizes to the generated preview. [Plan markup](../src/app/trips/%5BtripId%5D/page.tsx) · [Styles](../src/app/globals.css)

On Node 24.22.3, `npm run lint`, `npm run typecheck` and `git diff --check` passed. An isolated Chromium check rendered the actual plan-card component with fictional shared-stop, zone and saved-plan data at 320px and 1024px. It verified the computed sizes, saved-plan styling and absence of horizontal page overflow. The database-backed workflow was outside this check.

The student reported that the typography looked unchanged after rebuilding and restarting. Codex checked the production app already running on port 3000 in Chromium, using fictional trip and preview responses. The preview displayed 20px driver names, 18px passenger names and 14px pickup addresses. The saved plan still displayed 16px driver names, 14px passenger names and 16px pickup addresses. The follow-up request covers making the size difference more visible and applying it to both versions of the plan.

The follow-up over `20255ef` uses shared styles for Preview and Saved plan. The stylesheet blob `920be92` sets 1.5rem driver names, 1.25rem passenger names and .875rem pickup addresses. The trip page blob `14be057` uses the same markup for unassigned names in both views. Lint, `git diff --check`, and an isolated `npm run build` with its TypeScript check passed. Chromium loaded the new production server, clicked Preview with fictional API responses, and verified 24px driver names, 20px assigned and unassigned passenger names, 14px pickup addresses and no horizontal page overflow in both plan views at 320px and 1024px. The student's port 3000 process was left running with its earlier build. Student inspection is pending.

The student asked to reduce the font size in both Preview and Saved plan after seeing the larger type. This follow-up adjusts the shared name sizes and retains the smaller address text. Student inspection is pending.

Stylesheet blob `878fbfc` uses 1.125rem driver names, 1rem passenger names and .875rem pickup addresses. Lint, `git diff --check`, and an isolated production build with its TypeScript check passed. Chromium verified the resulting 18px, 16px and 14px sizes in both plan views, including unassigned passenger names, with fictional API responses at 320px and 1024px. The existing port 3000 server was left running.

#### Architecture slide

The student asked to add an architecture slide immediately after the overview. The [seven-slide writeup](../deliverables/final-project-writeup.pdf) shows how the browser, Next.js trip service, matching engine, PostgreSQL, and driving-time providers work together. It explains what Preview computes and what Save validates. Codex rendered and inspected slide 2, verified that the original six slides retain their text after renumbering, and checked the three new source links at `6549eae`. The export preserves the existing links, including the corrected Callaway House citation. Student review remains pending.

The student asked to make those interactions clearer. The revised architecture slide uses a sequence diagram showing the trip snapshot read, optional routing lookup, matcher inputs and results, preview publication, version-checked save, and browser replies. Codex inspected the rendering and verified that the other six pages and all 27 links match the previous export.

The student then asked to put a component diagram before the sequence diagram. Slide 2 maps requests from organizer and guest browsers through the Next.js API routes to the trip service and address search. It shows how the trip service uses PostgreSQL, the matcher, and the routing adapter. The sequence diagram now follows on slide 3. Codex inspected the new slide and verified eight numbered pages, retained text on the previous slides, and all 30 original and added links. Student review remains pending.

The student asked for a matcher walkthrough after the sequence diagram. Slide 4 explains detour eligibility, maximum coverage, and minimum shared-stop cost at that coverage with the same two-rider fixture cited on the contributions slide. Codex inspected the rendering, verified the nine-page order and unchanged text on the other slides after renumbering, and checked the three new source links at `6549eae`. Student review remains pending.

The student asked to illustrate Bellman–Ford on the matcher slide. The revised slide uses the [M-08 zone fixture](../tests/fixtures/matching.json) to show the first path from A to D1 for cost 1 and the second path from B through D1, A, and D2 for net cost 2. The reverse edge moves A from D1 to D2, yielding two riders at total cost 3. A temporary solver trace reproduced both paths. Both M-08 matching checks passed, the export retained nine pages with only slide 4 changed visually, and all 34 links were checked at the cited revision. The slide explains HiGHS’s separate role in minimizing shared-stop charges. Student review remains pending.

#### Expanded presentation draft

The student asked Codex to copy the current writeup into the presentation draft, add concurrency and matching-calculation slides, and keep the matcher slides together. This request covers the presentation deck on the working tree over `1048411`. Student review is pending.

The [12-slide draft](../deliverables/presentation-draft.pdf) adds a departure race on slide 4, a detour calculation on slide 5, and the fixed-coverage HiGHS example on slide 7. The existing Bellman–Ford walkthrough is slide 6, and the shared-stop decision follows on slide 8. The copied slides retain the writeup revision’s wording and links, including its description of manual assignment editing as future work at that revision.

Codex exported the PDF in headless Chromium, inspected the three new slide renders, and checked slide bounds. PDFKit verified all 12 page numbers, all nine copied slides’ text apart from numbering, and all retained links. All seven added GitHub link targets exist at `6549eae`. The source writeup PDF retained the same SHA-256. The draft PDF has Git blob `37c82cb2`; no app tests were run for this deck change. Student review and rehearsal remain pending.

#### Presentation database model slide

The student asked Codex to add a slide about the database models to the presentation draft. The scope is one slide in the existing 12-slide draft on the working tree over `1048411`. Student review is pending.

Slide 3 follows the component diagram and traces records from workspace and browser sessions through the trip, roster, preview and saved assignments. It shows workspace reuse and mutation receipts below that flow. Codex inspected the Chromium render and checked slide bounds. PDFKit verified 13 numbered pages, preserved text and links on all 12 existing slides apart from numbering, and three new schema links checked at `6549eae`. The [draft export](../deliverables/presentation-draft.pdf) has Git blob `d5a8fda67a63`. The source writeup PDF retained its original hash. No app tests ran for this deck edit.

#### Presentation slide order

The student asked Codex to reorder the 13-slide presentation draft. This episode covers slide order and numbering on the working tree over `1048411`. Student review is pending.

The [reordered draft](../deliverables/presentation-draft.pdf) moves the contributions to slide 2. The component, database, Preview and Save, and concurrency slides form slides 3–6. Matching and the shared-stop decision occupy slides 7–10, followed by route-time reuse, debugging and limitations. Chromium exported the deck and passed bounds checks. PDFKit verified all 13 page numbers and preserved text and links from each prior slide. The draft has Git blob `9800ebf8a210`, and the source writeup PDF retained its original hash. No app tests ran for this deck edit.

#### Current app reference guide

The student asked to turn the presentation draft into a visual companion to their local explanation. The revised [16-slide reference](../deliverables/presentation-draft.pdf) follows a trip from address search and invitation through matching, draft editing, Save, and expiry. It retains the Bellman–Ford example and adds a directed detour graph, version-race timelines, and a lost-reply walkthrough. The data-model slide uses private organizer trip links and same-trip driving-time reuse.

GitHub’s default branch resolved to `58c9a61`. Chromium verified slide bounds and exported the PDF. PDFKit verified 16 numbered pages, internal contents navigation, and the embedded source links. All 38 external project links were checked against the cited revision. The local explanation and separate final-writeup PDF retained their prior hashes. No application or live-provider tests ran for this document revision. Student review is pending.

#### Final writeup slide selection

The student asked to keep the six template slides and the component overview and remove the sequence diagram from the [final writeup](../deliverables/final-project-writeup.pdf). The resulting eight-slide export places the component overview on slide 2 and keeps the Bellman–Ford example on slide 3. Chromium checked the page bounds. PDFKit confirmed the page order, numbering, the text of the retained slides, and 32 retained URLs. The [technical reference PDF](../deliverables/presentation-draft.pdf) was checked by hash. The writeup still cites `6549eae`. Student review is pending.

#### Current revision final writeup

The student requested a concise refresh of the [eight-slide writeup](../deliverables/final-project-writeup.pdf). The cover cites published `58c9a61`. The component slide summarizes how Preview and Save use the trip version. The stack and limitations reflect Node 26.14.0 and draft editing. The driving-time slide scopes reuse to one trip, and the closing slide identifies multi-stop route ordering as future work. The 700-preview benchmark, defect control, and zero-request browser result are identified as earlier evidence from `51019b7`.

Chromium verified slide bounds and exported the PDF. PDFKit verified the eight pages and revised wording. Codex inspected the changed layout and validated all 32 links, including repository paths and anchors at their cited revisions. The contribution check returned one 230-second charge for two riders on the current checkout, and both focused M-08 tests passed. No live rehearsal ran. Student review and publication of the revised export are pending.

The student asked to illustrate the concurrency contract and the data it protects. Slide 3 of the [nine-slide writeup](../deliverables/final-project-writeup.pdf) distinguishes the roster, draft preview, saved assignments, and receipt. It shows a version-7 Save rejected after a guest advances the roster to version 8 and a successful Save recovered by retrying the same key. Chromium checked slide and card bounds. PDFKit confirmed page order, retained text after renumbering, and all 35 existing and new links. The new links point to Save, the receipt protocol, and the PostgreSQL regression tests at `58c9a61`. Student review remains pending.

The student asked for a more approachable visual. The revised slide puts the version mismatch and same-key retry on two timelines and labels each outcome. Codex inspected the rendered slide, verified layout bounds, and confirmed all 35 links and the other eight page renders matched the previous export.

The student selected ISSUE-160 for the debugging slide. The revised slide shows how six timeouts were reproduced in an initialized offline solver and how tighter capacity constraints improved the tight-capacity suite. Codex verified that the before-and-after numbers match the two raw checkpoint 4 logs in `51019b7`: 94/100 versus 100/100 verified optima and 3.03 versus 1.39 seconds end-to-end p95. Chromium checked slide bounds and PDFKit verified nine pages, four source links on the new slide, and identical renders for the other eight pages. Student review remains pending.

The student asked for an address matching walkthrough before the Bellman–Ford example. Slide 4 shows the roster snapshot, routing estimates, detour and eligibility calculation, and assignment selection. The Bellman–Ford example is slide 5. Chromium checked the new slide’s bounds, and Codex inspected the rendered page. PDFKit confirmed ten numbered pages and verified that the nine retained pages have identical extracted text apart from numbering and identical link targets. The four new code citations point to tracked files at `58c9a61`. Student review remains pending.

The student asked to shorten slide 4. The local export uses shorter copy and larger type for the four steps and retains the detour formula and worked example. The rendered slide passed a bounds check and visual inspection. PDFKit confirmed identical text on the other nine pages and identical link targets across all ten. Student review remains pending.

The student asked to move shared-stop pricing to the debugging story. Slide 7 now compares exact matching with greedy on M-01, M-08 and 100 exhaustive-search cases from the historical zone evaluation. Slide 9 traces the duplicate pickup charge to per-rider scoring and shows the same fixture failing at `5897bed` and passing at `51019b7`. The current fixture rerun returned one 230-second charge for two riders, and all 80 matching tests passed. Chromium verified both slide layouts. PDFKit confirmed ten pages and identical extracted text and link targets on the eight retained pages. The six links on the revised slides point to tracked files at `58c9a61`. Student review is pending.

The student chose preview computation outside the trip lock for Decision 1 and same-trip driving-time reuse for Decision 2. The requested change replaces slide 7 of the final writeup with the D-2 comparison. The Bellman–Ford walkthrough and driving-time reuse slide remain part of the deck. Student review is pending.

Slide 7 shows that the long-lock variant blocked the concurrent cancellation and later rejected the stale Save. The student approved clarifying when the cancellation committed in the short-lock test. The harness canceled the driver after matching finished and before Preview saved the draft. Preview then rejected publication with `409 STALE_VERSION` and stored zero stale rows. The slide links the recorded W6 run at `1a831f1` on Node 24. Chromium checked the layout, and PDFKit verified the revised text, numbering, and three code and evidence links at `58c9a61`. The other nine pages matched in rendered thumbnails, extracted text, and link targets. The final PDF has blob `12bc6522ba66`. No application or provider tests ran for this documentation change. [Final writeup](../deliverables/final-project-writeup.pdf) · [Recorded D-2 run](../eval/w6/d2-concurrency.json)

The student asked to add polling to slide 3. The slide now gives the two-second interval while the organizer tab is visible, explains that a newer snapshot clears the draft, and shows the server rejecting a stale Save that was sent before the browser applied that update. Chromium checked the layout. PDFKit verified all four slide links and matching text, links, and thumbnails on the other nine pages. The updated PDF has blob `967ab5a976ca`. Student review is pending.

The student clarified that the driver’s detour limit applies per passenger. Slides 1 and 4 now use that wording, and the cover points to `534cf7e`, which updated the app labels. Chromium checked the two revised layouts. PDFKit verified the revised text and links and matched the other eight pages in text, links, and rendered thumbnails. The updated PDF has blob `d066410c921a`. Student review is pending.

The student supplied a new Austin demo roster with two drivers, four passengers, and two shared pickup addresses. Slide 1 and the README rehearsal instructions now use that roster. Chromium checked the slide layout, and PDFKit verified its text, six links, and the other nine pages against the previous export. The revised PDF has blob `569d0e1af118`. The new arrangement has not been rehearsed with live Geoapify responses.

#### Long Center demo roster on slide 1

The student asked to update slide 1 to the agreed Long Center roster with Howson and Carver as driver starts, one shared Deep Eddy pickup, and separate pickups at Pan American and Mendez. Scope covers the cover slide and its linked rehearsal instructions. Student review is pending.

The [cover export](../deliverables/final-project-writeup.pdf) has Git blob `c78ab92c3d9e`. Chromium checked the layout and PDFKit verified the cover text, slide number, and nine link targets. The other nine slides matched in rendered thumbnails, text, and links. An offline enumeration using the previously returned Geoapify detours confirmed four riders at 440 seconds, three riders at 151 seconds with Sam unassigned at Eli’s four-minute limit, four riders again at five minutes, and three riders at 440 seconds after Casey leaves. The export check used no new routing calls or database writes. [Rehearsal steps](../README.md#rehearse-the-live-austin-presentation)

#### John and Jill on slide 1

The student asked Claude Code to add John, a driver with two seats starting at the Perry-Castañeda Library (101 E 21st St), and Jill, a passenger at the Austin Central Library (710 W Cesar Chavez St), to the slide 1 roster. The scope is the cover slide only. Student review is pending.

The cover lists John with the same 15-minute limit as the other drivers. Its demo line adds a step to register John and Jill and preview again. The 7:20 four-rider result still describes the original five-person roster. The [cover export](../deliverables/final-project-writeup.pdf) has Git blob `355ea06933d9`. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf confirmed ten pages, the new cover text and eleven link targets. Both new library links returned HTTP 200. The other nine pages kept identical extracted text and link targets. No routing calls ran, so the plan for the seven-person roster is unmeasured. The README rehearsal instructions are unchanged.

#### Debugging slide narrative

The student asked Claude Code to make slide 9 tell the full debugging story. The scope is that slide only. The student supplied the observation and narrowing step. They saw two riders at one address split between cars while previewing a roster. They then asked the agent whether same-location riders were double counted, and confirmed they were. Student review is pending.

Slide 9 of the [writeup](../deliverables/final-project-writeup.pdf) now has Symptom, Narrowing it down, and What changed sections. What changed covers stop grouping, the once-per-car charge, the HiGHS step after flow, and Save re-pricing, and states that Codex implemented the change. The before-and-after cards and the existing three links are retained. A fourth link to the shared-stop solver at `58c9a61` returned HTTP 200. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf confirmed ten pages and the new slide text. The other nine pages kept identical extracted text, link targets and PDFKit-rendered thumbnails. On `79ffa13` with Node 26.14.0, `node --import tsx scripts/shared-pickup/check-contribution.ts` exited 0 with both riders in Dana’s car and one 230-second charge. The export has Git blob `9a8b09252e2a`.

#### What remains slide

The student found slide 10 unclear and asked Claude Code to rewrite it against the template’s three prompts: a specific limitation, what the checks do not establish, and what to try next. The scope is that slide only. Student review is pending.

The [revised slide](../deliverables/final-project-writeup.pdf) names the per-passenger detour limit as the unsupported case. A driver with a 15-minute limit can receive two 10-minute stops because each pickup is checked alone and the multi-stop route is never measured. The check is at `src/matching/address.ts:238` at `58c9a61`. The slide states that the 700 seeded rosters at `51019b7` verify coverage and cost for the matcher’s estimates against independent answers, not real driving. The next step is a per-driver total detour cap, as reviewed in this session. The footer links that check, the checkpoint 4 independent seed objectives and the whole-route proposal. It replaces the earlier plan-editing link. All three targets exist at `58c9a61`. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf and PDFKit confirmed ten pages and that the other nine pages are unchanged in text, link targets and rendered thumbnails. The export has Git blob `66ead7a16b35`.

#### Matcher evaluation appendix

The student asked Claude Code to add the matcher comparisons as an appendix to the final writeup. The scope is one appendix slide after slide 10. Student review is pending.

Appendix A in the [writeup](../deliverables/final-project-writeup.pdf) is page 11. It is labeled as an appendix so slides 1–10 keep their numbering. It summarizes results from saved artifacts, with no new runs:
- D-1 at `8f3187a`: M-01 and M-08, 100/100 brute-force agreement, and the 5/15/30/50-rider greedy comparison (`eval/d1-matching.json`).
- Checkpoint 4 at `51019b7`: all 700 previews matched OR-Tools, with response p95 for each roster family (`eval/shared-pickup-checkpoint-4-independent.jsonl`).
- Three planted defects: the greedy substitution, the residual-edge mutant with 97/100 mismatches, and the no-route control.

The slide notes that optimality is relative to GroupRide's detour estimates. All five footer links at `58c9a61` returned HTTP 200. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf confirmed 11 pages, the appendix text, and unchanged text and links on pages 1–10. PDFKit thumbnails of pages 1–10 are identical. The export has Git blob `87efc0de8e50`.

The student then asked for an easier-to-follow version. The revised appendix replaces the three tables with three question cards, each with one headline number:
- "Never worse than greedy": 109 vs 116 riders seated at 15 riders, and greedy costlier on 24 of 32 equal-coverage rosters (summed from the D-1 size classes).
- "800 / 800 matched an independent answer": 100 brute-force cases at `8f3187a` plus 700 OR-Tools previews at `51019b7`.
- "97 / 100 caught a broken Bellman–Ford": 3,552 s vs 3,007 s, which is 18% more.

A speed line and the estimates caveat follow. The footer names both revisions and links four artifacts. The hand-worked fixtures, the per-family table and the greedy and no-route controls are omitted from the slide but remain in the linked results and above. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf confirmed 11 pages and that pages 1–10 are unchanged in text and links. PDFKit thumbnails of pages 1–10 are identical. The export has Git blob `d615fb04ea25`.

The student pointed out that "109 riders" could be misread as a single roster, since no roster exceeds 50 riders. The first card now reads "Across ten 15-rider rosters (150 riders), greedy seated 109 and mine seated 116." Layout, pages 1–10 and all links were re-verified as above. The export has Git blob `741257b0ed33`.

The student then asked to return to tables that a first-time viewer can read. The appendix now has three numbered tables, each with a question title and a one-line explanation:
1. **Greedy comparison.** Riders per roster, total riders across the 10 rosters, seated by each matcher, riders greedy left behind (0/7/3/1), and greedy costlier among equal-coverage rosters. A note explains why some riders go unseated in both.
2. **Optimality checks.** Rows for 100 brute-force rosters and 700 OR-Tools rosters, each with its source of the right answer, plus a note defining “matched”.
3. **Planted bugs.** What each broken matcher did and whether the checks caught it: greedy swap, residual-edge mutant at 97/100, and the no-route control at 100/100.

The footer names the source revision of each result and links five artifacts. Chromium confirmed the slide fits its bounds, and the rendered slide was inspected. pypdf confirmed 11 pages and that pages 1–10 are unchanged in text and links. PDFKit thumbnails of pages 1–10 are identical. The export has Git blob `71216665282d`.

#### Final writeup review corrections

The student asked Codex to correct the appendix’s greedy coverage label and its attribution of the 700 reference objectives, make John and Jill an optional follow-up to the tested Austin demo, and commit the writeup changes. Student review is pending.

The appendix labels `0`, `7`, `3`, and `1` as the number of fewer riders seated by greedy, which matches exact coverage minus greedy coverage in the four D-1 size classes. The 700-case row credits OR-Tools and the separate exact calculation for the shared-origin family. Slide 1 and the README put the John and Jill registrations after the detour-limit and guest departure cases and give no expected total for the optional extension. [D-1 results](../eval/d1-matching.json) · [Reference generator](../scripts/shared-pickup/reference-objectives.py) · [Live walkthrough](../README.md#rehearse-the-live-austin-presentation)

Chromium checked the bounds of the revised cover and appendix. PDFKit verified all 11 pages and retained link targets, and pages 2–10 matched in extracted text and rendered thumbnails. The writeup export has Git blob `0224f0000c63`. No application tests or live routing ran for this documentation change.

#### Retire organizer workspace authentication

The student asked to retire the organizer workspace after reviewing its role in the live-address workflow. The scope is link-based trip creation and management, removal of workspace controls and organizer cross-trip features, and preservation of existing trips, guest links, remembered pickups and same-trip estimates. The starting revision is `a75a9c7` with pre-existing document and lockfile edits. Student review is pending.

The working diff removes organizer workspace routes, controls and cross-trip lookup and persistence. Trip creation keeps the original keyed receipt protocol, and the public dashboard and preview responses retain detours and attribution while suppressing detailed routing diagnostics. The preview and commit services still validate stored address evidence. Legacy workspace tables and associations were left in place. [Current contract](ARCHITECTURE-v2.md#current-organizer-access-and-reuse) · [Cookie-free browser case](../tests/e2e/workflow.spec.ts)

The first PostgreSQL run caught four cases where an address edit returned 500 because the location history insert lost its sixth bound value in the diff. Restoring it fixed the address-history upgrade and three matrix shape and handoff cases. The full PostgreSQL rerun passed 334 cases. The first browser run still waited for the removed recovery button in two address entry helpers. Those obsolete waits were removed before the browser rerun.

The scoped ISSUE-126 PostgreSQL rerun passed publication with 240 ms left. The production build, lint, typecheck, `git diff --check`, two setup tests, 482 unit tests and 80 matching tests passed. All integration checks used the designated local test database and fictional addresses or loopback provider replies.

Chromium passed 53 of 54 cases on the corrected rerun, including cookie-free creation, opening and saving through the private organizer link in a fresh browser, a 404 from the former workspace API, guest registration and departure, and opt-in pickup reuse. The remaining fixture workflow still expected the old “3 fetched” diagnostic on the organizer page. After changing its assertion to verify that the diagnostics are absent, the targeted production Chromium rerun passed. No live Geoapify calls or demo database resets ran.

ISSUE-169 updated the address responsiveness probe to read routing summaries from persisted previews after the timed window. The fixture needs seven cars for 50 riders at one stop and therefore costs seven charges of 230 seconds. Probe blob `631d78c0` passed in an isolated output directory. It observed 100 distinct, freshly computed previews, all with 50 riders and a cost of 1,610 seconds. The cold preview fetched 1,070 logical legs, and the later previews reused them with zero fetched legs. Competing p95 was 18.2 ms, 6.3 ms above idle. The historical tracked measurement remains available.

## Checkpoint D pilot preparation

The student asked Codex to proceed from committed C (`2b50353`). This episode covers D1 attribution on suggestions, previews and saved estimates, and preparing the Geoapify search path against fictional provider responses. Live L-19 measurements depend on the owner’s L-18 project and credit confirmation. Student inspection is pending.

**L-18 display check.** Production Chromium displayed linked Geoapify and OpenStreetMap credit and a fictional municipal source credit on suggestions, the preview, the saved plan and a reload. The disclosure was visible before typing. The browser made zero external requests. This test substitutes live-format provider metadata into fixture responses. [Browser case](../tests/e2e/address.spec.ts)

**L-19 rehearsal.** A counting loopback server accepted three autocomplete requests with the US filter and limit of five. Only the two participant searches carried the venue bias. Each query returned one selectable building after wrong-number, foreign, city-only and out-of-range answers were rejected. The real selection, registration and preview services produced one assignment costing 100 seconds after two matrix calls. With routing disabled, a seat reduction reused three legs, saved the plan, replayed the same key and reloaded the assigned dashboard. A subsequent search 429 blocked the routing adapter from sending another matrix call. These are observations with fictional data. [PostgreSQL rehearsal](../tests/concurrency/live-search.integration.test.ts)

**Verification on the working diff over `2b50353`.** Node 24 lint, typecheck and the production build passed. The npm scripts passed setup 2/2, matching 71/71, unit 443/443, database 1/1, concurrency 250/250 and Chromium 25/25. Relevant Git blob prefixes are `0a5f7de0c7fa` (search adapter), `3925450d3dcc` (shared limiter), `37a040b13009` (loopback rehearsal) and `493679ecb722` (browser checks).

**Live gate (L-18).** The owner confirmed a dedicated free/no-card project with 3,000 daily credits, a dashboard baseline of 0 used today, and a combined cap of 20 credits for the two small trips. The server can load the API key and its independent signing secret. The authorized L-19 run uses public buildings, fictional participants and one driver and passenger per region, followed by a disconnected seat reduction, rematch, commit, receipt replay and reload. Record the final provider dashboard reading separately from calculated usage.

### Austin and Seattle live pilot

The owner reported 0 credits used today before dispatch and approved up to 20 for two small trips. The local demo database initially lacked usable address generation state. The first attempt stopped before any provider dispatch. The normal additive `npm run db:migrate -- demo` completed, verified the zone dataset and preserved the existing demo data. Both trips ran through GroupRide’s search, registration, routing, publication and commit services on the D working diff over `2b50353`. Only fictional participant names and published building addresses were used.

| Region and local demo trip | Search latency for venue / driver / pickup | Cold preview latency | Directed live estimates in seconds, driver→pickup / pickup→venue / driver→venue |
|---|---|---|---|
| Austin · `1a4dfde7-f2eb-48aa-aca3-d2e1429f825f` | 802 / 524 / 577 ms | 973 ms | 51 / 376 / 427 |
| Seattle · `b0ff7968-6258-44aa-92d1-75a2d031c3b1` | 1,182 / 2,159 / 2,384 ms | 929 ms | 81 / 258 / 339 |

The run selected the first selectable building matching each planned street address, city and ZIP. All six selections had building precision and credited OpenStreetMap contributors. Each cold preview fetched three legs in two successful matrix requests and matched the passenger. The two routed legs summed exactly to the direct route in each case, giving zero incremental seconds. These are individual service latency observations. [Planned public buildings](ARCHITECTURE-v2.md#checkpoint-d-pilot-preparation)

For each trip the runner disabled routing, reduced the driver from two seats to one, and rematched. Each rematch reused all three legs and fetched zero. Both saves succeeded and retrying the same key returned the original receipt. Independent reads of the two preview rows per trip confirmed identical directed observations and timestamps. A fresh production server with routing off and the provider key disabled served both saved assignments to Chromium. Reload preserved the passenger–driver pair and the linked Geoapify and OpenStreetMap credits, with no external browser requests.

**Usage.** Six successful autocomplete requests plus four successful local matrix requests (1×1 and 2×1 for each city) give **12 calculated credits**. The returned distances incurred zero distance surcharges. The owner reported 0 credits both before the run and on the first post-run check. The pilot finished around 8:54 p.m. Central on November 24 (02:54 UTC on November 25). On November 25 the owner confirmed the pilot total of 12 credits, matching the calculation. [Technical closeout](#checkpoint-d-technical-closeout) [MyProjects usage statistics](https://myprojects.geoapify.com/help/) The larger Austin group run was outside this two-trip budget authorization. [Autocomplete pricing](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/) · [Matrix pricing](https://apidocs.geoapify.com/docs/route-matrix/)

### Checkpoint D technical review

Independent review covered the working diff over `2b50353`, including all four untracked files. Lint and typecheck passed. The D PostgreSQL rehearsal passed (1/1), and a clean copy of the tracked and untracked source built and passed the L-18 Chromium workflow (1/1). The full-suite counts above are the implementer's results. All additional probes used fictional provider replies or read-only inspection of the two documented pilot trips.

The built search and preview HTTP routes shared a cooldown in both directions. After a search 429, the next cold preview returned 503 `ROUTING_QUOTA` with a nine-second retry hint and zero matrix dispatches. In a fresh process, a matrix 429 stopped the next search with 503 `ADDRESS_PROVIDER_UNAVAILABLE` and the same hint. Read-only demo database queries confirmed one saved assignment at zero additional seconds and one applied save receipt per trip. Within each trip the rematch preserved all three leg records, including timestamps. The new review spent zero provider credits.

| Finding | Independent observation | Verification needed for closure |
|---|---|---|
| ISSUE-083 | A synthetic autocomplete request through the installed Next.js 16.4.6 fetch wrapper and an in-memory tracing provider put the dummy API key, query and venue bias in both the span name and the `http.url` attribute. The probe used no external collector. | Check both provider transports with recording enabled and assert that credentials, query and coordinates stay out of recorded spans and fetch logs. |
| ISSUE-084 | The real search service received stub buildings numbered `12`, `12 1/2` and `99`. An ordinary `12 Example Street` query signed only the exact building. A `12 1/2 Example Street` query also signed only number 12. With `Example Hall, 12 Example Street` it signed all three. | Assert the correct signed candidate and reject incompatible numbers for each form. |
| ISSUE-085 | Holding the sole test pool connection before a slow provider reply delayed dispatch to 1.36 s after search entry. The service then returned HTTP status 200 at 5.71 s. | Exercise one absolute five-second deadline across both waits and confirm that expired work cannot dispatch later. |
| ISSUE-086 | The pre-entry notice names the search text and venue bias sent to Geoapify. For routing it says only that estimates use selected coordinates. The matrix transport sends driver, pickup and venue coordinates to the provider. | Verify the pre-entry disclosure names the recipient and identifies the routing inputs. |

The saved trips substantiate the functional pilot. The first reported dashboard reading remains zero against 12 calculated credits. Project Statistics for both dates and A-10 independent student inspection remain outstanding.

### Checkpoint D review corrections

The student requested corrections for ISSUE-083–086 on the D working diff over `2b50353`. This episode covers provider trace and log privacy, complete house-number matching before signing, a single search deadline, and explicit routing disclosure. Verification uses synthetic markers, loopback provider responses and the designated PostgreSQL test database. D signoff, usage reconciliation and A-10 student inspection remain open.

| Finding | Correction and verification on the uncommitted diff over `2b50353` |
|---|---|
| ISSUE-083 | Both adapters use a shared Node HTTP transport (production HTTPS), blob `076ba1a8e54d`. A synthetic control URL appeared in the installed Next.js 16.4.6 span name, its `http.url` attribute and the full-URL development log. The loopback provider received the dummy key, query and bias for autocomplete, and the dummy key and endpoint coordinates for routing. None of those markers appeared in recorded spans, fetch metrics or logs. [Regression](../tests/concurrency/provider-privacy.integration.test.ts) |
| ISSUE-084 | The search adapter (`dbbb636d342d`) compares the complete number with the provider's structured `housenumber` before signing. Against five competing buildings, the service signed only `12 1/2` for the fractional query and only `12` for `Example Hall, 12 Example Street`. Using each token to create a trip confirmed its street in PostgreSQL. The same check covers case-insensitive suffixes, ranges, attached ½, and a named building followed by a street and ZIP. [Signing and storage regression](../tests/concurrency/live-search.integration.test.ts) |
| ISSUE-085 | The search service (`71d98bfe5900`) shares the route's absolute deadline. A real 1.4-second wait for the only pool connection followed by a partial provider body produced `ADDRESS_PROVIDER_UNAVAILABLE` inside the original five-second budget's test tolerance (4.8–5.7 seconds). The upstream socket closed and the pool served the next query. Canceling a pool wait or allowing the signing-key wait to expire resulted in zero provider requests after release. [Deadline regressions](../tests/concurrency/live-search.integration.test.ts) |
| ISSUE-086 | The picker (`395dd2b7b468`) explicitly names Geoapify as the recipient of the selected driver start, passenger pickup and venue coordinates for driving estimates. The production Chromium case checks the visible notice before entering the venue and still checks attribution on suggestions, preview, save and reload. [L-18 browser case](../tests/e2e/address.spec.ts) |

Two additional offline probes checked the deadline boundaries. A stalled incoming JSON body returned HTTP 503 `ADDRESS_PROVIDER_UNAVAILABLE` at 5,004 ms and canceled the stream. In a separate process with HTTPS dispatch intercepted, filling all five limiter slots with roughly 500 ms left on a search budget made the adapter exit at 5,004 ms with zero dispatches.

On the corrected working diff, Node 24 lint, typecheck and the production build passed. The suites passed setup 2/2, matching 71/71, unit 443/443, database 1/1, concurrency 254/254 and production Chromium 25/25 (796 tests). The new trace regression is blob `122dc48fa92e`, the expanded PostgreSQL rehearsal is `124e76d8b31d`, and the Chromium specification is `f96202aa1cc2`.

The correction run used zero live provider requests. The owner’s November 24–25 Statistics check across all project keys and the A-10 student inspection are separate pending items.

### Checkpoint D correction review

Independent review on the working diff over `2b50353` verified the Next.js fetch privacy fix, the shared deadline and the routing disclosure. Lint, typecheck and the 54 tests in the live-search, provider-privacy and Geoapify integration files passed. A clean copy of the source built and passed the L-18 Chromium workflow. A loopback TLS check also exercised GET and POST through the production transport. An incomplete request body sent to the built search route returned HTTP 503 `ADDRESS_PROVIDER_UNAVAILABLE` after 5,012 ms. The original fractional and named-venue address regressions passed.

**ISSUE-084 reopened.** A separate PostgreSQL probe gave the search service four fictional buildings on Example Street, numbered `12`, `12-B`, `4B` and `99`. The review checked which suggestions had signed tokens, created a trip with the indicated token and reloaded its street from the database.

| Search | Buildings with a signed token | Street saved and reloaded |
|---|---|---|
| `12 Example Street` | `12` | `12 Example Street` |
| `12-B Example Street` | All four | `99 Example Street` |
| `12 Example Street, 4B` | `4B` | `4B Example Street` |
| `12 Example Street, Apt 4B` | `12` | `12 Example Street` |

The number parser treats an unrecognized hyphenated letter suffix as an unnumbered query. Its reverse scan of comma-separated parts can also choose an apartment identifier as the primary number. Verify both cases at the signing and storage boundaries before closing the issue. The review used zero live provider requests. The owner’s L-19 credit reconciliation and A-10 student inspection remain pending.

### Primary street number follow-up

The student asked Codex to correct reopened ISSUE-084 on the D working diff over `2b50353`. This episode covers hyphenated suffixes, trailing apartment identifiers, clarification when a single primary number cannot be determined, and verification through signing, storage and the picker. Tests use fictional addresses and the designated test database. D remains open.

The parser (`98082eeb40d0`) distinguishes a full street number from a subsequent apartment identifier. The Geoapify adapter (`bba0d3a178b8`) compares that number against the structured `housenumber` before signing. The fixture adapter uses the same clarification rule. For competing primary numbers or unsupported numeric forms, the search route returns `INVALID_INPUT` and the picker displays the correction prompt.

| Query against fictional buildings 99, 4B, 12B, 12 and 12-B | Only signed choice and street reloaded from PostgreSQL |
|---|---|
| `12-B Example Street` | `12-B Example Street` |
| `12 Example Street, 4B` or `12 Example Street, Apt 4B` | `12 Example Street` |
| `12-b Example Street, 4B` | `12-B Example Street` |
| `4B Example Street` | `4B Example Street` |
| `12B Example Street` | `12B Example Street` |

The same signing path retained the fractional, named-venue and range controls. With only competing buildings available, a request for `13-B Example Street, 4B` returned an empty list. For ambiguous input the HTTP route returned 400 `INVALID_INPUT` with a prompt to enter one building number and street name. The provider stub recorded zero requests in those cases. [Signing, storage and route regressions](../tests/concurrency/live-search.integration.test.ts)

The first browser run found two alert elements because Next.js exposes a separate route announcer. The assertion now reads the alert inside the venue picker. In production Chromium, entering two numbered streets cleared the old venue, displayed the clarification, and left Create trip disabled after pressing Enter. Selecting the corrected street enabled creation again. All 26 browser workflows passed. [Browser regression](../tests/e2e/address.spec.ts)

On the uncommitted working diff over `2b50353`, Node 24 lint, typecheck, the production build and 800 tests passed (setup 2, matching 71, unit 444, database 1, concurrency 256, Chromium 26). The signing and HTTP regressions are in blob `e71c4228eb1b`, and the browser regression is in `a2ca85f1cdf5`. This follow-up used zero live requests. Independent verification of ISSUE-084, the owner’s L-19 Statistics reconciliation and A-10 student inspection remain pending.

### Independent review of primary street numbers

On the D working diff over `2b50353`, all six live-search integration cases passed. They exercised the original fractional and named-venue cases and both previously reported wrong-building cases through signing, saving and PostgreSQL reload. Lint and typecheck passed. A clean source copy built and passed both production Chromium cases selected for this review. The clarification cleared the prior choice, disabled Create trip and allowed a fresh selection. L-18 attribution also passed. The implementer's full run covered 800 tests.

Separate review probes used the search route with a fictional Geoapify response. For the grid-number query, five buildings on the same fictional road had different structured house numbers. The test registered a passenger with one of the signed tokens and read the stored pickup back from PostgreSQL.

| Query | Observed result |
|---|---|
| `12-B Example Road` and `12 Example Road, 4B` | Only building `12-B` and building `12`, respectively, had a signed token. |
| `N6W23001 Example Road` | All five buildings were signed, including the exact match. A passenger registered with the number 99 token reloaded at `99 Example Road`. USPS documents this form of primary number. [Publication 28, Appendix D3](https://pe.usps.com/text/pub28/28apd_004.htm) |
| `12 Example Road - 99 Other Road` | The provider received one request. The search returned 200 and signed building 12 despite the two distinct street addresses. |
| `Studio 54 Theater` and `7-Eleven` | Both searches returned 400 `INVALID_INPUT` before dispatch. In each case the stub was configured to return a building with that exact name. The `Studio Theater` control dispatched once and returned a signed choice. |

ISSUE-084 remains open for the wrong-building and competing-address cases. ISSUE-087 tracks legitimate named venues rejected by numeric parsing. Matching the complete alphanumeric primary number, or asking before signing an unsupported address, closes the first failure path. The named-place case needs its own regression so that tightening the address rule preserves searches by name. Review used zero live provider requests. L-19 dashboard reconciliation and A-10 student inspection remain pending.

### Grid pickups and numeric venue names

The student requested corrections for ISSUE-084 and ISSUE-087 on the checkpoint D working diff over `2b50353`. This episode covers exact alphanumeric pickup numbers, clarification for competing streets, and lookup of named places containing digits. Verify with fictional provider responses through the search route, passenger registration and PostgreSQL reload. Checkpoint D remains open for independent review and the owner’s L-19 reconciliation.

Before the implementation changed, four focused regressions failed on their original conditions. The grid search signed five choices, the spaced dash returned 200, and both reported venue names returned 400. All provider responses were fictional.

| Review case | Observed route or storage result |
|---|---|
| `N6W23001 Example Road` | Five buildings included a partial number, a transposed number, and number 99 with the requested address in its display name. Only the exact structured number produced a signed pickup. Its token registered a passenger who reloaded at `N6W23001 Example Road`. The lowercase grid after a venue prefix and the digit-leading grid `6W220` also reloaded correctly. A missing grid number yielded zero suggestions. |
| `12 Example Road - 99 Other Road` | HTTP 400 `INVALID_INPUT` asked for one building and street. The response contained no suggestions and the provider received zero calls. Grid numbers on either side of a dash and a split grid number were also exercised. |
| `Studio 54 Theater` and `7-Eleven` | Each search dispatched the original text once. Only the exact structured venue name received a token, which created a trip that reloaded with the expected venue at `42 Example Road`. Competing answers included a similar name and an address whose display text echoed the query. |

The test also saved and reloaded `1-800-Flowers` and exercised a venue name that could be parsed as a street address. For `F45 Training`, one candidate had house number F45 and another had the exact venue name at number 42. The route asked for clarification. An explicit quoted-name search sent the unquoted name to the provider, signed only the exact venue and reloaded number 42. An initial clarification rule interrupted the pilot rehearsal when the provider repeated the query as a name on both correct- and wrong-number buildings. The correction preserves the full-number match in that case. All 11 focused integration cases then passed. [Route and storage regressions](../tests/concurrency/live-search.integration.test.ts)

In production Chromium, the picker asked for clarification for both comma-separated and dash-separated streets. Enter left Create trip disabled. A fresh selection using the corrected street or the quoted venue name enabled creation again. Node 24 lint, typecheck and the production build passed. The suites passed setup 2/2, matching 71/71, unit 444/444, database 1/1, concurrency 261/261 and Chromium 26/26, totaling 805 tests. [Browser regression](../tests/e2e/address.spec.ts)

The implementation is the working diff over `2b50353`. The classifier is blob `b052a25210aa`, the Geoapify adapter is `8e073ea77ceb`, and the route and storage regressions are `f8bfb2535a7f`. This episode used zero live provider requests. Independent verification, the owner’s L-19 credit reconciliation and A-10 student inspection remain pending.

### Independent review of grid pickups and numeric venues

Independent review of the working diff over `2b50353` passed lint, typecheck, all 11 live-search cases and the provider-privacy regression. A clean source copy built and passed two production Chromium cases covering clarification, recovery through a fresh selection, and L-18 attribution. The grid pickup, `Studio 54 Theater` and `7-Eleven` signed and reloaded correctly. ISSUE-087's original lookup failure is closed. The full 805-test count is from the implementation run.

An independent probe used the search route, a fictional provider and the designated PostgreSQL test database. It created a trip with each sole signed choice and reloaded the venue. It exercised two changes to the controls:

| Control | Variation | Observed outcome |
|---|---|---|
| `12 Example Road - 99 Other Road` returned 400 with zero dispatches. | Enter `12 Example Road, Austin, TX - 99 Other Road, Dallas, TX`. | One dispatch, HTTP 200, only `12 Example Road` signed. The first address could be saved and reloaded without clarification. |
| For `F45 Training`, the provider returned the exact venue at `42 Example Road` and an unnamed building at `F45 Other Road`. The route returned 400 asking for clarification. Quoting the name saved the exact venue. | Append `, Austin, TX` to the unquoted query and keep the same provider replies. | HTTP 200. Only the unnamed building at `F45 Other Road` was signed. It could be saved and reloaded. |
| Use the same bare `F45 Training` control. | Add a third provider result at `17 Training`. | HTTP 200. The only signed and reloaded choice was again `F45 Other Road`. No individual result had both the street `Training` and the number `F45`. |

ISSUE-084 remains open because splitting on commas before checking street separators loses the second address in these fully qualified inputs. ISSUE-088 tracks the new ambiguity check. Compare the name independently of the city and state, and require any evidence for an exact street address to come from one eligible result with both the matching number and street. As a locality control, `Studio 54 Theater, Austin, TX` signed and reloaded the exact venue. Review made zero live provider requests. L-19 credit reconciliation and A-10 student inspection remain pending.

### Locality and venue ambiguity corrections

The student requested corrections for ISSUE-084 and ISSUE-088 on the uncommitted D working diff over `2b50353`. Codex will test competing fully qualified addresses before dispatch, and verify that a named venue and a numbered street are distinguished using evidence from individual eligible provider records. The episode uses fictional responses, the designated PostgreSQL test database, and the production picker on loopback. D remains open for independent verification and L-19 credit reconciliation.

Before the fix, the four new regression cases returned HTTP 200 where the reviewer expected 400. These included the fully qualified competing addresses, both reported F45 variants, and a control with a city-level result carrying the desired house number and street.

| Route input or provider variation | Outcome after correction |
|---|---|
| `12 Example Road, Austin, TX - 99 Other Road, Dallas, TX` | HTTP 400 `INVALID_INPUT`, no suggestions and zero provider dispatches. A separate classifier probe clarified all 42 combinations of three first addresses, two second addresses and seven separators. All five addresses were accepted individually. |
| `F45 Training, Austin, TX` with the exact venue at 42 Example Road and an unrelated building at F45 Other Road | HTTP 400 with the exact-name clarification and no signed choices. |
| Bare `F45 Training` with an additional building at 17 Training | HTTP 400. The number on one building and the street on a different building could not establish a match. A city-level result with both fields also failed to establish a selectable street address. |
| Quoted venue or confirmed street | `"F45 Training", Austin, TX` sent the unquoted name with the locality and saved only the venue at `42 Example Road`. Adding an eligible building with number F45 and street Training made the unquoted query sign and save only `F45 Training`. The tests reloaded each saved venue from PostgreSQL, including when the unrelated F45 building was still present. |

The pilot rehearsal still supplies decoys whose names echo the query. Its three fictional addresses now have consistent search text and structured streets so that a successful street lookup has both pieces of evidence on the intended building. The original number, grid, apartment, quota and disconnected workflow checks remain in that suite. [Route and storage regressions](../tests/concurrency/live-search.integration.test.ts)

Node 24 lint, typecheck and the production build passed. All 808 tests passed (setup 2, matching 71, unit 444, database 1, concurrency 264, production Chromium 26). Chromium confirmed that entering both city-qualified addresses cleared the old venue and kept Create trip disabled through Enter. Selecting the quoted venue with a city and state enabled creation again. The browser regression is blob `2dda0171c3dc`. [Picker workflow](../tests/e2e/address.spec.ts)

The uncommitted working diff is based on `2b50353`. The classifier is blob `8d8fb3d8c7dc`, the adapter is `e98df934aff8`, and the route regressions are `5219e9c189ad`. The correction run used zero live provider requests. Independent verification of ISSUE-084 and ISSUE-088, the owner’s L-19 Statistics reconciliation and A-10 student inspection remain pending.

### Independent review of locality and venue ambiguity

The reported corrections passed on the working tree over `2b50353`. The Austin–Dallas query separated by a dash returned 400 before dispatch. Both previously reported F45 variants asked for clarification. Quoting the venue and adding a literal street match to the provider results produced the expected saved venues in separate tests. Lint, typecheck, 15 focused search and privacy integration cases, a clean-copy production build and both selected Chromium cases passed. The full 808-test run is the implementer's result. This review made zero live provider requests.

Additional route probes used fictional provider results and the designated PostgreSQL test database. Each row described as saved was read back through the trip dashboard service.

| Variation | Observed response |
|---|---|
| `12 Example Road, Austin, TX, or 99 Other Road, Dallas, TX` | One dispatch, HTTP 200 and a single signed choice. The saved venue reloaded at `12 Example Road, Austin, TX`. A single address ending in `Portland, OR 97201` also passed. |
| `2500 I-35 Frontage Road, Austin, TX` and `12 US-183 Highway, Austin, TX` | Both single addresses returned 400 before dispatch. Both were classified as addresses on the prior reviewed source. Typing `I 35` in the first query produced one dispatch and saved the provider's `2500 I-35 Frontage Road`. |
| `F45 Training, Austin, TX` with only `F45 Other Road` and `17 Training` in the reply | One dispatch and HTTP 200. Only `F45 Other Road` was signed and it persisted on reload. Adding the exact venue name at `42 Example Road` to the same two replies produced the expected clarification. |

ISSUE-084 remains open. The separator check treats a hyphen inside a highway name as the start of another street, and skips the word `or` directly after a comma. ISSUE-088's two original probes pass, but signing still depends on whether the exact venue appears in the provider reply. Its absence permits a house-number-only match for the same ambiguous query. Test with the venue added and removed while keeping both decoys fixed.

One additional control documents the behavior of literal street comparison. With a single building at `24 West Example Street`, the query `24 W Example St` signed that address when the provider omitted its name. With the same building named `24 W Example St`, the route asked for clarification and quoting the name recovered the same venue. This is a useful control for future changes to street comparison.

L-18 stays passed. L-19 credit reconciliation and A-10 student inspection remain pending.

### Highway searches and independent street matching

The student requested fixes for the latest ISSUE-084 and ISSUE-088 reproductions and verification against prior corrections. On the D working tree over `2b50353`, exercise comma-separated alternatives, single highway addresses and the same provider results with the venue present and absent. Verify dispatch, signing and PostgreSQL reload using fictional addresses, then run the existing checkpoint suites. D stays open for independent review and L-19 reconciliation.

Nine focused route regressions failed against the previously reviewed implementation. The comma-plus-“or” pair returned 200, both hyphenated highways returned 400, and a matching number still allowed a building on another street when the exact venue was absent.

| Input or change to the provider reply | Observed correction |
|---|---|
| `12 Example Road, Austin, TX, or 99 Other Road, Dallas, TX` | HTTP 400 `INVALID_INPUT` with zero provider calls and no signed choice. Combinations with the two highways also clarified. |
| `2500 I-35 Frontage Road, Austin, TX` and `12 US-183 Highway, Austin, TX` | Each search dispatched once and signed only the requested building. Both saved and reloaded through PostgreSQL, with and without the provider echoing the address as a venue name. The spaced `I 35` and Oregon ZIP+4 controls also passed. |
| `F45 Training, Austin, TX` with only `F45 Other Road` and `17 Training` | HTTP 200 with an empty list. Adding the exact venue at `42 Example Road` prompted for clarification. Quoting the name signed and saved that venue. Adding the genuine street match signed and saved only `F45 Training` with either set of results. |
| `24 W Example St` and a building at `24 West Example Street` | The unquoted query saved the correct building both with and without an echoed venue name. Matching recognizes common directional and suffix abbreviations in position. A different number or another street with number 24 received no token. |

The classifier regression uses seven individual addresses and 294 ordered two-address combinations, including highways, grid and fractional numbers, ranges, apartment identifiers, and an Oregon state/ZIP. A separate PostgreSQL control caught an intermediate regression where an inline `Apt 4B` was compared as part of the street and prevented selection. The classifier now removes a labeled trailing unit using the same unit syntax it accepts after a comma. [Classifier regressions](../tests/unit/location-query.test.ts) · [Search and storage regressions](../tests/concurrency/live-search.integration.test.ts)

Two negative controls used isolated copies and the exact source revisions from the previous review. Restoring only the former classifier (`8d8fb3d8c7dc`) failed all seven paired-address cases. Restoring only the former adapter (`e98df934aff8`) with the corrected classifier failed all three venue-removal cases by returning a signed decoy. The competing-address route test still passed in that copy.

On the final working tree, lint, typecheck, the production build and all 822 tests passed (setup 2, matching 71, unit 452, database 1, concurrency 270, production Chromium 26). Chromium verified that the comma-and-“or” pair clears the old selection and keeps Create trip disabled until a fresh choice. The source blobs over `2b50353` are `cc2928243abb` (classifier), `dea664efc212` (adapter), `3fbdcb9b9eac` (route and storage regressions), `ffcfa24b0ef5` (classifier regressions) and `3214d8990888` (browser). This episode used zero live provider requests. Independent verification, the owner’s L-19 reconciliation and A-10 student inspection remain pending. [Browser workflow](../tests/e2e/address.spec.ts)

### Independent review of highway and street matching

Reviewed the D working tree over `2b50353`, including the untracked classifier (`cc2928243abb`) and search adapter (`dea664efc212`). On Node 24, lint, typecheck, all eight classifier tests (including the 294 pairs), and all 21 live-search and provider-privacy integration tests passed. A clean copy built and passed both selected Chromium workflows for clarification and L-18 attribution. The implementer ran the full 822-test suite. This review made zero live provider requests.

A separate probe sent 22 requests through the search route with fictional provider replies and the designated PostgreSQL test database. For each of the 12 searches that produced a single signed choice, the review created a trip and read its venue back. The comma-plus-“or” Austin–Dallas pair returned 400 before dispatch. Each reported single I-35 and US-183 address signed and saved correctly. With just the two F45 decoys the route returned zero choices. Adding the exact venue prompted for clarification, quoting it saved that venue, and adding the genuine numbered street saved its own building. The abbreviated `24 W Example St` worked with and without a provider name. These results close ISSUE-088.

| Remaining finding | Route observation and control |
|---|---|
| ISSUE-089 · Locality without a preceding comma | The fictional provider returned the same building with number `12`, street `Example Road`, city `Austin`, state `TX` and ZIP `78701`. The search `12 Example Road, Austin, TX 78701` signed that building and the saved venue reloaded. Removing the comma after `Road`, removing both commas, or entering `12 Example Road 78701` produced HTTP 200 with zero suggestions after one dispatch each. A separate run against the previous reviewed source signed and reloaded that building for all four spellings. The current adapter compares the full street component, which still contains the locality or ZIP for these inputs. Compare any locality suffix against the same candidate’s structured fields and retain the split-record rejection. |
| ISSUE-084 · Direction before a state highway | Both `24 N TX-35 Frontage Road, Austin, TX` and the `North` spelling returned 400 before dispatch. The same search with the direction omitted and the spaced `N TX 35` control each signed and reloaded their corresponding fictional building. The classifier recognizes the hyphen after a state code only at the start of the street, so a preceding direction makes `35 Frontage Road` look like a second address. Cover the direction and state code together while keeping actual pairs on the clarification path. |

L-18 remains passed. L-19 still awaits the owner’s November 24–25 project Statistics across all keys to reconcile 12 calculated credits with the first reading of zero. A-10 student inspection remains pending.

### Directional highways and locality without commas

The student authorized a bounded correction for ISSUE-084 and ISSUE-089 if it fits the current search design. Verify the directional state-highway spellings and the city and ZIP forms through classification, signing and PostgreSQL reload. Exercise conflicting provider records and the earlier competing-address and F45 controls. The checks use fictional responses and the designated test database. D remains open.

Before the implementation changed, both directional route tests returned HTTP 400, and the missing-comma test received an empty list for a building that the fully comma-delimited control had just saved. Both new directional cases also failed in the classifier suite.

| Case | Observed result |
|---|---|
| `24 N TX-35 Frontage Road, Austin, TX` and the `North` spelling | Each dispatched once per search and saved and reloaded the street with the north prefix. The building on South TX-35 and the wrong-number building received no token. Two complete addresses joined by “, or” still returned 400 before dispatch. The classifier suite covered nine standalone inputs and 504 ordered pairs. |
| `12 Example Road Austin, TX 78701`, `12 Example Road Austin TX 78701` and `12 Example Road 78701` | Each signed exactly one building and reloaded as `12 Example Road, Austin, TX 78701`. Removing that building left zero choices. A wrong street, number, city or ZIP on a different record could not supply a missing field. The full state name and abbreviated street also resolved. |

The application changes are confined to the classifier and Geoapify candidate comparison. The classifier preserves the direction on a state route. To infer where a street ends, the adapter compares trailing fields against one provider row, then checks the remaining full street. A literal street already delimited by a comma keeps the prior behavior. [Classifier](../src/locations/house-number.ts) · [Adapter](../src/locations/geoapify.ts) · [Signing and storage tests](../tests/concurrency/live-search.integration.test.ts)

The uncommitted fix over `2b50353` is identified by blobs `58783a285992` (classifier), `f609db01385e` (adapter), `232d7d9d19df` (route and storage tests) and `ff0319591818` (classifier tests). Node 24 lint, typecheck and the production build passed. All 827 tests passed (setup 2, matching 71, unit 454, database 1, concurrency 273, production Chromium 26). The route suite also verified an Oregon multiword city with an apartment and ZIP+4, and repeated the F45 venue-present and venue-absent controls with an attached locality. This correction used zero live provider requests. Independent verification of ISSUE-084/089, L-19 reconciliation and A-10 student inspection remain pending.

### Independent review of directional highways and attached localities

Reviewed the working diff over `2b50353`, including classifier `58783a285992` and search adapter `f609db01385e`. Node 24 lint, typecheck, all 10 classifier tests with 504 paired-address checks, and all 24 focused live-search and provider-privacy integration tests passed. A clean copy built and passed the two selected Chromium workflows for clarification and L-18 attribution. The full 827-test run is the implementer’s result.

A separate probe sent 22 search requests with fictional provider replies to the real route and saved and reloaded the 11 single signed choices on the designated PostgreSQL test database. All three Austin city/ZIP forms selected the expected venue and returned zero choices when the street and locality occurred on different buildings. Both `N TX-35` and `North TX-35` signed only the northbound street, and pairing either with a second address returned 400 before dispatch. The F45 decoys, clarification and quoted venue controls also passed.

| Open issue | Independent reproduction and controls |
|---|---|
| ISSUE-089 · Florida state and ZIP discarded | Given only a building at `12 Example Road, Miami, OK 74354`, the query `12 Example Road Miami FL 33101` signed that building and the saved venue reloaded in Oklahoma. With only `Miami, FL 33102` in the reply, both `Miami FL 33101` and `Miami, FL 33101` signed and saved the wrong ZIP. Returning both Florida ZIPs signed both. Spelling out `Florida` signed only the correct ZIP and returned zero when it was absent. The unit parser consumes `FL 33101` as a floor identifier before the adapter checks locality. The previous reviewed source returned zero choices for the Oklahoma row. |
| ISSUE-084 · Oregon route mistaken for an alternative | Both `24 N OR-99 Frontage Road, Eugene, OR` and the `North` spelling returned 400 with zero provider calls. Removing the direction signed and saved the corresponding `24 OR-99 Frontage Road` building. Highway normalization exposes `or 99` to the alternative-address check. The previous reviewed source also rejected the directional query. |

An independent classifier check substituted each of the 50 state abbreviations into the same synthetic inputs. Only `OR` rejected the single directional highway. Every version with a genuine second street asked for clarification. Only `FL` dropped the final ZIP from the inline city/state/ZIP input. The review made zero live provider requests. L-18 remains passed. The owner’s L-19 credit reconciliation and A-10 student inspection remain pending.

### Florida postal codes and Oregon route numbers

The student asked Codex to correct ISSUE-089 and ISSUE-084 on the D working tree over `2b50353`. Reproduce the wrong Miami selection and the directional Oregon highway rejection, then verify the correct building, wrong and missing results, floor syntax, and competing streets through offline tests and PostgreSQL reload. D stays open for independent review and L-19 reconciliation.

Before the correction, the route returned a signed Oklahoma building for the inline Miami query. The two hyphenated directional Oregon inputs and a spaced directional control returned 400. The new classifier cases also failed on the Oregon highway and on Florida’s missing ZIP.

| Regression | Outcome after correction |
|---|---|
| `12 Example Road Miami FL 33101`, `12 Example Road Miami, FL 33101` and the fully comma-delimited form | Each returned zero suggestions for the Oklahoma building alone or the wrong Florida ZIP alone. With the exact building among the decoys, only its token could be selected, and it saved and reloaded as `12 Example Road, Miami, FL 33101`. The same checks covered spelled-out Florida, an explicit floor, sparse rows, a conflicting city or state, and a ZIP+4 selection. |
| `24 N OR-99 Frontage Road, Eugene, OR` and the `North` spelling | Each dispatched once per search and signed only the matching building, which saved and reloaded from PostgreSQL. A spaced directional route also worked. The route number stays attached to the code during the check for a second street. |

The classifier table covers ten standalone addresses and 630 ordered pairs. A separate regression checks the directional highway, a genuine pair, and both inline and comma-delimited state/ZIP text for every US state abbreviation. An additional offline probe crossed all 50 codes with 16 compass spellings and both hyphenated and spaced route numbers. It accepted all 1,600 single highways and clarified all 1,600 when a second numbered street was appended. For a locality ending in a ZIP, signing now requires the corresponding structured fields on the same building even if the street has its own comma. Earlier positive fixtures that queried a ZIP now include the matching postal fields. [Classifier regressions](../tests/unit/location-query.test.ts) · [Signing and storage regressions](../tests/concurrency/live-search.integration.test.ts)

The uncommitted revision over `2b50353` has blobs `d9dc99d8be31` (classifier), `70b18f47d596` (adapter), `61090160c6b4` (classifier tests) and `087e8d2aef11` (signing and storage tests). Lint, typecheck, the production build and all 834 tests passed on Node 24 (setup 2, matching 71, unit 456, database 1, concurrency 278, production Chromium 26). This episode used zero live provider requests. Independent verification of ISSUE-089 and ISSUE-084 and the owner’s L-19 reconciliation remain pending. A-10 student inspection is separate.

### Independent review of the Florida and Oregon corrections

Reviewed the uncommitted D classifier `d9dc99d8be31` and adapter `70b18f47d596` over `2b50353`. On Node 24, lint, typecheck and all 456 unit tests passed, including the 630 paired-address checks and all 50 state abbreviations. All 29 focused search and privacy integration tests passed. A clean copy built and passed the two selected Chromium workflows for address clarification and L-18 attribution. The full 834-test run is the implementer’s result.

A separate probe exercised the real search route with 29 fictional provider scenarios on the designated PostgreSQL test database. It saved and reloaded all 14 single signed choices. The original inline and comma-delimited Miami queries rejected the Oklahoma and wrong-ZIP buildings, and signed only the matching Florida building. Both `FL 4` and `Floor 33101` worked with that postal address. Both directional Oregon spellings and the spaced directional control signed the northbound building. Pairing each with a second numbered street returned 400 before dispatch. ISSUE-084 closes on this revision. The F45 decoy and quoted-name checks also passed.

| Finding | Observation and control |
|---|---|
| ISSUE-089 · A country suffix bypasses the locality check | With only `12 Example Road, Miami, OK 74354` in the reply, `12 Example Road, Miami, FL 33101` returned zero suggestions. Appending `, USA` or `, United States` signed the Oklahoma building, and its venue reloaded there. When both buildings were present, appending `, USA` signed both. The explicit state without a ZIP (`12 Example Road, Miami, FL`) also allowed the Oklahoma choice. The exact-street shortcut skips locality validation whenever the locality’s last word is not a ZIP. The previous reviewed adapter also allowed the country-suffix case. |
| ISSUE-090 · A single structured state field can hide the correct building | For the same street, city and ZIP, a provider row containing only `state: "Florida"` produced no suggestion for the comma-delimited query ending in `FL 33101`. Writing `Florida 33101` signed and saved it. With only `state_code: "FL"`, the reverse occurred. Both fields are optional in the adapter schema. The previous reviewed source signed and reloaded the correct row in both cross-spelling cases. Compare equivalent US state names and codes before checking the row’s supplied locality. |

This review made zero live requests. L-18 remains passed. L-19 still awaits the owner’s November 24–25 project Statistics across all keys to reconcile 12 calculated credits with the first reading of zero. A-10 student inspection remains pending.

### General locality matching and state aliases

The student requested general corrections for ISSUE-089 and ISSUE-090 on the D working tree over `2b50353`. Reproduce the country-suffix bypass and both one-field state failures. Verify that each explicit qualifier is supported by one provider row, across ZIP and country variants, state names and codes, sparse and conflicting results, and PostgreSQL save/reload. Use fictional responses and keep checkpoint D open.

The five initial signing regressions all failed on the prior adapter. Its literal-street shortcut skipped a comma-delimited locality whenever its last word was not a ZIP. Its state comparison also needed the literal query spelling in a provider field. The correction checks the full street and every supplied locality component on one US result. The same check covers explicit qualifiers on named and free-text searches in both providers. The state crosswalk covers all 50 states, DC and five US territories. A provider’s original state spelling remains visible after save and reload. [Matcher](../src/locations/us-locality.ts) · [USPS Publication 28, Appendix B](https://pe.usps.com/text/pub28/28apb.htm)

The PostgreSQL regressions submit the reported Miami forms with the Oklahoma building alone, with conflicting or incomplete records, and with the exact Florida row among those alternatives. They check for zero suggestions in the first two cases and one signed selection that persists in the third. Oregon cases also cover inline ZIP and country, quoted and numeric names, and a free-text venue search. The unit table checks each state alias in both directions with three ZIP forms and four country endings. Another 480 pasted-address variants exercise every comma placement across five localities, with matching state representations, a conflicting city or state, and a changed ZIP. Existing highway and F45 positive fixtures now supply their actual city and state. The Chromium clarification case uses the catalog’s Fixtureville venue and also checks that asking for the same venue in Austin leaves Create trip disabled.

The uncommitted D revision over `2b50353` has source blobs `a8eb34096735` (locality matcher), `5524168cd884` (classifier), `0d6dfa8eb0c7` (Geoapify) and `26ab4156d53c` (fixture). The signing and storage tests are `d8680819ffc0` and the classifier and locality suite is `7418415ed215`. Lint, typecheck, the production build and all 847 tests passed on Node 24. Totals were setup 2, matching 71, unit 461, database 1, concurrency 286 and Chromium 26. Verification used zero live Geoapify requests. Both issues await independent verification. D stays open, L-18 passed, the owner’s L-19 credit reconciliation remains pending and the student’s A-10 inspection is separate.

### Independent review of locality matching and state aliases

Reviewed the D working tree over `2b50353` on 2026-11-25, including the new locality matcher `a8eb34096735`, classifier `5524168cd884` and live adapter `0d6dfa8eb0c7`. Lint, typecheck and all 461 unit tests passed, including the state crosswalk and 480 comma-placement cases. Docker Desktop was stopped on the first integration run and PostgreSQL refused the connection. After starting Docker Desktop and bringing up the existing Compose database, all 37 focused search and privacy integration cases passed. A clean copy built and passed the two selected Chromium workflows for address clarification and L-18 attribution. The full 847-test run is the implementer’s result.

A separate probe exercised 20 searches with fictional provider records and the designated test database. All 13 single signed choices were saved and reloaded. The Miami country-suffixed and state-only queries rejected Oklahoma, and both Florida name/code representations worked when only one field was present. An explicit Florida query rejected a provider row with contradictory state fields. The quoted venue also honored the Miami and Florida qualifiers.

| Finding | Independent result and control |
|---|---|
| ISSUE-089 · A city is discarded as a suite | For `12 Example Road, Ste. Genevieve, MO`, the only provider row was in Springfield, Missouri. The route signed that row and the saved venue reloaded in Springfield. Supplying both cities signed both. The numbered-address classifier consumes the entire city component as a suite before locality matching. A quoted venue search for the same city selected only Ste. Genevieve, and a genuine `Ste. 4B` still worked. |
| ISSUE-090 · Contradictory state fields can survive signing | A row containing `city: Miami`, `postcode: 33101`, `state: Florida` and `state_code: OK` was rejected for `12 Example Road, Miami, FL 33101, USA`. Omitting only the state from the query signed the same row and the saved address reloaded as `12 Example Road, Miami, OK 33101`. Agreement between the provider’s two state fields is checked only when the query supplies a recognized state. The single-field Florida control still saved correctly. |
| ISSUE-091 · City name read as a state | A provider row with city Washington, state DC and ZIP 20001 received zero suggestions for `12 Example Road, Washington, 20001, USA`. Both the explicit `Washington, DC 20001` and ZIP-only forms signed and reloaded that row. The locality matcher interprets the city as the state of Washington and rejects DC before considering an exact whole-city match. |

The review made zero live provider requests. L-18 remains passed. L-19 still awaits the owner’s November 24–25 Statistics across all project keys to reconcile 12 calculated credits with the initial reading of zero. A-10 student inspection remains pending.

#### Geographic scope of the three locality issues

On 2026-11-25, a Node 24 probe ran the current Geoapify search adapter against fictional building records for each of the 50 state codes. Across 350 searches, the transport returned one synthetic US building per call. The probe measured which candidates the adapter returned. It made zero live requests.

| Pattern | Outcome across the 50 state codes | Control |
|---|---|---|
| ISSUE-089 · A numbered address with `Ste. Genevieve` as the requested city | The adapter returned a building in a different city in 50/50 cases. | An ordinary mismatched city was rejected in 50/50. |
| ISSUE-090 · The provider state name contradicted its state code | A query giving only city and ZIP returned the inconsistent building in 50/50 cases. | Including its state code in the query rejected the contradiction in 50/50. |
| ISSUE-091 · The city had the name of a different state and the search supplied city and ZIP | The adapter dropped the matching building in 50/50 cases. | Including the building’s actual state restored it in 50/50. An ordinary city plus ZIP also worked in 50/50. |

These deliberately constructed records establish that all three behaviors are independent of the building’s state. The probe did not measure how often these inputs or provider records occur in real searches.

### Locality and unit ambiguity corrections

The student asked Codex to investigate and address ISSUE-089–091 on the D working tree over `2b50353`. Recheck the suite-like city, contradictory provider state fields and city names that match state names with fictional search replies. Preserve actual suite identifiers, explicit state checks and PostgreSQL save and reload. D remains open.

All three new signing tests failed against the prior source. The suite-like city and the conflicting-state row each received a token. The Washington, DC row received no suggestion. The correction keeps long alphabetic unit-like words in locality unless marked with `#`, screens inconsistent Geoapify state fields before any candidate or clarification logic, and accepts an exact city plus a verified ZIP even when the city also names a state.

The route regressions use the rejected row alone, then mix it with the valid row and save and reload the only signed selection. The controls cover inline locality, `Ste. 4B`, an explicitly supplied state, and searches by street, unqualified text and quoted venue. The unit table repeats the locality patterns using all 50 state codes, DC and five territories and checks a wrong ZIP and a conflicting explicit state. These fixtures establish behavioral coverage across states.

Source blobs on the uncommitted D diff are `a60387a3d433` (classifier), `44ba58ba85a1` (locality matcher) and `9fc0e4485556` (adapter). Test blobs are `dd9cbd38bb53` (route and storage) and `4cdb50c9ec2c` (unit).

Lint, typecheck, the production build and all 850 tests passed on Node 24. Totals were setup 2, matching 71, unit 461, database 1, concurrency 289 and Chromium 26. Verification used zero live Geoapify requests. D stays open for independent verification and the owner’s L-19 credit reconciliation. A-10 student inspection remains pending.

### Independent verification of the three shared search rules

On 2026-11-25 the reviewer checked the uncommitted classifier `a60387a3d433`, locality matcher `44ba58ba85a1` and Geoapify adapter `9fc0e4485556` over `2b50353`. Lint, typecheck, 461 unit tests and 40 focused search and privacy integration cases passed. The PostgreSQL regressions verified signing and reload for the original reports, including rejection when only the unsuitable building was available. The implementer’s full run covered 850 tests, the production build and Chromium.

An independent probe exercised the production search adapter with fictional provider replies. It ran 23 searches for each of 50 states, DC and five territories, for 1,288 passing checks and zero live requests.

- ISSUE-089 uses the syntax of the unit identifier. Searches for `Ste. Odile`, `Ste Marie` and `Suite Meadow` accepted the matching city and rejected another city. `Ste. B7`, `Unit B`, `Floor 17` and `Suite #Cedar` worked as unit designators. Unmarked `Suite Cedar` did not select the building.
- ISSUE-090 screens provider rows before creating candidates or checking for an ambiguous venue. Numbered streets, city-and-ZIP searches, free text and quoted names all rejected conflicting state fields and accepted the consistent control.
- ISSUE-091 uses the candidate’s exact city and ZIP. The probe rotated the state name used as the fictional city across all 56 jurisdictions. The correct ZIP and an explicit matching state succeeded. A wrong ZIP or an explicitly conflicting state failed.

The three issues are closed on this diff. L-18 remains passed. Checkpoint D still awaits the owner’s L-19 credit reconciliation. A-10 student inspection is separate.

### Checkpoint D technical closeout

On 2026-11-25 the owner confirmed that Geoapify recorded **12 credits** for the combined Austin and Seattle pilot. This matches the 12 calculated from six autocomplete requests and four matrix requests, within the approved cap of 20. The earlier dashboard reading of zero was provisional. The owner’s confirmation closes L-19. [Pilot measurements](#austin-and-seattle-live-pilot)

**D passed its technical gate on the uncommitted working diff over `2b50353`.** L-18 passed the account and attribution checks. L-19 demonstrated both trips, including the disconnected rematch, save, receipt replay and reload. All search review findings are closed. A-10 independent student inspection remains pending. [Search verification](#independent-verification-of-the-three-shared-search-rules)

## Checkpoint C implementation

On 2026-11-24 the student asked Codex to start checkpoint C from clean `main` at `8ece067`. The first bounded work item is C1 (L-13): implement the Geoapify matrix adapter, drive it through a counting loopback provider, and verify publication and failure behavior. Student inspection is pending.

C2 starts on the C1 working diff. Codex will exercise one live workload per trip, handoff of settled cells, race-safe publication and an absolute deadline across provider and PostgreSQL waits (L-14–L-16).

For C3 Codex will wire preview generations to the waiting organizer’s UI, deliver delayed responses in Chromium, and measure the separate competing trip with a 20-driver/50-passenger address fixture on loopback (L-17).

| Check | Starting state and observed outcome |
|---|---|
| L-13 | A fictional one-driver, one-pickup trip used a counting HTTP stub. The two requests contained the exact pinned profile and submitted longitude/latitude pairs. The response preserved their IDs despite different returned snaps. Fractions produced `round(403.25 + 346.75 − 519.50) = 231`; a null time excluded the pickup. Refused credentials, quota, malformed cells, socket loss and a stalled body yielded 503, zero new preview rows and zero new receipts. A successful retry published once. [Integration cases](../tests/concurrency/geoapify.integration.test.ts) |
| L-14 / ISSUE-050 | While X’s old workload was held open, a same-version peer received 429. After X was canceled and Y acquired a seat, the successor waited for settlement, reused only P→V, fetched Y→P and Y→V, and published one row without X’s endpoint. Peak concurrent workloads for the trip was one. A second case interrupted an actual stalled body and retained a validated no-route observation. Separate trip and policy controls refused unrelated handoff. [PostgreSQL and counting-stub cases](../tests/concurrency/geoapify.integration.test.ts) · [Permit scope check](../tests/unit/routing-permit.test.ts) |
| L-15 | Two fixture publishers computed different costs (60 and 120 seconds) and returned identical public results with one stored row. A roster edit during an HTTP batch gave the old publisher 409 and left zero rows. [Race cases](../tests/concurrency/geoapify.integration.test.ts) |
| L-16 | With a 900 ms injected budget, the test spent 450 ms at a routing barrier while holding either the sole pool connection or the trip row lock. Both returned 503 within the 1,200 ms watchdog, published nothing and recovered on the same pool. After a real publication COMMIT with an injected missing acknowledgement, retry returned the durable preview ID with no further upstream calls. [Deadline and recovery cases](../tests/concurrency/geoapify.integration.test.ts) |
| L-17 | The reducer and Chromium checks deliver delayed errors and successes across roster changes. A new request immediately disables Save and duplicate Preview. The current generation alone can finish loading, and a successful retry enables Save. [Reducer](../tests/unit/reducer.test.ts) · [Browser checks](../tests/e2e/address.spec.ts) · [Production fixture measurements](../eval/l17-responsiveness.json) |

**Observed verification on the working diff over `8ece067`.** On Node v24.22.3, `npm run lint` and `npm run typecheck` exited 0. Setup passed 2/2, matching 71/71, unit 441/441, database 1/1, concurrency 222/222 and Chromium 24/24, with no skips. The commands were `npm run test:setup`, `npm run test:matching`, `npm run test:unit`, `npm run test:database`, `npm run test:concurrency` and `npm run test:e2e`. Playwright built and started the production app on loopback. In the twelve-second browser deadline case, the server published successfully, the first response stalled, Save stayed disabled on timeout, and Retry returned the same preview ID.

`npm run eval:responsiveness -- --address` observed 20 active drivers, 50 active passengers and 100 distinct newly published previews with zero stored hits. The first fetched all 1,070 fixture legs. The other 99 recomputed using prior observations after capacity edits. Each seated 50 at 11,500 seconds (= 50 × 230). Across 475 competing GET/PATCH requests starting in the load window, p95 was **23.2 ms** versus **10.3 ms** idle, an increase of **12.9 ms**. Both limits (500 ms and +250 ms) passed with zero timeouts or errors. [Raw timings, sample counts and checks](../eval/l17-responsiveness.json)

The sparse-batch test initially failed because it assumed a target ordering after grouping. The correction checks each returned column against its submitted coordinate and original request index. The independent maximum-roster case checks all 1,070 indices. [ISSUE-075 regression checks](../tests/unit/matrix-batches.test.ts)

The loopback tests seed the Geoapify provider namespace on fictional test snapshots and use a dummy key. The responsiveness run uses the shipped fixture provider and real HTTP to the local app. Live address search, account usage and upstream latency await D. Human inspection of A-9 is pending.

The [course specification](../PROJECT_SPEC.md) requires the content below, but does not require separate documents for each category. These are working records for the final slide deck; DEL-3 does not require a separate written report.

### Checkpoint C technical review

Reviewed the uncommitted diff over `8ece067`. Lint and typecheck passed, as did setup (2/2), matching (71/71), unit (441/441), database (1/1) and concurrency (222/222). An isolated production build passed all 22 address and zone Chromium workflows, including both new L-17 cases. The two other Chromium cases are covered by the implementer’s 24/24 run. The retained L-17 raw samples reproduce p95 of 10.31 ms idle (200 requests) and 23.16 ms under load (475 requests), with zero timeouts. The 100 previews include one cold solve and 99 covered rematches.

- **ISSUE-076, L-14.** Held the first preview after its two loopback matrix responses fully settled. Changed only driver capacity twice. A barrier confirmed both newer requests had read their respective versions and entered the permit wait before releasing the first. The requests returned 409, 409 and 200. The last response reported three required, three fetched and zero reused, and the provider saw four requests in total. The intermediate holder exited on its version recheck before copying its inherited observations. The next waiter replaced its handoff with that holder’s empty map.
- **ISSUE-077, L-13.** A counting-stub 503 carrying `Retry-After: 7` produced an application 503 with no retry header. The adapter parses the header but forwards it only for 429. Preserve the hint with the routing-unavailable classification.
- **L-16 control.** Held the sole pool connection while invoking a preview with its normal ten-second budget. The pool’s earlier acquisition timeout produced the expected retryable 503.

The additional probes used a temporary source copy, synthetic trips in the designated database and a loopback provider. C is in correction. A-9 student review is pending.

### Checkpoint C review corrections

The student asked Codex to address ISSUE-076 and ISSUE-077 on the reviewed, uncommitted C diff over `8ece067`. The bounded work is to reproduce both failures, preserve settled cells through successive permit holders, forward valid retry guidance on temporary provider failures, and verify the corrections using the counting loopback stub and the designated test database. A-9 independent student review remains pending.

**ISSUE-076.** The regression pauses v at publication after both provider responses have settled. A barrier at admission confirms v+1 is waiting before the second capacity edit and v+2 is waiting before v is released. Before the fix, all three statuses and the single database row were already correct, but both original rectangles appeared twice in the stub log. After the fix, the two older requests returned `409 STALE_VERSION`. The latest returned 200 with three reused cells, zero fetched cells and the expected 231-second assignment. PostgreSQL held exactly its preview ID at v+2. Each permit now owns a copy of matching-policy observations before its version recheck. An intermediate stale exit can hand them on, and the current holder filters them against its roster and validated evidence. [Counting-stub regression](../tests/concurrency/geoapify.integration.test.ts) · [Permit and policy scope](../tests/unit/routing-permit.test.ts)

**ISSUE-077.** After one successful rectangle the stub returned 503 on the second. Before the fix the application dropped Retry-After values of both 7 and 0. Afterward each response preserved the interval, the `ROUTING_UNAVAILABLE` code and the 503 status. The HTTP-date cases used a fixed receive time and returned seven seconds. Negative, fractional, malformed and missing hints produced no retry header. Every case left zero published rows. The existing quota test still requires `ROUTING_QUOTA`, its seven-second hint and zero further provider calls during cooldown. [Loopback cases](../tests/concurrency/geoapify.integration.test.ts)

**Fix revision.** Uncommitted working diff on `8ece067`. The verified Git blob prefixes are `71799daafce9` (permit), `7b655fd8a170` (preview service), `0d1676ac25bb` (adapter error), `49b4ef490671` (Geoapify transport) and `c3ef94705f9b` (PostgreSQL regressions).

**Observed rerun.** Node 24 `npm run lint` and `npm run typecheck` exited 0. The full `test:setup` (2/2), `test:matching` (71/71), `test:unit` (441/441), `test:database` (1/1), `test:concurrency` (232/232) and `test:e2e` (24/24) npm suites passed with zero skips. Playwright built and served the production candidate. The L-17 timings above are retained from the original run. Provider traffic during correction testing used the loopback stub. Checkpoint signoff and A-9 student review are pending.

### Verification of the C corrections

On the working diff over `8ece067`, lint, typecheck, an isolated production build, setup (2/2), matching (71/71), unit (441/441), database (1/1) and concurrency (232/232) passed. The 24 Chromium cases were last run by the implementer. The real PostgreSQL and loopback tests confirmed the original ISSUE-076 and ISSUE-077 reproductions. In an isolated copy, removing the inherited permit map made the three-version test send two extra matrix requests. Removing 5xx retry-hint forwarding failed all five expected-header cases. The four invalid or missing-hint controls still passed.

- **ISSUE-078.** Paused the cold one-driver preview after both rectangles were decoded and before publication. Lowered the only driver's capacity to zero. The successor immediately published an empty plan, but an independent SQL read found zero retained legs despite all three observations having settled. Released the old preview (409), restored two seats, and turned routing off. The rematch returned 503 ROUTING_UNAVAILABLE. Already-settled eligible legs can be copied without waiting for any pending upstream work.
- **ISSUE-079.** Two loopback 503 responses each supplied a valid hint seven seconds after the injected receive time. Both lost their header. One used `Sun Nov 06 08:49:37 1994`, the other `Saturday, 01-Jan-50 00:00:07 GMT` with a 2050 receive time. The parser accepts only the space-padded asctime spelling for days below ten and relies on the JavaScript century pivot for RFC 850 dates. [HTTP-date grammar and year rule](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7)

The zero-seat handoff blocks C signoff. A-9 student review and D1 remain pending.

### Zero-seat handoff and legacy retry-date corrections

The student asked Codex to correct ISSUE-078 and ISSUE-079 on the reviewed C working diff over `8ece067`. This episode covers immediate publication with eligible settled observations, seat restoration during an outage, and legacy Retry-After parsing against the receive time. Verification uses fictional trips, a loopback provider and the designated test database. Checkpoint signoff and A-9 review are pending.

**ISSUE-078.** Before the fix, a real PostgreSQL read of the zero-seat preview returned an empty leg array. After the fix, the same preview published while the first publisher was still paused. Its public result reported zero matches and zero required legs. The private evidence contained the three original directed durations (403.25, 346.75 and 519.5 seconds). The old publisher returned 409 when released. Restoring two seats with routing off returned 200, assigned the passenger at 231 seconds and reused all three legs with the same endpoints and observation times. The counting stub received two calls in total. Separate controls covered a settled no-route with a second batch stalled, a canceled driver, precedence of stored evidence, rejection after a corrupt candidate, and trip and policy isolation. [PostgreSQL cases](../tests/concurrency/geoapify.integration.test.ts) · [Snapshot isolation check](../tests/unit/routing-permit.test.ts)

**ISSUE-079.** Before the fix, both reported legacy dates produced a 503 without a retry hint. Both now return `503 ROUTING_UNAVAILABLE` with `Retry-After: 7`. The same loopback suite verifies both single-digit asctime day spellings, crossing a century, exactly 50 years ahead and one second beyond, and rejection of mismatched weekdays and malformed padding. The RFC 850 parser expands the year against the supplied receive instant before checking the weekday and calendar date. [Loopback cases](../tests/concurrency/geoapify.integration.test.ts) · [RFC 9110 §5.6.7](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7)

**Correction revision.** Working diff over `8ece067`. Git blob prefixes identify the permit (`066309b4a5a2`), preview service (`691e77bcae33`), transport (`11a48353ac56`), PostgreSQL regressions (`3ce0c07a225c`) and permit unit test (`72774f6bb0cf`). The targeted command `npm run test:concurrency -- geoapify.integration --reporter=verbose` passed all 44 cases.

**Full verification.** On Node 24, `npm run lint` and `npm run typecheck` passed. The `test:setup` (2/2), `test:matching` (71/71), `test:unit` (442/442), `test:database` (1/1) and `test:concurrency` (244/244) npm scripts all passed. The `test:e2e` script built the production app and passed all 24 Chromium cases. That gives 784 passing checks across the six suites. The L-17 latency figures come from the [earlier run](#checkpoint-c-technical-review). No live provider credits were used.

### Independent review of the zero-seat and date fixes

Reviewed the working diff over `8ece067`. Lint, typecheck, an isolated production build, setup (2/2), matching (71/71), unit (442/442), database (1/1) and PostgreSQL concurrency (244/244) passed. The 24 Chromium results are from the implementer’s run. The original zero-seat case retained all three legs and restored a 231-second assignment offline. The submitted asctime, two-digit year, rollover and fifty-year boundary cases passed.

- **ISSUE-080.** Held a cold preview after both provider rectangles settled. Cut the only driver's seats to zero, then paused the first zero-seat successor after computation and before publication. Released the old holder (409) and let a second zero-seat successor publish first. Both successors returned the same successful preview. An independent SQL read found zero legs in its evidence. Restoring two seats with routing disabled returned 503 ROUTING_UNAVAILABLE after just two upstream calls in the whole scenario. The first successor had a private copy of the observations, but the later winner had none.
- **ISSUE-081.** A stub 429 supplied `Sat, 01 Jan 10000 00:00:07 GMT`. JavaScript's date round trip preserved this malformed string. The application forwarded 251606727486 seconds in Retry-After. An immediate second request returned the same delay and the stub still had only one call, confirming that the shared limiter had adopted the value. The IMF-fixdate year has exactly four digits. [RFC 9110 §5.6.7](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7)

Both additional probes used an isolated source copy and the designated test database. C signoff awaits the covered-publication race correction. The A-9 student review remains pending.

### Covered publication race and malformed cooldown corrections

The student asked Codex to address ISSUE-080 and ISSUE-081 on the reviewed C working diff over `8ece067`. This episode covers competing zero-seat publishers, offline seat restoration, and the shared limiter after a malformed Retry-After date. Checks use the designated PostgreSQL test database and a counting loopback provider. Independent C signoff and A-9 review are pending.

**ISSUE-080.** Before the fix, the test sequence passed when the first covered caller inserted the row and failed when the second caller inserted it. PostgreSQL returned an empty leg array in the latter order. After the fix, barriers forced each order after the superseded routing holder exited with 409. In both runs the two callers received identical 200 responses, and the single stored preview contained all three durations (346.75, 403.25 and 519.5 seconds). Restoring two seats with routing off produced one match at 231 seconds and reused the same three directed observations and timestamps. The stub counted exactly two calls per run. A separate permit test checks trip and policy isolation, inheritance by a newer version, and cleanup when the last publisher exits. [Race regressions](../tests/concurrency/geoapify.integration.test.ts) · [Handoff lifetime test](../tests/unit/routing-permit.test.ts)

**ISSUE-081.** Before the fix, the malformed year 10000 on a loopback 429 produced a retry interval of 251,606,727,219 seconds. The fixed adapter returned `503 ROUTING_QUOTA` with the malformed hint omitted. On the same limiter, a retry 999 ms later returned a one-second hint with the stub still at one call. At 1,000 ms the next preview reached the stub and succeeded. The test advances the monotonic clock without replacing the adapter. [Loopback regression](../tests/concurrency/geoapify.integration.test.ts) · [HTTP-date grammar](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7)

**Correction revision.** Uncommitted working diff over `8ece067`. Git blob prefixes identify the preview service (`f7bef52ec048`), permit (`995f5f55db68`), transport (`50c724feafce`), PostgreSQL regressions (`a0e8111e25fe`) and unit tests (`ca280144fa3b`).

**Verification.** On Node 24, `npm run lint` and `npm run typecheck` passed. The `test:setup` (2/2), `test:matching` (71/71), `test:unit` (443/443), `test:database` (1/1) and `test:concurrency` (249/249) npm scripts passed. The `test:e2e` script built the production app and passed all 24 Chromium cases. The six suites passed 790 tests in total. The L-17 benchmark figures are from the earlier run. No live provider queries ran.

### Independent C signoff review

The uncommitted candidate over `8ece067` passed technical review on loopback. ISSUE-080 and ISSUE-081 are closed. Independent student inspection of A-9 is pending.

- With either zero-seat publisher winning, PostgreSQL stored one preview with all three original leg estimates. Restoring seats with routing disabled assigned one passenger at 231 seconds. The provider received exactly two matrix calls.
- An independent failure probe held two covered publishers, let the older routing request exit, then caused the first covered publisher to fail before insertion. The database still had zero rows and the surviving peer had all three observations. That peer published successfully and the shared state cleared. The outage rematch reused all three legs.
- The malformed five-digit year on a 429 produced `503 ROUTING_QUOTA` with the upstream retry hint omitted. At 999 ms the limiter still blocked a call, and at 1,000 ms a new preview succeeded.
- In a temporary source copy, disabling publication sharing caused the later-arriving winner to store zero legs. Removing the four-digit year check forwarded a retry interval exceeding 251 billion seconds. The regression assertions caught both changes.

Lint, typecheck, setup (2/2), matching (71/71), unit (443/443), database (1/1) and PostgreSQL concurrency (249/249) passed. An isolated production build passed the 22 address and zone Chromium workflows. The two remaining Chromium cases were last run in the implementer’s 24/24 run. No live provider queries ran.

## Validation results — VR-1 through VR-3, RR-4

For each significant claim, retain the starting state, exact command/interaction, independently established expectation and derivation, actual output, and code/test/commit. Record failures and subsequent verification where relevant. Agent-reported success alone is not independent acceptance (AR-3).

The table maps all 38 IDs in the [acceptance contract](ARCHITECTURE.md#7-validation-and-demo-contract) to the named test or benchmark and its observed result. Run each linked suite with the npm command shown. The [candidate audit](#w6-candidate-audit) records the initial W5 reproduction. The [W6 review corrections](#w6-review-corrections) record the full rerun and strengthened U-02 check at `1a831f1`.

| Acceptance ID | Reproduction command and executable check | Observed result |
|---|---|---|
| M-01 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Two seated for cost 4. Greedy also seated two but cost 101. |
| M-02 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. One driver with two seats served exactly two of five compatible passengers. |
| M-03 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Both empty supply and zero capacity yielded zero matches and zero cost. |
| M-04 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. The missing edge was excluded and the zero-cost edge remained usable. |
| M-05 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Tied optima gave stable assignments across repeated and permuted inputs. |
| M-06 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Match count and cost agreed with exhaustive enumeration on all 100 tiny seeds. |
| M-07 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. The validator rejected duplicates, excess capacity, wrong totals, unknown members, missing partition members and incompatible pairs. |
| M-08 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. The only full plan seated two for cost 3. Greedy seated one for cost 1. |
| M-09 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Invalid inputs were rejected and inclusive seat/cost boundaries were accepted. The bounds regressions also exercised the maximum roster. |
| M-10 | [`npm run test:matching`](../tests/matching/matching.test.ts) | Passed. Production projection removed inactive participants. The independently summed assignment cost and match count agreed with the oracle. |
| C-01 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. One contending commit returned 200, the other 409. Disabling the version guard let both apply. |
| C-02 | [`npm run test:concurrency`](../tests/concurrency/preview-commit.integration.test.ts) | Passed. Canceling a driver after preview made commit return 409 STALE_VERSION and left zero assignments. |
| C-03 | [`npm run test:concurrency`](../tests/concurrency/preview-commit.integration.test.ts) | Passed. Adding a participant after preview made the old preview stale at commit. |
| C-04 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. Concurrent same-key driver and passenger registrations each produced one record and one version increment. |
| C-05 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. A terminal failure between plan DELETE and INSERT restored the prior plan and version. The original success receipt and new failure receipt both persisted. |
| C-06 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. Writes to trip B completed on a second connection while trip A’s row lock remained held. |
| C-07 | [`npm run test:concurrency`](../tests/concurrency/preview-commit.integration.test.ts) | Passed. Reducing capacity cleared the plan, advanced the version once and set needs_rematch. The replacement respected the new capacity. |
| C-08 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. A cancellation committed between dashboard reads. The original snapshot remained internally consistent. |
| C-09 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. An equivalent payload replayed, conflicting reuse returned 409, and a stale edit under a new key was rejected. |
| C-10 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. Retrying the original key after a later mutation replayed its stored response without another effect. |
| C-11 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. Current-version no-op edits and repeated cancellations preserved the version. Replaying registration left the participant inactive. |
| C-12 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) · [foreign-preview case](../tests/concurrency/preview-commit.integration.test.ts) | Passed. The foreign driver edit returned 404. Competing adds respected the 20-driver limit and inactive passenger records counted toward 50. The W6 addition also rejected a foreign preview at equal versions with 404 NOT_FOUND and preserved the target snapshot. |
| C-13 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. Changing the roster during preview computation produced 409 with zero stale preview rows. Retry published successfully. |
| C-14 | [`npm run test:concurrency`](../tests/concurrency/preview-commit.integration.test.ts) | Passed. Malformed IDs and extra commit fields were rejected. A superseded algorithm conflicted and invalid stored JSON produced an error without a trip mutation. |
| C-15 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. Concurrent cache misses returned the same stored preview ID and results. Only one row persisted and the trip version stayed fixed. |
| C-16 | [`npm run test:concurrency`](../tests/concurrency/races-recovery.integration.test.ts) | Passed. Transport loss, durable commit with a lost acknowledgement and confirmed rollback each discarded the connection. Same-key recovery produced one effective mutation. |
| C-17 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. Savepoint rollback preserved prior state. A waiting same-key retry replayed the terminal failure. Lost acknowledgement and failure-receipt persistence errors followed their distinct recovery paths. |
| C-18 | [`npm run test:database`](../tests/database.integration.test.ts) · [readiness](../scripts/check-readiness.ts) | Passed. App-role cost editing returned 42501. A retained-data cost change failed dataset validation and migration. Offline reset restored the fixture with a new trip ID. Readiness returned 503 DATASET_MISMATCH during drift. |
| C-19 | [`npm run test:concurrency`](../tests/concurrency/mutations.integration.test.ts) | Passed. Concurrent identical creates returned one trip ID. Conflicting input returned 409. A finalized failed creation replayed with zero trips created. |
| WF-1 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) · [persisted totals](../tests/concurrency/preview-commit.integration.test.ts) | Passed. Create, register, preview, save and reload preserved the named assignment and totals. |
| WF-2 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) | Passed. Changing availability cleared the saved plan and manual rematching saved a valid replacement. |
| WF-3 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) | Passed. Two tabs saw the same trip. A save in one made the other tab’s stale save request a review and refresh. |
| WF-4 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) · [persisted totals](../tests/concurrency/preview-commit.integration.test.ts) | Passed. A North driver and East passenger produced one persisted match at cost 7 through the service and the browser. |
| U-01 | [`npm run test:unit`](../tests/unit/reducer.test.ts) | Passed. Learning version 6 invalidated the version-5 preview. Delayed responses could not lower the version floor. |
| U-02 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) | Passed. After withdrawal and reload, the browser sent the original key and body, received the original applied receipt and preserved the withdrawn roster and trip version. [Negative control](#w6-review-corrections) |
| U-03 | [`npm run test:e2e`](../tests/e2e/workflow.spec.ts) | Passed. Unavailable session storage blocked writes before transmission while reading and previewing still worked. |
| U-04 | [`npm run test:unit`](../tests/unit/reducer.test.ts) | Passed. A matching finalized failure released the pending operation. Unknown outcomes and old-key replies preserved it, and Commit remained disabled while a write or refresh was pending. |
| P-01 | [`npm run eval:responsiveness`](../scripts/eval-responsiveness.ts) · [W6 run](../eval/w6/p01-responsiveness.json) | Passed. 100 fresh previews on the 20/50 fixture, zero cache hits. The competing client’s p95 was 12.5 ms (+1.7 ms over idle), with zero errors and timeouts. |

Earlier supporting checks from the W1 record:

| Claim/check | Input or reset state | Command / interaction | Expected result and independent basis | Actual output / artifact | Code / test / commit |
|---|---|---|---|---|---|
| Greedy-substitution mutant | M-01 and M-08 fixtures run through greedy | `npm run test:matching` | Greedy must fail M-01 (cost 101≠4) and M-08 (1≠2 matched); real optimizer passes both | Mutant failed both expectations; optimizer passed. Passed. | [mutant.test.ts](../tests/matching/mutant.test.ts) / W1 diff |
| Normalizer/fingerprint vectors | Fixed UUID, label (NFC/trim), timestamp (offset→UTC ms), integer (−0, bounds), canonical-JSON, and SHA-256 fingerprint vectors | `npm run test:matching` | Observed values match the pinned vectors; key order does not change the fingerprint; method/route changes do | All passed; create-trip fingerprint pinned to `3d70b8bc…d8885` | [contracts.test.ts](../tests/matching/contracts.test.ts), [normalize.ts](../src/contracts/normalize.ts) / W1 diff |
| Early solver timing | Dense 20-driver/50-passenger uncached instance, 100 samples after warmup | `npm run eval:matching` | Pure solver p95 well under the W5/P-01 100 ms target on this host | p95 ≈ 1.9 ms, median ≈ 1.7 ms on Node 24.22.3 (not the demo-machine gate) | [eval-matching.ts](../scripts/eval-matching.ts) / W1 diff |

## Agent work and human oversight — AR-1 through AR-3

Preserve at least two traceable agent-work episodes, including an actual consequential human correction, rejection, or redesign. Do not fabricate incidents or approvals. Students define objectives, invariants, scope, and acceptance criteria, inspect generated changes, independently check them, and decide what to retain. Agents may assist with bounded implementation/testing tasks.

| Episode | Specific bounded request | Resulting diff / commit | Observations and independent human checks | Human decision and reason |
|---|---|---|---|---|
| D-0: initial design | Flesh out the full architecture and propose alternatives, tradeoffs, and evaluation comparisons | [ARCHITECTURE.md](ARCHITECTURE.md), README, and this record; combined design diff retained in `e2510d7`, not a separate episode commit | At that draft: agent checked relative links and 27 planned check IDs, retained the original 17 IDs, confirmed the course spec was unchanged, and independently enumerated M-01 (2 matched/cost 4) and M-08 (2/cost 3). Human review remains pending; these are document/fixture checks, not application results. | Pending; proposed choices are not recorded as independently accepted |
| D-BASE: baseline selection | Choose a combination of existing and alternative components and finalize the initial design | [ARCHITECTURE.md](ARCHITECTURE.md), README, and this record; combined design diff retained in `e2510d7`, not a separate episode commit | Agent selected stored previews, specified retry recovery/response ordering, and revised comparisons. Agent document checks: 4 Markdown files, 10 local links resolve, balanced fences, 34 unique planned checks retaining all 27 previous IDs with C-13 explicitly revised, course spec byte-for-byte unchanged. Separate enumeration confirmed M-01 = 2/cost 4, M-08 = 2/cost 3, WF-4 = 1/cost 7. These are document/fixture observations; application checks have not run. | User requested finalization; independent human review of the selected details remains pending |
| D-CONTRACTS: review follow-up | Recommend solutions for the first three architecture review issues | [ARCHITECTURE.md](ARCHITECTURE.md) and this record; combined design diff retained in `e2510d7`, not a separate episode commit | Agent specified dataset lifetime/reset enforcement, global terminal receipts with savepoint rollback, and one reducer for version/preview state. Document checks passed: 38 unique planned checks retaining all 34 prior IDs, 11 local links resolve, balanced fences, clean whitespace diff, unchanged course spec. Added C-17/C-18/C-19/U-04 and strengthened U-01. Database/UI implementation and human validation have not run. | Recommendations documented; independent human acceptance pending |
| D-HANDOFF: implementation workplan | Create WORKPLAN.md with checkpoints/release gates so someone without prior context can resume, plus AGENTS.md if useful | [WORKPLAN.md](../WORKPLAN.md), [AGENTS.md](../AGENTS.md), and navigation/evidence updates; uncommitted documentation diff from `e2510d7` | Inspected the clean documentation-only baseline. Document checks passed: all 38 acceptance IDs assigned exactly once to W0–W5; 26 local links resolve; balanced fences; clean whitespace diff; unchanged course spec. All seven implementation checkpoints and four release gates remain unpassed. No application or runtime results. | User requested the handoff documents; independent review pending |
| A-1: W0 foundation | User asked to proceed with W0. Implement the scaffold, local PostgreSQL setup, migrations, seed/reset safeguards, and verify the W0 gate where tools permit. | W0 scaffold changes from `b88d98a` | The student ran the host setup, reported the C-18 failure, supplied the assertion output, and reran the corrected test successfully. Host logs confirm exit 0 for the rerun. [W0 setup verification](#w0-setup-verification) | Overall acceptance and rationale pending. The student verified C-18 on the host. |
| A-2: W1 matching and contracts | User asked to implement W1 only: shared input contracts/normalization vectors, pure greedy matcher, Bellman–Ford min-cost flow, feasibility validator, deterministic ordering, and the independent exhaustive oracle, and to verify M-01 through M-10 using the existing fixtures. A follow-up request asked to address four reviewer findings (ISSUE-008 through ISSUE-011) before W2. | W1 diff on `fc3817a`: `src/contracts/{normalize,index}.ts`, `src/matching/{types,greedy,mincostflow,validate,project,index}.ts`, `tests/matching/*`, `vitest.matching.config.ts`, `scripts/eval-matching.ts`, and `package.json` scripts | `npm run test:matching` passed 69/69 on the final reviewed diff ([closure verification](#w1-closure-verification)), with M-01=2/cost 4 and M-08=2/cost 3; the optimizer agreed with the independent oracle on the 100 retained seeds; the greedy mutant failed M-01/M-08; lint, typecheck, production build, and `test:setup` passed. Timestamp, mutation-contract, matcher-bound, and projection corrections were each reproduced as fixed. [W1 closeout](#w1-closeout) · [review follow-up](#w1-review-follow-up-corrections-and-verification) | Accepted W1 on 2026-11-23. My run matched my hand calculations: M-01 seats two for cost 4 (2 + 2), and M-08 seats two for cost 3 because B needs D1 and A can ride with D2. The public validators rejected the invalid departure, unknown driver zone, and blank passenger name, and accepted the valid passenger. |
| A-1 follow-up | Proceed with W0 live startup and readiness verification. Add a repeatable check on the disposable test database. | [Readiness script](../scripts/check-readiness.ts) and [app database selection](../src/db/pool.ts) in the W0 diff | Typecheck, lint, setup tests, and production build passed. The student ran and shared all three successful HTTP results. [Readiness check](#w0-readiness-check) | Student verified the readiness behavior on the host. Overall review and decision rationale remain pending. |
| A-3: W2 durable mutations | User asked to proceed with W2 in the current working tree: build the shared mutation helper first (global request-key lock → receipt lookup → trip lock → business savepoint → terminal receipt/commit), including ISSUE-006 (distinguish an explicit server-rejected commit from a lost acknowledgement); then consistent reads, create/register/edit/cancel/withdraw services and their JSON routes with normalization, bounds, error/outcome metadata, and dataset readiness; then the real-PostgreSQL C-04/C-09/C-10/C-11/C-12/C-17/C-19 checks. | W2 diff on `7483c57`: `src/contracts/errors.ts`, `src/db/{advisory-lock,transaction,pool}.ts`, `src/trips/{mutation,repository,service}.ts`, `src/app/api/http.ts` and the trip route handlers, `tests/concurrency/mutations.integration.test.ts`, `vitest.concurrency.config.ts`, and `package.json` scripts. [W2 closeout](#w2-closeout) | Database-free checks passed. The 21-case live suite passed, including C-17 failure replay under contention. [C-17 host evidence](#w2-c-17-racing-failure-coverage-closes-issue-019) | Student reported the original W2 failure and reran the suite. Independent acceptance of the W2 implementation (A-3) is pending; the technical gate is satisfied. |
| A-4: W3 complete workflow | User committed W2 (`eb1e864`) and asked to proceed with W3: snapshot→compute→version-checked preview publish, commit by preview ID via W2's helper, the minimal creation/roster/preview/saved-plan pages, one reducer for version/preview state, session-storage recovery, and the W3 checks. | W3 diff on `eb1e864`: `src/trips/{preview,commit}.ts`, preview/commit repository functions, `src/app/api/trips/[tripId]/match/{preview,commit}/route.ts`, `src/app/api/http.ts` (`runPreview`), `src/app/page.tsx`, `src/app/trips/{reducer,pendingStore}.ts`, `src/app/trips/[tripId]/page.tsx`, `tests/concurrency/preview-commit.integration.test.ts`, `tests/unit/reducer.test.ts`, `playwright.config.ts`, `tests/e2e/`. A review round then added the five corrections (ISSUE-021–025). [W3 progress](#w3-progress) · [corrections](#w3-implementation-review-corrections) | The final host run passed 36 concurrency checks, 33 unit tests and 12 Playwright cases, including WF-1 through WF-4 and U-02/U-03. Lint, typecheck, build pass; `npm run demo` and README walk-through added. The student opened the same trip in two tabs and saw matching previews. After saving in the first tab, reloading the second showed the saved plan. On the stale-save check the student saw “The trip changed. Review the refreshed state and resubmit.” | Accepted W3 as reviewed. The student based the decision on the saved plan persisting after reload and the review prompt when a second tab attempted a stale save. |
| A-6: W5 evaluation and scope defense | User committed W4 (`8f3187a`) and asked to proceed with W5: run the D-1 matching comparison (both algorithms on M-01/M-08, the 100 tiny oracle seeds, and 5/15/30/50-passenger sizes up to 20 drivers; zero fixture/oracle/invariant discrepancies; median/p95 pure solver time at the maximum bounds with warmup), the D-2 outside-lock-vs-long-lock preview experiment on real PostgreSQL with a controllable gate and a bounded watchdog (both variants preserve invariants; the stale long-lock preview's commit is rejected), and the P-01 responsiveness experiment on a production build (100 uncached max-size preview requests while a competing client reads/edits another trip; competing-request p95 and increase-over-idle measured). Retain seeds, sizes, cache status, environment, revision, and raw artifacts. | W5 diff on `8f3187a`: `scripts/eval-matching.ts` (D-1), `scripts/eval-concurrency.ts` (D-2), `scripts/eval-responsiveness.ts` (P-01), the three `eval:*` npm scripts, the eval-only test-DB-gated server telemetry (`src/trips/preview-telemetry.ts`, `src/app/api/eval/telemetry/route.ts`, instrumentation in `publishPreview`), and the retained artifacts `eval/d1-matching.json`, `eval/d2-concurrency.json`, `eval/p01-responsiveness.json`. [W5 closeout](#w5-closeout) · [fourth-round corrections](#w5-correction-verification-fourth-round) | After four review rounds, ISSUE-031–035 are closed. D-1 exact sizes (oracle 100/100); D-2 full blocking interval + exact `STALE_VERSION`; P-01 ends the window at preview completion (290 in-window / 110 excluded), requires a finite matcher duration per compute, and verifies the persisted 20/50 roster — the `roster`, `duplicate`, `preview`, and `edits` controls all fail; normal run competing under-load p95 12 ms, increase 1.7 ms. Full suites, lint, typecheck, build passed live. | The student approved the D-1 and D-2 judgments below and the following P-01 judgment. “I would accept the responsiveness evidence for the current scope. The benchmark used a trip with 20 drivers and 50 passengers and computed 100 distinct previews with zero cache hits. While that work ran, a client reading and editing another trip had a p95 latency of 12.5 ms, only 2.2 ms above idle. Both figures are within our targets of 500 ms and 250 ms, respectively. This supports the current roster limits on the tested machine. I would repeat the measurement before raising those limits or claiming similar performance with many simultaneous users.” The student chose to defer independent inspection until after the technical work. Before submission, record what they personally inspected or ran and what they observed. [P-01 results](../eval/p01-responsiveness.json) · [Decision record](#two-decisions--dr-1) |
| A-5: W4 races and failure recovery | User committed W3 (`9040695`) and asked to proceed with W4: add the controlled-concurrency and uncertain-commit integration coverage (C-01, C-05, C-06, C-08, C-13, C-15, C-16) against real PostgreSQL with separate clients, forcing interleavings with barriers/`pg_locks`/`pg_blocking_pids` and bounded watchdogs (no timing sleeps); distinguish a confirmed rollback from a lost commit acknowledgement; check connection cleanup and subsequent pool use; and prove the suite's sensitivity with a controlled commit-version-guard mutant that C-01 must detect, then restore the guard and pass again. Two review rounds then strengthened five checks (ISSUE-026–030) to drive the real code paths, including a third C-16 case that simulates a lost database acknowledgement after a durable commit. The [final verification](#c-16-fault-placement-resolved-in-the-suite) records the retained regression check. | W4 diff on `9040695`: `tests/concurrency/races-recovery.integration.test.ts` (10 cases) and four test-only seams — `__setCommitVersionGuardEnabled` (`src/trips/commit.ts`), `__setPublishBarrier` (`src/trips/preview.ts`), `__setCommitPlanMidHook` (`src/trips/repository.ts`), and `__setSnapshotBarrier` (`src/trips/service.ts`). [W4 closeout](#w4-closeout) · [corrections](#w4-technical-review-corrections) · [C-16 durable case](#w4-correction-c-16-durable-lost-acknowledgement-case) | After the corrections: `npm run test:concurrency` 46/46 (incl. the strengthened C-01/05/08/15/16 and the C-01 mutant), `npm run test:e2e` 12/12 (incl. WF-3), `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed live on the local test database. The mutant is test-sensitivity evidence, not the required real debugging story. | Pending: independent student review and decision. |
| A-7: Address checkpoint A (offline workflow and migration) | The student asked the agent to follow the WORKPLAN searchable-pickups sequence and implement checkpoint A: A1 schema upgrade and transactional generation reset, A2 fixture search and signed selections, A3 dual-mode create and register, A4 one complete offline trip in the browser; satisfy L-01–L-04 against real PostgreSQL and Chromium, preserve zone behavior, and record observations. Bounded to checkpoint A: no live provider, no leg reuse or retention (B), no deadlines or permits (C). | Working diff over `12aaab3` (uncommitted): `db/migrations/002_address_trips.sql`, `src/db/setup.ts`, `src/locations/*`, `src/routing/*`, `src/matching/address.ts`, `src/trips/{address-evidence,address-preview,address-roster}.ts` and mode-aware `{service,repository,preview,commit}.ts`, `src/contracts/{index,errors}.ts`, the cross-site check in `src/app/api/http.ts` and the eight write routes, `src/app/api/locations/search/route.ts`, `src/app/locations/LocationPicker.tsx`, the two pages, `data/fixture-places.json`, and eleven test files. [Checkpoint A closeout](#checkpoint-a-closeout) | Lint and typecheck exit 0. Setup 2/2, matching 69/69, unit 192/192, database 1/1, concurrency 104/104 (47 prior + 57 new), Chromium 22/22 (12 prior + 10 new), no skips. These are the counts after both rounds of review corrections ([first](#checkpoint-a-corrections), [second](#checkpoint-a-second-corrections)); the first closeout run had unit 158, concurrency 88 and Chromium 16. Eight sensitivity mutants were applied in the first round (seven caught, one undetectable because a second layer covers it) and more in the corrections round. One product defect was found and fixed by the author (ISSUE-053); the technical review then found six more (ISSUE-048, 054–058), all now fixed. | Pending: the student has not yet reviewed or run this work. |
| A-8: Address checkpoint B (independent verification, reuse and recovery) | The student committed checkpoint A and asked the agent to proceed with checkpoint B: B1 verify the address projection independently (L-05, L-06, L-10); B2 build trip-local leg reuse with zero-seat retention and verify cold-versus-reused equivalence, 2→0→2 seats through an outage, incremental cell counts, pruning and a cold rebuild after corrupt evidence (L-07–L-11); B3 validate reads and commits by SQL and serialized response (L-11, L-12). Bounded to B: no live adapter, permits, handoff or deadlines (C), no live search (D). | Working diff over `161df83` (uncommitted): `src/matching/address.ts` (retention), `src/trips/address-{evidence,preview,metrics}.ts`, `preview.ts`, `repository.ts`, `src/routing/{adapter,index}.ts`, `src/contracts/errors.ts`, and nine test files including `tests/matching/address-{reference,projection.compare}` and `tests/concurrency/address-{reuse,evidence-reads}.integration.test.ts`. [Checkpoint B closeout](#checkpoint-b-closeout) | Lint and typecheck exit 0. Setup 2/2, matching 71/71, unit 230/230, database 1/1, concurrency 199/199 and unit 435/435 after the second corrections, Chromium 22/22, no skips (counts after the technical review's corrections; the first closeout run had concurrency 144). 150 seeded scenarios agree with an independent reference and the exhaustive oracle. Sixteen mutants were caught in the first round, ten more in the corrections and six in the second corrections. One design gap was found by the author (ISSUE-064); the technical review then found five defects (ISSUE-065–069) and a sibling was found while fixing them (ISSUE-070), all fixed. | Pending: the student has not yet reviewed or run this work. |
| A-9: Address checkpoint C | The student asked Codex to start C. Verify the adapter, preview concurrency, shared deadline and waiting organizer on loopback (L-13–L-17). | Working diff on `8ece067` covering routing, preview, transactions, browser, tests and address evaluation. [C implementation and results](#checkpoint-c-implementation) | [Acceptance observations](#checkpoint-c-implementation) · [First corrections](#checkpoint-c-review-corrections) · [Follow-up corrections](#zero-seat-handoff-and-legacy-retry-date-corrections) · [Publication and cooldown corrections](#covered-publication-race-and-malformed-cooldown-corrections) | A-9 independent student inspection and decision pending. |
| A-10: Address checkpoint D | Start D after the independent C signoff. Prepare attribution and the two-region live pilot. | Working diff over `2b50353` covering autocomplete, quota sharing, attribution and the four review corrections. | [D pilot preparation](#checkpoint-d-pilot-preparation) · [Review corrections](#checkpoint-d-review-corrections) · [Primary number follow-up](#primary-street-number-follow-up) · [Grid pickups and numeric venues](#grid-pickups-and-numeric-venue-names) · [Locality and venue ambiguity](#locality-and-venue-ambiguity-corrections) · [Highway and street matching](#highway-searches-and-independent-street-matching) · [Directional highways and locality](#directional-highways-and-locality-without-commas) · [Florida and Oregon](#florida-postal-codes-and-oregon-route-numbers) · [General locality matching](#general-locality-matching-and-state-aliases) · [Locality and unit ambiguity](#locality-and-unit-ambiguity-corrections) | A-10 student inspection pending. L-18 and L-19 passed. The owner confirmed 12 credits for both trips combined. [Closeout](#checkpoint-d-technical-closeout) |

D-0, D-BASE, D-CONTRACTS, and D-HANDOFF record design/planning provenance. A-1 through A-6 are the retained implementation and evaluation episodes; A-4 (W3) is student-accepted, A-5 (W4) awaits independent student review. A-1 documents a student-reported failure that changed the C-18 test fixture. The student supplied the assertion and verified the correction. The student still needs to confirm their own correction decision and rationale for the course episode record. Agent-proposed redesigns are not recorded as human corrections.

### W6 candidate audit

Bounded request for this episode: reconcile the 38 acceptance IDs against executable checks and observed results, fill attribution and course records where evidence exists, document the reset-overlap limitation, and prepare course materials for student review. Verify the W5 candidate from a fresh checkout and add a focused check if a contracted behavior lacks coverage. Student decisions and external confirmations remain with the student.

On 2026-11-23 the reviewer cloned `2d4768b` with `git clone --no-local` into a temporary directory, copied the tracked `.env.example` to `.env`, and used Node 24.22.3. A lockfile install (`npm ci --offline --no-audit --no-fund`) used the host npm cache. The checkout had its own dependencies. An isolated Compose project started PostgreSQL on a new volume. Demo migration ran twice, followed by test migration. Playwright used Chromium installed in the host browser cache.

| Commands in the fresh checkout | Observed result |
|---|---|
| `npm run test:setup`, `test:matching`, `test:unit`, `test:database`, `test:concurrency`, `test:e2e` | 2/2, 69/69, 33/33, 1/1, 46/46 and 12/12 respectively. No skipped tests reported. |
| `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:readiness` | All exited 0. Production was ready, drift returned 503, and development was ready after offline reset. |
| `npm run eval:matching`, `npm run eval:concurrency`, `npm run eval:responsiveness` | D-1 agreed with the oracle on 100/100 seeds and solver p95 was 2.047 ms. D-2 passed both lock variants. P-01 counted 291 in-window competing requests, 100 distinct uncached previews and 100 finite matcher durations. Competing p95 was 11.7 ms (+1.5 ms). The repository retains the original W5 JSON files. |
| `npm run demo` | Reset the separate demo database, served the create-trip page and returned HTTP 200 with a ready status. The browser suite exercised the save/reload/rematch path on the test database. |

**C-12 verification delta.** The candidate already tested cross-trip driver references and record caps. The audit added an equal-version foreign-preview commit test to the preview/commit suite. With only that test overlaid on the candidate, the concurrency suite passed 47/47 and typecheck passed. The W6 candidate includes this regression and the acceptance map. The disposable Compose service was stopped after verification.

**Repository and course checks.** The configured GitHub repository’s metadata endpoint returned HTTP 200 without credentials on 2026-11-23. Public read access was observed. Team ownership, partner setup, Canvas submission and demo booking require student confirmation. A local scan of all refs through `2d4768b` inspected 134 reachable file blobs. Homework/handout/starter-code markers appeared only in repository instructions, the specification, workplan and evidence. No historical PDF paths were found. This is a path/content screen. Students must confirm the provenance of code, tests and data, including any material without those labels.

### W6 release-candidate verification

The student asked to proceed with W6. Retain the audit, focused C-12 regression and draft PDFs in Git. Reproduce that revision from a fresh clone and empty designated databases, verify all 38 acceptance IDs, and record the exact candidate and results. Student acceptance and submission remain pending.

On the first W6 candidate (`f306937`), 47/47 concurrency cases passed. Chromium passed 11/12. The lost-creation test sometimes asserted the committed ID while the pending banner was already visible but the intercepted POST had yet to finish. On that failure, closing the context disposed the pending response. The correction waits for the browser’s unknown-outcome alert, which is rendered after it consumes the simulated 503. The test still checks the original key, trip ID and persisted state. The verification below closes ISSUE-039.

An intermediate fix (commit `0bcd81c`) reached the expected 503 handler, but its alert selector also matched the Next.js route announcer. The final test waits for the exact recovery message.

**Technical outcome.** Candidate `5d86e5b` includes the C-12 cross-trip regression and ISSUE-039 test fix. A separate clean clone used only the tracked env example, Node 24.22.3, the lockfile, the host npm/Chromium caches and a new isolated PostgreSQL volume. The demo database was migrated twice and the test database once. Both began empty. All 38 architecture IDs have a row in the acceptance table. The original suites passed. The subsequent review below qualifies the U-02 result.

| Check | Observed on `5d86e5b` |
|---|---|
| Setup, matching, unit, database, concurrency and full Chromium suites | 2/2, 69/69, 33/33, 1/1, 47/47 and 12/12 passed, with zero skips. |
| ISSUE-039 regression | `npm run test:e2e -- --grep "a lost creation retries" --repeat-each=10` passed 10/10. |
| Lint, typecheck, production build and readiness | All exited 0. The readiness check observed healthy production, 503 on dataset drift and healthy development after reset. |
| Production demo database | `npm run demo` reset the demo database and served the creation page and health endpoint. Chromium replayed the three WF scenarios against the running demo on port 3000. All passed, including the cost-7 save/reload, rematch and stale-save prompt. |
| D-1 and D-2 | The solver matched the oracle on 100/100 seeds with zero discrepancies and a maximum-bound p95 of 1.936 ms. The long-lock run recorded a 28 ms blocking interval. Both stale-version checks passed. Historical artifacts are in `5c3525c:eval/w6/`. |
| P-01 | The 20-driver, 50-passenger run served 100 distinct uncached previews. Competing p95 was 12 ms and the change from idle was +1.4 ms, with zero errors or timeouts. Historical artifact is in `5c3525c:eval/w6/p01-responsiveness.json`. |

The initial verification marked R2 passed. The subsequent review reopened it for U-02. Student inspection, attribution confirmation, final template and submissions remain open under R3. The demo and isolated database service were stopped after verification.

### W6 technical review

Reviewed `2d4768b..5c3525c` from a fresh clone at `5c3525c` with Node 24.22.3, cached lockfile dependencies and Chromium, and a new PostgreSQL volume. Setup 2/2, matching 69/69, unit 33/33, database 1/1, concurrency 47/47 and Chromium 12/12 passed. The corrected lost-create case passed 10/10 repeats. Lint, typecheck, build and readiness passed. All three demo browser scenarios passed on port 3000 using the prior rehearsal’s temporary Playwright config. The isolated database service was stopped.

- **ISSUE-040 · U-02.** In the review clone, the passenger Retry handler was changed to clear the pending key, report success and refresh without transmitting a mutation. The existing [U-02 test](../tests/e2e/workflow.spec.ts) passed 3/3 repeats, and a database read found all three originally submitted passengers. The visible row and cleared banner therefore cannot establish receipt replay. A separate control that changed the retry name received 409 and failed the test. To close the finding, explicitly forward and confirm the first write, hide its success, reload, observe both keyed requests and compare their bodies. Verify the stored outcome, version and participant state after retry, including a cancellation between attempts. The skipped-POST control must fail.
- **ISSUE-041 · D-1 evidence.** The review run agreed with the oracle on 100/100 seeds, with zero discrepancies and maximum-bound solver p95 of 1.84 ms. The artifact at `5c3525c:eval/w6/d1-matching.json` retained four aggregate oracle counts. Individual inputs, objectives, feasibility and timing for the tiny seeds cannot be inspected in that run. Size-class entries include objectives and sizes, while runtime is summarized only for the separate maximum-bound batch. Retain the observations specified in [D-1](ARCHITECTURE.md#d-1-exact-matching-versus-greedy) when regenerating the artifact. D-2 passed both variants. P-01 served 100 distinct fresh previews with 100 finite matcher durations and competing p95 of 12.4 ms (+1.9 ms over idle).
- **ISSUE-042 · Clean-checkout instructions.** Before dependency installation, the first README command block passed setup 2/2 and then failed with `vitest: command not found`. Matching passed 69/69 after `npm ci`. The standard [browser config](../playwright.config.ts) starts port 3100 and resets the test database. Reproducing the separately reported automated demo check on port 3000 used an untracked config without the test reset. Put installation before matching and retain the demo browser invocation or its equivalent in the repository. The manual README demo works.

The acceptance map contains 38 distinct IDs. The proposal has one page and the draft deck has six. A marker scan of the 151 blobs reachable from `5c3525c`, including extracted text from both PDFs, matched only AGENTS, PROJECT_SPEC, WORKPLAN and EVIDENCE. Student provenance confirmation, the official template and submission tasks remain open.

### W6 review corrections

Bounded request: address ISSUE-040–042. Verify receipt replay across reload and cancellation with a skipped-POST control, retain case-level D-1 measurements, and reproduce the documented installation and demo commands in a fresh checkout. Student review is pending.

Candidate `1a831f1` was cloned into an empty directory with its own dependencies. The run used Node 24.22.3, the tracked env example, host caches for npm and Chromium, and an isolated Compose project with a fresh volume. The demo server and database service were stopped after verification.

| Finding | Verification on the corrected candidate |
|---|---|
| ISSUE-040 | The [browser case](../tests/e2e/workflow.spec.ts) forwarded the registration and hid its 201 reply. A separate PATCH withdrew the passenger. After reload, Chromium sent the same POST bytes and key, received the original 201 receipt with the replay header, and cleared the pending slot. The durable snapshot stayed at version 2 with one withdrawn passenger. In the disposable clone the prior review control cleared the pending operation and refreshed without resending. The case failed waiting for the retry response. Restoring the candidate passed 5/5 consecutive runs. |
| ISSUE-041 | The D-1 artifact at `27426c1:eval/w6/d1-matching.json` records both algorithms’ objectives, feasibility and runtime on two fixtures, 100 tiny seeds and 40 size-class cases. A separate enumeration over the 100 serialized tiny inputs reproduced every oracle and optimizer objective. All 142 pairs had finite timings and passed feasibility. The class totals reconciled to their 40 individual records. Maximum-bound solver p95 was 2.126 ms. |
| ISSUE-042 | In README order, `npm ci` installed the lockfile, setup passed 2/2 and matching passed 69/69. With the production demo running on port 3000, the tracked [demo configuration](../playwright.demo.config.ts) ran through `npm run test:demo`. All three browser scenarios passed, covering save/reload, rematch and stale save. |

The full clean run passed database 1/1, unit 33/33, concurrency 47/47, and Chromium 12/12, plus lint, typecheck, build and readiness. [D-2](../eval/w6/d2-concurrency.json) passed both lock variants. [P-01](../eval/w6/p01-responsiveness.json) recorded 100 distinct uncached previews, competing-client p95 of 12.5 ms (+1.7 ms over idle), zero errors and zero timeouts. All 38 acceptance IDs have passing evidence. R2 passed. Independent student acceptance and the R3 course checklist remain pending.


### W6 follow-up review

Reviewed the six W6 commits through `27426c1`. A fresh clone with Node 24.22.3, the host npm and Chromium caches, and a new Compose volume reproduced setup 2/2, matching 69/69, unit 33/33, database 1/1, concurrency 47/47 and Chromium 12/12. Lint, typecheck, production build, readiness and all three evaluations passed. The demo command passed 3/3 against port 3000. The omitted-retry control failed waiting for the registration response, and restored U-02 passed 5/5. The demo and isolated database were stopped after verification.

The retained and fresh D-1 runs each contained 142 paired case records. Independent enumeration of each artifact’s 100 serialized tiny inputs reproduced its oracle and optimizer results. D-2 observed a 28 ms blocking interval in the rerun. P-01 served 100 distinct uncached previews with competing p95 of 12.3 ms (+1.6 ms over idle). Both runs’ competing percentiles agreed with their respective raw HTTP samples to reporting precision. The acceptance map had 38 distinct IDs. The proposal and deck PDFs contained one and six pages respectively.

- **ISSUE-043 · Dense benchmark correctness.** In a second disposable clone, a control returned all passengers unassigned for inputs with 1,000 edges. The [maximum-bound benchmark](../scripts/eval-matching.ts) exited 0, reported zero discrepancies and recorded 0 matched at cost 0 with solver p95 of 0.003 ms. The unmodified candidate returned a feasible 50 matched at cost 113 and p95 of 1.944 ms. For the fixture’s 50 passengers, the lowest incoming costs sum to 113. Choosing those drivers assigns at most four passengers to any eight-seat driver, so this lower bound is attainable. Both real plans passed feasibility. Check the timed results outside the measured interval and require the control to fail.
- **ISSUE-044 · Retained timing samples.** The D-1 artifact at `27426c1:eval/w6/d1-matching.json` stores the sample count and the two solvers’ median and p95 for the dense fixture. It omits the 100 individual timings per solver. The other 142 cases describe different inputs. Retain the dense samples and verify that their percentiles reproduce the summaries.

The independent result and rerun support R2 for the current candidate. These findings concern future benchmark runs and the ability to audit their reported timings. ISSUE-040–042 remain closed. Student reviews and the course checklist remain open under R3.

### W6 dense benchmark corrections

Bounded request: address ISSUE-043 and ISSUE-044 in D-1. Validate each dense solver result outside the timed interval, retain the timing observations, repeat the skipped-work control, and verify that the published percentiles can be reproduced. Independent student review is pending.

Fix `c15b268` was run from a fresh clone using Node 24.22.3 and the cached lockfile install. Every measured call stops its clock before feasibility and objective validation. Both solvers returned a feasible plan with 50 matches at cost 113 on all 100 dense samples. Independently summing the cheapest incoming edge for each passenger gives 113, and those choices use at most four of any driver’s eight seats.

| Disposable-clone check | Observed result |
|---|---|
| Return all 50 passengers unassigned on the 1,000-edge optimizer input | `npm run eval:matching` exited 1 with exactly 100 objective discrepancies, one per dense optimizer sample. |
| Corrupt one greedy assignment’s driver ID on measured sample 37 while retaining the claimed count and cost | Exit 1 with exactly one feasibility discrepancy on `dense/sample-37/greedy`. |
| Restore the candidate and run D-1 again | Exit 0, zero discrepancies and oracle agreement on 100/100 seeds. Median/p95 were 1.629/1.854 ms for the optimizer and 0.705/0.801 ms for greedy. |

The [retained W6 artifact](../eval/w6/d1-matching.json) contains 100 finite, nonnegative observations in acquisition order for each solver. A separate Python check sorted each raw array and exactly reproduced the stored median and p95 from its 50th and 95th observations. Both negative controls ran only in the disposable checkout. Matching passed 69/69, lint and typecheck exited 0. Database and browser suites were last verified in the [W6 follow-up review](#w6-follow-up-review). R2 stands, and R3 student tasks remain open.

### W6 completion review

On 2026-11-24 a fresh clone of local candidate `8e2dc04` reproduced the README procedure using Node 24.22.3, the tracked env example, locally cached lockfile dependencies and Chromium, and a new isolated PostgreSQL volume. Review covered all eight commits after W5 (`2d4768b`). The acceptance table contains all 38 distinct architecture IDs.

| Check | Observed on the local candidate |
|---|---|
| Setup and release suites | Setup 2/2, matching 69/69, unit 33/33, database 1/1, concurrency 47/47 and Chromium 12/12. Lint, typecheck, production build and readiness passed. |
| Demo and registration recovery | The documented demo command passed all three browser scenarios on the demo database. Suppressing the registration retry POST failed U-02 at the response assertion. Restoring the candidate passed 5/5 repeats. The demo and database service were stopped. |
| D-1 | The independent enumeration agreed on all 100 tiny inputs. The dense fixture served 50 at cost 113 with optimizer p95 2.020 ms in the full run. The retained and fresh timing arrays reproduced their reported percentiles. Skipping dense solver work failed all 100 samples. Corrupting one greedy assignment failed its single measured sample. Restoring both solvers passed. |
| D-2 and P-01 | The observed lock holder blocked cancellation for a measured interval of 26 ms. Both stale paths returned STALE_VERSION. P-01 served 100 fresh previews with zero cache hits. Competing p95 was 12.7 ms (+2.4 ms over idle), with zero errors or timeouts. |

**Submission status.** A live read of GitHub’s default branch returned `main` at `2d4768b`, eight commits behind the reviewed candidate. The local proposal has one page and the draft deck has six. Their seven source links resolve to the cited Git revision. A keyword screen of 171 reachable file blobs, including PDF text, found course-material terms only in project records. Student confirmation of provenance and contributions is outstanding. Publication of the final candidate, student reviews, the official-template deck, demo rehearsal/booking and Canvas confirmations remain on the [W6 course checklist](../WORKPLAN.md#w6--clean-reproduction-and-submission).

## W0 setup verification

Observed on local macOS with Node 24.22.3, npm 11.19.1, and Docker Compose 5.5.1. Code is the uncommitted W0 diff based on `b88d98a`. The user previously confirmed registry and Docker access in the regular macOS terminal. The checks below ran in the workspace session.

| Command and starting state | Expected observation | Actual result and code |
|---|---|---|
| `npm run test:setup`, Node 24 and no installed dependencies | A marked loopback URL is accepted. Wrong database, host, port, role, and URL overrides are rejected. Row order is ignored and an unused edge change is detected. | 2 passed, 0 failed, 0 skipped. [Setup tests](../tests/setup.test.ts) |
| `docker compose config --quiet`, checked-in Compose file | Compose parses the service, loopback port, volume, and health check. | Exit 0. [Compose file](../compose.yaml) |
| `node --check` for setup, pool, transaction, CLI, and database integration test | Node parses their TypeScript syntax. | Exit 0 for each. |
| `npm install --package-lock-only`, pinned manifest and a fresh temporary npm cache | npm resolves the pinned graph and writes an installable lockfile. | Failed with registry `ENOTFOUND`. Lockfile pending. [Manifest](../package.json) |
| `docker info --format '{{.ServerVersion}}'`, configured desktop socket | Docker returns an engine version. | Permission denied in the workspace. |
| [W0 host procedure](../README.md#setup-and-demonstration), empty designated databases | Clean install and production/dev startup pass. Repeated migration is safe, the app role cannot modify costs, and C-18 rejects drift and restores a fresh trip on reset. | Pending dependency install and live Docker access. [Database integration test](../tests/database.integration.test.ts) |

### W0 scaffold review

The two setup tests, Compose configuration check, and whitespace check passed again. Registry DNS and Docker socket access still fail here, so the lockfile, clean install, lint, typecheck, build, startup, and live PostgreSQL checks remain open.

- ISSUE-004 is a code review finding. Reset checks app sessions once. An app read arriving afterward may wait on its first `SELECT` with a repeatable-read snapshot from before `TRUNCATE`. PostgreSQL documents that the truncated tables can appear empty to an older snapshot. A live reproduction is pending. [App lock](../src/db/pool.ts) · [Reset](../src/db/setup.ts) · [PostgreSQL TRUNCATE](https://www.postgresql.org/docs/18/sql-truncate.html)
- ISSUE-005 is a coverage gap. The C-18 integration test checks the validator directly and the documented HTTP smoke check covers only the ready response. [Integration test](../tests/database.integration.test.ts) · [Readiness route](../src/app/api/health/route.ts)
- ISSUE-006 is a code review finding. The transaction helper catches every `COMMIT` exception and reports an unknown outcome. A database test should distinguish a rejected commit from an unacknowledged commit before W2 relies on the helper. [Transaction helper](../src/db/transaction.ts)

### W0 host verification follow-up

The lockfile is present. Host npm debug logs report exit 0 for lockfile generation, `npm ci`, both `db:migrate` runs, and `demo:reset`. The host `npm run test:database` exited 1. The user supplied the output showing reset returned a fresh trip UUID where C-18 expected it to reject an open app session.

For ISSUE-007, inspection of the installed `pg-pool` confirmed that `Pool.query` releases the client with the SQL error and removes it from the pool. The preceding expected permission failure therefore removed the session the reset assertion required. The [C-18 test](../tests/database.integration.test.ts) now holds a checked-out client across both assertions and releases it in `finally`. Typecheck and lint passed after the change. The workspace rerun failed during its first connection with `EPERM 127.0.0.1:55432`. The user confirmed that `npm run test:database` passed in the regular terminal, and the host npm log reports exit 0 at 22:02:40 local time on 2026-11-21. ISSUE-007 is closed on the current uncommitted diff.

With the installed dependencies, workspace `npm run test:setup` passed 2/2 and `npm run lint`, `npm run typecheck`, and `NEXT_TELEMETRY_DISABLED=1 npm run build` each exited 0. The production build included `/` and `/api/health`.

### W0 readiness check

Run `npm run build && npm run test:readiness` from the regular terminal with PostgreSQL running and the configured disposable test database free. The script checks the production landing page and ready response, changes the East-to-North fixture cost from 19 to 20 and expects `503 DATASET_MISMATCH`, stops production, resets the test database, and checks the development landing page and ready response. The expected outcomes follow from the canonical fixture and readiness contract. See [script](../scripts/check-readiness.ts).

In the workspace, typecheck, lint, setup tests, and the production build passed after the script and database-selection changes. A direct `npm start -- --port 3100` returned listener `EPERM`. `npm run test:readiness` returned connection `EPERM` during the initial test-database reset. The student then ran the command in the regular terminal. Their output reports successful compilation and the following live results:

```text
Production: landing page and 200 ready
Production with drift: 503 DATASET_MISMATCH
Development after reset: landing page and 200 ready
```

### W0 closeout

- **Change.** The current W0 diff from `b88d98a` contains the scaffold and lockfile, Compose database setup, migrations, immutable fixture guard, reset command, and readiness route and checks. [Setup procedure](../README.md#setup-and-demonstration)
- **Verification.** Host install, repeated migration, reset, C-18, and HTTP readiness passed. Workspace setup tests, lint, typecheck, and build passed. The C-18 failure and fix are retained as a candidate debugging story. [Host results](#w0-host-verification-follow-up) · [Readiness results](#w0-readiness-check)
- **Human review.** The student executed C-18 and the live readiness check and supplied their results. Overall design acceptance and rationale remain pending.
- **Gate and handoff.** W0 and R0 passed. ISSUE-005 and ISSUE-007 are closed. The reset-overlap and commit-error findings remain tracked as ISSUE-004 and ISSUE-006. W1 begins with the pure matchers and their independent validation. [Workplan](../WORKPLAN.md)

## W1 closeout

- **Change.** Added the shared input contracts and normalization (`src/contracts/normalize.ts`, `src/contracts/index.ts`) with fixed vectors, and the pure matching engine: `src/matching/types.ts` (input validation, roster bounds, canonical-UUID guard, and ASCII ordering), `greedy.ts` (comparison baseline), `mincostflow.ts` (Bellman–Ford min-cost max-flow, `mincostflow-v1`), `validate.ts` (independent feasibility validator), `project.ts` (pure active-member filtering and directional zone-cost projection), and `index.ts` (`computeMatch`). Tests live in `tests/matching/`: `matching.test.ts` (M-01–M-10, `computeMatch`, and the ISSUE-010 bounds/canonical-ID regressions), `contracts.test.ts` (normalizer/fingerprint vectors plus the ISSUE-008 timestamp and ISSUE-009 mutation-contract regressions), `mutant.test.ts` (greedy substitution), with the independent `oracle.ts`, deterministic `random.ts`, and `fromMatrix.ts` helpers. Added `vitest.matching.config.ts`, the `test:matching` and `eval:matching` scripts, and `scripts/eval-matching.ts`. No database or network code entered the matcher. The hand fixtures in [matching.json](../tests/fixtures/matching.json) were used unchanged.
- **Verification.** After the W1 review corrections, `npm run test:matching` passed 69/69 across 3 files. M-01 = 2 matched/cost 4 and M-08 = 2 matched/cost 3 (A→D2/B→D1); greedy produced cost 101 on M-01 and 1 match on M-08. The optimizer agreed with the independent oracle on the 100 retained seeds (and 0 discrepancies on an ad hoc 2000-seed cross-check). The greedy-substitution mutant failed M-01 and M-08 as required, confirming fixture sensitivity; the real implementation remains in place. `npm run lint`, `npm run typecheck`, `NEXT_TELEMETRY_DISABLED=1 npm run build`, and `npm run test:setup` (2/2) passed. `npm run eval:matching` reported p95 ≈ 1.9 ms on this host (early measurement; the demo-machine P-01 gate is W5). Observed on local macOS with Node 24.22.3.
- **Human review.** The student accepted W1 on 2026-11-23 after checking M-01 and M-08 by hand and exercising the public validators. The A-2 decision above records the observations.
- **Gate and handoff.** W1 passed on 2026-11-23. All recorded W1 technical findings are closed. [Closure verification](#w1-closure-verification)

### W1 review

Reviewed the W1 working tree on `fc3817a` with Node 24.22.3. `npm run test:matching` passed 42/42, `npm run test:setup` passed 2/2, and lint, typecheck, and the production build passed. `npm run eval:matching` returned 50 matches for cost 113 on the dense 20 × 50 case, with a 1.948 ms p95 over 100 samples. The live database suite was outside this database-free review.

The optimizer agreed with direct enumeration on all 2,304 two-driver/two-passenger combinations with each edge independently missing or costing 0, 1, or 2 and each driver having 0, 1, or 2 seats. For each configuration the review enumerated both passengers' choices of either driver or no ride, rejected missing edges and overcapacity, then compared the best count and cost with `computeMatch`. In a disposable copy, replacing the optimizer export with `greedyMatch` made the ordinary M-01/M-08 tests fail (101 versus 4 twice, 1 versus 2 once). Restoring the implementation passed all three selected tests. A separate production build with a client component importing the shared create-trip normalizer also passed.

| Issue | Reproduction on the W1 working tree | Observed result |
|---|---|---|
| ISSUE-008 | Call `normalizeTimestamp` with `2026-02-29T12:00:00Z`, then with `March 1, 2026 12:00:00Z`. Both should reject. | Both produced `2026-03-01T12:00:00.000Z`. |
| ISSUE-009 | Parse `{baseVersion:-1,seatCapacity:9.5}` with the edit schema, `{baseVersion:0.5,active:false}` with the withdrawal schema, and `{previewId:"junk"}` with the commit schema. Fingerprint two parsed commit bodies differing only in UUID letter case on the same route. | All three invalid bodies parsed. The equivalent commit bodies produced different hashes. The exported version maximum is 4,294,967,295 while the migration uses a signed PostgreSQL integer. |
| ISSUE-010 | Call `computeMatch` with 21 distinct UUID drivers and no passengers, then with 51 distinct UUID passengers and no drivers. Also supply one edge from driver `a` to passenger `b\0c`, a second driver `a\0b`, and a second passenger `c`, with one seat per driver and NUL as the separator in these malformed IDs. | Both over-limit calls succeeded. The malformed-ID case returned two assignments from one supplied edge, and feasibility validation accepted both. |
| ISSUE-011 | Inspect the M-10 fixture. Supply its intended precondition as a negative control by giving a one-seat driver an extra `active: false` property in a compatible one-passenger input to `computeMatch`. | M-10 contains no activity values or projection call. The matcher consumes an already-projected input and the control assigned the passenger. Filtering at the production projection boundary still needs verification. |

#### W1 review follow-up: corrections and verification

Applied on the W1 working tree (uncommitted diff on `fc3817a`), Node 24.22.3, database-free.

| Issue | Correction | Verification |
|---|---|---|
| ISSUE-008 | Rewrote `normalizeTimestamp` (`src/contracts/normalize.ts`) to match a strict ISO 8601 pattern with an explicit offset, then validate month, day (leap-aware), time-of-day, and offset components before any `Date` conversion. | `2026-02-29T12:00:00Z`, `2026-04-31…`, `1900-02-29…`, `March 1, 2026 12:00:00Z`, `24:00:00`, and `+30:00` now reject; `2024-02-29` and `2000-02-29` are accepted. Added leap-year/month-end/time-of-day vectors. `npm run test:matching` passed. |
| ISSUE-009 | Added `normalizeEditDriver`, `normalizeWithdrawRequest`, and `normalizeCommit` (`src/contracts/index.ts`) that validate `baseVersion`/`seatCapacity` as bounded integers and lowercase the preview UUID before hashing. Set `LIMITS.versionMax` to `2^31 − 1` (PostgreSQL signed `integer`), matching migration `001_foundation.sql`. | `baseVersion:-1`, `seatCapacity:9.5`, `baseVersion:0.5`, `previewId:"junk"`, and `baseVersion:2^31` reject. Upper/lower-case preview IDs normalize to one value and hash identically. Unknown fields still reject. Verified by new vectors and a direct reproduction. |
| ISSUE-010 | Added `MATCH_LIMITS` (20 drivers / 50 passengers) and a canonical lowercase-UUID guard in `buildCostLookup` (`src/matching/types.ts`), both enforced before the lookup is built. Canonical UUIDs cannot contain the NUL edge-key separator, so the key is injective. | 21 drivers and 51 passengers now reject; exactly 20/50 are accepted. The malformed NUL-ID case rejects with `MatchInputError` instead of producing a phantom assignment. Added regression tests. |
| ISSUE-011 | Added a pure `projectMatchInput` (`src/matching/project.ts`) that filters inactive drivers and passengers and projects the directional zone-cost table into edges. Rewrote the M-10 test to run projection with both an inactive driver and an inactive passenger and assert the exact assigned/unassigned IDs, with a negative control that an active member is not dropped. | The projection excludes both inactive roles; the match assigns only the active pair at the directional cost. If the filter were omitted the exact-ID assertions would fail. `npm run test:matching` passed. |

After the corrections: `npm run test:matching` passed 60/60 (3 files), `npm run test:setup` 2/2, `npm run lint`, `npm run typecheck`, and `NEXT_TELEMETRY_DISABLED=1 npm run build` all passed, and `npm run eval:matching` reported p95 ≈ 1.9 ms (50 matched, cost 113). The optimizer still agreed with the independent oracle on the 100 retained seeds; the greedy mutant still fails M-01/M-08. The live PostgreSQL suite remains out of scope for this database-free checkpoint (ISSUE-001). The service-boundary enforcement of lifetime roster caps (including inactive records) and canonical-UUID normalization of stored IDs is W2 work; the matcher now rejects out-of-bound or non-canonical input defensively.

#### W1 technical re-review

Reviewed the uncommitted W1 corrections against `fc3817a` on Node 24.22.3. Ran `npm run test:matching` (60/60), `npm run test:setup` (2/2), `npm run lint`, `npm run typecheck` and `NEXT_TELEMETRY_DISABLED=1 npm run build`. All passed. `npm run eval:matching` matched 50 at cost 113, p95 2.017 ms over 100 samples. Live PostgreSQL was outside the W1 verification scope. A-2 student acceptance was pending at this review.

Additional reproductions can be run from the repository root with Node 24 using `node --input-type=module` and the exports from [contracts](../src/contracts/index.ts) and [matching](../src/matching/index.ts).

| Issue | Probe and observation |
|---|---|
| ISSUE-008 | Create-trip rejected both the original impossible February 29 and the English date. A valid 2024 leap day normalized and reparsed. The calendar and century regressions also passed. |
| ISSUE-009 | The new normalizers rejected the original invalid edit, withdrawal and commit. Upper/lowercase spellings of the same preview UUID yielded the same normalized commit hash. However, `editDriverSchema.safeParse({baseVersion:-1,seatCapacity:9.5})`, `withdrawRequestSchema.safeParse({baseVersion:0.5,active:false})`, and `commitSchema.safeParse({previewId:"junk"})` all returned success. The prepared route code should have one public validation path. |
| ISSUE-010 | The limit tests and original NUL-ID reproduction passed. For a different malformed input, use a canonical UUID string `id`, two one-seat drivers with IDs `id` and `[id]`, and two distinct canonical passenger IDs. Supply two cost-1 edges from only the string driver, one to each passenger. `computeMatch` returned two assignments including one from the array driver. Only one seat belonged to a compatible driver. Regex and edge-key string conversion coerce the array, while membership and capacity maps treat the IDs as distinct. |
| ISSUE-011 | M-10 exercised both activity filters. On a separate projected fixture with an active North driver and East passenger plus one inactive member of each role, only the active pair matched, at cost 7 (reverse cost 19). Replacing either assigned member with the corresponding inactive member made `assertFeasible` reject. |
| ISSUE-012 | For `{name:"n",destinationLabel:"d",departAt:"9999-12-31T23:30:00-01:00"}`, `normalizeCreateTrip` emitted `+010000-01-01T00:30:00.000Z`. A second call with that output rejected the departure. The browser stores and transmits the normalized body and the server validates it again. The new parser also rejects minute-precision `2026-11-22T09:30Z`; the documented departure contract does not require an explicit seconds field. |

##### W1 re-review corrections (ISSUE-009, ISSUE-010, ISSUE-012)

Applied on the W1 working tree (uncommitted on `fc3817a`), Node 24.22.3, database-free.

| Issue | Correction | Verification |
|---|---|---|
| ISSUE-010 | `assertCanonicalUuid` (`src/matching/types.ts`) now takes `unknown` and checks `typeof id === "string"` before the UUID pattern, so an array like `[id]` that coerces to a valid UUID string is rejected rather than treated as a distinct capacity-map key. | The two one-seat-driver reproduction (`id` and `[id]`, edges only from the string driver) now throws `MatchInputError` instead of returning two assignments. Added as a regression in `matching.test.ts`; the 2000-seed oracle cross-check stays at 0 mismatches. |
| ISSUE-009 | The exported mutation schemas now carry the bounds themselves: `baseVersion` and `seatCapacity` use a shared `int().gte().lte()` builder, and `commitSchema`'s `previewId` is a case-insensitive UUID that lowercases via `.transform`. There is one validation path, so a W2 route that parses a schema directly gets the same rejection as the helper. | `editDriverSchema.safeParse({baseVersion:-1,seatCapacity:9.5})`, `withdrawRequestSchema.safeParse({baseVersion:0.5,active:false})`, and `commitSchema.safeParse({previewId:"junk"})` now return `success: false`; valid bodies pass and a mixed-case preview UUID lowercases. The four earlier assertions that expected `NormalizationError` now assert rejection generally, since the schema (ZodError) rejects first; a dedicated test pins the schema behavior. |
| ISSUE-012 | `normalizeTimestamp` (`src/contracts/normalize.ts`) makes seconds optional (minute precision is valid) and verifies the canonical `toISOString()` output matches the input pattern, rejecting inputs whose offset conversion produces an unsupported six-digit UTC year. | `9999-12-31T23:30:00-01:00` now rejects on the first pass. Re-normalizing any accepted value (including `0000-01-01T00:00:00Z`, `9999-12-31T23:59:59.999Z`, and `2026-11-22T09:30Z`) returns the same string, and the whole create-trip body survives a second `normalizeCreateTrip`. Added idempotence, minute-precision, and extended-year regressions. |

After these corrections: `npm run test:matching` passed 66/66, `npm run test:setup` 2/2, `npm run lint`, `npm run typecheck`, and `NEXT_TELEMETRY_DISABLED=1 npm run build` all passed, and `npm run eval:matching` matched 50 at cost 113 (p95 ≈ 1.0 ms). ISSUE-008 and ISSUE-011 remain closed. The live PostgreSQL suite stays out of scope for this database-free checkpoint (ISSUE-001), and student acceptance of A-2 is a separate course requirement. Lifetime roster caps on the full roster (including inactive records) and canonical-UUID normalization of stored IDs remain W2 service-boundary work.

#### W1 boundary verification

Reviewed the uncommitted W1 diff on `fc3817a` with Node 24.22.3. The 66 matching tests and both setup tests passed, as did lint, typecheck and the production build. For seeds 0 through 1999, `computeMatch(randomCase(seed)).optimal` agreed with `oracleObjective` on count and cost. The dense 20 × 50 benchmark matched 50 at cost 113 with p95 1.053 ms. Live PostgreSQL was outside this review.

- **ISSUE-010, closed.** Supplied drivers identified by a UUID string and an array containing that UUID, each with one seat, plus two passengers with edges only to the string driver. `computeMatch` rejected the input with `MatchInputError`. [ID guard](../src/matching/types.ts)
- **ISSUE-012, closed for W1.** Create-trip rejected both `9999-12-31T23:30:00-01:00` and `0000-01-01T00:00:00+01:00` on the first pass. Complete accepted bodies with UTC years 0000 and 9999, minute precision, and an offset crossing into leap day were identical after a second normalization. These are JavaScript round-trip checks. Database persistence is W2 work. [Timestamp normalizer](../src/contracts/normalize.ts)
- **ISSUE-009, partial.** Direct edit, withdrawal, and commit parsing rejected the three original malformed bodies. An uppercase preview UUID parsed to the same value as the lowercase commit helper. Further probes of the public contracts below still produced divergent results. [Public schemas and helpers](../src/contracts/index.ts)

| Input and invocation | Result |
|---|---|
| `createTripSchema.safeParse({name:"Review",destinationLabel:"Hall",departAt:"bad"})` | Success. The create normalizer rejected the same input. |
| `addDriverSchema.safeParse({name:"A",zoneId:"missing",seatCapacity:1})` and `addRequestSchema.safeParse({name:" ",zoneId:"north"})` | Both succeeded. With known zones set to `north`, both registration helpers rejected their inputs. |
| Use name `"  Cafe\u0301 "`, destination `"Hall"`, and departure `"2026-11-22T09:30Z"`. Fingerprint the outputs of direct create-schema parsing and create normalization with POST and the same route. | The two hashes differed. A caller using the public schema directly can fingerprint raw labels and a raw departure. |
| Parse `{baseVersion:-0,seatCapacity:-0}` with the edit schema and with the edit helper. | `Object.is(parsed.baseVersion,-0)` was true for the schema and false for the helper. The serializer encodes both zeros identically. |

##### ISSUE-009 closure: schemas made private, normalizers are the single public path

Applied on the W1 working tree (uncommitted on `fc3817a`), Node 24.22.3, database-free.

- **Change.** Removed `export` from all six Zod schemas (`createTripSchema`, `addDriverSchema`, `addRequestSchema`, `editDriverSchema`, `withdrawRequestSchema`, `commitSchema`) in `src/contracts/index.ts`; they are now shape-only building blocks. The route-facing API is the `normalize*` helpers, which are the single validation and canonicalization path (NFC/trim/code-point labels, calendar-validated timestamps, zone-enum checks). A route can no longer import a schema and skip the fix. Also added `.transform((n) => (n === 0 ? 0 : n))` to the shared `boundedInt` builder so any numeric output canonicalizes `-0` to `0`, matching the helpers.
- **Verification.** No schema is exported from the contracts module (checked by importing the module and asserting the names are absent). `normalizeCreateTrip({…,departAt:"bad"})`, `normalizeAddDriver({…,zoneId:"nowhere"})`, and `normalizeAddRequest({name:"   ",…})` all reject — the three cases the raw schemas accepted. `normalizeEditDriver({baseVersion:-0,seatCapacity:-0})` returns `+0` for both fields. A valid create body re-normalizes to one fingerprint. The earlier-divergent schema-vs-helper fingerprint comparison no longer has two public paths to diverge. New tests: the single-validation-path block (rejections, no exported schemas, self-consistent fingerprint) and the `-0` canonicalization case. `npm run test:matching` passed 69/69, `test:setup` 2/2, lint, typecheck, and production build passed, `eval:matching` matched 50 at cost 113 (p95 ≈ 1.0 ms), and the 2000-seed oracle cross-check stayed at 0 mismatches.
- **Status.** ISSUE-009 closed following the verification below. The student subsequently accepted A-2 on 2026-11-23.

### W1 closure verification

Reviewed the uncommitted W1 diff on `fc3817a`. To identify the exact fix and regression file, run `git hash-object src/contracts/index.ts tests/matching/contracts.test.ts`. The reviewed blobs were `e22f0f23346ff3006d4f9065b29aafbf4aa55fa9` and `17ef90c1cba1104f639bc84b90f9c22c4fa62c90`, respectively.

- On Node 24.22.3, `npm run test:matching` passed 69/69 and `npm run test:setup` passed 2/2. Lint, typecheck and the production build passed. Comparing `computeMatch(randomCase(seed)).optimal` with the exhaustive oracle on count and cost for seeds 0–1999 found zero mismatches. `npm run eval:matching` returned 50 matches, cost 113, and p95 1.001 ms on the dense 20 × 50 case.
- The contracts module exported no Zod schema. A direct probe of all six mutation helpers rejected the previously malformed bodies. The edit helper returned positive zero for both `baseVersion` and `seatCapacity` supplied as `-0`. The commit helper lowercased a mixed-case preview UUID.
- For a create body with name `"  Cafe\u0301  "`, destination `" Hall "` and departure `2026-11-22T10:30+01:00`, the expected normalized values were `Café`, `Hall`, and `2026-11-22T09:30:00.000Z`. Independently hashing the literal UTF-8 JSON tuple `["request-v1","POST","/api/trips",{"departAt":"2026-11-22T09:30:00.000Z","destinationLabel":"Hall","name":"Café"}]` produced `479c5c97e34c07728361b51ef7698b0ecc5ee7a5e59d9306df2f4dcad9e2b5d9`. The public path produced that hash for the original input, the equivalent canonical input and the re-normalized JSON round-trip.

Live PostgreSQL checks belong to the database checkpoints. The student accepted A-2 on 2026-11-23.

### W2 prerequisite check

On 2026-11-23, the accepted W1 contracts and regression file matched the blob IDs above. The current working tree passed `npm run test:matching` (69/69), `npm run test:setup` (2/2), lint and typecheck on Node 24.22.3. The Compose configuration passed `docker compose config --quiet`. W1 is still uncommitted on `fc3817a`.

Both test database URLs passed the local target and role guards. Read-only connection probes for the app and setup roles both failed before executing SQL with `EPERM` at `127.0.0.1:55432`. This session also received permission denied from `docker compose ps` (ISSUE-001). The earlier host C-18 and readiness runs remain the latest live evidence. W2 starts with the shared mutation helper, including ISSUE-006. Its seven PostgreSQL acceptance checks are W2 deliverables.

## W2 closeout

W2 passed its technical gate on the uncommitted diff based on `7483c57`. It adds the mutation helper, services, five trip mutation handlers, a trip snapshot handler and an integration suite. A-3 owns the file list. The final host run passed all 21 PostgreSQL cases. [C-17 host evidence](#w2-c-17-racing-failure-coverage-closes-issue-019)

- **Human review.** The student independently ran the suite and reported its original failure. The corrected suite passed on the host. The A-3 decision remains pending. [Host rerun](#w2-host-rerun) This is not a submission-ready claim.

### W2 implementation review

The production build, lint, typecheck, 69 matching tests and two setup tests passed. Vitest listed nine W2 tests. A read-only test-database connection attempt returned `EPERM` on 127.0.0.1:55432, and Docker denied access to its socket. Live W2 assertions remain unobserved. These errors establish a session access limitation. They do not establish the state of the host daemon or database.

The following response probes used Node 24 with a local client double for `runKeyedMutation` wrapped in `runMutation`. The double supplied canonical dataset rows, recorded SQL, and returned successful command tags unless a case below specified an error. These results verify application control flow only.

| Finding | Input and observation | Required behavior |
|---|---|---|
| ISSUE-013 | Supply an applied receipt with a different fingerprint. The 409 returned the same key with `outcome: "not_applied"`. Throw ECONNRESET at COMMIT and the HTTP 503 reports `outcome: "unknown"` with an empty key. | A conflict must leave the original outcome intact. Identify the actual pending key on an uncertain commit. |
| ISSUE-006 | Throw EPIPE or 08007 at COMMIT. Both became HTTP 500 INTERNAL_ERROR. A deferred-constraint-shaped 23503 also became 500. Both commit handlers classify by code shape. | Distinguish a proven rollback from lost acknowledgement or explicitly unknown resolution. An uncertain outcome requires same-key recovery. A confirmed rollback alone cannot finalize a receipt. |
| ISSUE-014 | Throw an ordinary invariant Error inside the business callback. The helper ran a full rollback, attempted zero receipt inserts and returned 503 DATABASE_UNAVAILABLE. The suite injects an already classified TerminalBusinessError instead. | Roll back non-transient internal business failures to the savepoint and persist a terminal 500 receipt. Keep transient, receipt-write and commit failures outside this path. |
| ISSUE-015 | Source inspection shows SAVEPOINT precedes the callback that calls requireTrip / SELECT FOR UPDATE. | Acquire an existing trip lock before the savepoint so it survives rollback of business writes while finalizing the receipt. |
| ISSUE-016 | Return an empty zone result during the dataset guard. The helper reports DATABASE_UNAVAILABLE rather than DATASET_MISMATCH. An injected ECONNREFUSED from pool.connect produces 500 INTERNAL_ERROR. The GET route also has a generic 500 fallback for pool errors. | Preserve the readiness error and return the documented retryable database status for connection or lock failures. |
| ISSUE-017 | Pass readJsonBody a POST body consisting of 16,100 ASCII spaces followed by JSON.stringify of name and destinationLabel each containing 80 copies of 界 and departAt equal to 2026-01-01T00:00:00Z. The 16,647-byte, 16,327-code-unit body parsed successfully. | Enforce the 16 KiB limit in bytes during the read. |

By inspection, the test suite creates its app pool in beforeAll, resets in beforeEach and closes the pool only in afterAll. After the first test releases a connection to the pool, the next reset can see an app session in pg_stat_activity and refuse to run (ISSUE-018). Keep the offline reset guard and isolate each test's pool.

The C-04/C-12/C-19 tests do not force concurrent requests. C-11 reads the canceled driver without replaying its registration key. C-17 severs a success connection before COMMIT and checks for an absent receipt. It does not lose acknowledgement of an already committed failure or test failed receipt persistence. The suite also lacks an explicit server-rejected COMMIT and route-level checks. Close ISSUE-019 with deterministic interleavings, state/receipt assertions and HTTP observations. Listing or passing the current nine tests would still leave these gate requirements open.

#### W2 implementation review: corrections

Applied on the W2 working tree (uncommitted on `7483c57`), Node 24.22.3. Database-free checks were observed; the real-PostgreSQL suite remains blocked (ISSUE-001, `ECONNREFUSED` on 55432).

| Issue | Correction | Verification |
|---|---|---|
| ISSUE-006 | New shared classifier `src/db/commit-outcome.ts`: a failed COMMIT is `unknown` by default and only `rolled-back` for SQLSTATEs that prove a server rollback (integrity-constraint class 23 and a short allowlist). Class 08 (incl. 08007) and transport errors with no SQLSTATE stay `unknown`. Both the transaction helper and the mutation helper use it; neither keys off mere code shape. | `npm run test:unit` (`commit-outcome.test.ts`): 08007/EPIPE/no-code → unknown; 23503/23505/23514 → rolled-back; 57P01/XX000 → unknown. |
| ISSUE-013 | A key-reuse conflict now omits `operation` metadata entirely (no false `not_applied`). An `OUTCOME_UNKNOWN` response carries the normalized request key, threaded through `runMutation(requestKey, op)`. | `npm run test:unit` (`http.test.ts`): conflict body has no `operation`; unknown-outcome body has `operation: { key, outcome: "unknown" }`. |
| ISSUE-014 | The mutation helper now finalizes an unexpected business `Error` (not just `TerminalBusinessError`) via `ROLLBACK TO SAVEPOINT` and a terminal 500 receipt. Transient failures, lost/unknown-commit signals, and live connection errors are not finalized. | Covered by the C-17 "terminal failure after writes" integration case (durable 500 receipt, replay); logic is unit-exercised through the classifier/response tests and typecheck. |
| ISSUE-015 | The helper acquires the trip row lock in a `lockTrip` phase BEFORE `SAVEPOINT business_work`, and passes the locked row to the business callback; the services no longer lock inside the savepoint. A rollback to the savepoint therefore preserves the trip lock while the failure receipt commits. A terminal error thrown while locking (e.g. trip not found) is finalized directly, since no business writes happened. | Source structure; integration C-17/C-12 exercise the lock-before-savepoint path. |
| ISSUE-016 | `classifyFailure` preserves `DatasetMismatch` and maps class 08 and no-SQLSTATE failures (including a refused pool acquisition) to a retryable `DATABASE_UNAVAILABLE`/`DATABASE_BUSY`. The trip GET route maps the same conditions to 503 instead of a generic 500. | Logic exercised by typecheck and the integration suite; the GET route uses the shared `sqlState` classifier. |
| ISSUE-017 | `readJsonBody` enforces the 16 KiB limit in BYTES while reading: it rejects an over-limit `Content-Length` immediately and streams the body, aborting as soon as accumulated bytes exceed the cap. Multibyte content is counted by UTF-8 size, not UTF-16 code units. | `npm run test:unit` (`http.test.ts`): the 16,647-byte / 16,327-code-unit multibyte body is rejected; a 16 KB ASCII body passes. |
| ISSUE-018 | The integration suite opens a dedicated app pool per test and closes it in `afterEach`, before the next test's offline reset, so the reset guard never sees a stale app session. | Suite lifecycle rewritten; cannot run here (no DB), but each test now reseeds with no app sessions open. |
| ISSUE-019 | Added concurrent creation (C-19), concurrent duplicate registration (C-04), a concurrent record-cap race (C-12), the registration-key replay after cancellation (C-11), the lost-acknowledgement-of-a-committed-failure and failed-receipt-insert cases plus an explicit server-rejected COMMIT (C-17), and HTTP route-level checks (status, replay header, missing-key 400). The suite now has 13 tests. | `npm run test:concurrency` discovers 13 tests and fails only at `beforeEach` with `ECONNREFUSED 127.0.0.1:55432`. The correction review below also found missing assertions and incorrect fault placement. |

Database-free gate after corrections (observed, Node 24.22.3): `npm run test:unit` 10/10, `npm run test:matching` 69/69, `npm run test:setup` 2/2, `npm run lint`, `npm run typecheck`, and `NEXT_TELEMETRY_DISABLED=1 npm run build` all passed. The seven PostgreSQL acceptance checks (C-04/C-09/C-10/C-11/C-12/C-17/C-19) and the live ISSUE-006 two-case confirmation remain unobserved and keep the W2 database gate open.

### W2 correction review

Reviewed the corrected working diff on `7483c57` using Node 24.22.3. Unit (10/10), matching (69/69), setup (2/2), lint, typecheck and the production build passed. Vitest listed 13 integration tests. A read-only PostgreSQL connection attempt returned `EPERM` at `127.0.0.1:55432`. No live W2 assertion was verified in this review.

| Issue | Independent check and observation | Remaining action |
|---|---|---|
| ISSUE-014 | Inject a raw SQL error into the business callback of `runKeyedMutation` using the client double described in the prior review. Codes `55P03`, `57014`, `40001` and `40P01` each attempted a terminal failure receipt and returned 500 with `not_applied`. The control, an ordinary invariant Error, also entered the terminal path as intended. Its raw error message was copied into the response. | Identify retryable query errors before terminalizing. Verify absence of a receipt and success of a same-key retry after a real lock timeout. Use a generic public message for unexpected internal failures. |
| ISSUE-016 | Refuse `pool.connect()` with ECONNREFUSED when calling createTrip and addDriver through runMutation. Both returned 500 INTERNAL_ERROR. GET also returned 500 for EPIPE and for the pg-pool acquisition timeout Error with no code. A dataset mismatch inside the mutation helper correctly returned 503 DATASET_MISMATCH. However, in a fresh process, returning an empty zone list to registration's preliminary SELECT made a valid north registration return 400 before the guard. Restoring the fixture in the same process still returned 400 from the cache. | Map pool acquisition and registration reads consistently. Validate registration against the immutable fixture and check database drift inside the guarded transaction. |
| ISSUE-006 | Inject EPIPE, 08007 and 23503 at COMMIT. The first two produced 503 OUTCOME_UNKNOWN with the normalized key, and the constraint error yielded a rejected commit without terminal metadata. An explicit 40001 at COMMIT still produced OUTCOME_UNKNOWN. | Distinguish a server-confirmed serialization failure from loss of acknowledgement. Add a real deferred constraint rejection. [PostgreSQL transaction retry guidance](https://www.postgresql.org/docs/18/mvcc-serialization-failure-handling.html) |
| ISSUE-019 | Inspect the fault order. The committed-failure test destroys the socket before COMMIT is issued, then expects a durable 422 receipt. The receipt-insert test destroys the socket after a successful insert. The rejected-COMMIT test fails an immediate duplicate insert and converts arbitrary exceptions to an accepted 500. | Suppress delivery of the result after a real successful COMMIT and verify its receipt on another connection. Fail the actual failure-receipt INSERT and assert rollback, no terminal metadata and same-key recovery. Use a deferred constraint at COMMIT and assert the specific classification. |

The C-04/C-12/C-19 tests launch promises together without a barrier proving the second transaction contended on the key or trip. C-04 covers driver retries only. C-17 replays after finalization and does not test a waiting retry during failure finalization. The HTTP test titled POST/PATCH only invokes POST. Add deterministic two-client interleavings and assert the original mutation version and outcome through the relevant HTTP routes.

Direct probes confirmed that fingerprint conflicts omit operation metadata, unknown outcomes return the normalized key, and the reader accepts 16,384 bytes and rejects 16,385. ISSUE-013 and ISSUE-017 are technically closed. The lock callback preceded the savepoint in the observed SQL trace (ISSUE-015). The suite now isolates its app pools by inspection (ISSUE-018). Real lock retention and consecutive offline resets remain to be observed.

#### W2 correction review: second round of fixes

Applied on the W2 working tree (uncommitted on `7483c57`), Node 24.22.3. Database-free checks were observed; the real-PostgreSQL suite remains blocked (ISSUE-001, `ECONNREFUSED` on 55432).

| Issue | Correction | Verification |
|---|---|---|
| ISSUE-014 | `toTerminal` now calls `isRetryableQueryError` (`src/db/commit-outcome.ts`) and returns undefined for lock timeout (55P03), statement cancellation (57014), serialization/deadlock (40001/40P01), class 08, and transport errnos, so a transient error inside business work does NOT write a terminal receipt. Unexpected internal failures still terminalize, now with a generic public message ("An unexpected internal error occurred."), never the raw error text. | `npm run test:unit` (`isRetryableQueryError`): 55P03/57014/40001/40P01/08006/ECONNRESET → retryable; a plain invariant Error and 23505 → not retryable. Integration test "a retryable lock timeout inside business work does NOT finalize the key" asserts a `TransientFailure`, no receipt, and a successful same-key retry. |
| ISSUE-006 | The commit classifier is now three-way: a server-confirmed class-40 serialization/deadlock failure is `retryable-rollback`, surfaced by the mutation helper as a retryable `TransientFailure` (DATABASE_BUSY), not `OUTCOME_UNKNOWN`. Class 23 stays `rolled-back`; class 08 and no-SQLSTATE stay `unknown`. | `npm run test:unit` (`classifyCommitFailure`): 40001/40P01 → retryable-rollback; 23503/23505 → rolled-back; 08007/EPIPE → unknown. The live suite exercises a real COMMIT path. |
| ISSUE-016 | `pool.connect()` is now wrapped so a refused/timed-out acquisition becomes a retryable `TransientFailure` instead of a raw 500. Zone validation for registration uses the immutable `canonicalDataset` fixture (no pre-guard DB read, no process-wide cache of drifted zones); the guarded transaction still rejects a drifted database with DATASET_MISMATCH. The trip GET route also maps uncoded pool-acquisition timeouts and class 08 to a retryable 503. | Reproduced with a client double: a refused `pool.connect` now throws `TransientFailure` (was 500). Zone validation is fixture-based; typecheck/lint/build pass. |
| ISSUE-019 | Rewrote the mis-timed C-17 faults: the committed-failure case commits the receipt for real and faults AFTER commit (new `after-success-commit` point), then verifies the durable `not_applied` receipt from a SECOND connection and a replay; the failed-receipt case faults the actual failure-receipt INSERT and asserts rollback, no receipt, and a successful same-key retry; added a dedicated ISSUE-014 lock-timeout case and a same-key retry WAITING on the key lock during failure finalization (two concurrent requests → one executes, one replays). Added concurrent passenger retries to C-04 and a real PATCH (valid edit 200, stale 409) to the HTTP test. The suite now has 15 tests. | `npm run test:concurrency` discovers 15 tests and fails only at `beforeEach` with `ECONNREFUSED 127.0.0.1:55432`. |

Database-free gate after this round (observed, Node 24.22.3): `npm run test:unit` 13/13, `npm run test:matching` 69/69, `npm run test:setup` 2/2 (84 total), `npm run lint`, `npm run typecheck`, and `NEXT_TELEMETRY_DISABLED=1 npm run build` all passed. The PostgreSQL acceptance checks and the live ISSUE-006/014/019 confirmations remain unobserved and keep the W2 database gate open.

#### W2 verification of the second round

Review of the working diff on `7483c57`. The reviewer ran `npm run test:unit` (13), `test:matching` (69), `test:setup` (2), lint, typecheck and the production build on Node 24.22.3. All passed. Vitest listed 15 concurrency cases. A read-only connection probe using the designated test URL returned `EPERM 127.0.0.1:55432`. The seven PostgreSQL checks remain unobserved in this review.

| Issue | Independent check and observed result | Required evidence |
|---|---|---|
| 014 / 016 | With a client double returning the canonical dataset and no prior receipt, throw a coded Error during business work. For `55P03`, the response was 503 DATABASE_BUSY with zero receipt insert attempts. For `EPIPE` and `EPERM`, the helper attempted a terminal receipt and returned 500 with `not_applied`. For `57P01`, it skipped the receipt but returned 500. A GET pool double rejecting with EPIPE/EPERM also returned 500. An uncoded pg-pool acquisition timeout returned 503. Registration now uses fixture zones. | Confirm transport and transient errors at both service and HTTP boundaries, including absence of a terminal receipt. |
| 006 | Reject the client's COMMIT with `40001`. The keyed mutation returned 503 DATABASE_BUSY, while `withTransaction` threw CommitOutcomeUnknown. With `40003`, the keyed helper returned DATABASE_BUSY with no unknown-operation metadata. PostgreSQL identifies 40003 as statement completion unknown. [Error codes](https://www.postgresql.org/docs/current/errcodes-appendix.html) | Exercise both helpers' retryable, definite and unknown branches. Retain a live rejection at COMMIT and a lost-ack replay. |
| 019 / C-17 | Replay the integration test's two fault conditions with a recording client. The failure path visited `after-business-writes`, `before-failure-receipt-insert`, `before-failure-commit`, issued COMMIT and returned 422. The test expects OutcomeUnknown. The delivery-loss hook runs only after a success. A plain post-commit Error also goes through generic failure mapping. | Withhold acknowledgement of an actual failure-receipt COMMIT at the client boundary. Observe the unknown response and verify the original failure from a separate connection and on replay. |
| 019 / 015 | Source inspection shows the receipt INSERT test throws before issuing SQL, the lock timeout is a synthetic 55P03, and two Promise.all callers may run sequentially. The suite has no deferred rejection at COMMIT. The new passenger retry and HTTP PATCH assertions are present. | Cause the receipt INSERT itself to fail. Use separate clients and a barrier to observe a same-key waiter and retention of the trip lock during failure finalization. Verify the original business state, receipt and replay. For C-12 cover the passenger cap and retained inactive records as well as the driver cap. |

W2 remains in progress. After correcting these paths, run `npm run test:unit` and `npm run test:concurrency` with the app stopped against the designated test database. Record the seven named acceptance results and update the gate. A-3 awaits the student's independent review and decision.

#### W2 correction review: third round of fixes

Applied on the W2 working tree (uncommitted on `7483c57`), Node 24.22.3. Database-free checks were observed; the real-PostgreSQL suite remains blocked (ISSUE-001, `ECONNREFUSED` on 55432).

| Issue | Correction | Verification |
|---|---|---|
| ISSUE-014 / 016 | Root cause: `sqlState` matched any five uppercase chars, so Node errnos `EPIPE`/`EPERM` were read as SQLSTATEs. `sqlState` now requires two LEADING DIGITS (real SQLSTATE classes are digits), and a new `isTransportError` recognizes `E…` errnos and pg-pool acquisition-timeout messages. `isRetryableQueryError` and `classifyFailure` treat transport errors as retryable, so a transport error in business work no longer writes a terminal receipt, and the GET route reuses the shared classifier so EPIPE/EPERM/uncoded pool timeouts map to 503. | `npm run test:unit` (`sqlState`/`isTransportError`): EPIPE/EPERM/ECONNRESET are not SQLSTATEs and are transport+retryable; 55P03/40001 are SQLSTATEs. Double probe: an EPIPE thrown in business work yields `TransientFailure`, not a terminal receipt. |
| ISSUE-006 | The commit classifier is three-way and now consistent across BOTH helpers: `withTransaction` raises a new `CommitRetryable` for a server-confirmed class-40 serialization/deadlock rollback (previously it returned unknown), matching the keyed helper's retryable 503. `40003` (statement_completion_unknown) is classified `unknown` in both — it keeps the unknown-operation metadata W3 needs, not DATABASE_BUSY. | `npm run test:unit` (`classifyCommitFailure`): 40001/40P01 → retryable-rollback, 40003/08007 → unknown, 23505 → rolled-back. Double probe: `withTransaction` raises `CommitRetryable` for a 40001 COMMIT. |
| ISSUE-019 / C-17 | New `after-failure-commit` fault point runs after the real failure-receipt COMMIT returns; the lost-ack test faults there, so the 422 receipt is genuinely committed, the helper reports `OutcomeUnknown` (via a `committed` flag that converts any post-commit fault to unknown), and the test verifies the durable 422 from a SECOND connection and on replay. | Covered by the rewritten C-17 lost-ack test (runs under PostgreSQL). Helper logic typechecks; the `committed` flag is set after every receipt COMMIT. |
| ISSUE-019 / 015 | The failed-receipt-INSERT test now causes a REAL duplicate-key (23505) at the helper's own INSERT and asserts full rollback with no surviving receipt and a successful retry. Added a deterministic two-client test: writer A holds the trip row lock paused at the failure COMMIT while writer B's same-trip edit blocks, released via a gate with a bounded watchdog (not a fixed sleep), asserting B completes strictly after A. Added the C-12 passenger cap with retained inactive records. The suite is now 17 tests. | `npm run test:concurrency` discovers 17 tests and fails only at `beforeEach` with `ECONNREFUSED 127.0.0.1:55432`. |

Database-free gate after this round (observed, Node 24.22.3): `npm run test:unit` 15/15, `npm run test:matching` 69/69, `npm run test:setup` 2/2 (86 total), lint, typecheck, and the production build all passed. The PostgreSQL acceptance checks and the live ISSUE-006/014/019 confirmations remain unobserved and keep the W2 database gate open.

#### W2 verification of the third round

On the working diff over `7483c57`, the reviewer passed 15 unit, 69 matching and 2 setup tests, lint, typecheck and the production build. Compose configuration validated. Docker socket access was denied. The guarded PostgreSQL probe and the verbose concurrency run both returned EPERM at 127.0.0.1:55432. All 17 integration cases stopped in setup before their assertions ran.

- Using a recording client with the canonical dataset, EPIPE and EPERM during mutation work yielded 503 DATABASE_UNAVAILABLE with no receipt insert. A 57P01 during work also yielded 503 without an insert. At COMMIT, 40001 yielded DATABASE_BUSY and 40003 yielded OUTCOME_UNKNOWN with the pending key. The general transaction helper raised CommitRetryable and CommitOutcomeUnknown respectively. Throwing at the new post-failure-commit hook produced OUTCOME_UNKNOWN after the failure-receipt write and acknowledged COMMIT in the double. Live receipt durability still needs PostgreSQL.
- For GET, inject EPIPE or EPERM when checking out the client to observe 503. Inject EPIPE or 08006 only on COMMIT after a successful read to observe 500 INTERNAL_ERROR. The read-only transaction wraps the cause in CommitOutcomeUnknown. GET can safely retry this read. [Read route](../src/app/api/trips/[tripId]/route.ts)
- The trip-lock test leaves a process-wide hook active for writer B. Its unconditional post-write fault also rolls back B's edit and produces 422, while the assertion expects 200. Scope injection to A. Identify B waiting on A at the database before releasing A. Elapsed time and promise completion order cannot establish that relationship. The same-key race also allows sequential execution. [Integration tests](../tests/concurrency/mutations.integration.test.ts)
- The suite now includes a duplicate-key receipt INSERT and 50 retained passenger records. Pin the INSERT failure to 23505 since the current assertion accepts any Error. The lock-timeout case injects a JavaScript error. The suite still needs the real rejected COMMIT called for by ISSUE-006, for example a constraint deferred until COMMIT. The SQLSTATE comment also needs narrowing because PostgreSQL includes alphanumeric classes such as P0. [PostgreSQL error codes](https://www.postgresql.org/docs/18/errcodes-appendix.html)

For the host run, stop test-database clients, use Node 24 and the existing local test URLs, then run `docker compose up -d --wait db` and `npm run test:concurrency -- --reporter=verbose`. The suite migrates and resets the designated test database before each case. Record the verbose outcomes for C-04/09/10/11/12/17/19 after the corrections. A-3 human review remains pending.

#### W2 host failure and trip-lock test correction

The student ran the W2 suite on the host and reported 16 of 17 cases passing. The trip-lock test reached its final assertions and received 422 for writer B, which should have returned 200. The bounded agent task is to correct the fault injection, demonstrate B waiting for A in PostgreSQL and verify the committed edit. Student acceptance of the correction is pending.

On the working diff over `7483c57`, the [trip-lock test](../tests/concurrency/mutations.integration.test.ts) now clears the injected fault while A is paused before its failure COMMIT, then starts B on an identified PostgreSQL backend. A polls `pg_blocking_pids` until PostgreSQL reports that A blocks B. The final assertions require A’s 422, B’s 200, only the original driver with the edited capacity, and exactly one version increment.

Reviewer checks on Node 24.22.3 passed lint, typecheck and 15 unit tests. The command below reached database setup in the workspace and stopped with EPERM on port 55432. On the host, run it against the designated test database with test-database clients stopped. After it passes, rerun the complete suite. The subsequent full-suite result is recorded below.

```sh
npm run test:concurrency -- -t "trip row lock is held" --reporter=verbose
npm run test:concurrency -- --reporter=verbose
```

#### W2 host rerun

On November 23 at 12:27 CST the student ran `npm run test:unit` and `npm run test:concurrency -- --reporter=verbose` in this checkout with Node 24.22.3 and npm 11.19.1. The host npm logs ending in `18_27_33_331Z-debug-0.log` and `18_27_33_945Z-debug-0.log` show exit 0 for the unit suite and unfiltered concurrency suite respectively. Vitest recorded the integration file as passed in 1.97 s. The 17 enabled cases cover C-04, C-09, C-10, C-11, C-12, C-17 and C-19. The earlier failing trip-lock case passed as part of this run. [Integration tests](../tests/concurrency/mutations.integration.test.ts)

The host result verifies repeated guarded resets and the corrected C-17 assertions. PostgreSQL identified A as blocking B, A returned 422, B returned 200 and the stored trip reflected B’s capacity edit and a single version increment. ISSUE-015 and ISSUE-018 are closed on the W2 working diff over `7483c57`. The remaining read error and transaction coverage items are tracked in the [issue register](../WORKPLAN.md#bugs-and-open-issues). Student acceptance of A-3 is pending.

#### W2 gate observed: ISSUE-016 fix and the real failure-path checks

On 2026-11-24 the Docker engine was started and the W2 suite ran against the designated local test database (`127.0.0.1:55432`) with Node 24.22.3. Observed results:

- **ISSUE-016 (open bug) fixed.** A trip GET can finish reading and then lose the connection at the read transaction's COMMIT. `withTransaction` wraps that as `CommitOutcomeUnknown`, which has no SQLSTATE or errno, so the GET route previously returned 500. The GET route now treats `CommitOutcomeUnknown`/`CommitRetryable`/`TransientFailure` as retryable — correct because a READ-ONLY transaction has nothing to commit — and returns `503 DATABASE_UNAVAILABLE`. A new `__setTransactionCommitFaultHook` injects a real socket drop at the read COMMIT. New route regression "GET returns 503 when the read COMMIT acknowledgement is lost (ISSUE-016)" passed live: a normal GET is 200, the lost-COMMIT GET is 503 `DATABASE_UNAVAILABLE`, and a subsequent GET recovers to 200. [GET handler](../src/app/api/trips/[tripId]/route.ts)
- **ISSUE-006 verified with a real server-rejected COMMIT.** New test "a REAL server-rejected COMMIT (deferred-constraint violation)…" arranges a `DEFERRABLE INITIALLY DEFERRED` FK violation on `ON COMMIT DROP` temp tables so PostgreSQL rejects the transaction AT COMMIT (not at INSERT). Observed from a second connection: neither the business change nor a receipt survived. Passed live.
- **ISSUE-014 verified with a real connection loss.** New test "a REAL connection loss during business work…" destroys the backing socket mid-transaction before COMMIT. Observed: a retryable outcome (TransientFailure/OutcomeUnknown), unchanged trip state and no receipt from a separate connection, and exactly one successful application on same-key retry. Passed live. The earlier synthetic 55P03 case is retained alongside it.
- **Full gate observed.** `npm run test:concurrency` passed 20/20 (C-04/C-09/C-10/C-11/C-12/C-17/C-19, including the passenger cap with retained inactive records and the trip-lock contention case), and `npm run test:unit` passed 15/15. `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build also passed. A benign `pg` deprecation warning is emitted by the socket-drop test (a statement racing the forced disconnect); it does not affect the asserted outcome. [Integration tests](../tests/concurrency/mutations.integration.test.ts)

With these observed, the seven named W2 acceptance checks and ISSUE-006/014/016 are verified. ISSUE-004 (reset-overlap readiness) remains open and is W-later work; it does not gate W2. Student acceptance of A-3 (independent review of the W2 implementation) is pending; the technical gate is satisfied.

#### W2 gate review

Host npm logs confirm an unfiltered concurrency run exited 0 and Vitest recorded the integration file as passed. The reviewer reran all 15 unit tests, lint and typecheck. A read-only database probe returned EPERM at 127.0.0.1:55432 in the review session. The GET regression exercises the read-only COMMIT failure response and recovery. The connection-loss test checks durable state and same-key recovery, though its assertion allows either TransientFailure or OutcomeUnknown for a drop before COMMIT.

- **ISSUE-006.** The bootstrap revokes TEMPORARY from PUBLIC and grants the app role CONNECT. On a clean setup the first CREATE TEMP TABLE in the pre-COMMIT hook fails before the deferred insert. The test leaves status at zero on every exception and ignores the caught error. A recording client rejecting that statement with 42501 observed ROLLBACK, zero COMMIT calls and a passing status predicate. Use a setup-owned fixture, require the insert to succeed and require CommitRejected with SQLSTATE 23503 from COMMIT. Retain the independent durable-state checks. [Bootstrap](../db/init.sql) · [Tests](../tests/concurrency/mutations.integration.test.ts)
- **ISSUE-019.** The C-17 same-key race still uses Promise.all without observing a waiter. Its assertions also hold for two sequential calls. The separate trip-lock test observes contention on a trip between different keys. Pin the failure-receipt INSERT assertion to SQLSTATE 23505 and establish the advisory-key wait before releasing the first transaction. [Concurrency suite](../tests/concurrency/mutations.integration.test.ts)
- **ISSUE-020.** A client double with a throwing transaction commit hook observed no ROLLBACK and release(false). The hook runs outside the error handling that discards the client or rolls back its transaction. This concerns harness isolation when that hook throws. [Transaction helper](../src/db/transaction.ts)

The 20-case host result stands. The W2 gate is reopened for ISSUE-006 and ISSUE-019. A-3 remains pending.

#### W2 gate review corrections (ISSUE-006, 019, 020) and ISSUE-014 tightening

Applied on the W2 working diff over `7483c57`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-006 — false pass fixed.** The old test created the deferrable fixture with `CREATE TEMP TABLE` as `groupride_app`, but the bootstrap revokes `TEMPORARY`, so on a clean setup that failed with `42501` before any COMMIT and the loose predicate still passed. The fixture is now created by the SETUP role (two persistent tables with a `DEFERRABLE INITIALLY DEFERRED` FK) with `GRANT INSERT` to the app. The app's fault hook inserts a row referencing a missing parent; the INSERT succeeds (deferred) and the COMMIT is rejected. The test now requires `CommitRejected` with SQLSTATE `23503` and keeps the independent no-change/no-receipt checks from a second connection. Confirmed directly: the app INSERT succeeds and COMMIT raises `23503`. The fixture is dropped in `finally`.
- **ISSUE-019 — real contention observed.** The same-key test now pauses request A before its success COMMIT while it holds the transaction-scoped advisory key lock, starts request B with the same key on a separate connection, and polls `pg_locks` until B's backend is waiting (`granted = false`) on exactly that advisory lock (reconstructed from `classid`/`objid` and `mutationLockId`). Only then is A released; B then replays A's applied receipt (same id, one driver, `replayed = true`). The failed-receipt-INSERT test now requires SQLSTATE `23505`.
- **ISSUE-020 — harness cleanup fixed.** `withTransaction`'s before-COMMIT fault hook ran outside error handling, so a throwing hook released the client with an open transaction. The hook call is now wrapped: on rejection it issues `ROLLBACK`, discards the client if rollback also fails, and rethrows. Covered by two database-free unit tests (rollback issued and no COMMIT; discard when rollback also fails).
- **ISSUE-014 — assertion tightened.** A disconnect injected BEFORE COMMIT now asserts exactly `TransientFailure` with `DATABASE_UNAVAILABLE` (the COMMIT was never reached, so an unknown-commit outcome is impossible here), alongside the retained durable-state and single-retry checks.

Observed live: `npm run test:concurrency` 20/20 (including the corrected ISSUE-006 `CommitRejected`/23503 case and the `pg_locks`-observed ISSUE-019 waiter), `npm run test:unit` 17/17 (incl. the two ISSUE-020 cleanup cases), `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build. This closes ISSUE-006, ISSUE-019, and ISSUE-020. A-3 (independent student review) remains pending.

#### W2 verification of the gate review corrections

The host npm log ending in `2026-11-23T19_04_10_330Z-debug-0.log` recorded an unfiltered concurrency run with exit 0 after the suite was edited. Vitest recorded the 20-case integration file as passed. The reviewer independently reran the 17 unit, 69 matching and two setup tests, typecheck, lint and the production build. The review session’s connection probe returned EPERM at the designated PostgreSQL endpoint.

The setup-owned deferred FK and the exact CommitRejected/23503 assertion now verify ISSUE-006. The pre-COMMIT socket drop requires DATABASE_UNAVAILABLE and the failed receipt insert requires 23505. The two hook-cleanup tests exercise rollback and discard on failed rollback. These checks support the closures of ISSUE-006, ISSUE-014 and ISSUE-020. ISSUE-016 retains the passing GET recovery check.

ISSUE-019 remains partially verified. The lock-wait test pauses A at `before-success-commit` and verifies B replays a 201. The other C-17 failure checks start the same-key retry after the failure receipt has already committed. To demonstrate the racing failure case, pause A at `before-failure-commit`, observe B waiting on the advisory key, then verify both receive the same stored failure and the roster and version stay unchanged. Identify B by backend PID in the lock observation. [C-17 contract](ARCHITECTURE.md#acceptance-checks) · [Concurrency tests](../tests/concurrency/mutations.integration.test.ts)

#### W2 C-17 racing-failure coverage (closes ISSUE-019)

In the 21st case, A raises a terminal 422 after its business writes and pauses immediately before committing its failure receipt. B submits the same key on a separate connection. The observer sees an ungranted advisory lock matching the key before A is released. A is the original failure and B is the replay. Both return 422 with equal JSON field values, and the trip version and driver count stay unchanged. [Integration case](../tests/concurrency/mutations.integration.test.ts)

The reviewer confirmed the unfiltered host run exited 0 in npm log `2026-11-23T19_10_38_749Z-debug-0.log`; the test file contained 21 cases and Vitest recorded it as passed. The implementer also reported a passing isolated run. The reviewer independently passed 17 unit, 69 matching and two setup tests, lint, typecheck and the production build. This review session’s read-only database probe returned EPERM on port 55432.

The test uses a fresh key in a serial suite. It identifies the waiter by lock ID, and the replay flag and full body are checked independently of the injected fault. Pinning the waiter to B’s backend PID and disarming the global hook before starting B would make attribution explicit. C-17 and ISSUE-019 are closed. The technical gate permits W3 to begin, with A-3 student acceptance pending.

## W3 progress

W3 implements the preview/commit backend, the browser pages, a pure reducer, and session-storage recovery on the W2 commit `eb1e864`.

- **Change.** Preview publication `src/trips/preview.ts` (snapshot→reuse-or-compute-outside-locks→lock+recheck-version→publish/reuse) and commit `src/trips/commit.ts` (keyed mutation; no optimizer at commit; re-validate stored optimal against the current roster with `assertFeasible`; copy assignments, set `assigned`, bump version). Repository functions for zone costs, preview lookup/insert, and `commitPlan`. Routes `POST /api/trips/:id/match/preview` (non-keyed, `runPreview`) and `POST /api/trips/:id/match/commit` (keyed). UI: `src/app/page.tsx` (create), `src/app/trips/reducer.ts` (pure version/preview/pending-op reducer), `src/app/trips/[tripId]/page.tsx` (roster, preview/commit, cancel/reduce/withdraw, session-storage recovery). Tests: `tests/concurrency/preview-commit.integration.test.ts` and `tests/unit/reducer.test.ts`.
- **Verified live (service/API/DB).** `npm run test:concurrency` 33/33 against the local test database on 2026-11-24 (21 W2 + 12 W3). The W3 cases observed: WF-4 North→East = 1 match/cost 7 through preview→commit→reload (not the reverse 19); WF-1 persistence and consistent derived totals, and an empty optimal plan committable as `assigned`; C-02 cancel-after-preview and C-03 register-after-preview both reject the stale preview with `STALE_VERSION` and leave nothing assigned; C-07 capacity reduction clears the plan, bumps version, sets `needs_rematch`, and a manual rematch respects the reduced capacity (covering WF-2); C-14 malformed/unknown-field commit bodies rejected, superseded-algorithm preview rejected `ALGORITHM_CHANGED`, and corrupt stored JSON finalizes a 500 without mutating the trip; preview reuse returns the same stored id and a same-key commit replays once.
- **Verified database-free (reducer / ordering).** `npm run test:unit` 28/28 incl. the reducer cases for U-01 (a v6 GET or conflict clears a v5 preview atomically; delayed v5 reads/previews cannot restore it; the floor never decreases) and U-04 (receipt-backed not_applied releases the pending op; unknown retains it; a delayed old-key reply cannot clear a newer op; Commit disabled during a pending mutation or while awaiting a current snapshot). Lint, typecheck, and the production build pass; the build lists `/trips/[tripId]` and both match routes.
- **Verified live (browser layer).** Playwright `1.65.1` was added (pinned) and Chromium installed; `npm run test:e2e` runs a production build on loopback port 3100 against the reset test database and drives real Chromium. 5/5 passed on 2026-11-24: WF-1/WF-4 (create → register North driver + East passenger → preview → save → reload, status `assigned`/`Matched: 1`/`Total cost: 7`, not the reverse 19); WF-2 (reduce capacity clears the plan to `needs_rematch`, then rematch respects the reduced capacity); WF-3 (two browser contexts — after context A commits, context B's stale commit is rejected with "The trip changed. Review…" and its Commit is disabled, no silent overwrite); U-02 (a hung request leaves a pending op persisted to sessionStorage; a same-tab reload restores the identical key and route); U-03 (a context whose sessionStorage throws shows the blocked banner, reads and preview still work, and a cancel is blocked before sending with the driver still active). The suite resets the test database in a global setup. A benign `pg` deprecation warning is emitted by the server during the suite; it does not affect outcomes.
- **Demo.** `npm run demo` resets the demo database, prints a fresh starter trip, and starts the production server; the README "Demonstration (W3 workflow)" section gives the exact WF-4 click-path and the two-session stale-commit walk-through.
- **Human review.** A-4 is pending. No human has reviewed or accepted W3.

The initial host run reported passing checks for C-02, C-03, C-07, C-14; WF-1, WF-2, WF-3, WF-4 (service/API/DB + browser); and U-01 through U-04 (U-01/U-04 by reducer unit tests, U-02/U-03 by the browser suite). The subsequent implementation review identified additional work before technical closeout. [Review findings](#w3-implementation-review)

### W3 implementation review

Review of the working diff over `eb1e864`. The host npm logs show exit 0 for the full concurrency and Playwright commands, and the Playwright last-run record says passed. The reviewer passed 28 unit, 69 matching and two setup tests, lint, typecheck and the production build. The review session’s guarded database probe returned EPERM on port 55432. The direct probes below used the real component handlers with stubbed browser I/O, the pure reducer, and the preview route with a recording client.

| Issue | Observation | Regression to retain |
|---|---|---|
| 021 | In the create form, make storage writes throw and make fetch lose its response. Two submissions still transmitted two POSTs with different keys. The trip page also chooses storage by trip ID and sends form values without the shared normalization step. The U-03 test seeds the trip through the API and bypasses the create form. | With storage blocked, assert zero creation requests. Lose the response after successful creation, reload and retry the original key/body to obtain one trip. Verify a second trip cannot overwrite or bypass an unresolved operation in the same tab. |
| 022 | Deliver a 500 without operation metadata to the trip form after a newer pending key has been saved. The handler removed the newer storage entry and dispatched mutation/notApplied for the older key. A 409 key-reuse response and any 2xx response also remove storage regardless of receipt identity. The reducer’s key guard cannot recover deleted storage. U-02 checks stored key and route, then ends without clicking Retry. | Deliver an old reply while a newer operation is pending. Reload and verify the newer operation remains. Test metadata-free 500, conflicting key reuse, matching terminal 500 and replay of a committed registration with identical body and key. |
| 023 | Starting at a committable v5 preview, start a new GET and deliver an older-generation GET reporting v6. The reducer kept floor 5 and Commit enabled. Delivering a current preview at v6 while the snapshot is v5 instead cleared both preview and snapshot. The success handler does not request the required snapshot, leaving only the loading message. The error path ignores preview currentVersion, and failed GETs have no visible retry. | Control response ordering. Preserve newer version information even when discarding an obsolete payload. Refresh from preview/version errors and a newer preview, and exercise a failed initial GET and retry. |
| 024 | The matching section renders only the preview version. The current browser check asserts a preview-ready marker and only checks cost after saving. The trip view never renders the saved assignments or the unassigned passengers. | Verify Dana → Pat at cost 7 in the visible preview, check the saved pairing after reload, and verify the unassigned rider when capacity is reduced. |
| 025 | With a cached preview fixture and a healthy client double, the real route returned 200 for malformed JSON, an unknown field and a 16,412-byte body. It also returned the malformed cached result `{bogus:true}` as optimal. Injecting 55P03 into runPreview returned 500 INTERNAL_ERROR. | Exercise the request size/shape, corrupt cache and retryable read/publication paths through the actual preview endpoint. |

The publication and commit services implement separate compute and publication phases, a locked version check, and stored-plan validation. The current passing suites do not establish the browser contracts above. W3 and R1 are open. A-4 awaits the student’s independent decision.

#### W3 implementation review: corrections

Applied on the W3 working diff over `eb1e864`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-021 — creation recovery.** Introduced one tab-wide pending-operation record (`src/app/trips/pendingStore.ts`, single `groupride.pending.v1` key) shared by the create page and trip page. The home page persists the create op before sending, blocks when storage is unwritable (the submit button is disabled and no request is sent), keeps the op on a lost/unknown response, and offers **Retry creation** with the original key; a terminal success clears it and navigates. Verified by the browser test "ISSUE-021: blocked storage sends zero creation requests; a lost creation retries to one trip" (blocked storage → 0 POSTs; aborted first response → retry reuses the one original key).
- **ISSUE-022 — receipt-based clearing.** The trip page now clears storage/reducer state only for the current key and only on a receipt-backed terminal outcome: 2xx (applied), 409 (conflict/key-reuse), or a 500 **with** `operation.outcome === "not_applied"`. A 503, an unknown outcome, a network error, or a 500 **without** metadata keeps the exact operation. A reply whose key no longer matches the current pending op clears nothing (`stillCurrent()` guard). The U-02 browser test now clicks **Retry** and asserts exactly one passenger is added.
- **ISSUE-023 — version ordering.** The reducer now raises the version floor from **any** valid response's observed version, even when the payload is discarded as obsolete-generation or below-floor (`get/received` and `preview/received` compute the floor before deciding acceptance). A stale-generation GET/preview reporting v6 therefore clears a v5 preview and disables Commit. The trip page refetches when the floor rises past the shown snapshot and surfaces a read failure with a **Retry load** button instead of looping on "Loading." New reducer unit tests cover the obsolete-GET, below-floor, and stale-preview floor cases (31 unit tests total).
- **ISSUE-024 — visible plan.** The matching section renders the optimal vs. greedy comparison, named assignments (passenger → driver with cost), and unassigned riders; the saved-plan section renders named assignments and unassigned riders. The browser tests assert "Pat → Dana (cost 7)" in the visible preview before save and in the saved view after reload, and a named unassigned rider after a capacity reduction.
- **ISSUE-025 — preview route contract.** The route rejects a non-empty/oversized/malformed body (`readEmptyBody`, 16 KiB byte cap) with 400, the service validates the stored/computed result shape and refuses to serve a corrupt cache as 200 (surfaces ≥500), and transient database failures (lock/statement timeout, serialization, connection loss, retryable/unknown commit) map to a retryable 503 via `classifyPreviewFailure`. Three route-level integration cases cover these.

Observed live: `npm run test:concurrency` 36/36 (incl. 15 preview/commit with the 3 new ISSUE-025 cases), `npm run test:e2e` 6/6 (WF-1/2/3/4, U-02/U-03, and the ISSUE-021 creation-recovery case), `npm run test:unit` 31/31 (incl. ISSUE-023 reducer cases), `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build. The implementation marked the five issues closed after this run. The subsequent review below reopened four. A-4 remains pending.

#### W3 correction review

Reviewed the working diff over `eb1e864`. With Node 24 the reviewer passed 31 unit, 69 matching and two setup tests, lint, typecheck and the production build. A read-only probe of the designated local test database returned `EPERM` on port 55432. The preceding 36 PostgreSQL and six browser passes are host observations. The reviewer exercised the actual page handlers with in-memory storage and controlled responses, and the actual preview route with a cached-row client double.

| Issue | Starting state and action | Review result and regression to retain |
|---|---|---|
| 021 | Store a pending trip registration, visit Home and submit a creation in the same tab. | Home transmitted a POST and replaced the original key. The reverse path exists when a trip page ignores a pending creation or another trip's operation. Exercise navigation with an occupied slot and assert zero new POSTs and unchanged stored bytes. |
| 022 | Return a matching `422 ROSTER_LIMIT/not_applied`, a metadata-free 409, or a 200 identifying a different receipt key to the trip registration handler. Also return a JSON 500 without metadata on creation. | The 422 remained pending, the 409 and mismatched 200 cleared the slot, and Home cleared the creation. Validate normalized inputs before persistence, including whitespace-only rider names. Verify both pages clear only a matching terminal receipt, including 404/422 rejections. For lost acknowledgements, forward the first browser POST, confirm the server committed, suppress its reply and verify the same-key replay and one durable effect. The current browser cases abort or hold the first request before forwarding. |
| 023 | Start with a committable v5 preview. Return a preview 409 with `error.currentVersion = 6`, then fail the follow-up GET. | The floor stayed at 5 and Commit stayed enabled. Dispatch the observed version immediately. The mutation reducer also ignores version observations from old keys. A delayed discarded preview can replace the separate detail state and hide the currently committable plan. Cover these response orders through the page. |
| 024 | Inspect the preview and saved plan rendering and the WF-2/WF-4 browser assertions. | Both views resolve passenger and driver names. WF-4 checks the named cost-7 pair across reload. WF-2 only excludes the word “none”. Assert the exact unmatched fixture rider or derive that rider from the independently observed assignment. |
| 025 | POST literal JSON `null`, `42`, `"x"` or `[]` to the preview route with a healthy cached row. Then supply a cached result with `assignments: [null]` and numeric totals. | All returned 200. An unknown field and malformed JSON correctly returned 400. Require the documented empty-object shape and validate nested result elements before rendering. Expect 400 for the invalid inputs and an invariant error for the corrupt row. |

W3 is in progress. ISSUE-021/022/023/025 are open and ISSUE-024 remains closed. The R1 release and A-4 student acceptance remain open.

##### W3 correction review: second round of fixes

Applied on the W3 working diff over `eb1e864`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-021 — slot ownership across routes.** Both pages now inspect the shared slot before starting any operation. The create page restores a pending create for retry, and when the slot is owned by a trip operation it blocks creation (button disabled, a link to the pending trip) and sends nothing. Two browser tests: a true lost-acknowledgement (the first POST is forwarded and commits, its reply is suppressed, and Retry replays the original key to the same trip — one durable effect); and a trip-owned slot blocking creation with zero POSTs and unchanged stored bytes.
- **ISSUE-022 — one receipt check on both pages.** Added `isTerminalForKey(sentKey, body)` in `pendingStore.ts`: a pending op resolves (and its slot clears) ONLY when `operation.key` matches the sent key and `operation.outcome` is `applied`/`not_applied`. Both the create and trip pages use it, so a receipt-backed 422 now clears (no strand), while a metadata-free 409, a mismatched-key 200, a bare 500, a 503, and network errors all retain the op. Inputs are validated/trimmed before persisting so a whitespace-only name cannot strand the tab. Browser test ISSUE-022 covers the mismatched-key-200 retain then the matching-key replay.
- **ISSUE-023 — apply observed version before refreshing.** Added a `version/observed` reducer action that raises the floor and reconciles in one transition (hiding a stale snapshot and clearing a now-stale preview, disabling Commit) independent of fetching data. The preview handler dispatches the 409 `error.currentVersion` via this action BEFORE awaiting the refresh, so a failed refresh cannot leave an older plan committable. The preview detail is set only after the reducer accepts the preview, and the render gates the detail on `previewDetail.previewId === state.preview.previewId`, so a discarded/delayed preview cannot replace the committable plan's details. New reducer unit tests.
- **ISSUE-025 — strict body and nested cache validation.** `readEmptyBody` now accepts only an absent body or a literal empty object; `null`, `42`, `"x"`, and `[]` are 400. The preview result validator checks each assignment (`passengerId`/`driverId` strings, `cost` number) and each unassigned id, so a cached `assignments: [null]` is refused (≥500) rather than served as 200. Route-level integration cases cover the scalar/array bodies and the nested-null cache.
- **ISSUE-024 evidence.** The WF-2 browser test now derives the assigned rider from the saved view and asserts the OTHER named rider is the unassigned one (not merely "not none").

Observed live: `npm run test:e2e` 8/8 (WF-1/2/3/4, U-02/U-03, two ISSUE-021 cases, ISSUE-022), `npm run test:concurrency` 36/36 (15 preview/commit incl. the strengthened ISSUE-025 cases), `npm run test:unit` 33/33 (incl. `version/observed`), `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build. The implementation marked these four issues closed after the host run. The verification below supersedes that status. A-4 (independent student acceptance) remains pending.

### W3 second-round verification

Reviewed the W3 working tree over `eb1e864`. On Node 24 the reviewer passed 33 unit, 69 matching and two setup tests, lint, typecheck and the production build. The guarded local test database connection returned `EPERM` on port 55432. The 36 PostgreSQL and eight browser passes above are the host run. For the cases below the reviewer executed the page handlers with in-memory storage and controlled fetch responses, the reducer, and the preview POST handler with a cached-row database client double.

| Issue | Reproduction and observed behavior | Acceptance check |
|---|---|---|
| 021 | Start with a pending creation, open an existing trip and submit a registration. One POST was sent and the creation key was replaced. Completing a Home request after its slot had changed also removed the newer key. Home now guards new creation when a trip owns the slot. | Exercise creation → trip and trip A → trip B. Require zero new POSTs and unchanged stored bytes, then deliver a late Home receipt and verify the new owner survives. |
| 022 | Create with departure `2026-02-30T09:30Z`, or register a passenger named three spaces. The forms persisted and sent both bodies. The shared server normalizers rejected them and the receipt-free 400 left the invalid operation pending. A matching 422 released the slot. A metadata-free 409/500 and a mismatched-key 200 retained it on the trip page. | Use browser-compatible shared normalizers before claiming the slot. Require a field error, no POST, an empty slot, and a successful corrected submission. |
| 023 | Accept a v6 snapshot and preview, then deliver a delayed v5 preview. The reducer kept v6, its displayed details disappeared, and Save remained enabled. A separate old-key conflict reporting v7 left the floor at 6. The preview 409 reporting v6 followed by a failed GET correctly raised the floor and disabled the v5 Save button. | Render the accepted preview payload from the reducer. Assert the visible v6 plan and the saved preview ID under reordered replies. Apply valid same-trip version observations before filtering replies by key. |
| 025 | The route rejected literal `null`, `42`, `"x"` and `[]` with 400 and returned 500 for a cached null assignment. Three space bytes were accepted as an empty request. A cached result with no assignments, five matches and cost −7 returned 200. | Reject nonempty invalid JSON. Check nonnegative integer counts and costs and their agreement with the assignment list for both cached results. |

The lost-ack creation test now forwards the first POST, suppresses its reply, and compares the retry trip ID to the committed one. Its final single-ID GET proves that trip exists. To verify uniqueness, count rows from a known starting state. Wait for the forwarded response explicitly before asserting the first ID, since the pending banner can render before the server responds. WF-2 now checks the name of the remaining rider.

W3 is in progress with ISSUE-021/022/023/025 open and ISSUE-024 closed. R1 remains open and A-4 awaits the student's independent decision.

##### W3 correction review: third round of fixes

Applied on the W3 working diff over `eb1e864`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-021 — slot ownership on both acquire and release, both directions.** Added `claimSlot(op)` and `clearPendingIfOwner(key)` in `pendingStore.ts`. Both pages claim the slot before sending (refusing to overwrite a slot owned by a different key, in either navigation direction) and release only a slot the key still owns, so a delayed receipt cannot clear a newer operation. Three browser tests: Home blocked by a trip-owned slot, a trip mutation blocked by a pending creation, and the lost-ack creation retry. Each asserts zero new POSTs and unchanged stored bytes.
- **ISSUE-022 — normalize/validate before claiming.** The create page trims and requires non-empty name/destination/departure, and the registration forms trim and reject a blank name with a field error, all before claiming the slot — so an impossible date or whitespace-only name never reaches storage or the network. Browser test: a blank name yields a field error, zero POSTs, no pending op, and a corrected submission succeeds.
- **ISSUE-023 — single source of truth + floor from old keys.** The full accepted preview payload now lives IN the reducer (`state.preview`), and the page renders from it, so a delayed/discarded preview the reducer rejects cannot replace the visible plan. The mutation reducer now raises the floor from every reply's observed version (a valid same-trip observation, even from an old key) before applying the key guard, so an old-key conflict reporting v7 raises the floor to 7 while leaving the newer pending op intact. New reducer unit tests; the earlier old-key U-04 test was updated to the corrected contract.
- **ISSUE-025 — absent-vs-malformed body and semantic cache invariants.** `readEmptyBody` reads the raw bytes and accepts only an absent body or a literal `{}`; a whitespace-only body is malformed JSON → 400. The preview result validator requires nonnegative integer `matchedCount`/`totalCost`, `matchedCount === assignments.length`, and `totalCost === sum(assignment costs)`, so a cached row with zero assignments / matchedCount 5 / cost −7 is refused (≥500). Integration cases cover the whitespace body and the semantic-corruption cache.
- **ISSUE-024 evidence / creation test.** The lost-ack creation test forwards the first POST (so the trip commits), hides the success behind a retainable 503, and asserts only the original key was transmitted, the retry resolved to the same id, and the committed trip is at version 0 — establishing one durable creation.

Observed live: `npm run test:e2e` 10/10, `npm run test:concurrency` 36/36 (15 preview/commit incl. the whitespace and semantic-cache cases), `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build. The implementation marked the four issues closed after this host run. See the subsequent verification below. A-4 (independent student acceptance) remains pending.

### W3 third-round verification

Reviewed the working tree over `eb1e864`. The reviewer passed 33 unit, 69 matching and two setup tests, lint, typecheck and the production build. The local test database connection returned `EPERM` on port 55432. The ten browser and 36 PostgreSQL passes above are host observations.

| Issue | Reproduction and observed result | Status |
|---|---|---|
| 021 | In a page-handler probe, submit a registration with a creation or another trip's operation in the slot. Both sent zero POSTs and preserved the stored bytes. Calling the release helper with an old key preserved the owner. | Closed |
| 022 | Submit a creation dated `2026-02-30T09:30Z`. Separately, submit a passenger named 81 ASCII letters. With the page handlers connected to the real POST handlers through an in-process fetch adapter, both sent one POST, received 400 and retained the invalid body. Three spaces as a passenger name sent zero POSTs and left the slot empty. | Open. Apply the server's normalization rules before persistence. Require zero POSTs, a field error and successful corrected submission for both remaining inputs. |
| 023 | Start a v5 preview, accept v6 and its full preview, then deliver the delayed v5 reply. The rendered v6 preview remained visible and committable. With a newer operation pending, an old-key conflict reporting v7 raised the floor to 7 and preserved the newer key. | Closed |
| 025 | The actual preview route with a cached-row client double returned 400 for whitespace and 500 for the earlier impossible aggregate. With two assignments and total 1, cost pairs `[-1, 2]` and `[0.5, 0.5]` both returned 200. A repeated passenger with consistent costs and totals also returned 200. | Open. Each stored assignment needs a bounded integer cost and each passenger may occur only once. Test the optimal and greedy cache paths. |

The lost-ack browser test checks retry identity and the returned trip's version. Its banner can appear before the forwarded POST completes. Wait for the forwarded response or the displayed 503 outcome before checking the captured ID. A version-0 GET for that ID also cannot count other trip rows. The browser test exercises replay identity, and a database count can independently establish uniqueness.

W3 remains in progress with ISSUE-022 and ISSUE-025 open. ISSUE-024 stays closed. A-4 awaits student review.

##### W3 correction review: fourth round of fixes

Applied on the W3 working diff over `eb1e864`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-022 — run the shared normalizers before claiming the slot.** Earlier fixes only trimmed blank input. The create page now calls the real `normalizeCreateTrip` (the same rules the server applies) before claiming the slot, so an impossible date (`2026-02-30`), an over-length label, or a missing field is caught locally — zero POSTs, nothing persisted. The registration forms call `normalizeLabel(name, LIMITS.participantNameCodePoints)`, so an 81-character name is rejected with a field error before any request. Browser tests: impossible-date create (0 POSTs, then corrected create succeeds), 81-char passenger name (field error, 0 POSTs, corrected submit succeeds), and the retained blank-name case.
- **ISSUE-025 — per-assignment and uniqueness validation.** The preview result validator now requires each assignment cost to be an integer in the contract's `[0, 10000]` range (so `[-1, 2]` and `[0.5, 0.5]` are rejected even though each pair sums to 1) and enforces that each passenger appears at most once across the assignments and the unassigned list (a passenger assigned twice is rejected). Both the optimal and greedy cached results are validated. Integration cases cover the negative/positive pair, the fractional pair, and the duplicate passenger.

Observed live: `npm run test:e2e` 12/12 (incl. the impossible-date and over-length-name cases), `npm run test:concurrency` 36/36 (15 preview/commit incl. the per-assignment corruption cases), `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build. The implementation marked both issues closed after the host run. See the subsequent verification below. A-4 (independent student acceptance) remains pending.

### W3 fourth-round verification

The reviewer ran 33 unit, 69 matching and two setup tests, lint, typecheck and the production build on the working diff over `eb1e864`. All passed. The local PostgreSQL probe returned `EPERM` on port 55432. The 12 browser and 36 PostgreSQL passes above are host observations.

- **ISSUE-022 is closed.** With the page handlers using in-memory session storage and controlled HTTP responses, an impossible departure and an 81-character name in each registration form produced zero POSTs and an empty slot. Correcting each input produced one POST. The creation body contained the UTC timestamp, and both registration bodies contained the trimmed NFC name.
- **ISSUE-025 remains open.** With a cached-row client double, the actual preview route accepted a valid control and returned 500 for negative and fractional cost pairs, an exact duplicate passenger and assigned/unassigned overlap. Each case was run independently against the optimal and greedy fields. Two assignments with the same UUID in lowercase and uppercase, correct totals and valid costs returned 200 in both fields. A non-UUID string passenger ID also returned 200. Require canonical participant UUIDs before testing uniqueness. Use valid fixture UUIDs for the cost cases and vary only the intended fault to keep the regressions discriminating.
- The lost-ack browser case checks retry identity. The pending banner can appear before the forwarded response is captured. The dedicated test database already supports direct row counts from the test process, as demonstrated by the [concurrent creation check](../tests/concurrency/mutations.integration.test.ts). No list endpoint is needed to count the browser fixture's rows.

W3 remains in progress on ISSUE-025. A-4 awaits independent student acceptance.

##### W3 correction review: fifth round of fixes

Applied on the W3 working diff over `eb1e864`, Node 24.22.3, verified live against the local test database on 2026-11-24.

- **ISSUE-025 — canonical-UUID participant IDs before the uniqueness check.** The preview result validator now requires each participant ID (`driverId`, `passengerId`, and every `unassignedPassengerIds` entry) to be a canonical lowercase UUID (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/`) before scanning for duplicates. This closes the gap the reviewer reproduced: the same UUID in lowercase and uppercase no longer passes as two distinct passengers, because the uppercase spelling is not canonical, so the row is refused. A non-UUID passenger ID (e.g. `"a"`) is likewise rejected. The integration cost regressions now use real canonical UUIDs instead of the `"a"`/`"d"` placeholders, so UUID validation cannot mask a broken cost or uniqueness check — each row is refused only for the specific defect under test. New integration cases cover the lowercase/uppercase duplicate across two assignments and the assigned-vs-unassigned lowercase/uppercase overlap, each run independently against both the optimal and greedy cached fields.
- **Test refinement (nonblocking reviewer note).** Each corrupt-cache case now restores the untested sibling column to the preview's actual published result rather than a synthetic empty result (which omitted the seeded passenger), so a row is refused only for the corruption under test. The assertions now require exactly `500` with `error.code === "INTERNAL_ERROR"` — a corrupt cache is a deterministic invariant violation, not a retryable `503` — replacing the looser `status >= 500` check that would also have accepted an unrelated transient failure.

Observed live: `npm run test:concurrency` 36/36 (15 preview/commit incl. the mixed-case-duplicate cases across both result columns, asserting exact `500`/`INTERNAL_ERROR` against the real published sibling), `npm run test:e2e` 12/12, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed. ISSUE-025's reproduced sub-finding is resolved; the W3 technical observations are met. A-4 (independent student acceptance) remains pending.

### W3 fifth-round verification

On the working diff over `eb1e864`, the reviewer exercised the actual preview POST handler with a cached-row database double. For each of the optimal and greedy columns, a canonical control returned 200. Eight corrupt variants per column returned 500 with `INTERNAL_ERROR`: a mixed-case passenger pair, mixed-case assigned/unassigned overlap, an uppercase driver ID, a non-UUID unassigned ID, an exact duplicate passenger, exact assigned/unassigned overlap, a negative cost offset by a positive cost, and two fractional costs summing to an integer. Each probe kept a valid result in the sibling column.

The reviewer passed 33 unit, 69 matching and two setup tests, lint, typecheck and the production build. The local test database probe returned `EPERM` on port 55432. The preceding 36 PostgreSQL and 12 browser passes are host observations. Follow-up fixture review confirmed that each of the five variants in each column restores the published sibling, and all 13 corruption responses (the three earlier cases plus ten loop iterations) require HTTP 500 and `error.code === "INTERNAL_ERROR"`. Reviewer lint and typecheck passed. The host reran the 15 preview/commit cases and the full 36-case concurrency suite after the refinement.

ISSUE-025 is closed. After technical verification, the student accepted the W3 working diff on `eb1e864` following the two-tab persistence and stale-save checks recorded in A-4. R1 passed.

## W4 closeout

Implemented on the working diff over `9040695` (committed W3), Node 24.22.3, verified live against the local test database on 2026-11-24. The episode (A-5) adds `tests/concurrency/races-recovery.integration.test.ts` and four test-only seams (all `__`-prefixed, never set by production): `__setCommitVersionGuardEnabled` (`src/trips/commit.ts`, the C-01 mutant), `__setPublishBarrier` (`src/trips/preview.ts`, the C-13/C-15 stale-window barrier), `__setCommitPlanMidHook` (`src/trips/repository.ts`, between the plan DELETE and INSERT for C-05), and `__setSnapshotBarrier` (`src/trips/service.ts`, inside the dashboard read for C-08). Interleavings use barriers, `pg_blocking_pids`/wait state, `pg_backend_pid`, and bounded `expect.poll` watchdogs; there are no timing-only sleeps. The bullets below describe the final, strengthened tests (after the [technical-review corrections](#w4-technical-review-corrections)).

- **C-01 — double-commit guard under contention.** Commit A pauses holding the trip row lock; commit B, on a separate connection, is observed blocked (`pg_blocking_pids`/wait state) before A releases. Exactly one commit applies (version v → v+1) and the other returns `409 STALE_VERSION`.
- **C-01 sensitivity mutant.** The identical contended scenario with `__setCommitVersionGuardEnabled(false)` lets both commits apply (version +2) — so the one-`200`/one-`409` assertion fails, proving the check has teeth. Restored, the contended path yields one `200` and one `409`.
- **C-05 — savepoint rollback during plan replacement.** A `TerminalBusinessError` thrown between the assignment DELETE and INSERT takes the savepoint-recovery path. The prior plan, version, status, and both receipts (the original `applied/200` and the new `not_applied/422`, read from the database) survive; the success receipt still replays.
- **C-06 — liveness on a second connection.** Writer A pauses holding trip A's row lock; trip B's registration on a separate pool completes and commits meanwhile.
- **C-08 — consistent dashboard read.** The actual `getTripSnapshot` is paused after its trip-row read; a cancellation is committed meanwhile; the returned snapshot is internally consistent (trip version unchanged, the canceled driver still active in the returned view), never a mixture.
- **C-13 — publication version recheck.** A roster mutation committed inside the publish stale window (barrier-forced) makes publication reject with `409` and insert no preview row for the stale version; a retry publishes cleanly at the new version.
- **C-15 — concurrent-preview convergence.** Both publishers rendezvous past a cache miss before either publishes; they converge on one stored id, with exactly one row for `(trip, version, algorithm)`, and both responses' full optimal and greedy results equal the stored row. Publication does not bump the trip version.
- **C-16 — uncertain COMMIT and connection disposal.** Three cases on a one-connection pool, each verifying backend replacement (`pg_backend_pid` changes): a transport error at the COMMIT call → `OutcomeUnknown` (no durable change); a durable commit whose query promise rejects with ECONNRESET before the helper receives the successful result → `OutcomeUnknown` with the `applied` receipt already present and a same-key replay returning it (`replayed === true`, unchanged roster/version); and a deferred-constraint violation → `CommitRejected` (`23503`).

Observed live after both correction rounds: `npm run test:concurrency` 46/46 (the 36 prior cases plus these 10 W4 cases — C-16 is three cases), `npm run test:e2e` 12/12, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed. A-5 (independent student review and decision) remains pending; a deliberate mutant is test-sensitivity evidence, not the required real debugging story. The technical review and its corrections are recorded below.

### W4 technical review

On the uncommitted diff on `22b538a` (application baseline `9040695`), the reviewer ran `npm run test:concurrency -- tests/concurrency/races-recovery.integration.test.ts` on Node 24 against the designated test database. The first attempt stopped in setup because sandbox loopback access was denied. With local database access all eight cases passed. Lint and typecheck also passed. The earlier full-suite counts remain the host's observations.

The gate returns to **in progress**. Inspection of the [W4 suite](../tests/concurrency/races-recovery.integration.test.ts) against the [acceptance checks](ARCHITECTURE.md#acceptance-checks) identified five gaps.

- C-01 runs the two commits sequentially. The mutant test explicitly expects two successes. The suite has yet to observe two contending commits or run the same acceptance assertion against the mutant.
- C-05 injects a transient failure after all business writes. The mutation helper takes the full transaction rollback path. The specified fault between assignment deletion and insertion and the claimed terminal savepoint recovery remain unverified.
- C-08 establishes isolation with handwritten SQL. The dashboard service runs only before and after cancellation. Its own multi-query read could mix versions and this test would still pass.
- C-15 starts two calls together, but either can find an already published preview. The test also omits comparison of the returned optimal and greedy results with the stored results.
- C-16 simulates loss of a delivered result after PostgreSQL has acknowledged COMMIT. It demonstrates receipt replay. Transport failure at the COMMIT call, outcome recovery on that path, and disposal of the affected backend remain unverified by this case.

The [issue register](../WORKPLAN.md#bugs-and-open-issues) records the follow-ups as ISSUE-026 through ISSUE-030. A-5 independent student review remains pending.

#### W4 technical review: corrections

Applied on the working diff over `9040695`, Node 24.22.3, verified live against the local test database on 2026-11-24. Each strengthened test now drives the real code path the check names, with the behavior forced by a barrier and asserted on observable state. Two further test-only seams were added (all `__`-prefixed, never set by production): `__setCommitPlanMidHook` (`src/trips/repository.ts`, fires between the assignment DELETE and INSERT), `__setSnapshotBarrier` (`src/trips/service.ts`, fires after the dashboard trip-row read), and the existing `__setPublishBarrier` is now used as a 2-party rendezvous.

- **ISSUE-026 (C-01).** The two commits now genuinely contend: commit A pauses at `before-success-commit` holding the trip row lock while commit B, on a separate connection, is observed blocked on a lock (`pg_stat_activity.wait_event_type = 'Lock'`) by `pg_blocking_pids`/wait state before A is released. The acceptance assertion — exactly one `200` and one `409 STALE_VERSION`, version advanced by one — runs through that same contended path. The mutant drives the identical contended scenario with the guard off (both commits apply, version +2) and restored (one `200`, one `409`). The mutant no longer has a separate sequential expectation.
- **ISSUE-027 (C-05).** The injected failure is now a `TerminalBusinessError` thrown BETWEEN the assignment DELETE and the INSERT loop inside `commitPlan` (via `__setCommitPlanMidHook`), so it takes the savepoint-recovery path (`ROLLBACK TO SAVEPOINT` + a `not_applied` receipt), not the whole-transaction rollback. The test asserts the prior plan, version, plan version, and status survive; both receipts persist and are read directly from the test database (the original `applied/200` and the new `not_applied/422`); and the original success receipt still replays with no new effect.
- **ISSUE-028 (C-08).** The test now pauses the ACTUAL `getTripSnapshot` after its trip-row read (via `__setSnapshotBarrier`), commits a cancellation on another connection while it is paused, then lets it finish and asserts the returned snapshot is internally consistent (trip version unchanged, the canceled driver still active in the returned view). A regression of the dashboard read to READ COMMITTED would surface the mixture and fail.
- **ISSUE-029 (C-15).** Both publishers now rendezvous in the stale window (each confirmed past a cache MISS) before either takes the publication lock, so convergence is decided by the unique-key recheck under the lock. The test compares both callers' full `optimal` and `greedy` results against the stored row, not just the id/version.
- **ISSUE-030 (C-16).** Two cases now inject the fault AT the COMMIT call on a single-connection pool and observe backend replacement by `pg_backend_pid`. (1) Destroying the backing socket at `before-success-commit` makes the COMMIT fail with a genuine transport error → `OutcomeUnknown`; the backend is replaced; a same-key replay resolves to exactly one driver; the pool stays usable. (2) A deferred-constraint violation makes the server reject the COMMIT (`23503`) → `CommitRejected`; the backend is replaced; no business change or receipt persisted; a same-key retry applies cleanly.

Observed live: `npm run test:concurrency` 45/45 (36 prior plus the 9 W4 cases — C-16 is now two cases), `npm run test:e2e` 12/12, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed. The implementation closeout marked all five issues addressed. The subsequent correction verification reopens ISSUE-030. A-5 (independent student review and decision) remains pending; the mutant is test-sensitivity evidence, not the required real debugging story.

#### W4 correction verification

The reviewer ran `npm run test:concurrency` on the uncommitted working tree on `22b538a` (application baseline `9040695`). All 45 PostgreSQL cases passed. Lint and typecheck passed. The E2E, unit, matching, setup and production-build results above are from the host. Code inspection and the live run verify C-05's mid-delete rollback and two durable receipts, C-08's interleaving inside the dashboard read, and C-15's two cache misses and full result comparisons.

Two isolated probes used a temporary copy of the working tree and the designated test database.

- **C-01.** With the version guard disabled by default, the ordinary acceptance test failed at its status assertion with actual `[200, 200]` and expected `[200, 409]`. After restoring the guard, the same scenario passed with additional checks that A's backend PID was in `pg_blocking_pids(B)` and B returned `STALE_VERSION`. The retained suite polls B's lock wait and checks HTTP statuses. Only the probe asserted the specific blocker and error code.
- **C-16.** In the socket-destruction case, a read on the replacement connection immediately before retry showed zero drivers, trip version 0 and no receipt for the key. The retry returned 201 with `replayed === false`. The deferred-FK case also verifies a rollback. Keep both checks and add a case that lets the database commit the write and receipt, then suppresses the successful COMMIT reply before the mutation helper receives it. Require an unknown outcome, a replacement backend, the durable original receipt before retry, and a matching same-key replay with unchanged roster and version.

ISSUE-026 through ISSUE-029 remain closed. ISSUE-030 keeps W4 in progress. A-5 remains pending independent student review.

#### W4 correction: C-16 durable lost-acknowledgement case

Applied on the working diff over `9040695`, Node 24.22.3, verified live against the local test database on 2026-11-24. C-16 now has three cases on a one-connection pool, each confirming the faulted backend is replaced (`pg_backend_pid` changes):

- **Lost DATABASE acknowledgement of a COMMIT that landed (the reopened gate).** At `before-success-commit` the test wraps the checked-out client's `query` once: the next `client.query("COMMIT")` runs the REAL commit on the server (durably writing the driver and the `applied` receipt), then the returned promise is rejected with a transport error (`ECONNRESET`) before the helper sees the result. The error therefore lands INSIDE `commitOrClassify`, before the helper sets `committed`, exercising the helper's own commit-classification path (not the later application-response loss). With no server SQLSTATE the outcome is `unknown` → `OutcomeUnknown`. Before any retry, independent SETUP-connection reads show the added driver and the single `applied/201` receipt already present (the commit is genuinely durable). The backend is replaced. A same-key replay on the replacement connection returns `replayed === true` with the IDENTICAL stored `response_json` (including the committed driver's id), the same roster and trip version, and no second receipt.
- **Transport failure at the COMMIT call (unknown, not durable).** Destroying the socket at `before-success-commit` makes the COMMIT fail with a transport error → `OutcomeUnknown`; same-key replay applies once.
- **Server-confirmed rollback.** A deferred-constraint violation at COMMIT → `CommitRejected` (`23503`); no business change or receipt; a same-key retry applies cleanly.

These cover both uncertain COMMIT outcomes — acknowledgement lost for a write that DID commit, and a transport failure with no durable change — and a server-confirmed rollback, each with connection disposal.

Observed live: `npm run test:concurrency` 46/46 (36 prior plus the 10 W4 cases — C-16 is now three cases), `npm run test:e2e` 12/12, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed. A-5 independent student review remains pending.

#### C-16 fault placement review

The reviewer reran the working tree on `22b538a` with Node 24. All 46 concurrency cases passed on PostgreSQL. Lint and typecheck passed. The new case verifies the driver and applied receipt before retry and observes a replacement backend. The [mutation helper](../src/trips/mutation.ts) has already received a successful COMMIT reply and set `committed = true` before the test throws. Its catch takes the known-commit delivery-failure branch. The retained test also checks replay status and driver count but omits comparison with the stored response body and driver identities.

In a temporary copy, the reviewer used the existing `before-success-commit` hook to wrap the checked-out client's next query once. The wrapper verified the query was COMMIT, awaited the real PostgreSQL commit, and raised a simulated ECONNRESET in place of returning the reply. This put the error inside `commitOrClassify` before the helper could set `committed`. The targeted case passed (1 selected, 9 skipped). The independent reader saw the durable receipt and driver before retry. The caller received `OutcomeUnknown`, the backend changed, and the same-key replay returned the stored `response_json` with the same drivers and version.

ISSUE-030 remains open until this regression runs in the repository suite. A-5 remains pending independent student review.

##### C-16 fault placement: resolved in the suite

The retained C-16 "lost DATABASE acknowledgement" case now uses exactly the reviewer's technique: at `before-success-commit` it wraps the checked-out client's `query` so the next `COMMIT` runs for real on the server and then rejects with `ECONNRESET`, placing the error inside `commitOrClassify` before `committed` is set. Verified live: the targeted case and all 46 concurrency cases pass. The caller receives `OutcomeUnknown`; an independent SETUP connection sees the durable driver and the `applied/201` receipt before any retry; the backend pid changes; and the same-key replay returns the identical stored `response_json` (including the committed driver's id) with the same roster and trip version and no second receipt. `npm run test:concurrency` 46/46, `npm run test:e2e` 12/12, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, lint, typecheck, and the production build all passed. ISSUE-030 is now addressed; the W4 technical gate is met on the working diff over `9040695`. A-5 independent student review remains pending.

The reviewer reran the repository suite on the uncommitted diff on `22b538a` (application baseline `9040695`). All 46 PostgreSQL concurrency cases passed, including the retained C-16 case, and lint and typecheck passed. The browser, unit, matching, setup and build results above are from the host run.

## W5 closeout

Implemented on the working diff over `8f3187a` (committed W4), Node 24.22.3, verified live on 2026-11-24. The episode (A-6) adds three evaluation scripts and their npm commands and retains summary artifacts under `eval/`: `scripts/eval-matching.ts` (`npm run eval:matching` → `eval/d1-matching.json`), `scripts/eval-concurrency.ts` (`npm run eval:concurrency` → `eval/d2-concurrency.json`), and `scripts/eval-responsiveness.ts` (`npm run eval:responsiveness` → `eval/p01-responsiveness.json`). Each artifact records the algorithm/variant, Node version, platform, commit, timestamp, and summary observations. No production code changed; the existing test-only barriers are reused.

The bullets below summarize the implementation runs. The [second-round verification](#w5-second-round-verification) records which measurements passed review.

- **D-1 — exact matching versus greedy.** Both algorithms ran on M-01/M-08, 100 tiny oracle seeds, and the 5/15/30/50-passenger classes. The optimizer equals the independent oracle on all 100 seeds; zero fixture/oracle/invariant discrepancies. Costs compared only at equal cardinality: greedy is never cheaper there and matches fewer at larger sizes. Max-bound pure-solver p95 ≈ 1.8 ms (target ≤ 100 ms). The size classes now use EXACT counts (ISSUE-032).
- **D-2 — outside-lock versus long-lock preview.** Both variants persist the preview and use the same version-checked commit path, exercised with a controllable gate and a 5 s bounded watchdog. Outside-lock: a cancellation during paused compute makes publication return `409` and write no stale row. Long-lock: the concurrent cancellation is blocked specifically by the holder backend (`pg_blocking_pids`), then the published (now stale) preview's commit is rejected `409`, leaving version +1 and zero assignments (ISSUE-033). Both preserve invariants; short locks are retained.
- **P-01 — application responsiveness.** The harness ends the measured window at preview completion (excluding the trailing competing batch), requires a finite matcher duration per compute, and verifies the persisted 20/50 roster before timing. The current retained run shows competing p95 12.1 ms, an increase of 1.7 ms, 100 fresh previews and zero cache hits. All four negative controls failed as expected in the [fourth-round verification](#w5-correction-verification-fourth-round).

Observed live: `npm run eval:matching`, `npm run eval:concurrency`, and `npm run eval:responsiveness` all pass with the numbers above; `npm run test:concurrency` 46/46, `npm run test:unit` 33/33, `npm run test:matching` 69/69, `npm run test:setup` 2/2, `npm run test:e2e` 12/12, lint, typecheck, and the production build all passed. The initial implementation closeout marked W5 passed. The subsequent technical review reopens the gate. The D-1 and D-2 decision records are complete except the human-response field; A-6 (independent student review, which also fills those fields) remains pending. The lock experiment's artificial gate measures database coordination, not CPU responsiveness — that is P-01.

### W5 technical review

The reviewer ran the three evaluation scripts in a temporary copy using Node 24, the existing production build for P-01 and the designated test database. The submitted JSON files were preserved. All three unmodified scripts exited successfully. Lint and typecheck also passed. The application test-suite counts and production build reported above are from the host.

| Experiment | Independent observation | Outstanding measurement |
|---|---|---|
| D-1 | The hand fixtures passed, the optimizer agreed with the independent oracle on 100/100 seeds, and dense 20-driver/50-passenger solver p95 was 1.82 ms. | The generator samples counts between 1 and the requested maximum. The ten seeds labeled 50 yielded 5, 44, 17, 17, 22, 50, 3, 26, 46 and 26 passengers. None of the ten labeled 30 had 30. The aggregate 160 versus 156 belongs to a mixed-size sample. Retain exact-size cases and per-seed observations alongside the raw timing samples. |
| D-2 | Outside-lock publication returned `409 STALE_VERSION` and wrote zero stale rows. The long-lock run observed a lock wait, cancellation advanced the version, and stale commit returned `409 STALE_VERSION`. | The wait query only checks B's `wait_event_type`. Record the actual holder blocking B, wait duration, exact stale errors, retries and persisted state after the rejected commit. Release the gate and close clients on error as well as on success. |
| P-01 | The unmodified run timed previews at p95 22.6 ms idle and 21.8 ms with the other client running. In a second copy of the harness the reviewer directed every competing PATCH at a nonexistent driver and counted the returned 404s. All 154 edits failed, yet the harness printed zero errors and passed. | Time the same read/edit workload at idle and under 100 uncached previews. Check and consume responses on both clients. Enforce deadlines, count errors/timeouts and require completed samples. Record cache misses, in-server matcher time, event-loop delay and raw timings. |

The supplied P-01 artifact gives preview p95 values of 18.1 and 19.0 ms (increase 0.9 ms). The initial closeout quoted 17.8 and 19.4 ms (increase 1.6 ms). Neither pair measures the competing client's latency. The JSON files identify the underlying application revision `8f3187a`; the evaluation scripts in this run include uncommitted changes. Record an identifiable harness revision or diff and the demo machine alongside each corrected run. W5 is in progress and R2 is open. [Issue register](../WORKPLAN.md#bugs-and-open-issues)

#### W5 technical review: corrections

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. No production code changed; only the three evaluation scripts. Reported figures below are derived from the regenerated artifacts (`eval/d1-matching.json`, `eval/d2-concurrency.json`, `eval/p01-responsiveness.json`).

- **ISSUE-031 (P-01 measures the wrong client).** The harness now times the COMPETING GET/PATCH workload — the gate client — at idle and again under concurrent uncached max-size preview load, not the preview client. Every competing request has a 2000 ms deadline; a breach counts as a timeout. Any non-2xx competing response is an error. The run fails on missing samples, any error, any timeout, or a gate breach. A negative control (`P01_NEGATIVE_CONTROL=1`) points the competing workload at a non-existent trip: all 200 GET/PATCH requests return 404, and the harness now reports `errors: 200`, `successful: 0`, and `pass: false` — the exact control the earlier harness wrongly passed. Normal run: idle competing p95 10.1 ms, under-load p95 12.3 ms, increase 2.2 ms (gates ≤500 and ≤250), 0 errors, 0 timeouts, 200/200 successful per phase, 70 previews served as load.
- **ISSUE-032 (D-1 size labels were upper bounds).** The size classes now build instances with EXACT driver/passenger counts (a local fixed-count generator, not the up-to-bound `randomCase`), guarded by an assertion, and retain per-seed actual sizes and per-algorithm results. Every "50" case has 50 passengers, every "30" has 30. The optimizer still matches ≥ greedy and is never costlier at equal cardinality (e.g. 402 vs 401 matched at 50 passengers; 116 vs 109 at 15).
- **ISSUE-033 (D-2 observed any wait).** The long-lock harness now captures the holder backend's PID on its own client and asserts, via `pg_blocking_pids`, that the cancellation backend is blocked SPECIFICALLY by that holder; it records the holder/cancellation PIDs, the lock-wait duration, the exact `STALE_VERSION` commit rejection, and the final durable state after the rejected commit (version advanced by one, zero assignments).
- **ISSUE-034 (P-01 evidence incomplete).** The artifact retains the raw per-request latency arrays for both phases (200 samples each) and derives the reported percentiles from them; the timeout count is measured, not hard-coded. Black-box limits — server-internal matcher duration, preview cache-hit counts, and event-loop delay are not observable from the HTTP client — are recorded explicitly in the artifact rather than fabricated; the pure-solver p95 remains D-1's.

Observed live after the corrections: `npm run eval:matching` (oracle 100/100, exact-size classes, zero discrepancies, max-bound solver p95 1.78 ms), `npm run eval:concurrency` (holder 17268 blocking cancellation 17269, 19 ms wait, stale commit `409 STALE_VERSION`, final version +1/0 assignments), `npm run eval:responsiveness` (competing p95 12.3 ms, increase 2.2 ms, 0 errors/timeouts) and its negative control fails as required; `npm run test:matching` 69/69, `npm run test:concurrency` 46/46, lint, typecheck all passed. The implementation closeout marked the W5 measurement gate met. The correction verification below reopens the gate. A-6 independent student review remains pending and still fills the D-1/D-2 human-response fields.

### W5 correction verification

The reviewer reran all three evaluation commands on Node 24 in a temporary copy of the working diff on `8f3187a`, using the existing production build and designated test database. The submitted artifacts were preserved. Lint and typecheck passed.

| Issue | Verified | Remaining evidence |
|---|---|---|
| ISSUE-032 | All 40 per-seed size-class rows reproduced exactly, with 10 inputs of each specified passenger count. Both fixtures passed, the optimizer agreed with 100/100 oracle seeds, and the dense maximum-bound solver p95 was 1.792 ms. The size-label defect is closed. | For the broader timing record, retain per-algorithm runtimes with the size/seed results and raw maximum-bound timing samples. |
| ISSUE-031 | The gate now times and checks the competing GET/PATCH client. The normal rerun reported 200 successful requests per phase with p95 12.6 ms idle and 12.7 ms under load, across 70 preview attempts. The built-in competitor-failure control exited 1 with 200 errors per phase. | The production-build experiment requires 100 uncached max-size previews. The harness stops when the competing loop finishes and counts preview attempts even on HTTP or transport errors. A temporary control directed the previews to a missing route: all 5 warmups and all 100 measured attempts returned 404, yet the run exited 0. Warmup also ends at capacity 7 and the first measured toggle sets 7 again, reusing a warmed version. The gate compares successes with observed sample count rather than the expected 200. A focused test of the actual timing function with an HTTP 200 response whose body stalled until abort returned 200, `timedOut: false` after 2002 ms. |
| ISSUE-033 | PostgreSQL identified the holder blocking the cancellation. The long-lock commit returned exactly `409 STALE_VERSION`. The final version advanced from 3 to 4 with the driver inactive and zero assignments. | In a temporary control, after the observer detected the blocker the holder kept its lock for another 251 ms before release. The artifact reported only 18 ms. Its timer stops at detection. In the same run the outside-lock path returned `409 ALGORITHM_CHANGED` and still passed. Assert the required code there too and record the interval through release/acquisition and the final state for both variants. |
| ISSUE-034 | The submitted P-01 JSON contains 200 successful latency samples per phase. | The artifact records sorted successful latencies only, with no server matcher timings, observed cache hits or server event-loop delay. These are required by [the evaluation contract](ARCHITECTURE.md#p-01-application-responsiveness). Retain operation/outcome samples and identify the build and evaluation revision. The submitted P-01 artifact reports 10.2/11.7 ms (+1.5 ms) and 70 attempts; the corrections subsection quotes 10.1/12.3 ms (+2.2 ms). The retained D-2 timing field is 20 ms. Running the negative control currently overwrites the normal P-01 artifact. |

W5 remains in progress. These results assess the evaluation harness; the application has not been shown to exceed the latency thresholds. [Workplan issue register](../WORKPLAN.md#bugs-and-open-issues)

#### W5 correction verification: second round

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. No production response contract changed; the only production addition is eval-only, test-DB-gated telemetry (`src/trips/preview-telemetry.ts` + `GET /api/eval/telemetry`, inert unless `GROUPRIDE_USE_TEST_DATABASE=1`).

- **ISSUE-031 (P-01 load must genuinely succeed).** The preview LOAD is now the anchor: the run requires exactly 100 previews that each return HTTP 200 within the deadline AND carry a distinct previewId AND were freshly computed (server telemetry `cacheHit=false`, verified computed count ≥ 100). The preview load runs to completion independently; the competing workload is re-driven concurrently until it finishes, so neither is cut short. Warmup preview rows are deleted before the measured window so no measured toggle can be served from a warmed version. The deadline now covers the response-body read (the body is consumed inside the same `AbortController`), so a 200 whose body stalls past 2 s is a timeout, not a success. Two controls, both writing `eval/p01-control.json` (gitignored) instead of the real artifact: `P01_NEGATIVE_CONTROL=edits` (competing 404s) fails with `competingHaveSamples:false`; `P01_NEGATIVE_CONTROL=preview` (preview 404s) fails with `previewDistinctUncached 0/100` and `previewReachedTarget:false`. The normal run passes: 100/100 distinct uncached previews, 0 cache hits, competing idle p95 12.3 ms, under-load p95 15.9 ms, increase 3.6 ms, 0 errors, 0 timeouts.
- **ISSUE-033 (D-2 full blocking interval + exact outside-lock code).** The artifact now reports both `blockDetectMs` (time to detect the blocker, diagnostic) and `blockingIntervalMs` (start of the wait through the cancellation actually completing — the whole time the holder held the lock). The outside-lock invariant now requires the EXACT `STALE_VERSION` code (`publishErrorCode` recorded), so an `ALGORITHM_CHANGED` 409 no longer passes. Observed: blockDetect 21 ms, full blocking interval 35 ms, outside-lock `STALE_VERSION`, long-lock stale commit `STALE_VERSION`, final version +1 / 0 assignments.
- **ISSUE-034 (required telemetry + traceability).** The P-01 artifact now records server-side per-preview matcher duration (p50/p95 over 100 computed previews), the observed cache-hit count (0), and event-loop-delay percentiles (p50/p95/max via `monitorEventLoopDelay`), alongside both clients' raw latency arrays. Reported numbers derive from this retained run. Controls no longer overwrite the normal artifact (separate gitignored file).

Observed live after this round: `npm run eval:matching` (oracle 100/100, exact sizes, solver p95 ≈ 1.8 ms), `npm run eval:concurrency` (holder blocks cancellation, blocking interval 35 ms, both variants exactly `STALE_VERSION`, final version +1/0 assignments), `npm run eval:responsiveness` (100/100 distinct uncached previews, 0 cache hits, matcher p95 3.7 ms, event-loop p95 11.2 ms, competing under-load p95 15.9 ms, increase 3.6 ms, 0 errors/timeouts) with BOTH negative controls failing; `npm run test:matching` 69/69, `npm run test:concurrency` 46/46, `npm run test:unit` 33/33, `npm run test:e2e` 12/12, lint, typecheck, and the production build all passed. The implementation closeout marked W5 passed. The subsequent second-round verification reopens ISSUE-031 and ISSUE-034. A-6 independent student review remains pending and still fills the D-1/D-2 human-response fields.

### W5 second-round verification

The reviewer reran D-1, D-2, normal P-01, and both built-in controls in a temporary copy of the working tree on `8f3187a`, with Node 24, the existing production build and the designated PostgreSQL test database. The submitted artifacts were preserved. Lint and typecheck passed.

- **ISSUE-032 closed.** All 40 size-class rows reproduced exactly. Oracle agreement was 100/100 and dense maximum-bound solver p95 was 1.82 ms.
- **ISSUE-033 closed.** The holder PID blocked the cancellation. Both variants reported exactly `409 STALE_VERSION`. The reviewer observed 17 ms until detection and 24 ms through cancellation completion, with a version increment and zero assignments. A control that held the lock for an extra 250 ms after detection reported 18 ms and 281 ms respectively. Substituting `409 ALGORITHM_CHANGED` in the outside-lock path made D-2 exit 1.
- **ISSUE-031 open.** Normal P-01 returned 100 distinct previews, zero cache hits and 200 idle/400 nominally loaded successful GET/PATCH samples. The built-in edit and preview controls each exited 1 and preserved the normal file. Repeating one capacity value in a temporary control produced 101 successful preview responses, 100 distinct IDs and one cache hit. The gate still passed. In that same run 111 of the 400 competing requests began after load completion. An isolated stalled-body probe returned a timeout after 2002 ms in `timed`; passing that outcome through `previewLoad` raised a TypeError on `prev.body.previewId` before a failed artifact could be assembled.
- **ISSUE-034 open.** The submitted normal artifact contains 100 matcher samples, zero cache hits and server loop telemetry. Its idle/load p95 values are **9.9/11.7 ms (+1.8 ms)**, matcher p95 **2.438 ms**, and event-loop p95 **10.625 ms**. The closeout previously cited 12.3/15.9 ms (+3.6 ms). The retained D-2 full interval is 26 ms. The telemetry drain clears preview records but leaves the histogram intact. A controlled warmup spike produced a 163.316 ms maximum which persisted after a drain and a quiet period. The final read also occurs after the last competing batch. Align the histogram and request samples with the actual load window. A temporary control preserved the 100 compute records but set all matcher durations and the loop-delay summary to null before evaluation. The benchmark still exited 0 and printed `pass: true` with both p95 fields null. The telemetry route returned HTTP 404 when invoked without the test-mode flag.

W5 remains in progress. The next P-01 run should fail the duplicate-version control, emit a failed artifact for a body timeout and exclude samples started after preview completion. Record operation outcomes, measured intervals and the build/harness identity alongside the summaries. [Issue register](../WORKPLAN.md#bugs-and-open-issues)

#### W5 correction verification: third round

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. The eval-only telemetry route gained a `?reset=1` action; no production response contract changed.

- **ISSUE-031 (explicit measured window + exact counts + no TypeError).** The preview load now runs EXACTLY `PREVIEW_COUNT` attempts, and the gate requires all of: 100 attempts, 100 distinct IDs, **0 cache hits**, and exactly 100 freshly-computed telemetry records. `timed` always returns a well-formed sample with `body: {}` on a timeout/transport failure, so a stalled-body preview is recorded as a timeout (failing the run) instead of raising a TypeError. The measured window is `[windowStart, windowEnd]` around the preview load; only competing requests whose `startedAt` falls inside it count as under-load (the artifact records both `underLoadSamplesInWindow` and `competingStartedTotal`). A new `P01_NEGATIVE_CONTROL=duplicate` control reuses one version: it now fails with `distinct 1/100` and `cacheHits 99`. All three controls (`duplicate`, `preview`, `edits`) exit 1 and write only `eval/p01-control.json`.
- **ISSUE-034 (window-scoped telemetry + required presence + traceability).** The histogram and preview records are reset via `GET /api/eval/telemetry?reset=1` at the measured-window start, so matcher and event-loop percentiles reflect only the load window (not warmup/idle). The gate requires telemetry to be present: a run with null matcher or null event-loop telemetry does not pass (the reviewer's all-null control now fails `telemetryPresent:false`). The artifact records operation outcomes (per-kind counts, errors, timeouts), the measured window duration, and the commit; the closeout figures below are read directly from the retained normal artifact.

Observed live on the retained normal run (`eval/p01-responsiveness.json`, commit `8f3187a`): measured window 3.5 s; 400/400 competing samples within the window; 100 preview attempts, 100 distinct, 0 cache hits, 100 computed; matcher p50/p95 2.17/2.47 ms; event-loop p50/p95/max 10.0/10.9/13.4 ms; competing idle p95 9.8 ms, under-load p95 12.1 ms, increase 2.3 ms, 0 errors/0 timeouts — **pass**. Controls: `duplicate` fails (`distinct 1/100`, `cacheHits 99`), `preview` fails (`0/100`, `telemetryPresent:false`), `edits` fails (`competingHaveSamples:false`). `npm run test:matching` 69/69, `npm run test:concurrency` 46/46, `npm run test:unit` 33/33, `npm run test:e2e` 12/12, lint, typecheck, build all passed. This implementation run reported a pass. The independent window review below reopens P-01. A-6 remains pending.

#### W5 review of the measured window

The reviewer reran all three evaluations in a temporary copy of the W5 diff on `8f3187a`, using Node 24, the existing production build and the designated local PostgreSQL test database. D-1 matched the oracle on 100/100 seeds with zero discrepancies and a maximum-bound solver p95 of 3.191 ms. D-2 identified the blocking holder, recorded a 27 ms blocking interval and returned the exact stale-version errors in both variants. Lint and typecheck passed. The full application suites and build results above are from the implementation run.

The unmodified P-01 run reported 100 attempts, 100 distinct previews, 100 computations and zero cache hits. Its competing p95 was 12.8 ms. The duplicate, preview and edit controls each exited 1 and preserved the normal artifact. A stalled HTTP 200 body now produces one timeout and zero successes through `previewLoad`. Clearing all matcher durations and the loop summary made the gate fail as expected.

| Open issue | Independent control and observed outcome | Closure check |
|---|---|---|
| ISSUE-031 | The reviewer timestamped the resolution of the preview workload. Of 400 competing requests reported inside the window, 113 started after preview completion. The final batch extended the window by 887 ms. The reported p95 was 11.8 ms and the 287 requests that started during load had p95 12.2 ms. | Stamp the end at preview completion and classify requests against that timestamp. Retain sufficient timing data to verify the filtered count and percentile. |
| ISSUE-034 | The histogram resets at the start. Its read occurs after the same trailing batch. In another run the reviewer cleared 99 of 100 matcher durations while preserving the compute flags and loop data. The gate returned `pass: true` with `matcherMs.samples: 1`. | Snapshot loop telemetry when the preview workload finishes and require a finite matcher duration for each of the 100 computations. Rerun the partial-telemetry control. |
| ISSUE-035 | A seed-only control lowered the passenger limit to five, so later seed inserts received roster-limit rejections. A direct database count found five passengers. The harness still reported 50 passengers and passed with 100 fresh previews. | Check seed outcomes and verify the persisted 20-driver/50-passenger roster before measuring. Record the observed counts. The undersized fixture should fail. |

W5 and R2 remain open pending the corrected P-01 run. A-6 and the D-1/D-2 human decisions remain with the student. The normal artifact in the working tree was preserved.

#### W5 correction verification: fourth round

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. Only `scripts/eval-responsiveness.ts` changed; no production code.

- **ISSUE-031 (window ends at preview completion).** The preview load now DEFINES the window end: the instant it resolves, the harness captures `windowEnd` and snapshots telemetry, then the competing loop's trailing batch is excluded by filtering on `startedAt <= windowEnd`. The artifact records `underLoadSamplesInWindow` and `competingAfterWindow`, and the retained normal run shows 290 in-window vs 110 excluded — the 887 ms trailing batch the reviewer flagged no longer inflates the distribution. Competing under-load p95 is derived from the filtered in-window samples (12 ms, increase 1.7 ms).
- **ISSUE-034 (per-compute finite duration + histogram at completion).** Telemetry is snapshotted when the preview load finishes (not after the trailing batch). The gate now requires a finite matcher duration for EVERY computed preview: `everyComputeTimed = finiteMatcherCount === computedCount` (so `matcherMs.samples: 1` for 100 computes fails). The retained normal run records `finiteMatcherDurations: 100`.
- **ISSUE-035 (verify persisted maximum roster).** Each seed insert's status is now checked (a rejection aborts seeding), and the harness reads the ACTUAL persisted active roster from the database (`persistedRoster`) before timing; the gate requires exactly 20 drivers / 50 passengers (`rosterIsMax`) and records the observed counts. A new `P01_NEGATIVE_CONTROL=roster` seeds only 5 passengers and now fails `rosterIsMax:false` with the artifact reporting `20d/5p`.

Observed live on the retained normal run (`eval/p01-responsiveness.json`, commit `8f3187a`): roster `20d/50p` (verified from the database), measured window 2.6 s, 290 in-window / 110 after-window competing samples, 100 preview attempts / 100 distinct / 0 cache hits / 100 computed with 100 finite matcher durations, matcher p95 2.43 ms, event-loop p95 11.0 ms, competing under-load p95 12 ms, increase 1.7 ms, 0 errors/timeouts — **pass**. All four controls fail for their intended reason: `roster` (`rosterIsMax:false`), `duplicate` (`distinct 1/100`, `cacheHits 99`), `preview` (`0/100`, `telemetryPresent:false`), `edits` (`competingHaveSamples:false`). `npm run eval:matching`, `npm run eval:concurrency`, `npm run test:matching` 69/69, `npm run test:concurrency` 46/46, `npm run test:unit` 33/33, `npm run test:e2e` 12/12, lint, typecheck, build all passed. The W5 measurement gate is met on the working diff over `8f3187a`. A-6 independent student review remains pending and still fills the D-1/D-2 human-response fields.

#### Independent review of the fourth-round W5 corrections

The reviewer used a temporary copy of the working diff on `8f3187a`, Node 24.22.3, the existing production build and the designated PostgreSQL test database. The normal P-01 rerun found 20 active drivers and 50 active passengers. It recorded 100 distinct previews, 100 finite matcher timings, zero cache hits and zero request errors or timeouts. Of 400 competing requests, 290 started inside the window and 110 started after it. The rerun's competing p95 was 12.3 ms, 2.3 ms below its idle p95. Independently sorting the submitted artifact's raw samples reproduced its reported competing p95 of 12.0 ms and idle p95 of 10.3 ms.

All four built-in controls exited 1 and preserved the normal artifact. The roster control reported 20 drivers and five passengers. The duplicate control recorded one distinct preview and 99 cache hits. The preview control produced zero distinct previews. The edits control produced zero successful competing requests. In a separate control, clearing 99 of the 100 matcher durations made both `everyComputeTimed` and `telemetryPresent` false and the run exited 1. These checks close ISSUE-031, ISSUE-034 and ISSUE-035. D-1 reproduced 100/100 oracle agreement, zero discrepancies and a 3.334 ms maximum-bound p95. D-2 observed the holder blocking cancellation for 28 ms and both exact stale-version rejections. Lint and typecheck passed. The build and full suite counts in the preceding section are from the implementation run.

**ISSUE-036, evaluation cleanup.** In the temporary harness, the final telemetry fetch received a simulated HTTP 503 with a plain-text body. The JSON parse rejected the load promise while the competing batch was still running. Node exited 1 and the spawned production server was still listening on port 3100. The reviewer then stopped that process group. Observe promise rejections immediately, bound the telemetry read, stop scheduling competing batches on failure, and verify server cleanup on the same control. This failure path leaves the successful W5 measurements valid. A-6 and the D-1/D-2 human decisions remain pending.

##### ISSUE-036 resolution

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. Only `scripts/eval-responsiveness.ts` changed.

- **Bounded, non-throwing telemetry read.** `telemetry()` now uses its own `AbortController` deadline and returns empty telemetry on a non-2xx response, a non-JSON body, or a timeout — it never throws. A plain-text 503 therefore degrades to `telemetryPresent:false`, a clean gate failure, instead of a rejected promise.
- **Rejection captured immediately.** The preview-load promise carries `.catch`/`.finally` handlers attached at creation, recording any error into `loadError` and always setting `loadDone`. The competing loop can no longer observe a floating rejection; the harness surfaces `loadError` (via a throw caught by `main().catch`) only after the `finally`-cleanup has run.
- **Verified port release.** `shutdownServer` sends SIGINT, waits for exit (SIGKILL fallback), then polls `/api/health` until the connection is refused, bounded, warning if the port is still answering.
- **Self-test.** `P01_FAULT=telemetry` points the final drain read at a non-JSON endpoint to reproduce the exact failure. Observed: the run fails cleanly (`telemetryPresent:false`, `pass:false`), and after it exits `GET http://127.0.0.1:3100/api/health` is refused — no stale listener. The normal run and all four negative controls still behave as before, each releasing the port on exit.

The implementation self-test passed. The independent review below confirms the telemetry fix and identifies a remaining cleanup case.

##### Independent review of ISSUE-036

The reviewer used a temporary copy on Node 24 with the existing production build and designated test database. The normal run passed with 100 distinct previews and 100 finite matcher durations. The built-in telemetry fault and an independently injected plain-text HTTP 503 each exited 1 with `telemetryPresent: false`. A separate preview-load rejection reached the top-level error handler. After each of those four runs a TCP connection to port 3100 was refused. Lint and typecheck passed.

- **ISSUE-036 remains open for shutdown verification.** A controlled npm-launched child ignored SIGINT and accepted TCP connections without replying to HTTP. The actual `shutdownServer` helper returned, its caller exited 0, and an independent TCP connection to port 3100 still succeeded. The 500 ms health-request timeout takes the same return path as a refused connection. Signals target the npm wrapper, which can exit while the listener survives. The reviewer stopped the owned process group and confirmed the port was free.
- **ISSUE-037 covers self-test output.** Running `P01_FAULT=telemetry` immediately after a passing normal run overwrote `eval/p01-responsiveness.json` in the temporary copy. The replacement said `control: "none"` and `pass: false`. The fault should use a labeled control artifact and preserve the normal file.

The submitted normal artifact still passes. Its 287 in-window and 113 excluded competing requests produced a p95 of 12.1 ms and an increase of 1.7 ms. The 290/110 counts above describe the previous fourth-round run. W6 can begin. A-6 and the D-1/D-2 human decisions remain pending.

##### ISSUE-036 and ISSUE-037 resolution

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. Only `scripts/eval-responsiveness.ts` changed.

- **ISSUE-036 — kill the group, verify by TCP refusal.** The server is spawned `detached: true` so it owns a process group; `shutdownServer` now signals the whole group via `process.kill(-pid, …)` (SIGINT, then SIGKILL on timeout), reaching the `next start` child that actually owns the socket rather than only the npm wrapper. Release is confirmed with a real TCP connect probe (`node:net`): a connection that is **accepted or stalls** counts as NOT free (only `ECONNREFUSED` is free), so a live-TCP/stalled-HTTP listener can no longer pass. If the port is still bound after the deadline, the helper SIGKILLs the group again and warns.
- **ISSUE-037 — faults route to the control artifact.** A `P01_FAULT=…` run is now treated like a negative control: it writes `eval/p01-control.json` with `control: "fault:<name>"`, never the normal artifact.

Observed live: the normal run passes (`control: none`, roster `20d/50p`, competing p95 12.1 ms) and a post-exit TCP probe to port 3100 returns `ECONNREFUSED`. `P01_FAULT=telemetry` fails cleanly (`control: "fault:telemetry"`, `pass:false`), writes only the control file, leaves the normal artifact byte-for-byte passing, and the port is refused afterward. The `roster`, `duplicate`, `preview`, and `edits` controls all still fail and release the port. `npm run eval:matching`, `npm run eval:concurrency`, lint and typecheck passed. The implementation marked both issues resolved. The independent review below verifies the original cases and records a remaining exit-status issue. A-6 and the D-1/D-2 human decisions remain pending.

##### Independent closure check for ISSUE-036 and ISSUE-037

The reviewer ran the existing production build in a temporary copy of the diff on `8f3187a` using Node 24 and the designated test database. A normal P-01 run exited 0. The subsequent `P01_FAULT=telemetry` run exited 1 and wrote `pass: false` and `control: "fault:telemetry"` to the control file. The SHA-256 digest of the passing normal file was identical before and after the fault. TCP connections to port 3100 were refused after each exit. ISSUE-037 is closed. Lint and typecheck passed.

The original ISSUE-036 fixture also passed. The npm-launched child ignored SIGINT and accepted TCP without replying to HTTP. The new shutdown helper stopped the owned group, and an independent TCP probe returned `ECONNREFUSED`. In a separate check a second fixture held port 3100 outside the owned group. The helper detected the occupied port and printed a warning, but returned normally. Its caller exited 0 while a TCP connection still succeeded. The reviewer released the fixture and verified refusal. ISSUE-036 remains open only for propagating that final failure to the command's exit status. W5's measurement gate stands and W6 can proceed.

##### ISSUE-036 exit-status gap closed

Applied on the working diff over `8f3187a`, Node 24.22.3, verified live on 2026-11-24. Only `scripts/eval-responsiveness.ts` changed. After the final SIGKILL and re-probe, if port 3100 is STILL accepting connections, `shutdownServer` now THROWS (`"Cleanup failed: port 3100 still accepts connections after shutdown…"`) rather than only warning. The throw propagates out of `main`'s `finally` to `main().catch`, which exits non-zero — so a scripted rerun can detect a stale listener. The final probe returns normally on TCP refusal and reports failure if it cannot confirm release.

Verified live: the normal P-01 run returns from `shutdownServer` without throwing and exits 0, with a post-exit TCP probe refused. The probe primitive was confirmed against a live-TCP/stalled-HTTP squatter: `portRefused` returns `false` (not free) for an accepted or stalled connection, so an occupied port reaches the final `throw`. Lint and typecheck passed. ISSUE-036 is closed; the successful W5 measurements are unaffected. A-6 and the D-1/D-2 human decisions remain pending.

Independent review ran `npm run eval:responsiveness` twice in a temporary copy with Node 24, the existing production build and the designated test database. Normal shutdown exited 0 and a separate TCP connection got `ECONNREFUSED`. In the second run, a temporary synchronization point let an independent listener bind port 3100 after the owned server stopped and before the port checks. All measurement gates passed. The final probe found the listener, the command reported the cleanup error, and npm exited 1. A separate connection succeeded while the fixture held the port and got `ECONNREFUSED` after release. Lint and typecheck passed.

## Checkpoint A closeout

Working diff over `12aaab3`, Node 24.22.3, the local Compose database, Chromium via Playwright, the offline fixture provider. No provider account, key or network request was used, and no live-provider claim is made. Expected answers come from hand arithmetic over the raw directed seconds in [data/fixture-places.json](../data/fixture-places.json): Delta→Alpha 403 + Alpha→Hall 346 − Delta→Hall 519 = **230 s**; Delta→Bravo 239 + Bravo→Hall 344 − 519 = 64 s; Echo→Alpha 240 + 346 − Echo→Hall 568 = 18 s; Echo→Bravo 474 + 344 − 568 = 250 s, so the optimum for two drivers and two passengers is 64 + 18 = **82 s** against 480 s for the other pairing.

### Results by acceptance ID

These are the implementation-run results. The [subsequent technical review](#checkpoint-a-technical-review) updates the gate status, and the [corrections](#checkpoint-a-corrections) supersede the counts and two claims below (see there).

| ID | What exercised it | Result |
|---|---|---|
| L-01 | [address-reset-upgrade](../tests/concurrency/address-reset-upgrade.integration.test.ts): a rolled-back reset (failure injected before COMMIT) keeps data, generation, receipts and tokens, and the pre-reset creation and registration keys replay; a committed reset changes the generation, deletes receipts, and the retried creation finalizes a new 422 and the registration a new 404, each replaying on a second retry; a lost COMMIT acknowledgement leaves data and generation in agreement; reset leaves the key file byte-identical; a deleted secret yields a new one, a 422 with the claimed-key-mismatch counter, and one warning because an address trip exists. [master-key unit tests](../tests/unit/master-key.test.ts): 16 in-process and 8 separate-process racers give exactly one creator, one complete `0600` key in a `0700` directory, no leftover temporary file; unreadable, malformed, short, padded and group-readable files are retryable and not cached; a repaired file loads next time; a warm process ignores later edits. [selection-token units](../tests/unit/selection-token.test.ts): a test reset invalidates only the test generation; the demo context's tokens stay valid. A token survives a restart. Observed manually: `rm -rf .groupride-local && npm run build` left no `.groupride-local`; the same from a clean copy (below). | Passed |
| L-02 | Same file: a W6-shaped database (saved zone plan, stored preview, applied and failed receipts) is downgraded with [downgrade-address.sql](../tests/fixtures/downgrade-address.sql) and the real migration re-applied. `001_foundation.sql`'s checksum is unchanged; receipts, previews and assignments are byte-identical; every row is zone mode; stored fingerprints equal a fresh computation of the zone bodies; same-key replays return the original stored responses; zone reads, a new zone write and a stale-commit 409 still behave. A fresh install on an emptied database applies 001 then 002, seeds four zones and one generation, and reapplying keeps the generation. The app role cannot write the generation. [contracts](../tests/unit/address-contracts.test.ts) pin a zone create-body fingerprint computed from the committed pre-change code (`git archive`). The existing zone suites pass unchanged. Observed: after a manual downgrade, the documented `npm run demo:reset -- test` applied 002 and left one generation. | Passed |
| L-03 | [address.spec.ts](../tests/e2e/address.spec.ts) in Chromium: keyboard-only search and selection of a venue, driver start and pickup; the first Enter chooses the first usable result; preview shows “Pat → Dana (extra 3 min 50 s)” and the fixture estimate label before saving; saving and reloading reproduce “Sum of estimated individual pickup detours: 3 min 50 s (230 s)”; zero requests left loopback. Ambiguous (street-only) results are shown, `aria-disabled`, and cannot be chosen even by a forced click; empty results say so; editing clears the selection and disables submission; a slow superseded reply cannot replace newer results or override a choice. [selection integration](../tests/concurrency/address-selection.integration.test.ts): search issues only READ ONLY non-mutating statements and changes no table. [offline-by-construction](../tests/unit/offline-by-construction.test.ts): importing every route module creates no key and needs no database URL, and the fixture, routing and projection modules contain no network capability. [address-workflow](../tests/concurrency/address-workflow.integration.test.ts): 230 s and 82 s as derived above through preview, stored hit, commit and reload, named assignments and units. | Passed |
| L-04 | Same selection file: ten bad-token kinds (oversize, framing, padded, short tag, wrong MAC, validly signed non-JSON header and payload, unsupported version, unknown field, wrong purpose) each give one terminal 422 and one receipt, no business write, and an identical replay; another trip's token, wrong purpose, a zone trip and the wrong form for the mode are 422 without naming the other trip; expiry is exclusive at 30 minutes by an injected clock; replay precedes expiry, restart and master replacement while a new key with the old token gets 422; an unreadable key and a missing generation row are retryable 503 with no receipt, replays still work, and after repair the same key succeeds once; a disabled provider is 503 without a receipt; one pickup token serves two passengers and one venue token two trips; a different token on one key conflicts; the 50-passenger lifetime cap counts withdrawn records. Every write route (all eight) refuses `Origin: https://evil.example` and `Sec-Fetch-Site: cross-site` with 403 and no receipt, same-host and header-less requests proceed, and invalid JSON, a wrong type, a body over 16 KiB or a missing key are 400 with no receipt. | Passed |

### Commands and counts

`npm run lint` and `npm run typecheck` exit 0. `npm run test:setup` 2/2. `npm run test:matching` 69/69. `npm run test:unit` 158/158 (selection-token 26, address-projection 28, address-contracts 24, offline-by-construction 16, reducer 16, master-key 15, fixture-provider 10, commit-outcome 10, cross-site 6, http 5, transaction-hook 2). `npm run test:database` 1/1. `npm run test:concurrency` 88/88 (reset-upgrade 9, selection 19, workflow 13, plus 47 prior). `npm run test:e2e` 16/16 on a fresh production build. No test was skipped.

Clean copy: the 129 tracked and non-ignored files were copied to a new directory with `node_modules` and a `.env` made from `.env.example`. `npm run build` succeeded and created no `.groupride-local`; the four address browser tests then passed there, and the first search created `.groupride-local/test/fixture-signing.key` (`-rw-------` in a `drwx------` directory), which `.gitignore` covers (`git check-ignore`). `npm ci` was not rerun; dependencies were copied.

### Sensitivity of the new checks

Each mutant was applied, the named tests were observed to fail, and the original file was restored (verified identical, then the tests passed again).

| Mutant | Failing tests |
|---|---|
| Key published with `rename` instead of `link` | both race tests |
| Temporary key file never unlinked | the lazy-creation test and both race tests |
| Reset does not replace the generation | committed reset, lost acknowledgement, and generation-changes tests |
| Expiry check frozen | the injected-clock test and eleven others |
| Mode check removed from driver registration | the scope and mode test |
| Picker: neither abort nor stale-reply guard | the superseded-reply test |
| Picker: edit no longer clears the selection | the edit-clears test |
| Picker: **only** the stale-reply guard removed | **none** |

The last row is a real limitation of that browser test, not a pass. The picker aborts a superseded request and also discards stale generations, so either layer alone hides the other and only removing both fails the test. The test therefore proves the behavior, not that each layer is individually required. The stale-reply guard is defense in depth. Not mutated (tests exist, sensitivity not checked): the projection hand fixtures were checked with a transposed matrix (420 s) and swapped direct times (300 s), matching the design review's hand figures.

### Defects found and test-authoring mistakes

- **ISSUE-053 (product defect, fixed and closed).** The empty-roster integration case exposed that a driver with no passengers made the projection demand a venue leg that was never fetched. Fixed in `src/matching/address.ts`; covered by a unit regression and the integration case.
- Test and harness mistakes caught along the way, none in shipped behavior: a "transposition" mutant that did not mutate anything (the fallback returned the original values); a fingerprint computed from a raw rather than normalized body; a Playwright selector that also matched a `<select>`'s `<option>` elements; a forced click needed for an `aria-disabled` option; a leaked database pool that made later resets refuse; a no-op test removed; and a manual downgrade run against a database that still held address rows, which correctly refused and left the disposable test database half-downgraded until it was rebuilt from empty.

### Not covered, deferred or open

Checkpoints B–D are untouched: independent seeded comparison of the projection (L-06), trip-local leg reuse and zero-seat retention (every preview fetches every required leg, `legs.reused` is always 0), the corrupt-reuse-candidate fallback (ISSUE-051 stays open), handoff filtering (ISSUE-050), the routing deadline and permits, the live adapter, and milestone D. ISSUE-046 stays open for B. The L-05 hand fixtures were exercised through the projector and matcher in unit tests and the two catalog scenarios through preview and commit, but not through the doc's second table via preview, commit and reload, so L-05 is not claimed. The dashboard omits coordinates. Selectable search results carry readable coordinates in the signed token payload. The demo database was not migrated or reset by this work (only the designated test database was). The work is an uncommitted diff; nothing was committed or pushed. **Human review of A-7 is pending**; the student has not run or inspected it.

### Checkpoint A technical review

Reviewed the working diff over `12aaab3` with Node 24 and the designated test database. The submitted lint, typecheck, setup (2/2), matching (69/69), unit (158/158), database (1/1), concurrency (88/88) and Chromium (16/16) checks passed. The browser run used a production build in a temporary source copy with copied dependencies. Two additional Chromium cases in that copy asserted the defective outcomes below. The demo database was outside this review.

| Finding | Independent observation |
|---|---|
| ISSUE-048 · L-04 | In a real keyed create, redirected just the generation SELECT on its checked-out client to an absent relation. The initial result was 500 INTERNAL_ERROR. Restoring the query and retrying the same key returned 500 with replay set. The missing-row case in the submitted suite covers a successful SELECT returning zero rows. |
| ISSUE-054 · L-04 | Code inspection against architecture §7 found that the guard compares only URL host to the inbound Host header. The enabled telemetry handler calls enable/reset/drain without checking either request header. The submitted tests cover different ports and cross-site headers on the business routes. |
| ISSUE-055 · L-03 | In Chromium, displayed Event Hall suggestions, replaced the query with “bravo”, held the next search response and pressed Enter. The picker confirmed Event Hall from the previous results. This uses already rendered options and occurs even with both stale-response protections enabled. |
| ISSUE-056 · L-03 | In Chromium, confirmed Event Hall and switched Addresses → Zones → Addresses. The remounted venue input was empty, Create trip was enabled, and submitting navigated to a trip whose saved venue was Event Hall. |
| ISSUE-057 · A1 | Inserted an address driver with a valid snapshot and a SQL NULL detour limit in a disposable transaction. PostgreSQL accepted one row. Rolled the transaction back. The address roster reader requires a non-null value. |
| ISSUE-058 · L-01 | With an existing address trip, deleted an isolated fixture key and cleared the successful-load cache to simulate restart. Verification was the first use of the replacement secret. The old token got the expected 422. The warning sink recorded zero warnings through the next search. |

A separate injected filesystem error at key publication returned `SelectionKeyUnavailable` and left zero files in the target directory. The earlier cleanup fix (ISSUE-049) held. The production workflow and zone upgrade evidence above stand. L-01, L-03 and L-04 remain open for the cases listed here. The independent student decision for A-7 is pending.

### Checkpoint A corrections

Corrections to the working diff over `12aaab3` for the six findings above, on Node 24.22.3 with the local Compose database, the designated test database, Chromium via Playwright and the offline fixture provider. **Method:** each finding was first reproduced as a failing automated test, then fixed, then the test was observed to pass; each new check was then mutation-tested. No provider account, key or network request was used. The demo database was not touched.

| Finding | Reproduced before the fix | Fix | Verified after |
|---|---|---|---|
| ISSUE-048 · generation read fails | `createTrip` resolved `httpStatus: 500` (a terminal receipt) instead of a retryable failure, for a revoked grant (42501) and a renamed table (42P01) | `readGeneration` converts any non-transport, non-retryable failure to `503 SELECTION_KEY_UNAVAILABLE` (also on search) | creation, registration and search each give 503 with no receipt; after repair the SAME keys succeed exactly once and replay |
| ISSUE-054 · request origin | 8 failing unit cases: another scheme accepted, an origin with a path, DNS rebinding, `Sec-Fetch-Site: same-site`, an unknown fetch-site value, trusted-list handling, fail-closed, and an unguarded telemetry endpoint. In real Chromium, with `evil.example` mapped to loopback, the OLD rule returned **201** for a rebound-origin write | `Sec-Fetch-Site` must be `same-origin` or `none`; `Origin` must equal a trusted full origin (`GROUPRIDE_TRUSTED_ORIGINS`, else loopback names on the listening `PORT`, else a loopback-only Host fallback); telemetry applies the guard before enable, reset or drain | 35 unit cases; rebound write 403, `127.0.0.1` and `localhost` writes 201; a foreign page cannot enable, reset or drain telemetry and a plain script still can |
| ISSUE-055 · stale options | after editing, the old option was still on screen (count 1, expected 0) and Enter confirmed it | an edit clears options, active index and open state at once; an option is chosen only while it answers the current query | Chromium: with the new reply held, no option, no Enter or click selection; after the reply Enter chooses the new result |
| ISSUE-056 · hidden venue | after Addresses → Zones → Addresses the field was blank and Create trip was enabled | a mode change discards the venue; an unmounting picker clears its selection in the parent | Chromium: field blank, Create trip disabled, Enter elsewhere sends no POST, a re-chosen venue creates the trip, a zone trip is still created |
| ISSUE-057 · NULL limit | a direct insert of an address driver with a NULL limit succeeded | new migration `003_address_driver_limit.sql` (002 is unchanged) adds `IS NOT NULL` | NULL, -1 and 121 rejected (23514); 0 and 120 accepted; mixed-mode rows and cross-mode keys rejected; a database left as the original 002 left it: a NULL row makes 003 fail, and after repair 003 applies and the valid driver survives |
| ISSUE-058 · replacement warning | zero warnings when verification was first to recreate the secret | creation is reported from both paths through a probe wrapped in its own savepoint | both orders warn exactly once with an address trip, never when none exists, and a failing probe cannot abort a request that goes on to succeed |

### Commands and counts after the corrections

`npm run lint` and `npm run typecheck` exit 0. `npm run test:setup` 2/2. `npm run test:matching` 69/69. `npm run test:database` 1/1. `npm run test:unit` **188/188** (cross-site 35, selection-token 26, address-projection 28, address-contracts 24, master-key 16, offline-by-construction 16, reducer 16, fixture-provider 10, commit-outcome 10, http 5, transaction-hook 2). `npm run test:concurrency` **99/99** (reset-upgrade 13, selection 26, workflow 13, plus 47 prior). `npm run test:e2e` **21/21** on a fresh production build (12 zone, 8 address, 1 DNS-rebinding). No test was skipped.

Clean copy: the 131 tracked and non-ignored files were copied to a new directory with `node_modules` and a `.env` made from `.env.example`. All three migrations were present; `npm run build` succeeded and created no `.groupride-local`; the 9 address and rebinding browser tests passed there; the first search created `.groupride-local/test/fixture-signing.key` (`-rw-------` in a `drwx------` directory). `npm ci` was not rerun.

### Sensitivity of the correction checks

| Mutant | Result |
|---|---|
| Generation read errors not classified | both ISSUE-048 tests fail |
| Verification does not warn | the verify-first test fails |
| Warning probe without its own savepoint rollback | **survived the first test set**, because a freshly created secret implies a rejected token whose terminal path rolls back to the outer savepoint and heals the transaction anyway. A test that forces a valid token with a just-created secret now reaches that path and fails the mutant |
| Cleanup of the key temporary file only on success | the new publication-failure test and both race tests fail |
| Guard replaced by the old Host-vs-Origin comparison | the Chromium rebinding test fails (201 instead of 403) |
| Picker: options no longer cleared on edit | both ISSUE-055 tests fail |
| Picker: only the choose-time guard removed | **survives** |
| Form: only the mode-change clearing removed | **survives** |
| Picker: only the unmount cleanup removed | **survives** |
| Form and picker: both ISSUE-056 layers removed | the ISSUE-056 test fails |

The three surviving single-layer mutants are layered defenses (clearing plus a guard for ISSUE-055; mode-change clearing plus unmount cleanup for ISSUE-056). The tests prove the behavior; they cannot show that each layer alone is required. The reviewer's separate injected key-publication failure (zero files left) is now automated as well.

### Corrections to my earlier statements

- The closeout said an unreadable key and a **missing generation row** were retryable 503s. Only a SELECT that returned zero rows was tested; a SELECT that raises (the reviewer's case) was not, and it produced a permanent 500. ISSUE-048 was therefore closed too early in the first closeout; it is closed now on the evidence above.
- The closeout described the guard as comparing the Origin host with `Host`, and "same-host and header-less requests proceed". The same-host rule is what ISSUE-054 shows to be unsafe: it is replaced, and header-less requests still proceed.
- My first test of a failing warning probe injected a client-side rejection that never aborted the PostgreSQL transaction, so it could not show the savepoint was needed. It was replaced by a real server-side error and a reachable path.
- Test-authoring mistakes this round: a Playwright `launchOptions` block placed in a describe group (not allowed; moved to its own spec file) and `crypto.randomUUID` used on an insecure rebound origin (not available; the attacker page needs its own UUID).

### Not covered, deferred or open

B–D are untouched (see the closeout). The default trusted origin relies on Next setting `PORT` after it listens; when no port is known the loopback-Host fallback applies (direct handler tests). A deployment behind a port mapping or another hostname must set `GROUPRIDE_TRUSTED_ORIGINS`. The browser tests exercise the production build. Under `next dev` on a spare port (3200) the guard was checked with curl: no `Origin`, `http://127.0.0.1:3200` and `http://localhost:3200` returned 200; `https://127.0.0.1:3200`, `http://127.0.0.1:9999`, a rebound `evil.example` Host and Origin, and `Sec-Fetch-Site: same-site` returned 403; the telemetry endpoint returned 403 for a foreign Origin and 200 for a plain script. Only `http://` origins are trusted by default. Header-less requests are allowed by design, so the guard defends against browsers, not against other local programs. The work is an uncommitted diff; nothing was committed or pushed. **Human review of A-7 is pending**; the student has not run or inspected it.

### Checkpoint A correction review

On the working diff over `12aaab3`, lint, typecheck, setup (2/2), matching (69/69), unit (188/188), database (1/1) and concurrency (99/99) passed independently. A temporary copy of the candidate with the installed dependencies built and passed Chromium’s address and zone workflows (8 + 12). The separate DNS-rebinding browser case was reviewed from the submitted record and was outside this rerun. All database verification used the designated test target. The migration rejects NULL detour limits, both picker regressions pass, and keyed generation failures under the revoked grant and missing relation recover on the original keys.

| Follow-up | Observation and acceptance condition |
|---|---|
| ISSUE-059 | Invoked the actual search POST for the fixture venue. A warm request returned 200 and one suggestion. A separate setup connection held the generation table locked through the app’s normal lock timeout. The handler returned 500 INTERNAL_ERROR, then 200 on retry after release. `readGeneration` propagates retryable database errors and search lacks the read-error mapping used elsewhere. Require a retryable 503 on this request. |
| ISSUE-060 | Static review of the test-only telemetry route and its shared guard found that the configured origin list is consulted only when Origin is present. GET requests can omit Origin, and the Fetch Metadata check alone does not identify the intended local service. The endpoint changes or drains measurement state. Require trusted destination validation for these effects and preserve headerless calls to the configured service. The production trip POST correction still rejects a supplied foreign origin. |
| ISSUE-061 | Repeated the warm venue-search check with only the trips table locked. The handler returned 500 while locked and 200 immediately after release. Venue search has no trip scope, and this key was already loaded. Its sole trip read was a count for the optional first-use warning. Require a successful warm venue search without this dependency, and keep the existing one-warning checks for actual key creation. |

The stricter Fetch Metadata rule already appears in §§7 and 9 of the address design. The offline same-origin UI and headerless evaluation clients fit it. Student acceptance remains pending.

### Checkpoint A second corrections

The correction review reported three more findings. I did not take them on trust: each was reproduced as a failing automated test first (real PostgreSQL table locks driven through the real HTTP route; real Chromium with a rebound hostname), then fixed, then the test passed, then the fix was mutation-tested. Environment as for the first corrections; no provider account, key or network request; the demo database was not touched.

| Finding | Genuine? | Reproduced before the fix | Fix | Verified after |
|---|---|---|---|---|
| ISSUE-059 · search generation-read timeout | **Yes** | with `dataset_generation` held under an ACCESS EXCLUSIVE lock from a second session, `searchLocations` rejected with a raw pg error (`canceling statement due to lock timeout`) and a trip-scoped search over HTTP returned 500. The keyed registration under the same lock was already correct (no receipt, same key then succeeds), as the reviewer said | search wraps its read in the new shared `classifyUnkeyedFailure` (`src/db/classify.ts`), the classifier preview publication already used, now extracted and reused | the service rejects with a typed `DATABASE_BUSY`; the route returns 503 and then 200 immediately after release; the keyed path is unchanged and codified |
| ISSUE-060 · telemetry destination | **Yes** | in Chromium, a page on `evil.example` (resolver rule to loopback) got **200** from `?enable=1`, `?reset=1` and the drain, and could read the response. A same-origin GET carries no `Origin`, so the Origin and Sec-Fetch-Site checks never judged the destination | `rejectUntrustedHost`: before any telemetry effect the Host must be a trusted authority (the host and port of a trusted origin); header-less calls to the configured service still pass | the rebound page gets 403 for all three; the real origin, `localhost` and a header-less script get 200; unit cases for loopback, listening-port, explicit-list and malformed Hosts; the real P-01 harness passes through the guard |
| ISSUE-061 · warning probe on every search | **Yes** | a warm venue search issued a statement mentioning `trips` (captured SQL), and with `trips` locked it failed instead of returning results | the search transaction reads no trip data for a venue search; address trips are asked about only when a secret was just created, in a separate best-effort read whose failure is ignored | a warm venue search issues no `trips` statement and succeeds with `trips` locked; a trip-scoped search, which genuinely needs the trip, is a retryable 503; a just-created secret with an unreadable `trips` table returns results and skips the warning; the one-warning tests for real creation still pass |

### Commands and counts after the second corrections

`npm run lint` and `npm run typecheck` exit 0. `npm run test:setup` 2/2. `npm run test:matching` 69/69. `npm run test:database` 1/1. `npm run test:unit` **192/192** (cross-site 39, selection-token 26, address-projection 28, address-contracts 24, master-key 16, offline-by-construction 16, reducer 16, fixture-provider 10, commit-outcome 10, http 5, transaction-hook 2). `npm run test:concurrency` **104/104** (selection 31, reset-upgrade 13, workflow 13, plus 47 prior). `npm run test:e2e` **22/22** on a fresh production build (12 zone, 8 address, 2 DNS-rebinding). No test was skipped.

The real evaluation harness is the legitimate header-less client of the telemetry endpoint, so it was run for real: `npm run eval:responsiveness` passed (100 distinct uncached previews, 100 finite matcher durations drained through the guarded endpoint, competing p95 within its gates). Its tracked artifact `eval/p01-responsiveness.json` was restored with `git checkout` afterwards, so the retained W5/W6 evidence is unchanged.

### Sensitivity of the second-round checks

| Mutant | Result |
|---|---|
| Telemetry without the Host check | the rebound-GET unit test fails (and the Chromium test failed before the fix with 200) |
| Search failures not classified | the ISSUE-059 search test and the trip-scoped 503 test fail |
| The optional trip probe's failure not ignored | the "secret just created, trips unreadable" test fails |
| Trip count back on every search | the warm-venue-search test and the probe-isolation test fail |

### Notes

- A first run of the new database tests also failed in cleanup, not in the product: the route handler keeps a process-global pool that a failed assertion leaked into the next test's offline reset. The describe block now resets that pool after every test.
- The `Sec-Fetch-Site` rule stays as it was: only `same-origin` and `none` (or absent) are accepted, which fits the same-origin browser workflow and header-less scripts, and sections 7 and 9 agree. A stale sentence in section 9 that called it "stricter than section 7" was removed.
- Not done, and why: the Host check is applied to the state-changing GET (telemetry), not to every route. State-changing POSTs are already judged by their `Origin`, which browsers always send. A rebound page could still `fetch` a read-only GET such as `/api/trips/<id>`, but it would have to know a trip UUID, which nothing lists. A uniform Host allowlist for every route (for example in Next's request proxy) would close that too; it was left out because it is a broader change than the finding, needs checking against Next 16's conventions, and the existing direct-handler suites send no `Host`.
- The work is an uncommitted diff; nothing was committed or pushed. **Human review of A-7 is pending**; the student has not run or inspected it.

### Checkpoint B readiness review

The offline A gate holds on the working diff over `12aaab3`. B1 can use this candidate for the hand fixtures and independent projection/oracle comparison. Student review of A-7 is pending.

- **ISSUE-059.** The search and preview paths now share the unkeyed database error classifier. With a real PostgreSQL lock on the generation table, the search POST returned 503 DATABASE_BUSY and recovered to 200 after release. The keyed registration test separately verified no failure receipt and same-key success after release.
- **ISSUE-060.** On the test database the telemetry handler checks the destination before enabling, resetting or draining measurements. The real headerless P-01 client ran in a temporary source copy on HTTP loopback. Its normal artifact recorded a passing run, 100 distinct previews, zero cache hits and 100 finite matcher durations and a competing-client p95 of 12.5 ms. The harness exited 0. The source copy had no Git metadata, so the temporary artifact records its revision as unknown. The tracked evaluation artifacts match HEAD.
- **ISSUE-061.** The SQL-recording case verified that a warm venue search reads no trip rows. The real-lock cases covered both a warm key and a newly created key whose optional warning query could not complete. Venue suggestions remained available. A scoped pickup search still requires its trip and returned 503 under that lock.
- **Independent checks.** Lint, typecheck, setup (2/2), matching (69/69), unit (192/192), database (1/1) and concurrency (104/104) passed. The production build in the temporary copy passed the address and zone Chromium suites (20/20). The other two browser cases are covered by the implementer’s [second-correction run](#checkpoint-a-second-corrections).
- **Follow-ups outside offline B.** The trip snapshot route reads the roster using the trip UUID without checking the destination host. Track that privacy exposure before using real personal pickup data (ISSUE-062). A separate check of the telemetry helper accepted port 3100 on HTTP loopback and a configured HTTPS origin on port 8443, but returned 403 for a configured HTTPS origin with port 443 explicitly present in both the configuration and Host. The helper parses the received authority as HTTP and the configured authority as HTTPS (ISSUE-063). [Dashboard route](../src/app/api/trips/[tripId]/route.ts) · [Telemetry authority check](../src/app/api/http.ts)

### Checkpoint B closeout

*Superseded in part by the [corrections](#checkpoint-b-corrections): the counts and four of the statements below changed.*

Working diff over `161df83`, Node 24.22.3, the local Compose database, the designated test database, Chromium and the offline fixture provider. No provider account, key or network request; the demo database was not touched. Expected answers come from hand arithmetic over the raw directed seconds given to the routing double, from counts of required legs, or from an independent reference, never from the code under test.

### What B changed in the product

Evidence schema `address-evidence-2` stores the **retained** legs and all active participants (including a driver offering zero seats); a new preview carries over still-relevant legs with their original times and fetches only required legs that are missing; the routing adapter is touched only when something must be fetched; and a candidate that fails validation is discarded whole. Consequences worth reviewing: previews written by checkpoint A (`address-evidence-1`) are superseded, as the design's policy versioning requires; a preview that cannot get a required nonlocal leg is now `503 ROUTING_UNAVAILABLE` (search and registration keep `ADDRESS_PROVIDER_UNAVAILABLE`); and a rematch whose legs are all carried publishes while routing is disabled, which was refused before. [Design record](ARCHITECTURE-v2.md#10-checkpoint-b-as-implemented)

### Results by acceptance ID

| ID | What exercised it | Result |
|---|---|---|
| L-05 | [address-reuse](../tests/concurrency/address-reuse.integration.test.ts): fixture 1 (minutes in the design) gives 2 matched for 180 s, P1→D2 at 60 s and P2→D1 at 120 s, committed and reloaded. Fixture 2 gives the optimum 2 matched for **1,020 s** (the pair at exactly 900 s is eligible; if the 901 s pair were, the optimum would be 961 s) while greedy seats 1 for **60 s**, and survives commit and reload. A routing double that reads P→D instead of D→P reports 2 for 180 s, so the fixture detects a reversed direction. | Passed |
| L-06 | [address-projection.compare](../tests/matching/address-projection.compare.test.ts) with the [independent reference](../tests/matching/address-reference.ts): seeds 1–150, up to 4 drivers and 7 passengers, three edits each. For every step: reference edges = production edges from a reused preview = from a cold preview (absent edges included); the exhaustive oracle on the reference input = the exact matcher on the production input (count and cost); reused and cold results identical (optimal and greedy, same IDs). **Zero discrepancies over 597 steps.** | Passed |
| L-07 | The same file's reused-vs-cold property at every step, and a service-level run: after five edits (a new driver, a withdrawal, seats 2→0, seats 0→2, a new passenger) the reused preview fetched 5 cells where the forced cold control (all previews deleted, same roster IDs) needed 24. Identical required leg values, optimal and greedy results; the reused history kept older observation times (earliest reused < earliest cold) and call counts were compared separately. | Passed |
| L-08 | Seats 2→0→2 with the provider disabled and with routing failing, for X as the only driver and with a second driver Y: v4 publishes with no assignment to X and X's three legs retained with their original `observedAt`; v5 restores the cold-equivalent plan with zero new cells, zero attempts and the original timestamps. | Passed |
| L-09 | A dormant driver's row (X→new pickup) and the new pickup's venue leg are never requested; restoring capacity under an outage publishes nothing and the dashboard stays readable, then exactly the two missing legs are fetched (`required 5, fetched 2, reused 3`). Withdrawing one of two passengers sharing a pickup token keeps its legs; withdrawing both prunes them. On distinct coordinates: cold 1,019 cells; the 20th driver 51; a seat cut, cancellation and withdrawal 0 (zero provider attempts); cold 1,049 then the 50th pickup 21. | Passed |
| L-10 | Service level: equal coordinates under different IDs add zero upstream cells (4 requested of 5 required, one local, a 0-minute limit still admits the zero-cost edge); coordinates 1e-7 apart are routed; a no-route on each of the driver→pickup, pickup→venue and driver→venue legs excludes only its dependent pairs; an unreachable leg still excludes a pair whose other legs are local; empty demand makes no provider request; exhausted seats leave the rest unassigned; the final difference 50.5 rounds to 51; a negative difference clamps to 0 and is counted. Plus the seeded coverage below. | Passed |
| L-11 | [address-evidence units](../tests/unit/address-evidence.test.ts) (38): missing required cells, reversed and duplicate keys, wrong policy and trip, unexpected endpoints, malformed durations, identity disagreement, in both the commit-time and the reuse validator. [address-evidence-reads](../tests/concurrency/address-evidence-reads.integration.test.ts): a policy change refetches every required provider cell (11 of 11) and keeps the two histories apart; eight corruption kinds of the newest candidate each discard it whole (counted once, 14 of 14 cells cold, none reused), the rebuilt row commits, and older rows are not tried (17 of 17); with routing disabled the same corrupt candidate gives `ROUTING_UNAVAILABLE`, no new row and a readable dashboard; only local required legs publish offline with zero attempts; a covered rematch, a current stored hit, a commit and a receipt replay all work with routing disabled. | Passed |
| L-12 | At the maximum roster (20 drivers incl. one dormant, 50 passengers): preview (cold and hit), commit and dashboard have exactly the allowlisted keys; no `providerRef`, coordinate, leg, `evidence` key or any of the 71 location IDs appears; `estimate.legs` holds four counts; the evidence (1,019 legs, 20 drivers) is in the database. Captured SQL for the dashboard and a stored hit never selects the evidence column. A committed OLD-policy plan reloads unchanged with its stored summary, a superseded uncommitted preview returns `ALGORITHM_CHANGED` with state unchanged. With only the evidence of the current-version preview corrupted: the hit still displays, commit is a durable 500 and the committed plan is untouched; after a roster change, run A skips the corrupt candidate, counts it and fetches every required leg cold (14 of 14), run B with routing disabled is `ROUTING_UNAVAILABLE`, no new row, readable dashboard. | Passed |

### Commands and counts

`npm run lint` and `npm run typecheck` exit 0. `npm run test:setup` 2/2. `npm run test:database` 1/1. `npm run test:matching` **71/71** (address-projection.compare 2, contracts 36, matching 31, mutant 2). `npm run test:unit` **230/230** (address-evidence 38, cross-site 39, selection-token 26, address-projection 28, address-contracts 24, master-key 16, offline-by-construction 16, reducer 16, fixture-provider 10, commit-outcome 10, http 5, transaction-hook 2). `npm run test:concurrency` **144/144** (address-evidence-reads 20, address-reuse 20, address-selection 31, address-workflow 13, address-reset-upgrade 13, plus 47 prior). `npm run test:e2e` **22/22** on a fresh production build. No test was skipped.

Clean copy: the 138 tracked and non-ignored files were copied to a new directory with `node_modules` and a `.env` made from `.env.example`. `npm run build` succeeded and created no `.groupride-local`; lint exited 0; `test:matching` 71/71, `test:unit` 230/230 and the 10 address and rebinding browser tests passed there. `npm ci` was not rerun.

What the 150 seeds exercised (retained from the run): 597 steps; 447 reused an earlier preview and 320 of those requested fewer cells than cold; 144 steps with a zero-minute limit, 298 with a zero-seat driver, 364 with an inactive participant, 127 with an empty side; no-route on driver→pickup 283, pickup→venue 166 and driver→venue 199 times; 456 equal-coordinate pairs under different IDs; 213 steps with a shared location ID; 220 clamped negatives, 853 half-second results, 253 pairs exactly at the limit and 85 half a second over; 1,436 edges; up to 6 passengers seated in the oracle. The test fails if any category reaches zero.

### Sensitivity of the new checks

Each mutant was applied to the production code, the named tests were observed to fail, and the original was restored (verified identical, then the tests passed again). Sixteen mutants, all caught.

| Mutant | Caught by |
|---|---|
| Rounding floors instead of half-up | seeded comparison |
| Limit exclusive instead of inclusive | seeded comparison |
| No retention of zero-seat legs | seeded comparison (independent fetch-count model) |
| Carry over every candidate leg, even pruned ones | seeded comparison |
| A no-route read as zero seconds | seeded comparison |
| Provider checked eagerly, before knowing whether anything must be fetched | the two "provider disabled" L-08 cases |
| Carried legs re-stamped with a new time | all four L-08 cases |
| Dormant rows fetched (required := retained) | six service-level cases |
| Reuse candidate ignored (always cold) | eleven service-level and integration cases |
| Candidate validator skips the identity cross-check | two unit cases |
| Candidate validator skips role and endpoint checks | two unit cases |
| Commit validator no longer requires legs inside the retention set | three unit cases |
| Candidate query filters by schema (silent fallback to older rows) | five integration cases |
| A discarded candidate is not counted | at least the eight corruption cases |
| Dashboard leaks coordinates | the maximum-roster allowlist case |
| Display reads select the evidence column | the captured-SQL case |

### Defects and mistakes found

- **ISSUE-064 (design gap, fixed and closed).** The first candidate query filtered on the evidence schema, so a newest row whose schema was wiped was skipped and an older row was used silently. The design says the newest candidate decides and an unreadable one is discarded whole; the newest row now decides, with another known schema counting as unsupported rather than corrupt.
- **The harness found its own bug.** The first seeded run reported 7 cells where the independent model expected 0, because the harness never fed each preview's evidence into the next step, so "reused" silently ran cold. The independent fetch-count model is what exposed it.
- Other test-authoring mistakes: synthetic places from different prefixes that shared index 0 and therefore identical coordinates (so nothing was negative to clamp, and a venue leg was local); a `Spot` passed where a `providerRef` was expected, which made four hand-computed expectations meaningless; helper coordinates with a latitude above 90 that the schema rightly rejected; an arithmetic slip (a 5-passenger cold rebuild is 17 cells, not 14); a substring assertion on `evidence` that matched the public algorithm identifier; and a SQL-capture test that never committed, so the dashboard never read the summary.
- Evidence beyond structure cannot be verified: a well-formed but altered duration in stored evidence is accepted, because stored evidence carries no signature. The checks prove structure, identity and consistency, not authenticity.

### Not covered, deferred or open

C and D are untouched: the live adapter, the per-trip upstream permit and settled-cell handoff (ISSUE-050), the ten-second deadline across provider I/O and the database, the slow-preview browser states, and everything in milestone D. The seeded comparison and the service tests use a routing double, not the fixture catalog's adapter (which the browser suite exercises). The reviewer's ISSUE-062 (host check on the trip read) and ISSUE-063 (default-port HTTPS telemetry) are open and outside offline B. The work is an uncommitted diff; nothing was committed or pushed. **Human review of A-8 is pending**; the student has not run or inspected it.

### Checkpoint B technical review

Reviewed the uncommitted diff over `161df83`. Lint and typecheck passed, along with setup (2/2), matching (71/71), unit (230/230), database (1/1), and concurrency (144/144). A production build in a temporary source copy passed the 20 address and zone Chromium cases. The two rebinding cases are covered by the implementation run above. The matching reference computes its own directed edges and feeds its input to the exhaustive oracle. The seeded suite and both service-level hand fixtures passed.

Verified upgrade behavior using the actual A preview and commit modules from `161df83` and the B service against the same synthetic trip in the designated test database. The original 230-second saved dashboard reloaded identically in B, the A success receipt replayed as 200, a fresh-key commit of an outstanding A preview returned ALGORITHM_CHANGED, and B published a schema-2 preview. The demo database was outside this review.

| Finding | Independent observation |
|---|---|
| ISSUE-065 · L-11 | With one driver and one passenger at distinct locations, removed one of the three required leg records from the stored preview and changed the driver’s capacity. The real preview service fetched one cell, reused two and recorded zero discarded candidates. The required cold recovery would fetch three, reuse zero and count one discard. The prior evidence itself records enough seats and participants to recognize this omission. |
| ISSUE-066 · L-12 | Added synthetic marker fields to the stored optimal result and its first assignment, and changed the assignment’s driver to a canonical UUID outside the roster. A stored hit returned 200 with both markers and the unrelated driver ID. Clean-row allowlist tests do not expose this path. |
| ISSUE-067 · L-12 | Replaced only the public summary with a different policy, a reversed time range and fetched=999 for required=3. The hit and the dashboard after commit both returned those values. In a separate trip an empty stored summary produced 400 INVALID_INPUT through the preview HTTP mapper. Both tests used ordinary valid requests. Validate current-policy hits and historical saved summaries against their respective policies without reading private evidence. |
| ISSUE-068 · L-11 | Changed the schema tag on a current row to an unknown string starting with `address-evidence-`, then ran the same scenario with the tag changed to schema 1. Both cases rebuilt all three legs but recorded zero discards. Contrast with the actual A row used in the upgrade check. |
| ISSUE-069 · L-10 | A directed-time difference of 20 + 10 − 30.25 seconds produced `{seconds: 0, clamped: false}` in the production detour helper. The edge cost is correct, but the negative-estimate counter misses the case. The seed coverage tally uses the reference’s negative count. |

The first three findings affect the whole-candidate recovery and public display contracts. They can be checked using shape, roster, policy and arithmetic invariants without signing evidence. B remains open for correction; the outstanding A-8 human decision is separate.

### Checkpoint B corrections

The technical review reported five defects. None was taken on trust: each was reproduced as a failing automated test against this tree first (30 failing cases in the new stored-data suite for ISSUE-065 to 068, and the old clamp expectation for ISSUE-069, before any fix), then fixed, then re-run, then the fix was mutation-tested. Environment as for the closeout; no provider account, key or network request; the demo database was not touched.

| Finding | Genuine? | Reproduced before the fix | Fix | Verified after |
|---|---|---|---|---|
| ISSUE-065 · incomplete evidence partly reused | **Yes** | one of three required legs removed from the stored preview, then the driver's seats changed: the service reused two legs, fetched one and counted no discard | `validateCandidate` requires every leg the candidate's OWN recorded roster required, before any observation is copied | one discard counted; all three legs fetched, none reused; a candidate missing only a dormant retained leg is still reused |
| ISSUE-066 · cached response | **Yes** | marker fields in the stored result and assignment, a foreign driver UUID, a foreign passenger, a foreign unassigned id, an over-full driver and a canceled driver were all served as 200; the zone path shares the code | a hit is rebuilt field by field and checked against the roster at its version (new `preview-integrity.ts`), for zone and address trips | markers never appear; each foreign or inconsistent case is a 500 over HTTP and names nothing; a consistent row is served again |
| ISSUE-067 · contradictory summaries | **Yes** | a wrong policy, reversed times, 999 fetched for 3 required, counts that do not add up, a missing or surplus observation range, another provider, an empty summary and a non-object were each served by the stored hit AND the saved dashboard; the empty summary was a 400 INVALID_INPUT | `parseSummary` checks the partition, the range and the applicable policy and provider from the summary column alone; malformed stored data is a new `StoredDataError` (500) | all nine corruptions fail on both surfaces as a 500 and never as a 400; a committed plan under an OLDER policy still displays under its own policy |
| ISSUE-068 · schema classification | **Yes** | an unknown revision, a numeric variation and the genuine A label on a B row were skipped as "legacy" with no count (a plain typo and an empty tag were already counted by my prefix test) | legacy means the known schema AND that release's algorithm identifier together | five mistagged shapes and a legacy tag with another algorithm are each counted and rebuilt cold; a genuine legacy row is not counted |
| ISSUE-069 · negative-detour counter | **Yes** | `detourSeconds(0, 0, 0.25)` returned `clamped: false`: counting happened after rounding | a negative estimate is counted before rounding | unit table, a service case, and the seeded comparison asserting the production counter against the reference on both paths |
| ISSUE-070 · stored location as 400 (found while fixing 067) | **Yes** | a corrupt stored location raised a `ZodError`, so the preview and trip-scoped search routes answered 400 | `parseStoredSnapshot` raises `StoredDataError` | preview, trip-scoped search and the dashboard answer 500 |

### Upgrade from real checkpoint A artifacts

Because the fixes tighten exactly the paths that read old rows, I rebuilt the reviewer's check rather than assume it still holds. The committed checkpoint A code (`git archive 161df83`, evidence schema 1) saved a committed 230 s plan and left an outstanding preview on a second trip in the designated test database. The corrected tree then read them: the dashboard reloaded the saved plan with its stored summary and A's algorithm identifier; the original success receipt replayed with an identical body; a fresh-key commit of the outstanding A preview returned `409 ALGORITHM_CHANGED`; and after a roster change the A row was treated as a genuine legacy candidate (zero discards counted) with a cold rebuild (5 of 5 cells) published under `address-evidence-2`.

### Commands and counts after the corrections

`npm run lint` and `npm run typecheck` exit 0. `npm run test:setup` 2/2. `npm run test:database` 1/1. `npm run test:matching` **71/71**. `npm run test:unit` **230/230**. `npm run test:concurrency` **181/181** (address-stored-data 36, address-reuse 21, address-evidence-reads 20, address-selection 31, address-workflow 13, address-reset-upgrade 13, plus 47 prior). `npm run test:e2e` **22/22** on a fresh production build. No test was skipped.

The seeded comparison changed: raw durations are now in quarter-second steps and a share of scenarios engineer a slightly negative estimate (-0.25 or -0.5 s). Over seeds 1-150 it covers 598 steps, 448 reusing an earlier preview, 320 clamped negatives of which **99 round to a zero-cost edge**, 249 pairs exactly at the limit; and for every step and both paths the production counter equals the reference count. It still reports zero discrepancies. (The first attempt at this change reported zero rounding-to-zero cases, which is what showed that random values almost never land in that window; the generator had to engineer them.)

### Sensitivity of the corrections

Each mutant was applied, the named tests were observed to fail, and the original was restored (verified identical).

| Mutant | Caught by |
|---|---|
| Candidate completeness check removed (065) | the one-of-three-legs case |
| Stored results echoed raw again (066) | the marker-field case |
| Roster membership not checked (066) | six cases |
| Summary counts not checked (067) | four cases |
| Observation range not checked (067) | two cases |
| A malformed summary raised as a `ZodError` again (067) | four cases |
| The dashboard does not validate its summary (067) | nine cases |
| Legacy recognized by a self-declared prefix again (068) | four cases |
| Clamp counted after rounding (069) | one unit, two seeded and one service case |
| `parseStoredSnapshot` raises its `ZodError` again (070) | the corrupt-location case (the preview answered 400) |

### Corrections to my earlier statements

- The closeout said the candidate query takes the newest row and that "a row under another known evidence schema is not a candidate". The test was a self-declared prefix, which is not a check; it is now the schema plus that release's algorithm identifier.
- The closeout described a corrupt reuse candidate as covered by eight corruption kinds. None of them removed a leg a valid candidate must contain, which is the gap ISSUE-065 found; evidence that is well formed but incomplete is now also discarded.
- Test-authoring mistakes this round: a `-t` filter in the wrong case that ran nothing (reported as skipped, not passed); a dormant-leg control that did not remove a dormant leg until rewritten; a generator that could not produce the very case it claimed to cover until the coverage assertion showed zero.

### Not covered, deferred or open

C and D remain untouched. A well-formed but altered duration in stored evidence is still accepted (there is no signature). The reviewer's ISSUE-062 (host check on the trip read) and ISSUE-063 (default-port HTTPS telemetry) remain open. The work is an uncommitted diff; nothing was committed or pushed. **Human review of A-8 is pending**; the student has not run or inspected it.

### Checkpoint B correction review

On the uncommitted diff over `161df83`, lint, typecheck, matching (71/71), unit (230/230) and real PostgreSQL concurrency (181/181) passed. The concurrency run includes the stored-data regressions for ISSUE-065–070. The release build, Chromium and A-to-B upgrade results in the preceding records are from earlier runs.

Three additional service probes used synthetic trips in the designated test database and the counting fixture adapter.

- **ISSUE-071.** Saved a valid plan and read its dashboard. Published a second preview at the new trip version and replaced only its stored summary with `{}`. Saving it returned HTTP 200 with an applied receipt. A separate setup connection confirmed the version advanced and the committed preview ID changed to the new preview. Reading the dashboard raised `StoredDataError`. The existing dashboard corruption test changes the row after saving. Validate the display summary before replacing a readable plan and test that a rejected save preserves it.
- **ISSUE-072.** Set the three stored provider observation times to `2026-19-42T35:73:65.000Z`. After a capacity edit the next preview fetched zero cells, reused three, counted zero discards and returned the impossible timestamp in its public summary. Check a timestamp represents an actual UTC instant in the format the writer uses.
- **ISSUE-073.** Duplicated one recorded driver object in a one-driver, one-passenger candidate, leaving its legs intact. After a capacity edit the service fetched zero cells, reused three and counted zero discards. Validate participant ID uniqueness before accepting historical evidence. Sharing a location between distinct participants is valid.

These findings concern persisted-data corruption. The original six regression cases pass. B remains in correction and the A-8 student decision is pending.

### Checkpoint B second corrections

Bounded request (A-8 follow-up): determine whether the reviewer's ISSUE-071–073 are genuine and address them. No live adapter, no commit, no push.

All three reproduced. The new cases were written first against the unfixed tree and failed 15 of 17 (the two controls passed). The reviewer's three findings are one class, stored rows that are well-formed but inconsistent, so a systematic guard was added in addition to the three fixes.

| Finding | Genuine | Cause | Fix | Verified by |
|---|---|---|---|---|
| ISSUE-071 · save of an unreadable plan | **Yes** | commit validated the evidence but never the summary the dashboard reads every time | the commit path parses the summary against the trip's provider and policy, requires the row's policy column to match, and recomputes the totals, local count and observation range from the evidence; failure rolls back to the prior plan | corrupt summaries (empty, other policy, counts not adding up, reversed times, self-consistent but disagreeing with the evidence) and a mismatched policy column each answer 500 with a durable failure receipt and unchanged version, committed preview and dashboard; a control saves |
| ISSUE-072 · impossible timestamp | **Yes** | the timestamp check was a pattern, so month 19 and 24:00 passed | evidence, summary and snapshot `issuedAt` must round-trip through `Date` to the same canonical string | four impossible values on evidence (candidate discarded, cold 5/5/0, value never displayed) and on summaries (rejected); a leap-day control |
| ISSUE-073 · participant listed twice | **Yes** | candidate validation looked each recorded participant up in the current trip but never checked the recorded list for repeats | repeated driver or passenger IDs, and one location in two roles, discard the candidate | duplicated driver and passenger cases rebuild cold (counter 1, 3/3/0/0); two passengers sharing one location still reuse |

One test of mine was wrong while writing the fix and is recorded rather than hidden: the first "self-consistent" summary case summed to six legs for three required, so the stricter parser rejected it and the new cross-check was untested. The mutant that removed the cross-check survived until the case was corrected to reused 2 plus local 1.

The systematic guard, `tests/unit/address-field-poison.test.ts`, walks every leaf of valid stored evidence and summary JSON, poisons each by field name, deletes each, and adds an unknown key to each object; every validator must refuse it. A leaf field with no poison entry fails the guard. It passed on first run (199 cases), so it found no further gap. Its sensitivity was checked by mutant: removing the calendar check fails four of its cases.

Mutants applied and caught: calendar check on evidence (4 guard cases fail); duplicate-participant check (2 fail); summary cross-check at commit (1 fails); summary parsing at commit (6 fail); policy-column check (1 fails); snapshot `issuedAt` calendar check (2 fail). Sources were restored and compared with `diff`.

Results on the working diff: lint and typecheck exit 0; setup 2/2; matching 71/71; unit 435/435; database 1/1; concurrency 199/199; Chromium 22/22. The clean-copy build and the upgrade check with real checkpoint A artifacts were not rerun after these changes; they remain recorded from the earlier run. Human decision: pending the student's review (A-8).

### Independent B signoff review

Reviewed the uncommitted working diff over `161df83` after ISSUE-071–073. Lint, typecheck, setup (2/2), matching (71/71), unit (435/435), database (1/1) and real PostgreSQL concurrency (199/199) passed. The invalid-summary saves preserved the prior committed preview and dashboard. Invalid dates and duplicate participant records triggered cold recovery. The leap-day and shared-location controls passed.

A fresh copy of all tracked and nonignored untracked source files built successfully under Node 24 with the installed dependencies. Its production build passed the address and zone Chromium workflows (20/20). The two rebinding cases were last run in the implementer’s 22/22 suite. For the upgrade probe, the archived A service from `161df83` saved a 230-second plan in the designated test database. B returned the same dashboard and replayed the identical success receipt. A fresh-key save of another A preview returned `ALGORITHM_CHANGED`. B published, saved and reloaded a new schema-2 preview at the same 230-second cost.

**ISSUE-074, nonblocking.** In a temporary source copy, changed only the final summary comparison to compare leg counts, leaving the schema, policy and count checks intact. All 54 stored-data cases passed. In a separate service probe every count stayed correct and both summary timestamps were set to the same real leap-day instant, outside the evidence range. The modified service returned applied/200. The restored candidate returned 500. Add that case to the save regression table to distinguish correct observation-time validation from count validation alone.

Technical B signoff stands and the A-8 human decision remains pending.

### ISSUE-074 regression verification

On the working diff over `161df83`, all 200 PostgreSQL concurrency cases passed. The [new stored-data case](../tests/concurrency/address-stored-data.integration.test.ts) edits only the public summary, setting both observation times to a valid leap-day instant while preserving all counts and the underlying evidence. It verified that saving returned 500 and preserved the previous version, committed preview and readable dashboard. In an isolated copy, changing only the final comparison to compare leg counts allowed the save to return 200. This case alone failed and the 54 earlier stored-data cases passed. ISSUE-074 is closed.

## Two decisions — DR-1

The selected baseline and planned D-1/D-2 comparisons are in the architecture. Complete these records from actual evidence; change the baseline if evidence warrants it.

| Required record | D-1: matching strategy | D-2: concurrency strategy |
|---|---|---|
| Problem / requirement | Maximize coverage, then minimize independent pickup cost | Preserve correctness while trip inputs change during computation |
| Chosen solution and considered alternative | Selected baseline: Bellman–Ford min-cost flow; compare greedy and bounded exact search. | Selected baseline: compute preview outside locks, then version-check and persist it under a short lock; commit the stored preview. Compare preview computation under the trip lock with the same commit path. |
| Implementation change / commit | Pure matcher implemented in W1: Bellman–Ford min-cost flow with greedy comparison and independent oracle (`src/matching/`). W5 added the full D-1 harness `scripts/eval-matching.ts` (`npm run eval:matching`). No change to the baseline: the optimizer is retained. | Implemented in W3/W4: the production `publishPreview` computes outside locks, then version-checks and persists under a short lock; `commitPreview` uses the version-guarded commit path. W5 added `scripts/eval-concurrency.ts` (`npm run eval:concurrency`) comparing it against a long-lock harness variant. No change to the baseline: short locks retained. |
| Evaluation fixture, command, observed evidence | `npm run eval:matching` (artifact `eval/d1-matching.json`, Node 24, commit `8f3187a`): zero fixture/oracle/invariant discrepancies; the optimizer equals the independent oracle on all 100 tiny seeds; M-01 = 2/cost 4, M-08 = 2/cost 3 (greedy 2/cost 101 and 1/cost 1); the 5/15/30/50-passenger classes now use EXACT counts with per-seed sizes/results retained (ISSUE-032) — the optimizer matches ≥ greedy (402 vs 401 at 50 passengers; 116 vs 109 at 15) and is never costlier at equal cardinality; max-bound (20 drivers/50 passengers, dense) pure-solver p95 ≈ 1.8 ms, well under the 100 ms target. Greedy cannot replace the exact solver and keep the optimality claim. | `npm run eval:concurrency` (artifact `eval/d2-concurrency.json`, real PostgreSQL, bounded 5 s watchdog): outside-lock variant — cancellation commits at the gate after matching and before publication, publication is rejected `409 STALE_VERSION`, zero stale rows written; long-lock variant — the cancellation backend is blocked SPECIFICALLY by the holder backend (`pg_blocking_pids`; holder/cancellation PIDs, blocker-detect time AND the full blocking interval through release/acquisition recorded, ISSUE-033), publication then completes at the pre-cancellation version, and that stale preview's commit is rejected `409 STALE_VERSION`, leaving version +1 and zero assignments. The outside-lock check requires the EXACT `STALE_VERSION` code (an `ALGORITHM_CHANGED` 409 no longer passes). Both variants preserve invariants; fewer conflicts alone do not favor either, and CPU responsiveness is P-01's separate measurement. Short locks remain the baseline. [Second-round corrections](#w5-correction-verification-second-round) |
| Human response: retained, changed, or rejected, and why | I would retain exact matching. GroupRide’s first priority is to seat as many passengers as possible. In M-08, the exact solver seated both passengers while greedy seated only one. M-01 shows why cost also matters. Both algorithms seated two passengers, but the exact solver’s total pickup cost was 4 compared with greedy’s 101. At the largest supported size, the exact solver’s p95 was about 1.8 ms, well within the 100 ms target. That makes exact matching a practical choice for our current trip sizes. [Matching results](../eval/d1-matching.json) | I would retain preview computation outside the trip lock. In the short-lock experiment, a cancellation went through while the preview was being computed. When the calculation finished, the version check rejected the stale result and no stale preview was stored. The long-lock design also preserved correctness, but the cancellation had to wait for the lock. I prefer the short-lock design because a driver or passenger can cancel promptly while the organizer is generating a preview. [Concurrency results](../eval/d2-concurrency.json) |

Record significant scope changes and reasons alongside the relevant decision (FR-3, PR-4).

## Debugging case — DR-2

Capture one substantive, real incident; hypothetical bugs or deliberately broken comparisons are not observed debugging stories. This may overlap with a decision above.

Link the incident to its ID in the [WORKPLAN issue register](../WORKPLAN.md#bugs-and-open-issues). Keep active issue status there; retain investigation details and fix verification here. Other issue fixes can link to the validation records above without becoming separate course case studies.

The student selected the shared-pickup pricing regression for the final deck. The student reported on 2026-12-03 that they first observed it while generating a preview. Two passengers at the same location were split between cars rather than placed together. The old scorer valued Dana’s single shared stop at 460 seconds for two riders, so it chose the 248-second split across two cars. The shared-stop solver counts one charge per car and exact pickup location. The same fixture failed at `5897bed` and passed at `51019b7` with both riders in Dana’s car and one 230-second charge. [Before-and-after check](#before-and-after-contribution-check)

The earlier writeup used ISSUE-160. Six tight-capacity inputs timed out both in the integrated Preview and in an initialized offline HiGHS solver. The model now makes minimum car and stop activations explicit when full coverage requires them, preserving feasible assignments. The original six inputs then proved optimal. The integrated tight-capacity family went from 94/100 to 100/100 verified optima and from 3.03 to 1.39 seconds end-to-end p95. The investigation, model, and raw results are retained at `51019b7`. [Investigation and verification](#shared-pickup-checkpoint-4-integrated-verification)

Earlier debugging case ISSUE-007 is retained in `fc3817a`. See the [host verification record](#w0-host-verification-follow-up) for the observed runs.

- **Symptom and reproduction.** On a designated PostgreSQL test database, `npm run test:database` failed C-18. Reset returned a new trip UUID where the test expected it to reject an open app session.
- **Investigation and root cause.** The student's assertion output pointed to the reset check immediately after an expected permission error. The installed `pg-pool` source showed that `Pool.query` releases and removes the client on query error. The assertion therefore ran after the app session had disconnected.
- **Fix and code.** Check out an app client explicitly and keep it connected across both the rejected write and the reset assertion. Release it in `finally`. The corrected fixture is in W0 commit `fc3817a`. [C-18 test](../tests/database.integration.test.ts)
- **Verification.** The student reran `npm run test:database` in the regular terminal and confirmed it passed. The host npm log reports exit 0 at 22:02:40 local time on 2026-11-21. Typecheck and lint also passed after the change.
- **Remaining limitation.** C-18 tests a connection already open when reset checks for app sessions. Startup overlapping reset is a known operating limitation (ISSUE-004). The separately verified HTTP response to dataset drift is 503.

## Attribution and contributions — RR-3

Record dependency versions, reused source URLs and starting versions/commits, student additions/modifications, each team member's contributions, and significant AI work. Do not include prohibited course homework material.

| Contributor / component | Source and version / commit | Contribution or reused functionality | Review / evidence |
|---|---|---|---|
| Derick Lee | Sole student contributor, confirmed by the student. | Documented student work includes hand-checking M-01/M-08, reporting and verifying the C-18 fixture correction, checking two-tab behavior and approving the W5 choices. | See A-1, A-2, A-4 and A-6. Student verification of the final attribution and remaining independent inspections are pending. |
| Starting repository | `a00f563` contained the specification, README, architecture and evidence documents. | The application, fixtures and test suites were subsequently added in this repository. | Dependency pins and integrity hashes are in the [manifest](../package.json) and [lockfile](../package-lock.json). Individual provenance confirmation remains with the students. |
| Codex | Documentation consolidation, initial design, baseline selection, and contract review follow-up, 2026-11-19 | Consolidated plans; selected/drafted architecture, contracts, alternatives, and comparison experiments; resolved documented seed-lifetime, terminal-outcome, and UI-ordering gaps; updated README/evidence templates | Human review pending; no application code or runtime validation |
| Codex | Implementation workplan and agent guidance, 2026-11-20 | Added checkpoints, release gates, restart state, check ownership, and handoff instructions; linked existing docs and reconciled retained design commit references | Human review pending; documentation verification only |
| Runtime and database | [Node.js](https://nodejs.org/) 26.14.0 (24.22.3 for earlier evidence) and [PostgreSQL official image](https://hub.docker.com/_/postgres) 18.7-bookworm | Node runs the app and scripts. PostgreSQL supplies transactional persistence, row/advisory locks and snapshots. | [.node-version](../.node-version) · [Compose](../compose.yaml) |
| Application dependencies | [Next.js](https://nextjs.org/) 16.4.6, [React and React DOM](https://react.dev/) 19.2.7, [node-postgres](https://node-postgres.com/) 8.23.0 | Routing, UI rendering and pooled SQL connections. The project supplies trip logic, SQL and matching logic. | [Manifest](../package.json) |
| Development dependencies | [TypeScript](https://www.typescriptlang.org/) 5.9.3, [tsx](https://tsx.is/) 4.23.15, [Vitest](https://vitest.dev/) 4.1.12, [ESLint](https://eslint.org/) 9.39.1, eslint-config-next 16.4.6 and the pinned DefinitelyTyped Node/pg/React/React DOM declarations | Compilation, script execution, test runner, lint and type declarations. | [Exact versions](../package.json) · [resolved packages](../package-lock.json) |
| Codex | W0 foundation, 2026-11-21 | Created app scaffold, Compose/bootstrap, SQL migrations, setup and readiness code, fixtures, and tests. | A-1 above. Human review pending. |
| Bellman–Ford min-cost max-flow | Established algorithm; referenced min-cost flow notes in [ARCHITECTURE §6](ARCHITECTURE.md#6-matching-and-transaction-protocols) ([UIUC CS473 min-cost flow notes](https://courses.grainger.illinois.edu/cs473/fa2022/notes/G-mincostflow.pdf)) | Algorithm design only (shortest augmenting paths over residual graph with negative reverse edges). The implementation in `src/matching/mincostflow.ts` was written for this repository; no external code was copied. | Attribution per RR-3. The notes are a textbook reference, not course homework material. |
| Zod | `zod` 4.6.7 (see [package pins](../package.json)) | Request contract parsing / unknown-field rejection in `src/contracts/index.ts` | Pinned in W0; first used in W1. |
| Codex | W1 matching and contracts, 2026-11-21; review corrections 2026-11-22 | Implemented shared contracts/normalization, greedy and Bellman–Ford matchers, feasibility validator, roster projection, independent oracle, and M-01–M-10 tests; then corrected the timestamp validator, mutation-contract normalization and version maximum, matcher input bounds/canonical IDs, and M-10 inactive-filter coverage. | A-2 accepted by the student on 2026-11-23. |
| Codex | W2 durable mutations, 2026-11-24 | Implemented the shared keyed-mutation helper with terminal/unknown outcome handling and the ISSUE-006 commit-rejection vs. lost-acknowledgement distinction, consistent reads, the create/register/edit/cancel/withdraw services and repositories, the JSON route handlers, and the real-PostgreSQL C-04/C-09/C-10/C-11/C-12/C-17/C-19 suite. | A-3 above. Database-free checks and the live W2 gate passed. The student acceptance decision is pending. |
| Playwright | `@playwright/test` 1.65.1 (pinned); Chromium headless shell installed via `npx playwright install chromium` (browser binary cached locally, not committed) | Browser workflow checks in `tests/e2e/` for WF-1/2/3/4 and U-02/U-03 | Pinned and first used in W3. Browser binary is a local cache, not in Git. |
| Codex | W3 complete workflow, 2026-11-24 | Implemented preview publication and commit-by-preview services and routes, the pure version/preview reducer, the create and trip pages with session-storage recovery, the preview/commit integration suite, the reducer unit tests, and the Playwright browser suite; added `npm run demo` and the README walk-through. | A-4 above. The host suites passed. ISSUE-025 closed after the [fifth-round verification](#w3-fifth-round-verification). The student accepted W3 after the two-tab check. |
| Codex-assisted W4 | `8f3187a` — test: verify W4 trip races and commit recovery | Added deterministic PostgreSQL interleavings, a commit-guard mutant, rollback and acknowledgement-loss checks. | A-5 student review pending. |
| Codex-assisted W5 | `2d4768b` — test: evaluate W5 matching, lock contention, and responsiveness | Added the evaluation harnesses, bounded preview telemetry and retained D-1, D-2 and P-01 artifacts. | Student approved all three judgments. A-6 inspection is deferred. |
| Codex-assisted W6 preparation | Audit `f306937` and browser-test correction `5d86e5b` | Reproduced the candidate, mapped the acceptance IDs, added C-12 coverage and prepared proposal and presentation PDFs from repository evidence. | Student review of course materials pending. |
| Claude Code (Sonnet 5.5) | Address checkpoint A, 2026-11-24 | Implemented migration 002, the transactional dataset generation, stateless signed selections and the fixture provider, dual-mode contracts, create, register, preview, commit and dashboard, the location picker and pages, the cross-site check, and the L-01–L-04 tests. No new dependency was added; the fixture catalog is invented data generated once from coordinates and committed. | A-7 above. Technical checks passed. The student review is pending. |
| Claude Code (Opus 5.5) | Address checkpoint B, 2026-11-24 | Implemented evidence schema 2 with retention, trip-local leg reuse, the whole-candidate discard and its counters, the `ROUTING_UNAVAILABLE` mapping and the lazy adapter, and the independent reference, the seeded comparison and the L-05–L-12 tests. No new dependency. | A-8 above. Technical checks passed. The student review is pending. |

The proposal draft was recorded in commit `f306937` as part of W6 preparation. The [writeup checklist](../deliverables/WRITEUP.md) records what needs review before the current slide deck is submitted. Derick Lee confirmed that the solo demo slot is booked. Student review, rehearsal, and Canvas submissions remain pending. [Demo & Code](../deliverables/DEMO-AND-CODE.md) · [Writeup checklist](../deliverables/WRITEUP.md)

## Address extension design review

On 2026-11-24 the two proposed hand examples were projected from their directed input times and run through the existing matcher on Node 24. The first optimum was 180 seconds. Transposing the pickup matrix gave 420 seconds and swapping the drivers’ direct-to-venue times gave 300. In the threshold example the exact solver seated two for 1,020 seconds, greedy seated one for 60, and reversing the pickup direction produced the incorrect 180-second diagonal. The existing matching suite passed 69/69. These observations cover the matcher and the example arithmetic. Exercising address selection, publication, commit/reload and actual provider coverage remains part of the proposed milestones. [Fixtures and delivery gates](ARCHITECTURE-v2.md#8-independent-example-and-delivery-gates)

### Address extension provider and rematch review

On 2026-11-24 the public Route Matrix page was opened and its request parameters, response fields, synchronous cell limit and pricing formula inspected. The earlier file/anchor check covered repository links only. All matrix citations now point to the API reference. The platform overview describes storage generally. At that review, confirmation covering the chosen plan, both APIs and retention until reset remained open under ISSUE-045. [Matrix reference](https://apidocs.geoapify.com/docs/route-matrix/) · [Autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/) · [Service overview](https://www.geoapify.com/products-and-services/) · [Terms](https://www.geoapify.com/terms-and-conditions/)

An independent directed-set calculation counted 1,070 required legs at 20 drivers and 50 pickups. Applying the published base formula gives 570 credits for the two rectangular requests. Subtracting the prior required legs gives 0 new cells for a covered reduction, 51 for the final driver and 21 for the final pickup. These are design calculations. The token protocol, leg reuse, deadline and quota behavior still require implementation and the acceptance runs in the design. No authenticated provider request was made. [Delivery gates](ARCHITECTURE-v2.md#delivery-and-acceptance)

### Address checkpoint planning review

The capacity service allows an active driver at zero seats to regain capacity. An independent set calculation for a one-driver fixture reproduced the revised retention rule. The two-seat → zero-seat → two-seat sequence preserved all three observed legs and needed zero new cells on restoration. Adding pickup Q while the only driver X was at zero seats deferred exactly X→Q and Q→venue until restoration. Withdrawing the original pickup removed its two incident legs from the next preview. These observations validate the example arithmetic. The production projection, exhaustive-oracle comparison, fixture key generation and reset remain unrun extension checks. [Capacity service](../src/trips/service.ts) · [L-series acceptance checks](ARCHITECTURE-v2.md#delivery-and-acceptance)

Confirmed with `git check-ignore -v` that both proposed demo and test fixture-key paths are ignored. The provider reference lists 140 km/h as the car default and 10–252 km/h as the parameter range. The proposed wire request omits the optional avoidance array. [Route Matrix reference](https://apidocs.geoapify.com/docs/route-matrix/)

### Address design follow-up review

On 2026-11-24 a design review by Claude Code added five revisions to the [address-trip architecture](ARCHITECTURE-v2.md):
- cell handoff when a newer roster version takes over a live preview (L-14);
- lazy fixture-key creation at runtime with a temp-file → `fsync` → `link` publish (L-01);
- reset behavior when key rotation fails, and operator ownership of the live signing key;
- a separate public summary column, so dashboard and stored-hit reads never select the evidence blob (L-12);
- ISSUE-046 returned to `open`, because its fix is specified but not implemented.

These are document changes only. Fences and whitespace were checked. No application code ran and no provider request was made. Human review of these revisions is pending.

### Address architecture revision review

Reviewed the five changes listed in the follow-up review against the reset transaction, keyed mutation error classification and preview repository reads. A temporary-file probe with dummy content confirmed that a successful hard link leaves both names until the winning creator unlinks its temporary name. A directed-set example handed off three cells for driver X and pickup P. After replacing X with Y, only P→venue belonged to the new retention set. All 19 L-series IDs still map to their workplan checkpoints. These are design-review observations. No v2 application workflow, database reset or provider call was exercised. [Open questions ISSUE-047–051](../WORKPLAN.md#bugs-and-open-issues)

The reset currently performs TRUNCATE, seed and starter-trip insertion inside one transaction. A confirmed COMMIT is the point at which post-reset rotation can be described as recovery for a durable reset. Existing keyed mutations convert unexpected business errors to terminal receipts and explicitly classified transient failures remain retryable. These boundaries inform L-01 and L-04. [Reset code](../src/db/setup.ts) · [Mutation helper](../src/trips/mutation.ts) · [PostgreSQL TRUNCATE](https://www.postgresql.org/docs/18/sql-truncate.html)

### Address architecture revision follow-up

On 2026-11-24 Claude Code checked ISSUE-047–051 against the code and revised [ARCHITECTURE-v2.md](ARCHITECTURE-v2.md).

Code checks:
- `runSetup` performs the TRUNCATE, seed and starter-trip insert inside one transaction (`src/db/setup.ts`).
- `toTerminal` finalizes any unexpected `Error` raised in business work as a terminal 500 receipt (`src/trips/mutation.ts`).

Both confirm the reviewer's failure scenarios.

Revisions:
- **ISSUE-047.** Instead of rotating a key file after COMMIT, signing keys are now derived (HKDF) from a stable master secret and a `dataset_generation` UUID. Reset replaces that UUID in its own transaction, so a reset and token invalidation commit or roll back together, including when the COMMIT outcome is unknown. Reset no longer writes files.
- **ISSUE-048.** Key or generation unavailability is a retryable `TransientFailure` with no receipt. The secret's format is validated before use, so a corrupt file can't be read as tampered tokens. The README describes creation on first runtime use.
- **ISSUE-049.** Each initializer unlinks its own temporary file on success, on `EEXIST` and on error.
- **ISSUE-050.** Handed-off cells are intersected with the newcomer's retention set and merged without replacing retained observations.
- **ISSUE-051.** Display reads validate results and the summary column. Full evidence is validated at publication, reuse and commit.

L-01, L-04, L-12 and L-14 gained the matching assertions. The issues stay open until the L-checks run against an implementation. These are document changes only; no application code ran. Human review is pending.

### Dataset generation design review

The proposed generation update fits the existing guarded reset transaction. Receipt replay has a separate lifetime: reset explicitly truncates mutation receipts alongside trips, so an applied create cannot replay its original success after a committed reset. The baseline already defines this boundary. L-01 can check reset invalidation, while L-04 can check replay across signing-key unavailability or replacement with receipts retained. [Reset implementation](../src/db/setup.ts) · [Baseline recovery contract](ARCHITECTURE.md#9-local-operation-and-implementation-roadmap)

A standalone Node 24 check with dummy data produced different HMAC tags for two well-formed 32-byte master secrets differing by one bit at the same generation. Length and encoding alone cannot detect a valid-format substitution, including accidental regeneration after a file is lost. Clarify the intended recovery guarantee before defining the L-04 control. Stored public-summary reads and full evidence reads are now separated; the committed dashboard should validate its stored policy after an upgrade. All 19 L-series IDs mapped to their checkpoints. No application, live database reset or provider request was run. The implementation gates and independent human review remain open.

### Dataset generation review follow-up

On 2026-11-24 Claude Code applied the dataset generation review to [ARCHITECTURE-v2.md](ARCHITECTURE-v2.md).

The review's three findings:
- **Reset and replay.** Replay after a reset is no longer promised. A committed reset truncates receipts and changes the generation, so a pre-reset key and body finalize a new terminal 422. This matches the released contract that old operations have no replay guarantee across a reset. L-04 now requires replay only while the receipt exists. L-01 covers the rolled-back reset (replays the original 201), the committed reset (new 422) and the lost acknowledgement.
- **Secret loss.** The 503 guarantee is narrowed to detectable storage, format and generation-read failures. Loss or replacement of the master secret invalidates outstanding tokens. The secret is cached per process. Tokens carry a key identifier so `key_mismatch` failures can be counted. Fixture initialization logs a warning when it creates a secret while address trips exist. A persisted key fingerprint was considered and rejected for the loopback pilot. L-01 tests deletion of the secret between processes.
- **Display policy.** Cached preview hits validate against the current policy. Committed dashboards validate against the policy stored with the committed preview, which the build must still decode.

Additional issue found during this follow-up: verification needs the generation to derive the key. The design now derives the verification key from the current generation and verifies the MAC over the exact token bytes before parsing. The key ID and generation header is read beforehand only to label failures. All client-token decoding failures become 422, because any other exception in keyed work would be finalized as a terminal 500 receipt (`toTerminal` in `src/trips/mutation.ts`).

These are document changes only. Fences and whitespace were checked, and no application code ran. Human review is pending.

### Selection token verification review

Reviewed the follow-up against the HTTP reader, mutation helper and trip service. The existing transport rejects an invalid or oversized outer request with 400 before receipt handling. For a registration, the helper looks up the receipt and locks the target trip before token verification can run, so a same-key retry against a trip removed by reset finalizes a new 404. An old venue token on a fresh post-reset creation reaches verification and finalizes a new 422. The proposed L-01 and L-04 assertions now distinguish those paths, and L-12 covers displaying a committed plan across a policy upgrade. [HTTP boundary](../src/app/api/http.ts) · [Mutation order](../src/trips/mutation.ts) · [Trip lookup](../src/trips/service.ts)

A standalone Node v24.22.3 check with dummy inputs confirmed that changing the encoded header or the HKDF generation changes the HMAC, a short tag throws on an unguarded constant-time comparison, ordinary padded base64 can be accepted by the base64url decoder, and bytes with a valid MAC can still fail JSON parsing. These observations informed the strict envelope and generic token rejection in ISSUE-052. No application, database reset or provider workflow ran. All extension L-checks and student review remain pending. [Revised design](ARCHITECTURE-v2.md#3-search-confirmation-and-http-contracts)

### Final design review decisions

On 2026-11-24 Claude Code recorded the selected cold-fetch fallback in [ARCHITECTURE-v2.md](ARCHITECTURE-v2.md), with two clarifications for checkpoint A.

- **Corrupt reuse candidate.** Previously, a malformed reuse candidate was an invariant failure, so every later preview for that trip would fail until a guarded reset. Now the candidate is counted as an invariant failure and skipped, and the preview fetches every required leg cold. Commit still fails safely on corrupt evidence. An effective roster change escapes a corrupt cached hit. L-11 and L-12 assert this.
- **Token clock.** Issue and expiry use the Node server clock through an injectable clock, so L-04 can test the boundary.
- **Cross-site writes.** A write with a present cross-site `Origin` or `Sec-Fetch-Site: cross-site` gets 403 before the keyed helper. Requests carrying neither header are allowed, because the existing Node-`fetch` scripts and suites send none (`scripts/eval-responsiveness.ts`). No route checks `Origin` today. L-04 asserts this.

These are design decisions. The implementation checks and independent student inspection remain pending.

### Address design commit review

Reviewed the proposed fallback against the preview publication and commit paths. An invalid prior row triggers one cold attempt under normal admission and deadline rules. Required nonlocal legs need routing, while an empty or local-only projection can still publish offline. L-12 exercises the available and unavailable paths from independent starting states. L-04 now tests the exact millisecond of token expiry with fresh keys, receipt replay after expiry, and origin checks before receipt handling or provider dispatch. [Acceptance catalog](ARCHITECTURE-v2.md#delivery-and-acceptance)

The design review verified 19 distinct L-IDs mapped to A–D, all 38 baseline acceptance IDs still present, local links and anchors, JSON examples, table widths, code fences and whitespace. Git ignores both proposed fixture-key paths. This was a documentation review. No application tests, database resets or provider calls were run. At design-commit review, A–C awaited implementation and ISSUE-045 blocked D.

### ISSUE-045 provider sources for the owner’s decision

On 2026-11-24 the Address Autocomplete product page explicitly allowed caching and storing address results and suggestions. This directly supports short-lived browser selections and retaining selected building addresses and coordinates. The platform FAQ also permits storing API results. Applying that general guidance to retaining directed Route Matrix durations and no-route results until offline reset, reusing them on the same trip and displaying saved estimates is the remaining interpretation for the free pilot. The Route Matrix product page describes the output. No matrix-specific retention period was identified in the reviewed sources. [Address Autocomplete](https://www.geoapify.com/address-autocomplete/) · [Platform FAQ](https://www.geoapify.com/) · [Route Matrix](https://www.geoapify.com/route-matrix-api/)

Geoapify’s terms require OpenStreetMap attribution, Geoapify attribution on the free plan and applicable source-specific credits. Show the credits alongside suggestions, previews and saved estimates. The owner can record a dated decision relying on the published guidance if satisfied it covers both APIs on the selected plan, or request written confirmation of retention, reuse and attribution from Geoapify support. Add any retention conditions and how GroupRide meets them before marking the workplan issue closed. The owner’s subsequent decision is recorded below. [Terms](https://www.geoapify.com/terms-and-conditions/) · [Support contact](https://myprojects.geoapify.com/help/troubleshooting/)

### ISSUE-045 free-plan decision

On 2026-11-24 the project owner chose Geoapify’s published guidance as the basis for the GroupRide free-plan pilot. Address Autocomplete expressly permits storing suggestions and results. For Route Matrix the owner applies the platform-wide permission to store API results. The pilot may send suggestions to the organizer in 30-minute tokens, keep selected public building addresses and coordinates until guarded offline reset, and keep timestamped travel durations and no-route observations until that reset for same-trip rematching and display of saved estimates. This is the project’s reading of the published guidance. [Address Autocomplete](https://www.geoapify.com/address-autocomplete/) · [Platform FAQ](https://www.geoapify.com/) · [Route Matrix](https://www.geoapify.com/route-matrix-api/)

The pilot will show linked Geoapify credit, OpenStreetMap attribution and applicable source-specific credits alongside suggestions, previews and saved estimates. Search and routing share the account allowance of 3,000 credits per day and up to five requests per second. Budget matrix calls by credits, including applicable surcharges. Defer calls when the remaining free allowance is insufficient. ISSUE-045 is closed for this pilot. L-18 still requires the free project, server key and operating budget to be confirmed before live queries. [Terms](https://www.geoapify.com/terms-and-conditions/) · [Free plan and attribution](https://www.geoapify.com/pricing/)

## DEPLOY-2 hosted authentication implementation

The student requested hosted startup and authentication preparation after linking GitHub to the private Vercel project. Scope for this episode is local implementation and verification of Vercel HTTPS ingress, authentication limits, secure sessions and account-free guest access. Neon provisioning, hosted verification and live Resend delivery are deferred. Student review is pending.

The working diff over `9c10562` replaces the hosted startup stop with a Vercel-runtime check, reuses the existing database and auth key binding, and keeps periodic purges out of hosted startup. Organizer and guest entry points check the canonical HTTPS host. Hosted writes also require its exact origin. OTP routes validate the single Vercel client IP before sending or verifying a code. IPv4 and mapped IPv6 share a bucket, and other IPv6 addresses use /64 buckets. The guest route still applies its invitation or registration scope independently of organizer sessions.

| Command | Observed result |
|---|---|
| `npm run test:unit` | 510 passed, including the five new hosted startup, ingress, cookie, source and loopback checks. |
| `npm run test:concurrency` | 360 PostgreSQL integration tests passed. |
| `npm run test:matching` | 80 matching tests passed. |
| `node --import tsx scripts/check-hosted-db.ts` | Disposable PostgreSQL 18 applied 18 migrations and verified the role guards and portable restore. One source exhausted its issuance budget, another issued and verified a challenge, and a third shared the mailbox limit. The transport captured the fictional code in memory. |
| `npm run build`, `npm run lint`, `npm run typecheck`, `git diff --check` | Passed. |
| `npm run test:auth-http` | Production loopback browser and HTTP probe passed, including the 17-route authorization matrix, pending-operation recovery, local source limits, account isolation and audit checks. |
| `npm run test:readiness` | Production and development returned 200. Intentional local dataset drift returned 503. |
| `npm run test:e2e` | All 69 Chromium workflows passed against the production loopback build. |

Tests used loopback services, the designated disposable test database or a disposable PostgreSQL container, and fictional identities. No hosted deployment, real SMTP send or demo dataset reset was performed. Complete the hosted gate on a protected Vercel project after Neon setup. Verify the platform overwrites the trusted header, the approved sender delivers and a guest can complete the invitation workflow from a second device. Check provider request paths before distributing invitations. Student review is pending.

## DEPLOY-3 scheduled maintenance implementation

The student requested DEPLOY-3 implementation and local verification while Neon is deferred. This episode covers hourly Vercel scheduling, authentication, bounded cleanup, overlap and failure handling, and preservation of request-time expiry and local workflows. Hosted execution and student review are pending.

The working diff over `97f6cfd` declares the hourly Vercel Schedule and adds a hosted POST handler authenticated with `CRON_SECRET`. The cleanup transaction takes the shared dataset guard and a distinct advisory job lock. It uses the existing purge rules for trips, authentication records and guest passes. Trip cleanup retains terminal receipt evidence. Cleanup reports only aggregate counts and whether eligible records remain. The existing loopback startup and request-time expiry paths were exercised by regression checks.

| Command | Observed result |
|---|---|
| `npm run test:unit` | 512 passed. The two maintenance route tests checked the hourly POST configuration, rejection before cleanup, credential handling, skip status and sanitized failures. |
| `npm run test:concurrency` | 363 PostgreSQL tests passed. New cases verified a 301-trip backlog across multiple runs, all five data categories, live session retention, identical post-purge guest retry, an overlapping run, a locked trip, dataset guard contention and retry after rollback. |
| `npm run test:auth-http` | Production loopback Chromium probe and all 17 organizer route checks passed, including receipt recovery after purge and session expiry. |
| `npm run test:readiness` | Production and development returned 200. Intentional dataset drift returned 503. |
| `npm run build`, `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |

All cleanup verification used local tests with fictional data or request doubles. ISSUE-215 remains open for a manual and an automatic Vercel invocation under deployment protection with the intended Neon staging dataset. Student review is pending.

## DEPLOY-4 local security and polling implementation

The student requested the local start of DEPLOY-4 while Neon is deferred. The scope is abuse admission for fresh trip creation, guest registrations and matching, plus review of organizer polling and staging observability requirements. Hosted resource, infrastructure log and retention verification remains pending.

The working diff over `a1037ac` adds migration 019, database-backed source and target budgets and a `429 TRAFFIC_LIMIT` response with `Retry-After`. Authorized receipt recovery and disabled address creation retain their prior behavior. Capped fresh operations produce no terminal receipt. Scheduled cleanup removes older admission windows, and setup resets the counters only on the designated disposable or demo target. The existing OTP throttles remain in use.

Polling review found up to 30 trip reads and three periodic session probes per minute for a visible organizer tab, excluding navigation and focus events. Trip polling skips hidden tabs, in-flight reads and pending operations. A visible guest with an active registration can make up to 12 status checks per minute, spaced from the previous response. Hiding a guest tab stops the timer and aborts its in-flight status check. These are code-derived ceilings. The intervals remain unchanged pending measurements of hosted Function invocations, database transactions and update latency.

Vercel documents a filter for the actual path, and the current invitation page and API put the invite capability in the path. The provider documentation establishes a disclosure risk but does not show which fields this staging project has recorded. ISSUE-212 requires review of logs, traces and exports with fictional credentials, plus a verified transport change if credential paths cannot be excluded. ISSUE-216 covers edge rules, Function and database usage, sender budget and provider retention. [Vercel runtime logs](https://vercel.com/docs/logs/runtime) · [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

| Command | Observed result |
|---|---|
| `npm run test:unit` | 512 passed. |
| `npm run test:concurrency -- hosted-admission.integration.test.ts maintenance.integration.test.ts address-reset-upgrade.integration.test.ts` | 22 passed. Concurrent creation spent the last place once, denial left the key unresolved, exact receipts bypassed limits, guest registration and matching applied their budgets, and maintenance and migration checks passed. |
| `npm run test:concurrency` | All 366 PostgreSQL integration tests passed. |
| `node --import tsx scripts/check-hosted-db.ts` | Applied all 19 migrations to disposable PostgreSQL 18 and verified runtime role guards, the ledger and portable restore. |
| `npm run test:auth-http`, `npm run test:readiness` | The production Chromium authentication and 17-route authorization probes passed. Production and development reported ready, and intentional dataset drift returned 503. |
| `npm run build`, `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |

All verification used fictional data and local services. Hosted acceptance and student review remain pending.

## ISSUE-212 fragment-based guest invitation implementation

The student requested an account-free guest flow with invitation credentials removed from Vercel HTTP paths. Preserve existing local invite workflows, separate registration credentials and exact pending-operation recovery. Verify the transport locally and leave actual hosted logs and second-device delivery open.

The working diff over `12cddcf` changes organizer-generated invitations to `/join#invite=…`. The shared join document has no trip data before the client fetches it. The guest browser sends the invite ID plus the action payload to `/api/guest/:action` in JSON. Private registration links keep the independent `leave` fragment value. Local legacy paths remain usable and the hosted handlers reject them. Internal canonical route strings preserve the original receipt fingerprint and pending operation across transports. The guest screen resets form and pickup selection on a fragment navigation, rechecks pickup expiry, and leaves the credential intact when skipping to main content.

Focused Chromium testing exercised registration receipts committed through the old API and recovered through the fixed API, late replies while moving between fragment links, private status and withdrawal, remembered pickup cleanup and expiry. The production authentication probe used a stored legacy-format pending request to verify a sanitized terminal `410` and slot release after purge on `/join#invite=…`. Hosted path, payload and response tracing with fictional credentials remains required before sharing. Student review is pending.

| Check | Observed result |
|---|---|
| `npm run test:unit`, `npm run lint`, `npm run typecheck`, `git diff --check` | 512 unit tests passed, including hosted rejection of the legacy API and rejection of a credential supplied only in a query. Lint, types and whitespace passed. |
| `npm run test:e2e` | All 69 Chromium workflows passed on the production loopback build before the final skip-control adjustment. The first targeted run had exposed stale form and timer state on same-document fragment changes. Corrected navigation, expiry and recovery cases passed the rerun and the full suite. |
| `npm run test:e2e -- tests/e2e/invite.spec.ts` | Both invitation workflows passed after rebuilding with the final skip control. The browser focused the main content with the invite fragment intact and verified that invitation and registration credentials stayed out of the observed request paths and query strings. |
| `npm run test:auth-http` | The production Chromium probe and 17-route organizer authorization matrix passed, including historical guest recovery on the fragment page. |

## ISSUE-217 Vercel prerender correction

The student reported that the Vercel build of the new `/join` route failed while prerendering with no hosted `GROUPRIDE_ENVIRONMENT` configured. The requested correction is to keep the build independent of runtime staging configuration while preserving request-time ingress validation. Student review is pending.

`VERCEL=1 VERCEL_ENV=production GROUPRIDE_ENVIRONMENT='' DATABASE_URL='' NEXT_TELEMETRY_DISABLED=1 npm run build` reproduced the same error on `f0789ec`. The same command passed on the working diff after marking `/join` as request-time rendered, and the build listed `/join` as dynamic. All 512 unit tests, ESLint and both production Chromium invite workflows passed, including account-free registration, old receipt recovery and private registration links. Whitespace checks passed. The protected Vercel build and hosted runtime still require separate verification.

## ISSUE-211 hosted runtime check

On 2026-12-30 at 20:00–20:01 UTC, anonymous requests to the supplied Vercel hostname returned Next.js HTML 500 for `/`, `/api/health` and `/api/auth/session`. The sign-in shell and road image returned 200. A repeat health request at 20:01:24 UTC still failed. In checkout `5210f7b` the health handler normally returns JSON 200 or 503. The symptoms suggest failure before the handler. The deployed revision and exception remain unverified.

With synthetic Vercel production markers the local configuration validator rejected an unset deployment profile and then a staging profile without the required hosted settings. These checks do not establish which values are deployed. Inspect the first runtime exception, confirm the active environment and check Neon through migration 019 if the exception points to database startup. No live mail, configuration changes or database commands were used.

## Fresh Neon staging database

The student requested fresh staging and deployment of the generated keys. On 2026-12-30 the authenticated Vercel CLI identified the existing deployment as `5210f7b`. The scoped logs contained 26 instrumentation errors with the deployment environment validation message. The project had no GroupRide variables in the serving target. Vercel Authentication was enabled for all deployments and an anonymous health request redirected with HTTP 302. The five generated settings and staging configuration were stored in the protected target. The existing database URL is integration-managed. A proposed change to it was blocked before execution by automatic approval review.

A fresh standalone Neon PostgreSQL 18 project in AWS us-east-1 uses separate restricted setup and runtime roles. The direct migration applied 19 migrations and validated zone data. The pooled role check passed in 1345 ms and concurrent reruns took 1326 and 1368 ms. Local hosted startup against this new database bound the generated key fingerprints and returned HTTP 200 ready with address mode off. No application email was sent. These checks do not verify hosted startup, a cold wake-up or a portable restore. Student review remains pending.

## Protected staging redeployment

After the student confirmed the prior database was empty and disposable, the existing project's serving target was switched to the new pooled staging connection. The previous database was preserved. The application profile remains staging. Vercel built revision `5210f7b` successfully, reported READY and assigned the original domain. This verifies the ISSUE-217 build correction. Protected GET /api/health returned HTTP 200 with JSON and the address provider off. The CLI created an automation access grant during that check. It was revoked and a follow-up confirmed zero remaining grants, Vercel Authentication for all deployments and an anonymous health redirect (HTTP 302).

The protected homepage and session still need browser verification. No sign-in code was requested. The configured Resend onboarding sender is for restricted testing. Verify sender scope and the remaining ISSUE-211 and ISSUE-212 gates before expanding access. Student review pending.

## Staging workflow review

The student requested a multi-agent review of deployed user journeys on `5210f7b`. Three agents reviewed organizer, guest and matching behavior. Tests used fictional identities and local fixture mail. Human review is pending.

Vercel reported the serving deployment ready with protection on all deployments and zero automation grants. Unauthenticated GETs to all seven page templates (random IDs for both dynamic routes), the profile view, health, session and trips redirected to Vercel with HTTP 302. This confirms the access barrier. It leaves the protected application and second-device guest flow unverified. The hourly POST schedule was active. The five most recent failed executions inspected predated this deployment, with the last at 20:02 UTC and the deployment ready at 20:26 UTC on December 30. No job was triggered. No live sign-in, protection change or hosted test write was performed.

An isolated archive of the serving revision used PostgreSQL 18.7 on loopback port 55433 with the local target guard adjusted for that port. Type checking, lint, two setup tests, 512 unit tests, 80 matching tests, the database smoke test, 366 PostgreSQL integration tests, all 69 production-build Chromium workflows, the authentication HTTP probe and readiness passed. Agent-focused checks overlap these totals.

Three temporary Chromium probes ran with Addresses disabled in the isolated copy. The initial harness checked a commit too early and auto-dismissed Leave. After waiting for the unknown outcome and accepting the confirmation, all three probes completed. They included diagnostic observations of known-bad behavior, so completion does not clear the following findings.

- The current guest registration and matching commit endpoints each succeeded before the browser received a simulated 503. Retrying after reload reused the same key and received a replay receipt. The roster contained one passenger. The saved assignment survived reload, appeared on a 375px guest screen and cleared after departure. Mobile resend cooldown and changing email also worked.
- ISSUE-218 reproduced with both a truncated token and duplicate leave parameters. Both displayed Join as passenger. No duplicate submission was attempted.
- ISSUE-219 reproduced with a synthetic persisted pageshow event after deletion. The shared invitation retained the heading with zero invitation reads over 600 ms. Reload showed unavailable. Actual browser cache restoration remains unverified.
- ISSUE-220 reproduced against PostgreSQL after a simulated second-page 503 and retry. Chromium displayed 27 rows with 26 distinct links. Reload and pagination restored 26 rows.
- ISSUE-221 reproduced with a simulated 429 and a 60-second retry hint. Chromium enabled Retry preview immediately and omitted the supplied wait message.

## Invitation restoration and trip pagination

The student requested fixes for ISSUE-219 and ISSUE-220 and an explanation of partial guest links. Scope is invitation restoration, organizer list pagination and regressions on the working diff over `5210f7b`. ISSUE-218 behavior stays unchanged. Human review pending.

Working diff over `5210f7b`, GuestInvitation blob `300a32651c89` and OrganizerHome blob `ab2fda509cd8`. Added isolated organizer fixtures and two Chromium regressions. A simulated persisted pageshow after deletion hid stale details through a forced 503 and retry, which showed the expired or missing invitation. Two trips moved across the old page boundary in opposite directions. A failed second page kept the old list, then retry showed 26 unique links in the expected order with the new departure.

Lint, type checking, 512 unit tests and the isolated production build passed. The two focused regressions and a wider run of 41 repository Chromium cases plus one temporary Back navigation probe passed with local fixture mail and PostgreSQL on port 55433. Browser Back showed the deletion, but Chromium reported `persisted=false` even with the cache enabled. A native cache hit remains unverified. The full browser and PostgreSQL integration suites were not rerun for this UI diff. No hosted changes or real email. Human review pending.

## Remembered guest registrations

The student requested ISSUE-218 recovery for guests revisiting an invitation in the same browser, including an option to register another person. Scope is browser-side recovery, damaged-link handling and focused regressions. Keep private links, pending-operation identity, server authorization and separate remembered pickup choices intact. Human review pending.

Working diff over `5210f7b`, JoinForm blob `48ddbee7d126` and registrationStore blob `57fe9089c9ce`. Saving requires a deliberate choice because the credential also permits departure. One saved registration per invitation is available to the same browser profile. A valid private link still selects its own registration. A fully missing private component cannot identify a prior guest without a saved choice.

Type checking, lint, 512 unit tests, the production build and all nine invite and leave Chromium cases passed against an isolated PostgreSQL 18.7 instance on port 55433 and fixture mail. The first blocked-storage assertion matched two alert elements. Targeting the warning text resolved the test ambiguity. The new regression covered opt-in, denied storage, separate invitations, cross-tab choices, damaged and repeated parameters, no automatic guest status or mutation requests before selection, a second passenger, Forget and departure. No deployment, live mail or changes to server authorization. The full Chromium and database suites were not rerun. Human review pending.

## Hosted Geoapify-only trip creation

The student requested live Geoapify addresses as the only creation mode on hosted deployments. Update hosted startup, UI, keyed creation and regression tests. Preserve local development modes, existing trips, receipt replay, staging protection and the separate privacy review. Human review pending.

The working diff over `75abb7d` replaces the initial hosted Zones policy at the student's request. Type checking, lint and 512 unit tests passed. An isolated copy with PostgreSQL on port 55433 passed 119 address workflow, live-search and matrix tests. Both hosted cases passed in a focused rerun including one additional positive test, making 120 distinct integration cases. A simulated Geoapify response produced an accepted, signed venue. Fresh Zones requests and fixture selections failed. Existing success and rejection receipts replayed. The production build, four local creation and invitation Chromium workflows and the authentication HTTP probe passed.

Three additional temporary Chromium probes passed on home, My Trips and standalone creation. The isolated copy supplied the staging policy to those pages with local fixture mail and place data. All three showed Venue without the mode selector, required selection and submitted an address token. These checks did not contact Geoapify. The full browser and database suites were not rerun.

Read-only Vercel metadata showed protected revision `75abb7d` ready. The serving target had an address provider variable but lacked both Geoapify and selection credentials. No Vercel settings or deployments changed. Hosted verification awaits authorization to use a provider key and live budget. Human review pending.

The student subsequently authorized provisioning the Geoapify credentials. After verifying the protected staging project and application profile, the individual Vercel writes succeeded. Both the existing Geoapify key and a newly generated independent 32-byte selection secret were verified as sensitive variables scoped only to that project's Production target. The provider setting was verified as `geoapify`. No preview values were added. The serving deployment remained unchanged at `75abb7d`. Deploy the updated code next. Rebuilding the old revision against these settings would fail its Zones-only startup check. Live provider calls and hosted acceptance remain unverified.

## CI and deployment automation

The student requested implementation of the proposed GitHub Actions pipeline for GroupRide. Scope includes pull-request checks, isolated PostgreSQL and Chromium jobs, verification after Vercel deployment, scheduled checks and deployment gating. Keep hosted data and provider credentials outside test jobs. Human review pending.

The working diff over `5c0b249` adds the three-runner CI matrix, its aggregate check, a Vercel status workflow, weekly maintenance and Dependabot. GitHub showed a public repository with unprotected `main` and a `Vercel` commit status published by `vercel[bot]`. Vercel reported the protected staging alias ready on `5c0b249` from `main`. The status workflow uses the default branch's current SHA. No hosted migrations, branch settings, production secrets or automation grants were changed.

The initial npm audit reported one high and two moderate advisories. A lockfile-only update brought js-yaml to 4.3.3, minimatch to 11.0.31 in typescript-estree and @isaacs/nonrecursive-glob-match to 1.1.14. A clean install and audit then reported zero vulnerabilities. The matching evaluation found zero discrepancies.

The first full integration run passed 367 of 368 cases. The simulated provider quota in the pilot rehearsal carried over to the hosted venue test (ISSUE-223). Test blob `15827ff598d8` gives the rehearsal its own instance of the real limiter shared by both adapters and restores both methods in teardown. The full rerun passed 368 of 368. The database smoke test, two setup checks, lint, type checking, 512 unit and 80 matching cases passed on the revised lockfile.

Validated the workflow syntax with actionlint 1.7.12 and parsed the Dependabot file. The pinned official actions are actions/checkout v7.0.1 and actions/setup-node v7.2.0. The live anonymous check observed Vercel Authentication redirects on both routes. A local mock exercised authenticated success, public exposure, unexpected redirect origin, wrong provider, unavailable status and a redirected authenticated request. No authenticated probe was sent. GitHub-hosted workflow execution and the required branch check remain pending under ISSUE-224.

The local macOS rehearsal used Node 26.14.0, clean installs, separate disposable PostgreSQL 18.7 Compose projects and fixture mail. The browser copy used loopback port 55433 with the matching local target guard adjustment so the integration job could run on 55432. Production build, authentication HTTP probe, readiness and all 72 Chromium cases passed. Workflow links and whitespace checks passed. No Linux runner or GitHub event delivery was exercised.

## CI authentication probe timing

The student requested root-cause analysis and a fix for the failed browser job in GitHub Actions run 52999050646 on `9f79468`. Reproduce the legacy pending-record write failure under controlled timing and verify the corrected authentication probe. Human review pending.

[The main push](https://github.com/DL045127/SeatSync/actions/runs/52999050646/job/164100348838) and five Dependabot browser jobs timed out waiting for the creation-blocked warning. The original probe opened `/create`, wrote a legacy request into a running document and installed the quota fault only for the next document. The page load event does not wait for the session check that mounts the creation form. In an isolated production build, holding the session response until after seeding, then allowing the form to mount before reload, yielded a v2 slot before the fault and zero matching alerts after reload. The browser correctly read an already-upgraded slot. The original runner logs establish the timeout, while the controlled reproduction establishes the race.

The working diff over `9f79468` (probe blob `a6415d02c938`) seeds the original bytes and intercepts writes together in one pre-navigation Playwright init script. It checks that the v2 write was attempted, the warning appeared, the original bytes survived, the recovery button was absent and no creation POST occurred. No application, timeout or retry policy changed. The production authentication HTTP probe and readiness passed on an isolated PostgreSQL 18.7 Compose project. Ten additional Chromium navigations held the session response until after page load, confirmed a legacy slot before releasing the response and passed all corrected assertions. Type checking, lint and 512 unit tests passed. The temporary timing harness initially referenced the wrong normalization module and interfered with the browser suite rebuild. Its import was corrected and the harness excluded from the build.

The clean browser rebuild and all 72 Chromium cases passed. No live provider calls or hosted data changes were needed. The full PostgreSQL integration suite was not rerun for this test-only change. A GitHub run containing the fix is still pending. The separate TypeScript 7 lint failure on PR 3 is tracked in ISSUE-226.

## Test assertion review

The student requested removal or correction of tautological tests, with counts and verification. Review the automated suites and probes, preserve independent oracles and distinguish this work from ISSUE-225. Human review pending.

ISSUE-227 covers the test diff over `9f79468`. A TypeScript syntax scan of tracked tests and scripts flagged potential self-comparisons, constants and missing assertions for manual review. Before-and-after reads, event counters and reproducibility checks can detect real differences. No whole test was removed. The review strengthened 51 executed cases in nine files, counted once per runner case even when several assertions changed. ISSUE-225 is separate.

| Suite | Amended | Defect the check can detect |
|---|---:|---|
| Unit | 42 | Five ID fields with six invalid values each must fail schema validation before roster comparison. Four endpoint cases exercise malformed coordinates and legacy location IDs. Eight other cases cover required and retained legs, decoded durations, no-route edges, empty catalog loops and biased search order. |
| Matching | 2 | A repeatable but infeasible or suboptimal tie result, or missing zero-cost pickup charges. |
| PostgreSQL | 3 | Dropped active riders or missing, duplicated or reversed routing requests. |
| Chromium | 4 | A missing or invented passenger, an incorrect unassigned name, a misplaced recovery probe or an extra adoption. |

In disposable copies, four faults escaped the previous assertions and failed the amended ones. Omitting a dormant driver's venue leg failed two cases, returning no pickup results failed one, accepting uppercase UUIDs failed five and clearing the solver's charge list failed one. These nine negative controls sample the changes. They do not establish mutation coverage for the whole repository.

Type checking, lint, 512 unit tests, 80 matching tests and 45 PostgreSQL tests in the address reuse and workflow files passed. The initial Chromium workflow run passed 31 cases and rejected both ISSUE-202 scenarios because the new expectation assumed one probe. The original tab retains a legacy snapshot after a separate tab claims the trip. The corrected expectation checks the legacy probe followed by the organizer probe with the original key and body. Only a missing receipt permits an explicit adoption.

All 72 Chromium cases passed after correction, including both ISSUE-202 paths. The test patch fingerprint from `git diff tests | git hash-object --stdin` was `8d0e5daab989`. The full PostgreSQL suite and a new GitHub run remain pending. Human review is pending.
