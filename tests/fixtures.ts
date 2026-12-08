import { stripVTControlCharacters } from 'node:util';
import { test as base, type APIResponse, type TestInfo } from '@playwright/test';
import { AuthApi, tokenResponseSchema } from '../src/api/auth-api.ts';
import {
  BookingApi,
  bookingListSchema,
  bookingMessageName,
  type NewBooking,
} from '../src/api/booking-api.ts';
import { createBookingOrExplain } from '../src/api/create-booking.ts';
import { expectJson, expectStatus } from '../src/api/expect-json.ts';
import { MessageApi, messageListSchema } from '../src/api/message-api.ts';
import { RoomApi, roomListSchema, type Room } from '../src/api/room-api.ts';
import { successSchema } from '../src/api/schemas.ts';
import { adminCredentials } from '../src/config/env.ts';
import { newRoom } from '../src/data/factories.ts';
import { EXPECTED_ERROR, notesWorkaround } from './known-issues.ts';

export { knownIssue } from './known-issues.ts';

type ApiFixtures = {
  authApi: AuthApi;
  roomApi: RoomApi;
  bookingApi: BookingApi;
  messageApi: MessageApi;
  /**
   * A fresh admin token per test: logging out in one test cannot affect
   * another. If the test does not end as expected and the token no longer
   * validates, although the test did not log it out, the teardown adds an
   * Environment: error and reports the test as failed: the auth reset
   * invalidated it, and the UI API's plain 403 or 500 does not say so (#101).
   * This teardown runs after the others that use the token, so the reset may
   * also have come after the body: failing a known issue then is a rare false
   * red, preferred to a reset's 500 passing as the bug.
   */
  adminToken: string;
  /**
   * An admin token logged out through the auth service, which the UI API's
   * logout does not do (KI-3). A login of its own: invalidating adminToken
   * would also break the room's cleanup, which deletes with it (#80).
   */
  invalidatedToken: string;
  /**
   * A room of the test's own: no other test books it, so booking rules
   * (overlap, availability) do not depend on other tests. It may not be
   * empty, though: the shared environment periodically deletes rooms,
   * restarts their ids and keeps the bookings, so a new room can inherit
   * old ones. Tests use random dates (`futureStay`) and never assert that
   * the room has no bookings. It is deleted after the test. If the test
   * fails, or a known-issue test passes, and the room is gone, the teardown
   * adds an error naming the environment as the likely cause and reports
   * the test as failed. A room missing from the list right after its create
   * fails the setup with an Environment: error too, naming the environment
   * and an app that did not store the room (#118).
   */
  room: Room;
  /**
   * Deletes the room with this unique name after the test. A failed delete
   * fails the test: a room left behind in the shared environment is a
   * defect of the suite, not noise to hide. In a test.fail() test the error
   * is reported but the test still counts as expected (measured on 1.65.1):
   * a broken delete still turns every regular test that uses `room` red.
   * Two failed deletes caused by the shared environment are not failures of
   * the suite and become a `cleanup` annotation: the room was already gone,
   * or the auth reset invalidated the token (then one more delete with a
   * new login, which must succeed).
   *
   * It returns a function to call once the app confirmed the save. A
   * saved room that is gone after a failed test (or a known-issue test
   * that passed) fails it with an Environment: error, as `room` does:
   * the test's own error ("element not found", "Not found in a list")
   * does not say the room is gone (#83). The error names both causes, the
   * environment and an app that did not store the room. A test that
   * deletes its own room does not call it.
   */
  deleteRoomAfterTest: (roomName: string) => () => void;
  /**
   * Deletes the booking after the test, found again in its room by the
   * guest's unique last name: the shared environment reuses ids, and only
   * the test's own data may be deleted. Deleting a room keeps its bookings
   * (probed in #66), so `room` does not cover them. A booking with email and
   * phone also registers the message it creates. Call it before the create:
   * the app can store a booking and still answer an error (KI-8).
   *
   * It returns a function to call once the app confirmed the create (and,
   * with email and phone, its message). A confirmed item not found after
   * the test is reported: either the environment's reset deleted it, or the
   * search no longer matches what the app stores, which would otherwise
   * leave data behind in silence. In a test that passed it is a `cleanup`
   * annotation; in one that did not end as expected, an Environment: error,
   * as for a vanished room (#83). An unconfirmed item not found is the
   * normal end of a refused request, and is not reported. Pass the id the
   * app returned, when there is one: a booking the test then deleted itself
   * with `bookingApi` is not reported either.
   */
  deleteBookingAfterTest: (booking: NewBooking) => (bookingid?: number) => void;
  /**
   * Deletes the messages with this unique sender name after the test. Call
   * it before sending; call the function it returns once the app confirmed
   * the message (see `deleteBookingAfterTest`).
   */
  deleteMessageAfterTest: (name: string) => () => void;
  /** Creates a booking the test needs; a refusal explains the state of the room. */
  createBooking: (booking: NewBooking) => ReturnType<typeof createBookingOrExplain>;
  /**
   * A known-issue test calls test.fail() in its body, right before the
   * assertions that prove the bug, so a failure while arranging (session
   * gone, room wiped) is reported as a failure, not as the bug (#78). A
   * test tagged by knownIssue() that passes without that call would hide
   * a forgotten marker: this fails it. test.fail() accepts any failure, so
   * it also fails a test whose error does not match knownIssue()'s
   * expected error (#88).
   */
  knownIssueMarked: undefined;
};

export const test = base.extend<ApiFixtures>({
  authApi: async ({ request }, use) => {
    await use(new AuthApi(request));
  },
  roomApi: async ({ request }, use) => {
    await use(new RoomApi(request));
  },
  bookingApi: async ({ request }, use) => {
    await use(new BookingApi(request));
  },
  messageApi: async ({ request }, use) => {
    await use(new MessageApi(request));
  },
  adminToken: async ({ authApi }, use, testInfo) => {
    const token = await logIn(authApi);
    await use(token);
    // A token the test logged out itself is not the environment's doing
    if (endedAsExpected(testInfo) || authApi.hasLoggedOut(token)) {
      return;
    }
    if ((await authApi.validate(token)).status() === 403) {
      // As for a vanished room: a lost session can make a known issue's
      // assertion fail for a reason unrelated to the bug (#78)
      testInfo.expectedStatus = 'passed';
      throw new Error(
        `Environment: the test's admin token was invalidated during the test or its teardown, ` +
          `and not by the test: the auth service's scheduled reset deletes every token. The UI ` +
          `API then answers admin calls with a plain error instead of 401 (probed in #101: 403 ` +
          `to read a booking, 500 to list a room's bookings or to delete). If the test's error ` +
          `is one of these, the cause is the environment, not the app; if not, the reset came ` +
          `after it and this error is the only one to ignore. See "Test environment limit" in ` +
          `docs/KNOWN_ISSUES.md.`,
      );
    }
  },
  invalidatedToken: async ({ authApi }, use) => {
    const token = await logIn(authApi);
    await expectStatus(await authApi.serviceLogout(token), 200);
    await expectStatus(await authApi.validate(token), 403);
    await use(token);
  },
  deleteRoomAfterTest: async ({ authApi, roomApi, adminToken }, use, testInfo) => {
    const roomNames: string[] = [];
    const savedRoomNames = new Set<string>();
    await use((roomName) => {
      roomNames.push(roomName);
      return () => {
        savedRoomNames.add(roomName);
      };
    });
    if (roomNames.length === 0) {
      return;
    }
    const vanishedRoomNames: string[] = [];
    // Found again by name, not by the id seen during the test: the shared
    // environment can wipe rooms and reuse their ids, and only the test's
    // own room may be deleted
    const { rooms } = await expectJson(await roomApi.list(), 200, roomListSchema);
    for (const roomName of roomNames) {
      const room = rooms.find((r) => r.roomName === roomName);
      if (room === undefined) {
        if (savedRoomNames.has(roomName) && !endedAsExpected(testInfo)) {
          vanishedRoomNames.push(roomName);
          continue;
        }
        // Not an error of the suite: the test failed before creating it, or
        // the environment wiped it. Reported, not thrown, so it does not
        // bury the test's own error.
        testInfo.annotations.push({
          type: 'cleanup',
          description: `Room "${roomName}" was not found after the test; nothing deleted.`,
        });
        continue;
      }
      let response = await roomApi.delete(room.roomid, adminToken);
      let tokenWasInvalidated = false;
      if (!response.ok()) {
        // The UI API answers 500 both for a room that no longer exists
        // (KI-7) and for an invalidated token (#75): tell the shared
        // environment's resets apart from a real delete failure
        const after = await expectJson(await roomApi.list(), 200, roomListSchema);
        if (!after.rooms.some((r) => r.roomName === roomName)) {
          testInfo.annotations.push({
            type: 'cleanup',
            description:
              `Environment: room "${roomName}" (id ${String(room.roomid)}) was gone when its delete ` +
              `failed: the shared environment's room reset or another user deleted it. ` +
              `Nothing left behind.`,
          });
          continue;
        }
        if ((await authApi.validate(adminToken)).status() === 403) {
          // A diagnosed cause, so one more delete with a fresh token: the
          // room would otherwise stay in the shared environment
          const { token } = await expectJson(
            await authApi.login(adminCredentials),
            200,
            tokenResponseSchema,
          );
          response = await roomApi.delete(room.roomid, token);
          if (!response.ok()) {
            throw new Error(
              `Room "${roomName}" (id ${String(room.roomid)}) was not deleted: the test's admin ` +
                `token was invalidated during the test (the auth service's scheduled reset), and ` +
                `the delete with a new login also failed with HTTP ${String(response.status())}: ` +
                `${response.url()}\nBody: ${await response.text()}`,
            );
          }
          tokenWasInvalidated = true;
        }
      }
      const { success } = await expectJson(response, 200, successSchema);
      if (!success) {
        throw new Error(`Room "${roomName}" (id ${String(room.roomid)}) was not deleted`);
      }
      if (tokenWasInvalidated) {
        testInfo.annotations.push({
          type: 'cleanup',
          description:
            `Environment: the test's admin token was invalidated during the test (the auth ` +
            `service's scheduled reset deletes every token); room "${roomName}" ` +
            `(id ${String(room.roomid)}) was deleted with a new login.`,
        });
      }
    }
    // After the loop: the other rooms are still deleted
    if (vanishedRoomNames.length > 0) {
      // Only the save response proved the room: unlike `room`, the test
      // never saw it stored, so the app is a possible cause too
      throw roomMissingError(
        testInfo,
        `room ${vanishedRoomNames.map((name) => `"${name}"`).join(', ')} was not found after ` +
          `the test, although the app had confirmed its save. Either something outside the ` +
          `test deleted it (the shared environment's room reset, which restarts ids at 1, or ` +
          `another user), or the app answered success without storing it. A reset rarely ` +
          `hits the same test twice; an app that does not store rooms fails it on every run.`,
        rooms,
      );
    }
  },
  room: async ({ roomApi, adminToken, deleteRoomAfterTest }, use, testInfo) => {
    const room = newRoom();
    // Before the create: a create that saves the room and still answers an
    // error would otherwise leave it behind
    deleteRoomAfterTest(room.roomName);
    await expectJson(await roomApi.create(room, adminToken), 200, successSchema);
    // The create response carries no id: find the room by its unique name
    const { rooms } = await expectJson(await roomApi.list(), 200, roomListSchema);
    const created = rooms.find((r) => r.roomName === room.roomName);
    if (created === undefined) {
      // A plain "not found in the list" reads as a bug of the app or of the
      // test, and the body never ran to say otherwise (#118)
      throw roomMissingError(
        testInfo,
        `room "${room.roomName}" was not in the room list right after the app confirmed its ` +
          `create, before the test's body ran. Either something outside the test deleted it in ` +
          `between (the shared environment's room reset, which restarts ids at 1, or another ` +
          `user), or the app answered success without storing it. The ids below narrow it ` +
          `down: a reset restarts them at 1, so only low ids (the seed's rooms are 1 to 3) ` +
          `point to the reset; higher ids that survived point to the app, or to someone ` +
          `deleting this one room.`,
        rooms,
      );
    }
    await use(created);
    // A test that deletes its own room (e.g. the KI-7 test) is not the
    // environment's doing. A test.fail() test is checked even when it
    // passed: a vanished room can make the bug's assertion pass too
    if (endedAsExpected(testInfo) || roomApi.hasDeleted(created.roomid)) {
      return;
    }
    // This teardown runs before deleteRoomAfterTest's, and the room is not
    // marked saved there: one error per vanished room.
    const after = await expectJson(await roomApi.list(), 200, roomListSchema);
    if (!after.rooms.some((r) => r.roomName === room.roomName)) {
      throw roomMissingError(
        testInfo,
        `room "${room.roomName}" (id ${String(created.roomid)}), created for this test and seen ` +
          `in the room list, was deleted during it by something outside the test: the shared ` +
          `environment's room reset, which restarts ids at 1, or another user. If the test's ` +
          `error involves this room, the cause is the environment, not the app.`,
        after.rooms,
      );
    }
  },
  deleteMessageAfterTest: async ({ authApi, messageApi }, use, testInfo) => {
    const sent: { name: string; confirmed: boolean }[] = [];
    await use((name) => {
      const message = { name, confirmed: false };
      sent.push(message);
      return () => {
        message.confirmed = true;
      };
    });
    if (sent.length === 0) {
      return;
    }
    const asAdmin = await teardownLogin(authApi, testInfo);
    const failures: string[] = [];
    for (const { name, confirmed } of sent) {
      const find = async () => {
        const { messages } = await expectJson(
          await asAdmin((token) => messageApi.list(token)),
          200,
          messageListSchema,
        );
        return messages.filter((m) => m.name === name).map((m) => m.id);
      };
      failures.push(
        ...(await deleteFoundAgain(testInfo, `Message from "${name}"`, confirmed, find, (id) =>
          asAdmin((token) => messageApi.delete(id, token)),
        )),
      );
    }
    throwIfAny(failures);
  },
  deleteBookingAfterTest: async (
    { authApi, bookingApi, deleteMessageAfterTest },
    use,
    testInfo,
  ) => {
    const requested: { booking: NewBooking; confirmed: boolean; bookingid?: number | undefined }[] =
      [];
    await use((booking) => {
      const entry: (typeof requested)[number] = { booking, confirmed: false };
      requested.push(entry);
      const messageSent =
        booking.email !== undefined && booking.phone !== undefined
          ? deleteMessageAfterTest(bookingMessageName(booking))
          : undefined;
      return (bookingid) => {
        entry.confirmed = true;
        entry.bookingid = bookingid;
        messageSent?.();
      };
    });
    if (requested.length === 0) {
      return;
    }
    const asAdmin = await teardownLogin(authApi, testInfo);
    const failures: string[] = [];
    for (const {
      booking: { roomid, lastname },
      confirmed,
      bookingid,
    } of requested) {
      // A booking the test deleted itself is not the environment's doing
      const deletedByTest = bookingid !== undefined && bookingApi.hasDeleted(bookingid);
      const find = async () => {
        const listed = await expectJson(
          await asAdmin((token) => bookingApi.listByRoom(roomid, token)),
          200,
          bookingListSchema,
        );
        return listed.bookings.filter((b) => b.lastname === lastname).map((b) => b.bookingid);
      };
      failures.push(
        ...(await deleteFoundAgain(
          testInfo,
          `Booking of guest "${lastname}" in room ${String(roomid)}`,
          confirmed && !deletedByTest,
          find,
          (id) => asAdmin((token) => bookingApi.delete(id, token)),
        )),
      );
    }
    throwIfAny(failures);
  },
  createBooking: async ({ bookingApi, adminToken, deleteBookingAfterTest }, use, testInfo) => {
    // Earlier bookings of the test let a refusal tell a booking reset apart (#91)
    const createdBefore: Awaited<ReturnType<typeof createBookingOrExplain>>[] = [];
    await use(async (booking) => {
      const created = deleteBookingAfterTest(booking);
      const body = await createBookingOrExplain(
        bookingApi,
        booking,
        adminToken,
        createdBefore,
        notesWorkaround(testInfo, 'KI-12'),
      );
      created(body.bookingid);
      createdBefore.push(body);
      return body;
    });
  },
  knownIssueMarked: [
    async ({}, use, testInfo) => {
      await use(undefined);
      if (!testInfo.tags.includes('@known-issue')) {
        return;
      }
      if (
        testInfo.status === 'passed' &&
        !testInfo.annotations.some(({ type }) => type === 'fail')
      ) {
        throw new Error(
          'This known-issue test passed without calling test.fail(): call it in the body, ' +
            'right before the assertions that prove the bug.',
        );
      }
      if (testInfo.status === 'failed' && testInfo.expectedStatus === 'failed') {
        const expected = testInfo.annotations.find(({ type }) => type === EXPECTED_ERROR);
        if (expected?.description === undefined) {
          throw new Error(
            'A @known-issue test must be declared with knownIssue(id, expectedError).',
          );
        }
        const pattern = new RegExp(expected.description);
        const messages = testInfo.errors.map((e) => stripVTControlCharacters(e.message ?? ''));
        if (!messages.some((message) => pattern.test(message))) {
          // A failure that is not the bug's evidence must not pass as the
          // bug: expect a pass, as for a vanished room (see roomMissingError)
          testInfo.expectedStatus = 'passed';
          throw new Error(
            `This known-issue test failed, but not with its expected error /${expected.description}/: ` +
              'the failure above is not the evidence of the bug. Fix the test, or, if the app now ' +
              'fails in another way, update the entry in docs/KNOWN_ISSUES.md and the expected error.',
          );
        }
      }
    },
    { auto: true },
  ],
});

async function logIn(authApi: AuthApi): Promise<string> {
  const { token } = await expectJson(
    await authApi.login(adminCredentials),
    200,
    tokenResponseSchema,
  );
  return token;
}

/**
 * A login of the teardown's own: the auth reset may have invalidated the
 * test's token (#75). The reset can also come during the teardown, and
 * the UI API then answers a plain 500 or 403, not 401 (#101). So a failed
 * call whose token no longer validates is made once more with a new login,
 * noted as a `cleanup` annotation: the test's data would otherwise stay in
 * the shared environment. A failure with a valid token is returned as is.
 */
async function teardownLogin(
  authApi: AuthApi,
  testInfo: TestInfo,
): Promise<(call: (token: string) => Promise<APIResponse>) => Promise<APIResponse>> {
  let token = await logIn(authApi);
  return async (call) => {
    const response = await call(token);
    if (response.ok() || (await authApi.validate(token)).status() !== 403) {
      return response;
    }
    token = await logIn(authApi);
    testInfo.annotations.push({
      type: 'cleanup',
      description:
        `Environment: the teardown's admin token was invalidated (the auth service's ` +
        `scheduled reset deletes every token); ${response.url()} was called again with a new login.`,
    });
    return call(token);
  };
}

/**
 * Deletes every id `find` returns and returns the failures, so one failed
 * delete does not leave the rest behind. Nothing found is reported only for
 * an item the app confirmed (see `deleteBookingAfterTest`): for the others
 * it is the normal end of a refused request (a 409 clash, KI-8's message).
 * A delete that failed because the item was already gone is a `cleanup`
 * annotation, not a failure: the shared environment's resets delete data
 * too, and an annotation does not bury the test's own error.
 */
async function deleteFoundAgain(
  testInfo: TestInfo,
  what: string,
  confirmed: boolean,
  find: () => Promise<number[]>,
  remove: (id: number) => Promise<APIResponse>,
): Promise<string[]> {
  const ids = await find();
  if (ids.length === 0 && confirmed) {
    const finding =
      `${what} was confirmed by the app but not found after the test; nothing deleted. ` +
      `Either the shared environment's reset deleted it, or the search no longer matches ` +
      `what the app stores, and test data is being left behind.`;
    if (endedAsExpected(testInfo)) {
      testInfo.annotations.push({ type: 'cleanup', description: finding });
      return [];
    }
    // As for a vanished room (#83): the missing item may have caused the
    // test's failure, or made a known issue's assertion pass, so a test.fail()
    // test is reported as failed instead of as the bug (#78)
    testInfo.expectedStatus = 'passed';
    return [
      `Environment: ${finding} If the test's error involves this item, the cause may be the ` +
        `environment, not the app.`,
    ];
  }
  const failures: string[] = [];
  for (const id of ids) {
    const response = await remove(id);
    const body = successSchema.safeParse(await response.json().catch(() => null));
    if (response.status() === 200 && body.success && body.data.success) {
      continue;
    }
    // The UI API answers 500 for an id that no longer exists (probed in #66)
    if (!(await find()).includes(id)) {
      testInfo.annotations.push({
        type: 'cleanup',
        description:
          `Environment: ${what} (id ${String(id)}) was gone when its delete failed: the ` +
          `shared environment's reset or another user deleted it. Nothing left behind.`,
      });
      continue;
    }
    failures.push(
      `${what} (id ${String(id)}) was not deleted: HTTP ${String(response.status())}: ` +
        `${response.url()}\nBody: ${await response.text()}`,
    );
  }
  return failures;
}

function throwIfAny(failures: string[]): void {
  if (failures.length > 0) {
    throw new Error(failures.join('\n'));
  }
}

/** Passed as expected, or skipped: a vanished room did not affect the outcome. */
function endedAsExpected({ status, expectedStatus }: TestInfo): boolean {
  return (status === 'passed' && expectedStatus === 'passed') || status === 'skipped';
}

/**
 * The error for a test whose room, created for it, is gone: the test's own
 * error ("element not found", 404, or an unexpected pass) does not say so
 * (#65, #83). `finding` states what is known and the possible causes.
 */
function roomMissingError(testInfo: TestInfo, finding: string, roomsNow: Room[]): Error {
  // In a test.fail() test, this error and the failure the missing room
  // caused would count as the known bug: expect a pass instead, so the
  // test is reported as failed (#78). The outcome compares status with
  // expectedStatus when the test ends (read in Playwright 1.65.1; the
  // docs describe expectedStatus but not writing it: recheck on every
  // Playwright update, with the room-wipe probe in #78).
  testInfo.expectedStatus = 'passed';
  const ids = roomsNow.map((r) => r.roomid).join(', ');
  return new Error(
    `Environment: ${finding} Room ids now: ${ids}. ` +
      `See "Test environment limit" in docs/KNOWN_ISSUES.md.`,
  );
}

export { expect } from '@playwright/test';
