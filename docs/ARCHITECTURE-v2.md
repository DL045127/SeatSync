# GroupRide architecture for address matching and organizer accounts

Address trips support venue, driver start and passenger pickup search using the offline fixture or Geoapify. Checkpoints A through D delivered the workflow, driving-time reuse and the Austin and Seattle live pilots. Sections 1–8 retain the original design and acceptance catalog. Sections 9–11 record delivery, and [section 12.11](#1211-standalone-proposal-for-exact-shared-pickups) covers the implemented shared-stop pricing rule. The [whole-route design](#12-proposed-route-based-pickup-cost) remains a proposal. [Checkpoint D closeout](EVIDENCE.md#checkpoint-d-technical-closeout) · [Shared-stop verification](EVIDENCE.md#shared-pickup-checkpoint-4-integrated-verification)

The [initial architecture](ARCHITECTURE.md) describes the zone application and common transaction contracts.

## Current organizer access and reuse

[Organizer accounts](#14-organizer-accounts-and-trip-recovery) govern creation and management. A verified email session creates a trip with an immutable owner. My Trips lists active trips for that owner. An existing unclaimed legacy trip retains its private organizer link until explicitly claimed. Invitations and private guest registration links work independently. The retired organizer workspace, saved places and cross-trip driving-time cache in section 13 remain historical. The guest place pass in section 13.10 still uses its own credential, provider and expiry checks.

Compatible address previews on the same trip can reuse directed driving times under the same routing policy. The dashboard displays detours and attribution. The preview response omits the internal `estimate` summary and the trip snapshot returns `estimate: null`. The server retains and validates the stored summary and evidence. [Preview response boundary](../src/app/api/http.ts) · [Trip snapshot route](../src/app/api/trips/%5BtripId%5D/route.ts)

Automatic address matching maximizes the number of eligible riders seated, then minimizes the sum of detours charged once per driver and distinct pickup coordinate. A driver’s detour limit applies separately to each passenger’s pickup. Min-cost flow returns the maximum rider count and a minimum-cost assignment under per-rider scoring. That assignment is final when stop pricing reduces to pair pricing. When riders can share a charge, the bounded HiGHS worker uses the flow assignment as a starting solution and holds the rider count fixed while minimizing stop charges. HiGHS returns how many riders each driver serves at each stop. The service reconstructs named assignments and validates the charges and cost bound. An unproved result can return `503 MATCHING_UNAVAILABLE`. The organizer can edit a draft, reopen a saved plan in Preview, and include or exclude participants. Manual moves preserve feasibility and reprice the reviewed plan. [Matcher](../src/trips/address-preview.ts) · [Solver model](../src/matching/shared-pickup/solve.ts) · [Plan editing contract](ARCHITECTURE.md#manual-assignment-edits)

Legacy workspace tables remain for compatibility. Migrations 015–018 add organizer accounts, ownership and receipt protection. Migration preserves active trips. Guarded offline reset replaces the selected dataset, including its accounts and sessions.

## 1. Product and boundaries

An organizer creates an address-based trip by searching for a venue, confirming its address, and entering the departure time with an explicit UTC offset. For each driver, the organizer confirms a starting address, seats offered, and maximum extra driving time for an individual pickup. For each passenger, the organizer confirms a pickup address. The preview shows named pairings, unassigned passengers, and estimated extra driving minutes. Saving and reloading reproduces the reviewed assignments and estimates. The same workflow applies in another U.S. city without importing a city catalog.

| Decision | First release |
|---|---|
| Coverage | Search across provider results whose country code is `US`. Bias suggestions near the venue while allowing cross-city and cross-state carpools. Accept a street address or a named place with a usable pickup point. City, ZIP, street-only and ambiguous results require a more specific selection. Coverage depends on the provider; a search result can lack a drivable connection. |
| Roles | The existing organizer-operated, loopback app handles registration. Use public addresses in demos and retained evidence. A shared deployment accepting personal pickup addresses requires the access and retention work in section 7. |
| Trip size | Retain 20 driver records and 50 passenger records including inactive entries, 0–8 seats per driver, and one shared venue. The organizer can edit an active driver’s starting address or detour limit and an active passenger’s pickup in place. Replacing an address uses a fresh signed selection. Cancellation or withdrawal leaves an inactive record that still consumes its lifetime slot. Collapse duplicate coordinates for routing while retaining separate participant identities. |
| Time | Store departure as the existing UTC instant. Show the entered offset or explicitly labelled display zone when confirming the trip. Use a single static driving profile for all legs. Departure identifies the event; the first estimate excludes live traffic, dwell time and predictions of arrival time. |
| Detour limit | Default 15 minutes per passenger, set for each driver as an integer from 0 to 120 inclusive. Apply it separately to each driver–passenger pair. A driver serving multiple stops can have a combined estimated detour above this limit. |
| Later extensions | Multi-stop ordering, traffic-dependent departure and arrival times, additional countries, participant accounts and invitations each change a separate contract. Store an ISO country code and provider namespace now. Enable countries after testing local address formats, coverage, time display and routing. U.S. territories with separate country codes need explicit coverage decisions. |

## 2. Component boundaries and provider choice

Keep the Next.js app, PostgreSQL and the pure min-cost flow engine. Introduce server-only adapters under a proposed `src/locations/` for place search and `src/routing/` for driving durations. The trip service orchestrates both persistence and preview publication. The matcher continues to consume participant IDs, capacities and integer edge costs. SQL repositories, route handlers and browser components never calculate a detour independently.

```mermaid
flowchart LR
    UI[Organizer browser] --> API[Next.js route handlers]
    API --> T[Trip service]
    T --> DB[(PostgreSQL)]
    T --> S[Place search adapter]
    T --> R[Driving matrix adapter]
    S --> F[Local fixture catalog and directed times]
    R --> F
    S --> P[Geoapify when live mode is enabled]
    R --> P
    T --> C[Build eligible edges from road durations]
    C --> M[Exact matcher and greedy comparison]
```

### What must be available to run it

| Proposed server setting | Local requirements | External requirements and behavior |
|---|---|---|
| `GROUPRIDE_ADDRESS_PROVIDER=off` (default) | Existing Next.js and PostgreSQL setup | Zone trips operate normally. Address dashboards, stored hits, same-policy rematches fully covered by retained legs, commits of current previews and receipt replay use local data. Searches and previews requiring new provider observations are unavailable. |
| `fixture` (development, CI and offline demo) | Same stack plus a locally generated signing secret, a small, versioned catalog of fictional U.S. addresses and asymmetric car times shipped with the app | The entire search → confirm → register → preview → save → reload workflow runs on loopback. No account, API key, paid plan, map tiles, city data import or outbound geospatial request. The UI labels fixture addresses and estimates. Use conspicuous names such as “GROUPRIDE FIXTURE — Pickup Alpha” in the synthetic catalog, with invented address components and no residential street numbers tied to real homes. Fixture searches never reach a geocoder. Initial installation still requires obtaining the existing project dependencies, PostgreSQL and, for browser tests, Chromium. |
| `geoapify` (explicit live opt-in) | Same stack plus a selection signing secret, server-only `GEOAPIFY_API_KEY` from the owner’s free project | The Next.js server needs outbound DNS and HTTPS on port 443 to `api.geoapify.com`. Search calls `GET /v1/geocode/autocomplete` and driving times use `POST /v1/routematrix`. The browser calls only GroupRide. One provider account covers both APIs across U.S. cities. Availability and address precision vary by location. [Autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/) · [Route Matrix](https://apidocs.geoapify.com/docs/route-matrix/) |

Use the venue selection’s provider namespace to pin each new address trip to its source. For an existing trip, any new selection and cold preview must use that source. If the required adapter is disabled, lacks a key, or is unreachable, explain which capability is unavailable. Never substitute invented locations or travel times for a live trip. Reading recorded evidence and determining the trip's current supported policy are local operations, independent of network configuration.

**Live budget.** As checked on 2026-11-24, Geoapify advertises a free account with 3,000 credits/day, up to five requests/second, and no credit card. Each autocomplete request costs one credit, including successive debounced searches. Route matrices share the same allowance. Use a dedicated free project without a payment method for the pilot. Confirm its current limits and attribution before use. Keep the key in an ignored local environment file or server secret, outside browser bundles, URLs in logs and test artifacts. Fixture work requires only a local signing secret. [Pricing](https://www.geoapify.com/pricing/) · [Pricing details](https://www.geoapify.com/pricing-details/) · [Storage guidance](https://www.geoapify.com/products-and-services/) · [Attribution terms](https://www.geoapify.com/terms-and-conditions/)

**Live retention decision (ISSUE-045, closed).** The owner selected Geoapify’s published free-plan guidance for the original pilot. GroupRide issues signed selections valid for up to 30 minutes and retains confirmed location snapshots and timestamped directed durations or no-route observations for the life of the trip. Expiry cleanup removes them for trips with a deadline. The earlier pilot and legacy trips without deadlines retain trip data until an offline reset. Autocomplete responses remain transient. Show linked Geoapify credit, OpenStreetMap attribution and applicable source credits on suggestions, previews and saved estimates. Before a live run, verify the free project, key and available credits. [Owner’s decision and provider sources](EVIDENCE.md#issue-045-free-plan-decision) · [Current trip expiry](ARCHITECTURE.md#trip-expiry)

**Adapter contracts.** Search takes text, country, purpose, optional venue bias, limit and an abort signal. It returns typed candidates with country, display label, address components, road-access coordinates and available accuracy/source metadata. Prefer an entrance where available. Mark approximate locations in the confirmation UI and allow the organizer to select a nearby named entrance instead. A matrix request takes ordered source and target coordinates, car profile and deadline. Its result has exactly one indexed cell per requested pair, with either a finite nonnegative duration in seconds or an explicit no-route result. The adapter owns coordinate order, units, batch limits and translation of provider errors. Reject missing, duplicate or malformed cells. An HTTP success alone cannot validate a matrix. Normalize Geoapify country codes to uppercase and send `filter=countrycode:us` plus `bias=proximity:lon,lat` when a venue is known. Decode `sources_to_targets[i][j]` against ordered source and target IDs using longitude/latitude coordinate order. Validate indices against the requested endpoints. Interpret a documented null time as no route. Discard the returned road-snapped coordinates after decoding. Evidence refers to the submitted immutable location IDs and the provider’s observed times. A snap cannot move a confirmed pickup or become an identity key.

## 3. Search, confirmation and HTTP contracts

The client debounces typing (initial target 300 ms), cancels superseded requests, and discards out-of-order replies using a monotonically increasing search generation. Show street, city, state and ZIP when available. Keyboard selection and an explicit confirmation identify the chosen result. Editing the text clears the selection and, at once, every visible option and the active index: an option may be chosen only while it answers the CURRENT query, so Enter or a click cannot confirm a result of the previous query while the new search is pending. A field that is removed or rebuilt (for example by switching between zone and address trips) discards its selection in the parent form too, so no hidden token can be submitted. Disable submission until the selected address agrees with the displayed value. Require an affirmative choice of a result with usable precision. Reject a mismatched street number or a city-center fallback for a street-address query.

The following routes and fields extend the current [HTTP and idempotency contract](ARCHITECTURE.md#5-public-api-request-identity-and-browser-state).

| Operation | Request and response |
|---|---|
| `POST /api/locations/search` | Accept `{query, purpose, tripId?}` where purpose is venue, driver start or pickup. For an existing trip, derive the venue bias on the server. Bound text length and return at most five displayable suggestions with a display label, precision and a signed selection token for each candidate. Return an empty list for no matches. Use a request body and `Cache-Control: no-store` for address searches. |
| `POST /api/trips` | Address form uses `{name, departAt, locationMode:"address", venueSelectionToken}`. Preserve the deployed `{name, departAt, destinationLabel}` form and its fingerprint for zone trips. Reject mixed forms. |
| `POST /api/trips/:id/drivers` | Address form uses `{name, startSelectionToken, seatCapacity, maxDetourMinutes}`. Validate the driver against the trip's mode. Existing zone registrations continue to send `zoneId`. |
| `POST /api/trips/:id/requests` | Address form uses `{name, pickupSelectionToken}`. Apply the same mode and scope checks. Cancellation, withdrawal and seat reduction use their existing routes and base-version rules. Use the existing participant PATCH routes to edit details or replace an address with a fresh signed selection. Address driver edits also support a new detour limit. |
| Dashboard, preview and commit | Keep `GET /api/trips/:id`, preview with `{}` and commit with `{previewId}`. Address-mode responses add `locationMode`, `costUnit:"detour_seconds"`, location display fields, stop charges for shared-stop plans, and attribution. The routing summary stays internal. The browser converts seconds to minutes for display. Keep old DTOs readable and label zone costs in their existing units. |

The address form carries the exact token chosen by the organizer. The token below is abbreviated for display.

```json
{
  "name": "Austin evening event",
  "departAt": "2027-03-05T17:30:00-06:00",
  "locationMode": "address",
  "venueSelectionToken": "<signed venue token>"
}
```

An address preview keeps the public IDs and `optimal` / `greedy` shapes used by existing clients. Its cost unit is `detour_seconds`. Each assignment’s `cost` is its individual pickup estimate. For shared-stop results, `charges` contains one detour per driver and distinct stop served and determines `totalCost`. The saved snapshot displays that same total and attribution.

**Stateless selection.** Search performs no database writes. The server signs each eligible suggestion. Confirmation is the organizer’s explicit choice in the UI and makes no HTTP call. Keep unselected suggestions only in page memory and clear them on edit/navigation. Use the wire form `header.payload.tag` with three canonical, unpadded base64url segments. The header contains the format version, key identifier and dataset generation. The payload contains the random location UUID, issue/expiry times, purpose, nullable trip ID, provider namespace and allowlisted snapshot from section 4. Sign the ASCII bytes of the literal encoded `header.payload` with HMAC-SHA-256 under the dedicated selection key. The tag segment encodes the full 32-byte result. Size the complete token before offering it (4 KiB maximum). Anyone who can read a token can read its address.

**Admission and verification order.** The existing HTTP boundary checks the request key, valid JSON, outer request shape and 16 KiB body limit. An invalid outer request returns 400 before the keyed helper and has no receipt. For an admitted address form, preserve the token string exactly for the fingerprint. Inside the transaction, the existing receipt lookup and any required trip lookup precede token verification. [HTTP reader](../src/app/api/http.ts) · [Keyed mutation](../src/trips/mutation.ts)

1. In keyed work, bound the token to 4 KiB in encoded bytes. Check the three segments and canonical encoding, extract the signing input directly from the received string, and check the decoded tag length before constant-time comparison. Framing and base64url checks require no interpretation of the header or payload. Node’s base64url decoder also accepts regular base64, and its constant-time comparison requires equal byte lengths. [Node Buffer encodings](https://nodejs.org/docs/latest-v24.x/api/buffer.html#buffers-and-character-encodings) · [Node crypto comparison](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptotimingsafeequala-b)
2. Load the master for the configured target and the generation from the database. Derive the current selection key and verify the MAC over the received signing input. The server chooses the algorithm, key and generation independently of the token. A failed MAC returns the same generic terminal 422 for all tokens. Optional failure counters are described below.
3. Only after a valid MAC, strictly decode the UTF-8 JSON header and payload. Require the supported version, current key identifier and generation, valid bounded snapshot, and matching purpose, trip, provider and timestamps. Venue tokens have null trip scope. Start/pickup tokens name an existing address trip and its provider. The token is valid from issue until expiry (exclusive), for at most 30 minutes. Encode issue and expiry as integer Unix milliseconds. At signing set expiry from one reading of the injectable Node server clock. After receipt lookup and the trip lock, read that clock again inside keyed work and require `issuedAt <= now < expiresAt` and `0 < expiresAt - issuedAt <= 1_800_000`. Search makes no database write, so no database timestamp is involved. Within scope and lifetime, two independent keys may reuse a pickup for two passengers or a venue for two trips. Copy the verified snapshot atomically.
4. Within this verifier, malformed segments, wrong tag length, invalid MAC, decoding/schema errors (including authenticated malformed JSON), expiry and scope failures all raise terminal `422 LOCATION_SELECTION_INVALID`. Translate expected input/decoder failures at their boundary. Key availability has its own retryable path. An unrelated internal exception still follows the existing internal-error protocol. Also validate the envelope at issuance so the server detects a faulty encoder before offering that suggestion.

- **Dataset generation.** Migration 002 adds a single-row `dataset_generation` table holding a random UUID. The setup role writes it on fresh installation and replaces it inside the same guarded reset transaction as the TRUNCATE, seed and starter trip. The app role has SELECT only. Reset therefore touches no files, and there is no window in which the data has been reset but old tokens still verify. If the reset COMMIT outcome is unknown, whichever state is durable carries its own generation, and the app follows it. Rerunning the guarded reset is the existing recovery.
- **Derived key.** Derive 32 bytes with HKDF-SHA-256 from the master bytes, the database UUID’s 16 bytes in canonical order as salt, and the fixed UTF-8 info string `GroupRide/selection/v1`. Use the derived bytes as the HMAC key. Search captures the generation and applicable trip scope in one short consistent read before signing. New-key attachment reads the generation on its checked-out mutation client under the existing shared dataset lock. Cache a validated master per target, never a generation across transactions. Reset changes token validity in the same commit as the dataset replacement.
- **Fixture master secret.** Store a random master secret (at least 32 bytes) in server-only configuration. In fixture mode the server creates it at `.groupride-local/<demo-or-test>/fixture-signing.key` if missing. Create it lazily on the first fixture search or token verification at runtime, never at module import: `next build` evaluates route modules while collecting page data, so import-time creation could write a key in the build environment or fail the build. Use an owner-only directory and file (0700/0600). Publish a complete key without overwriting a concurrent winner: write a uniquely named temporary file, `fsync` it, then `link(temp, final)`. Each initializer unlinks its own temporary name after a successful link, after `EEXIST` (then reads the winner) and on any other error. Do not use `rename`, which overwrites, or write the final path directly with an exclusive flag, which lets a racing reader see a partial key. Later starts reuse it, and reset never rewrites it. Load the secret once per server process after it validates, and cache it for that process; deleting or editing the file affects the next process, not the running one. A clean checkout requires no copied secret. Demo and test targets have separate master files, and a test reset never touches the demo target.
- **Live master secret.** In live mode the operator supplies the master secret through server-only configuration. GroupRide never generates or rewrites it. Replace it only with the app stopped, after suspected exposure. Replacement invalidates outstanding tokens for new attachments, as a reset does. Individual early revocation would require server state and is outside the loopback pilot.
- **Detectable key failures are never terminal.** Treat a missing (in live mode), unreadable, wrong-permission or malformed master secret, or a failed generation read, as a retryable availability failure. Throw it as a `TransientFailure` (`503 SELECTION_KEY_UNAVAILABLE`) so the keyed helper writes no receipt and the same key can succeed after repair. Validate the secret’s encoding, length and permissions before caching it. Cache only successful loads so a repaired file can be read on the next attempt. Extend the typed error-code and transient-code unions for the new 503. Preserve the existing dataset guard and database error classifications outside the selection-key read. A structurally valid token awaiting an unavailable verification key remains retryable. Receipt replay still precedes key loading, so finalized operations replay even while the key is unavailable. Report key availability in capability status separately from zone readiness.
- **Loss or replacement invalidates tokens.** Format checks cannot tell a lost fixture secret from a first run: if the file disappears, the next process creates a new, valid secret, and tokens signed with the old one fail verification. A new-key attachment of such a token finalizes a terminal 422, as after a deliberate replacement; the organizer searches again. For v1, the key identifier is the unpadded base64url encoding of the first 16 bytes of HMAC-SHA-256 of the UTF-8 label `GroupRide/selection/kid/v1` under the master. After a failed MAC, a bounded, best-effort inspection of the header may increment one coarse counter for a claimed key-ID mismatch, claimed generation mismatch or other invalid token. These unauthenticated hints cannot establish the cause of failure. They never select a key, change a response/receipt, or include caller-supplied identifier values in logs or metric labels. A fixture initializer that creates a master while address trips exist can warn that earlier tokens may have been invalidated. Persisting a key fingerprint in PostgreSQL would let the server return 503 instead, but a stale fingerprint would then block new attachments until an operator intervened. That trade is not worth it for a single-organizer loopback pilot.

**Recovery.** For a keyed mutation, structurally validate the bounded request and fingerprint the exact opaque token string along with the normalized business fields. Do not decode and reserialize the token during normalization. The existing key lock and receipt lookup come before signature, expiry, provider admission and trip checks. On a new key, verify the token inside keyed work. Matching applied or failed receipts replay after token expiry, restart or master-secret replacement, because none of these deletes receipts. A committed guarded reset truncates receipts and changes the generation. Retrying an address **trip creation** with its old venue token now finalizes a new 422, assuming key availability and normal address admission. Retrying a **registration against the deleted trip** reaches the existing trip lookup first and finalizes a new 404 `NOT_FOUND`. A repeated identical retry replays that new outcome. A rolled-back reset preserves the original receipt, so its replay is independent of the token’s current expiry. This follows the released dataset lifetime and lock order. [Seeded data lifetime](ARCHITECTURE.md#seeded-data-lifetime) · [Trip service](../src/trips/service.ts) A different token on the same key conflicts even if its address looks identical. Keep the exact body/key in the one tab-wide pending slot until its own terminal receipt arrives. Only the unresolved selected token enters session storage. Receipts store a fingerprint and minimal outcome, never the raw token or address. If pending storage is lost, reconcile the dashboard before deliberately issuing a new operation. [Fingerprint](../src/contracts/index.ts) · [Receipt protocol](../src/trips/mutation.ts) · [Pending storage](../src/app/trips/pendingStore.ts)

## 4. Data model and upgrade

Use an additive numbered migration after `001_foundation.sql`. Leave that file and its recorded checksum intact. Using an immutable location snapshot on a trip-owned row avoids a mutable global address book and allows old plans to retain the precise entrance that was confirmed.

| Table | Proposed change and invariant |
|---|---|
| `dataset_generation` | One row holding the random generation UUID used to derive selection signing keys (section 3). Written by the setup role at fresh installation and replaced in every guarded reset transaction. The app role has SELECT only. Upgrading a W6 database inserts an initial generation. |
| `trips` | Add `location_mode` default `zone` and a nullable `venue_location` snapshot. An address trip requires a venue and its pinned provider namespace. Preserve the existing required `destination_label` as a short display label within its current limit; keep the full selected address separately. Venue and departure remain immutable for this release. |
| `drivers`, `ride_requests` | Allow nullable `zone_id`, add mode and a nullable location snapshot. Zone mode requires a valid zone and no address. Address mode requires a snapshot and no zone. Only address drivers have a required `max_detour_minutes`, enforced as NOT NULL and 0–120 by the CHECK itself: a CHECK passes when its expression is NULL and `NULL BETWEEN 0 AND 120` is NULL, so migration `003_address_driver_limit.sql` (which replaces 002's constraint without editing 002's recorded checksum) adds the explicit `IS NOT NULL` test and validates existing rows. Add `UNIQUE (id, location_mode)` on trips. Reference it from each child’s `(trip_id, location_mode)` to enforce agreement. |
| `match_previews` | Store tagged cost unit and immutable routing evidence for address mode, including policy revision, adapter/profile, observation interval, participant-to-location mapping by internal IDs, directed leg durations/no-route flags and thresholds. Use an internal versioned JSONB structure with IDs for starts, pickups and venue, ordered leg endpoints, seconds or confirmed no-route, the source of each leg, its original provider observation timestamp when applicable, and the canonical routing-policy revision. Persist the compact public summary (unit, provider, routing policy, observation range, reused/fetched/local counts) in its own small column, separate from the private leg data. Reading one field out of a large JSONB value still decompresses the whole value, so dashboard and stored-hit queries must not select the evidence column. Validate the full evidence (coverage of legs needed by the current solve and the separate retained-leg bounds in section 5) on publication, on reuse as a prior preview, and at commit. Display reads, meaning dashboard and stored preview hits, never load the evidence column. They validate the public results and the summary column against the current roster IDs and unit. A stored preview hit is looked up by the current policy, so it validates against that policy. A committed dashboard validates against the policy recorded with its committed preview and the trip's `algorithm_version`, which must be one this build can still decode. A deployment that supersedes the policy then rejects new commits of old previews (`ALGORITHM_CHANGED`) but never makes a saved plan unreadable. Saved checkpoint A plans remain displayable with their original untagged summary. Remove an evidence-schema decoder only after migrating or retiring the trips that still reference it. Corrupt evidence behind a valid display row is caught at commit, which fails safely as an internal error and keeps the prior plan, or at reuse, which falls back to a cold fetch (section 5). A same-version hit can still serve a valid public result and summary while the private evidence is corrupt. A new-key commit then fails internally. An effective roster change creates a new preview key, allowing a cold rebuild under the recovery rule in section 5. Corruption is a server defect, so this recovery need not be convenient, only available without a reset. No raw provider payload or address text is needed here. Zone previews retain their existing key and result shape. |
| `assignments`, `mutation_receipts` | Keep same-trip FKs, unique passenger assignment, integer `pickup_cost`, saved version, and existing receipt protocol. Interpret a saved cost with its trip mode and referenced preview. Store only IDs, outcome and necessary result fields in new receipts. Exact addresses belong to the scoped roster and venue. |

Address trips accept driver `{ baseVersion, details: { name, seatCapacity, maxDetourMinutes, startSelectionToken? } }` and passenger `{ baseVersion, details: { name, pickupSelectionToken? } }` on the existing participant PATCH routes. Omitting the selection token retains the stored address. When present, a replacement token must match the participant role, trip and provider. The service verifies it on the mutation client under the trip lock. A changed registration invalidates the plan and prevents a stale preview from being saved.

Invitation pickup search uses `POST /api/guest/search`, with the invitation ID and search payload in the JSON body. The lookup uses the invitation ID to load the trip’s mode and venue bias. The issued token binds to the invitation ID, which guest registration verifies in place of the organizer trip ID. This keeps the organizer ID out of guest selection tokens and prevents their use in organizer registration or on another invite.

Canonical snapshot fields are internal location ID (the selection UUID), provider namespace and reference if available, country code, structured address, display label, latitude, longitude, precision, source attribution and token issue time. Record attachment time on the business row when selected. Record explicit longitude/latitude order at the adapter boundary. Validate finite coordinate ranges, required fields, purpose and text sizes before storage. Copy only allowlisted fields. Route evidence uses immutable location IDs. Request identity uses the full signed token as described in section 3.

Existing rows default to zone mode with empty new fields. Old driver/request inserts must still work with their existing defaults. Preserve cached zone previews, receipt fingerprints, pending browser requests and plan metadata. Extend each strict request schema as a union. In the contracts and trip service, branch before zone-specific ID validation. Preserve the byte-for-byte normalized zone body and fingerprint. Check a new roster write’s form against the locked trip inside keyed work. A mismatch produces a receipted 422 `LOCATION_MODE_MISMATCH`. [Contracts](../src/contracts/index.ts) · [Trip service](../src/trips/service.ts)

Scope the legacy zone fixture guard to its existing contract during the migration; keep the offline dataset lock/reset protocol. The existing guarded TRUNCATE covers attached snapshots and leg evidence on the trip, roster and preview tables. Stateless search adds no selection table, purge job or DELETE grant. Test both fresh installation and upgrade over retained data. Roll out schema and dual-mode readers before enabling address writes. To disable address intake, stop new searches and new address trips while allowing existing address dashboards, stored commits and receipt replay. Rolling back to zone-only binaries requires retiring or migrating address trips first.

## 5. Driving estimates and matching

For each active positive-seat driver start D, active passenger pickup P and trip venue V, obtain directed car travel times D→P, P→V and D→V. Normalize to seconds; retain finite durations at provider precision during calculation and round the **final difference** to the nearest whole second, with half-seconds rounded up. Define the score as the nonnegative extra time. Clamp a negative estimated difference to zero and count it in telemetry for profile-quality review. These independently estimated legs can disagree slightly. No-route and unknown durations must never become zero-cost edges.

```text
extraSeconds = max(0, round(seconds(D,P) + seconds(P,V) - seconds(D,V)))
eligible    = all three legs routable and extraSeconds <= maxDetourMinutes * 60
```

Only positive-seat active drivers generate current pickup demand. A zero-seat active driver can later regain capacity. Preserve previously observed legs for that driver as specified below. Include active passengers with no eligible edges in the unassigned list. A zero-minute limit permits a genuine on-the-way pickup. A confirmed no-route on D→V excludes that driver's edges; a no-route on P→V excludes that pickup's edges. Empty demand or supply yields the ordinary empty plan without a provider call. The 120-minute proposed maximum bounds an eligible edge to 7,200 seconds, within the 10,000 integer cap enforced by input validation, stored-result validation, feasibility checks and the assignment column. Even 50 such assignments sum to only 360,000 seconds. For unassigned passengers, derive aggregate explanations from the eligible edges and active capacity. Show whether there are no available drivers, no eligible pickups within the limits, or eligible drivers whose seats were allocated. Keep detailed provider diagnostics out of the public response.

Introduce a trip-service projection for address rosters beside the [zone projection](../src/matching/project.ts). It takes frozen durations and thresholds as inputs and returns the same `MatchInput`. GroupRide supplies these edges to the existing exact and greedy algorithms and retains their validated results. The primary objective remains maximum passenger coverage; among those plans the exact matcher minimizes summed individual detour seconds. The UI labels this “sum of estimated individual pickup detours,” displays the estimate time and threshold, and rounds only for presentation. It cannot infer a driver's combined route duration from the sum.

**Routing policy.** For the proposed Geoapify car profile, explicitly send the following fields on every matrix request. The explicit `max_speed` of 140 km/h pins Geoapify’s documented car default within its supported range of 10–252 km/h. Omit the optional `avoid` property and record its absence in the routing-policy identifier. It describes the estimate and is independent of each driver's detour limit. Assert the actual outbound JSON in adapter tests. [Route Matrix parameters](https://apidocs.geoapify.com/docs/route-matrix/)

```json
{"mode":"drive","traffic":"free_flow","type":"balanced","units":"metric","max_speed":140}
```

Include the provider namespace, endpoint/API revision, canonical profile fields and adapter interpretation of direction, units and no-route in the routing-policy identifier. A change to any of these starts a new duration history. The preview identifier additionally versions the solver, evidence schema, rounding and eligibility rules. A fixture policy includes its catalog/matrix revision. A static profile fixes how GroupRide interprets observations. The upstream road graph can still change between calls.

**Trip-local leg reuse.** In the same read snapshot as the roster, select the most recent compatible published preview for this trip and routing policy. Choose the highest base version at or below the captured version, preferring the current algorithm at that version and breaking any remaining tie by preview UUID. Only supported evidence schemas are candidates. Persist the routing-policy ID separately from the composite preview ID for this lookup. Validate the candidate evidence and its original endpoint identities before reuse. If the **stored evidence** fails validation, count the invariant failure once for this preview attempt and discard the entire candidate. Start with zero reused legs, skip older rows and in-flight handoffs for this attempt, and rebuild using the ordinary cold path. Resolve identical endpoints locally and fetch all required nonlocal legs through the normal admission, quota and deadline checks. If no provider cells are needed, an empty or local-only plan can still publish offline. Otherwise a routing outage leaves this attempt without a new row. Database read failures keep their normal error classification. A malformed fresh matrix fails the attempt and cannot trigger another cold fallback. If no compatible prior preview exists, follow the ordinary first-preview path.

Keep two sets of directed (from location UUID, to location UUID) pairs:

- **Required for this solve.** With at least one positive-seat active driver and one active pickup, require each such driver→pickup, driver→venue and pickup→venue leg. With no supply or demand the required set is empty.
- **Eligible for retention.** Include driver→pickup, driver→venue and pickup→venue pairs for *all* active drivers and pickups, including zero-seat drivers, and the immutable venue. Retain an existing pair while any active participant still references the relevant endpoint in that role. Removing the last reference after cancellation or withdrawal drops that leg from the next preview. Historical previews remain immutable.

Copy prior evidence intersecting the retention set, including confirmed no-route and original timestamps. Fill only required pairs missing from that copy. Never fetch just to fill a dormant driver's row. When a new pickup registers while X has zero seats, X→new pickup can remain absent until X regains capacity. Validate that every required pair is resolved, every stored pair is allowed and unique, and every observation is well formed. Only the required pairs enter the address projection and commit feasibility check. Store the retained copy plus the newly resolved pairs, including on empty-plan previews. This preserves evidence across successive zero-seat versions. The existing service permits increasing an active driver’s capacity from zero. [Capacity edit](../src/trips/service.ts)

**Identical endpoints.** Compare the validated numeric longitude/latitude pairs for exact equality, including across distinct location UUIDs. For equal coordinates, resolve the leg locally to zero seconds with source `identical_endpoint` and a null provider observation time. Keep the ordered IDs for logical projection and store the observation once per directed coordinate pair. Close coordinates still require routing. A local zero establishes only that leg. If another leg is unreachable, the pairing remains ineligible. Version this rule in the routing policy. Exclude local-zero cells from upstream rectangles, splitting a rectangle when necessary.

Group remaining missing pairs by identical target sets and request venue legs separately. On zero missing provider legs, publish even during an outage. If a required provider leg is missing and routing fails, leave the version without a new preview. Timestamp fresh cells at batch response time. The internal observation range and reused/fetched/local counts describe only legs needed for this solve. Exclude dormant legs and local zeros from the provider observation range (null when there are no provider observations). A deliberate policy revision starts a new duration history.

**Request budget.** With 20 distinct active starts, 50 distinct pickups and one venue, a cold preview needs at most 1,000 driver-to-pickup cells plus 70 venue legs. Deduplicate equal coordinates within batches and expand the resulting cells back to their ordered location IDs. Keep an ordered index map for each source/target batch and validate every expected cell before publishing. Geoapify documents a limit of 1,000 cells per synchronous request. Where the account permits, request one 20×50 matrix plus a 70×1 venue matrix. Four 10×25 matrices plus the venue matrix are a fallback if the larger request is impractical. [Route Matrix limits and credit formula](https://apidocs.geoapify.com/docs/route-matrix/)

| Live example, all coordinates distinct | Directed cells | Base matrix credits before autocomplete, retries and distance surcharges |
|---|---:|---:|
| 1 driver, 1 passenger, 1 venue | 3 | 3 |
| 20 drivers, 50 passengers, 1 venue, two rectangular requests | 1,070 | 500 + 70 = 570 |
| Same maximum roster, five smaller requests | 1,070 | 4 × 250 + 70 = 1,070 |
| Same-policy cancellation, capacity cut or withdrawal after a covering preview | 0 new | 0 |
| Add the 20th driver to 50 existing pickups, all prior legs covered | 50 driver→pickup + 1 driver→venue | 51 |
| Add the 50th pickup to 20 existing drivers, all prior legs covered | 20 driver→pickup + 1 pickup→venue | 21 |

Geoapify charges a base of `max(sources, targets) × min(sources, targets, 10)` per synchronous request and adds a surcharge for each full 500 km of returned distance per cell. Even at 570 base credits, six cold maximum-size previews exceed the advertised free daily allowance before searches. A small local demo and a repeated scale benchmark therefore have very different resource needs. [Matrix pricing](https://apidocs.geoapify.com/docs/route-matrix/) · [Account plans](https://www.geoapify.com/pricing/)

**Live provider admission.** A shared process-local limiter allows five Geoapify dispatches in each rolling second. An upstream HTTP 429 blocks further autocomplete and matrix requests for the valid Retry-After interval, with a one-second minimum. Missing or invalid guidance pauses both for 15 minutes. A shorter concurrent reply cannot shorten the pause. Search returns `503 ADDRESS_QUOTA` and preview returns `503 ROUTING_QUOTA` with a retry interval and a message to try later. The browser suppresses further autocomplete in the tab during the advertised pause and sends no automatic retry at expiry. Saved plans and previews that need no new provider data remain available. This cooldown reacts to provider responses and does not calculate or enforce the account’s daily credit budget.

Run live mode as a single server process with one upstream preview workload per trip. The permit carries the server-observed base version, a unique holder identity and an abort signal. A same-version competitor that also needs upstream routing gets retryable 429 `PREVIEW_BUSY` while a routing holder is active. A covered peer follows the same-version publication rules in section 13.6. An older request observing a newer holder gets 409 `STALE_VERSION`. A request with a strictly newer authoritative roster version signals the old holder to stop dispatching and abandon publication. If the newcomer needs routing, wait for the old holder's upstream calls to settle within the newcomer’s original deadline, then compete for the permit and recheck the current trip version and cache. Legs are keyed by (routing policy, from location UUID, to location UUID), and those never change for a trip. The old holder therefore hands its settled, validated cells to the newcomer through the in-process permit, including confirmed no-route results and their observation times, together with the trip and routing policy they belong to. Unless section 5 requires a cold rebuild after corrupt evidence, the newcomer accepts them only for the same trip and policy, then intersects them with its own retention set. A cell for an endpoint no active participant references at the newcomer's version (for example a driver canceled in between) is discarded, as is any cell outside the retained roles. Merge without replacing an observation the newcomer already holds from retained evidence. Then fetch only the required pairs still missing. This avoids paying twice for legs already bought (up to 570 credits for a cold maximum-size preview). Handed-off cells are still in memory only; if the newcomer also fails to publish, they are lost. A request with all required legs covered (including an empty required set) can publish immediately when superseding an older holder. In that case, it snapshots the cells already settled for the same policy, merges eligible dormant legs under the same retention and precedence rules, and leaves outstanding batches to the older holder. Keep the eligible snapshot available to other publishers of the same version until publication completes. Each publisher releases its reference on exit. The last reference frees the snapshot, and releasing an older version cannot remove a newer handoff. Old-holder cleanup releases only its own permit, and the under-lock version check still protects against a late provider success. Aborting cannot refund upstream calls already sent. Shared multi-process admission is a separate deployment prerequisite.

## 6. Preview publication, commit and failure handling

1. **Read and choose the policy.** In `publishPreviewInner`, derive the expected identifier from the stored trip mode and provider in the existing consistent transaction. For zones it is the current `ALGORITHM_VERSION`. For addresses it identifies the solver, evidence schema and provider/profile/cost-policy revision, including rounding and eligibility. Use it for **both** calls to `findPreviewByKey`. On a miss, `readZoneRoster` uses zone IDs and `listZoneCosts` for zone trips. Address rosters capture authoritative IDs, capacities, thresholds, frozen locations and venue at one base version. A validated stored hit returns the persisted preview and attribution immediately. On a hit at a newer authoritative version, signal any older live holder before returning. [Preview service](../src/trips/preview.ts)
2. **Compute a new quote.** Capture compatible prior evidence during the read above and release the client. Apply section 5’s directed-leg reuse and admission rules. Fetch missing rectangles outside all database transactions, with one Geoapify batch in flight per admitted preview. Project the address roster into eligible edges and run the shared-stop matcher. Finish within the shared deadline below.
3. **Publish the winner.** Reacquire the existing dataset and trip locks in a short write transaction. Recheck the captured version and expected policy before insert. A changed roster produces `409 STALE_VERSION` with no stale row. Drain old application instances on a policy upgrade. Persist the chosen composite address identifier rather than copying the solver-only `computation.algorithmVersion`. Store costs, evidence and both results atomically with no trip-version bump. The automatic preview's unique (trip, base version, algorithm, empty selection key) plus the under-lock second lookup chooses the winner. Every successful caller returns the winner’s public DTO through a mode-aware `toResponse`. At 1,070 legs, even 100 bytes per leg is about 107 KB per preview before database overhead. Keep retained legs and endpoint mappings server-side. Preview and dashboard queries serialize only their public allowlisted fields, including results, cost units and attribution. The dashboard and stored preview hits read the separate summary column described in section 4 and never select the evidence column. Leg reuse, plan edits, and commit load the private evidence. A caller rejected by live admission can retry against the winning row.
4. **Commit the reviewed plan.** In `commitPreview`, replay a matching receipt first. For a fresh key, lock key → trip → children, fetch the preview by trip and ID, and compare `preview.algorithm_version` with the mode-specific expected identifier instead of the single `ALGORITHM_VERSION`. Keep the base-version check. Use `readPlanInput` to rebuild the projected input for the trip's mode. An address commit checks evidence tag, unit, provider/policy, exact roster/location/threshold mapping, required coverage, and the allowed bounds on extra retained legs. Rebuild eligible edges from only the current required durations, check feasibility and charges for the reviewed plan and copy the assignments. Write that validated identifier into `commitPlan.algorithmVersion` and label address costs in the response. A zone-only decode must never accept address evidence. An unknown/superseded policy produces 409 `ALGORITHM_CHANGED`. Corrupt server evidence is an internal failure and must leave the prior plan intact. Commit needs neither a provider call nor another solve. [Commit service](../src/trips/commit.ts) · [Mutation protocol](../src/trips/mutation.ts)
5. **Invalidate and recover.** First successful publication freezes estimates for that version/policy. An effective roster change increments the version and invalidates the full plan. A newer policy supersedes uncommitted previews while prior receipts and saved plans retain their historical meaning. A user-driven traffic refresh would require its own versioned input.

**Manual assignment edits.** The [edit protocol](ARCHITECTURE.md#manual-assignment-edits) uses the current uncommitted preview's frozen quote. It checks the same evidence and projected eligibility as commit, including each driver's per-pair detour limit, then groups charges once per driver and exact pickup coordinate. It stores the frozen evidence and summary with the new immutable plan. Reopening a saved arrangement uses its frozen quote when the algorithm matches. For a superseded algorithm, normal publishing obtains current evidence at the expected version. Reopening uses that evidence to price the saved pairs and rejects any pair that has become ineligible. Ordinary quote reuse selects automatic previews. Edits use stored quotes and require no provider requests.

Participant toggles filter the projected edges and solver stop membership while keeping the full frozen quote. The exact matcher optimizes the included roster, and published charges use the trip's canonical stop IDs even when the first registered passenger at a shared stop is excluded. Both excluding and including participants reuse the stored quote.

**Ten-second preview deadline.** Start one absolute monotonic deadline on entry. The existing transaction helper sets 2 s lock and 5 s statement timeouts and calls `pool.connect()` before either one applies. Extend `withTransaction` with an optional deadline for preview reads, admission rechecks and publication. Existing callers keep their defaults. Bound pool acquisition by remaining time and release any client delivered after cancellation. Before each blocking statement, including the trip lock and publication, recompute remaining milliseconds and apply transaction-local lock/statement timeouts capped at the smaller of their existing limits and that remainder. An expired or sub-millisecond remainder fails before issuing SQL (PostgreSQL interprets zero as unlimited). A timeout set once at BEGIN would restart its allowance on each statement. [Transaction helper](../src/db/transaction.ts)

Carry the same deadline through admission, upstream sends and body reads, solver entry/exit, and COMMIT. Reserve time for publication. Use an independent abort timer for stalled network or database I/O. On expiry stop dispatch, cancel outstanding operations and either roll back a known-open transaction or discard an uncertain client. A Promise race alone must never leave a client running work that can later be returned to the pool. If a publication COMMIT acknowledgment is lost at the boundary, report a retryable unavailable result and let the unique preview key resolve the next attempt. Do not claim the row was rolled back. Expiry bounds the caller's wait while connection disposal may finish separately.

**Browser during a slow preview.** On each new preview, advance the request generation, clear the previous saveable preview and enter a distinct loading state (“Estimating pickup times…”). Disable duplicate Preview and Save. Keep the unkeyed preview outside the persisted mutation slot. On roster change, navigation or cancellation, invalidate the generation and abort the browser request. Give the server deadline a small response grace period (proposed browser timeout 12 seconds). Only the current trip and generation can accept success, show an error or clear the loading state. Even a superseded reply for the same trip can raise the monotonic version floor and invalidate a stale plan. On timeout, show Retry and keep Save unavailable until a current preview is accepted. A retry can return an already published winner. [Dashboard reducer](../src/app/trips/reducer.ts)

| Situation | Observable behavior |
|---|---|
| Unresolved address, unsupported country, expired suggestion | Require a new selection in the affected field. A late search result cannot override a newer selection or resolve a pending mutation. |
| Per-cell confirmed no route | Exclude only dependent pairs. A complete matrix can legitimately lead to zero matches. |
| Incomplete matrix, provider timeout, bad credentials, throttling or quota exhaustion | Do not publish a partial preview. Return 503 with a routing-specific code (for example `ROUTING_UNAVAILABLE` or `ROUTING_QUOTA`), a request ID and a retry hint when known. Local per-trip contention returns retryable 429 `PREVIEW_BUSY` before any matrix call. Availability errors on this unkeyed operation carry no terminal mutation receipt. Apply backoff for throttling; represent disabled credentials as configuration failure with no automatic retry storm. Dashboard and stored-plan reads continue. |
| Shared-stop proof unavailable within the worker budget | Return `503 MATCHING_UNAVAILABLE` without publishing a partial plan. The organizer can retry. |
| Unknown database commit outcome | Preserve same-key recovery and connection disposal. A successful durable commit returns its original receipt on retry regardless of subsequent routing availability. |
| Older preview or GET arrives after the roster changes | Apply the existing reducer version floor and preview generation guards to both estimate metadata and assignments; clear them together. |

## 7. Privacy and operations

The [trip expiry policy](ARCHITECTURE.md#trip-expiry) covers address snapshots, location history, previews and their routing evidence. Remembered guest pickups follow their separately opted-in retention period.

Search discloses the typed query and optional venue bias to the live provider. Routing sends the selected driver start, passenger pickup and venue coordinates and car-profile parameters to Geoapify. Keep participant names, app IDs and contact details local. Show this disclosure before live search and give attribution at suggestions, previews and saved estimates, including the required OpenStreetMap contributor credit, Geoapify credit on the free plan and other applicable upstream credits. When a source repeats a built-in credit, display its canonical linked copy once. Suppress full upstream URLs, addresses, coordinates, provider keys, autocomplete responses and pending bodies in logs, traces and analytics. Use public places for live demonstrations. Record aggregate timings and credits with the date and plan. [Provider terms](https://www.geoapify.com/terms-and-conditions/)

Bind the local pilot to `127.0.0.1`. Organizer requests require protocol 2, the configured destination host and the [applicable identity](#144-http-and-authorization-matrix). Organizer writes also require a matching Origin. For routes using the generic guard, `GROUPRIDE_TRUSTED_ORIGINS` replaces the default loopback list. Check the destination Host independently of Origin, including before reading or draining test telemetry. A same-origin GET may omit Origin. Reject cross-site Fetch Metadata and mismatched, opaque or malformed origins before issuing a token, replaying a receipt or contacting a provider. The generic trusted-origin list cannot override the auth origin or enable proxy deployment. Guest and telemetry endpoints retain their own host, origin and Fetch Metadata guards. Signed selections bind a location to its purpose and trip. Exclude them from logs, screenshots and analytics. Expiry removes trip data through the application sweeper. Remembered pickups have a separate lifetime. See [operating limits](#operating-limits-and-rollout) before any shared deployment.

Report zone readiness and live-provider availability independently. Distinguish fixture, live, and stored estimates in the UI. Track search latency, confirmation failures, batch/cell and request counts, estimated base credits, reused and fetched cells, quota responses, provider time, solver time, stale publishes, cache hits and end-to-end p95. Preserve the zone P-01 baseline. Record cached, cold fixture and cold live measurements separately. If a demo venue loses Internet access, show a saved live plan, or open a separately labelled fixture trip for the interactive demonstration. Roster reductions can produce a new preview offline whenever prior observations cover the remaining legs.

## 8. Independent example and delivery gates

Use a fictional minute-based fixture for arithmetic, with one seat per driver and a 15-minute limit. Direct times to the venue are 20 for D1 and 24 for D2. From P1 and P2 to the venue they are 10 and 12 respectively.

| Driver | To P1 | To P2 | Detour via P1 | Detour via P2 |
|---|---:|---:|---:|---:|
| D1 | 15 | 10 | 15 + 10 − 20 = 5 | 10 + 12 − 20 = 2 |
| D2 | 15 | 20 | 15 + 10 − 24 = 1 | 20 + 12 − 24 = 8 |

Both pairings seat two. D1→P2 and D2→P1 cost 3 minutes together; the alternative costs 13. The expected saved total is **180 seconds**, with the two named assignments intact after reload. This expectation comes directly from the input times.

### A fixture that distinguishes greedy, direction and the detour limit

Use seconds throughout. D1 and D2 each have one seat, a 900-second limit, and 1,200 seconds of direct driving to V. Both pickups take 600 seconds to reach V. P1’s canonical UUID sorts before P2’s, as in the existing greedy baseline. The table supplies **independent raw times** in both directions. Load them into the fixture adapter keyed by ordered endpoints.

| Pair | D→P seconds | P→D seconds | Expected forward detour | Eligible |
|---|---:|---:|---:|---|
| D1, P1 | 660 | 660 | 60 | yes |
| D1, P2 | 1,500 | 1,550 | 900 | yes, exactly at limit |
| D2, P1 | 720 | 1,600 | 120 | yes |
| D2, P2 | 1,501 | 720 | 901 | no, one second over |

Greedy seats P1 with D1 for **one match, 60 seconds**, leaving P2 unassigned. The exact matcher seats P1 with D2 and P2 with D1 for **two matches, 1,020 seconds**. Higher coverage wins even though the sum is larger. If an adapter requests P→D, it instead admits D1/P1 and D2/P2 at 60 and 120 seconds and falsely reports two matches for **180 seconds**. Assert each directional edge, the excluded pair, named assignments, unassigned IDs, counts and total seconds through publication, with the exact plan surviving commit/reload. Swapping D→P rows/columns or direct-to-venue values is also detectable with the first fixture.

### Delivery and acceptance

The L-series applies to the proposed address extension. W6’s 38 baseline IDs keep their original meaning. At checkpoint closeout, record each L-ID’s test or interaction, revision, expected and observed outcome, and evidence link. The workplan tracks checkpoint ownership and status. [Checkpoint rows](../WORKPLAN.md#next-product-milestone--searchable-us-pickups)

| ID | Gate | Acceptance observation |
|---|---|---|
| L-01 | A | Start fixture mode from a clean checkout and fresh database with no signing file or provider key. Concurrent initialization produces one complete owner-only master secret per target: racing creators all read the same winner, no reader observes a partial key, and no temporary files remain after success, `EEXIST` or an injected error. `next build` creates no key file. Restart preserves a token. Guarded test reset changes only the test generation and rewrites no key file: an old test venue token then gets 422, while a demo token still works. Inject a failure after TRUNCATE and before COMMIT: the old data, generation, receipts and tokens all survive, and a same-key retry of a pre-reset creation replays its original 201. After a committed reset, the creation retry finalizes a new 422, and a pre-reset registration retry on a deleted trip finalizes a new 404. Retry each again and verify its new receipt replays. Inject a lost COMMIT acknowledgement: after reconnecting, the durable generation and data agree, and the retry behaves as in whichever of those two cases is durable. Delete the fixture secret between processes: the next process creates a new secret, a fresh-key attachment with a pre-deletion token gets 422 with an advisory key-ID mismatch counter, and the warning is logged when address trips exist. |
| L-02 | A | Install fresh and upgrade a W6 database with a saved zone plan, preview, applied/failed receipts and pending zone payload. Verify zone reads, byte-identical request fingerprints and same-key replay. Run the existing zone suites on the candidate. |
| L-03 | A | With outbound geospatial traffic blocked, use keyboard search to confirm a venue, driver start and pickup through preview, save and reload. Check ambiguous/empty results, editing and superseded responses, fixture labels, correct cost units and zero suggestion writes. |
| L-04 | A | Exercise purpose/trip/mode, reuse, expiry and lifetime caps. Verify the outcome matrix below, including replay after expiry, restart and master replacement while receipts exist. Test a bounded token with a mismatching key-ID hint and confirm the hint changes no public behavior. Inspect durable receipts and business-row counts alongside HTTP results. Test each rejection header independently, including a different port on the same host and cross-site metadata paired with a matching Origin. Check 403 before receipt lookup or business effects, and zero provider dispatches for rejected search/preview. A same-origin browser request and a headerless loopback client both proceed. |
| L-05 | B | Run both hand fixtures through the real projection, preview and commit. Verify named results and saved costs, direction, coverage before cost, the inclusive 900-second threshold and exclusion at 901. |
| L-06 | B | Run the seeded independent projection and exhaustive-oracle comparison below. Retain seed range, inputs for failures, and discrepancies for both edge sets and optimal objectives. |
| L-07 | B | For fixed raw fixture times and identical roster IDs, compare a forced cold preview with a reused preview after edits. Require identical required leg values, eligible edges, optimal and greedy results, including unassigned IDs. Compare timestamps and call counts separately. |
| L-08 | B | Publish with X at two seats at v3, zero at v4 and two at v5, including a run where X is the only driver. Disable routing after v3. v4 makes no assignments to X and retains its observed legs. v5 restores the cold-equivalent plan with zero new upstream cells and original observation times. |
| L-09 | B | While X is at zero seats, add a new distinct pickup and confirm no request for X’s dormant row. On restoration fetch only missing required legs. With routing unavailable a genuinely missing leg prevents publication. Cancellation/withdrawal prunes unused endpoints while a shared active token keeps its legs. Check 0/51/21 incremental cells on the distinct-coordinate examples in section 5. |
| L-10 | B | Exercise equal coordinates under different IDs, nearly equal coordinates, a usable zero-cost edge, no-route on each leg type, empty demand, exhausted seats, negative differences and final rounding. Equal endpoints add zero upstream cells. A separate unreachable leg still excludes the pair. |
| L-11 | B | Reject missing required cells, reversed or duplicate keys, wrong policy/trip, unexpected retained endpoints and malformed durations. A policy change refetches required provider cells. A malformed reuse candidate falls back to a cold fetch, reuses none of its legs and never reaches the projector. Covered rematches, current stored hits, commit and receipt replay work with routing disabled. |
| L-12 | B | Inspect serialized preview (cold and hit), commit and dashboard responses for a maximum roster. Assert their allowlisted shapes, summary counts/range, and absence of raw cells, endpoint mappings and hidden dormant evidence. Read the DB independently to verify the evidence is present there. After a policy upgrade, reload a committed old-policy plan with its stored summary and verify its results still display; a fresh-key commit of a superseded uncommitted preview returns ALGORITHM_CHANGED. Capture the SQL issued by dashboard and stored-hit reads and assert neither selects the evidence column. Corrupt only the evidence of a stored preview: the hit still displays, and commit fails as an internal error with the prior plan intact. After an effective roster change, the next preview skips the corrupt candidate, increments the invariant-failure counter and fetches every required leg cold. Use separate runs beginning with the same corrupt candidate. With routing disabled and a required nonlocal leg, assert no new row, a routing-unavailable response and a readable dashboard. With only local or zero required legs, assert successful publication and zero upstream calls. |
| L-13 | C | Against a loopback stub, assert explicit profile fields, absent `avoid`, source/target indices and ignored snaps. Exercise 401/403, 429, missing credentials, malformed cells, transport errors and stalled bodies. No partial preview is published. |
| L-14 | C | Deterministically pause upstream work. Same-version misses admit one workload and return busy to a peer. A newer roster version aborts the old holder, publishes once, and rejects any late stale publication. With a counting stub, the newcomer requests zero upstream cells that the old holder already settled, and a handoff for a different trip or policy is refused. Cancel driver X while the old holder is fetching X→P, X→V and P→V, with Y now active: the newcomer reuses only P→V, discards both X cells, and the published evidence contains no X endpoint. Verify no overlapping local upstream workloads, permit cleanup on timeout, and a stored hit on retry. |
| L-15 | C | Race fixture publishers with differing observations and verify both return the same immutable winner. Pause a fetch across a roster edit and verify 409 with no stale preview row. |
| L-16 | C | Consume the deadline during routing, then block pool acquisition or publication on real PostgreSQL. Verify bounded response, safe client disposal/reuse, and retry after an uncertain publication COMMIT without duplicate effects. |
| L-17 | C | Deliver stale success, error and completion to the browser after a newer request or roster change. Verify the version floor, pending/Retry/Save states and recovery. Measure competing-trip responsiveness with a 20-driver/50-passenger fixture on loopback. |
| L-18 | D | Use the recorded ISSUE-045 retention decision for both APIs. Before live queries, verify the attribution displays with fixtures and confirm the owner’s free/no-card project, server key and available credit budget for the run. |
| L-19 | D | Demonstrate the West Campus apartment scenario below and a second U.S. region, starting with one driver and one pickup. Record observed precision, attribution, latency and dashboard credits. Disconnect after a covering preview and verify a reduction/rematch, commit, replay and reload. Get an explicit quota budget for any larger live run. |

### Austin live demo: West Campus apartments to one event

Model an organizer taking a group from apartments near UT Austin to a shared event. The organizer chooses the venue. One example is the Long Center, 701 W Riverside Dr, Austin, TX 78704. Use fictional drivers and passengers and the buildings’ published street addresses. Confirm the meeting point on the street-facing side during the rehearsal. [Long Center directions](https://thelongcenter.org/directions-parking/)

| Example search | Published building address |
|---|---|
| 2400 Nueces Apartments | 2400 Nueces St, Austin, TX 78705. [UT Housing](https://housing.utexas.edu/housing/2400-nueces-apartments/2400-nueces) |
| The Castilian | 2323 San Antonio St, Austin, TX 78705. [Property operator directory](https://www.americancampus.com/community-listing) |
| The Callaway House Austin | 505 W 22nd St, Austin, TX 78705. [Property operator directory](https://www.americancampus.com/community-listing) |

For L-19, start with one driver at 2400 Nueces and one pickup at Callaway House. For the group demonstration, add a second driver starting at The Castilian and two more passengers, one at each driver's building. Give the drivers two seats and one seat respectively. Preview and save the assignments, then remove one offered seat and rematch. The organizer can see who still has a ride and who needs another seat. Use observed road estimates for the demonstration; the deterministic fixtures establish the expected solver answers. Building-level searches and the live run are part of milestone D after the L-18 account and quota checks.

**Token outcomes for L-04.** Use the same canonical key and body on each retry, with a fresh key for each independent case.

| Starting condition | Expected observation |
|---|---|
| Invalid outer JSON, field type or HTTP body over 16 KiB | Existing 400 with no receipt. |
| Admitted create or registration on an existing trip with a token over 4 KiB, invalid framing/encoding, short tag or wrong MAC | Terminal 422 and one failure receipt. Identical retry replays it with no business write. |
| Controlled clock with an otherwise valid token and available keys | On fresh keys at expiry minus one millisecond and exactly at expiry, observe success then terminal 422. Retry the first successful key after expiry and verify receipt replay. |
| Valid MAC over a deliberately malformed JSON payload or unsupported header version | The test signer supplies these bytes. The verifier returns the same receipted 422 without leaking a parser exception. |
| Unexpired token issued under a good master; a new process first loads an unreadable or malformed file | Matching prior receipts still replay. An unused key yields 503 with no receipt. Restore the original master before expiry and retry in that process: the same body/key succeeds once. Also verify that changing a file after a successful load leaves the warm process using its cached master. |
| Current-generation read temporarily unavailable after the dataset guard passes | Prior receipts still replay; an operation needing verification gets 503 without a receipt and succeeds once on retry after repair. |

**Independent projection check (L-06 and L-07).** Use at least 100 fixed, reproducible seeds within the existing oracle’s bound of four drivers and seven passengers. Generate raw directed durations and explicit no-route cells, independent reverse-direction values, capacities (including zero), participant activity, thresholds, shared locations and ties. A test-only reference function indexes those raw legs by endpoint, applies the identical-coordinate rule and calculates the clamped, rounded detour and eligibility directly. It may use matching domain types, but must not call the production projector, batch decoder, evidence merger, detour helper or either matcher to build expected edges.

Compare the complete independently expected eligible edge map to the production projection, including absent edges. Feed the **reference** input to the existing exhaustive oracle and the **production** input to the exact matcher. Compare matched count and total cost so equal-optimum tie choices remain valid. For cold-versus-reused runs on a deterministic fixture, compare both algorithms’ full results using the same IDs and ordering. Run both through the production path in isolated histories so the ordinary preview hit cannot satisfy the cold control. Include seed, raw legs, edit sequence and differing edges in failure output. [Exhaustive oracle](../tests/matching/oracle.ts)

**Deferred alternatives.** A multi-stop route for each driver/passenger pair would change the travel model and the number of calls. The matrix reference describes discounted batch pricing. An asynchronous job and polling would change the interactive preview contract and require a separate end-to-end check. Revisit either if the interactive pilot needs it. If Geoapify cannot permit the required retention, evaluate a provider with suitable terms or a Texas-only self-hosted router with its own data licensing, imports and updates. The latter changes coverage and still needs an address search source. Multi-organizer access, paid use and additional countries each need separate acceptance criteria.

## 9. Checkpoint A as implemented

Checkpoint A built the offline workflow: schema upgrade, stateless signed selections, fixture search, dual-mode registration, and a mode-aware preview, commit and dashboard. [Evidence](EVIDENCE.md#checkpoint-a-closeout)

| Area | As built |
|---|---|
| Configuration | `GROUPRIDE_ADDRESS_PROVIDER` is `off` (default), `fixture`, or `geoapify`; any other value fails closed to `off`, and `geoapify` enables server-side autocomplete and matrix routing. `GROUPRIDE_LOCAL_DIR` overrides the `.groupride-local` key root (the integration suites use temporary directories). `GROUPRIDE_TRUSTED_ORIGINS` (optional, comma-separated) replaces the default loopback origins with an explicit list of trusted full origins. `GROUPRIDE_SELECTION_SECRET` is the operator-supplied live master (read only in live mode). |
| Schema | Migrations `002_address_trips.sql` and `003_address_driver_limit.sql` (a NOT NULL repair of one CHECK, added rather than edited so databases that applied 002 keep their recorded checksum): single-row `dataset_generation` (app role SELECT only); `location_mode`, `venue_location` and `UNIQUE (id, location_mode)` on `trips`; nullable `zone_id`, `location_mode`, `location` (and `max_detour_minutes` on drivers) with mode CHECKs and a `(trip_id, location_mode)` foreign key on `drivers` and `ride_requests`; `cost_unit`, `routing_policy`, `summary` and private `evidence` on `match_previews` with a CHECK tying them to the unit. `001_foundation.sql` is unchanged and its checksum is verified. |
| Reset | `runSetup(..., "reset")` replaces the generation inside the same transaction as TRUNCATE, seed and the starter trip, and writes no files. |
| Search | `POST /api/locations/search` takes `{query, purpose, tripId?}` (query 2–100 code points, NFC, no control characters; `venue` takes no trip, the other purposes require one). It runs one READ ONLY snapshot and writes nothing. A venue search reads no trip data at all (only the dataset guard and the generation), so a busy `trips` table cannot affect it; a trip-scoped search reads the one trip it needs. Transient database conditions (lock or statement timeout, connection loss) are a retryable `503 DATABASE_BUSY` or `DATABASE_UNAVAILABLE`, classified by the same unkeyed-failure classifier as preview publication. Whether address trips exist matters only to the replacement warning, so it is asked only when a secret was just created, in a separate best-effort read whose failure is ignored. It returns `{provider, attribution, suggestions[]}`; each suggestion has `label`, `detail`, `precision`, `selectable` and, only when selectable, a signed `token`. City and street-only precisions are returned unselectable. Results are capped at five and ranked by distance to the trip's venue. |
| Token | `header.payload.tag`, canonical unpadded base64url; header `{v:1, kid, gen}`; payload `{id, iat, exp, purpose, tripId, provider, snapshot}`; HMAC-SHA-256 over the literal `header.payload` under an HKDF-SHA-256 key derived from the master secret and the generation UUID. The MAC is checked before anything is parsed. Lifetime is 30 minutes from the Node clock, valid until expiry exclusive. Every failure of client bytes is the one receipted `422 LOCATION_SELECTION_INVALID`. |
| Keys | Fixture master created lazily on first use: temporary file, `fsync`, `link`, with the temporary name unlinked on success, `EEXIST` and error; directory `0700`, file `0600`; only successful loads are cached. A detectable key failure, and ANY failure to read the generation (a query that raises as well as an empty table), is a retryable `503 SELECTION_KEY_UNAVAILABLE` with no receipt; only transport and already-retryable database errors keep their own classification. A secret created during verification warns once, like one created during search, through a probe wrapped in its own savepoint so a failing diagnostic can never abort the request. |
| Requests | Zone and address forms are disjoint strict unions. Address registration requires an explicit `maxDetourMinutes` (0–120); the browser form defaults it to 15. Tokens are opaque strings whose exact bytes are fingerprinted. The form is checked against the locked trip inside keyed work (`422 LOCATION_MODE_MISMATCH`), then the token is verified, then record caps are checked. |
| Snapshot | Stored as `{id, provider, providerRef, countryCode, label, address, lon, lat, precision, attribution, issuedAt}`; `id` is the immutable location ID. A venue's label (at most 120 code points) is also the trip's `destination_label`. The dashboard exposes only `label`, `detail`, `precision`, `provider` and `attribution`: never coordinates or IDs. |
| Preview | Address previews use the identifier `mincostflow-v1+address-evidence-2+<routing policy>` (checkpoint A used `address-evidence-1`, which stored only the required legs; the bump supersedes those previews as the design requires); the fixture policy is `fixture/drive/<catalog revision>/rounding-1`. Display reads and stored hits select the `summary` column only; commit loads the evidence and proves it matches the current roster before rebuilding edges. Checkpoint B's evidence and reuse are described in section 10. |
| Cross-site writes | All eight write routes return `403 CROSS_SITE_REQUEST` before any keyed work, with no receipt; the telemetry endpoint applies the same guard plus a trusted-`Host` check, because its state-changing operations are GETs that browsers send without an `Origin`. Each is refused unless `Sec-Fetch-Site` is absent, `same-origin` or `none` and any `Origin` equals a trusted full origin as described in section 7. `same-site` and unknown `Sec-Fetch-Site` values are refused, as section 7 states. Requests with neither header proceed. |

**Clarification found during implementation.** With no supply or no demand a solve needs no legs at all, so the projection must also build an empty plan without demanding a venue leg for a driver (a registered driver with no passengers). The first version demanded one and failed; this is ISSUE-053, now covered by a unit regression and the empty-roster integration test.

**Not built in checkpoint A:** leg reuse, the independent comparison and the corrupt-candidate fallback (all built in checkpoint B, section 10).

## 10. Checkpoint B as implemented

Checkpoint B verified the address projection independently and built trip-local leg reuse with retention. [Evidence](EVIDENCE.md#checkpoint-b-closeout)

| Area | As built |
|---|---|
| Evidence `address-evidence-2` | Records the venue, **every active** driver (seats 0–8, including a driver offering none) and active passenger with locations and limits, and one record per **retained** directed leg (`seconds` or null no-route, `source`, `observedAt`), sorted by key. Retained legs are driver→pickup, driver→venue and pickup→venue over all active participants; required legs are the subset for drivers with seats and are the only ones that enter the projection. |
| Candidate selection | The newest earlier preview of the trip under the same routing policy (highest base version at or below the current one, ties by preview ID) is the one candidate. Its schema is not in the query. A row is a *legacy* row, and so neither a candidate nor a failure, only when it carries a known earlier evidence schema **and** that release's own algorithm identifier together (for checkpoint A, `address-evidence-1` with `mincostflow-v1+address-evidence-1+<policy>`). A self-declared tag alone proves nothing: a typo, an unknown revision, or an old label on a current row is corruption and is counted. Only this newest row is considered. |
| Candidate validation | `validateCandidate` checks the candidate against its own recorded participants (every leg joins two recorded endpoints in a legal role, well-formed observations, consistent local classification) and against the immutable identities of the current trip (every location it names, its venue, its driver and passenger IDs). The candidate must also be COMPLETE for the roster it records: every leg that roster required (drivers with seats against its passengers, and each to the venue) must be present, even if the later roster would no longer need it. A retained (dormant) leg may be absent; a required one may not. Failing validation discards the whole candidate: counted once in `addressCounters.reuseCandidateDiscarded`, none of its legs are reused, older rows are not tried, and the ordinary cold path runs. A database failure keeps its normal classification. |
| Reuse | Carried legs are those of the candidate that this roster still retains, with their original observation times. Each required leg is then classified as carried, local (equal coordinates, resolved without the provider), or to fetch. Only the third kind reaches routing, so a dormant driver's row is never fetched. Every fetched leg shares one timestamp. A leg is dropped once no active participant references it. |
| Summary counts | `required` is the number of legs this solve needed. `local` counts required legs resolved as identical endpoints, whether just now or carried; `reused` counts required **provider** legs carried over; `fetched` counts provider cells requested now. They always sum to `required`. `observedFrom` and `observedTo` span only required provider legs; dormant legs and local zeros are excluded. |
| Routing availability | Routing is touched only when a required leg must be fetched, so a fully covered rematch publishes while routing is disabled or down. When a required nonlocal leg is missing and routing is disabled, down or returns a malformed matrix, the preview is `503 ROUTING_UNAVAILABLE` and publishes nothing (a distinct code from search and registration's `ADDRESS_PROVIDER_UNAVAILABLE`). A malformed fresh matrix does not trigger a second cold attempt. |
| Commit | Validates the evidence against the current roster (every stored leg is one the roster may retain and is well formed, every required leg is present, participants and limits match), then rebuilds edges from the required legs only. |
| Counters | `addressCounters.negativeDetourClamped` counts estimates that were NEGATIVE before rounding and so clamped to zero (a -0.25 s estimate rounds to a zero-cost edge but is still counted); `reuseCandidateDiscarded` counts discarded candidates. Counts only: no address, coordinate or name reaches a counter or log line. |
| Stored previews are never echoed | A stored hit is rebuilt from the contract's fields only (no stored extra field reaches a response) and is checked against the roster at its version before it is served: every assigned driver is an active driver with room, every passenger active and assigned once, nobody outside the trip appears, and assigned plus unassigned are exactly the active passengers. The address summary is checked without the private evidence: its counts partition `required`, its observation range exists exactly when provider legs were needed and is ordered, and its policy and provider are the applicable ones (a current-policy hit against today's policy; a saved dashboard against the policy recorded in its own preview row, so an older plan stays readable after an upgrade). Anything inconsistent is a `StoredDataError`, a server-side failure (HTTP 500). It is deliberately not a `ZodError`, which the HTTP layer reports as a 400 about the request; a corrupt stored location snapshot is the same kind of failure. |
| Test seams | `__setRoutingAdapterForTests` substitutes the adapter and its policy identifier for the fixture provider (a counting double, an injected outage, a policy change). It is test-only. |

**Stored-data rules added after review (ISSUE-071–073).** Commit parses the preview summary against the trip's provider, routing policy and the row's own policy column, then recomputes the required-leg totals, local count and observation range from the validated evidence; the fetched/reused split cannot be recomputed and only its sum is checked. Any failure is a terminal 500 that leaves the prior plan. Timestamps in evidence, summaries and snapshots must be real instants in canonical form. A candidate may not list a participant twice or use one location in two roles, although distinct participants may share a location. `tests/unit/address-field-poison.test.ts` fails when a stored field has no corruption case.

**Found while testing.** Selecting the candidate by evidence schema skipped a row whose schema was wiped and silently used an older row, which the design forbids; the newest row now decides. Evidence whose integrity cannot be checked beyond its structure (a well-formed but altered duration) is accepted: there is no signature on stored evidence, so the checks prove structure, identity and consistency, not authenticity.

At B closeout the live routing adapter, per-trip permit, settled-cell handoff, shared deadline and slow-preview browser states were queued for C.

## 11. Checkpoint C implementation

The [matrix planner](../src/routing/matrix.ts) splits missing directed pairs into pickup and venue rectangles. Sources with the same set of missing target coordinates share a rectangle. Each cell maps back to every corresponding immutable pair. The [Geoapify adapter](../src/routing/geoapify.ts) sends one rectangle at a time, validates its dimensions, indices and seconds, and timestamps a complete batch before starting the next. Its process-wide limiter allows five dispatches per rolling second. A 429 applies a cooldown and returns `ROUTING_QUOTA`. An upstream 5xx returns `ROUTING_UNAVAILABLE`. Both provide retry guidance in seconds. An upstream 5xx can forward zero. The adapter checks the IMF-fixdate wire layout, including the four-digit year, before calendar validation. A missing or malformed 429 hint applies the shared 15-minute cooldown described above. The parser accepts either permitted single-digit day spelling in asctime and resolves an RFC 850 year against the UTC receive instant, including the exact 50-year boundary. [HTTP-date grammar and year rule](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7) Production selects the fixed Route Matrix v1 endpoint and server-side `GEOAPIFY_API_KEY`. The loopback tests supply their own endpoint and dummy key. Checkpoint D added live search and exercised the account pilot. [Provider API contract](https://apidocs.geoapify.com/docs/route-matrix/)

The [live routing permit](../src/trips/routing-permit.ts) stays with the holder through publication. Each successor takes ownership of its predecessor’s settled cells for the same trip and policy before rechecking the database version and stored winner. A holder that exits stale during that recheck passes those observations on to the next queued request. A successor that needs no new routing takes a separate snapshot of already-settled cells when it supersedes the holder. Covered publishers share the filtered cells for their trip, version and policy through publication, so either peer can insert the immutable winner after the routing holder exits. Both paths filter the handoff against the current roster’s retention set and give validated stored evidence precedence. Corrupt prior evidence forces a cold rebuild. Fixture publishers still compete at the immutable database key. The [transaction helper](../src/db/transaction.ts) uses one ten-second preview budget from entry, caps each work statement and COMMIT, releases late pool acquisitions and discards an in-use client on expiry. Live requests reserve the final 100 ms for publication. The browser allows twelve seconds including the body read, tags each attempt with a generation and clears Save immediately when a new attempt begins. Trip navigation remounts the dashboard and cancels its outstanding request.

The [L-17 benchmark](../scripts/eval-responsiveness.ts) uses the shipped offline catalog on the production loopback server. It measures a cold address preview followed by ordinary covered rematches on new roster versions and retains their individual leg counts and timings. The competing trip continues to issue GET and PATCH requests. The external provider’s latency and charges require the live pilot.

### Checkpoint D pilot preparation

The autocomplete adapter requests JSON results from the fixed Geoapify v1 endpoint. Only US results with valid coordinates enter the search response. Buildings and street-addressed amenities can be confirmed as approximate building locations. Signed selections store a bounded provider reference. A long or absent provider ID uses a SHA-256 digest. [Autocomplete adapter](../src/locations/geoapify.ts) · [Geoapify response fields](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/)

For a numbered street, matching uses the entire structured `housenumber` at building precision, including fractions, ranges, hyphenated suffixes and alphanumeric grid numbers such as `N6W23001` and `6W220`. A preceding place name and trailing apartment identifier leave the primary number in place. An unmarked unit identifier needs a digit or a single letter. Use `#` for longer alphabetic identifiers, as in `Suite #Alpha`. This keeps a city such as Ste. Genevieve in the locality comparison. Search checks for a second numbered street while reading comma-separated components. A dash or “, or” between two complete addresses gives HTTP 400 `INVALID_INPUT` before dispatch. A hyphen in a primary number or highway designation stays within that street, including after a compass direction in `N TX-35` or `North TX-35`. During the separator check, a recognized highway code and its route number form one token, including in `North OR-99 Frontage Road`. An Oregon state and ZIP ending such as `OR 97201` is a locality. [Primary number and name classification](../src/locations/house-number.ts) · [USPS Publication 28, Appendix D3](https://pe.usps.com/text/pub28/28apd_004.htm) · [USPS grid examples](https://pe.usps.com/text/pub28/28ape_003.htm)

A name such as `Studio 54 Theater` or `7-Eleven` goes to autocomplete with the original text. These searches require a matching structured place name, with case, Unicode and whitespace normalized. When the query supplies a street, each selectable result must have both the requested number and the complete street in its own structured address. Comparison recognizes common directional and suffix abbreviations in position, and spaced or hyphenated highway numbers. The matcher finds the end of the complete structured street, then checks any inline and comma-delimited locality against the same US building. It consumes an optional US country label, ZIP, state and city. Each supplied field must have supporting data on that row. A five-digit ZIP can match the base of a ZIP+4. A supplied ZIP+4 must match all nine digits. A shared postal table maps each state name and abbreviation to its USPS code. Geoapify rows with contradictory structured state fields are discarded before candidate selection, including searches that supply no state. A matching ZIP lets an exact city name serve as the locality when it is also a full state name. A separately supplied state still has to match. Bare `FL` followed by a five-digit ZIP or ZIP+4 denotes Florida. A floor remains expressible as `FL 4`, `Floor 33101` or `Fl #33101`. The saved address retains the provider’s spelling. The fixture and Geoapify providers apply the same locality check to numbered streets and to qualifiers following a venue name or free-text search. [US locality matcher](../src/locations/us-locality.ts) · [USPS Publication 28, Appendix B](https://pe.usps.com/text/pub28/28apb.htm)

If there is no supported street match, an exact structured venue name such as `F45 Training` on an eligible building prompts for clarification. If both interpretations lack a match, search returns an empty list. A numbered venue name that consists solely of a house number also requires clarification. The organizer can enter `"F45 Training", Austin, TX` to select by exact venue name. Geoapify receives the unquoted name and the locality.

Search and matrix calls use a shared Node HTTPS transport to keep provider URLs out of Next.js fetch spans, fetch metrics and full-URL development logs. Both calls use the same process-wide rate limiter. The search route starts one five-second monotonic deadline before reading the body. Pool acquisition, SQL, signing-key loading, quota waits, and the entire provider response consume that budget. Caller cancellation or expiry interrupts waiting, including a stalled body read. [Transport](../src/geoapify/transport.ts) · [Quota handling](../src/geoapify/quota.ts) · [Search route](../src/app/api/locations/search/route.ts)

The pilot ran one-driver, one-passenger trips in Austin and Seattle. The Seattle scenario used City Hall as the starting point, Central Library as the pickup and the Museum of Pop Culture as the venue. Three single-shot autocomplete searches and a cold three-cell matrix per region give a planning estimate of 12 base credits across the two small trips. Extra searches, retries, distance surcharges and any larger group run require budget headroom. The [live pilot record](EVIDENCE.md#austin-and-seattle-live-pilot) distinguishes measured times from the credit estimate. [Austin scenario](#austin-live-demo-west-campus-apartments-to-one-event) · [City Hall](https://seattle.gov/council/meetings/visiting-city-hall) · [Central Library](https://www.spl.org/hours-and-locations/central-library) · [Museum of Pop Culture](https://www.mopop.org/plan-your-visit)

## 12. Proposed: route-based pickup cost

**Status: proposal, not implemented.** The student requested this change on 2026-11-26. Revision 2 incorporates the [route-cost bounds review](EVIDENCE.md#technical-review-of-route-cost-bounds) and the student's credit constraint. No single preview should consume a heavy share of the 3,000 daily credits. The design applies only to address trips; zone trips keep `mincostflow-v1` unchanged. If accepted, this section replaces the following address rules:

- the per-pair detour limit in [section 1](#1-product-and-boundaries);
- the "sum of estimated individual pickup detours" objective in [section 5](#5-driving-estimates-and-matching);
- the deferral of multi-stop ordering.

### 12.1 Problem

Today each driver–passenger pair costs `D→P + P→V − D→V`, and a plan's cost is the sum over its pairs. Passengers who ride together therefore pay independent detours:

- **Same address.** Alex and Casey share coordinates. Dana picks both up with one 4-minute stop, but the plan is charged 8. If another driver can take Casey for 3 minutes, the matcher splits them at 7.
- **Nearby addresses.** Alex and Casey live a minute apart and far from Dana. Dana's long trip out is charged twice.
- **Zig-zag.** Two pickups on opposite sides of Dana's direct route each look cheap alone, but the route through both is long. The sum underestimates the cost and can hide a breach of Dana's limit.

The per-pair sum can err in either direction, and changing only the displayed total would leave the matching decision unchanged.

### 12.2 Cost model and limits

A **stop** is the set of active passengers whose validated coordinates are exactly equal, using the `identical_endpoint` equality. For driver D and a non-empty set S of distinct stops:

```text
routeDetour(D, S) = max(0, round( min over orders s1..sk of
                      [ D→s1 + s1→s2 + … + sk→V ]  −  D→V ))
```

- Use provider-precision seconds and round only the final difference, half-up, under the section 5 rule. Use the corrected projection from ISSUE-104. A clamped negative is counted as before.
- An order that uses a confirmed no-route leg is invalid.
- Held–Karp evaluates every order of up to 8 stops exactly. Equal orders are broken by ascending stop key.
- A single stop costs exactly what it costs today.

**Feasible route.** D may serve S when:

1. S's passengers fit D's seats;
2. **each pickup fits D's limit on its own** (today's single-stop rule);
3. **the whole route fits D's limit**: `routeDetour(D, S) ≤ limit`.

The driver-facing wording is: "Each pickup must fit your limit on its own, and your complete pickup route must fit it too."

Rule 2 is a deliberate conservative product choice, pending the student's decision under ISSUE-105. Independently observed directed times can make a route through A and B measure 4 extra minutes while A alone measures 6. The rule rejects that route, so it can leave someone unassigned even though the two-stop itinerary would fit. In exchange, the min-cost-flow value K\* over single-stop eligibility remains a valid upper bound on coverage. The revision-1 rule requiring every subset to pass is withdrawn.

On the same canonical matrix (12.3), rules 2–3 are at least as strict as the per-pair rule, so coverage can only stay the same or fall. Compared with the application today it can move in either direction, because canonical observations can change single-stop eligibility (RT-04). Existing registrations keep their stored minutes under the new meaning, and the change must be visible:

- the registration and edit forms use the wording above;
- each driver card on an existing trip shows a one-time notice that the limit now covers the whole route.

Saved plans keep their original meaning. Passenger ride time and dwell time remain outside the model.

**Objective.** Maximize matched passengers, then minimize `Σ_D routeDetour(D, S_D)`. Seats are counted per passenger.

### 12.3 Canonical driving times

Legacy evidence keys legs by location ID, so co-located passengers can have conflicting estimates. Shared-pickup checkpoint 2 keys one authoritative observation per coordinate pair:

- **Key:** (routing policy, from coordinates, to coordinates) within the trip, as a new evidence schema.
- **Conflict rule:** the earliest `observedAt` wins, and a confirmed no-route counts as an observation. A conflict at equal timestamps cannot come from one deduplicated batch, so it is treated as corrupt evidence and takes the cold-rebuild path.
- **Reuse:** a new participant at known coordinates inherits the stored observation.
- **Retention:** an observation stays while any active participant references those coordinates in that role.
- **Legacy:** per-ID evidence is merged once, under the same rule.
- **Build order:** the canonical matrix is built before any solve phase, so coverage and cost use identical eligibility. The projection computes one detour per driver-start and pickup coordinate pair, applies each driver's limit, and expands the resulting costs to individual participant IDs.
- **Stored format:** `address-evidence-4` keeps the venue and participant snapshots and writes each retained physical leg once. Leg endpoints are the canonical `[longitude, latitude]` keys serialized as strings. Decode validates those keys against legal pairs in the recorded roster, then expands to the logical pairs used by the projection and public summary. Counts in that summary still measure logical legs, and matrix credits still measure request rectangles. Prior evidence is never rewritten.
- **Upgrade order:** prefer v4 over legacy evidence at the same trip version. Validate the selected legacy row with its original endpoint mapping and completeness before coalescing it, then intersect the winning observations with the current retention set. Validated published observations precede in-flight handoff, then workspace estimates. ID provenance for the P0 credit comparison still excludes copies to new logical IDs.

### 12.4 Credit budget and pricing modes

Credits are the binding constraint. A rectangle request costs `max(s, t) × min(s, t, 10)` base credits, so cells are cheapest in blocks with both sides of at least 10. Every preview runs in three steps:

1. **Round 1 (unchanged).** Fetch the driver→pickup, pickup→venue and driver→venue legs. These give single-stop eligibility, K\* and a starting plan.
2. **Predict.** Before any further dispatch, compute the exact requests and credits each pricing mode would send, after reuse, deduplication and same-coordinate collapse.
3. **Choose a mode** against the owner-set **route-pricing allowance** (proposed default 400 base credits per preview, ISSUE-107):
   - **Full** when its prediction fits. Fetch every inter-stop leg that could be needed, meaning both stops are individually eligible for one driver with at least two seats. Optimize on road times as described in 12.5.
   - **Economy** otherwise. Choose groupings with a zero-credit approximation, then fetch only the legs inside the chosen cars (12.6).
   - **Neither fits** (possible only with an allowance below 400): fail before dispatch with zero credits spent, and report the credits required.

**Batching.** For full mode, the planner must deliberately request square blocks that include the diagonal and then discard the diagonal cells. The current planner groups sources by identical target sets, and because each pickup excludes itself, 2,450 off-diagonal pairs become 50 requests of 1×49 costing 2,450 credits. For economy mode, the planner sends one k×k request per car with k ≥ 2 distinct stops, costing k² credits. Generated request dimensions and predicted credits are acceptance tests (RT-11) before any live trial.

| Roster (distinct coordinates, cold) | Round 1 | Full inter-stop | Economy inter-stop | Mode chosen at 400 |
|---|---:|---:|---:|---|
| 3 drivers, 6 pickups | 3×6 → 18, venue 9 → **27** | one 6×6 → 36 | ≤ 36 | Full, **63 total (2%)** |
| 6 drivers, 15 pickups | 6×15 → 90, venue 21 → **111** | one 15×15 → 150 | e.g. cars of 3,3,3,2,2,2 → 39 | Full, **261 total (9%)** |
| 20 drivers, 50 pickups | **570** | four 25×25 → 1,000 | worst case six cars of 8 plus one of 2 → 388; ten cars of 5 → 250 | Economy, **820–958 total (27–32%)** |

- At maximum size, round 1 dominates. It is the existing cost of a cold maximum preview (19%) and is not new.
- Rematches reuse stored legs and usually cost little or nothing.
- Surcharges for long distances and retries are extra.
- Reducing round 1 itself, for example by geographic pruning with a provable lower bound on driving time, is a separate proposal. It would need evidence that provider times never beat straight-line distance at the pinned 140 km/h.

### 12.5 Full mode: solver

Full mode has every leg the problem can use, so optimality claims are meaningful. The following rules apply throughout:

- **Incumbent.** Keep the best validated feasible plan, compared by (coverage, cost), across every stage below. A stage that runs out of budget never discards it. For example, if Phase A proves 18 is the maximum and Phase B stops early, the 18-passenger incumbent survives.
- **Budgets.** Deterministic budgets count work: candidate sets examined, MILP nodes and local-search iterations, not just columns emitted.
- **Deadline.** Enumeration, repair and solving all share the preview deadline, which only aborts. An abort returns a retryable failure that says changing the roster helps, and publishes nothing.

1. **Feasible start.** Take the min-cost flow plan on single-stop costs and price its routes exactly. Repair any car that breaks rule 3. Try removing each of its stops in turn, re-seat the removed stop where it is cheapest and still feasible (or leave it unassigned), and keep the outcome best by (coverage, cost), breaking ties by stop key. Also run greedy insertion. Keep the better of the two.
2. **Enumerate.** For each driver, list every subset of its individually eligible stops up to its capacity, and price each feasible one. Enumeration is complete only if it finishes within the work budget.
3. **Exact solve** (only when enumeration completed). HiGHS MILP in a worker thread:
   - Binary `z[D,S]` selects at most one set per driver. Integer `x[D,s]` counts seats.
   - Constraints:
     - `Σ_S z[D,S] ≤ 1`;
     - `Σ_{S∋s} z ≤ x[D,s] ≤ min(n_s, cap_D) · Σ_{S∋s} z`;
     - `Σ_s x[D,s] ≤ cap_D`;
     - `Σ_D x[D,s] ≤ n_s`.
   - Phase A maximizes `Σx`. Phase B minimizes cost with `Σx = N`, where N is Phase A's optimum or, if A stopped early, the incumbent's coverage.
   - Settings: zero relative and absolute gaps, one thread, canonical input order.
   - Accept a proof only when the solver reports optimal status, the objective recomputed from the integer solution matches, and the bound agrees.
4. **Improve.** Run local search from the incumbent (relocate, swap, seat an unassigned passenger), re-pricing touched routes exactly.
5. **Expand and validate.** Seat each stop's passengers in ascending ID order. Derive stops only from positive seat counts. Recompute every route from the canonical matrix before publishing.

The pinned HiGHS version (WebAssembly build, source and license recorded at prototype time) is part of the algorithm version, so equal optima from different versions never silently replace a stored winner.

### 12.6 Economy mode: price the chosen routes

Economy mode starts from the student's proposal: take an arrangement from the existing solver, then price each driver's actual route. Two additions keep it correct and useful:

1. **Start.** Run the existing min-cost flow on single-stop costs. This reaches K\* passengers.
2. **Regroup with a free approximation.** Estimate each inter-stop time as `r × great-circle distance`. Here r is the median ratio of road seconds to great-circle kilometres over this trip's round-1 legs, so it is deterministic and costs no credits. Stored road legs replace the estimate wherever they exist. Deterministic local search relocates and swaps stops to reduce approximate route cost without losing coverage.
   - Without this step the flow plan keeps the per-pair grouping: in RT-01 it would split A and B (10 minutes) instead of pairing them (7). Approximations only choose groupings; they are never displayed, saved or used for a limit check.
3. **Price.** Fetch each chosen car's k×k block within the predicted allowance. Compute the exact best order and route cost from road times.
4. **Repair.** If a priced route breaks rule 3, try removing each of its stops in turn. Re-seat the removed stop only where every leg it needs is already stored: an empty driver, whose single-stop legs come from round 1, or a car whose legs to it are known. Otherwise leave it unassigned. Keep the outcome best by (coverage, cost), breaking ties by stop key. Keep the best validated plan. Repair never fetches beyond the predicted allowance.

Economy plans report exact road-time costs for the routes they chose, and coverage is checked against K\*. They make no claim of being cheapest, because the cost of unchosen groupings was never observed.

### 12.7 What each plan claims

Every published plan states "N passengers placed · E min estimated extra driving in total", after the 12.8 validation. Proof of maximum coverage and proof of minimum cost are tracked separately. Cost claims are always "for N passengers", because a plan placing more passengers could cost more.

| Label | Shown when | Wording |
|---|---|---|
| Coverage proven | Phase A optimal, or N = K\* | "Most passengers possible" |
| Coverage bound | otherwise | "At most M can be placed", where M is the smaller of K\* and Phase A's bound |
| Cost proven | full mode, complete enumeration, Phase B optimal at N | "Cheapest arrangement for N passengers" |
| Cost bounded | full mode, complete enumeration, Phase B stopped with lower bound L > 0 | "Within X min of the cheapest arrangement for N passengers", with X = ⌈(E − L)/60⌉ |
| Economy note | economy mode | "Pickup groups were chosen using approximate distances between pickups; times shown are road estimates for these routes" |

- L comes only from a solve over the complete route enumeration and is rounded conservatively. A bound from a partial route list is never shown, because an omitted route could be cheaper.
- When no cost label applies, the plan shows N and E with no optimality wording.
- Every claim concerns the stored estimates. Traffic, dwell time and routing error are outside the model. Labels are published with the immutable preview, saved with the plan and shown unchanged after reload.

### 12.8 Result, storage and compatibility

- **Result version** (proposed `address-route-v1`):
  - per driver: ordered stops with passenger IDs, and the route detour;
  - unassigned IDs, N and E;
  - the coverage and cost labels with their bounds;
  - mode, predicted and actual credits, and solver identity and budgets.

  Routes own their cost; passengers have none.
- **Validation** of the preview, the stored result and the commit dispatches on result version. For route results it checks:
  - seats and rules 1–3;
  - that the cost of the **stored pickup sequence**, recomputed leg by leg, equals the stored route cost *and* the best-order cost over the same legs. This catches a wrong displayed order carrying a correct minimum.
  - that E equals the sum of route costs.

  Older results keep today's check, where the total equals the sum of assignment costs.
- **Storage.** A per-driver route record holds the cost and order. Assignment rows gain a stop position and no cost, with `pickup_cost` nullable under a check tied to the result version. The saved-plan record holds N, E and the labels. Reload must sum route costs; the current `pickup_cost` sum in `src/trips/service.ts` would double a shared stop.
- **Two legacy cases:**
  1. *Replay of a save that already committed* returns its original receipt and plan unchanged.
  2. *An old preview that was never saved* is rejected at commit by the existing guard as `ALGORITHM_CHANGED` (`src/trips/commit.ts`). The organizer must preview again, so no new plan can be created under the old per-pickup limit after rollout.
- Zone trips are untouched.

### 12.9 Independent fixtures

Times are fictional minutes; expectations come from hand enumeration. The test oracle is independent of HiGHS, Held–Karp and the approximation:

- It enumerates every passenger→driver-or-unassigned assignment for up to 7 passengers and 4 drivers.
- It prices routes by brute-force permutation and applies rules 1–3.
- It returns **the minimum cost at each achievable passenger count.**

Tests compare coverage with the oracle's maximum. They compare cost, and any reported gap, with the oracle's entry for the N actually placed. The suite retains 100 seeded cases with shared coordinates, asymmetric legs and no-route legs.

| ID | Setup | Expected | Defects it detects |
|---|---|---|---|
| RT-01 Nearby riders share | D1: 2 seats, limit 15. D2: 1 seat, limit 15. D1→V 20, D1→A 12, D1→B 13, D2→V 20, D2→A 15, D2→B 10, A→V 14, B→V 14, A↔B 1. | D1 takes A then B, 7 min (420 s). The splits cost 6 + 4 = 10 and 7 + 9 = 16. | Per-pair or per-stop costing, which picks the 10-minute split. |
| RT-02 Zig-zag | D1: 2 seats, limit 10. D2: 1 seat, limit 10. D1→V 20, D1→A 12, D1→B 12, A→V 13, B→V 13, A↔B 15, D2→V 20, D2→A 20, D2→B 14. | D1{A,B} = 20, over the limit. D1{A} + D2{B} = 5 + 7 = 12 min (720 s), 2 placed. | Per-pair costing, which picks D1{A,B} at 10. A limit applied per stop only. |
| RT-03 Route limit lowers coverage | RT-02 without D2. | 1 placed, 300 s. Coverage proven. K\* = 2 is not achievable. | A coverage claim taken from K\* alone. |
| RT-04 Conflicting estimates, then withdrawal | Dana: 2 seats, limit 5. Alex and Casey share coordinates. Legacy estimates give 4 min (earlier, Alex's smaller ID) and 6 min (later). Alex withdraws. | Before: one stop, 2 placed, 240 s. After: Casey, 1 placed, 240 s. | "Latest wins". "Smallest active ID". Per-ID legs. |
| RT-05 Shared stop must split | One 2-passenger stop. Two 1-seat drivers with detours 4 and 3. | 2 placed, 420 s. | Keeping a stop together. Charging a stop once across all drivers. |
| RT-06 Save and reload | RT-01 through preview, Save and reload. | Each view shows D1: A → B, 7 min, 2 seats, total 420 s, and the same labels. | Cost doubling on reload. A lost order or lost labels. |
| RT-07 Labels and incumbents | Rosters run with test-only work budgets that stop Phase B, and separately stop enumeration. | Coverage matches the oracle maximum when proven. E ≥ oracle[N]. A bounded gap satisfies E − 60·X ≤ oracle[N]. No cost label after incomplete enumeration. Phase A's incumbent is kept when B stops. Identical output on repeat. | Overclaimed proofs. A lost incumbent. Nondeterminism. |
| RT-08 Legacy | An older saved address plan with a same-key replay. An older unsaved preview committed after rollout. A zone trip. | The replay returns the original plan. The unsaved preview gets `ALGORITHM_CHANGED`. The zone trip is unchanged. | Version dispatch errors. Old-limit plans created after rollout. |
| RT-09 Economy regroups | RT-01 forced into economy mode, with coordinates placing A and B close together. | The approximation pairs A and B. One 2×2 request (4 credits). Priced at 7 min. | The flow-only arrangement (10 min). Fetching beyond the chosen cars. |
| RT-10 Economy repair | RT-02 forced into economy mode, with coordinates close but the road leg A↔B 15. | The approximation pairs A and B. The priced route is 20 > 10. Repair moves B to the empty D2: 720 s, 2 placed, no further fetch. | Publishing an over-limit route. Using approximations for limit checks. |
| RT-11 Request plan | Fixed fictional 6×15 and 20×50 rosters, no network. | Full: one 15×15 request (150 credits); four 25×25 requests (1,000). Economy: one k×k request per car, total Σk². Mode chosen against the allowance. | 1×49 request explosions. Unpredicted spending. |

### 12.10 Proposed delivery

| Step | Scope | Gate |
|---|---|---|
| RT0 · Decide | Student decisions on this section, the rule-2 policy, the limit wording and the route-pricing allowance (ISSUE-105, ISSUE-107). Fix ISSUE-104. | Decision recorded in EVIDENCE |
| RT1 · Canonical legs and request planner | Coordinate-keyed evidence and legacy merge. Square-block and per-car planners with credit prediction. Inter-stop legs in the fixture and loopback providers (ISSUE-108). | RT-04 at projection level, RT-11, existing reuse and handoff checks |
| RT2 · Pure route model | Held–Karp, rules 1–3, the per-count oracle, greedy, economy regrouping and repair. | RT-01–RT-03, RT-05, RT-09, RT-10 |
| RT3 · Full-mode solver | HiGHS worker, enumeration, incumbents, labels, work budgets. Benchmark crowded stops, tight capacities, many equal optima, generous limits, and a concurrent edit on a second trip (ISSUE-106). | RT-07. Budgets set from measurements. Decide whether to continue. |
| RT4 · Contract and UI | Result version, validation, storage, commit and reload, driver cards, labels, limit notice. | RT-06, RT-08, PostgreSQL and Chromium suites |
| RT5 · Live check | One small live trip with a nearby pair, within an owner-confirmed cap. | Predicted versus observed credits in EVIDENCE |

Accepting the design changes the address claim to "maximum passengers first, then minimum estimated route detour, with proofs stated per plan." The claim, limits, fixtures and evidence must be updated together, per AGENTS.md.

### 12.11 Standalone proposal for exact shared pickups

**Shipped as shared-stop pricing.** The heading retains its original citation anchor. [Integrated verification](EVIDENCE.md#shared-pickup-checkpoint-4-integrated-verification)

**Scoring.** For address trips, charge each driver once for each distinct pickup coordinate served. Give every passenger a seat and an individual assignment. Allow people at one stop to split between cars when that improves coverage or cost. The driver's existing limit applies to the individual detour for each stop. The displayed total is the sum of these stop detours across cars. Whole-route duration, stop order and nearby-stop grouping belong to the broader proposal above. The matcher uses the existing directed legs and requires no pickup-to-pickup matrix requests.

**Example that changes the assignment.** Alex and Casey share a pickup. Dana has two seats and a four-minute detour. Lee has one seat and a three-minute detour. Both drivers are eligible. The prior per-passenger matcher splits the passengers because seven minutes beats two four-minute charges. Shared-stop pricing gives both passengers seats with Dana for four minutes. If Dana has only one seat, both passengers still ride, and the two cars incur seven minutes together.

**Eligibility and evidence.** Use the existing exact coordinate key for the selected pickup, scoped to the trip and routing policy. Different address labels may resolve to the same point. Treat distinct coordinates as separate stops. The [coordinate merge](#123-canonical-driving-times) resolves validated legacy evidence before filtering active riders and retains the winning observation through withdrawal. Both solve phases use the same eligibility and detours from the [address projection](../src/matching/address.ts). [Matrix batching](../src/routing/matrix.ts) already deduplicates physical coordinates. Checkpoint 3 charges a detour once per car and stop. A missing required observation follows the existing preview fetch or failure path.

**Exact matching.** On that canonical input, use the current flow solver to find the maximum number of passengers who can ride, K. This remains a valid coverage proof because riders at a stop can split and the proposed costs do not constrain eligibility. When no eligible driver can take more than one passenger at any stop, the current min-cost flow also solves the cost objective and runs inline. Otherwise the production preview uses the checkpoint 1 fixed-charge integer model in a dedicated Node worker with HiGHS 1.16.0. For each eligible driver d and stop s:

- Let x[d,s] be the integer number of passengers assigned and y[d,s] be one if that driver serves the stop, zero otherwise. Enforce y ≤ x ≤ min(driver seats, passengers at stop) × y for each pair, including zero-cost pairs.
- Bound each driver's total x by their seats, each stop's total x by its passenger count, and require exactly K passengers across all pairs. Minimize the sum of detourSeconds[d,s] × y[d,s].
- When K fills every seat, require activations with enough capacity for each car. When K serves every rider, apply the same bound to each stop. For a full car or stop with demand `D`, each activation can supply at most its capacity `u`. The minimum activation count is `ceil(D / max(u))`. Summing `ceil(u / k)` over the used pairs gives an integer at least `ceil(D / k)` for each integer unit size `k`. These inequalities strengthen the relaxation without changing any feasible assignment.
- Use stable driver, stop and passenger ordering, a pinned deterministic solver configuration, and expand seat counts into individual assignments. Recompute seats, eligibility, coverage and the distinct-stop total before publication. Retain the existing greedy comparison and score its assignments by the same rule.
- Publish an optimal plan only with an exact cost proof at K. Worker admission, startup, queueing, both solve phases and delivery share a limit of three seconds with one second reserved in the absolute preview deadline. One active job and two queued jobs share the worker per process. Duplicate trips, overload and missing proof return retryable HTTP 503 `MATCHING_UNAVAILABLE`. Expiry cancels a running job. Inline flow uses the same cutoff as the worker. Matching checks that cutoff before dispatch and again before accepting the result, including the greedy comparison. The [offline solver gate](../WORKPLAN.md#shared-pickup-solver-gate) passed before integration.

**Preview, Save and reload.** The address algorithm adds `+shared-stop-1` to the checkpoint 2 identifier and continues to use `address-evidence-4`. The versioned optimal and greedy results add `pricing: "shared-stop-v1"` and a charge list. A charge contains the driver, a stop ID, the participating riders in that car and one detour cost. The stop ID is the lowest active passenger UUID at that coordinate for the preview's version. No coordinate or private routing detail is serialized in the charge. Each assignment retains its existing individual detour estimate.

Save reconstructs eligible edges from the frozen evidence, validates the seats and assignment estimates, derives the actual car–stop pairs from the assignments, and independently prices each pair. It rejects extra, missing, duplicate and mispriced charges, including zero-cost pairs. In the existing keyed transaction it copies the individual assignments and atomically sets the committed-preview reference. The immutable optimal result is the only stored charge list for that committed plan. Reload reads that list alongside the saved seat assignments, checks its stop membership against the roster, and derives the total from the charges. The dashboard query selects the public summary and charges without loading private evidence. Cached Preview checks both the optimal and greedy charge lists against stops derived from the active roster coordinates in the same snapshot. This check also applies to a concurrent winner. Coordinates stay on the server. Driver cards show seats, a pickup label and its detour, and the riders in that car. The total reads “Sum of pickup-stop detours.” [Save](../src/trips/commit.ts) · [Dashboard read](../src/trips/service.ts)

Previously saved plans display under their original scoring rule and their success receipts replay the original result. Pending per-passenger previews use the same-version fresh Preview recovery flow. The pre-workspace evidence-2 Save contract keeps its historical validator. Zone trips continue using zone costs.

**Delivery and acceptance.**

1. Prototype the pinned solver worker offline on already canonical fictional inputs. Apply the workplan benchmark gate before coordinate integration. Check the four-versus-seven-minute example, forced split RT-05, surplus passengers, distinct coordinates with identical labels, exact-limit and zero-cost edges. Use a small exhaustive passenger-assignment oracle to compare maximum coverage and minimum distinct-stop cost independently. Benchmark duplicate-heavy and all-distinct 20-driver/50-passenger rosters, including competing previews. Record proof completion, latency and deadline failures.
2. Integrate coordinate-owned observations and verify the coordinate merge and withdrawal fixture RT-04, including no-route conflicts. Count provider calls on warm rematch and on a second rider added at a known stop. Expect zero new cells when all needed legs are present.
3. After the prototype meets the product's preview budget, integrate versioned publication, Save, receipt replay and display. Exercise PostgreSQL and Chromium through preview, save, reload, withdrawal and rematch. Check older saved totals, pending-preview recovery, seat counts and per-driver charges. Record the measured operational limits and student review before enabling the feature.
4. Measure fresh Preview from route handler entry through the decoded response, including PostgreSQL and HTTP matrix dispatch to the loopback provider. Run the solver families with 20 drivers and 50 passengers. Before timing, verify that each workload fingerprint matches its independently proved OR-Tools reference objective. Compare maximum coverage and minimum total cost against that reference after reading the Preview response. Keep both objective pairs per seed. Use isolated cold-routing trials for the latency gate, and exercise contention separately. A failed computation can hand off settled trip-local cells to an overlapping lookup. A sequential retry after the failure has unwound needs fresh cells when no published evidence covers them. The retry check counts both attempts with the cross-trip store disabled. [Checkpoint 4 evidence](EVIDENCE.md#shared-pickup-checkpoint-4-integrated-verification)

Shared-pickup pricing uses the current per-stop limit and permits splits between cars. The route-wide limit and live inter-stop credit allowance in ISSUE-105 and ISSUE-107 are separate decisions for whole-route pricing.

## 13. Proposed: reuse of known places and driving times

**Historical design record.** Revision 4 predates the retirement of organizer workspaces, organizer saved places and cross-trip driving-time reuse. The guest place pass remains available as documented in section 13.10. See the [current contract](#current-organizer-access-and-reuse) for behavior on main. The student requested this on 2026-11-26. GroupRide trips are expected to repeat the same venues and participant addresses, and Geoapify credits are the main operating constraint. This section works with today's matcher and does not change matching or saved plans.

Two reviews shaped it. Revision 2 answered an independent agent review of revision 1 (V1–V11). Revision 3 answered the [technical review of revision 2](EVIDENCE.md#technical-review-of-reuse-revision-2) (ISSUE-113, W1–W12). Revision 4 answers the [independent technical review of revision 3](EVIDENCE.md#independent-technical-review-of-reuse-revision-3) (X1–X6). 13.12 lists every issue and its resolution.

### 13.1 What costs credits today

| Activity | Credits | Code |
|---|---|---|
| Address search | One autocomplete request per pause in typing (300 ms debounce), about 1 credit each. Scripted selections dispatched one request with uninterrupted typing and three with two pauses. [SC-14 measurements](EVIDENCE.md#reuse-0-measurement-checkpoint) | `src/app/locations/LocationPicker.tsx`, `src/locations/geoapify.ts` |
| Driving times | `max(s, t) × min(s, t, 10)` base credits per matrix request, plus distance surcharges. A cold 20×50 preview costs about 570. Reuse is trip-local and keyed by location ID. | `src/trips/address-preview.ts`, `src/routing/matrix.ts` |

Every selection receives a new random location ID, so "the same place" can only be recognized by coordinates.

### 13.2 Goals, guarantees and non-goals

**Goals:**

1. Avoid refetching a directed coordinate pair that the same organizer observed within the freshness window.
2. Let the organizer re-select a known place without a provider search, with no weaker wrong-building protection than provider search.
3. Let a returning invitee re-select their own earlier address without a provider search.
4. Reveal no address, and no fact about an organizer's other trips, to anyone who could not already see it.

**Guarantees (testable):**

- **Credits.** For a given roster and trip evidence, a preview's **predicted base credits** never exceed what today's planner would predict using **today's rules alone**: ID matches and identical endpoints, with no coordinate or store reuse (13.7). Actual spend can still differ, through distance surcharges, retries, concurrent misses or expiry.
- **Reuse writes never fail anything.** Store writes, saved-place writes and pass creation never fail or delay a preview or registration beyond their time boxes.
- **Store reads fail before spending.** A store **read** failure returns the same retryable database failure as any other read, before any credits are spent (13.6).

**Non-goals:**

- Participant accounts.
- Sharing between organizers.
- Merging nearby coordinates.
- Cheaper first-ever lookups.
- Section 12's inter-pickup legs. Those exceed today's 1,100-leg evidence limit and need their own schema and benchmark gate.

### 13.3 Organizer workspace and who may use it

At the time of this workspace proposal, trip links authorized organizer access and creation was anonymous. This historical assumption was superseded by [section 14](#14-organizer-accounts-and-trip-recovery).

**Sessions.**

- **Creating a workspace.** The trip creation page calls `POST /api/workspace` with `{"action":"bootstrap"}` before enabling creation. Without a valid session cookie, this creates a workspace and a session. With one, it returns the existing workspace.
- **The cookie.** It holds a 256-bit session secret: `HttpOnly`, `SameSite=Strict`, host-only with path `/`, and `Secure` over HTTPS. Only its SHA-256 hash is stored. The browser cookie persists for up to 365 days from issuance.
- **Concurrent first tabs.** The browser serializes the call across tabs with the Web Locks API (`navigator.locks`). The second tab then sees the cookie the first one set. Where Web Locks is unavailable, two simultaneous first tabs can still create two workspaces; this is a documented residual, covered by SC-10.
- **Ownership is fixed at creation.** Trip creation requires a session (409 `WORKSPACE_REQUIRED` otherwise; the page creates one and retries). The trip's `workspace_id` is written in the same keyed transaction as the trip, from the session at first application. A same-key replay returns the original receipt, so ownership never changes, even if the cookie has changed since. Pre-migration trips have no owner and cannot access a workspace store.

**Who may use what.** Only a valid session whose workspace matches a non-null `trip.workspace_id` owns the trip.

| Requester for a trip | Workspace store, read and write | Saved places | Estimate details shown (13.8) |
|---|---|---|---|
| Owner | Yes | Yes | Full: per-origin counts, request and credit metrics, and observation dates |
| A different workspace, or no cookie (including the owner after clearing cookies, until recovery) | **No**: the preview behaves exactly as today | No | **None**: the plan, estimated detours and attribution only |
| Guest, through an invite | No | No | None; guests never see summaries |

- **Previews.** A preview requested by a non-owner skips both store reads and store writes. If its result becomes the stored winner for that version, the owner later sees a correct preview that simply didn't use the store.
- **Stored winners and saved dashboards.** These are shown to non-owners the same way, with no counts, credit metrics or dates. This holds on every trip version and after reload, so an estimate inherited as `trip` origin in a later rematch cannot reveal its earlier date (X3). Apply this rule on the server to every ownerless trip, including a pre-migration trip and a trip whose workspace was purged. Both retain the plan, estimated detours and attribution.
- **Residual.** A trip-link holder can still infer that the store was used from a fast first preview with zero fetches. This is accepted and documented: it shows only that the owner saw this trip's own coordinates before, and those addresses are already visible to a link holder.

**Recovery and revocation.**

- **Recovery codes.** A separate recovery code is shown once on request, and only its hash is stored. Redeeming it in another browser creates a **new** session for the same workspace, so several browsers can hold their own sessions.
- **"Rotate recovery code"** invalidates the previous code.
- **"Sign out other browsers"** deletes every other session.

The same endpoint accepts `recover` with a code in the JSON body and the authenticated actions `rotate` and `revoke`. Rotation and revocation also require `expectedWorkspaceId` from the workspace displayed at click time. The service compares it with the locked session’s workspace before making the change. On a mismatch it returns `409 WORKSPACE_CHANGED`. The page refreshes the current workspace and waits for a new click. Migration `007_workspace_recovery_version.sql` adds a per-workspace counter. A rotation increments it in the same locked write that replaces the recovery-code hash. Immediately before dispatching a rotation, the client reads the authenticated workspace’s current version with `GET /api/workspace?recovery-version`. The browser verifies that the version response names the workspace captured at click time. A mismatch refreshes the workspace and requires a fresh click before any rotation POST. The POST carries the fixed value in `expectedRecoveryVersion`, an integer from 0 through 2,147,483,647. A stale write returns `409 RECOVERY_VERSION_CHANGED` with the current version from under the workspace lock. The browser uses it for display ordering and waits for an explicit new click. Tabs share start and finish notices through browser storage events, with BroadcastChannel as a sender fallback when local storage is unavailable. Notices carry the workspace ID, request ID and observed version when available. A tab hides the code for that workspace while a rotation is pending, discards potentially invalid codes after an uncertain result, and ignores successful replies older than the highest version it has seen. A remote rotation with no finish notice becomes uncertain after a bounded wait. It uses the origin and host guards before processing an action. The trip creation service verifies the session inside keyed work, after receipt replay. A missing or revoked cookie returns a receipt-free `409 WORKSPACE_REQUIRED`, so the caller can establish a session and resend the same key. The browser pins a draft and its pending create key to the workspace it observed and sends that ID in `X-GroupRide-Workspace`. On first application, a different authenticated workspace returns receipt-free `409 WORKSPACE_CHANGED`. The browser preserves the draft and requires **Use current workspace** before submission for that workspace. API callers can supply the same header to pin their requests. The header is an expectation, and the cookie authorizes the operation. Stored receipts replay before this check. Same-origin tabs notify each other of workspace changes without sharing credentials. Workspace operations lock and recheck the session under the workspace row lock. This serializes new trip ownership with revocations.


### 13.4 Components

| Component | Saves | Visible to | Phase |
|---|---|---|---|
| **A. Workspace driving-time store** | Matrix credits for pairs the owner's earlier trips observed | Nobody: server-internal | REUSE-1 |
| **B. Trip-local coordinate reuse** | Matrix credits when a second person registers at a known address in the same trip. Prevents new conflicting estimates (ISSUE-108, partly). | Nobody | REUSE-1 |
| **C. Workspace saved places** | Search credits for venues and organizer-entered participants | The owner's sessions | REUSE-2 |
| **D. Guest place pass** | Search credits for returning invitees | Only the guest's browser | REUSE-3 |
| **E. Autocomplete response reuse** | Repeated query text | Server-internal if implemented | Deferred at REUSE-4. [Decision](EVIDENCE.md#reuse-4-autocomplete-cache-decision) |

### 13.5 Data model (proposed migration `006_reuse.sql`)

```sql
CREATE TABLE workspaces (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  recovery_hash text        UNIQUE,                 -- NULL until a code is issued
  last_used_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workspace_sessions (
  secret_hash  text        PRIMARY KEY,
  workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  last_used_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE trips ADD COLUMN workspace_id uuid REFERENCES workspaces (id) ON DELETE SET NULL;

CREATE TABLE travel_times (           -- A. coordinates only; never returned by any API
  workspace_id   uuid             NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  routing_policy text             NOT NULL,
  from_point     text             NOT NULL,   -- exported coordinateKey(): JSON.stringify([lon, lat])
  to_point       text             NOT NULL,
  seconds        double precision NOT NULL CHECK (seconds >= 0 AND seconds <= 1000000),  -- the evidence validator's ceiling
  observed_at    timestamptz      NOT NULL,
  PRIMARY KEY (workspace_id, routing_policy, from_point, to_point),
  CHECK (from_point <> to_point)
);
CREATE INDEX travel_times_observed ON travel_times (observed_at);

CREATE TABLE saved_places (           -- C. owner-entered places only
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  provider     text        NOT NULL CHECK (provider IN ('fixture', 'geoapify')),
  kind         text        NOT NULL CHECK (kind IN ('venue', 'participant')),
  point_key    text        NOT NULL,
  snapshot     jsonb       NOT NULL,        -- snapshotBodySchema
  last_used_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, kind, point_key, snapshot)
);

CREATE TABLE place_passes (           -- D. browser-generated secret; hash only
  pass_hash    text        PRIMARY KEY,
  provider     text        NOT NULL CHECK (provider IN ('fixture', 'geoapify')),
  snapshot     jsonb       NOT NULL,
  last_used_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON workspaces, workspace_sessions, travel_times, saved_places, place_passes TO groupride_app;
```

**Freshness and deletion are separate:**

| Data | Used while | Deleted after |
|---|---|---|
| Driving time | `observed_at ≥ now − maxAge` (30 days proposed) | `maxAge + 7 days` |
| Saved place | Always | 365 days unused (proposed) |
| Pass | Used within 180 days. Expiry is checked **before** `last_used_at` is refreshed. | 180 days unused |
| Workspace and its sessions | — | 365 days unused. Purge removes dependent rows before deleting the workspace. |

**What the deletion ages cover.** They apply only to the reuse tables. A place or an observation copied into a trip's own records (participant snapshots, preview evidence, saved plans) stays there under the existing retention, until the offline reset (ISSUE-045). **When deletion happens.** It is opportunistic: cleanup starts at the next server startup or reuse write after an age passes. A backlog can require several passes. An idle app has no fixed deletion date. A guaranteed date would need a scheduled job, which is part of the ISSUE-109 decision.

**Purge.** Cleanup runs globally at fixture startup and on reuse writes. Each pass deletes up to 1,000 expired rows per reuse table, oldest first. It locks eligible idle workspaces and checks that their travel times, saved places and sessions have drained before deleting them. Remaining dependent rows keep the workspace for a later pass. The offline reset truncates the reuse tables and saved-place deletion records in its existing transaction and refuses to run while the app is connected.

**Generation binding.** Every reuse write runs under the shared dataset lock and first reads `dataset_generation`. If the value differs from the generation captured when the work began, the write is discarded. Holding the lock after a reset proves nothing on its own; the generation comparison does.

### 13.6 Driving-time lookup

**Resolution order.** For each required pair, the preview stops at the first hit. Each source is recorded as the leg's **origin** (13.8):

1. **`trip`: this trip's evidence by coordinates.** Use section 12.3 to merge the **unfiltered** validated candidate and then expand it under the current roster's logical IDs. A legacy ID match contributes to the matrix baseline but cannot override the authoritative physical observation.
2. **`local`: identical endpoints.** Resolve locally.
3. **`store`: the workspace store.** Only when the requester owns the trip (13.3) and `maxAge > 0`. The query takes rows for that workspace and policy with `observed_at` between `now − maxAge` and `now + 5 min` (allowing clock skew). Rows outside that window are misses.
4. **`fetched`: the provider**, through the credit-guaranteed planner (13.7).

**Before the permit.** The preview reads trip evidence and workspace hits before deciding whether it needs a routing permit. A fully covered preview takes no permit. Keep workspace hits separate until the handoff merge. For a given leg, validated stored trip evidence takes precedence over settled trip handoff, and either takes precedence over the workspace store. A confirmed trip-local no-route counts as a complete observation and cannot be replaced with a finite workspace estimate.

**Lookup handoff and publication.** Live preview reads register interest as soon as they know the trip, roster version and routing policy. While a lookup is pending, an exiting routing holder or covered publisher leaves its settled trip observations available to lookups for the same trip and policy at the same or a newer version. A new lookup also inherits cells retained by overlapping older lookups, preserving the source version used for precedence. Covered peers contribute their own observations until the group exits. A successor filters the handoff against its roster and merges it ahead of workspace estimates. Older versions retain the ordinary supersession rules.

A covered caller overlapping same-version routing waits for either holder exit or verified publication within its original deadline. It uses the version's commit signal even if verification occurred before the wait began. A fully covered caller whose lookup overlaps a recorded publication rereads the winner even when there is no routing holder. The read-only check validates the current roster version and avoids recomputation and the trip write lock. If a covered caller was admitted first, routing callers wait for publication before competing for a permit. The first acknowledged commit or fresh read of the durable winner wakes both kinds of waiter to verify the winner in PostgreSQL. If a holder exits without a winner, eligible settled cells remain available for the next computation. Publisher cleanup and commit notification are separate.

**Roster edits and settled observations.** Address edits record the replaced routing point in the same transaction. Migration 009 keys those revisions by the version that replaced the point, including repeated uses of the same location ID. A candidate must start at or after each recorded participant's registration or upgrade baseline. The first replacement after the candidate version provides the expected old point. If there is no later replacement, the current point is the expected one. Older unverifiable candidates rebuild cold. History stores location IDs, provider references and coordinates until reset. Coordinate expansion applies to both validated stored candidates and settled handoff, including eligible legs for zero-seat drivers.

**Cold requests.** A directed coordinate pair shared by the pickup and venue batches is sent once. The decoded time and observation timestamp are copied to each logical pair before projection.

**The store read.** It is one parameterized `unnest` query against the primary key, in a short `READ ONLY` transaction with the dataset lock, bounded by the preview deadline. If it fails, the preview returns the normal retryable database failure before anything is dispatched. This is a deliberate choice for credits over availability: a preview that cannot read the database is unlikely to publish.

**Batch persistence.** Every adapter, the fixture adapter included, calls `onBatch(cells, observedAt)` once a batch has decoded and validated:

- The decoded batch is reported **before** the abort check. Supersession stops only further dispatch; a deadline abort can still lose an in-flight batch, and that is accepted.
- The hook synchronously hands cells to the permit and collects them in memory for optional persistence. Routing dispatch and publication run before this SQL.
- After the preview publishes or otherwise exits, release the routing permit. If more than 500 ms remains, upsert the settled finite cells in one 200 ms transaction under the generation binding (13.5). This bounded write finishes before the HTTP response so a healthy sequential request can reuse it. Write failures are counted without changing the preview outcome. At 500 ms or less, skip the upsert.

The upsert also repairs a future-dated corrupt row:

```sql
ON CONFLICT (workspace_id, routing_policy, from_point, to_point) DO UPDATE
  SET seconds = EXCLUDED.seconds, observed_at = EXCLUDED.observed_at
  WHERE EXCLUDED.observed_at > travel_times.observed_at
     OR travel_times.observed_at > now() + interval '5 minutes'
```

**Not shared:** confirmed no-route results stay trip-local.

**REUSE-1.2 implementation boundary.** The production workspace store is enabled for fictional fixture trips. The counting loopback Geoapify adapter can exercise it only through the test adapter seam on the designated test database. The default Geoapify adapter has no cross-trip store access. Fixture freshness defaults to 30 days and `GROUPRIDE_TRAVEL_TIMES_MAX_AGE_DAYS` accepts integers from 0 through 365. Zero or an invalid setting disables shared reads and writes. Fixture startup attempts bounded cleanup with a temporary pool. The optional write also runs bounded cleanup. Workspace writes recheck the session and trip owner after comparing the captured dataset generation.

REUSE-1.4 stores logical origins and physical matrix metrics in the preview. Display reads validate the summary before returning estimate details to a verified owner.

### 13.7 Credit-guaranteed request planning

The planner resolves the remaining required pairs into three candidate request plans and prices each with the documented formula:

| Plan | Fetches | Purpose |
|---|---|---|
| **P0 · Pre-reuse baseline** | The pairs left after **steps 1 and 3 only** (ID matches and identical endpoints), grouped by destination ID into pickup and venue rectangles as in the design-pivot batcher. Neither coordinate reuse (step 2) nor the store (step 4) is applied. | Defines the guarantee |
| **P1 · Residual** | The pairs left after steps 1–4 | Cheapest when hits are aligned |
| **P2 · Covering** | The Cartesian product of remaining physical sources and targets in each family (pickups and venue). Split source rows to keep every request at or below 1,000 cells. | Avoids fragmentation |

- **Choice.** The plan with the lowest predicted base credits is sent. On a tie, the order of preference is P1, P2, P0.
- **Guarantee.** Because P0 is always a candidate, predicted base credits never exceed today's. Two reviewed counterexamples show why P0 must be computed before **any** new reuse:
  - 16 drivers missing the same 20 pickups plus 4 missing all 50 cost **400** under P0. One scattered store hit per driver raises both P1 and P2 to **500**.
  - On a roster where today's batches cost **424**, coordinate reuse alone fragments the rows, giving 500 for the residual and 520 for the covering plan, even with an empty store. Revision 3 applied step 2 before P0 and so lost this case (X1).
  - For 20 drivers and 16 active pickups, one of them at the venue, moving the shared cell into the venue family would split the baseline pickup rectangle and raise the prediction from **181** to **196** credits (ISSUE-131).
- **Precedence.** When P0 or P2 refetches a resolved leg, that leg keeps its previous value and timestamp in the preview. The fresh result can refresh the eligible workspace store. When P0 sends a directed coordinate pair twice, the first cell supplies every logical alias. Later copies and padding are decoded and counted for pricing without creating another logical observation. A coordinate copy made by an in-flight preview stays eligible for matching across handoffs. Until that observation appears in published evidence, the copy stays outside P0's ID hits, even when the next preview sees the copied key directly.
- **Prediction recorded.** REUSE-1.3 passes the selected plan's exact rectangles to the Geoapify adapter and records the plan, shapes, physical cells and predicted base credits in the existing opt-in evaluation telemetry. Its prediction uses Geoapify's [base matrix formula](https://apidocs.geoapify.com/docs/route-matrix/#pricing) and excludes distance surcharges. Fully covered previews record zero cells and credits. Fixture routing keeps its existing offline lookup. Section 13.8 defines durable metrics and public projection for REUSE-1.4.

### 13.8 Summary, provenance and validation

Logical provenance (which source answered each leg) and physical cost (what was requested and billed) are recorded separately, so neither can be inferred from the other.

- **Evidence schema `address-evidence-3`** adds an `origin` field (`trip`, `local`, `store` or `fetched`) to each **required** leg. Version 2 stays readable for reuse and commit. The latest schema records origins for dormant retained legs as well, and a later preview treats published provider legs as trip observations.
- **Summary version 2** (a discriminated union with version 1) has:
  - **logical counts** by origin, which sum to the required legs;
  - **physical** `requests`: the list of dispatched rectangle shapes `[sources, targets]`;
  - `predictedBaseCredits`;
  - `observedFrom` and `observedTo` over all provider-origin legs.
- **Logical and physical are validated separately (X2).** Logical counts are recomputed from the required legs' origins. Physical fields are checked only against themselves: `predictedBaseCredits` must equal the formula summed over `requests`, and each shape must be within provider limits. **No rule relates cells to fetched legs.** Coordinate deduplication legitimately makes cells fewer than legs: one driver and two passengers at one address need 5 logical legs from 3 cells. Handed-off cells from a superseded preview make legs `fetched` with no dispatch of this preview's own.
- **Commit check.** `assertSummaryMatchesEvidence` recomputes **every** logical count from the version-3 origins. Shifting one leg between `trip` and `store` fails, even with the sum unchanged.
- **Owner display:** "N reused stored estimates" (not "from earlier trips", since a batch from a superseded preview of the same trip also lands in the store), the credit metrics, and observation dates.
- **Non-owner display (X3):** the plan, each assignment's estimated detour, the total and the provider attribution, which licensing requires. **No** origin counts, request or credit metrics, or observation dates, on any trip version, stored winner or saved plan.
  - Revision 3's redacted date range is withdrawn: an estimate first used with origin `store` is inherited as `trip` on the next rematch, so the range would reveal its earlier date.
  - Only verified owners receive the estimate details, including when the database contains a pre-upgrade summary. The address dashboard provides `canViewEstimate` even before Save. A newly accepted dashboard that removes access strips the current preview's estimate, keeps its public plan, and invalidates pending preview responses. Every accepted preview is also projected against the latest dashboard visibility.
  - The preview API includes credits for the routing provider and the venue and active participants' address sources. The browser uses the same attribution rules for linked credits.

### 13.8a Compatibility across the upgrade

The current address algorithm identifier combines the solver, `address-evidence-4`, routing policy, `detour-rounding-2` projection revision and `shared-stop-1` pricing revision. The projection rounds the computed difference directly, preserving eligibility just below half a second. The public summary and routing policy retain their previous formats.

- A pending evidence-3 or coordinate-only evidence-4 preview returns `ALGORITHM_CHANGED` on Save. The dashboard asks the organizer to click **Preview** before saving. Requesting Preview again computes the plan with canonical evidence at the same trip version and can reuse the legacy preview's validated legs.
- An already saved plan under the prior identifier stays readable, and its original success receipt still replays.
- The pre-workspace evidence-2 compatibility path still accepts its supported identifier and untagged summary. Save validates with the historical projection and records the preview's own identifier. Its validated observations remain eligible for reuse under the same routing policy. Other solvers or policies return `ALGORITHM_CHANGED`.

### 13.9 Workspace saved places

REUSE-2 enables saved-place storage and reuse for the fixture provider. Live Geoapify cross-trip retention remains gated by ISSUE-109. The browser requests the scoped list when a query settles, keeps it in picker memory, and falls through to provider search if the list is unavailable. Workspace switches and loss of trip ownership discard the picker state. Venue list, select and delete require the draft’s expected workspace ID. Requests whose verified session names a different workspace return `WORKSPACE_CHANGED`, clear the picker data and require confirmation before the draft can see the new workspace’s places. Participant deletion, like listing and selection, requires an owned address trip.

**Saving.** A selection attached through an organizer route **by the owner** is upserted after the keyed mutation commits. This runs as post-response work (Next.js `after()`, documented in `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`), in its own transaction with a 50 ms per-statement lock cap, a 200 ms total budget and the generation binding. It is capped at 500 places per workspace, evicting the least recently used. Invite-route selections are never saved. The callback receives the verified snapshot and dataset generation only after acknowledged commit. Its data stays outside the HTTP response and the durable receipt. A failed callback leaves the original attachment available in the trip.

**Choosing a saved place is explicit, never inferred from text.** This avoids the wrong-building risk of text-matched tokens (W3: a search for `12 Example Road` must not yield `112 Example Road`):

1. The owner's picker loads the workspace's places with `GET /api/workspace/places`, which needs the owner session. Venue searches get `kind = 'venue'` and need **no trip**, so a saved venue can be chosen while creating a trip. Trip-scoped searches also get participants, and only for an owned trip.
2. Typing filters this list in the browser for display. The list contains the saved-place ID, display text and address components used for strict matching. **Free text never produces a token.**
3. Selecting a place by ID calls `POST /api/workspace/places/{id}/select` with the purpose and scope. For a venue the scope is null, matching today's venue tokens. For a participant the scope is an owned trip. The server checks the session, the workspace, the provider and, for participants, trip ownership. It then issues a fresh token through the existing `signSelection`. Attachment verification is unchanged.

**When to skip the provider.** The picker withholds the provider search, and so the credit, only while a saved place is a **strict match** for the typed text:

- The text is classified with the existing `classifyLocationQuery`, and ambiguous text raises the same clarification as today.
- **Numbered addresses.** The normalized saved street line must begin with exactly the query's house number followed by a space. After separating inline locality and removing a trailing unit, the remainder's `streetKey` must equal the query's, and any given locality must pass `matchesUsLocality` against the saved city, state and postcode.
- **Named places.** The normalized saved label must equal the query's name. If the query supplies a city or other locality, it must pass `matchesUsLocality` against the saved place. Without a locality, only a single saved place with that name may withhold the provider.
- **Anything else** (partial street text, or a substring match such as `12` versus `112`) shows saved places under "Other saved places" but **does not** withhold the provider search. Today's provider filter then runs.
- **Missing structured fields.** If a saved snapshot lacks the fields needed for the check, it is never treated as a strict match.

These rules reuse the pure modules `house-number.ts` and `us-locality.ts` on both client and server. Their checkpoint-D wrong-building cases are rerun against saved snapshots (SC-11).

"Search all addresses" is always available. The owner can delete a saved place.

**Deletion ordering.** Migration 010 records a hash of the deleted place identity and the PostgreSQL snapshot of the delete statement. The record and removal commit together under the workspace lock. A fixture attachment takes a shared transaction advisory lock for the workspace and exact saved place after its receipt insert and holds it through COMMIT. Deletion takes the exclusive lock before starting the statement that captures the snapshot and holds it through its own COMMIT. The separate lock statement allows a delete that waited to see the earlier attachment commit. The optional callback carries the top-level transaction ID from the successful receipt insert. It skips attachments visible in the deletion snapshot. An attachment that commits after deletion can save the place again. The records contain no raw address snapshot. They survive replacement and eviction of an entry and are removed on workspace purge or offline reset.

**Key replacement warning.** Saved selection signs and commits before running the optional address-trip probe. The probe uses its own read-only transaction with a 75 ms budget. It emits the existing warning when it confirms address trips are present. A failed probe leaves the selection successful.

**Live reuse scope.** Keep the original organizer trip and its attached addresses and driving estimates under the existing retention policy. An organizer can reopen that trip and rematch against its observations. Live trips created separately start cold for driving estimates. The cross-trip fixture workflows remain available for verification. [Owner decision](EVIDENCE.md#trip-only-live-reuse-decision)

### 13.10 Guest place pass

**Status: implemented in REUSE-3.** The pass is opt-in and expires after 180 days of inactivity. [Owner decision](EVIDENCE.md#guest-address-opt-in-decision)

**Default off**, because the stored label is visible to the next person using the same browser profile. The checkbox reads: "Remember this address on this device. Anyone using this browser profile will see it."

**Creation:**

- **Before submit.** The browser generates a 256-bit secret with `crypto.getRandomValues` and keeps it **pending** alongside the request key. The pending record also captures the browser’s pickup revision at submission. It sends only `passHash = SHA-256(secret)` with the registration. A retry with the same key resends the same hash.
- **Server.** On first application of the key, the server stores the pass under a savepoint. A failure there is ignored, and the response carries `passSaved: false`. A successful write returns `passExpiresAt` in epoch milliseconds. The receipt holds no secret and a replay returns the original flag and expiry.
- **Success.** A receipt can install a pass only if the browser’s pickup revision still matches the one at submission and the receipt expiry is still in the future or the receipt predates expiry metadata. Installation advances the revision and retires an earlier pass through Forget. An expired receipt or a changed revision completes registration and queues deletion of only the uninstalled pass. When Web Locks are available, tabs serialize the storage comparison and update. Older pending entries can match a legacy pickup by its secret until the first revised choice. If `passSaved` is false, it is discarded and the page says the address wasn't remembered.
- **Failure.** If registration fails terminally, the pending pass is discarded. If the outcome is unknown, it stays pending until the same-key retry resolves it. Before deleting an uninstalled pass, the browser records the cleanup decision alongside the original registration key. Subsequent receipt recovery resumes idempotent deletion. Registration can finish once the browser retains the secret in the Forget queue or confirms deletion. The queue falls back to session storage. If both queue writes fail and deletion remains unconfirmed, the original retry slot retains the secret and cleanup decision.

**Use.** `POST /api/guest/place` with the invitation ID and the following operation payload in the JSON envelope. The pickup secret stays in the payload:

- PostgreSQL sets `last_used_at` when the opted-in registration saves the pass. An explicit successful use for another invite refreshes the timestamp using the server clock. Opening an invite leaves the timestamp alone.
- The server checks expiry **before** refreshing the timestamp, so an expired pass cannot renew itself. Expired rows are removed in bounded batches during existing reuse maintenance and after a new pass is saved. Migration 011 indexes the expiry scan.
- A fresh pass for a different provider returns `409 GUEST_PASS_PROVIDER_MISMATCH` without refreshing it. The browser keeps the pass so it can be used on a compatible invite or forgotten from the current one.
- It returns the pickup label, source credit and renewed `expiresAt` with a fresh token scoped to the **invite ID**, which is what invite registration verifies (`scopeId`).
- The browser checks the saved expiry before showing the label and rechecks in an open tab as the pass expires. Renewal preserves the pickup revision. Older saved entries without an expiry show a generic Use button until explicit use returns server expiry and confirms the current label.
- Unknown, expired and forgotten passes all get one generic response, and the browser drops the entry.

**Forget**, also offered on Leave:

- The browser retains the deletion credential in a local or session storage queue, replaces the saved pickup with a revision-only record and sends the delete. That revision stays after the queue clears, so an earlier receipt cannot reinstall a pickup into the empty slot.
- If the request fails or the guest is offline, the browser retries on the next visit. The server row expires anyway after 180 days unused.

**Secret handling.** Registration receipts retain the request fingerprint and response, including the `passSaved` flag. The bearer secret stays in browser storage except for the Use and Forget POST bodies. The production handler does not log those bodies. A regression inspects Next fetch spans, metrics and request logs with a synthetic secret.

### 13.11 Latency and savings

| Path | Added work | Basis |
|---|---|---|
| Rematch with no new places | None | L-17: a 20×50 preview reusing all 1,070 times took median 44 ms, worst 61 ms |
| Preview needing new times | One indexed read of at most 1,070 keys and pricing three plans before dispatch, plus a time-boxed write per batch | Provider calls measured at 929–973 ms live |
| Owner picker | One list fetch per page, then filtering in the browser | Replaces 524–2,384 ms provider searches when a place is chosen |

REUSE-0 established the [isolated PostgreSQL baseline](EVIDENCE.md#reuse-0-measurement-checkpoint). Integrated routing and pricing are measured in REUSE-1 and the saved-place picker in REUSE-2.

| Scenario, same owner, within freshness | Today | With components A–D |
|---|---:|---:|
| Separate 20×50 fixture trip, same workspace and coordinates, every required finite observation fresh | A cold matrix plan plus searches | All matrix legs can come from the workspace store. Strict saved-place matches and guest passes can skip autocomplete. |
| Separate 20×50 live trip, same people and venue | ≈ 570 base matrix credits for a cold plan plus searches | A separate trip starts cold for driving estimates. Guests who use a compatible pickup pass skip autocomplete for that pickup. |
| Same trip growing from 49 to 50 passengers, all older legs covered | 21 (20 driver→pickup + 1 pickup→venue) | 21, or 0 if the new address is a known one |
| Second person at a known address in the same trip | 21 | 0 |
| First-ever trip, a non-owner's preview, or a new workspace | ≈ 570 | Unchanged |

### 13.12 Issues and resolutions

**Revision 1** (R1–R18) and the **agent review** (V1–V11) are resolved as in revision 2, except where revised below.

**Technical review of revision 2:**

| # | Issue | Resolution |
|---|---|---|
| W1 | Previews used the workspace of the trip, so a trip-link holder got a preview seeded from the owner's other trips, with revealing provenance. | Reads and writes only when the requester owns the trip. Display is redacted for non-owners, stored winners and saved dashboards included (13.3). |
| W2 | The planner could spend more than today: 500 against 400 in the review's counterexample. | P0 is always a candidate. The guarantee is stated in predicted base credits (13.7). |
| W3 | Substring search could sign a token for the wrong building (`12` against `112`). | Free text never signs. Selection is by ID. Strict-match rules decide only whether a provider search is withheld (13.9). |
| W4 | "Reused from earlier trips" could be false, and aggregate checks couldn't detect a shift between origins. | Per-leg origins in evidence version 3, every count recomputed at commit, physical cost recorded separately (13.8). |
| W5 | Expiry happened only when the same workspace wrote again. Pass expiry was refreshed before being checked. The cache allowed larger values than the validator. Future-dated rows could never be replaced. | Global purge with separate deletion ages. Pass expiry checked before refresh. A 1,000,000-second ceiling. An upsert that repairs future-dated rows (13.5–13.6). |
| W6 | "Never fail a preview" contradicted failing on a store read error. | Goals restated: writes never fail; a read failure fails before spending (13.2). |
| W7 | A lock taken after a reset cannot show that delayed work belongs to the new generation. | Capture the generation, then compare it inside each write (13.5). |
| W8 | The pass secret reaches the server on use and forget; failure states were undefined; defaulting on exposes the label. | Body-only with no logging, and a test. Pending, saved and forget-pending states. Default off (13.10). |
| W9 | Two first tabs could create two workspaces. Replay and ownership were unspecified. Recovery could be neither rotated nor revoked. | Workspace established before any write, serialized with Web Locks. Ownership fixed in the trip transaction. Sessions, rotation and revocation (13.3). |
| W10 | The 21-credit example assumed a 51st passenger, beyond the limit. | The 49→50 fixture (13.11). |
| W11 | "Pay at most once per pair" isn't true: covering refetch, concurrent misses and expiry all repeat payment. | Goal restated as avoiding refetch within freshness. The guarantee is a bound on predicted credits. |
| W12 | Section 12's inter-pickup legs exceed the 1,100-leg evidence limit. | Out of scope here, and recorded as a gate for section 12. |

**Independent review of revision 3:**

| # | Issue | Resolution |
|---|---|---|
| X1 | "Today's plan" was computed after coordinate reuse, which alone can fragment batches: 424 today against 500 or 520 proposed, with an empty store. | P0 uses today's rules only, and both counterexamples are in SC-04 (13.7). |
| X2 | The rule "cells ≥ fetched legs" rejects a valid shared pickup (5 legs from 3 cells). | Physical fields are validated from dispatched shapes alone, and a cold shared-address round trip is in SC-16 (13.8). |
| X3 | A store estimate inherited as `trip` in a later rematch reveals its date through the redacted range. | Non-owners see no counts, metrics or dates on any version, and SC-02 spans two versions and a reload (13.8). |
| X4 | Version-2 previews could not be saved after the upgrade, because the identifier includes the evidence schema. | A committable identifier set, Save records the original identifier, and the upgrade is tested with a real pending preview (13.8a). |
| X5 | Venues could not be chosen before a trip exists. A named venue could withhold the provider without checking a supplied city. | Venue selection takes a null scope, and a supplied locality must match (13.9). |
| X6 | Deletion ages cover only reuse tables, with no fixed date while the app is idle. | Stated explicitly, and a scheduled job is left to the ISSUE-109 decision (13.5). |

**Residual limits:**

- Trips without a surviving owner, including legacy trips, display the plan, detours and attribution.
- A trip-link holder can infer store use from a fast first preview, which reveals only this trip's own coordinates.
- Two first tabs without Web Locks can split a workspace.
- A deadline abort can lose an in-flight batch.
- Legacy conflicting estimates persist.
- The trip snapshot enforces the trusted destination check from ISSUE-062. Shared deployments with personal pickup data still require the membership, access and retention safeguards in section 7.

### 13.13 Acceptance checks

All database checks use the designated PostgreSQL test database and a counting loopback provider.

| ID | Check |
|---|---|
| SC-01 | An owner's second trip with the same coordinates, within `maxAge`, makes zero matrix calls and takes no permit. Its summary shows all legs with origin `store`. Commit and reload succeed. |
| SC-02 | **Same trip, three viewers, two versions.** The same trip is previewed and viewed by its owner, by a different workspace, and by the owner after clearing cookies. Only the owner's preview reads and writes the store; the others skip the workspace store. Then the owner edits the roster, so a store estimate is inherited as `trip`, rematches, saves and reloads. On both versions, on the stored winner and on the reloaded saved plan, non-owner responses contain no origin counts, request or credit metrics, or observation dates, while the plan, detours and attribution appear. Purge the owning workspace in PostgreSQL, confirm the trip survives with a null owner, then repeat the stored-preview and saved-dashboard response checks. Apply the same checks to a genuine pre-migration trip. |
| SC-03 | **Upgrade.** A preview published under the pre-upgrade identifier (evidence version 2, summary version 1) is pending when the new build starts. It still saves, the plan records its original identifier, a same-key replay returns the original receipt, and reload displays it. A preview with another solver or policy is still rejected with `ALGORITHM_CHANGED`. The dashboard and stored-hit reads accept both versions. **Moving one leg's origin from `trip` to `store`, with the sum unchanged, fails the commit check.** |
| SC-04 | **Credit guarantee.** The 400-versus-500 store-hit fixture chooses P0. The 424-versus-500/520 coordinate-reuse fixture, with an empty store, chooses P0 computed by today's rules alone. An aligned-hit fixture chooses P1, and a fragmented fixture chooses P2. Every chosen plan is at most today's prediction, and `predictedBaseCredits` matches the formula over the recorded shapes. |
| SC-05 | `maxAge` exceeded refetches exactly the expired pairs. `maxAge = 0` neither reads nor writes. A future-dated row is a miss and is replaced by the next fetch. Global purge removes another workspace's expired rows. |
| SC-06 | A second passenger at a known address inherits the trip's observation. A no-route is not shared. |
| SC-07 | A supersession hands off settled cells immediately and still stores them on exit if time permits. A trip-local no-route takes precedence over a conflicting workspace hit across versions and when covered and routing callers overlap at the same version. Verify Save and reload in each admission order, when a blocked workspace lookup outlasts a routing holder or covered publisher, and when verified publication wakes waiters before another publisher exits or the routing acknowledgement arrives. A blocked optional write delays neither the next provider dispatch nor publication. A store read failure returns a retryable error with zero provider calls. The fixture adapter fires `onBatch`. |
| SC-08 | **Generation.** Three separate cases: a batch write delayed past a reset is discarded; a superseding preview's late write is discarded after a reset; a post-response saved-place write delayed past a reset is discarded. Reset is refused while the app is connected and empties all five tables. |
| SC-09 | **Isolation.** A stranger's own trip gets no saved places and no store hits. Requests with no session, the wrong session, or a non-owned trip get no places. Invite routes never see or create saved places. |
| SC-10 | **Workspaces.** Two tabs open concurrently with Web Locks create one workspace. Without Web Locks the split is observed and documented. Replaying trip creation after a cookie change keeps the original owner. Recovery creates a new session; rotating invalidates the old code; "sign out other browsers" revokes other sessions. |
| SC-11 | **Saved-place selection.** Typing `12 Example Road` with saved `112 Example Road` does not withhold the provider, and no token is issued without selection by ID. Checkpoint-D wrong-building cases rerun as saved-place cases: house number versus prefix, directional, locality versus city name, numeric venue names. A strict match withholds the provider, and selection by ID attaches through the unchanged verifier. A saved venue can be selected before any trip exists. A saved venue name with a mismatched supplied city does not withhold the provider. |
| SC-12 | **Pass lifecycle:** default off; pending, saved and discarded on each registration outcome; `passSaved: false` path; replay; invite-scoped token; expiry checked before refresh; generic response; forget-pending retry; no secret in receipts, spans or logs. Includes a Chromium flow across two invites. |
| SC-13 | Latency: added p95 for the store read, three-plan pricing, the batch upsert and the places list. Recorded in EVIDENCE. |
| SC-14 | Autocomplete requests per address entry, scripted, to size the search savings and decide on component E. Run in REUSE-0 so the result can shape REUSE-2. |
| SC-15 | Existing suites pass (matching, unit, concurrency, Chromium). |
| SC-16 | **Cold shared address.** One driver and two passengers at the same coordinates: the preview needs 3 cells for 5 logical legs, then saves and reloads with matching counts and credits. |

### 13.14 Proposed delivery

| Step | Scope | Gate |
|---|---|---|
| REUSE-0 · Decide and measure | ISSUE-109 (retention, freshness and deletion ages), ISSUE-112 (pass default off and retention), confirm the workspace model. Run SC-13 (database) and SC-14 (search) as early probes. | Decisions and measurements in EVIDENCE |
| REUSE-1 · Workspace and driving times | Migration, sessions, ownership, steps 2 and 4, three-plan planner with P0 by today's rules, `onBatch`, abort order, evidence version 3, summary version 2, non-owner omission, committable identifiers, generation binding, purge | SC-01–SC-10 for workspace and routing, SC-13, SC-15, SC-16. Finish saved-place assertions in REUSE-2. |
| REUSE-2 · Saved places | Post-commit saving, places list and select-by-ID including trip-less venues, strict-match withholding with the locality rule, delete | Saved-place assertions of SC-08 and SC-09, SC-11 |
| REUSE-3 · Guest place pass | Browser states, endpoints, join and leave UI, logging exclusion | SC-12 |
| REUSE-4 · Component E decision | Defer a separate autocomplete response cache based on SC-14 and the integrated saved-place flows | [Measured decision](EVIDENCE.md#reuse-4-autocomplete-cache-decision) |

Live driving-time reuse is trip-scoped under ISSUE-109. Workspace saved places are fixture-only. Live guest pickup reuse is opt-in under ISSUE-112.

## 14. Organizer accounts and trip recovery

**Local verification passed.** AUTH-0 through AUTH-4 cover the direct loopback pilot through `163e73d`. The [release record](EVIDENCE.md#auth-4-integrated-verification) and [live Resend check](EVIDENCE.md#auth-4-resend-delivery-check) document the tested scope. Shared HTTPS ingress and public operations remain separate. [Delivery sequence](../WORKPLAN.md#organizer-account-implementation-sequence)

### 14.1 Selected experience and boundaries

Use a verified email account, opaque database-backed session cookie, and one immutable owner per claimed trip. No password, organizer username, guest account, organization, co-owner, transfer, or expired-trip history in the first release. Email OTP works on loopback because the user types the code into the originating browser. A new device must be able to reach the same application and database; authentication alone does not expose a local server to the network.

- The home page checks the session before rendering. Signed-out organizers choose **Sign in to get started**. Signed-in organizers see the same active list as **My Trips** and one **Create trip** button that opens a native dialog over the list. The header profile icon opens a dropdown. **View profile** opens the account at `/sign-in?view=profile` with the existing return path. A verified session opening plain `/sign-in` goes to My Trips. A competing sign-in clears the stale form and offers an explicit link to My Trips. Confirmed logout clears the saved return path in that tab. **Sign out** uses the current browser’s verified logout flow and pending-request warning. The profile and trip dashboard arrows use browser Back, with My Trips as the fallback when no prior app entry is available. Opening a profile or completing creation in the list dialog preserves the source page in history. Standalone creation replaces its form. Verified reauthentication from a profile returns through history when the originating path is available. Guests open the invitation directly.
- Enter an email, request a six-digit code, enter it (including leading zeroes), and establish a session. The same flow creates a verified account on first successful verification or signs into the existing account. A successful sign-in returns to a validated same-origin relative return path, defaulting to My Trips. Never redirect to an arbitrary URL.
- My Trips lists only the signed-in organizer's active trips, ordered by departure then ID. Show name, destination label, departure, status, active driver/passenger counts, expiration if set, Manage and Delete. Use 25 items per page with a stable keyset cursor; return an empty state and Create trip action. Load more rereads the requested pages from the start because edits can move trips across an old cursor in either direction. Merge by ID, order by departure and ID, and replace the displayed list only after all requested pages succeed. Each page is a separate read, so concurrent edits during a refresh can require a further refresh. No personal pickup addresses in the list. Opening a trip uses its existing dashboard URL and owner authorization.
- Normal navigation, closing the browser and restarting the app reuse the persistent cookie. New browsers and expired or revoked sessions use the email flow. Sign out of this browser and Sign out all browsers are separate actions, with explicit confirmation for the latter. Guest registration credentials remain independent of organizer cookies.
- Keep trip expiry, invite links, guest status/withdrawal, matching and same-trip evidence reuse as shipped. Account connectivity provides no additional Geoapify credits. Cross-trip routing caches and organizer saved locations from section 13 are outside this scope.

### 14.2 Identity, sessions and delivery decisions

The following decisions address ISSUE-174, ISSUE-176 and ISSUE-177. Use internal UUIDs. Trim outer whitespace, validate an ASCII mailbox and domain (at most 254 characters) and lowercase for both delivery and lookup. Keep dots and plus tags. Explain case folding at signup. A verified mailbox controls the account. Account creation requires successful proof. A lost mailbox leaves only the lifetime of existing sessions. Reassignment can give the new mailbox holder access to active trips. Explain this before signup. The pilot offers no administrative override, transfer, email change, MFA or account deletion.

#### Challenge and admission

Send six random decimal digits (Node `crypto.randomInt`, zero padded) for ten minutes with a five-failure cap. Store a domain-separated HMAC-SHA-256 over an unambiguous tuple of purpose, challenge UUID, canonical email and code. Compare fixed-size MACs in constant time. Issue an independent unguessable challenge per flow. A fresh request with just an email cannot invalidate a different browser's code. **Resend** includes the prior challenge ID from this flow, replaces only that matching active challenge and consumes the usual send budget. The email and form display the same short, non-secret request label and issuance time. Verify only the selected challenge. Delayed mail cannot reactivate a replaced code.

| Rolling limit | Scope and admission |
|---|---|
| Send | Per mailbox 1/60 seconds, 5/hour, 10/day. Per source 20/hour. Per sender 100/day. Charge all admitted sends including failures. |
| Verify | 60/hour per source, 20/hour per mailbox for matching live challenges. Five wrong codes exhaust one challenge. Count a correct submission in the rolling limits. |
| Invalid input | After host/origin and transport size checks, charge malformed send/verify bodies and unknown, exhausted, mismatched, superseded or expired challenge attempts only to the respective source bucket. Return 400 for malformed syntax or generic 401 for invalid proof. Never debit a victim's mailbox or a different challenge for these. |
| Denial | Reject over-limit requests with 429. Charge source once when admitted by its own limit, including when another bucket denies. A denied request cannot change a code, use delivery budget or extend the full bucket's window. Return the same responses for registered and new mailboxes. |

Take the shared dataset guard and lock the relevant limiter scopes in sorted, deduplicated order using transaction advisory keys (reserved two-int namespace with first integer 1196575045, distinct from dataset and bigint mutation keys). Compare full subject digests even if lock IDs collide. Lock challenge rows next. Sample PostgreSQL `clock_timestamp()` after waits, count events in `(t - window, t]` and insert admitted events at t on the same client. For each full window find when enough oldest events age out to admit one more. Send `Retry-After` as the ceiling in seconds of the longest applicable wait, minimum one. Commit counted denials and wrong-code increments before responding. Cleanup uses the same scope locks and deletes only events at least 24 hours old, in bounded batches. Restart preserves events. [PostgreSQL clock functions](https://www.postgresql.org/docs/18/functions-datetime.html)

For direct connections use the trusted socket peer. The only proxy mode accepts a single overwritten client-IP header from one configured, network-enforced trusted proxy that strips incoming copies and blocks direct clients. AUTH-0 verifies peer provenance at the actual Next.js ingress. Ignore arbitrary forwarded chains. Reject malformed proxy configuration at startup. Parse IP literals, collapse IPv4-mapped IPv6, canonicalize IPv6, bucket IPv4 by address and IPv6 by /64. Missing trusted source on loopback shares one unknown bucket. In proxy mode reject missing or invalid provenance before delivery. Shared networks, anonymous sends, the unknown bucket and global exhaustion can still delay legitimate sign-ins. Preserve existing sessions and live challenges during send throttling. Require upstream abuse controls and a reviewed sender budget before public use. [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

#### Browser session transitions

Use 32 random bytes encoded base64url in one HttpOnly host-only cookie, Path=/, SameSite=Lax. Store only its SHA-256 digest in PostgreSQL. HTTPS uses Secure and `__Host-groupride-session`. Explicit loopback HTTP uses `groupride-local-session-<port>` and a dedicated hostname per trust boundary. Ports alone provide no cookie isolation. Require separate browser profiles or distinct dedicated hostnames for concurrent instances with different trust or datasets. Never accept a local cookie on the HTTPS deployment. [Cookie scope and concurrent responses](https://www.rfc-editor.org/rfc/rfc6265)

Only successful email verification sets the cookie. Only successful current-browser and all-browser sign-out clear it. All other responses, including 401, middleware, library callbacks, reads, activity and redirects, emit zero session cookie headers. At login set Max-Age to the remaining **90-day absolute** lifetime, rounded down. The database enforces the shorter idle deadline on every access. A stale cookie can outlive an idle session and grants nothing. This removes all refresh response races and a dropped activity reply cannot shorten the cookie. [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

1. Serialize verification, switching and both logout actions under one origin-wide exclusive Web Lock from preflight through response consumption and fresh session readback. Require Web Locks and writable shared origin storage for these browser transitions. On unsupported browsers show a compatibility message and offer a supported browser. A tab must never emulate mutual exclusion with a read/write storage race. [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
2. Store a non-authorizing generation, transition state and public session instance UUID in shared storage, plus the pending attempt UUID during verification. Keep the intended email in the initiating tab's memory. Generate a fresh instance UUID at verification, separate from the cookie secret. Before dispatch re-read the generation and probe the server under the lock. Bind verification to the instance seen at code request (or explicit signed-out state), and logout to the displayed instance. Reject stale queued actions and demand a fresh click. Bind the pending transition to a fresh attempt UUID sent with verify and recorded on its session. Broadcast pending state before dispatch and blank all private views. External session transitions invalidate sign-in challenge details, email and code inputs immediately and fence late form responses.
3. Compare expected instance against the actual cookie session under lock on the server. Require the current instance for switch and both logouts. A mismatch returns 409 SESSION_CHANGED without any cookie or revocation. Revoked/absent current-session logout may return idempotent 204 with no cookie write if already signed out. Revoke the old session in the same transaction as issuing a replacement. Concurrent switches from one live session yield one winner. Concurrent signed-out tabs serialize in the browser even if both started requesting codes before either verified.
4. After success or lost acknowledgement probe GET session with cache disabled. Accept login only when the server reports the pending attempt and intended mailbox, then persist the confirmed instance and publish the new generation. If the old instance remains, the new login is unconfirmed. If no cookie arrived, request a fresh code. Never replay a consumed code. Confirm logout when the expected session is absent and no replacement is active. Retry an uncertain logout only against the original instance. On probe outage or abandoned lock, keep the UI masked and reconcile on the next lock acquisition. If the initiating tab disappeared and the intended mailbox cannot be compared, require a fresh sign-in. Never silently adopt a different valid session.
5. Every session-authorized request carries the confirmed instance in `X-GroupRide-Session`. Organizer writes also pin the user via `X-GroupRide-Organizer`. The legacy link and guest routes use their own explicit scope. Compare against the actual session, never trust headers as credentials. Session probes can read identity only for the confirmed instance or matching pending attempt. On unexpected cookie, missing local marker with a live cookie, or late Set-Cookie after tab teardown, return a mismatch with only the public instance handle. Mask all tabs, discard private views, and require explicit sign-out of that instance or fresh verification bound to it. A delayed clear may force reauthentication. A delayed login cannot silently change the displayed or acting account. No raw session token in JavaScript, URLs, logs, storage or receipts.

#### Session time and concurrency

The initial idle deadline is 30 days. On each deliberate **My Trips** opening, organizer trip navigation or user-initiated authenticated organizer action, send one explicit POST activity after authorized success, carrying the confirmed instance. Use a short separate transaction to lock and revalidate the session and advance idle expiry monotonically to min(t + 30 days, issued_at + 90 days). Use the post-lock database clock for t. Automated checks, visibility changes, prefetch, polling, retries, guest actions and provider responses never send activity. Browser navigation renews only after a successful owned trip or My Trips read, and successful deliberate organizer writes and preview actions renew after their authorized response. An automatic navigation following creation or receipt recovery does not renew. A lost request may leave the earlier deadline. Read the authoritative deadline on the next probe. Reject equality at either deadline, including after waits. Mask at the last known deadline and recheck before redisplay.

Keep ordinary protected reads in one short REPEATABLE READ READ ONLY snapshot. Await each query on the checked-out client before issuing the next. Check session and scope in that snapshot using plain selects. Its snapshot defines the authorization point. A read authorized before concurrent logout or claim may finish. Discard obsolete results in the browser. After potentially slow external search, use a new short authorization snapshot before releasing results. No row locks or session renewal in read-only transactions. For writes acquire a session share lock before the trip lock, then recheck expiry with the database wall clock after all authorization lock waits and before the protected decision. Revocation takes an exclusive session lock. An admitted write can finish before a waiting revocation. Never hold locks or clients over SMTP, routing or optimization.

### 14.3 Storage and transaction contracts

AUTH-0 selected the explicit SQL/Node implementation after inspecting Better Auth 1.7.31: its email OTP keys are email/purpose-wide, its session token is stored and returned, and its ordinary session read can clear cookies. Replacing these behaviors plus the verification/session transaction would duplicate the auth implementation. Nodemailer 11.1.0 (MIT-0, Node >=20) is pinned for mail transport. The Next.js 16.4.6 route Request exposes no socket peer; the direct loopback deployment uses the shared unknown bucket and ignores forwarded headers. Proxy deployment requires a proven network boundary and remains outside the local gate. [AUTH-0 evidence](EVIDENCE.md#auth-0-foundation-implementation-episode) [Better Auth OTP](https://better-auth.com/docs/plugins/email-otp) · [Session management](https://better-auth.com/docs/concepts/session-management)

Use numbered migrations beginning at 015 for auth and 016 for ownership and receipt migration. Use the existing setup role and minimal app grants. Preserve old workspace rows without inferring identities. Extend the guarded offline reset to truncate all new state atomically with receipts and dataset generation. Seed the legacy starter only via the setup role.

| Table/change | Required fields and constraints |
|---|---|
| organizer_users | UUID id PK, unique non-null canonical_email, verified_at and created_at. Keep verified identity after trip expiry. |
| organizer_sessions | UUID id PK (public instance), unique attempt_id and token_hash (32 bytes), indexed user_id FK, issued_at, last_activity_at, idle_expires_at, absolute_expires_at, nullable revoked_at. Check deadline order. |
| organizer_email_challenges | UUID id PK, canonical_email, expected instance or signed-out, key version, code_mac (32 bytes), issued_at, indexed expires_at, failed_attempts 0–5, nullable consumed_at and superseded_at. Allow independent flows. |
| organizer_auth_attempts | kind, scope, subject digest, occurred_at. Index all four for rolling counts. Use a separate stable rate-limit secret. |
| organizer_auth_config | Setup-owned singleton for dataset mail mode, active key versions and non-secret key fingerprints, previous limiter version and rotation deadline. Bind identity mode before first issuance. Keep the guard across routine restarts. |
| trips | Nullable organizer_id FK with index (organizer_id, depart_at, id). NULL denotes legacy. Database trigger rejects ownerless application inserts, owner replacement or clearing, permitting only a single NULL to owner transition. |
| mutation_receipts | Keep global key, fingerprint, outcome and status. Add auth_scope (historical, legacy, organizer, guest), nullable organizer_id, digest of guest invite scope, payload state (live, redacted, expired). Use existing trip_id. Require actor on new organizer receipts including failed creates. |
| expired_trip_scopes | Store only a domain-separated digest of the random organizer trip ID and last nullable organizer_id to authorize recovery of unreceipted legacy writes after deletion. No guest token, roster or trip metadata. Retain like receipt keys until offline reset. |

**Send.** Admit and insert challenge and any resend supersession atomically. Dispatch only after confirmed COMMIT, outside the client checkout. On uncertain commit skip dispatch. On SMTP rejection, timeout or uncertain acceptance return generic 503 and remaining cooldown. Keep admitted charges. Let the requester retry after cooldown. A failed resend may already have invalidated its predecessor. Never retry delivery automatically or expose raw transport errors.

**Verify.** After admission and challenge lock, lock affected existing users by sorted UUID, then their affected sessions by ID. Recheck expected session, challenge and time after waits. Serialize new account creation by canonical email and enforce uniqueness. Compare MAC and commit failed attempts even when returning 401. On success consume once, create or recover the user, revoke the previous browser session and insert the new session on the same client in one transaction. Set the cookie only after confirmed commit. Use the existing commit classification and connection discard rules. All-browser logout locks the user then sessions in that order, validates the expected session before revocation and revokes every session issued before its serialized decision. Later verification may sign in again. Auth operations acquire no trip locks.

**Cleanup.** Batch expired, consumed and superseded challenges and revoked or expired sessions separately from trip sweep. Apply the limiter retention rule in 14.2. A reset invalidates sessions and challenges. A migration preserves existing trips.

### 14.4 HTTP and authorization matrix

The server constructs the caller context from the verified session or the route's capability. Apply the same matrix to direct service calls, server rendering, cached results, scripts and route handlers. Deny unlisted operations. Use explicit caller types in place of a permissive default or a caller-supplied role. Only internal repositories receive an already authorized transaction context. No public library catch-all, alternate login route or test bypass. [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)

Validate Host on every entry. Require the exact configured Origin on auth and organizer writes including search, and retain existing invite origin checks. Use strict bounded schemas, no-store and no-referrer on sensitive pages and responses. Redact route parameters from request and proxy logs. Missing session on an owned operation gives 401 AUTH_REQUIRED. Another owner, missing trip or expired trip gives generic 404 except the recovery cases in 14.5. Session mismatch gives 409 SESSION_CHANGED. None of these denials includes operation metadata.

| Auth route under /api/auth | Contract |
|---|---|
| POST email/request | Email, expected instance or signed-out and optional resend challenge. 202 returns challengeId, request label, issuance timestamp, expiresIn 600 and resendAfter 60. |
| POST email/verify | Email, challengeId, six digit string, expected instance and attemptId. 200 returns verified user and public instance. Errors per 14.2–3. |
| GET session | Read-only probe with confirmed instance or pending attempt. 200 returns user id/email, instance, matching attempt and effective expiry, or signed-out. Mismatch per 14.2. |
| POST activity | Expected live session, 200 with effective expiry. |
| POST sign-out and sign-out-all | Expected session required. 204 after revocation. Confirm all-browser action explicitly. Only current logout has the already-signed-out exception. |

In the table, T means `/api/trips/:tripId`, I means `/api/guest` with an invitation ID in its JSON POST envelope. L requires the original private organizer URL **and** a still-unclaimed active trip. G requires an active invite. The guest column assumes only guest capabilities. A signed-in visitor must also supply the specified capability for guest actions.

| Page, API and service operation | Signed out | Owner | Other organizer | Guest only |
|---|---|---|---|---|
| /, /sign-in, GET /api/health, request/verify/probe | Public per contract | Same | Same | Same |
| POST activity and sign-out-all | Deny | Own session/account | Own session/account | Deny |
| POST sign-out | Already absent only | Own session | Own session | Already absent only |
| /my-trips and GET /api/trips, list active | Deny | Own | Own | Deny |
| DELETE T, deleteTrip | Deny | Own | Deny | Deny |
| POST /api/trips, createTrip | Deny | Self | Self | Deny |
| POST /api/locations/search, searchLocations for venue | Deny | Allow | Allow | Deny |
| /trips/:tripId, GET T, getTripSnapshot and polling | L | Allow | L | Deny |
| POST /api/locations/search, driver start or pickup scoped by tripId | L | Allow | L | Deny |
| PATCH T editTripDetails, POST T/expiry extendTripExpiry | L | Allow | L | Deny |
| POST T/drivers or T/requests, PATCH T/drivers/:driverId or T/requests/:requestId, addDriver/addRequest, editDriver/editRequest including cancel/withdraw | L | Allow | L | Deny |
| GET T/match/preview?previewId=:id, readCurrentPreview | L | Allow | L | Deny |
| POST T/match/preview, T/match/edit, T/match/participants, T/match/reopen including cached reads and publication | L | Allow | L | Deny |
| POST T/match/commit or T/match/clear, commitPreview or clearPlan | L | Allow | L | Deny |
| POST T/claim, claimTrip | Deny | Idempotent | L + confirm | Deny |
| POST I/invitation, I/search, and I/drivers or I/requests | G | G | G | G |
| POST I/status or I/leave, getGuestTripStatus or leaveTrip | G + role/token | Same | Same | Same |
| POST I/place, manageGuestPass use | G + valid pass and provider | Same | Same | Same |
| POST I/place, forget | Pass secret, allow deletion after trip expiry | Same | Same | Same |
| Replay or legacy recovery | Original capability per 14.5 | Own, L or guest proof | Own, L or guest proof | Original guest proof |
| GET /api/eval/telemetry and internal fixture hooks | Test harness only | Same | Same | Same |
| Cleanup, migration, reset and background pass maintenance | Internal only | Same | Same | Same |

Render protected pages as neutral shells until authorized. Apply the same checks before any private HTML, React Server Component payload, metadata or prefetched data. Invite SSR exposes only name, destination, departure and location mode. Search checks purpose and scope before spending credits. Recheck on return. Preserve the separate private registration fragment and existing pass deletion even for a dead invite.

**Explicit claim.** Opening a link or signing in never assigns ownership. Show the account, trip and permanent effect on other link holders. Require a fresh **Claim this trip** confirmation bound to that displayed user, instance and trip. Submit an empty keyed POST under that expectation. Under lock set only the owner. Keep version, plan, preview, invite and expiry. A competing claimant loses access after the first commit. Possession of an unclaimed link is the only legacy proof, so a leaked link can be claimed first. No email lookup can recover a lost unclaimed link.

### 14.5 Authorized receipts and legacy recovery

The AUTH-2 implementation replaces the early replay and trip-lock rejection branches of [runKeyedMutation](../src/trips/mutation.ts) for affected requests. Keep global keys, existing request-v1 fingerprints, the [savepoint and commit protocol](ARCHITECTURE.md#terminal-mutation-outcomes), and the original one-client transaction.

1. Validate transport and normalize once. Carry expected scope (organizer, legacy or invite), user and session separately from the fingerprint. Begin READ COMMITTED, take the shared dataset guard, assert dataset, then take the one global key lock. Read only receipt metadata in a later statement. No receipt row lock, disclosure, conflict or early return yet.
2. Check scope before considering any stored response. New organizer receipts require the recorded user under a current session, including failed creates. For organizer requests lock that session FOR SHARE and verify expectations. For new guest receipts require the original invite digest and exact fingerprint on replay. For historical guest receipts use the invite route bound by the exact fingerprint. The leave fingerprint includes role and token hash. After purge, an exact expired guest receipt proves replay and returns only the stripped result, even though its credential-bearing child has been deleted. Registration replay may return its original leave token only on the exact original invite, key and normalized submission. Reject scope mismatches generically. A historical request needs an exact fingerprint to infer its original route. Never infer entitlement from a key alone.
3. Lock the trip FOR UPDATE by route ID, invitation or stored association for create replay. Check agreement between route and association. Fresh creation and a proven tripless creation failure need no trip lock. Lock any required credential-bearing child after the trip. Validate owner, legacy status, guest proof and deadlines under lock, sampling wall time after waits. Check leave proof even for inactive participants. For deletion or an absent association consult the expiry and historical rules below before treating the target as missing. An auth denial, lock failure, unproved access or missing target exits outside the terminal business catch. Roll back without inserting or changing a receipt. Transient errors use existing retry classification. Replace the helper's direct terminal-404 path for these cases.
4. Re-read the receipt **after** the trip lock or after observing deletion, in a fresh statement. Revalidate scope and final-owner binding using the fresh metadata before projecting a body. A concurrent sweep may have stripped it. Never return a body cached by the first lookup. For an authorized existing key return 409 IDEMPOTENCY_KEY_REUSED without operation metadata on a different fingerprint. For opaque legacy/guest mismatches deny generically. On an exact authorized match resolve expiry/redaction first, otherwise replay original status and body before business version, activity or selection validity checks. Finish the transaction before sending the result.
5. For a new authorized operation establish SAVEPOINT business_work after the above locks. Create derives owner from session. Claim, roster edits and Save use the same locked trip. On success persist actor/scope, trip association and applied receipt with writes. On terminal business failure roll back to the savepoint, retain locks, insert scoped not_applied and commit. Authorization failures never enter this conversion, including unexpected scope changes. Failure to write a receipt or confirm rollback remains nonterminal. Unknown COMMIT on success or failure discards the client and requires original-key recovery.
6. For unkeyed automatic/manual previews authorize the snapshot before reading a stored result, calling routing or computing. Carry the original session/actor or legacy mode. Reauthorize in the short publication transaction under session then trip locks before returning a concurrent winner or writing any preview. Claim invalidates an in-flight legacy context even when the claimant is the viewer. Revocation prevents publication. Preserve version and roster checks and account for already-dispatched requests.

#### Legacy transition rules

Use `X-GroupRide-Recovery: probe` on the original route and key, with the original body, to probe for a receipt. It **cannot execute** business work. A missing receipt returns 409 NO_RECEIPT without terminal metadata to an authorized caller. An outstanding earlier attempt can still arrive. Only an explicit retry sends the mutation again. After an authorized NO_RECEIPT result, display the earlier change (with opaque selection tokens represented as previous selections) and offer explicit same-key application in the scope that authorized the probe. For an expired unclaimed trip the legacy scope can finalize the terminal expiry receipt even without a snapshot. Recheck the slot and authorization before applying. A signed-in retry of any pending legacy write first probes receipt authorization, including when the dashboard still shows an unclaimed trip because pending work paused polling. If claim occurred in another tab, use the owner scope only after the server authorizes it, then require deliberate adoption for missing receipts. The global key lock resolves that race. An owner adopting a legacy retry must send `X-GroupRide-Recovery: adopt` with current actor and instance. Absent a receipt, an expired probe reports NO_RECEIPT to the authorized caller and only the explicit retry may finalize expiry.

| Original operation | Recovery decision |
|---|---|
| Committed while unclaimed, then claimed | Owner may recover the exact legacy receipt including a committed rejection. Another account and link-only caller are denied without consuming the key. |
| Never committed before claim | Reject first application in legacy mode. After owner authentication, show the proposed change and require explicit retry as owner. Preserve key, method, route and body. Re-check for an intervening legacy receipt before any write. |
| Still unclaimed | Require the same private link for a trip mutation. A pending pre-upgrade create can recover by original key and fingerprint. If absent, require verified sign-in and confirmation before same-key creation. |
| Trip expired before recovery | An authorized exact receipt returns only 410 TRIP_EXPIRED and matching expired metadata. With no receipt, an authorized legacy trip retry uses locked expiry or the minimal expired scope to durably finalize a stripped expired key before returning 410. A missing target without proof gives receipt-free 404. Never recreate a trip or fabricate a committed outcome. |
| Guest operation across claim | Require the original invite and exact registration request or private role/token. Claim has no effect on guest authority. |

**Pre-ownership expiry recovery.** Migration 013 severed receipt associations and removed bodies before owner tombstones existed. An exact legacy organizer request matching a historical expired receipt with neither association nor final owner can receive only the stripped 410. Consult the tombstone first when present, and continue enforcing final-owner binding for later purges. A changed route or normalized body still fails authorization.

**Expiry coordination.** Extend the existing purge function under its trip lock to retain the minimal expired scope, clear associations and payloads and mark receipts expired before deleting the trip, all atomically. Preserve the global key, fingerprint and minimum actor/scope binding. Record the final owner on all associated legacy and historical rows at purge. Enforce it only on organizer routes, keeping guest replay independent. A historical exact fingerprint identifies the original invite or organizer route even if the migration could not classify it. For a never-applied legacy trip key, require the matching trip ID digest and final owner if claimed. Store the new expiry marker using the allowed 410/not_applied status/outcome pair with JSON null and explicit expired state. Emit terminal metadata only after confirmed commit. The sweeper takes no key locks. Replay takes no receipt row lock ahead of the trip, preventing a lock inversion.

#### Historical receipts in migration 016

[Migration 013](../db/migrations/013_trip_expiry.sql) added a nullable trip_id without backfilling older receipts. Under the offline migration guard inventory actual shapes, validate key/outcome against each envelope and count rows per decision. Use the setup role. No route or body can be reconstructed from a fingerprint alone.

- Retain valid existing associations. For missing associations map validated creation IDs to trips, roster IDs to drivers/ride_requests and preview IDs to match_previews. Verify the join, operation shape, status and any stored guest token hash. For a known commit shape also recompute the original canonical commit fingerprint using the linked trip and preview ID. On replay require the historical response shape to agree with the fingerprint-proven route before disclosing any fields. A 201 id can name three different entities. Require one unambiguous consistent trip, including inactive records. Backfill every provable link. Never guess from timing, label, version or prior workspace. Retain the historical scope until the exact fingerprint identifies the route.
- Strip proven expired, deleted and previously purged payloads and preserve expired state. If association evidence conflicts, is absent, or the response format cannot be verified, irreversibly remove the payload under a distinct redacted state. Preserve key, fingerprint, original status and outcome. Redaction alone never asserts expiry. For redacted replay require the exact key and fingerprint plus current route authorization. With an active route return only original status, matching applied/not_applied metadata and `receiptRedacted: true`. A redacted 201 has no trip ID or guest token. Refetch the trip. If the route proves expiry, return stripped 410. Tripless historical create failures return only sanitized matching failure metadata. For an unresolvable historical create success return only matching applied metadata and the redaction notice. Its URL cannot be recovered. For a redacted registration use the existing confirmation without a private link. Never reconstruct a guest leave token from ambiguous data.
- Check counts and dry-run the migration on a restored fixture before cutover. Gate release on zero lost keys, zero unsanitized ambiguous or expired bodies, intact live recoverable payloads and verified backup restoration. Keep a restricted rollback snapshot through validation only. Preserve the pre-005 guest confirmation path.

[Migration 017](../db/migrations/017_validate_historical_receipts.sql) revalidates historical bodies already processed by 016, including existing associations. Registration and creation successes must point to a unique entity in the associated trip. Commit successes must agree with the associated preview and recomputed fingerprint. Version-only successes need an existing association, and replay compares it with the exact route. Historical failures retain only their original status and terminal metadata because their free-form diagnostics cannot be independently verified. Invalid bodies are replaced with JSON null and marked redacted. At replay, strict route-specific success parsing limits the returned fields, including validation of guest leave tokens against the participant hash.

[Migration 018](../db/migrations/018_guest_receipt_expiry.sql) repairs guest recovery for databases that applied 017. An exact guest replay against the locked original trip can restore a detached historical receipt's trip association after checking the invitation and any required private credential. Redacted bodies stay erased. Purge also retains a domain-separated digest of the invitation ID, which proves expiry for exact historical guest retries that never restored the association. If an earlier purge left no invitation digest or association, an exact historical registration failure can replay only its original status and sanitized terminal metadata. Missing proof of expiry does not produce a 410. The new digest follows the existing expiry-scope retention and offline reset.

### 14.6 Browser recovery and operations

#### Pending data and navigation

My Trips requires confirmation before sending an owner-only `DELETE /api/trips/:tripId` with an empty body and a fresh idempotency key. Under the existing receipt and trip locks, the service sets the expiry to the current database time. New reads, mutations and invites lose access immediately. The expiry sweep removes trip data and strips receipt payloads. There is no undo. An unresolved deletion stays in the tab and can be retried from My Trips even after the trip disappears. Compare the full stored operation before dispatch and after response. Only the verified owner may resolve deletion against an expired trip or its ownership tombstone. A matching expired receipt resolves the request without another write to the trip.

The creation dialog uses a verified organizer session for fresh creation. A direct visit to `/create` opens the same dialog for existing links and recovery. Closing the dialog keeps unresolved requests in the tab. For a stored pre-upgrade creation it offers an explicit receipt probe. A matching terminal receipt clears the original key, and an unresolved or unauthorized probe preserves it.

Keep **one unresolved mutation per tab** across all organizers, legacy links, creation and guest flows. Upgrade [pendingStore](../src/app/trips/pendingStore.ts) in place by atomically replacing the same sessionStorage entry with a validated v2 envelope (version, scope, original organizer UUID if known, unchanged operation including guest pass cleanup fields). Validate v1 and v2 methods, allowed canonical routes, keys, ID consistency and route-specific bodies using the shared request normalizers before migration or dispatch. Keep the original body bytes and selection tokens for retry. Map invite routes to guest and old organizer routes to legacy-unbound. Never infer an actor from the current cookie. Block sends on unknown format, conflicting or corrupt data, read failure or failed write. Preserve the original record on failure. Only send after verifying the stored key and scope. Force older open pages to reload at cutover.

On logout retain unresolved data only in the originating tab's sessionStorage until matching terminal proof or browser storage removal. No automatic timeout, cross-account adoption, discard button or copy into shared storage. Warn before logout that a pending request can include names, locations, selection and guest secrets. A browser may restore tabs and their storage. Anyone controlling the profile can inspect it. Recommend resolving first and using separate profiles on shared devices. Storage loss may prevent recovery. Show another user only a neutral occupied-slot notice. Guest recovery still requires the original invite or private link. For unbound legacy records use the recovery-only flow before showing a body, and require proof for the specific trip. The app cannot establish who typed an unbound create. With no receipt, show a generic recovery prompt without draft details. Only an explicit confirmation in the original tab under a verified account may adopt and retry the stored create. Warn that this will create the previously requested trip under that account.

Check scope, generation, instance, route and slot key before dispatch and again before updating UI or storage. On switch during recovery abort work and retain the slot. After reauthentication by the same organizer use the new verified instance with the original key/body. Organizer retries compare the complete mounted operation with an already-migrated storage record before sending any mutation or recovery probe. A confirmed legacy-to-owner retry binds the actor in storage before dispatch only if the complete stored operation still matches the one confirmed by the organizer. Only matching receipt-backed applied, not_applied or expired can release the slot. Keep delayed guest registration protection and pass cleanup. Immediately before dispatching a guest retry, read and validate the current stored operation and require matching scope, key, method, route, body and pass metadata. Missing, unreadable or changed storage blocks dispatch and stays untouched. Recheck the full stored operation before accepting terminal results or handling a saved pass. Persist the cleanup phase only against the matching registration and verify it again before deletion. Keep the slot on authorization denial, scope mismatch, key conflict, unknown, unreceipted errors and stale generations. A receipted business 409 still resolves its own key.

Mask private views on pagehide, transition, revocation or expiry. Stop polling and abort requests. Drop private component state, drafts and caches. Broadcast only generation changes via storage events or BroadcastChannel. Compare the shared generation before applying **any** response including location suggestions, preview, snapshot, pending retries and redirects. Preserve monotonic version and atomic preview invalidation within an authorized view. Use full document replacement after auth changes to drop the Next.js client router cache, disable protected prefetch and shared caches, render a neutral shell on Back/Forward and revalidate on pageshow (including bfcache), focus and visibility restoration before unmasking. A failed probe keeps data hidden. Return targets are allowlisted application paths with a validated local trip ID where needed. Keep the allowlisted return path in the initiating tab’s session storage during sign-in and remove it when sign-in completes. Reauthorize on arrival. A tab that displayed a different verified organizer shows a neutral account-change prompt until the visitor explicitly reloads.

Organizer pages mark signed-in history entries with a boolean. On Back or Forward, including a restored browser cache entry, a verified signed-out session replaces a marked entry with `/sign-in` before rendering the trip view. Direct visits retain normal session and legacy-link checks.

When opening View profile from a dashboard, the browser marks the departing history entry with only the immutable preview ID and the public session instance. On return, the dashboard consumes this reference after the first authorized trip read. It requires the same instance, no pending operation and no newer preview. The read-only preview endpoint verifies the trip, scope, current version, algorithm and stored result, then returns the normal public preview projection. It performs no matching, routing, publication or activity renewal. The existing preview generation and version guards still apply. A stale or missing draft requires a fresh preview.

Guest registration recovery is opt-in after an active status check. Store one role and private token per invitation ID in localStorage, separate from remembered pickup details and tab-local pending requests. The shared invite offers a choice before using a saved credential. A valid explicit private link takes precedence. A malformed or repeated leave field blocks registration, while an entirely missing private fragment cannot distinguish a returning guest from a new one. A matching pending operation takes priority over the saved choice.

Saved credentials persist in that browser profile until forgotten, replaced, cleared by the browser or removed when the app observes an inactive registration or unavailable trip. Web Locks serialize cooperating tabs when supported. Check the previous choice before changing it and refresh other tabs on storage events. Forgetting does not call Leave or erase browser history. Server-side authorization and expiry still apply to every private read and leave.

An active private guest link checks its own status when visible, on focus and on page restoration. After a successful active status read it schedules the next read in five seconds. Hiding the page, changing the link or leaving cancels obsolete requests. Terminal status stops polling. Pending guest leave retains its receipt recovery and does not poll. A failed status request offers a manual retry.

#### Operating limits and rollout

The [CI workflow](../.github/workflows/ci.yml) separates code checks, PostgreSQL integration and browser checks on distinct ephemeral runners. Only the latter two start disposable Compose projects. The merge gate depends on GitHub branch settings. Vercel continues deploying the configured `main` branch to protected staging. The [post-deployment probe](../.github/workflows/deployment-check.yml) accepts only the current default revision's final Vercel bot status or a manual main run. It uses a fixed origin, refuses redirects for authenticated requests and never checks out application code. No workflow runs hosted migrations, changes protection or automatically rolls back data.

DEPLOY-0 separates the application environment from `NODE_ENV`. The local default preserves direct loopback and the designated demo/test targets. Staging and production require explicit selection, one exact HTTPS origin, separate SMTP and authentication secrets, live Geoapify credentials, an independent selection signing secret and a hosted database URL. Hosted Vercel cannot use the local profile, and a Vercel Preview cannot select the application's production profile. DEPLOY-0 validates configuration before connecting.

DEPLOY-2 web startup requires Vercel's system-provided `VERCEL=1` and `VERCEL_ENV=preview` or `production`. Run it directly behind the Vercel managed ingress. Organizer and guest HTTP entry points require the configured `Host` and `X-Forwarded-Proto: https`. Browser writes require the exact configured `Origin` and reject conflicting Fetch Metadata. The invitation page uses the same host/protocol restriction and continues to use the invitation capability for access. The existing secure, host-only organizer cookie remains separate from guest credentials. Vercel project protection is a separate access layer and must be considered during second-device testing. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

The email request and verification routes use the single overwritten `X-Forwarded-For` value documented by Vercel. Missing, malformed or multi-value IPs fail before database admission or mail. IPv4-mapped IPv6 uses the same source bucket as IPv4. Native IPv6 uses the first 64 bits. Source values go to the existing keyed rate-limit digests and are excluded from application audit output. Local authentication continues to ignore forwarding headers and uses its shared source bucket. Hosted startup checks the dataset, runtime auth grants and key binding without starting periodic cleanup. Hosted acceptance must establish the actual header provenance, SMTP delivery and invitation access with fictional data before DEPLOY-2 closes.

DEPLOY-3 declares an hourly UTC Vercel Schedule with a POST path authenticated by `CRON_SECRET`. The handler uses the existing least-privilege runtime pool and returns only status, aggregate deletion counts and a backlog flag. Logs exclude the credential, row identifiers and database error details. The schedule uses the Hobby jitter window of 15 minutes. Prompt invocations with no backlog ordinarily purge eligible rows within about 75 minutes. Late, missed, failed or skipped runs can extend that window. Request-time expiry always takes precedence. [Vercel Schedules configuration](https://vercel.com/docs/schedules/configuration) · [Run delivery and jitter](https://vercel.com/docs/schedules/concepts)

Each run takes the shared dataset guard and a distinct transaction-scoped advisory lock before writing. A reset or overlapping run causes an immediate skip. The job uses one checked-out client and up to three bounded passes per cleanup group in a 20-second budget. Trip batches use the existing purge function to preserve tombstones and terminal idempotency metadata while deleting trip data and redacting receipts. Sessions and challenges retain the existing expiry, revocation and consumption rules. Rate records age out at 24 hours, and guest pickup passes age out at 180 days. Busy rows and any overflow stay eligible for the next invocation and are reflected in the backlog flag. A failed transaction returns a generic 503. Repeating a run after an uncertain result is safe because eligibility and locks are checked again in PostgreSQL. Built-in local timers remain in place for loopback workflows.

Migration 019 adds PostgreSQL-backed admission windows to the hosted app. A window starts with its first admitted request and resets on its first debit after expiry. Each action consumes a source and a target quota in that order using row-locked upserts. Sources are the same normalized Vercel client IPs used by sign-in. Only domain-separated HMACs and counts are stored. The cleanup job deletes windows at least one hour past expiry. Loopback workflows keep their existing limits.

| Hosted action | Source quota | Target quota |
|---|---|---|
| Fresh trip creation | 30 per hour | 10 per organizer per hour |
| Guest driver and passenger registration | 20 per minute combined | 60 per trip per minute combined |
| Matching preview, edit, participant change and reopen | 60 per minute combined | 30 per organizer or legacy trip per minute combined |

Creation and guest admission occur after request-key locking, authorization, receipt replay and expiry resolution, before the business savepoint. A denied request rolls back its debits and returns a receipt-free 429 with `Retry-After`. The browser retains the same-key request. When address creation is disabled, its existing terminal rejection remains available. Read-only preview retrieval, guest status and departure, and owner Save are outside these quotas. Matching submissions check access and commit admission before their snapshot and publication work. Publication rechecks authorization as before. The scoped OTP limits, including the application sender cap of 100 admissions per day, remain separate. The pilot keeps one rate key for a deployment. If it must be replaced, pause hosted admission for one hour during cutover to avoid resetting an active admission window.

Application admission is downstream of routing, request body checks, and authorization. Verify coarse Vercel edge limits separately for invalid and unauthorized requests. To keep invite credentials out of request paths, shared links use `/join#invite=<inviteId>`. The private registration link adds `leave=<role>.<token>` to the same fragment. The join document contains a neutral shell. The browser posts `{ inviteId, payload }` to the fixed `/api/guest/:action` endpoints for invitation details, search, pickup pass operations, registration, status and departure. Response checks keep authorization, no-store semantics and the separate registration credential. The original `/api/invites/:inviteId/:action` string remains the internal canonical identity for mutation fingerprints and pending records. Transport changes leave the original request key and normalized body eligible for replay, including after expiry or purge. The path-based page and API are supported only on local deployments.

Render `/join` at request time so its hosted profile and exact authority checks run with the incoming request and runtime configuration. The production build can run while staging configuration and database access are pending.

When the browser restores a cached `/join` document, read its current fragment and fetch invitation details again even when the invite ID is unchanged. The fresh form recovers pending operations from storage and registration access from the private fragment. Unsubmitted form fields reset on restoration.

Before sharing staging invitations, test the new flow from a second device and verify that request logs, traces and exports exclude both invite and registration credentials. Include headers, JSON bodies and response capture in that check. Use fresh staging trips if invite tokens may have appeared in old paths. Switching transport does not revoke a previously exposed capability. [Vercel runtime logs](https://vercel.com/docs/logs/runtime) · [URI fragments](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment)

DEPLOY-1 pins each database environment to the declared Neon compute and a fixed database name. Runtime uses the matching pooled hostname with a two-connection process pool. Migrations use the direct hostname with one connection, the existing transaction lock and unchanged migration files. Both require certificate and hostname verification. The migration verifies database ownership and role identity, rejects connected runtime clients, and checks the zone dataset in the migration transaction. The pooled check verifies the role, selected schema access, ledger checksums, zone data and absence of setup privileges. Hosted migration exposes no reset operation. [Operator steps](../README.md#hosted-postgresql-setup)

Home, My Trips and standalone creation use the same server-selected trip mode. Hosted deployments require Geoapify and show only the venue picker. An authenticated fresh Zones request from an older client receives a durable `422 ZONE_CREATION_DISABLED`. The server verifies the venue selection against the active provider and signing key. Locally, a disabled provider restricts creation to Zones and returns `422 ADDRESS_CREATION_DISABLED` for new address trips. Local fixture and live profiles offer both modes. Both restrictions apply within authorized keyed work after receipt recovery. A terminal rejection carries `operation.outcome=not_applied`. Existing trips keep their original mode and exact authorized replays keep their original result.

The [startup check](../src/auth/startup.ts) verifies application-role access to session, ownership, receipt scope and expired-invitation columns before binding mail or running cleanup. The local startup check needs the 018 schema even in mail-off mode. Hosted startup also checks access to migration 019's admission table. Offline setup verifies the complete migration ledger and checksums. The [audit helper](../src/auth/audit.ts) accepts only predefined event kinds, numeric outcomes and migration counts. It derives the route template and coarse reason without taking a request or exception. Setup reports applied counts after commit. A delivery event records transport acceptance or uncertainty, while successful sign-in separately demonstrates access to the code.

- `src/auth/` owns OTP, limits, sessions and transport. `src/contracts/` owns strict DTOs. The HTTP layer maps cookies and typed errors. Trip services own authorization of domain operations and all trip writes. Reuse the transaction and expiry infrastructure. Inspect installed Next.js guides before coding. Adapt demo, evaluation and test callers to real authenticated fixtures or explicitly legacy trips.
- Require explicit `GROUPRIDE_EMAIL_MODE` (off, smtp, fixture) and a single `GROUPRIDE_AUTH_ORIGIN` matching the deployment. Validate cookie mode, proxy boundary, DB schema and role at startup. Both enabled mail modes in the local pilot require the explicit `127.0.0.1` HTTP bind and a matching configured listening origin/port before dataset binding. HTTPS/proxy deployment requires separate verified ingress. For enabled mail require distinct random 32-byte base64url `GROUPRIDE_AUTH_HMAC_KEY` and `GROUPRIDE_RATE_HMAC_KEY` and key versions. Reject missing, reused, placeholder or malformed values before readiness. Keep secrets outside Git and browser bundles. Off disables requests and verification, permits existing valid sessions, public, guest and authorized legacy paths. Configuration errors never silently enable off, fixture or anonymous creation. Build requires no live connection.
- Rotate OTP keys with writers drained. Invalidate outstanding challenges transactionally before enabling the new version. Keep sessions and limiter history. Separately rotate the limiter secret by counting both versions under both locks for 24 hours, writing only the new version. Refuse startup on unexpected key/version changes or missing prior material during overlap. Offline rotation validates the entire proposed configuration using the same runtime predicate before changing the configuration or superseding challenges, including OTP-only rotation during overlap. If lost, pause admission through the longest remaining window. No counter reset on cleanup, rotation or restart.
- SMTP requires fixed authorized sender, host, port, TLS mode, user and password via `GROUPRIDE_SMTP_{FROM,HOST,PORT,TLS,USER,PASSWORD}`. Require successful SMTP authentication after implicit TLS or mandatory STARTTLS with trusted certificate chain and hostname validation. Enable Nodemailer `forceAuth` so a relay that omits AUTH cannot silently bypass login. Enforce 5-second connection and 15-second total deadline including DNS, greeting, TLS and send. Close transport on timeout. Plain text message contains only service identity, code, label and validity. [Nodemailer SMTP settings](https://nodemailer.com/smtp)
- Fixture requires explicit local launch, designated demo/test DB, loopback binding and origin, no proxy and fictional recipients only. Isolate fixture identities from real SMTP data with a database mode guard. Reject switching a fixture dataset to/from live identities without a separate dataset or authorized offline reset. Use a process-private counting sink for tests or owner-only local fixture mailbox outside Git, purge on expiry and shutdown. Never serve codes over HTTP or print them in logs. Verify negative startup cases.
- Record timestamp, random event ID, event kind, route template, result and coarse reason for challenge admission, delivery, login, revocation, failed authorization, claim and migration counts. Log confirmed versus uncertain outcomes accurately. Restrict access and bound retention to seven days for the pilot. Exclude email, IP, trip data, IDs from URLs, keys, tokens, OTPs, cookies, bodies and raw errors from app, proxy, tracing and transport logs.
- **Single-version cutover.** Put ingress in maintenance, disable restart of old builds, stop all writers, workers and sweepers, drain connections and verify the existing setup guard. Rehearse backup and restore. Run `npm run db:migrate` offline without reset and verify the migration ledger through 019. Validate counts and grants, rotate application credentials so retired processes cannot reconnect. Serve only the new build after checking schema, session guards, old-client rejection and owner/guest smoke tests. Require `X-GroupRide-Protocol: 2` on all new organizer requests including legacy recovery. Reject stale clients with 426 and no mutation or cookie, then reload while preserving v1 storage. No mixed-version traffic. Before reopening, failure permits restoration of the matched backup and prior build in isolation. After accepting writes keep maintenance and fix forward with an owner-aware build. Never roll back to link-only access over owned data or lose accepted writes.

### 14.7 Acceptance catalog

Each AUTH check requires actual observations; use test-only injectable clocks and deterministic PostgreSQL barriers, never timing-only races. Use fictional addresses and a counting transport. No live email/Geoapify request in automated tests.

| ID | Required check and observable result |
|---|---|
| AUTH-01 | Code request for existing/new email has same response shape, no account before proof; normalization maps same case to one user while distinct plus aliases remain distinct. Mail capture only receives intended recipient and code. Inspect database and logs for plaintext credentials. |
| AUTH-02 | Correct code succeeds once, expired at exact deadline fails, wrong attempts durably exhaust five, same-flow resend invalidates its predecessor. Parallel successful verifications create at most one session per challenge. |
| AUTH-03 | Concurrent issue requests for same mailbox hit cooldown; IP/email/global caps persist across restart; invalid attempts and delivery failures count; no lock or checked-out client held during SMTP. Verify generic response and retry interval. |
| AUTH-04 | Chromium login through in-page fetch/UI with browser-generated Origin, close/reopen persistent profile, app restart, new browser reauthentication and same My Trips. Cookie attributes, no local-storage credentials; DB idle expiry rolls on explicit activity, cookie retains the fixed absolute ceiling. |
| AUTH-05 | Current logout revokes one browser, all-browser revokes all; simultaneous login/revoke deterministic order, stale session denied on every route. Invalid cookie, old session token and exact session expiry fail. |
| AUTH-06 | Two organizers create different trips, list only own active trips, paginated order; direct GET and every mutation/preview endpoint as other user or guest fail, with zero provider dispatch and no durable application record. Negative control removes owner check and must fail. |
| AUTH-07 | Owner creates, previews, edits, saves and reloads zone and address plans, extends expiry, guest joins/leaves, remembered pickup works. Guest in fresh browser needs no account; existing invite cannot act as organizer. |
| AUTH-08 | Upgrade real pre-migration fixture with saved plan, receipt and invitation; legacy link works, claim preserves all state, URL alone fails after claim, same owner retry succeeds, two competing claims yield one owner; expiry race never resurrects. |
| AUTH-09 | Lost acknowledgement on create, Save and claim; same original actor/key replays success/failure across re-login; different account with same key/body or altered body gets no receipt, no duplicate write. Unauthorized denial yields no terminal receipt. Old create and guest receipts replay per 14.5; expiry strips payload, no recreation. |
| AUTH-10 | Revocation or claim during blocked provider/solver work prevents unauthorized publication, no held session/trip locks during compute. Existing stale-version tests pass. |
| AUTH-11 | Browser logout/account switch during pending operation and out-of-order poll/reply cannot expose old account data or send under wrong account. Return to original account resolves same key. Same-origin guard rejects external host/origin. |
| AUTH-12 | Guarded offline test reset removes auth rows atomically, old login cookie invalid, startup/cleanup and readiness work offline. No migration automatically deletes existing trips or resets demo. |
| AUTH-13 | Clean lockfile install, lint, typecheck, build, setup/readiness, matching/unit, full PostgreSQL and Chromium regression suites; adapt scripts and evaluation harnesses, retain historical evaluation artifacts. |
| AUTH-14 | Local fixture walkthrough verifies full create/leave/revisit experience and docs. With owner-configured SMTP and designated email recipient, run one live delivery/sign-in and record observed result without secrets; live delivery and shared deployment gates remain open until verified. |
| AUTH-15 | Drive actual sign-in and logout in separate Chromium tabs, delay verification and logout headers and deliver in reverse order including lock abandonment, concurrent signed-out logins, account switching during a pending authentication and stale all-browser logout. Confirm one transition at a time, no stale revocation, no silent account adoption, and no Set-Cookie outside permitted paths. Lose verify before and after cookie delivery and recover via readback or fresh OTP. |
| AUTH-16 | Advance a controlled clock while polling every two seconds. At day 30 access expires. Deliberate navigation and a mutation extend idle only to day 90. Drop activity reply. Hold locks past expiry and verify denial. A read admitted before logout may finish, a later probe and delayed search fail. |
| AUTH-17 | Cover each matrix row via HTTP and service including SSR, search, cached preview and guest Forget. Race unauthorized first use and replay against the owner. Inspect zero unauthorized metadata/body, no consumed key or paid dispatch and exact original owner replay. |
| AUTH-18 | Migrate pre-005, pre-013 and post-013 success/failure fixtures including inactive participants, guest tokens, preview IDs, ambiguous IDs, absent links, stripped and expired bodies. Compare key/fingerprint counts and raw payloads. Force both lock orders of replay versus purge and claim. No resurrected data or duplicate create. |
| AUTH-19 | Claim before and after a legacy write commits, including unknown ack, failed operation, never-sent v1 slot and expiry before/after sweep. Sign-in alone never claims. Probe causes zero mutations. Explicit same-key retry by owner applies at most once. Another account is denied. |
| AUTH-20 | Simulate boundary timestamps, concurrent admission and cleanup, malformed and unknown attempts, IPv4-mapped and spoofed proxy sources, shared bucket exhaustion, overlapping key rotation, SMTP rejection, timeout and reordered delivery. Verify exact debits, Retry-After, independent challenges and successful recovery. |
| AUTH-21 | Upgrade v1 create, roster, guest and pass cleanup slots. Corrupt and quota-failed migration never overwrites data. Exercise two users, Back/Forward, restored page, mid-retry switch, stale navigation, search and preview replies. No previous-user data renders or slot clears until rightful resolution. |
| AUTH-22 | Rehearse maintenance cutover and rollback on isolated copies. Fail startup on wrong schema, proxy, fixture exposure, key mismatch or insecure mail configuration. Reject invalid certificates, missing STARTTLS, and SMTP servers that refuse authentication, including a trusted server omitting AUTH. Verify authenticated submission succeeds. Verify port/host isolation, retired writer denial, stale-client 426, sanitized audit output and recovery of owned trips after restart. |

The pilot covers organizer recovery, per-trip authorization and guest-link compatibility. Public deployment needs HTTPS, abuse protection and reviewed membership and retention rules. [AUTH-14 live delivery](EVIDENCE.md#auth-4-resend-delivery-check) passed with one authorized onboarding recipient on the local app. Public sender coverage remains unverified.
