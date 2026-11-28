import { fileURLToPath } from 'node:url';
import { defineConfig, devices, type ReporterDescription } from '@playwright/test';
import { env } from './src/config/env.ts';

// Absolute: Playwright resolves a relative reporter path from the config that
// uses it, and scripts/report-redaction/playwright.config.ts reuses this list.
const redactingReporter = fileURLToPath(
  new URL('./src/reporting/redacting-reporter.ts', import.meta.url),
);
// A command run by a Claude Code tool (CLAUDE_CODE_CHILD_SESSION, set in the
// commands its tools spawn: code.claude.com/docs/en/env-vars): dot, one
// character per test and only the failures in full, because the agent pays
// for every line it reads. Anyone else: list, one line per test.
// scripts/check-agent-output.ts holds this.
const outputReporters: ReporterDescription[] = env.CI
  ? [['github'], ['list'], ['blob']]
  : env.CLAUDE_CODE_CHILD_SESSION !== undefined
    ? [['dot']]
    : [['list']];

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  // A test.only committed by mistake would silently skip the rest of the suite
  forbidOnly: env.CI,
  // Retries diagnose, they do not pass a build (docs/FLAKY_TESTS_PLAYWRIGHT.md): a test
  // that fails and then passes on the same commit is proven flaky in one run,
  // and failOnFlakyTests turns that run red so the flake gets an issue.
  // scripts/check-flaky-policy.ts holds this.
  retries: env.CI ? 2 : 0,
  failOnFlakyTests: env.CI,
  // In CI each job also writes a blob report; the report job merges them
  // into the HTML report published on GitHub Pages (playwright.dev/docs/test-sharding).
  // The redacting reporter comes first, to clean what the others receive.
  reporter: [[redactingReporter], ...outputReporters],
  use: {
    baseURL: env.BASE_URL,
    // A trace stores every request body, including the login credentials,
    // in plain text, plus the admin session cookie. The report is public,
    // so traces stay local; in CI the screenshot and expectJson's failure
    // message (URL + response body) are the diagnostic.
    trace: env.CI ? 'off' : 'retain-on-failure',
    // A password field renders as dots: a screenshot does not show it
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'api', testDir: './tests/api' },
    // No setup project: each admin test logs in on its own (adminTest in
    // tests/e2e/fixtures.ts), because the environment's auth reset
    // invalidates a session saved once per run (#70).
    {
      name: 'chromium',
      testDir: './tests/e2e',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testDir: './tests/e2e',
      use: {
        ...devices['Desktop Firefox'],
        // With -silent, Juggler reports the browser ready before Firefox's session store
        // starts; a page opened in that window makes every context close of that browser
        // fail with "_maybeDontRestoreTabs ... is undefined" (#55,
        // microsoft/playwright#43413, closed as not planned). Without it, Juggler waits for
        // startup to finish: about 0.8 s more per browser launch, once per worker.
        launchOptions: { ignoreDefaultArgs: ['-silent'] },
      },
    },
  ],
});
