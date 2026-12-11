#!/usr/bin/env node
/**
 * Pre-release verification for Household Management HA Add-on.
 *
 * Runs:
 *   1. Source sync check (dev <-> household-management)
 *   2. Version consistency check across all 12 files + CHANGELOG.md
 *   3. Strict backend TypeScript build (includes test files, matching Docker)
 *   4. Strict frontend TypeScript + Vite production build
 *   5. Frontend Vitest suite
 *   6. Backend Jest suite (pass --skip-backend-tests if Postgres isn't running)
 *
 * Usage:
 *   node scripts/preflight.mjs                      # sync + version + builds + tests
 *   node scripts/preflight.mjs --build-only         # sync + version + strict Docker-matching builds
 *   node scripts/preflight.mjs --skip-backend-tests # skip Jest (e.g. if Postgres isn't running)
 */

import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const buildOnly = process.argv.includes('--build-only');
const skipBackendTests = process.argv.includes('--skip-backend-tests');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runStep(title, command, args, cwd = ROOT) {
  console.log(`\n=== ${title} ===`);
  const res = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin && command.endsWith('.cmd'),
  });
  if (res.status !== 0) {
    console.error(`\nFAILED: ${title} (exit code ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

runStep('1. Check dev <-> add-on source sync', process.execPath, [path.join(ROOT, 'scripts', 'sync-addon.mjs'), '--check']);
runStep('2. Check version consistency (12 files + CHANGELOG)', process.execPath, [path.join(ROOT, 'scripts', 'bump-version.mjs'), '--check']);
runStep('3. Backend strict TypeScript build', npmCmd, ['run', 'build'], path.join(ROOT, 'backend'));
runStep('4. Frontend strict TypeScript + Vite build', npmCmd, ['run', 'build'], path.join(ROOT, 'web'));

if (!buildOnly) {
  runStep('5. Frontend unit tests (Vitest)', npmCmd, ['test'], path.join(ROOT, 'web'));

  if (!skipBackendTests) {
    // --runInBand avoids port 3000 collisions across route test suites
    runStep('6. Backend unit tests (Jest)', npmCmd, ['test', '--', '--runInBand'], path.join(ROOT, 'backend'));
  } else {
    console.log('\n=== 6. Backend unit tests (skipped via --skip-backend-tests) ===');
  }
}

console.log('\nALL PREFLIGHT CHECKS PASSED.');
