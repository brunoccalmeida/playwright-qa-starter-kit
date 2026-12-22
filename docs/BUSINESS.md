<!-- LTeX: language=en-US -->

# Business rules

The rules of the system under test that a test must respect, written by this project; `copier update` never changes this file. The main session reads it when it plans a mission, and `mission:reviewer` reads it when a change touches the behavior it describes. `CLAUDE.md` names it by path, not with an `@` import, so it costs no context in a mission that does not need it.

The application under test, the [Restful Booker Platform](https://automationintesting.online), publishes no requirements. Each rule below therefore names its source:

- **OpenAPI:** a limit declared by the service itself, at `/api/{booking,room,message}/v3/api-docs` (read on 2026-12-22).
- **Test:** behavior the suite asserts and the application follows.
- **KI-n:** the application breaks the rule today. Why the rule is the expected behavior is in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

A behavior with no source is not a rule: see [Not rules](#not-rules).

## Glossary

- **Guest:** a visitor who books a room or sends a message, without logging in.
- **Admin:** the hotel's user, who logs in to manage rooms, bookings and messages.
- **Room:** what a guest books. It has a name, a type and a price.
- **Booking:** a room held for one guest between two dates.
- **Check-in, check-out:** the first and last dates of a booking. The guest sleeps every night from the check-in to the one before the check-out.
- **Message:** what a guest sends to the hotel through the contact form, or what the application sends for them when they book.
- **Token:** proof of an admin's login, sent as the `token` cookie.

## Rules

### Bookings

> **Two bookings of the same room never share a night.** (Test)
>
> - The room is booked from the 10th to the 13th. A booking from the 12th to the 15th is refused with `409`: both include the night of the 12th.
> - A booking from the 13th to the 15th is accepted: a check-in may fall on the previous check-out day.

> **A search for dates leaves out every room booked for any of those nights.** (Test for the same dates; [KI-6](KNOWN_ISSUES.md#ki-6-availability-ignores-partially-overlapping-bookings) for part of them)
>
> - The room is booked from the 10th to the 13th. A search from the 10th to the 13th leaves it out.
> - A search from the 12th to the 15th leaves it out too. Today the application lists it.
> - A search for dates after the 13th lists it.

> **The check-out is not before the check-in.** ([KI-4](KNOWN_ISSUES.md#ki-4-check-out-before-check-in-returns-409))
>
> - A check-in on the 13th with a check-out on the 10th is invalid data: `400`. Today the application answers `409`, as if the room were taken.
> - Both on the same day: no source says.

> **A refused booking is not stored.** ([KI-8](KNOWN_ISSUES.md#ki-8-a-stored-booking-is-refused-with-409))
>
> - `201`: the room holds the booking.
> - `409` or `400`: it does not. Today, a failure after the booking is stored answers `409` and keeps it.

> **The guest's first name has 3 to 18 characters and the last name 3 to 30.** (OpenAPI; Test for the lower limits)
>
> - "Al" as the first name or "Bo" as the last name: `400`.

> **When given, the guest's email is a valid address and the phone has 11 to 21 characters.** (OpenAPI)
>
> - The OpenAPI also lists both as required, but a booking without them is accepted: see [Not rules](#not-rules).

### Rooms

> **A room has a name and a type, and its price, when given, is from 1 to 999.** (OpenAPI; Test for the type)
>
> - The type is Single, Double, Twin, Family or Suite. "Castle": `400`.
> - An empty name, or a price of 0 or 1000: outside the declared limits.

### Messages

> **A message has a name, a valid email, a phone of 11 to 21 characters, a subject of 5 to 100 and a text of 20 to 2000.** (OpenAPI; Test for the email, the phone and the subject)
>
> - "not-an-email", the phone "123" or the subject "Hi": `400`, and the errors include one for each of these fields.

### Access

> **Only an admin creates and deletes rooms, reads and deletes bookings, and reads the list of messages and deletes them.** (Test; [KI-2](KNOWN_ISSUES.md#ki-2-guest-messages-listed-without-authentication), [KI-9](KNOWN_ISSUES.md#ki-9-room-delete-with-an-invalidated-token-returns-500), [KI-11](KNOWN_ISSUES.md#ki-11-booking-or-message-delete-with-an-invalidated-token-returns-500))
>
> - Without a token, creating or deleting a room, or listing a room's bookings: `401`.
> - Without a token, listing the messages: `401`. Today the application answers `200` with the list.
> - With a token that is no longer valid, deleting any of the three: `401` or `403`. Today the application answers `500`.
> - A guest lists rooms, books one and sends a message without a token.

> **Logging out ends the session.** ([KI-3](KNOWN_ISSUES.md#ki-3-logout-does-not-invalidate-the-token))
>
> - After the logout, the token no longer validates: `403`. Today it stays valid.

## Not rules

Observed behaviors with no written requirement. None is a defect or gets a `test.fail()` test: a test that asserts an invented rule proves nothing. If the application's owner states the rule, move it above.

- The home page shows only the first 3 rooms. A regular test relies on it ([home.spec.ts](../tests/e2e/home.spec.ts)), which records the current behavior and does not make it a requirement.
- A booking with both an email and a phone also sends the hotel a message ([application source](https://github.com/mwinteringham/restful-booker-platform/blob/2069ba1c622c7327395d329eccdbe4e8ea90349f/booking/src/main/java/com/automationintesting/service/BookingService.java#L110-L119)). Deleting the booking keeps that message, and deleting a room keeps its bookings (observed on 2026-11-28).
- A booking in the past is accepted.
- A booking without an email and a phone is accepted, although the booking service's OpenAPI lists both as required. The sources disagree, so neither one is taken as the rule.
- Creating a room with the form left empty is refused with `400`, and the page shows no message.
