import type { GuestBooking, NewBooking } from '../api/booking-api.ts';
import type { NewMessage } from '../api/message-api.ts';
import type { NewRoom, Stay } from '../api/room-api.ts';

// The target app is shared: every builder returns unique data, so tests
// never collide with each other or with other people using the app.

const DAY_MS = 24 * 60 * 60 * 1000;

function uniqueSuffix(): string {
  return crypto.randomUUID().slice(0, 8);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(isoDay: string, days: number): string {
  return isoDate(new Date(Date.parse(isoDay) + days * DAY_MS));
}

/**
 * A stay starting on a random day one to ten years ahead. The wide window
 * makes a clash unlikely with bookings left on a reused room id (see the
 * `room` fixture).
 */
export function futureStay(nights = 2): Stay {
  const daysAhead = 365 + Math.floor(Math.random() * 9 * 365);
  const checkin = isoDate(new Date(Date.now() + daysAhead * DAY_MS));
  return { checkin, checkout: addDays(checkin, nights) };
}

/** A stay of the same length, starting `gapDays` after the given check-out (negative overlaps). */
export function stayAfter(stay: Stay, gapDays = 0): Stay {
  const nights = (Date.parse(stay.checkout) - Date.parse(stay.checkin)) / DAY_MS;
  const checkin = addDays(stay.checkout, gapDays);
  return { checkin, checkout: addDays(checkin, nights) };
}

export function newRoom(): NewRoom {
  return {
    roomName: `QA ${uniqueSuffix()}`,
    type: 'Double',
    accessible: true,
    roomPrice: 150,
    features: ['WiFi', 'TV'],
    description: 'Room created by the Playwright QA starter kit.',
    image: '/images/room2.jpg',
  };
}

/**
 * A booking without email and phone, so the app does not call its message
 * service: a failure there makes the app refuse a booking it stored (KI-8,
 * #54), and only the tests about that path should depend on it.
 */
export function newBooking(roomid: number, bookingdates: Stay): NewBooking {
  return {
    roomid,
    firstname: 'Ana',
    lastname: `QA-${uniqueSuffix()}`,
    depositpaid: false,
    bookingdates,
  };
}

/** A booking with email and phone, as a guest sends it from the reservation form. */
export function newGuestBooking(roomid: number, bookingdates: Stay): GuestBooking {
  return {
    ...newBooking(roomid, bookingdates),
    email: 'ana.qa@example.com',
    phone: '01234567890',
  };
}

export function newMessage(): NewMessage {
  return {
    name: `Guest ${uniqueSuffix()}`,
    email: 'guest.qa@example.com',
    phone: '01234567890',
    subject: 'Question about a room',
    description: 'Is there parking available near the hotel? Thanks!',
  };
}

/**
 * An id no booking or message ever gets: the largest Java int, which the
 * services' `{id:[0-9]*}` routes still parse, while their auto-increment
 * ids restart at 1 on every reset of the shared environment. A test that
 * needs a missing item asks for this id instead of deleting one of its own
 * twice, so it can never touch data a reset gave the same id (#93). One
 * more overflows the int and fails for another reason.
 */
export const NEVER_ASSIGNED_ID = 2_147_483_647;
