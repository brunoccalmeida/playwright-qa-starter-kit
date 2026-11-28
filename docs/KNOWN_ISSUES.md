<!-- LTeX: language=en-US -->

# Known issues in the application under test

Defects in the [Restful Booker Platform](https://automationintesting.online) found by this test suite.

**How they are tracked:** each issue has a test marked `test.fail()` that asserts the **correct** behavior and links here. While the defect exists, the test "fails as expected" and the run stays green; once the defect is fixed, the test starts failing and signals that the marker must be removed. The suite keeps documenting the defect and detects its fix, without hiding it behind a skipped test.

**In the [test report](https://brunoccalmeida.github.io/playwright-qa-starter-kit/):** these tests count as passed and carry the `known-issue` tag; search `@known-issue` to list them. Each one names its issue, explains why it fails, and links to its entry below. The red error inside the test is the evidence of the defect, not a broken test.

Issues are numbered in the order they were found.

## KI-2: guest messages listed without authentication

- **Endpoint:** `GET /ui-api/message`
- **Expected:** 401 without the `token` cookie, like `GET /ui-api/booking`.
- **Actual:** 200 with the ID, guest name, subject and read status of every message (`GET /ui-api/message/count` is public too).
- **Impact:** security and privacy: anyone can read who wrote to the hotel and about what. Bookings with an email address also create messages ("You have a new booking!"), exposing the name of whoever booked.
- **Test:** [messages.spec.ts](../tests/api/messages.spec.ts), `GET /ui-api/message › requires authentication`.

## KI-3: logout does not invalidate the token

- **Endpoint:** `POST /ui-api/auth/logout`
- **Expected:** after logout, the token is no longer valid: `POST /ui-api/auth/validate` with it returns 403.
- **Actual:** logout returns `200 {"success":true}`, but the token stays valid: `validate` returns `200 {"valid":true}` and the token still opens protected endpoints (`GET /ui-api/booking?roomid=1` with the `token` cookie → 200; without it → 401).
- **Impact:** security. A leaked token cannot be revoked by its user.
- **Test:** [auth.spec.ts](../tests/api/auth.spec.ts), `POST /ui-api/auth/logout › invalidates the token`.

## KI-4: check-out before check-in returns 409

- **Endpoint:** `POST /ui-api/booking`
- **Expected:** 400, like the other invalid booking data (a short name → `400 {"errors":[...]}`).
- **Actual:** `409 {"error":"Failed to create booking"}`, the same response as an overlapping booking.
- **Impact:** API clients cannot tell "invalid dates" from "room already booked"; the message does not say what to fix.
- **Test:** [bookings.spec.ts](../tests/api/bookings.spec.ts), `POST /ui-api/booking › rejects a check-out before the check-in with 400`.

## KI-5: form fields without associated labels

- **Pages:** the contact form on the home page and the create-room form in the admin area (`/admin/rooms`).
- **Expected:** every field has an accessible name, so it can be found by its label.
- **Actual:** on the contact form, the "Message" label points to `id="message"`, but the textarea has `id="description"`; it can only be found by its test ID `ContactDescription`. On the create-room form, no field has a label: the column headers above it ("Room #", "Type", "Accessible", "Price") are plain paragraphs, not labels.
- **Impact:** accessibility: screen readers do not announce what each field is for.
- **Tests (browser):** [contact.spec.ts](../tests/e2e/contact.spec.ts), `Contact form › the message field is found by its label`; [admin-rooms.spec.ts](../tests/e2e/admin-rooms.spec.ts), `Admin rooms › the create-room fields are found by their labels`.

## KI-6: availability ignores partially overlapping bookings

- **Endpoint:** `GET /ui-api/room?checkin=&checkout=`
- **Expected:** a room with a booking that covers any night of the requested period is left out of the list.
- **Actual:** the room is left out only when the requested period **contains** the whole booking. With a booking from the 10th to the 13th: requesting 10–13 or 08–16 leaves it out; requesting 11–12 (inside), 12–15 (overlapping the end) or 08–11 (overlapping the start) lists it as available. Booking that period afterward returns 409.
- **Impact:** guests see the room as available and their booking fails.
- **Test:** [rooms.spec.ts](../tests/api/rooms.spec.ts), `GET /ui-api/room › leaves out a room booked for part of the requested dates`.

## KI-7: unknown room id returns 500

- **Endpoints:** `GET /ui-api/room/{id}` and `DELETE /ui-api/room/{id}`.
- **Expected:** `404` for an id with no room, whether it was deleted or never existed ([RFC 9110, 404 Not Found](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.5)).
- **Actual:** `500`, after about 31 seconds. Observed on 2026-11-27: `GET` on a room just deleted and on id `999999` returns `{"status":500,"error":"Internal Server Error"}` in 31.3 s (an existing room: 0.25 s); deleting the same room a second time returns `{"errors":["An unexpected error occurred"]}`. The delay comes from the UI API, which sends these requests through a fetch that retries a `500` after 1, 2, 4, 8 and 16 seconds ([`route.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/app/ui-api/room/%5Bid%5D/route.ts#L3)).
- **Impact:** a client cannot tell a missing room from a server failure ([RFC 9110, 500 Internal Server Error](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.1)), every lookup of a deleted room counts as a server error, and each one holds the request for half a minute.
- **Test:** [rooms.spec.ts](../tests/api/rooms.spec.ts), `DELETE /ui-api/room/{id} › a deleted room is not found`.

## KI-8: a stored booking is refused with 409

- **Endpoint:** `POST /ui-api/booking`
- **Expected:** the response says what happened to the booking: `201` when it is stored, an error only when it is not: a `409` means the request "could not be completed" ([RFC 9110, 409 Conflict](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.10)).
- **Actual:** if anything fails after the booking is stored, the guest gets `409 {"error":"Failed to create booking"}` about a second later, and the booking stays in the room. Reproduced on 2026-11-27 with a valid email address of 256 characters: `409` after 1.3 s, booking stored; with 255 characters: `201` in 0.2 s.
- **Cause, read in the [application source](https://github.com/mwinteringham/restful-booker-platform):** the booking service stores the booking and then, when the request has both email and phone, sends the guest's message to the message service ([`BookingService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/booking/src/main/java/com/automationintesting/service/BookingService.java#L110-L119)), which keeps the email in a 255-character column ([`db.sql`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/message/src/main/resources/db.sql)). A server error or an unreachable message service is not caught ([`MessageRequests.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/booking/src/main/java/com/automationintesting/requests/MessageRequests.java#L34)) and turns the response into a `500`. The UI API sends the `POST` through a fetch that retries on `408, 429, 500, 502, 503, 504` after 1, 2, 4, 8 and 16 seconds ([`route.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/app/ui-api/booking/route.ts#L3), [`fetch-retry.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/utils/fetch-retry.ts)); the retry clashes with the booking the first attempt stored. [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2): "A proxy MUST NOT automatically retry non-idempotent requests", and `POST` is not idempotent.
- **Impact:** the guest is told the room is taken while the booking holds it, and booking again is refused too. The same happens with a normal address whenever the message service fails for a moment: the suite's booking tests were most likely refused this way in CI (the stored booking had exactly the requested dates) ([#54](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/54)).
- **Test:** [bookings.spec.ts](../tests/api/bookings.spec.ts), `POST /ui-api/booking › does not refuse a booking it stored`.

## KI-9: room delete with an invalidated token returns 500

- **Endpoint:** `DELETE /ui-api/room/{id}`
- **Expected:** an authentication error, `401` or `403`. The room service itself answers `403` for a token the auth service does not know ([`RoomService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/room/src/main/java/com/automationintesting/service/RoomService.java#L66-L76)), as `POST /ui-api/auth/validate` answers for the same token; a `401`, as without a token, would fix the defect too.
- **Actual:** `500 {"errors":["An unexpected error occurred"]}` for a room that exists. Observed on 2026-11-27 and 2026-11-28 after logging the token out through the auth service (`POST /api/auth/logout`; `POST /ui-api/auth/validate` then answers `403`). Without a token, the same call answers `401 {"errors":["Authentication required"]}`.
- **Cause, read in the [application source](https://github.com/mwinteringham/restful-booker-platform):** the room service answers `403` with an empty body ([`RoomController.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/room/src/main/java/com/automationintesting/api/RoomController.java#L49-L54)). The UI API reads the body of every error response as JSON, and parsing the empty body throws, which its `catch` turns into the `500` ([`route.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/app/ui-api/room/%5Bid%5D/route.ts#L56-L71)).
- **Impact:** a client cannot tell an expired session from a server failure ([RFC 9110, 500 Internal Server Error](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.1)), so it cannot react by logging in again.
- **Test:** [rooms.spec.ts](../tests/api/rooms.spec.ts), `DELETE /ui-api/room/{id} › rejects an invalidated token with 401 or 403`.

## KI-10: unknown booking or message id returns 500

- **Endpoints:** `DELETE /ui-api/booking/{id}`, `GET /ui-api/message/{id}` and `DELETE /ui-api/message/{id}`.
- **Expected:** for `GET`, `404` for an id with no message ([RFC 9110, 404 Not Found](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.5)), as `GET /ui-api/booking/{id}` already answers for a deleted booking. For `DELETE`, `404` or a success with no effect: RFC 9110 lets the response to a repeated `DELETE` differ ([9.2.2 Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2)), and API guidelines disagree on which one to send ([Google AIP-135](https://google.aip.dev/135): `404`; [Microsoft REST API Guidelines](https://github.com/microsoft/api-guidelines/blob/vNext/azure/Guidelines.md): `204`). Either one fixes the defect, which is the server error.
- **Actual:** `500`. Observed on 2026-11-28, with an admin token, on a booking or message just deleted and on id `2147483647`, which is never assigned: deleting the booking returns `{"error":"Failed to delete booking"}` and deleting the message `{"error":"Failed to delete message"}`, both in about 0.2 s; `GET` on the message returns a Spring error body (`"status":500,"error":"Internal Server Error"`) after about 31 seconds. `GET /ui-api/booking/2147483647` answers `404`, so that id reaches the services' not-found branch, as a deleted one does.
- **Cause, read in the [application source](https://github.com/mwinteringham/restful-booker-platform):** the booking and message services answer a delete of a missing id with `404` and an empty body ([`BookingService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/booking/src/main/java/com/automationintesting/service/BookingService.java#L71-L81), [`MessageService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/message/src/main/java/com/automationintesting/service/MessageService.java#L62-L72)). The UI API turns any error of the booking service into a `500` ([`route.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/app/ui-api/booking/%5Bid%5D/route.ts#L85-L96)), and reads the message service's empty body as JSON, which throws into the same `500` ([`route.ts`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/assets/src/app/ui-api/message/%5Bid%5D/route.ts#L119-L134)). For `GET`, the message service itself fails: it reads the first row without checking that there is one ([`MessageDB.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/message/src/main/java/com/automationintesting/db/MessageDB.java#L91-L99)), so its own not-found branch is never reached, and the UI API retries the `500` after 1, 2, 4, 8 and 16 seconds, as in [KI-7](#ki-7-unknown-room-id-returns-500).
- **Impact:** a client cannot tell a booking or message that is already gone from a server failure ([RFC 9110, 500 Internal Server Error](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.1)), so deleting twice, or deleting what someone else deleted, looks like an outage; opening a deleted message holds the request for half a minute.
- **Tests:** [bookings.spec.ts](../tests/api/bookings.spec.ts), `DELETE /ui-api/booking/{id} › answers an unknown id with 404, 200 or 204`; [messages.spec.ts](../tests/api/messages.spec.ts), `GET /ui-api/message/{id} › an unknown id is not found` and `DELETE /ui-api/message/{id} › answers an unknown id with 404, 200 or 204`. They ask for id `2147483647` instead of deleting an item of their own twice: in the shared environment, a reset restarts ids at 1, and a second delete could hit someone else's item.

## KI-11: booking or message delete with an invalidated token returns 500

- **Endpoints:** `DELETE /ui-api/booking/{id}` and `DELETE /ui-api/message/{id}`.
- **Expected:** an authentication error, `401` or `403`, as for a room in [KI-9](#ki-9-room-delete-with-an-invalidated-token-returns-500). The booking and message services answer `403` for a token the auth service does not know ([`BookingService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/booking/src/main/java/com/automationintesting/service/BookingService.java#L71-L81), [`MessageService.java`](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/message/src/main/java/com/automationintesting/service/MessageService.java#L62-L72)); a `401`, as without a token, would fix the defect too.
- **Actual:** `500` for a booking or message that exists: `{"error":"Failed to delete booking"}` and `{"error":"Failed to delete message"}`. Observed on 2026-11-28 after logging the token out through the auth service (`POST /api/auth/logout`; `POST /ui-api/auth/validate` then answers `403`).
- **Cause, read in the [application source](https://github.com/mwinteringham/restful-booker-platform):** the same UI API code as in KI-10: the booking route turns the service's `403` into a `500`, and the message route fails to read its empty body as JSON (links above).
- **Impact:** a client cannot tell an expired session from a server failure ([RFC 9110, 500 Internal Server Error](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.1)), so it cannot react by logging in again.
- **Tests:** [bookings.spec.ts](../tests/api/bookings.spec.ts) and [messages.spec.ts](../tests/api/messages.spec.ts), `DELETE /ui-api/{booking,message}/{id} › rejects an invalidated token with 401 or 403`.

## Test environment limit: rooms and bookings reset independently

This is a limit of the shared environment, not a numbered defect: no test asserts it.

- **How it works:** the [application source](https://github.com/mwinteringham/restful-booker-platform) has one reset schedule per service. Resetting rooms restarts their ids at 1; bookings stay until the booking service runs its own reset. Until then, a new room can inherit bookings from an older room with the same id. A new room inheriting 11 bookings was observed during this suite's development.
- **Consequence for the tests:** a test never assumes that a new room is empty, and each one books random dates one to ten years ahead.
- **Detected, not hidden:** a reset can also wipe a room in the middle of the test that created it ([#65](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/65): ids went from 54 to 4 between the room's creation and the page reading the list). No test can prevent that in a shared environment, and a retry would hide it. When a test fails and its room was deleted by something other than the test itself, the report adds an error that starts with `Environment:` and lists the room ids at that moment. The same applies to a known-issue test: it is reported as failed, not as its expected failure, because a missing room can make the bug's assertion fail, or pass, for a reason unrelated to the bug ([#78](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/78)).
- **Admin sessions end at the auth reset:** the auth service's scheduled reset deletes every token, whatever its age ([`DatabaseScheduler.java`](https://github.com/mwinteringham/restful-booker-platform/blob/trunk/auth/src/main/java/com/automationintesting/service/DatabaseScheduler.java), [`AuthDB.resetDB`](https://github.com/mwinteringham/restful-booker-platform/blob/trunk/auth/src/main/java/com/automationintesting/db/AuthDB.java)); nothing else in the [source](https://github.com/mwinteringham/restful-booker-platform/blob/trunk/auth/src/main/java/com/automationintesting/service/AuthService.java) ends a session (the stored expiry is never read, and another login does not affect an existing token). A session saved once per run therefore sent every later admin test to the login page ([#70](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/70)); each test now logs in on its own, so a reset can only fail the admin test running at that moment, which then shows the login form. A known-issue test expects its failure only from the assertions that prove the bug, so a session lost while opening the page is reported as a failure, not as the bug ([#78](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/78)). The UI API answers an invalidated token with a plain error, not `401`: `403` to read a booking, `500` (body `[]`) to list a room's bookings, `500` to delete a booking or a message ([#101](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/101)). So when a test fails and its admin token no longer validates, although the test did not log it out, the report adds an error that starts with `Environment:`. The cleanup logs in again and finishes, noting it in a `cleanup` annotation.
- **Refused bookings in CI:** in 3 of the 36 CI attempts up to 2026-11-08, the first bookings of a run were refused with `409` for 3 to 5 seconds; on 2026-11-26 two refusals showed the room already holding a booking with **exactly** the requested (random) dates. The stored booking points to [KI-8](#ki-8-a-stored-booking-is-refused-with-409), triggered by a moment when the message service failed; what made it fail is not observed.
- **Diagnosis:** a refused booking reports the room, the requested dates, how long the refusal took and the dates the room holds at that moment, marking the one that has the refused request's guest (names stay out of the report). The API tests book without email and phone, so the app does not call the message service for them: a refusal over a second marked `(same guest as the request)` in one of them would refute KI-8 as the cause and reopen [#54](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/54). A plain clash was refused in about 200 ms in local runs. An empty list would not settle it, because the room is read after the refusal and a reset could happen in between.

## Resolved issues

Kept so the numbering stays stable and the record shows how each fix was detected.

### KI-1: GET by id returns 500

- **Resolved:** 2026-11-26, by the application change [mwinteringham/restful-booker-platform#382](https://github.com/mwinteringham/restful-booker-platform/pull/382), which also moved the UI API from `/api` to `/ui-api`. The suite detected the fix: the `test.fail()` tests started failing with "Expected to fail, but passed" ([#59](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/59)).
- **Endpoints (then):** `GET /api/room/{id}`, `GET /api/booking/{id}`, `GET /api/message/{id}`, plus `PUT` and `DELETE` on `/api/{room,booking}/{id}`.
- **Was:** `500` with the body `Internal Server Error` (plain text, not JSON).
- **Impact while open:** the `/reservation/:id` page rendered blank, so guests could not book a room; the browser tests served that room from `GET /api/room` with `page.route`. Data created by the tests could not be deleted.
- **Now:** `GET`, `PUT` and `DELETE` by id under `/ui-api` return 200. The tests below assert it as regular tests: [rooms.spec.ts](../tests/api/rooms.spec.ts) `GET /ui-api/room/{id} › returns the room`; [bookings.spec.ts](../tests/api/bookings.spec.ts) `GET /ui-api/booking/{id} › returns the booking`; [messages.spec.ts](../tests/api/messages.spec.ts) `GET /ui-api/message/{id} › returns the full message`.
