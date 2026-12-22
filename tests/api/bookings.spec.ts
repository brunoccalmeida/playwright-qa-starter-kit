import type { APIRequestContext, APIResponse } from '@playwright/test';
import {
  BookingApi,
  bookingListSchema,
  bookingSchema,
  type NewBooking,
} from '../../src/api/booking-api.ts';
import {
  createBookingOrExplain,
  expectOverlapRefused,
  SAME_GUEST,
} from '../../src/api/create-booking.ts';
import { expectJson, expectStatus } from '../../src/api/expect-json.ts';
import { errorListSchema, errorSchema } from '../../src/api/schemas.ts';
import {
  futureStay,
  NEVER_ASSIGNED_ID,
  newBooking,
  newGuestBooking,
  stayAfter,
} from '../../src/data/factories.ts';
import { KNOWN_ISSUE_WORKED_AROUND, notesWorkaround } from '../known-issues.ts';
import { expect, knownIssue, test } from '../fixtures.ts';

test.describe('POST /ui-api/booking', () => {
  test('creates a booking and echoes it back', async ({ createBooking, room }) => {
    const booking = newBooking(room.roomid, futureStay());

    const body = await createBooking(booking);

    expect(body).toMatchObject({
      roomid: booking.roomid,
      firstname: booking.firstname,
      lastname: booking.lastname,
      depositpaid: booking.depositpaid,
      bookingdates: booking.bookingdates,
    });
  });

  test('rejects an overlapping booking with 409', async ({
    bookingApi,
    createBooking,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const first = await createBooking(newBooking(room.roomid, stay));

    // Starts on the second night of the first stay
    const overlapping = newBooking(room.roomid, stayAfter(stay, -2));
    deleteBookingAfterTest(overlapping);
    const response = await bookingApi.create(overlapping);

    const body = await expectOverlapRefused(bookingApi, response, overlapping, adminToken, first);
    expect(body.error).toBe('Failed to create booking');
  });

  // The booking reset can run between the two creates of the test above (#140):
  // deleting the first booking stands in for it
  test('names the environment when an overlap is accepted because the first booking is gone', async ({
    bookingApi,
    createBooking,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const first = await createBooking(newBooking(room.roomid, stay));
    await expectStatus(await bookingApi.delete(first.bookingid, adminToken), 200);
    const overlapping = newBooking(room.roomid, stayAfter(stay, -2));
    deleteBookingAfterTest(overlapping);
    const response = await bookingApi.create(overlapping);

    const failure = await expectOverlapRefused(
      bookingApi,
      response,
      overlapping,
      adminToken,
      first,
    ).then(
      () => 'refused',
      (error: unknown) => String(error),
    );

    expect(failure).toMatch(
      new RegExp(`^Error: Environment: booking #${String(first.bookingid)}, .* is gone`),
    );
    expect(failure).toContain('Expected HTTP 409, received 201');
    expect(failure).not.toContain(overlapping.lastname);
    expect(failure).not.toContain(adminToken);
  });

  // The reset restarts the ids, so the accepted booking can get the id the first
  // one had: a first booking with that id and another guest stands in for it
  test('names the environment when the accepted overlap reuses the id of the first booking', async ({
    bookingApi,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    const overlapping = newBooking(room.roomid, futureStay(3));
    deleteBookingAfterTest(overlapping);
    const response = await bookingApi.create(overlapping);
    const accepted = await expectJson(response, 201, bookingSchema);
    const first = { ...accepted, lastname: newBooking(room.roomid, futureStay()).lastname };

    const failure = await expectOverlapRefused(
      bookingApi,
      response,
      overlapping,
      adminToken,
      first,
    ).then(
      () => 'refused',
      (error: unknown) => String(error),
    );

    expect(failure).toMatch(
      new RegExp(`^Error: Environment: booking #${String(first.bookingid)}, .* is gone`),
    );
  });

  // The app refuses overlaps, so the 201 of a booking that does not overlap
  // stands in for the broken rule
  test('blames the app when an overlap is accepted and the first booking is still there', async ({
    bookingApi,
    createBooking,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const first = await createBooking(newBooking(room.roomid, stay));
    const accepted = newBooking(room.roomid, stayAfter(stay));
    deleteBookingAfterTest(accepted);
    const response = await bookingApi.create(accepted);

    const failure = await expectOverlapRefused(
      bookingApi,
      response,
      accepted,
      adminToken,
      first,
    ).then(
      () => 'refused',
      (error: unknown) => String(error),
    );

    expect(failure).toMatch(/^Error: Expected HTTP 409, received 201/);
    expect(failure).toContain(`#${String(first.bookingid)}: ${stay.checkin} to ${stay.checkout}`);
    expect(failure).not.toContain('Environment:');
  });

  test('accepts a check-in on the previous check-out day', async ({ createBooking, room }) => {
    const stay = futureStay();
    await createBooking(newBooking(room.roomid, stay));

    const next = newBooking(room.roomid, stayAfter(stay));

    expect(await createBooking(next)).toMatchObject({ bookingdates: next.bookingdates });
  });

  test('explains a refused booking without exposing guest data or the token', async ({
    createBooking,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const first = await createBooking(newBooking(room.roomid, stay));
    const clash = newGuestBooking(room.roomid, stay);

    const failure = await createBooking(clash).then(
      () => 'created',
      (error: unknown) => String(error),
    );

    expect(failure).toContain('HTTP 409');
    expect(failure).toContain(
      `Requested: room ${String(room.roomid)}, ${stay.checkin} to ${stay.checkout}`,
    );
    expect(failure).toMatch(/Refused after \d+ ms/);
    expect(failure).toContain(`#${String(first.bookingid)}: ${stay.checkin} to ${stay.checkout}`);
    expect(failure).not.toContain(SAME_GUEST);
    expect(failure).not.toContain(first.lastname);
    expect(failure).not.toContain(clash.lastname);
    expect(failure).not.toContain(clash.email);
    expect(failure).not.toContain(adminToken);
  });

  // The app can store a booking and still answer 409 (KI-8): this mark tells
  // that case apart from a clash with someone else's booking
  test('marks a booking the room already holds for the refused guest', async ({
    createBooking,
    room,
  }) => {
    const booking = newBooking(room.roomid, futureStay());
    const first = await createBooking(booking);

    const failure = await createBooking(booking).then(
      () => 'created',
      (error: unknown) => String(error),
    );

    const { checkin, checkout } = booking.bookingdates;
    expect(failure).toContain(
      `#${String(first.bookingid)}: ${checkin} to ${checkout}${SAME_GUEST}`,
    );
    expect(failure).not.toContain(booking.lastname);
  });

  // A booking reset (or a restart of the booking service) deletes every
  // booking and restarts ids at 1, so a refusal can be about data that is not
  // the test's (#91): deleting one of the test's bookings stands in for it
  test('names the environment when a booking the test created is gone', async ({
    bookingApi,
    createBooking,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const kept = await createBooking(newBooking(room.roomid, stay));
    const gone = await createBooking(newBooking(room.roomid, stayAfter(stay, 2)));
    await expectStatus(await bookingApi.delete(gone.bookingid, adminToken), 200);

    const failure = await createBooking(newBooking(room.roomid, stay)).then(
      () => 'created',
      (error: unknown) => String(error),
    );

    expect(failure).toContain('HTTP 409');
    expect(failure).toContain(
      `Environment: booking #${String(gone.bookingid)}, created in this test for room ` +
        `${String(room.roomid)}, is gone`,
    );
    expect(failure).not.toContain(`booking #${String(kept.bookingid)}, created in this test`);
  });

  test('does not name a booking of another room as gone', async ({
    bookingApi,
    createBooking,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    const stay = futureStay(3);
    const kept = await createBooking(newBooking(room.roomid, stay));
    // Only the refused room is listed: a booking elsewhere is not in it
    const elsewhere = { ...kept, roomid: room.roomid + 1, bookingid: kept.bookingid + 1 };
    const clash = newBooking(room.roomid, stay);
    deleteBookingAfterTest(clash);

    const failure = await createBookingOrExplain(
      bookingApi,
      clash,
      adminToken,
      [kept, elsewhere],
      notesWorkaround(test.info(), 'KI-12'),
    ).then(
      () => 'created',
      (error: unknown) => String(error),
    );

    expect(failure).toContain('HTTP 409');
    expect(failure).not.toContain('created in this test');
  });

  test('keeps the refusal and hides the token when the room cannot be listed', async ({
    request,
    createBooking,
    deleteBookingAfterTest,
    room,
    adminToken,
  }) => {
    // A failed request's call log lists its headers, the token cookie included
    class ListingFails extends BookingApi {
      override listByRoom(): Promise<APIResponse> {
        return Promise.reject(new Error(`Cookie: token=${adminToken}`));
      }
    }
    const stay = futureStay(3);
    await createBooking(newBooking(room.roomid, stay));
    const clash = newBooking(room.roomid, stay);
    deleteBookingAfterTest(clash);

    const failure = await createBookingOrExplain(
      new ListingFails(request),
      clash,
      adminToken,
      [],
      notesWorkaround(test.info(), 'KI-12'),
    ).then(
      () => 'created',
      (error: unknown) => String(error),
    );

    expect(failure).toContain('HTTP 409');
    expect(failure).toContain('could not be listed');
    expect(failure).not.toContain(adminToken);
  });

  // KI-12: under concurrent creates the app can answer with another client's
  // booking while storing the requested one. Creating a decoy first and
  // answering with its response forces that state on the real app
  type Decoy = { booking: NewBooking; answeredId: number };
  function answersWithDecoy(
    request: APIRequestContext,
    decoys: Decoy[],
    { storeRequested }: { storeRequested: boolean },
  ): BookingApi {
    const base = new BookingApi(request);
    return new (class extends BookingApi {
      override async create(booking: NewBooking): Promise<APIResponse> {
        const decoy = newBooking(booking.roomid, stayAfter(booking.bookingdates, 5));
        const decoyResponse = await base.create(decoy);
        const { bookingid } = await expectJson(decoyResponse, 201, bookingSchema);
        decoys.push({ booking: decoy, answeredId: bookingid });
        if (storeRequested) {
          await expectStatus(await base.create(booking), 201);
        }
        return decoyResponse;
      }
    })(request);
  }
  // The fixtures (createBooking included) get the swapping client; the
  // decoys are deleted by their unique names, as the app may swap them too
  const swapped = test.extend<{ decoys: Decoy[] }>({
    decoys: async ({ request, adminToken }, use) => {
      const decoys: Decoy[] = [];
      await use(decoys);
      const api = new BookingApi(request);
      for (const { booking } of decoys) {
        const listed = await api.listByRoom(booking.roomid, adminToken);
        const { bookings } = await expectJson(listed, 200, bookingListSchema);
        for (const { bookingid } of bookings.filter((b) => b.lastname === booking.lastname)) {
          await expectStatus(await api.delete(bookingid, adminToken), 200);
        }
      }
    },
    bookingApi: async ({ request, decoys }, use) => {
      await use(answersWithDecoy(request, decoys, { storeRequested: true }));
    },
  });

  swapped(
    'returns the requested booking when the app answers with another one (KI-12)',
    async ({ createBooking, bookingApi, decoys, room, adminToken }) => {
      const booking = newBooking(room.roomid, futureStay());

      const created = await createBooking(booking);

      expect(created).toMatchObject({ roomid: booking.roomid, lastname: booking.lastname });
      const { bookings } = await expectJson(
        await bookingApi.listByRoom(room.roomid, adminToken),
        200,
        bookingListSchema,
      );
      expect(bookings.find((b) => b.lastname === booking.lastname)?.bookingid).toBe(
        created.bookingid,
      );
      expect(decoys).toHaveLength(1);
      const [decoy] = decoys;
      const notes = test
        .info()
        .annotations.filter(({ type }) => type === KNOWN_ISSUE_WORKED_AROUND)
        .map(({ description }) => description ?? '');
      expect(notes).toHaveLength(1);
      expect(notes[0]).toContain(`answered with booking #${String(decoy?.answeredId)}`);
      expect(notes[0]).toContain(`the requested booking is #${String(created.bookingid)}`);
      expect(notes[0]).toContain(
        'KNOWN_ISSUES.md#ki-12-a-create-can-answer-with-another-clients-record',
      );
      expect(notes[0]).not.toContain(booking.lastname);
      expect(notes[0]).not.toContain(String(decoy?.booking.lastname));
    },
  );

  swapped(
    'fails naming KI-12 when the app answers with another booking and the requested one is missing',
    async ({ request, decoys, room, adminToken }) => {
      const booking = newBooking(room.roomid, futureStay());
      const notes: string[] = [];

      const failure = await createBookingOrExplain(
        answersWithDecoy(request, decoys, { storeRequested: false }),
        booking,
        adminToken,
        [],
        (note) => notes.push(note),
      ).then(
        () => 'created',
        (error: unknown) => String(error),
      );

      const [decoy] = decoys;
      expect(failure).toContain(
        `KI-12: POST /ui-api/booking answered 201 with booking #${String(decoy?.answeredId)}`,
      );
      expect(failure).toContain(`found 0 times in room ${String(room.roomid)}`);
      expect(failure).not.toContain(booking.lastname);
      expect(failure).not.toContain(String(decoy?.booking.lastname));
      expect(notes).toHaveLength(0);
    },
  );

  test('rejects names outside the allowed length with 400', async ({ bookingApi, room }) => {
    const booking = { ...newBooking(room.roomid, futureStay()), firstname: 'Al', lastname: 'Bo' };

    const body = await expectJson(await bookingApi.create(booking), 400, errorListSchema);

    expect(body.errors).toEqual(
      expect.arrayContaining(['size must be between 3 and 30', 'size must be between 3 and 18']),
    );
  });

  test(
    'does not refuse a booking it stored',
    knownIssue('KI-8', /Expected value: \{"status": 409, "stored": true\}/),
    async ({ bookingApi, deleteBookingAfterTest, room, adminToken }) => {
      // Valid for the booking service, one character too long for the message
      // service's 255-character email column: the guest's message fails after
      // the booking is stored, and the UI API's retry is refused as a clash
      const domain = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.example.com`;
      const email = `${'d'.repeat(256 - 1 - domain.length)}@${domain}`;
      const booking = { ...newGuestBooking(room.roomid, futureStay()), email };
      deleteBookingAfterTest(booking);

      const response = await bookingApi.create(booking);

      const listed = await bookingApi.listByRoom(room.roomid, adminToken);
      const { bookings } = await expectJson(listed, 200, bookingListSchema);
      const outcome = {
        status: response.status(),
        stored: bookings.some(({ lastname }) => lastname === booking.lastname),
      };
      test.fail();
      // Accepting the address or rejecting it both fix the bug; refusing the
      // request while keeping the booking does not
      expect(
        [
          { status: 201, stored: true },
          { status: 400, stored: false },
        ],
        'the response must say whether the booking was stored',
      ).toContainEqual(outcome);
    },
  );

  test(
    'rejects a check-out before the check-in with 400',
    knownIssue('KI-4', /Expected HTTP 400, received 409/),
    async ({ bookingApi, deleteBookingAfterTest, room }) => {
      const { checkin, checkout } = futureStay();
      const reversed = newBooking(room.roomid, { checkin: checkout, checkout: checkin });
      deleteBookingAfterTest(reversed);

      const response = await bookingApi.create(reversed);

      test.fail();
      // The fixed response is unknown: assert only the status (not even JSON)
      await expectStatus(response, 400);
    },
  );
});

test.describe('GET /ui-api/booking?roomid=', () => {
  test("lists the room's bookings for an admin", async ({
    bookingApi,
    createBooking,
    room,
    adminToken,
  }) => {
    const created = await createBooking(newBooking(room.roomid, futureStay()));

    const response = await bookingApi.listByRoom(room.roomid, adminToken);

    const { bookings } = await expectJson(response, 200, bookingListSchema);
    // Not toEqual([created]): the shared environment reuses room ids after a
    // cleanup and keeps the old bookings, so a new room may already have some
    expect(bookings).toContainEqual(created);
  });

  test('requires authentication', async ({ bookingApi, room }) => {
    const response = await bookingApi.listByRoom(room.roomid);

    const body = await expectJson(response, 401, errorSchema);
    expect(body.error).toBe('Authentication required');
  });
});

test.describe('GET /ui-api/booking/{id}', () => {
  test('returns the booking', async ({ bookingApi, createBooking, room, adminToken }) => {
    const created = await createBooking(newBooking(room.roomid, futureStay()));

    const response = await bookingApi.get(created.bookingid, adminToken);

    const body = await expectJson(response, 200, bookingSchema);
    expect(body).toEqual(created);
  });
});

test.describe('DELETE /ui-api/booking/{id}', () => {
  test(
    'answers an unknown id with 404, 200 or 204',
    knownIssue('KI-10', /received 500/),
    async ({ bookingApi, adminToken }) => {
      test.fail();
      // A fix may answer 404 (Google AIP-135) or a success with no effect
      // (Microsoft REST API guidelines: 204), since RFC 9110 lets a repeated
      // DELETE's response differ: only the server error is the bug
      await expectStatus(await bookingApi.delete(NEVER_ASSIGNED_ID, adminToken), [404, 200, 204]);
    },
  );

  test(
    'rejects an invalidated token with 401 or 403',
    knownIssue('KI-11', /received 500/),
    async ({ bookingApi, createBooking, room, invalidatedToken }) => {
      const created = await createBooking(newBooking(room.roomid, futureStay()));

      test.fail();
      // Status only, and either one: a fix that passes on the booking service's
      // empty 403, or answers 401 as without a token, must be reported
      await expectStatus(await bookingApi.delete(created.bookingid, invalidatedToken), [401, 403]);
    },
  );
});
