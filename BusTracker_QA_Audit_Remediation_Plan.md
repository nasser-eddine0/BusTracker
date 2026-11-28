CONF I DENT I AL — I NTERNAL ENG I NEER I NG USE

## BusTracker QA Audit & Remediation Plan

A prioritized, dependency-ordered fix roadmap covering Firebase realtime integrity, tenant data isolation, trip lifecycle reliability, and code hygiene — with ready-to-send Codex prompts for every issue.

10

4

4

2

CONFIRMED ISSUES

P1 HIGH

P2 MEDIUM

P3 LOW

System: School Bus Tracking SaaS — Laravel 12 API + React 19 SPA

Scope: Firebase Realtime DB, trip lifecycle, tenant isolation, notifications, billing-adjacent middleware

Prepared as: Senior QA / Application Security Review

Date: September 21, 2026


## How to Use This Document

This report converts your raw audit findings into a strict, dependency-aware fix order. Issues are not sorted by severity label alone — they are sorted by what has to be true before the next fix can be safely made. For example, the Firebase authentication decision comes first because two other findings (the active-trip key mismatch and the overly-permissive write rule) cannot be correctly fixed until that decision is made — fixing them out of order risks solving the same problem twice or contradicting a later fix.

Each of the 10 problems below follows the same four-part structure:

- ① Fix-order badge — the numbered position in the sequence you should follow, top to bottom.

- ② Problem — a full technical explanation written so an AI coding agent (or any engineer unfamiliar with this exact bug) understands the root cause, not just the symptom.

- ③ Solution — the recommended fix, chosen specifically to not introduce regressions in adjacent functionality (tenant isolation, response shapes, existing auth, etc.), per your AGENTS.md constraints.

- ④ Codex Prompt — a self-contained, copy-paste-ready instruction block you can hand directly to Codex. It already encodes your repo's guardrails (don't invent architecture, verify before changing, minimal diffs, tenant-awareness).

Recommended workflow: fix one problem at a time, in order, run php artisan test (and any relevant frontend checks) after each one, and commit before moving to the next. Do not skip ahead to a P2 cleanup item while a P1 dependency above it is still open — several P2/P3 items intentionally sit later even though they are "easy," because they don't block anything else.

## Fix-Order Summary

| 1 |   | # Priority Issue Primary Files P1 Firebase Realtime Auth is missing entirely database.rules.json, src/firebase.js |
| --- | --- | --- |
| 2 3 4 5 6 |   | P1 Active-trip Firebase key mismatch (busId vs tripId) FirebaseService.php, DriverPage.jsx, useRealtime.js P2 Firebase active_trips write rule lacks driver-bus database.rules.json ownership check P1 Trip start/finalize not resilient to Firebase failure TripController.php P1 Excel student import can corrupt cross-tenant parent StudentsImport.php, AdminController.php data P2 Bulk trip notifications never reach the WebSocket TripController.php, NotificationBroadcaster.php broadcaster |
| 7 |   | P2 Leftover production debug logging on every protected EnsureSchoolActive.php request |


8

Dead/orphaned dropStudents() completion path

DriverController.php, routes/api.php

9

Chatbot fallback tells users incorrect architecture

ChatController.php

facts

10

Unused duplicate Admin model

Admin.php


## Firebase Realtime Auth Is Missing Entirely

database.rules.json (lines 15-17) • bus-frontend/src/firebase.js (lines 1-18)

P1 — HIGH

## ▍ PROBLEM

Your Firebase Realtime Database security rules require two things before allowing any read or write: auth != null (the request must come from a signed-in Firebase Auth identity), and that the requester's UID appears under school_users/{schoolId}/{auth.uid}. However, bus-frontend/src/ firebase.js only calls initializeApp() and getDatabase() — it never calls signInWithCustomToken(), signInAnonymously(), or any other Firebase Auth method. Because your app's real authentication is Laravel Sanctum (a bearer token stored in localStorage), the browser's Firebase client is never actually signed in to Firebase itself — it is a completely separate identity system that nothing bridges. On top of that, nothing in the backend or frontend ever appears to write entries into school_users/{schoolId}/{uid}, so even if a UID existed, the rule's second condition would still fail.

Impact: Every RTDB read/write from the browser — the live bus map for parents, the active-trip listener for drivers, and any attendance/location sync — is rejected with a permission-denied error. This is a silent, production-breaking gap: the realtime feature set will not work at all in an environment where rules are actually enforced, even though the Sanctum-based REST API works fine.

No dependency — this is the root decision everything else in Fix #2 and Fix #3 depends on.

## ▍ RECOMMENDED SOLUTION

Bridge Sanctum identity into Firebase Auth using a server-minted custom token, rather than re-architecting your whole auth system:

- 1) On the backend, use the Firebase Admin SDK (already a dependency via kreait/firebase-php) to generate a custom token keyed by the authenticated user's Laravel ID (createCustomToken((string) \$user->id)), and expose it behind a new authenticated endpoint, e.g. GET /api/firebase-token, protected by the same auth:sanctum middleware as everything else.

- 2) On the frontend, right after a successful login (and on app boot if a session already exists), fetch that token and call signInWithCustomToken(auth, token) once, before any RTDB listener is attached.

- 3) Ensure school_users/{schoolId}/{uid} gets populated — either the token-minting endpoint also writes this node server-side via the Admin SDK (recommended, since it's authoritative and can't be spoofed by the client), or it is written whenever a user's school assignment changes.

This is additive: Sanctum stays exactly as-is for all REST calls, and only the RTDB layer gains a second, bridged identity.


## CODEX PROMPT — Copy and send as-is

Context: This is the BusTracker repo (Laravel 12 API in bus-backend/, React 19 SPA in bus-frontend/), governed by the root AGENTS.md. Read AGENTS.md first and follow its rules: inspect existing code before changing it, make minimal targeted changes, do not invent architecture, preserve existing API response shapes, and keep tenant (school_id) scoping intact.

Task: Fix a confirmed P1 issue — the frontend never authenticates to Firebase, so RTDB security rules (database.rules.json, which require auth != null and membership under school_users/{schoolId}/{auth.uid}) reject every realtime read/write in production.

## Do the following:

1. Inspect bus-backend/app/Services/FirebaseService.php and confirm how the Firebase Admin SDK (kreait/firebase-php) is currently initialized/configured, so you reuse the same credentials setup.

2. Add a new authenticated endpoint (e.g. GET /api/firebase-token) behind auth:sanctum that uses the Admin SDK to mint a Firebase custom token for the current user, keyed by their Laravel user id as a string.

3. When minting the token (or on a user's school assignment/login), also write/update school_users/{schoolId}/{uid} in RTDB via the Admin SDK so the rules' membership check can succeed. Confirm the exact shape the existing database.rules.json expects for this node before writing to it.

4. On the frontend, inspect bus-frontend/src/firebase.js and bus-frontend/src/context (AuthContext and any realtime hooks) to see where the Firebase app/database are initialized and where login completes.

5. After a successful login (and on app bootstrap if a valid session/token already exists), call the new /api/firebase-token endpoint and then signInWithCustomToken(auth,

token) using the Firebase JS SDK auth instance, before any RTDB listener attaches. 6. Do not change the existing Sanctum bearer-token flow, localStorage token handling, or any REST endpoint response shape. This must be purely additive.

7. Run php artisan test and manually verify (or add a test/mock) that RTDB reads succeed once signed in. Report exactly which files you changed and why.


## Active-Trip Firebase Key Mismatch (busId vs tripId)

bus-backend/app/Services/FirebaseService.php (37, 51) • bus-frontend/src/pages/driver/ DriverPage.jsx (225, 288, 343, 373, 400) • bus-frontend/src/context/useRealtime.js (28-35)

## ▍ PROBLEM

The backend writes and removes the live-trip node at active_trips/{schoolId}/{busId} — keyed by the bus. The driver frontend, however, reads, writes, and removes what it believes is the same node using activeTripId (the trip's ID) as the key, and the useActiveTripById-style hook in useRealtime.js also indexes by trip ID. Because a bus can have many trips over time but the backend only ever writes one node per bus, these two sides of the app are structurally looking at two different RTDB paths whenever the trip ID differs from the bus ID (which is always, since they are different entities/IDs). This is not a rare edge case — it happens on every single trip.

Impact: After any page refresh, the driver or parent frontend looks up the wrong node and finds nothing (or stale data from a previous mismatched write), breaking live location and attendance sync mid-trip. Worse, if the frontend also writes to its own (wrong) tripId-keyed node, you end up with duplicate/orphaned RTDB nodes that finalize()'s cleanup (which removes by busId) will never touch, leaking stale "active trip" state that a parent's app could still be listening to after the trip is actually done.

Depends on Fix #1 (Firebase Auth) being decided first, since the key shape chosen here must be expressible in the security rule you write in Fix #3.

## ▍ RECOMMENDED SOLUTION

Standardize on busId as the canonical RTDB key — not tripId — because a bus is the natural, stable realtime tracking unit (your own data model already enforces at most one active trip per bus via trip_status on the Bus model), and the backend already writes this way. Keep the backend service unchanged. Update the frontend: in DriverPage.jsx, replace every read/write/remove call that currently keys off activeTripId with the driver's own assigned busId (already available from the authenticated driver's bus). Update useRealtime.js's active-trip hook to accept and index by busId instead of trip ID, and check ParentPage.jsx for the same pattern since parents also listen to bus state. If any consumer still needs the trip ID for display or API calls, include it as a trip_id field inside the JSON value written to that node — not as part of the path — so nothing downstream needs a second lookup.


## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: inspect before changing, minimal targeted diffs, verify cross-file dependencies before assuming behavior, preserve existing API/data shapes elsewhere.

Task: Fix a confirmed P1 issue — the backend writes the live active-trip node to Firebase RTDB at active_trips/{schoolId}/{busId} (see bus-backend/app/Services/ FirebaseService.php lines ~37 and ~51), but the frontend reads/writes/removes it keyed by the trip ID instead of the bus ID, in bus-frontend/src/pages/driver/DriverPage.jsx (around lines 225, 288, 343, 373, 400) and in bus-frontend/src/context/useRealtime.js (around lines 28-35). This key mismatch means the frontend is looking at the wrong RTDB path on every trip.

## Do the following:

1. Confirm the exact path FirebaseService.php writes to and remove/finalize logic, to

lock in busId as the canonical key — do not change the backend service. 2. In DriverPage.jsx, replace every RTDB path reference that currently uses the trip ID (e.g., activeTripId) with the driver's assigned bus ID, which should already be available from the authenticated driver/bus context. Check how the bus ID is obtained elsewhere in this file or in DriverContext/hooks and reuse that, do not invent a new

source for it. 3. Update useRealtime.js's active-trip hook(s) to accept/index by busId instead of tripId. Check bus-frontend/src/hooks for a related useFirebaseActiveTrip.js file and

apply the same fix there if it exists. 4. Check bus-frontend/src/pages/parent/ParentPage.jsx for the same busId-vs-tripId

pattern in its Firebase listeners and fix it consistently. 5. If any of this code needs the trip ID after this change, read it from a trip_id field inside the RTDB node's JSON value (which FirebaseService.php should already include, or you may need to add it there) — do not put the trip ID back into the path. 6. Do not change unrelated Firebase paths (bus_locations, notifications) unless you find they have the exact same busId/tripId inconsistency — if so, note it separately

rather than silently fixing it as part of this task. 7. Run php artisan test and any relevant frontend checks. Report every file changed and

the exact key shape you standardized on.


## Firebase Write Rule Lacks Driver-Bus Ownership Check

P2 — MEDIUM

database.rules.json (lines 17, 59-65, 78-83)

## ▍ PROBLEM

The write rule for active_trips/{schoolId}/{tripId} (soon to be {busId} per Fix #2) only checks that the requester holds role admin or driver somewhere in that school — it does not check that the specific driver making the request actually owns/drives the specific bus referenced by the path. This is inconsistent with your own bus_locations rule elsewhere in the same file, which does check ownership. Right now this is latent (Fix #1 shows nobody can even authenticate to Firebase yet), but the moment Fix #1 ships, this gap becomes live and exploitable.

Impact: Any authenticated driver in a school could write to or delete another bus's active-trip node — falsifying another bus's live location, marking another driver's trip as finished, or wiping their in-progress state. This is a tenant-internal privilege escalation between drivers of the same school.

Must be fixed in the same change set as Fix #1 and Fix #2, since all three touch database.rules.json and the key- shape decision from Fix #2 determines exactly how ownership is expressed in the rule.

## ▍ RECOMMENDED SOLUTION

Mirror the ownership pattern already used by the bus_locations rule: add a condition to the active_trips/{schoolId}/{busId} write rule that verifies the requesting driver's UID matches the driver_id of that specific bus, e.g. by referencing root.child('buses/'+\$schoolId+'/'+ \$busId+'/driver_id').val() === auth.uid (adjust the exact node path to whatever mirror-of-SQL structure you decide to maintain in RTDB, or read the value directly out of newData/data if the bus-to-driver mapping is embedded in the trip node itself), OR-ed with the existing admin check so admins retain full access. This should ship together with Fix #1 and Fix #2's rule changes as one reviewed diff to database.rules.json, not as a separate PR, to avoid rules being briefly inconsistent with the key shape in use.


## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first and follow its rules on minimal changes and not inventing architecture. This task should be done together with (immediately after) the fixes for "Firebase Realtime Auth Is Missing" and "Active-Trip Firebase Key Mismatch" in the same database.rules.json, since they are related.

Task: Fix a confirmed P2 security issue — the write rule for active_trips/{schoolId}/ {busId} in database.rules.json (around lines 17, 59-65, 78-83) only checks that the requester has role admin or driver in that school, with no check that the specific driver owns the specific bus being written to. This is inconsistent with the existing bus_locations rule in the same file, which does enforce ownership.

## Do the following:

1. Read the full database.rules.json and specifically study how the bus_locations rule currently expresses driver-bus ownership (what node/field it checks). 2. Apply the same ownership check pattern to the active_trips/{schoolId}/{busId} write rule (using whatever key name Fix #2 settled on — confirm it is busId before writing the rule), so a driver can only write/remove the active-trip node for the bus they are actually assigned to, while admins retain full write access via the existing admin

check.

3. Do not change read rules or any other node's rules unless you find the exact same missing-ownership pattern elsewhere — if so, flag it separately rather than fixing it silently.

4. If the ownership lookup requires data that isn't currently mirrored into RTDB (e.g.,

a buses/{schoolId}/{busId}/driver_id node), check bus-backend/app/Services/

FirebaseService.php to see whether that data is already written there; if not, add the minimal write needed so the rule can reference it, keeping backend and rules in sync. 5. Report the exact rule diff and explain how you verified it does not also lock out legitimate admin or the assigned driver's own access.


## Trip Start/Finalize Not Resilient to Firebase Failure

bus-backend/app/Http/Controllers/Api/TripController.php (44-70, 128-146, 218-244, 295-299)

## ▍ PROBLEM

In start(), the sequence is: commit the SQL transaction (complete stale active trips, reset bus students to waiting, create presence rows, set the bus's trip_status to in_progress) → bulk-insert notifications → then call Firebase to write the active-trip node. If that Firebase call throws (network blip, quota, bad credentials, timeout), the exception surfaces to the HTTP response after the SQL work has already been committed. The driver's app shows a failure state, but the database already reflects a trip in progress — retrying from the frontend can now conflict with "stale active trip" handling on the next attempt. The mirror problem exists in finalize(): SQL marks the trip and bus completed and upserts attendance, but if the subsequent Firebase remove call fails, nothing retries it — the RTDB node is left behind, so any parent or admin still watching that bus's live state keeps seeing an "active trip" that is, in the database, already finished.

Impact: Drivers can see false failure messages for trips that actually started; parents can see phantom "still active" trips for trips that are actually completed; and there is currently no recovery mechanism — a transient Firebase outage becomes a permanent state drift until someone manually intervenes.

Independent of Fixes #1-#3, but should be done after them since it changes how the same Firebase calls in TripController are wrapped, and you don't want to touch this code twice.

## ▍ RECOMMENDED SOLUTION

Make SQL the sole source of truth for the HTTP response, and make the Firebase write/remove best-effort and self-healing rather than a hard dependency of the request: wrap each Firebase call in try/catch inside start() and finalize(); on failure, log the failure (school_id, bus_id, trip_id) — ideally into a small dedicated table such as firebase_sync_failures — and still return the normal success response to the driver, since the SQL transaction already succeeded. Then dispatch a queued job (e.g. SyncActiveTripToFirebase / RemoveActiveTripFromFirebase) using DB::afterCommit() or a model/event listener tied to the trip's started/finalized transition, with Laravel's built-in retry/backoff, so a transient outage is retried automatically instead of silently leaving RTDB stale. This does not change any validation, presence logic, notification content, or response shape — it only changes when and how the Firebase side effect is allowed to fail.


## Excel Student Import Can Corrupt Cross-Tenant Parent Data

P1 — HIGH

bus-backend/app/Imports/StudentsImport.php (87-124) • bus-backend/app/Http/Controllers/Api/ AdminController.php (342-343)

## ▍ PROBLEM

AdminController passes the current admin's \$schoolId into StudentsImport's constructor when kicking off an import, but the constructor never stores it as a property, and it is never used afterward. The parent-resolution line runs User::firstOrCreate(['cin' => \$parentCin]) with no school_id in either the lookup or the create attributes. Your BelongsToSchool global scope only applies for an authenticated, non-super-admin request context — imports frequently run in a queued or console- triggered context where that guard may not be bound the same way, so this lookup can silently span every school's users rows, not just the current tenant's. CIN (national ID) numbers are unique per person nationally, not per school, so a collision across two different schools' parent bases is a very realistic scenario, not a theoretical one.

Impact: Two failure modes, both serious: (a) if a parent with that CIN already exists under a different school, this import will find and reuse that unrelated person's account and overwrite their name/email/phone with this school's spreadsheet data — corrupting another tenant's data; (b) if no match exists anywhere, the newly created parent has school_id = null, which breaks that parent's dashboard and the assumptions your link-child flow makes about non-null school_id after linking.

Independent of the Firebase-related fixes; can be done in parallel with Fix #4, but is grouped after it in this list per your own stated fix order.

## ▍ RECOMMENDED SOLUTION

Actually store the injected school ID and scope the parent lookup by it: give StudentsImport a real constructor property (private int \$schoolId) set from the argument AdminController already passes in, then change the lookup to User::firstOrCreate(['cin' => \$parentCin, 'school_id' => \$this->schoolId], [...]) so both the search and any newly created row are tenant-scoped. Additionally, add a migration creating a unique composite index on (school_id, cin) in the users table, so this tenant boundary is enforced at the database layer as well as in application code — protecting against any future code path making the same mistake. Confirm this change does not affect super_admin accounts (which legitimately have no school_id) since this fix only touches the school- scoped import path, not the users table's general schema.


## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules on tenant (school_id) scoping being mandatory for tenant-owned data, and on adding Rule::exists(...)->where('school_id', ...) style constraints where relevant.

Task: Fix a confirmed P1 tenant-isolation bug. bus-backend/app/Http/Controllers/Api/ AdminController.php (around lines 342-343) passes a \$schoolId into bus-backend/app/ Imports/StudentsImport.php's constructor, but StudentsImport never stores or uses it (see lines 87-124). The parent lookup there is User::firstOrCreate(['cin' => \$parentCin]) with no school_id, meaning it can match and mutate a parent belonging to a completely different school, or create a parent with a null school_id.

## Do the following:

1. Inspect StudentsImport.php's full constructor and the parent-resolution block, and inspect AdminController.php around lines 342-343 to see exactly how \$schoolId is currently passed in.

2. Add a proper constructor property for the school ID in StudentsImport (e.g. private int \$schoolId, set via the constructor argument already being passed from AdminController), and change the parent lookup to scope both the search condition and the creation attributes by school_id: User::firstOrCreate(['cin' => \$parentCin, 'school_id' => \$this->schoolId], [ ...other default attributes as currently written... ]).

3. Do not change any other field mapping, validation, or row-processing logic in StudentsImport.php beyond this scoping fix.

4. Add a new Laravel migration adding a unique composite database index on (school_id, cin) for the users table, to enforce this at the DB layer. Check existing migrations in database/migrations for the current users table schema and naming conventions before writing it, and confirm this index does not conflict with existing unique constraints (e.g. if cin is already globally unique, that constraint must be relaxed/adjusted appropriately — investigate and report before changing it).

5. Confirm super_admin accounts, which have a null school_id, are unaffected since they

are never the subject of a school-scoped import.

6. Add or update a PHPUnit test that imports two schools' student sheets containing parents with the same CIN and asserts they resolve to two distinct User rows with correct, separate school_id values. Run php artisan test and report results.


## Bulk Trip Notifications Never Reach the WebSocket Broadcaster

P2 — MEDIUM

bus-backend/app/Http/Controllers/Api/TripController.php (128, 295) • bus-backend/app/ Services/NotificationBroadcaster.php (9-28)

## ▍ PROBLEM

Trip start and finalize both create their notifications via Notification::insert(\$notifications) — a raw multi-row bulk insert used for performance. NotificationBroadcaster, however, is only invoked on the single-row Notification::create() path. Eloquent's insert() bypasses model events (and any explicit call sites wired only to create()) entirely, so none of these bulk-inserted notifications ever reach the local WebSocket push service.

Impact: The exact two events that are most time-sensitive to a parent or driver — a bus trip starting or finishing — are the ones that silently skip realtime delivery. Affected users only find out via their next DB poll, undermining the purpose of having a WebSocket notification channel at all.

Independent of the Firebase fixes; safe to do any time after Fix #4 since both touch TripController's start/finalize methods.

## ▍ RECOMMENDED SOLUTION

Add an explicit broadcast step immediately after each bulk insert in TripController: iterate the same \$notifications array (or re-fetch the just-inserted rows if IDs are needed) and call the same broadcaster

Notification::create()

method

NotificationBroadcaster::push(\$notification) per row. Keep the bulk insert itself unchanged for DB performance — only add the broadcast loop on top of it. As an optional, longer-term improvement (not required to close this fix), consider centralizing notification creation through one service method that both inserts and broadcasts, so this gap can't reappear at a future call site — mention this as a suggestion, don't force a larger refactor as part of this fix.

path

that

the

already

uses,

e.g.


CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: prefer existing services/helpers over new abstractions, keep changes small and targeted.

Task: Fix a confirmed P2 issue. In bus-backend/app/Http/Controllers/Api/ TripController.php, trip start (around line 128) and finalize (around line 295) create notifications via Notification::insert(\$notifications), a bulk insert that bypasses Eloquent model events. bus-backend/app/Services/NotificationBroadcaster.php (lines 9-28) is only ever invoked on the Notification::create() path, so these bulk-inserted trip-start/finalize notifications never get pushed over the local WebSocket broadcaster and only appear after a DB poll.

Do the following:

1. Inspect NotificationBroadcaster.php fully to see the exact method signature used to

push a single notification, and how/where it is currently called from the

Notification::create() path.

2. In TripController.php, immediately after each Notification::insert(\$notifications)

call (both in start() and finalize()), add a loop that calls that same broadcaster

method for each notification in the \$notifications array, so they reach the WebSocket

channel the same way single-created notifications do.

3. Do not change the bulk insert itself, its performance characteristics, or the

notification content/shape.

4. If broadcasting requires notification IDs that only exist after insert (e.g., for a "mark as read" reference), check whether Notification::insert() returns them or whether you need to re-fetch the just-inserted rows by a shared trip_id/created_at batch marker — inspect the notifications table schema/migration first rather than assuming. 5. Add or update a test asserting that starting/finalizing a trip results in the broadcaster being invoked once per created notification. Run php artisan test and report results.


## Leftover Production Debug Logging on Every Protected Request

P2 — MEDIUM

bus-backend/app/Http/Middleware/EnsureSchoolActive.php (15-22)

## ▍ PROBLEM

This middleware sits in front of every admin/driver/parent business route (anywhere the school.active gate applies) and calls Log::info('EnsureSchoolActive', [...]) with user and school details, explicitly marked // Temp debug in the source — a clear leftover from a debugging session that was never removed before shipping.

Impact: Every protected request now writes a log line containing user/school metadata, on an app that handles children's and parents' data. This inflates log volume unnecessarily and retains identifying metadata longer than needed for no operational benefit — nothing else in the codebase reads or depends on this log line.

No dependency on any other fix in this list; safe to do at any point, placed here per your stated fix order.

## ▍ RECOMMENDED SOLUTION

Remove the Log::info(...) call outright — the audit found no functional or business-logic dependency on it. If the team wants to retain some visibility for diagnosing "inactive school" lockouts during local development, gate it behind if (config('app.debug')) { Log::debug(...); } so it never fires in production, rather than leaving an always-on info-level log. This is a pure deletion/guard with zero behavioral impact on the middleware's actual gating logic.

## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: prefer minimal changes, do not rewrite working code unnecessarily.

Task: Fix a confirmed P2 issue. bus-backend/app/Http/Middleware/EnsureSchoolActive.php (around lines 15-22) contains a Log::info('EnsureSchoolActive', [...]) call marked "// Temp debug" in a comment, logging user/school metadata on every single protected request (admin, driver, parent routes gated by school.active).

Do the following:

1. Inspect EnsureSchoolActive.php fully to confirm this log call has no other purpose or downstream consumer (e.g., no log-parsing job, no audit trail requirement referencing it) — check app/Services and any AuditLog-related code first per AGENTS.md's caution against assuming behavior.

2. If confirmed unused elsewhere, delete the Log::info(...) call and its "// Temp debug" comment entirely, without changing any of the middleware's actual gating/ authorization logic (the checks that determine whether the request is allowed to proceed).

3. If you'd prefer to preserve optional local-dev visibility instead of a hard delete, wrap it in an if (config('app.debug')) check so it never logs in production — pick whichever is cleaner given the surrounding code style, but do not leave it as an always-on info-level log.

4. Run php artisan test to confirm no test depends on this log output, and report the change.


## Dead/Orphaned dropStudents() Completion Path

bus-backend/app/Http/Controllers/Api/DriverController.php (222) • bus-backend/routes/ api.php (71-80)

## ▍ PROBLEM

DriverController defines a dropStudents() method implementing some version of trip/student- completion logic, but no route in routes/api.php maps to it, and the frontend's real finalize flow goes through POST /trips/{trip}/finalize → TripController::finalize(). You now have two independent implementations of "how a trip/student gets marked complete" living in the codebase — one live and presumably tested (finalize()), and one unreferenced (dropStudents()) that may be missing steps finalize() has (attendance upsert, Firebase cleanup, bus completion) or may simply be an earlier draft superseded by it.

Impact: Low direct risk today since nothing calls it, but real risk of a future developer mistaking it for the real completion path, wiring a route to it accidentally, or copying stale/incomplete logic from it — silently reintroducing bugs that finalize() already solved.

No dependency on other fixes; pure cleanup, placed here per your stated fix order.

## ▍ RECOMMENDED SOLUTION

Compare dropStudents() line-by-line against TripController::finalize(). If it has no unique, still- desired behavior (which the audit indicates is the case — "appears to be an abandoned completion path"), delete the method entirely from DriverController. If comparison reveals some distinct behavior actually worth keeping, either fold that specific piece into finalize() or deliberately wire a clearly-named route to it for a distinct, intentional purpose — but never leave it both unreferenced and undeleted, since that ambiguity is the actual risk here, not the code itself.


## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: verify cross-file dependencies before declaring code broken/unused/safe to remove, and do not modify files unless explicitly requested by this task.

Task: Resolve a confirmed P2 dead-code issue. bus-backend/app/Http/Controllers/Api/ DriverController.php defines a dropStudents() method (around line 222) that is not mapped to any route in bus-backend/routes/api.php (checked around lines 71-80). The live trip-completion path is POST /trips/{trip}/finalize -> TripController::finalize().

Do the following:

1. Read dropStudents() in full and compare it line-by-line against TripController::finalize() (and any related private/helper methods it calls) to determine whether dropStudents() has any behavior that finalize() does not already cover.

2. Search the entire backend and frontend codebase for any reference to dropStudents (route definitions, tests, frontend API calls, string references) to confirm it is truly unreferenced before removing anything.

3. If it is confirmed unreferenced and fully superseded by finalize(), delete the

dropStudents() method from DriverController.php.

4. If it contains distinct behavior not present in finalize() that seems intentionally different (not just an earlier draft), do NOT delete it — instead, report exactly what that distinct behavior is and ask before deciding whether to merge it into finalize() or wire a deliberate new route to it.

5. Do not modify TripController.php, routes/api.php, or any other file as part of this task unless step 4 applies and you have explicit confirmation on how to proceed. 6. Run php artisan test to confirm nothing depended on the removed method, and report the outcome.


## Chatbot Fallback Gives Users Incorrect Architecture Facts

P3 — LOW

bus-backend/app/Http/Controllers/Api/ChatController.php (72-140)

## ▍ PROBLEM

When the real xAI-backed chat is unavailable or errors, ChatController falls back to canned/ simulated responses. Those fallback replies describe the app as running on Supabase/PostgreSQL/AWS and mention a "report generation" feature — none of which match the real stack (Laravel + MySQL) or a verified feature in this repo. Any parent, driver, or admin who hits the chatbot during an outage receives confidently wrong information about how the product works.

Impact: User-facing misinformation and potential support/debug confusion — low severity since it only surfaces during xAI outages, but easy to fix and worth closing before it's forgotten.

No dependency on other fixes; pure content cleanup.

## ▍ RECOMMENDED SOLUTION

Replace the fallback content with a simple, honest unavailability message (e.g., "the assistant is temporarily unavailable, please try again shortly or contact support") rather than trying to keep a second "facts about the app" text blob accurate over time. This is the minimal, safe fix: it removes the misinformation risk without creating a second source of truth about the architecture that could drift again in the future.

## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: minimal targeted changes, verify actual behavior rather than assuming.

Task: Fix a confirmed P3 issue. bus-backend/app/Http/Controllers/Api/ChatController.php (around lines 72-140) contains fallback/simulated chatbot replies used when the real xAI-backed chat is unavailable. These fallback replies incorrectly describe the app's architecture as using Supabase/PostgreSQL/AWS and mention a "report generation" feature, neither of which reflect this repo (Laravel 12 + MySQL, no verified report- generation feature).

## Do the following:

1. Read the full fallback reply content in ChatController.php to see every place stale/

incorrect architecture or feature claims appear.

2. Replace this fallback content with a simple, accurate "the assistant is temporarily unavailable, please try again shortly or contact support" style message, removing any fabricated architecture or feature claims entirely. Do not introduce a new set of "correct" architecture facts to recite to users — keep the fallback minimal and non- technical.

3. Do not change how/when the fallback is triggered (i.e., the xAI-unavailable detection logic) — only change the content of the fallback message(s). 4. Run php artisan test and report the change.


## Unused Duplicate Admin Model

bus-backend/app/Models/Admin.php (7-16)

## ▍ PROBLEM

An Admin Eloquent model exists with its own global scope and a role-setting hook, apparently intended as a dedicated model for school-admin users. In reality, every admin route/controller queries the User model filtered by role = 'admin' — Admin is never touched by the live code path. This leaves a second, parallel abstraction pointed at the same underlying users table.

Impact: Low direct risk, but real maintenance confusion — a future developer could use Admin by mistake and get different global-scope behavior than the rest of the app expects when working with admin users.

No dependency on other fixes; pure cleanup.

## ▍ RECOMMENDED SOLUTION

Confirm via a full repo-wide reference search that nothing instantiates, queries, or type-hints against Admin (per AGENTS.md's caution against assuming code is unused without verifying). If confirmed fully unreferenced, delete app/Models/Admin.php outright — a pure deletion with no behavioral change, since the real admin flow never touches it.

## CODEX PROMPT — Copy and send as-is

Context: BusTracker repo, governed by root AGENTS.md — read it first. Follow its rules: verify cross-file dependencies before declaring code unused or safe to remove; do not assume without checking.

Task: Resolve a confirmed P3 dead-code issue. bus-backend/app/Models/Admin.php (lines 7-16) defines an Admin Eloquent model (with its own global scope and role-setting hook) that appears to be an unused duplicate of the User model's admin-role handling, since all real admin controllers/routes query User filtered by role = 'admin' instead.

## Do the following:

1. Search the entire bus-backend codebase (controllers, models, services, middleware, factories, seeders, tests, and any config/service-provider bindings) for any reference to the Admin model class (use, instantiation, type-hint, relationship definition, or namespace import).

2. If zero references are found outside of the Admin.php file itself, delete app/ Models/Admin.php.

- 3. If any reference is found, do not delete it — instead, report exactly where it is referenced and what it would break, and stop there without making changes.

4. Run php artisan test after the deletion (if performed) to confirm no test suite depended on it, and report the outcome.


## Appendix — Cross-File Themes & Testing Gaps

These are not standalone numbered fixes, but context worth keeping in mind while working through the list above, taken from the underlying audit.

## ▍ SYSTEMIC OBSERVATIONS

- Realtime state currently has no single ownership boundary: Laravel writes to Firebase, the frontend also writes to Firebase independently, and SQL remains the actual authoritative store for trips/presences. Fixes #2 and #4 narrow this gap but do not fully eliminate the dual-write pattern — worth a longer-term architectural conversation once the immediate fixes are in.

- Notification delivery is currently split three ways: DB polling, a file-backed WebSocket log, and direct Firebase writes. Fix #6 patches the bulk-insert gap but does not unify these three channels — consider that a separate, non-urgent follow-up.

- External side effects (Firebase calls) are not currently isolated from SQL state transitions anywhere else in the codebase beyond what's covered in Fix #4 — worth auditing other controllers for the same commit-then-external-call pattern once these fixes land.

## ▍ TESTING GAPS TO CLOSE ALONGSIDE THESE FIXES

- No test currently simulates a Firebase failure after trip start/finalize SQL commits — add this as part of Fix #4.

- No test currently pins down the Firebase path contract (backend key vs. frontend expected key) — add this as part of Fix #2.

- No test currently verifies Excel import tenant scoping by school_id + cin — add this as part of Fix #5.

- No test currently exercises the Firebase RTDB rules or driver-ownership enforcement — add this as part of Fix #3 (can be a rules-emulator test if your team uses the Firebase emulator suite; otherwise document it as a manual verification step).

- No test currently proves trip start/finalize notifications reach realtime delivery — add this as part of Fix #6.

Closing note: Work through problems 1 → 10 in order, running your test suite after each one. Problems 1-3 must ship together as a single coordinated change to database.rules.json, firebase.js, and the frontend hooks — do not merge them independently, since a partial version of this change can leave the rules and the code paths briefly inconsistent with each other.
