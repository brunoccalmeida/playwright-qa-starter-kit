import type { APIResponse } from '@playwright/test';
import { z } from 'zod';
import {
  bookingListSchema,
  bookingSchema,
  type BookingApi,
  type NewBooking,
} from './booking-api.ts';
import { expectJson } from './expect-json.ts';

type Booking = z.infer<typeof bookingSchema>;

/** Marks a listed booking whose guest is the refused request's guest. */
export const SAME_GUEST = ' (same guest as the request)';

/**
 * Creates a booking that the test needs to exist. When the app refuses it,
 * the failure says what was asked for, how long the refusal took and what the
 * room holds at that moment: the app answers a generic 409, and on the shared
 * environment a new room can inherit bookings from an older room with the same
 * id (see the `room` fixture). A slow refusal while the room holds this guest's
 * booking points to the app retrying a POST it had stored (#54). A booking
 * from `createdBefore` (made earlier in the test) that the room no longer
 * holds points to the environment: a booking reset deletes every booking and
 * restarts ids at 1 (#91).
 *
 * A 201 can carry another client's booking while the requested one is stored
 * (KI-12, concurrent creates): the requested booking is then found again by
 * its unique last name, and `onKnownIssue` gets a note with both ids.
 */
export async function createBookingOrExplain(
  api: BookingApi,
  booking: NewBooking,
  token: string,
  createdBefore: readonly Booking[],
  onKnownIssue: (note: string) => void,
): Promise<Booking> {
  const started = performance.now();
  const response = await api.create(booking);
  if (response.status() !== 201) {
    const elapsed = Math.round(performance.now() - started);
    const { roomid, bookingdates } = booking;
    throw new Error(
      [
        `Expected HTTP 201, received HTTP ${String(response.status())}: ${response.url()}`,
        `Body: ${await response.text()}`,
        `Requested: room ${String(roomid)}, ${bookingdates.checkin} to ${bookingdates.checkout}`,
        `Refused after ${String(elapsed)} ms`,
        await describeRoomBookings(api, booking, token, createdBefore),
      ].join('\n'),
    );
  }
  const answered = await expectJson(response, 201, bookingSchema);
  if (isRequested(answered, booking)) {
    return answered;
  }
  return findRequested(api, booking, token, answered.bookingid, onKnownIssue);
}

function isRequested(listed: Booking, { roomid, lastname, bookingdates }: NewBooking): boolean {
  return (
    listed.roomid === roomid &&
    listed.lastname === lastname &&
    listed.bookingdates.checkin === bookingdates.checkin &&
    listed.bookingdates.checkout === bookingdates.checkout
  );
}

/** Ids only, as in describeRoomBookings: the answered booking is someone else's. */
async function findRequested(
  api: BookingApi,
  booking: NewBooking,
  token: string,
  answeredId: number,
  onKnownIssue: (note: string) => void,
): Promise<Booking> {
  const swapped =
    `KI-12: POST /ui-api/booking answered 201 with booking #${String(answeredId)}, ` +
    `which is not the requested one, and`;
  let response: APIResponse;
  try {
    response = await api.listByRoom(booking.roomid, token);
  } catch {
    // Left out on purpose, as in describeRoomBookings: the call log carries the token
    throw new Error(
      `${swapped} room ${String(booking.roomid)} could not be listed (the request failed)`,
    );
  }
  // Not expectJson: its error carries the raw body, other guests' names included
  const parsed = bookingListSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok() || !parsed.success) {
    throw new Error(
      `${swapped} room ${String(booking.roomid)} could not be listed (HTTP ${String(response.status())})`,
    );
  }
  const found = parsed.data.bookings.filter((listed) => isRequested(listed, booking));
  const [requested] = found;
  if (found.length !== 1 || requested === undefined) {
    throw new Error(
      `${swapped} the requested booking was found ${String(found.length)} times in room ` +
        String(booking.roomid),
    );
  }
  onKnownIssue(
    `KI-12: POST /ui-api/booking answered with booking #${String(answeredId)}, another ` +
      `client's; the requested booking is #${String(requested.bookingid)}, found by its unique name`,
  );
  return requested;
}

/**
 * Only ids, dates and whether the guest is the requested one: the report is
 * public and the bookings can be other people's, so guest names stay out.
 * Never fails: losing this detail must not replace the refusal being reported.
 */
async function describeRoomBookings(
  api: BookingApi,
  { roomid, firstname, lastname }: NewBooking,
  token: string,
  createdBefore: readonly Booking[],
): Promise<string> {
  const title = `Bookings of room ${String(roomid)} now`;
  let response: APIResponse;
  try {
    response = await api.listByRoom(roomid, token);
  } catch {
    // The error is left out on purpose: Playwright's call log of a failed
    // request lists the request headers, and this one carries the token.
    return `${title}: could not be listed (the request failed)`;
  }

  const parsed = bookingListSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok() || !parsed.success) {
    return `${title}: could not be listed (HTTP ${String(response.status())})`;
  }

  const lines = parsed.data.bookings.map(
    (listed) =>
      `  #${String(listed.bookingid)}: ${listed.bookingdates.checkin} to ${listed.bookingdates.checkout}` +
      (listed.firstname === firstname && listed.lastname === lastname ? SAME_GUEST : ''),
  );
  const listedIds = new Set(parsed.data.bookings.map((listed) => listed.bookingid));
  const gone = createdBefore
    .filter((earlier) => earlier.roomid === roomid && !listedIds.has(earlier.bookingid))
    .map(
      (earlier) =>
        `Environment: booking #${String(earlier.bookingid)}, created in this test for room ` +
        `${String(roomid)}, is gone: the shared environment's booking reset (or a restart of ` +
        `the booking service) deletes every booking and restarts ids at 1, or another user ` +
        `deleted it, so this refusal may be about data that is not the test's.`,
    );
  return [`${title} (${String(lines.length)}):`, ...lines, ...gone].join('\n');
}
