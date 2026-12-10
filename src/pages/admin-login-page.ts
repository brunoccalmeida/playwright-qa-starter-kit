import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import type { Credentials } from '../api/auth-api.ts';
import { fillSecret } from './fill-secret.ts';

/** The admin login form at /admin. */
export class AdminLoginPage {
  readonly heading: Locator;
  /**
   * The login error. The page always renders an empty `alert` element, so
   * the locator keeps only an alert with text.
   */
  readonly error: Locator;
  private readonly username: Locator;
  private readonly password: Locator;
  private readonly submit: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Login', exact: true });
    this.error = page.getByRole('alert').filter({ hasText: /\S/ });
    this.username = page.getByLabel('Username', { exact: true });
    this.password = page.getByLabel('Password', { exact: true });
    this.submit = page.getByRole('button', { name: 'Login', exact: true });
  }

  async goto(): Promise<void> {
    await this.page.goto('/admin');
    await expect(this.heading).toBeVisible();
  }

  /**
   * Submits the form and returns the login response. The page shows its
   * result only after the response arrives, so waiting for the response
   * keeps a slow one from eating the assertion's timeout (#62).
   */
  async login({ username, password }: Credentials): Promise<Response> {
    await this.username.fill(username);
    await fillSecret(this.password, password);
    // Registered before the click, or a fast response is missed
    const loginResponse = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/ui-api/auth/login',
    );
    // If the click fails, the page closes and loginResponse rejects with
    // nobody awaiting it yet; awaiting it below still throws its own error.
    loginResponse.catch(() => undefined);
    await this.submit.click();
    // After the click, where the error assertion's window started before #69
    const clickedAt = performance.now();
    const response = await loginResponse;
    recordSlowLogin(performance.now() - clickedAt);
    return response;
  }
}

/**
 * Before #69 the error assertion's window started after the click, so a
 * login response slower than that window failed the test; now the test
 * waits for the response and passes. Recording that case is the evidence
 * #62 needs. A note, not a failure: the app has no response-time
 * requirement. Twice: the annotation shows in the HTML report, which CI
 * replaces at every deploy; the output line stays in the job log.
 */
const OLD_ASSERTION_WINDOW_MS = 5_000; // Playwright's default expect timeout

function recordSlowLogin(elapsedMs: number): void {
  if (elapsedMs <= OLD_ASSERTION_WINDOW_MS) {
    return;
  }
  const description =
    `The login response took ${(elapsedMs / 1000).toFixed(1)} s after the click, over the ` +
    `${String(OLD_ASSERTION_WINDOW_MS / 1000)} s the error assertion allowed before #69: ` +
    `evidence for #62.`;
  const info = test.info();
  info.annotations.push({ type: 'slow-response', description });
  // Workers interleave their output: the line names its test
  console.log(`slow-response [${info.project.name}] ${info.title}: ${description}`);
}
