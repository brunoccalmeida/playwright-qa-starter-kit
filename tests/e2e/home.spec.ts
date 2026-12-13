import { expect, test } from './fixtures.ts';

// The home page renders only the first three rooms of GET /ui-api/room
// (`rooms.slice(0, 3)` in the page's bundle). A room created by a test gets
// a later id and never shows there, so this test checks the cards against
// the rooms the page itself received. A separate API read could differ when
// the shared environment changes its rooms in between (#129).
const FEATURED_ROOMS = 3;

test.describe('Home page', () => {
  test('shows the first rooms of the API with type, price and booking link', async ({
    homePage,
  }) => {
    const rooms = await homePage.gotoAndReadRooms();
    const featured = rooms.slice(0, FEATURED_ROOMS);

    await expect(homePage.roomCards).toHaveCount(featured.length);
    for (const [index, room] of featured.entries()) {
      const card = homePage.roomCards.nth(index);
      await expect(card.getByRole('heading', { name: room.type, exact: true })).toBeVisible();
      await expect(card).toContainText(`£${String(room.roomPrice)} per night`);
      await expect(card.getByRole('link', { name: 'Book now', exact: true })).toHaveAttribute(
        'href',
        new RegExp(`^/reservation/${String(room.roomid)}[?]`),
      );
    }
  });
});
