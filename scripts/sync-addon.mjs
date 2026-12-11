#!/usr/bin/env node
/**
 * Syncs development source trees to the Home Assistant add-on Docker build context:
 *   backend/src  ->  household-management/backend-src
 *   web/src      ->  household-management/web-src
 *
 * Preserves intentional HA add-on differences:
 *   - Converts BrowserRouter -> HashRouter in household-management/web-src/App.tsx
 *   - Preserves household-management/web-src/vite-env.d.ts
 *
 * Usage:
 *   node scripts/sync-addon.mjs           # sync dev -> add-on
 *   node scripts/sync-addon.mjs --check   # verify parity without writing (exits 1 on drift)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const checkOnly = process.argv.includes('--check');

function walkFiles(dir, baseDir = dir) {
  const results = new Map();
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      for (const [k, v] of walkFiles(full, baseDir)) {
        results.set(k, v);
      }
    } else if (entry.isFile()) {
      results.set(rel, full);
    }
  }
  return results;
}

function normalizeTextForCompare(buf) {
  // Compare text files consistently across Windows CRLF/LF and trailing EOF newline differences
  return buf.toString('utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
}

function isBinary(rel) {
  return /\.(png|jpe?g|gif|ico|woff2?|ttf|eot|pdf|zip|gz)$/i.test(rel);
}

function transformAddonContent(label, rel, contentBuffer) {
  if (label === 'web' && rel === 'App.tsx') {
    const text = contentBuffer.toString('utf8').replace(/\bBrowserRouter\b/g, 'HashRouter');
    return Buffer.from(text, 'utf8');
  }
  return contentBuffer;
}

function syncPair({ label, srcDir, dstDir, preserveInDst = new Set() }) {
  const srcFiles = walkFiles(srcDir);
  const dstFiles = walkFiles(dstDir);

  const diffs = [];

  // 1. Copy/check all files from src -> dst
  for (const [rel, srcFull] of srcFiles) {
    const dstFull = path.join(dstDir, ...rel.split('/'));
    const expectedBuf = transformAddonContent(label, rel, fs.readFileSync(srcFull));

    let needsUpdate = false;
    if (!fs.existsSync(dstFull)) {
      needsUpdate = true;
      diffs.push(`+ [${label}] missing in add-on: ${rel}`);
    } else {
      const actualBuf = fs.readFileSync(dstFull);
      const changed = isBinary(rel)
        ? !expectedBuf.equals(actualBuf)
        : normalizeTextForCompare(expectedBuf) !== normalizeTextForCompare(actualBuf);
      if (changed) {
        needsUpdate = true;
        diffs.push(`~ [${label}] differs: ${rel}`);
      }
    }

    if (needsUpdate && !checkOnly) {
      fs.mkdirSync(path.dirname(dstFull), { recursive: true });
      fs.writeFileSync(dstFull, expectedBuf);
    }
  }

  // 2. Remove stale files in dst that no longer exist in src (except preserved files)
  for (const [rel, dstFull] of dstFiles) {
    if (preserveInDst.has(rel)) continue;
    if (!srcFiles.has(rel)) {
      diffs.push(`- [${label}] extra in add-on: ${rel}`);
      if (!checkOnly) {
        fs.rmSync(dstFull);
      }
    }
  }

  return diffs;
}

const allDiffs = [
  ...syncPair({
    label: 'backend',
    srcDir: path.join(ROOT, 'backend', 'src'),
    dstDir: path.join(ROOT, 'household-management', 'backend-src'),
  }),
  ...syncPair({
    label: 'web',
    srcDir: path.join(ROOT, 'web', 'src'),
    dstDir: path.join(ROOT, 'household-management', 'web-src'),
    preserveInDst: new Set(['vite-env.d.ts']),
  }),
];

if (allDiffs.length === 0) {
  console.log('OK: backend/src and web/src are in sync with household-management/ (HashRouter & vite-env.d.ts preserved).');
  process.exit(0);
}

for (const line of allDiffs) {
  console.log(line);
}

if (checkOnly) {
  console.error(`\nFAIL: ${allDiffs.length} file(s) out of sync. Run "node scripts/sync-addon.mjs" to fix.`);
  process.exit(1);
} else {
  console.log(`\nSynced ${allDiffs.length} file(s) to household-management/.`);
}
