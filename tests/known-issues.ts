import type { TestDetails, TestInfo } from '@playwright/test';

export const KNOWN_ISSUES =
  'https://github.com/brunoccalmeida/playwright-qa-starter-kit/blob/main/docs/KNOWN_ISSUES.md';

/**
 * The headings of docs/KNOWN_ISSUES.md, verbatim: the link anchors come from
 * them. scripts/check-known-issues.ts (in npm run check) keeps both in sync.
 */
export const knownIssueTitles = {
  'KI-2': 'guest messages listed without authentication',
  'KI-3': 'logout does not invalidate the token',
  'KI-4': 'check-out before check-in returns 409',
  'KI-5': 'form fields without associated labels',
  'KI-6': 'availability ignores partially overlapping bookings',
  'KI-7': 'unknown room id returns 500',
  'KI-8': 'a stored booking is refused with 409',
  'KI-9': 'room delete with an invalidated token returns 500',
  'KI-10': 'unknown booking or message id returns 500',
  'KI-11': 'booking or message delete with an invalidated token returns 500',
  'KI-12': "a create can answer with another client's record",
} as const;

export type KnownIssueId = keyof typeof knownIssueTitles;

/** GitHub's heading anchor: lowercase, punctuation dropped, spaces to hyphens. */
export function anchor(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/ /g, '-');
}

/** The annotation that carries a known issue's expected error to the fixture. */
export const EXPECTED_ERROR = 'Expected error';

/**
 * Details for a test that proves a documented app bug; its body calls
 * test.fail() right before the bug's assertions (#78). In the HTML
 * report the expected failure shows a red error with only a bare "fail"
 * annotation, which a client reads as a broken test. This adds a plain
 * sentence saying why it fails, the link to the bug's entry, and the
 * `@known-issue` tag, so the report can be filtered to these tests.
 *
 * test.fail() accepts any failure, so `expectedError` matches the error
 * that is the bug's evidence (such as `/received 500/`): the
 * knownIssueMarked fixture fails a test whose error does not match it,
 * a mistake in the test or a change in the app (#88).
 */
export function knownIssue(id: KnownIssueId, expectedError: RegExp): TestDetails {
  // join, not a template literal: while the map is empty (a project with no
  // known issues yet) the key type is `never`, which the lint rule rejects
  const heading = [id, knownIssueTitles[id]].join(': ');
  if (expectedError.flags !== '') {
    // Only the source travels in the annotation: a flag would be dropped
    throw new Error(`knownIssue(${heading}): write the expected error without flags`);
  }
  return {
    tag: '@known-issue',
    annotation: [
      {
        type: 'Known issue',
        description: `${heading}. This test asserts the correct behaviour, so it is expected to fail until the app is fixed. It expects the failure only from the assertions that prove the bug, with an error that matches the expected error below: when it fails as expected, the error is the evidence of the bug; any other failure, such as the login form, an Environment: error or a different error from the app, is reported as a failed test.`,
      },
      { type: 'issue', description: `${KNOWN_ISSUES}#${anchor(heading)}` },
      { type: EXPECTED_ERROR, description: expectedError.source },
    ],
  };
}

/** The annotation of a test whose setup worked around a documented app bug. */
export const KNOWN_ISSUE_WORKED_AROUND = 'Known issue worked around';

/**
 * Records, on the running test, that its support code hit a documented app
 * bug and worked around it, with the link to the bug's entry: the report
 * shows every occurrence, even on a test that passed (KI-12).
 */
export function notesWorkaround(testInfo: TestInfo, id: KnownIssueId): (note: string) => void {
  const heading = [id, knownIssueTitles[id]].join(': ');
  return (note) => {
    testInfo.annotations.push({
      type: KNOWN_ISSUE_WORKED_AROUND,
      description: `${note}. See ${KNOWN_ISSUES}#${anchor(heading)}`,
    });
  };
}
