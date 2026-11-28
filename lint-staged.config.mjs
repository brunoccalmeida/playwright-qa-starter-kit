// @ts-check
// Fast subset of `npm run check` for the pre-commit hook (.husky/pre-commit):
// lint and format of the staged files, and the type check of the whole
// project, since a change can break the types of a file that is not staged.
// tsc reads the working tree, so a type error in an unstaged file also
// blocks the commit. Check only, no --fix: the commit holds exactly what was
// staged. CI still runs the full `npm run check`.

/** @type {import('lint-staged').Configuration} */
export default {
  // A function, so lint-staged does not append the file names: tsc checks the
  // project from tsconfig.json.
  '*.{ts,mjs}': [() => 'npm run typecheck', 'eslint --max-warnings=0 --no-warn-ignored'],
  '*': 'prettier --check --ignore-unknown',
};
