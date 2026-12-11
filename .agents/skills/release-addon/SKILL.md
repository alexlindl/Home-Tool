---
name: release-addon
description: >-
  Use this skill when preparing, verifying, versioning, or publishing a new release
  or bug-fix update of the Household Management Home Assistant add-on to GitHub
  and Home Assistant Green.
---

# Release Household Management HA Add-on

Follow these steps whenever cutting a new version or pushing a fix that should be installed on Home Assistant Green.

## Steps

1. **Sync dev sources to the HA add-on build context**
   Run:
   ```powershell
   node scripts/sync-addon.mjs
   ```
   This mirrors `backend/src/` -> `household-management/backend-src/` and `web/src/` -> `household-management/web-src/` while preserving `HashRouter` in `household-management/web-src/App.tsx` and keeping `household-management/web-src/vite-env.d.ts`.

   If you modified dependencies, `tsconfig.json`, `vite.config.ts`, `index.html`, `nginx.conf`, or `run.sh`, ensure the corresponding file in `household-management/` is updated too.

2. **Bump the version across all 12 files**
   Run (replacing `<X.Y.Z>` with the new version):
   ```powershell
   node scripts/bump-version.mjs <X.Y.Z>
   ```

3. **Update the changelog**
   Add a dated `## [<X.Y.Z>] - YYYY-MM-DD` section at the top of `household-management/CHANGELOG.md` summarizing the changes (`Added`, `Changed`, `Fixed`, `Security`). Every version bump requires a changelog entry.

4. **Run preflight validation**
   Run:
   ```powershell
   node scripts/preflight.mjs
   ```
   This verifies:
   - `backend/src` and `web/src` are in sync with `household-management/`
   - All 12 version files and `CHANGELOG.md` agree
   - Backend strict `tsc` build succeeds (including test files, matching Docker)
   - Frontend strict `tsc -b && vite build` succeeds
   - Frontend Vitest and backend Jest suites pass

   If a database-dependent backend test cannot run locally without Postgres, inspect the failure carefully and only pass `--skip-backend-tests` if every non-DB test passes.

5. **Commit and push to GitHub**
   ```powershell
   git status
   git add -A
   git commit -m "<type>: v<X.Y.Z> — <short summary>"
   git push origin main
   ```

6. **Verify on Home Assistant Green**
   After the user reloads/updates the add-on in Home Assistant (Settings -> Apps / Add-ons -> Household Management):
   - Check the installed version and running state via Home Assistant MCP: `hassio__get_apps` (slug: `db6dab27_household-management`).
   - Check startup and runtime logs via Home Assistant MCP: `hassio__get_logs` with `source: "app:db6dab27_household-management"`.
