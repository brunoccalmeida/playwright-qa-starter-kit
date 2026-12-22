import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { expectJson } from '../api/expect-json.ts';
import { roomListSchema, type NewRoom } from '../api/room-api.ts';
import { successSchema } from '../api/schemas.ts';

/** Room management at /admin/rooms (requires an admin session). */
export class AdminRoomsPage {
  /**
   * Proof of an admin session. Not the URL nor the room form: without a
   * session, /admin/rooms keeps its URL and may render the form for a moment
   * before redirecting to the login. Not the Logout button either: the
   * login page shows it too. The admin links (Report, Branding...) appear
   * only for an authenticated user.
   */
  private readonly adminNavigation: Locator;
  /** The room rows have no table semantics: the test id is the only container. */
  private readonly roomListings: Locator;
  /**
   * The page's own session checks, in order. The admin navigation renders
   * only after one answers OK, so they tell why it did not appear (#128).
   * Listened from construction: the check runs on the page load that a
   * login or goto() starts, before expectLoaded() is called.
   */
  private readonly sessionChecks: SessionCheck[] = [];

  constructor(private readonly page: Page) {
    this.adminNavigation = page
      .getByRole('navigation')
      .getByRole('link', { name: 'Report', exact: true });
    this.roomListings = page.getByTestId('roomlisting');
    page.on('request', (request) => {
      if (isSessionCheck(request)) {
        this.sessionChecks.push({ request, sentAt: performance.now() });
      }
    });
    page.on('response', (response) => {
      // The same Request object the 'request' event gave (Playwright 1.65.2)
      const check = this.sessionChecks.find((c) => c.request === response.request());
      if (check) {
        check.answer = { status: response.status(), afterMs: performance.now() - check.sentAt };
      }
    });
    // A request that fails on the network emits 'requestfailed', never 'response'
    page.on('requestfailed', (request) => {
      const check = this.sessionChecks.find((c) => c.request === request);
      if (check) {
        check.failure = {
          errorText: request.failure()?.errorText ?? 'no error text',
          afterMs: performance.now() - check.sentAt,
        };
      }
    });
  }

  /**
   * Opens the page and returns only once it is ready to use: the session
   * proved and the room list rendered. The list renders above the
   * create-room form and pushes it down (about 760 px with 11 rooms), so
   * a click aimed at the form before the list arrives can land on a room
   * row instead (#25: "Clicking the checkbox did not change its state").
   *
   * Ready means the rows on screen match the rooms in the page's own
   * response: the list may be empty in the shared environment, and a
   * second request to the API could see rooms another tester just added.
   */
  async goto(): Promise<void> {
    // Registered before the navigation, or a fast response is missed
    const roomList = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === '/ui-api/room',
    );
    // If expectLoaded fails first, the page closes and roomList rejects
    // with nobody awaiting it yet. Marking it handled avoids an unhandled
    // rejection; awaiting it below still throws its own error.
    roomList.catch(() => undefined);
    await this.page.goto('/admin/rooms');
    // Without a session the list never comes: fail on the clearer check
    await this.expectLoaded();
    const { rooms } = await expectJson(await roomList, 200, roomListSchema);
    await expect(this.roomListings).toHaveCount(rooms.length);
  }

  /**
   * Waits for proof of an admin session, e.g. after a UI login. It does not
   * wait for the room list: to use the page, open it with goto().
   *
   * If the navigation does not appear, the error starts with what the
   * page's session check shows: the assertion's own error is the same for
   * a slow check, a rejected session and scripts that never ran (#128).
   */
  async expectLoaded(): Promise<void> {
    try {
      await expect(this.adminNavigation).toBeVisible();
    } catch (error) {
      if (error instanceof Error) {
        error.message = `${this.describeSessionCheck()}\n\n${error.message}`;
      }
      throw error;
    }
    await expect(this.page).toHaveURL(/\/admin\/rooms$/);
  }

  private describeSessionCheck(): string {
    const check = this.sessionChecks.at(-1);
    if (check === undefined) {
      return (
        `The page never checked the session (${SESSION_CHECK}): its scripts did not run in ` +
        `time, or it found no token cookie to check.`
      );
    }
    if (check.failure !== undefined) {
      const { errorText, afterMs } = check.failure;
      return (
        `The page's session check failed on the network: ${SESSION_CHECK} got ` +
        `"${errorText}" after ${String(Math.round(afterMs))} ms.`
      );
    }
    if (check.answer === undefined) {
      const waited = (performance.now() - check.sentAt) / 1000;
      return `The page's session check (${SESSION_CHECK}) had no answer after ${waited.toFixed(1)} s.`;
    }
    const { status, afterMs } = check.answer;
    const answered = `${SESSION_CHECK} answered ${String(status)} after ${String(Math.round(afterMs))} ms`;
    if (status === 403) {
      // Nothing but the auth reset ends a session (docs/KNOWN_ISSUES.md)
      return (
        `Environment: the app rejected the session (${answered}) and sent the page back to ` +
        `the login: the shared environment's auth reset deletes every token.`
      );
    }
    if (status !== 200) {
      return `The page's session check failed: ${answered}.`;
    }
    return `The app accepted the session (${answered}), yet the navigation did not appear.`;
  }

  /** A room in the list, by its unique name (the rows have no table semantics). */
  room(roomName: string): Locator {
    return this.page.getByText(roomName, { exact: true });
  }

  /** A room's whole row, to check its other columns. */
  listing(roomName: string): Locator {
    return this.roomListings.filter({ has: this.room(roomName) });
  }

  /**
   * Fills the create-room form and submits it. Only the room name has a
   * test id, and no field has an accessible name (KI-5): the others are
   * found by their `id`, the attribute a fixed `<label for>` would point
   * to. A positional locator (the n-th combobox) would break silently if
   * the columns were reordered.
   *
   * Returns only once the app answered that it saved the room: what the
   * form shows after the click does not prove the save.
   */
  async createRoom({ roomName, type, accessible, roomPrice, features }: NewRoom): Promise<void> {
    await this.page.getByTestId('roomName').fill(roomName);
    await this.page.locator('#type').selectOption(type);
    await this.page.locator('#accessible').selectOption(String(accessible));
    await this.page.locator('#roomPrice').fill(String(roomPrice));
    for (const feature of features) {
      await this.page.getByRole('checkbox', { name: feature, exact: true }).check();
    }
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/ui-api/room',
      ),
      this.page.getByRole('button', { name: 'Create', exact: true }).click(),
    ]);
    if (response.status() !== 200) {
      throw new Error(
        `The save of room "${roomName}" answered HTTP ${String(response.status())}: ` +
          `${response.url()}\nBody: ${await response.text()}`,
      );
    }
    const { success } = successSchema.parse(await response.json());
    if (!success) {
      throw new Error(`The app did not save room "${roomName}"`);
    }
  }
}

/** The request the admin pages send on load before showing the admin navigation. */
const SESSION_CHECK = 'POST /ui-api/auth/validate';

type SessionCheck = {
  request: Request;
  sentAt: number;
  answer?: { status: number; afterMs: number };
  failure?: { errorText: string; afterMs: number };
};

function isSessionCheck(request: Request): boolean {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/ui-api/auth/validate';
}
