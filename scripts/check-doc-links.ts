// Sentinel: every relative Markdown link points to a file or folder that
// exists, and every link to an entry of docs/KNOWN_ISSUES.md, the client
// deliverable, points to an anchor one of its headings produces.
//
// GitHub opens a missing anchor at the top of the page and shows a 404 for a
// missing file, with no failure anywhere: rewording a known issue, moving it
// to "Resolved issues" or deleting example files (step 4 of
// docs/ADAPTING.md) would leave the links silently wrong (#113).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { anchor } from '../tests/known-issues.ts';

const knownIssues = 'docs/KNOWN_ISSUES.md';
// The ADR template to copy, whose link is a placeholder (`NNNN-title.md`)
const placeholder = 'docs/adr/template.md';

/** The file's lines, numbered from 1. */
function lines(file: string): { line: number; text: string }[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((text, index) => ({ line: index + 1, text }));
}

const knownIssueAnchors = new Set(
  lines(knownIssues).flatMap(({ text }) => {
    const heading = /^#{1,6} (.+)$/.exec(text)?.[1];
    return heading === undefined ? [] : [anchor(heading)];
  }),
);

const files = execFileSync('git', ['ls-files', '*.md'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => file !== '' && file !== placeholder);

const problems: string[] = [];
for (const file of files) {
  for (const { line, text } of lines(file)) {
    for (const [, target = ''] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      // A URL with a scheme (https:, mailto:) is not a file of this repository
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;
      const [path = '', fragment] = target.split('#');
      const resolved =
        path === '' ? file : normalize(join(dirname(file), decodeURIComponent(path)));
      if (!existsSync(resolved)) {
        problems.push(`${file}:${String(line)}: ${target} — no such file or folder`);
      } else if (
        resolved.replaceAll('\\', '/') === knownIssues &&
        fragment !== undefined &&
        !knownIssueAnchors.has(fragment)
      ) {
        problems.push(
          `${file}:${String(line)}: ${target} — no heading of ${knownIssues} has this anchor`,
        );
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`Broken Markdown links:\n${problems.join('\n')}`);
  process.exitCode = 1;
}
