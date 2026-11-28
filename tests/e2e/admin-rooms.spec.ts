import { expectFound, expectJson } from '../../src/api/expect-json.ts';
import { roomListSchema } from '../../src/api/room-api.ts';
import { newRoom } from '../../src/data/factories.ts';
import { adminTest as test, expect, knownIssue } from './fixtures.ts';

test.describe('Admin rooms', () => {
  test('the admin session opens the room list without logging in', async ({
    room,
    adminRoomsPage,
  }) => {
    await adminRoomsPage.goto();

    await adminRoomsPage.expectLoaded();
    await expect(adminRoomsPage.room(room.roomName)).toBeVisible();
  });

  test('the admin creates a room and it is listed and saved', async ({
    adminRoomsPage,
    roomApi,
    deleteRoomAfterTest,
  }) => {
    const room = newRoom();
    // Before the UI creates it: a failure after the save still cleans up
    const roomSaved = deleteRoomAfterTest(room.roomName);

    await adminRoomsPage.goto();
    await adminRoomsPage.createRoom(room);
    roomSaved();

    const listing = adminRoomsPage.listing(room.roomName);
    // Whole cells: a substring of the row could also match the random name
    await expect(listing.getByText(room.type, { exact: true })).toBeVisible();
    await expect(listing.getByText(String(room.roomPrice), { exact: true })).toBeVisible();
    const { rooms } = await expectJson(await roomApi.list(), 200, roomListSchema);
    const saved = expectFound(rooms, (r) => r.roomName === room.roomName, room.roomName);
    expect(saved).toMatchObject({
      type: room.type,
      accessible: room.accessible,
      roomPrice: room.roomPrice,
      features: room.features,
    });
  });

  test(
    'the create-room fields are found by their labels',
    knownIssue('KI-5', /Locator: getByRole\('textbox', \{ name: 'Room #'/),
    async ({ adminRoomsPage, page }) => {
      await adminRoomsPage.goto();

      test.fail();
      // Assumes the fix labels each field with its column header. A fix
      // with other texts, or of only some fields, keeps this test failing:
      // check the form whenever KI-5 is reported fixed.
      await expect(page.getByRole('textbox', { name: 'Room #', exact: true })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Type', exact: true })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Accessible', exact: true })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Price', exact: true })).toBeVisible();
    },
  );
});
