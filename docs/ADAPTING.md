<!-- LTeX: language=en-US -->

# Adapting the kit to a new application

This guide takes the kit from its demo target, the [Restful Booker Platform](https://automationintesting.online), to the application of a new client. It is written for the QA engineer starting the engagement.

You need Node.js (the version in [.node-version](../.node-version)), an authenticated [GitHub CLI](https://cli.github.com), a Bash shell (Git Bash on Windows) and access to a test environment of the application. Follow the steps in order: each one ends with something you can check.

## 1. Make three decisions first

| Decision    | Recommendation                                                                                          | Why                                                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository  | A new repository, private unless the client agrees otherwise. Not a fork.                               | [A fork of a public repository is public](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/about-permissions-and-visibility-of-forks), and its visibility cannot be changed on its own. |
| Environment | A dedicated test environment and a test account with only the permissions tests need. Never production. | The suite creates data on every run, and the nightly run does so unattended. The application may offer no way to remove that data.                                                                                                  |
| Report      | Do not publish it on GitHub Pages unless the client accepts a public report.                            | The report shows URLs, test data and response bodies. A test that fails mid-login can print a password in its error details.                                                                                                        |

### What a private repository changes

| Feature                | On a private repository                                                                                                                                                                                                                 | What to do                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Protected branches     | [Listed for GitHub Pro and Team](https://docs.github.com/en/get-started/learning-about-github/githubs-plans), not for GitHub Free.                                                                                                      | Use a paid plan: without protection, nothing forces changes through CI.                     |
| GitHub Pages           | Needs a paid plan, and [restricting who can read the site needs GitHub Enterprise Cloud](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site). | Remove the `deploy` job ([step 6](#keep-the-report-private)) unless the site may be public. |
| GitHub secret scanning | [Needs GitHub Secret Protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning) on an organization-owned repository.                                                                      | Nothing required: the `secret-scan` job runs gitleaks on any repository.                    |
| GitHub Actions         | Runs consume [the compute included in the plan](https://docs.github.com/en/get-started/learning-about-github/githubs-plans).                                                                                                            | Budget for two browsers on each pull request, each merge and each night.                    |

## 2. Create the repository

Start from a fresh history: the new repository should not carry this kit's commits, and [a repository with a single first commit](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template) is also what GitHub's own template feature produces.

```sh
git clone --depth 1 https://github.com/brunoccalmeida/playwright-qa-starter-kit client-qa
cd client-qa
rm -rf .git
```

**Before the first commit**, set `BASE_URL` in the `api` and `e2e` jobs of `.github/workflows/ci.yml` to the new application's URL. The nightly run uses the workflow on `main`: if `main` still pointed at the demo when you add the secrets in [step 6](#6-configure-github), the client's credentials would be sent to a third-party site.

```sh
git init -b main
git add -A
git commit -m "chore: start from the Playwright QA starter kit"
gh repo create <owner>/<repo> --private --source . --push
npm ci
npx playwright install chromium firefox
```

The CI run of this first push fails: the repository has no secrets yet.

**Check:** without any configuration, `npx playwright test --list` stops before running anything and names each missing variable (`BASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`).

## 3. Point the kit at the new application

Work on a branch from here on: the ruleset of step 6 rejects pushes to `main`, and step 7 opens a pull request from it.

Copy `.env.example` to `.env` (Git ignores it) and set the URL and the test account. Then find every reference to the demo:

```sh
git switch -c adapt-kit
grep -rnE 'automationintesting|brunoccalmeida|Restful Booker' . \
  --exclude-dir={node_modules,.git,playwright,playwright-report,test-results,blob-report}
```

| File                              | What to change                                                                                                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env.example`                    | The URL and the comment. It holds public demo credentials: never put a client's real ones here.                                                                                                                                   |
| `.github/workflows/ci.yml`        | `PLAYWRIGHT_HTML_TITLE` in the `report` job (`BASE_URL` was set in step 2).                                                                                                                                                       |
| `tests/known-issues.ts`           | The `KNOWN_ISSUES` URL: the report's links to each defect would otherwise open this kit's list.                                                                                                                                   |
| `docs/KNOWN_ISSUES.md`            | The introduction, including its sentence on the demo's KI-12, and the report link. The entries go in step 4.                                                                                                                      |
| `docs/BUSINESS.md`                | Replace the introduction, the glossary, the rules and the "Not rules" section with the client's: the AI agent and its reviewer check changes against them.                                                                        |
| `docs/FLAKY_TESTS_PLAYWRIGHT.md`  | The report link in the evidence table. The worked example (#25) links to this kit on purpose: keep it as an example of the method.                                                                                                |
| `README.md`, `README.pt-BR.md`    | Rewrite them for the client: badges, target application and report links. Keep the `Tests:` and `Defects found and tracked:` lines of the At a Glance: `scripts/check-readme-numbers.ts` reads them; their numbers go in step 4.  |
| `CLAUDE.md`                       | "O que é este projeto": the rules the AI agent loads in every chat.                                                                                                                                                               |
| `.copier-answers.yml`             | Nothing by hand. It records the template version; `copier update` moves it. The template's files (listed in `.prettierignore`) are not edited either: a change goes to the template, or `copier update` turns it into a conflict. |
| `docs/PROJECT_SESSION_SUMMARY.md` | Replace it with an empty summary: it holds the state of this kit, not of the client's project.                                                                                                                                    |
| `docs/ADAPTING.md`                | Delete it once the adaptation is done: the client's project has no use for it.                                                                                                                                                    |
| `package.json`                    | `name`, `description` and `author`; then run `npm install --package-lock-only` so the lockfile keeps the same name.                                                                                                               |

Keep the [LICENSE](../LICENSE): the MIT license requires its notice to stay in copies of the kit.

If the application does not log in with a username and a password, change the variables in [src/config/env.ts](../src/config/env.ts), `.env.example` and the two jobs of the workflow together.

**Check:** the `grep` above lists nothing you did not choose to keep. Expected to remain: links to automation-template and uat-automation-framework (the template's files and the method they record), the marketplace in `.claude/settings.json`, the links to the demo's source in `src/api/auth-api.ts` (adapted in step 5), the worked examples of `docs/FLAKY_TESTS_PLAYWRIGHT.md` and this guide.

## 4. Remove the demo application

The login code stays, to be adapted in step 5: every browser project depends on it. The rest is specific to hotel bookings.

```sh
rm src/api/{booking,message,room}-api.ts src/api/create-booking.ts src/data/factories.ts
rm src/pages/{home,reservation}-page.ts
rm tests/api/{bookings,messages,rooms}.spec.ts
rm tests/e2e/{admin-rooms,contact,home,reservation}.spec.ts
```

`npx tsc` now lists what still refers to the deleted files. Fix each one:

| File                             | What to change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/fixtures.ts`              | Keep `authApi`, `adminToken` and `knownIssueMarked` (the guard for known-issue tests); remove the other fixtures and their imports. The error in `adminToken`'s teardown describes the demo's auth reset: drop its reference to `Test environment limit` now, and rewrite it for the new application's sessions in step 5.                                                                                                                                                                                                        |
| `tests/e2e/fixtures.ts`          | Keep `adminTest`, `adminLoginPage` and `adminRoomsPage`; remove the other page fixtures and their imports.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/pages/admin-rooms-page.ts`  | Keep only the locator and `expectLoaded()`: this becomes the page an admin lands on after logging in. Delete the session-check diagnosis (the constructor's listeners, the `try`/`catch` in `expectLoaded()`, `describeSessionCheck`, `SESSION_CHECK`, `SessionCheck` and `isSessionCheck`): it gathers evidence for the demo's open flaky case, #128.                                                                                                                                                                            |
| `tests/api/auth.spec.ts`         | Remove the KI-3 test (`invalidates the token`) and the `knownIssue` import.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `tests/known-issues.ts`          | Empty the map: `export const knownIssueTitles = {} as const;`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `docs/KNOWN_ISSUES.md`           | Delete every `## KI-n` entry, the `Test environment limit` section and the `Resolved issues` section.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `README.md`, `README.pt-BR.md`   | Set the `Tests:` and `Defects found and tracked:` counts to what is left (`npm run check:readme-numbers` names each wrong one) and remove the clauses on the race between concurrent requests and the "1 more already fixed", which comes back with the first resolved defect. In "How it works", rewrite the fixtures, data factories, known application bugs and workarounds items: they describe the deleted fixtures and factories, the demo's known issues and the deleted `Resolved issues` section.                        |
| `src/README.md`                  | Remove `createBooking` from the description of `api/` and the `data/` item: `src/data/` no longer exists.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `docs/FLAKY_TESTS_PLAYWRIGHT.md` | Delete the sections "Open case: the missing login error on Firefox (#62)", "Open case: the admin navigation missing after a login on Firefox (#128)", "Worked example: a booking refused with 409 (#42, #54)", "Worked example: admin tests sent to the login page (#70)" and "Worked example: a booking answered with another guest's (#91)", the sentence on `createBooking` and the "E2E, admin pages" and "Both, room fixtures" rows in the evidence table: they refer to the demo app, its known issues and `createBooking`. |

These parts carry over without changes: [expect-json.ts](../src/api/expect-json.ts), [fill-secret.ts](../src/pages/fill-secret.ts), [redacting-reporter.ts](../src/reporting/redacting-reporter.ts), [playwright.config.ts](../playwright.config.ts), [eslint.config.mjs](../eslint.config.mjs), the sentinels in [scripts/](../scripts/) and the jobs of the CI workflow.

**Check:** `npm run check` exits with 0, and this search lists only `src/api/auth-api.ts`, adapted in step 5, and the comment of `notesWorkaround` in `tests/known-issues.ts`, an example of its use. `npm run check` names each Markdown link left pointing to a deleted entry or file (`scripts/check-doc-links.ts`); the search finds the mentions that are not links:

```sh
grep -rnE 'KI-[0-9]+|createBooking|deleteRoomAfterTest|describeSessionCheck|factories|Test environment limit|resolved-issues'   src tests docs README.md README.pt-BR.md --exclude=ADAPTING.md
```

## 5. Write the tests for the new application

**Explore before you code.** Map the API with the application's documentation or the browser's network panel, and read the accessibility tree the way `getByRole` does (`npx playwright codegen`, or `ariaSnapshot()`). The demo proved why: several endpoints did not behave as a first look suggested, and each difference would have become a wrong client.

**Start with the login**, because the admin tests depend on it:

1. [src/api/auth-api.ts](../src/api/auth-api.ts) and [tests/api/auth.spec.ts](../tests/api/auth.spec.ts): endpoints, contracts and error messages.
2. [src/api/schemas.ts](../src/api/schemas.ts): the application's error formats, and how protected endpoints read the session (`authCookie`).
3. [src/pages/admin-login-page.ts](../src/pages/admin-login-page.ts), the page after login and [tests/e2e/admin-login.spec.ts](../tests/e2e/admin-login.spec.ts), which holds the demo's error message. `expectLoaded()` must wait for something only a logged-in user sees: a URL can change before the login has been accepted. Delete `recordSlowLogin` with the #62 section: it gathers evidence for the demo's open flaky case.
4. `adminTest` in [tests/e2e/fixtures.ts](../tests/e2e/fixtures.ts): it writes the session cookie the login page would write, from a fresh API login per test. Change the cookie's name to the application's. If the application's sessions are never invalidated server-side while the suite runs, a session saved once per run by a [setup project](https://playwright.dev/docs/auth) is faster; the demo's auth reset rules that out.

**Then add one resource at a time:** a contract (zod schema), a typed client in `src/api/`, a fixture, and the tests. The [demo's data factories](https://github.com/brunoccalmeida/playwright-qa-starter-kit/blob/main/src/data/factories.ts) show how to build unique payloads.

| Rule                                 | How it applies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every test was seen failing          | Write the test before its client or page object, or change an expected value and watch it fail. A test that has never failed proves nothing.                                                                                                                                                                                                                                                                                                                                                               |
| Business rules go to the API layer   | Faster and more stable. A browser test covers only what needs a browser.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Each test creates its own data       | Unique names and dates. Never assume what already exists, and never assert that a new resource is empty.                                                                                                                                                                                                                                                                                                                                                                                                   |
| User-facing locators                 | `getByRole`, `getByLabel`, `getByText`. `getByTestId` only when there is no accessible alternative: that gap is itself worth reporting.                                                                                                                                                                                                                                                                                                                                                                    |
| A defect in the application          | Add it to `docs/KNOWN_ISSUES.md` and to the map in `tests/known-issues.ts` with an identical title, then write `test(title, knownIssue('KI-n', /expected error/), body)` and call `test.fail()` in the body right before the assertions that prove the defect (a failure before that line fails the run). The expected error matches the defect's evidence, such as `/received 500/`: since `test.fail()` accepts any failure, a failure with another error, such as a mistake in the test, fails the run. |
| A defect the application fixed       | Its test ends "Expected to fail, but passed". Remove its `test.fail()` call and its `knownIssue` details, remove its key from `tests/known-issues.ts`, and move its entry under `## Resolved issues` as a `### KI-n` heading with the date and the fix (the sentinel reads only `## KI-n`, and the number is never reused). Remove any `page.route` workaround it had.                                                                                                                                     |
| A new assertion helper               | Add its name to `assertFunctionNames` in `eslint.config.mjs`, or `playwright/expect-expect` rejects the tests that use only it.                                                                                                                                                                                                                                                                                                                                                                            |
| Passwords and tokens                 | Type them with `fillSecret`. ESLint rejects passing them to `fill`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A defect that blocks a whole journey | Replace only the broken call with `page.route` and keep tracking the defect with its `test.fail()` test.                                                                                                                                                                                                                                                                                                                                                                                                   |
| A flaky test                         | Follow [FLAKY_TESTS.md](FLAKY_TESTS.md): in CI it fails the run even when a retry passes. Fix it in the pull request that added or changed the test; otherwise open an issue before re-running.                                                                                                                                                                                                                                                                                                            |

If the environment cannot take parallel load, lower `workers` or turn off `fullyParallel` in `playwright.config.ts`.

**Check:** `npm test` passes, and `npm run check` still exits with 0.

## 6. Configure GitHub

These settings live outside Git, so a new repository starts without them.

**Secrets.** `gh` prompts for each value, which keeps it out of the shell history. Both stores are needed: [workflows triggered by Dependabot read only Dependabot secrets](https://docs.github.com/en/code-security/dependabot/troubleshooting-dependabot/troubleshooting-dependabot-on-github-actions).

```sh
gh secret set ADMIN_USERNAME
gh secret set ADMIN_PASSWORD
gh secret set ADMIN_USERNAME --app dependabot
gh secret set ADMIN_PASSWORD --app dependabot
```

**Labels, merge settings and ruleset.** They come from [automation-template](https://github.com/brunoccalmeida/automation-template), like the rest of the harness: open Claude Code in the new repository and run `/new-project`. It runs [`.github/scripts/apply-github-settings.sh`](../.github/scripts/apply-github-settings.sh), which creates the `priority: P0/P1/P2`, `blocked` and `reviewer-miss` labels, sets squash only with the pull request's title and body as the commit message, turns on Dependabot alerts and security updates, and applies the ruleset in [`.github/rulesets/protect-main.json`](../.github/rulesets/protect-main.json); then it reads each value back. `ci-passed` is the only required check, so adding a job to the workflow never means editing the ruleset. The ruleset asks for no approving review, because GitHub does not let authors approve their own pull requests; on a team, raise `required_approving_review_count` in the template, not here. Until it runs, `main` takes direct pushes and the gate is not required.

**Security features.** `/new-project` already turned on Dependabot alerts and security updates. In the repository's security settings, enable secret scanning and push protection where the plan includes them.

### Publish the report

Only if the report may be public: under **Settings → Pages**, set **Source** to **GitHub Actions**. The `deploy` job does the rest after each merge and each nightly run.

### Keep the report private

Delete the `deploy` job from `.github/workflows/ci.yml`. The `report` job still builds the report as the `github-pages` artifact, which only people with access to the repository can download:

```sh
gh run download <run-id> --name github-pages   # then extract artifact.tar
```

The artifact expires after one day by default. To keep it longer, set `retention-days` on the `Upload Pages artifact` step.

### The nightly run

The workflow runs against the live application at 06:23 UTC. Agree on it with the client, since it creates data every night, or remove the `schedule` trigger. [GitHub disables a scheduled workflow after 60 days without activity only on a public repository](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows): on a private one, do not count on it, and remove the trigger when the engagement ends.

## 7. Prove that it works

| Check                                                           | Expected result                                                                                            |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Open a pull request with the adapted kit                        | Every job and `ci-passed` are green.                                                                       |
| In a throwaway pull request, change an expected value in a test | The test job and `ci-passed` fail, and the pull request is blocked from merging. Close it without merging. |
| Merge the adapted kit, then read the report (Pages or artifact) | The report opens and lists the new application's tests.                                                    |
| With a known issue recorded, open its link in the report        | It opens that entry in the new repository's `docs/KNOWN_ISSUES.md`.                                        |

The second check matters most: a gate that has never rejected anything has not been shown to work.

After that, Dependabot keeps most of the kit up to date. One version in the workflow is bumped by hand: the Playwright container image in the `e2e` job, which has to move together with `@playwright/test`; the [README](../README.md#continuous-integration) explains how. The versions of gitleaks and zizmor live in the template's `core-checks.yml` and arrive with `copier update`.
