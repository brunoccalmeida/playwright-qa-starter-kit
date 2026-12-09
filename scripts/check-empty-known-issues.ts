// Sentinel: tests/known-issues.ts and the files that import it stay
// lint-clean with an empty known-issue map, the state step 4 of
// docs/ADAPTING.md leaves for a client's project.
//
// With the map empty the key type is `never`, and type-aware rules such as
// restrict-template-expressions reject code that is clean with the demo's
// map, and npm run check, which lints the demo's map, does not see it: only
// rehearsing the guide found it failing at step 4 (#40, #114).
//
// The empty map lives only in memory: a TypeScript program whose compiler
// host serves the edited text gives typescript-eslint the types (its
// `programs` parser option), and ESLint lints the same text.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import ts from 'typescript';

const mapFile = resolve('tests/known-issues.ts');
// The importers left after step 4, listed rather than found: the specs that
// step deletes or edits call knownIssue('KI-n'), a type error with the map
// empty. tests/api/bookings.spec.ts is deleted there, and the specs reach
// knownIssue through tests/fixtures.ts. That file is linted as it is, with
// the room fixture's notesWorkaround(testInfo, 'KI-12') that step 4 removes:
// the same type error, which no lint rule reports today.
const importers = [
  'tests/fixtures.ts',
  'scripts/check-known-issues.ts',
  'scripts/check-doc-links.ts',
];

const original = readFileSync(mapFile, 'utf8');
const mapPattern = /export const knownIssueTitles = \{[^}]*\} as const;/;
if (!mapPattern.test(original)) {
  throw new Error(`${mapFile}: knownIssueTitles not found; update the pattern in this script`);
}
// Padded with the removed line breaks, so each problem's line is the file's
const emptied = original.replace(
  mapPattern,
  (map) => 'export const knownIssueTitles = {} as const;' + '\n'.repeat(map.split('\n').length - 1),
);

const config = ts.getParsedCommandLineOfConfigFile(
  resolve('tsconfig.json'),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  },
);
if (config === undefined) {
  throw new Error('tsconfig.json could not be read');
}
const host = ts.createCompilerHost(config.options, true);
const getSourceFile = host.getSourceFile.bind(host);
host.getSourceFile = (fileName, languageVersion, ...rest) =>
  resolve(fileName) === mapFile
    ? ts.createSourceFile(fileName, emptied, languageVersion, true)
    : getSourceFile(fileName, languageVersion, ...rest);
const program = ts.createProgram(
  [mapFile, ...importers.map((file) => resolve(file))],
  config.options,
  host,
);

const eslint = new ESLint({
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false, programs: [program] } },
  },
});
const results = [
  ...(await eslint.lintText(emptied, { filePath: mapFile })),
  ...(await eslint.lintFiles(importers)),
];
const problems = results.reduce((sum, result) => sum + result.errorCount + result.warningCount, 0);
if (problems > 0) {
  const formatter = await eslint.loadFormatter('stylish');
  console.error(
    `With an empty knownIssueTitles map (step 4 of docs/ADAPTING.md), ESLint finds ${String(problems)} problem(s):\n` +
      (await formatter.format(results)),
  );
  process.exitCode = 1;
}
