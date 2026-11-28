// Sentinel: a command run by a Claude Code tool gets compact test output.
// Claude Code sets CLAUDE_CODE_CHILD_SESSION in the commands its tools spawn
// (code.claude.com/docs/en/env-vars); the agent pays for every line it reads,
// so there the config picks the dot reporter, which prints one character per
// test and only the failures in full (playwright.dev/docs/test-reporters).
// Anyone else keeps list, one line per test.
//
// It runs a passing and a failing probe test through the reporters of the real
// config, outside CI, once as a person and once as the agent.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const outputDir = mkdtempSync(join(tmpdir(), 'agent-output-'));

// The real config validates the credentials on import; the probe uses none of
// them. CI is off in both runs, since CI has reporters of its own.
const personEnv: NodeJS.ProcessEnv = {
  ...process.env,
  BASE_URL: 'http://127.0.0.1',
  ADMIN_USERNAME: 'unused',
  ADMIN_PASSWORD: 'unused',
  CI: 'false',
  AGENT_OUTPUT_DIR: outputDir,
};
// This script itself may run under Claude Code
delete personEnv['CLAUDE_CODE_CHILD_SESSION'];

const runProbe = (env: NodeJS.ProcessEnv) =>
  new Promise<string>((resolve) => {
    execFile(
      process.execPath,
      [
        fileURLToPath(new URL('../node_modules/@playwright/test/cli.js', import.meta.url)),
        'test',
        '--config',
        fileURLToPath(new URL('agent-output/playwright.config.ts', import.meta.url)),
      ],
      { cwd: fileURLToPath(new URL('..', import.meta.url)), env },
      (_error, stdout, stderr) => {
        resolve(stripVTControlCharacters(`${stdout}\n${stderr}`));
      },
    );
  });

const person = await runProbe(personEnv);
// Claude Code owns the value (seen: 1); its presence is the signal, so a value
// other than 1 must still count as the agent.
const agent = await runProbe({ ...personEnv, CLAUDE_CODE_CHILD_SESSION: 'any-value' });

rmSync(outputDir, { recursive: true, force: true });

const ranBoth = (output: string) => /^\s*1 failed$/m.test(output) && /^\s*1 passed/m.test(output);

const problem =
  !ranBoth(person) || !ranBoth(agent)
    ? 'The probe did not end as "1 failed" and "1 passed", so the output was not checked.'
    : !person.includes('probe that passes')
      ? 'Outside an agent, the output no longer names each test (expected the list reporter).'
      : agent.includes('probe that passes')
        ? 'Under CLAUDE_CODE_CHILD_SESSION the output still names each passing test: ' +
          'pick the dot reporter there in playwright.config.ts.'
        : !agent.includes('probe that fails') || !agent.includes('toBe')
          ? 'Under CLAUDE_CODE_CHILD_SESSION a failure no longer names the test and the assertion.'
          : undefined;

if (problem === undefined) {
  console.log('Agent output holds: compact under Claude Code, failures in full, list otherwise.');
} else {
  console.error(
    `Agent output check failed: ${problem}\n\n--- person ---\n${person}\n--- agent ---\n${agent}`,
  );
  process.exitCode = 1;
}
