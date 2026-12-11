---
description: Build, sync, TypeScript strictness, full-stack feature, and Home Assistant add-on release rules for Home-Tool (migrated from .kiro/steering/build-and-deploy.md).
---

# Household Management App — Project & Build Rules

This repository contains a full-stack Home Assistant add-on (`Household Management`, slug `db6dab27_household-management`) with **two copies of source code** that must stay in sync:

- `backend/src/` — development backend source (local dev & tests)
- `household-management/backend-src/` — Docker build backend source (compiled by Home Assistant Green)
- `web/src/` — development frontend source
- `household-management/web-src/` — Docker build frontend source

The Home Assistant add-on Docker build (`household-management/Dockerfile`) uses **only** the `household-management/` directory as its build context.

---

## 1. Dual-Source Sync Rules

1. **Always sync both copies** whenever any backend or frontend source file changes:
   - `backend/src/{path}` ↔ `household-management/backend-src/{path}`
   - `web/src/{path}` ↔ `household-management/web-src/{path}`
   - Prefer editing in `backend/src/` and `web/src/`, then running `node scripts/sync-addon.mjs` so the add-on copies stay identical.
2. **Preserve intentional HA add-on differences** (handled automatically by `scripts/sync-addon.mjs`):
   - `web/src/App.tsx` uses `BrowserRouter`, whereas `household-management/web-src/App.tsx` **must** use `HashRouter` for Home Assistant ingress routing. Never overwrite `HashRouter` with `BrowserRouter`.
   - `household-management/web-src/vite-env.d.ts` must be kept (copied into `./vite-env.d.ts` by `household-management/Dockerfile`).
   - `household-management/web-vite.config.ts` sets `base: './'` for ingress relative assets.
   - `household-management/web-index.html` loads `runtime-config.js` with a **relative** path (`src="runtime-config.js"`, no leading slash) so HA ingress resolves it properly.
3. **Docker build context files**: If dependencies, TypeScript config, Vite config, HTML, nginx, or startup scripts change, update the matching file in `household-management/`:
   - `backend-package.json`, `backend-tsconfig.json`, `backend-src/`
   - `web-package.json`, `web-tsconfig.json`, `web-src/`, `web-index.html`, `web-vite.config.ts`
   - `nginx.conf`, `run.sh`, `scripts/`

---

## 2. TypeScript Strictness & Docker Build Rules

1. **Test files ARE compiled by Docker**: `household-management/backend-src/` is copied wholesale into the Docker builder, and backend `tsc` compiles ALL `.ts` files including `*.test.ts` and `*.property.test.ts`. Test files MUST pass strict TypeScript compilation.
2. **Strict compiler settings**:
   - Backend (`household-management/backend-tsconfig.json` & `backend/tsconfig.json`): `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` (prefix unused params with `_`), `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`.
   - Frontend (`household-management/web-tsconfig.json` & `web/tsconfig.json`): all of the above **plus** `noUncheckedIndexedAccess: true` (array/record indexing returns `T | undefined`).
3. **Never bypass the type system**: Do NOT use `Record<string, unknown>` or `as unknown as X` for typed domain data. Import and use the actual interface or union type so `tsc` validates shapes at build time.
4. **Adding fields to interfaces** (e.g., adding a column to `TaskRow`):
   - Update the model/row interface (both copies).
   - Update all test mock objects constructing that type.
   - Update the row-to-model mapper function.
   - Narrow or guard all branches accessing possibly-undefined fields.
5. **Nullable type changes cascade everywhere** (e.g., `dueDate: Date` → `Date | null`):
   - Check model interfaces, service logic, route handlers, `ReminderService`, test files (assertions calling methods on nullable values need narrowing or `!`), frontend `types/index.ts`, and all frontend components.
   - For Record index access with nullable keys (e.g., `assignedTo: string | null`), guard first and use `!` only after the guard (e.g., `isAnyone ? 'Anyone' : userNames[task.assignedTo!] || task.assignedTo!`).
6. **Frontend types are the API contract**: Keep `web/src/types/index.ts` and `household-management/web-src/types/index.ts` aligned with every backend API shape change (use union types when legacy + new variants coexist).
7. **When changing a type, grep before committing**: Search both source trees for all usages of modified types/fields and fix every hit.

---

## 3. Caching & PWA Policy

- **No service worker / PWA**: `VitePWA` was intentionally removed because HA ingress iframe caching caused stale JS bundles. Do not re-add a service worker.
- `nginx.conf` serves `index.html` with `Cache-Control: no-cache, no-store, must-revalidate` and caches hashed `/assets/*` as `immutable`.

---

## 4. Full-Stack Feature Delivery

Every user-facing feature has both backend and frontend responsibilities. Do not consider a feature complete if only the API exists without UI controls (unless explicitly requested as backend-only).

Feature checklist:
1. Database migration in `backend/src/db/migrations/` (if schema changes)
2. Backend model/types updated
3. Backend service logic implemented
4. Backend route/endpoint exposed
5. Frontend `types/index.ts` updated to match API response
6. Frontend forms/components updated to expose the feature
7. Frontend display components updated (lists, cards, history, settings)
8. Both source copies synced (`node scripts/sync-addon.mjs`)
9. All strict builds and tests pass (`node scripts/preflight.mjs`)
10. Version bumped across all 12 files + `CHANGELOG.md` updated

---

## 5. Versioning & Release Workflow

When cutting a new version (see the `release-addon` skill in `.agents/skills/release-addon/SKILL.md`), the version MUST be updated in **all 12 locations** plus the changelog:

1. `household-management/config.yaml` (what HA Supervisor checks for updates)
2. `household-management/backend-package.json`
3. `household-management/web-package.json`
4. `household-management/backend-src/index.ts`
5. `household-management/backend-src/routes/adminRoutes.ts`
6. `backend/package.json`
7. `backend/src/index.ts`
8. `backend/src/routes/adminRoutes.ts`
9. `web/package.json`
10. `web/src/pages/Settings.tsx` (`APP_VERSION`)
11. `household-management/web-src/pages/Settings.tsx` (`APP_VERSION`)
12. `README.md` (`**Current version: X.Y.Z**`)
13. `household-management/CHANGELOG.md` — **required for every version bump, no exceptions.**

Use the helper scripts to keep releases safe and repeatable:
- `node scripts/sync-addon.mjs` (or `--check`) — syncs dev → add-on sources while preserving `HashRouter` and `vite-env.d.ts`
- `node scripts/bump-version.mjs <version>` (or `--check`) — bumps/verifies all 12 version files
- `node scripts/preflight.mjs` — verifies sync parity, version consistency, strict `tsc` builds, and unit tests before committing/pushing

---

## 6. Home Assistant Verification

- Add-on slug on Home Assistant Green: `db6dab27_household-management`
- After pushing a new version to `origin main` and updating on HA Green, you can verify running version and logs directly via the Home Assistant MCP (`hassio__get_apps` and `hassio__get_logs` with `source: "app:db6dab27_household-management"`).
