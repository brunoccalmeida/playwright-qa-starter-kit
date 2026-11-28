// Run only by scripts/check-agent-output.ts: one test passes and one fails,
// so the sentinel can see how each kind is printed.
import { expect, test } from '@playwright/test';

test('probe that passes', () => {
  expect(1).toBe(1);
});

test('probe that fails', () => {
  expect(1).toBe(2);
});
