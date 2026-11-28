import { defineConfig } from '@playwright/test';
import base from '../../playwright.config.ts';

// The reporters come from the real config: the sentinel checks what they
// print, with and without the variable Claude Code sets.
export default defineConfig({
  testDir: import.meta.dirname,
  reporter: base.reporter ?? 'list',
  retries: 0,
  outputDir: process.env['AGENT_OUTPUT_DIR'] ?? 'test-results',
});
