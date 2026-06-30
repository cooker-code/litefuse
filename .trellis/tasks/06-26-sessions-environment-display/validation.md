# Validation

## Commands

| Command | Result | Notes |
| --- | --- | --- |
| `NODE_OPTIONS='--no-experimental-require-module' ./node_modules/.bin/dotenv -e ../.env.test -e ../.env -- ./node_modules/.bin/jest --config jest.config.mjs --verbose --selectProjects client --testPathPatterns=joinTableCoreAndMetrics.clienttest.ts` | Passed | Run from `web/`; 2 tests passed. |
| `./node_modules/.bin/dotenv -e ../.env -- ./node_modules/.bin/eslint src/components/table/utils/joinTableCoreAndMetrics.ts src/components/table/utils/joinTableCoreAndMetrics.clienttest.ts src/components/table/use-cases/sessions.tsx --max-warnings 0` | Passed | Focused lint for changed web files. |
| `./node_modules/.bin/dotenv -e ../.env -- ./node_modules/.bin/tsgo -p tsconfig.build.json --noEmit --skipLibCheck --incremental --tsBuildInfoFile .tsbuildinfo` | Passed | Run from `web/`. |
| `./node_modules/.bin/dotenv -e ../.env -- ./node_modules/.bin/eslint . --cache --cache-location .next/cache/eslint/ --max-warnings 0` | Interrupted | No output after more than three minutes; stopped with Ctrl-C. |
| `git diff --check -- web/src/components/table/utils/joinTableCoreAndMetrics.ts web/src/components/table/use-cases/sessions.tsx` | Passed | No whitespace errors in tracked changed files. |

## Evidence

- Regression test covers metrics containing `environment: "default"` while the
  core row has `environment: "litefuse-local"`.
- Sessions table passes `preserveCoreKeys: ["environment"]`, so metrics still
  merge but cannot overwrite the filtered core environment.
