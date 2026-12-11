#!/usr/bin/env node
/**
 * Updates or validates the version string across all 12 project files.
 *
 * Usage:
 *   node scripts/bump-version.mjs --check      # verify all 12 files match config.yaml
 *   node scripts/bump-version.mjs 1.5.5        # update all 12 files to 1.5.5
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const TARGETS = [
  {
    rel: 'household-management/config.yaml',
    re: /^(version:\s*")([^"]+)(")/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/backend-package.json',
    re: /^(\s*"version":\s*")([^"]+)(")/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/web-package.json',
    re: /^(\s*"version":\s*")([^"]+)(")/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/backend-src/index.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/backend-src/routes/adminRoutes.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/backend-src/services/BackupSchedulerService.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'backend/package.json',
    re: /^(\s*"version":\s*")([^"]+)(")/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'backend/src/index.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'backend/src/routes/adminRoutes.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'backend/src/services/BackupSchedulerService.ts',
    re: /^(\s*version:\s*')([^']+)(')/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'web/package.json',
    re: /^(\s*"version":\s*")([^"]+)(")/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'web/src/pages/Settings.tsx',
    re: /^(const APP_VERSION = ')([^']+)(';)/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'household-management/web-src/pages/Settings.tsx',
    re: /^(const APP_VERSION = ')([^']+)(';)/m,
    replace: (v) => `$1${v}$3`,
  },
  {
    rel: 'README.md',
    re: /^(\*\*Current version:\s*)([^\s*]+)(\*\*)/m,
    replace: (v) => `$1${v}$3`,
  },
];

const arg = process.argv[2];

if (!arg) {
  console.error('Usage: node scripts/bump-version.mjs <new-version | --check>');
  process.exit(1);
}

if (arg === '--check') {
  const found = [];
  let failed = false;

  for (const t of TARGETS) {
    const full = path.join(ROOT, ...t.rel.split('/'));
    const text = fs.readFileSync(full, 'utf8');
    const match = text.match(t.re);
    if (!match) {
      console.error(`MISSING pattern in ${t.rel}`);
      failed = true;
    } else {
      found.push({ rel: t.rel, version: match[2] });
    }
  }

  const expected = found[0]?.version;
  for (const item of found) {
    if (item.version !== expected) {
      console.error(`MISMATCH in ${item.rel}: found "${item.version}", expected "${expected}"`);
      failed = true;
    }
  }

  // Also check CHANGELOG.md mentions the expected version heading
  const changelog = fs.readFileSync(path.join(ROOT, 'household-management', 'CHANGELOG.md'), 'utf8');
  if (expected && !changelog.includes(`## [${expected}]`)) {
    console.error(`MISMATCH in household-management/CHANGELOG.md: missing heading "## [${expected}]"`);
    failed = true;
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`OK: all ${TARGETS.length} version files and CHANGELOG.md match v${expected}.`);
  process.exit(0);
}

if (!SEMVER_RE.test(arg)) {
  console.error(`Invalid version "${arg}". Expected semver like 1.5.5 or 1.6.0-beta.1.`);
  process.exit(1);
}

// Validate every pattern matches before modifying any file
const planned = [];
for (const t of TARGETS) {
  const full = path.join(ROOT, ...t.rel.split('/'));
  const original = fs.readFileSync(full, 'utf8');
  if (!t.re.test(original)) {
    console.error(`ABORT: version pattern not found in ${t.rel}`);
    process.exit(1);
  }
  const updated = original.replace(t.re, t.replace(arg));
  planned.push({ rel: t.rel, full, original, updated });
}

for (const item of planned) {
  if (item.updated !== item.original) {
    fs.writeFileSync(item.full, item.updated, 'utf8');
    console.log(`Updated ${item.rel} -> ${arg}`);
  } else {
    console.log(`Unchanged ${item.rel} (already ${arg})`);
  }
}

console.log(`\nDone! Remember to add a "## [${arg}] - YYYY-MM-DD" entry at the top of household-management/CHANGELOG.md.`);
